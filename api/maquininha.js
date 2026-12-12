// Vercel Serverless Function / Express Handler: /api/maquininha
// Integração PDV Web <-> Maquininhas em Nuvem:
// - Mercado Pago Point (Orders API v1: Point Smart, Smart 2, Pro 2, Pro 3 em Modo PDV)
// - Stone Connect / Pagar.me (API v5: Stone POS / Smart POS)
//
// Rotas:
// - POST ?webhook=mercadopago|stone&loja=...&segredo=... -> Webhook opcional com revalidação na API oficial
// - POST (sessão autenticada) -> obter_config, salvar_config, testar_conexao,
//      listar_terminais_mp, configurar_modo_terminal_mp, criar_cobranca, consultar_cobranca, cancelar_cobranca

import crypto from 'node:crypto';
import { parseServiceAccountEnv } from './_serviceAccount.js';
import { verificarCookieUsuarioAuth, verificarFirebaseIdTokenBearer } from './_authGuard.js';
import {
  FORMAS_MAQUININHA,
  PROVEDORES_MAQUININHA,
  montarPayloadMercadoPagoPoint,
  montarPayloadStoneConnect,
  normalizarStatusMercadoPagoOrder,
  normalizarStatusStoneOrder,
} from './_maquininhaUtils.js';

const RATE_JANELA_MS = 60 * 1000;
const RATE_MAX_WEBHOOK = 90;
const RATE_MAX_PDV = 120;
const rateLimitMemoria = new Map();

let cachedAccessToken = null;
let cachedAccessTokenExp = 0;

function obterIpRequisicao(req) {
  const xff = req?.headers?.['x-forwarded-for'] || req?.headers?.['x-real-ip'];
  if (typeof xff === 'string' && xff.trim()) {
    return xff.split(',')[0].trim();
  }
  return req?.socket?.remoteAddress || 'ip_desconhecido';
}

function checarRateLimitBucket(req, bucketNome, limiteMax) {
  const ip = obterIpRequisicao(req);
  const chave = `${bucketNome}:${ip}`;
  const agora = Date.now();
  if (rateLimitMemoria.size > 2000) {
    for (const [k, v] of rateLimitMemoria.entries()) {
      if (agora > v.expiraEm) rateLimitMemoria.delete(k);
    }
  }
  const atual = rateLimitMemoria.get(chave);
  if (!atual || agora > atual.expiraEm) {
    rateLimitMemoria.set(chave, { count: 1, expiraEm: agora + RATE_JANELA_MS });
    return true;
  }
  atual.count += 1;
  return atual.count <= limiteMax;
}

function compararTempoConstante(a, b) {
  const strA = String(a || '');
  const strB = String(b || '');
  const bufA = Buffer.from(strA, 'utf8');
  const bufB = Buffer.from(strB, 'utf8');
  if (bufA.length !== bufB.length || bufA.length === 0) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

function mascararSegredo(valor) {
  const texto = String(valor || '').trim();
  if (!texto) return '';
  if (texto.length <= 8) return '****';
  const idxTraco = texto.indexOf('-');
  const idxUnderline = texto.indexOf('_');
  const sep = idxTraco >= 0 ? idxTraco : idxUnderline;
  const prefixo = texto.slice(0, Math.min(8, Math.max(4, sep >= 0 ? sep + 1 : 4)));
  const sufixo = texto.slice(-4);
  return `${prefixo}****${sufixo}`;
}

function sanitizarIdDoc(valor) {
  return String(valor || '')
    .trim()
    .replace(/[\/\\]/g, '_')
    .replace(/[\s\t\n#?\[\]]/g, '_')
    .slice(0, 128);
}

function obterQueryParams(req) {
  const out = {};
  if (req?.query && typeof req.query === 'object') {
    for (const [k, v] of Object.entries(req.query)) {
      out[k] = Array.isArray(v) ? String(v[0] ?? '') : String(v ?? '');
    }
  }
  const rawUrl = String(req?.url || '');
  const qIdx = rawUrl.indexOf('?');
  if (qIdx !== -1) {
    try {
      const sp = new URLSearchParams(rawUrl.slice(qIdx + 1));
      for (const [k, v] of sp.entries()) {
        if (!(k in out) || !out[k]) out[k] = v;
      }
    } catch {}
  }
  return out;
}

function montarWebhookUrl(req, canal, lojaId, webhookToken) {
  if (!lojaId || !webhookToken) return '';
  const protoRaw = String(req?.headers?.['x-forwarded-proto'] || '').split(',')[0].trim();
  const host = String(req?.headers?.['x-forwarded-host'] || req?.headers?.host || '').split(',')[0].trim();
  if (!host) return '';
  const proto = protoRaw || (host.includes('localhost') || host.startsWith('127.') ? 'http' : 'https');
  return `${proto}://${host}/api/maquininha?webhook=${encodeURIComponent(
    canal
  )}&loja=${encodeURIComponent(lojaId)}&segredo=${encodeURIComponent(webhookToken)}`;
}

function base64UrlEncode(input) {
  const buf = Buffer.isBuffer(input) ? input : Buffer.from(String(input), 'utf8');
  return buf.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

async function obterAccessTokenAdmin(serviceAccount) {
  const agoraMs = Date.now();
  if (cachedAccessToken && agoraMs < cachedAccessTokenExp - 60_000) {
    return cachedAccessToken;
  }
  const agoraSeg = Math.floor(agoraMs / 1000);
  const header = { alg: 'RS256', typ: 'JWT' };
  const payload = {
    iss: serviceAccount.client_email,
    sub: serviceAccount.client_email,
    aud: 'https://oauth2.googleapis.com/token',
    iat: agoraSeg,
    exp: agoraSeg + 3600,
    scope: 'https://www.googleapis.com/auth/datastore',
  };
  const unsigned = `${base64UrlEncode(JSON.stringify(header))}.${base64UrlEncode(JSON.stringify(payload))}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(unsigned);
  signer.end();
  const assertion = `${unsigned}.${base64UrlEncode(signer.sign(serviceAccount.private_key))}`;

  const resp = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion,
    }).toString(),
  });
  if (!resp.ok) {
    const txt = await resp.text().catch(() => '');
    throw new Error(`Falha OAuth2 Google (${resp.status}): ${txt.slice(0, 180)}`);
  }
  const data = await resp.json();
  cachedAccessToken = data.access_token;
  cachedAccessTokenExp = agoraMs + Number(data.expires_in || 3600) * 1000;
  return cachedAccessToken;
}

function extrairValorFirestore(v) {
  if (!v || typeof v !== 'object') return undefined;
  if ('stringValue' in v) return v.stringValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('booleanValue' in v) return Boolean(v.booleanValue);
  if ('nullValue' in v) return null;
  if ('timestampValue' in v) return v.timestampValue;
  if ('mapValue' in v) {
    const out = {};
    for (const [mk, mv] of Object.entries(v.mapValue?.fields || {})) {
      const val = extrairValorFirestore(mv);
      if (val !== undefined) out[mk] = val;
    }
    return out;
  }
  if ('arrayValue' in v) {
    const vals = Array.isArray(v.arrayValue?.values) ? v.arrayValue.values : [];
    return vals.map((item) => extrairValorFirestore(item)).filter((item) => item !== undefined);
  }
  return undefined;
}

function extrairDocFirestore(docObj) {
  if (!docObj || typeof docObj !== 'object') return null;
  const docId = docObj.name ? decodeURIComponent(String(docObj.name).split('/').pop() || '') : '';
  const out = {};
  if (docId) {
    out.id = docId;
    out._docId = docId;
  }
  for (const [k, v] of Object.entries(docObj.fields || {})) {
    const val = extrairValorFirestore(v);
    if (val !== undefined) out[k] = val;
  }
  return out;
}

function converterValorParaFirestore(v) {
  if (v === undefined) return undefined;
  if (v === null) return { nullValue: null };
  if (typeof v === 'string') return { stringValue: v };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) return undefined;
    return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  }
  if (Array.isArray(v)) {
    return {
      arrayValue: {
        values: v.map((item) => converterValorParaFirestore(item)).filter((x) => x !== undefined),
      },
    };
  }
  if (typeof v === 'object') {
    const fields = {};
    for (const [k, val] of Object.entries(v)) {
      const conv = converterValorParaFirestore(val);
      if (conv !== undefined) fields[k] = conv;
    }
    return { mapValue: { fields } };
  }
  return undefined;
}

function converterParaFirestoreFields(obj) {
  const fields = {};
  for (const [k, v] of Object.entries(obj || {})) {
    if (k.startsWith('_')) continue;
    const converted = converterValorParaFirestore(v);
    if (converted !== undefined) fields[k] = converted;
  }
  return fields;
}

async function lerDocFirestoreAdmin(projectId, accessToken, caminho) {
  const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${encodeURIComponent(process.env.FIREBASE_DATABASE_ID || 'ai-studio-9e85a6f9-5799-4312-8468-162bb462d926')}/documents/${caminho}`;
  const resp = await fetch(url, { headers: { Authorization: `Bearer ${accessToken}` } });
  if (resp.status === 404) return null;
  if (!resp.ok) throw new Error(`Firestore GET ${resp.status}`);
  const data = await resp.json();
  return extrairDocFirestore(data);
}

async function gravarDocFirestoreAdmin(projectId, accessToken, caminho, payloadObj) {
  const chaves = Object.keys(payloadObj || {}).filter((k) => !k.startsWith('_') && payloadObj[k] !== undefined);
  const masks = chaves.map((k) => `updateMask.fieldPaths=${encodeURIComponent(k)}`).join('&');
  const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${encodeURIComponent(process.env.FIREBASE_DATABASE_ID || 'ai-studio-9e85a6f9-5799-4312-8468-162bb462d926')}/documents/${caminho}${
    masks ? `?${masks}` : ''
  }`;
  const resp = await fetch(url, {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ fields: converterParaFirestoreFields(payloadObj) }),
  });
  if (!resp.ok) {
    const errText = await resp.text().catch(() => '');
    throw new Error(`Firestore PATCH ${resp.status}: ${errText.slice(0, 200)}`);
  }
  return extrairDocFirestore(await resp.json());
}

async function garantirConfigMaquininhaLoja(projectId, accessToken, lojaId) {
  const cfgPath = `maquininha_config/${encodeURIComponent(lojaId)}`;
  const existente = await lerDocFirestoreAdmin(projectId, accessToken, cfgPath).catch(() => null);
  if (existente && existente.webhookToken) {
    return existente;
  }
  const novoDoc = {
    lojaId,
    ativo: Boolean(existente?.ativo),
    provedor:
      existente?.provedor === 'stone_connect' ? 'stone_connect' : 'mercadopago_point',
    finalizarAutoAoAprovar: existente?.finalizarAutoAoAprovar ?? true,
    enviarPixParaMaquininha: existente?.enviarPixParaMaquininha ?? true,
    imprimirComprovante: Boolean(existente?.imprimirComprovante),
    quemPagaJuros: existente?.quemPagaJuros === 'buyer' ? 'buyer' : 'seller',
    mpAccessToken: String(existente?.mpAccessToken || ''),
    mpTerminalId: String(existente?.mpTerminalId || ''),
    mpTerminalNome: String(existente?.mpTerminalNome || ''),
    stoneSecretKey: String(existente?.stoneSecretKey || ''),
    stoneSerialDispositivo: String(existente?.stoneSerialDispositivo || ''),
    stoneServiceRefererName: String(existente?.stoneServiceRefererName || ''),
    webhookToken: existente?.webhookToken || crypto.randomBytes(16).toString('hex'),
    atualizadoEm: Date.now(),
  };
  await gravarDocFirestoreAdmin(projectId, accessToken, cfgPath, novoDoc);
  return novoDoc;
}

async function resolverTokenMercadoPago(projectId, accessToken, lojaId, cfgDoc) {
  const proprio = String(cfgDoc?.mpAccessToken || '').trim();
  if (proprio) {
    return { token: proprio, origem: 'proprio' };
  }
  const displayCfg = await lerDocFirestoreAdmin(
    projectId,
    accessToken,
    `display_pix_config/${encodeURIComponent(lojaId)}`
  ).catch(() => null);
  const doDisplay = String(displayCfg?.mpAccessToken || '').trim();
  if (doDisplay) {
    return { token: doDisplay, origem: 'display_pix' };
  }
  return { token: '', origem: 'nenhum' };
}

function sanitizarConfigParaFrontend(cfgDoc, infoMp, req, lojaId) {
  const tokenMp = String(infoMp?.token || '').trim();
  const stoneKey = String(cfgDoc?.stoneSecretKey || '').trim();
  const webhookToken = String(cfgDoc?.webhookToken || '').trim();
  return {
    lojaId,
    ativo: Boolean(cfgDoc?.ativo),
    provedor: cfgDoc?.provedor === 'stone_connect' ? 'stone_connect' : 'mercadopago_point',
    finalizarAutoAoAprovar: cfgDoc?.finalizarAutoAoAprovar !== false,
    enviarPixParaMaquininha: cfgDoc?.enviarPixParaMaquininha !== false,
    imprimirComprovante: Boolean(cfgDoc?.imprimirComprovante),
    quemPagaJuros: cfgDoc?.quemPagaJuros === 'buyer' ? 'buyer' : 'seller',
    mercadopagoConfigurado: Boolean(tokenMp),
    mercadopagoTokenMascarado: tokenMp ? mascararSegredo(tokenMp) : '',
    usaTokenDisplayPix: infoMp?.origem === 'display_pix',
    mpTerminalId: String(cfgDoc?.mpTerminalId || ''),
    mpTerminalNome: String(cfgDoc?.mpTerminalNome || ''),
    stoneConfigurado: Boolean(stoneKey),
    stoneKeyMascarada: stoneKey ? mascararSegredo(stoneKey) : '',
    stoneSerialDispositivo: String(cfgDoc?.stoneSerialDispositivo || ''),
    stoneServiceRefererName: String(cfgDoc?.stoneServiceRefererName || ''),
    webhookMercadoPagoUrl: montarWebhookUrl(req, 'mercadopago', lojaId, webhookToken),
    webhookStoneUrl: montarWebhookUrl(req, 'stone', lojaId, webhookToken),
    atualizadoEm: Number(cfgDoc?.atualizadoEm || 0),
  };
}

function extrairMensagemErroApiExterna(json, fallback) {
  if (!json || typeof json !== 'object') return fallback;
  if (typeof json.message === 'string' && json.message.trim()) return json.message.trim();
  if (Array.isArray(json.errors) && json.errors.length > 0) {
    const primeiro = json.errors[0];
    if (typeof primeiro === 'string') return primeiro;
    if (typeof primeiro?.message === 'string') return primeiro.message;
  }
  if (json.errors && typeof json.errors === 'object') {
    const vals = Object.values(json.errors).flat().filter(Boolean);
    if (vals.length > 0) return String(vals[0]);
  }
  return fallback;
}

function montarHeadersStone(stoneKey, refererName = '') {
  const basic = Buffer.from(`${String(stoneKey || '').trim()}:`, 'utf8').toString('base64');
  const headers = {
    Authorization: `Basic ${basic}`,
    'Content-Type': 'application/json',
  };
  const ref = String(refererName || '').trim();
  if (ref) {
    headers.ServiceRefererName = ref;
  }
  return headers;
}

async function listarTerminaisMercadoPagoApi(mpToken) {
  const resp = await fetch('https://api.mercadopago.com/terminals/v1/list', {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${mpToken}`,
      'Content-Type': 'application/json',
    },
  });
  const json = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    return {
      ok: false,
      statusHttp: resp.status,
      erro: extrairMensagemErroApiExterna(json, `Erro ao listar maquininhas (${resp.status}).`),
      terminais: [],
    };
  }
  const listaBruta = Array.isArray(json?.data?.terminals)
    ? json.data.terminals
    : Array.isArray(json?.terminals)
    ? json.terminals
    : [];
  const terminais = listaBruta
    .filter((t) => t && t.id)
    .map((t) => ({
      id: String(t.id),
      pos_id: t.pos_id !== undefined && t.pos_id !== null ? String(t.pos_id) : '',
      store_id: t.store_id !== undefined && t.store_id !== null ? String(t.store_id) : '',
      operating_mode: String(t.operating_mode || 'STANDALONE').toUpperCase(),
    }));
  return { ok: true, terminais };
}

async function consultarOrderMercadoPagoApi(mpToken, orderId) {
  const resp = await fetch(
    `https://api.mercadopago.com/v1/orders/${encodeURIComponent(orderId)}`,
    {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${mpToken}`,
        'Content-Type': 'application/json',
      },
    }
  );
  const json = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    return {
      ok: false,
      erro: extrairMensagemErroApiExterna(json, `Mercado Pago HTTP ${resp.status}`),
    };
  }
  return {
    ok: true,
    order: json,
    normalizado: normalizarStatusMercadoPagoOrder(json),
  };
}

async function consultarOrderStoneApi(stoneKey, refererName, orderId) {
  const resp = await fetch(
    `https://api.pagar.me/core/v5/orders/${encodeURIComponent(orderId)}`,
    {
      method: 'GET',
      headers: montarHeadersStone(stoneKey, refererName),
    }
  );
  const json = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    return {
      ok: false,
      erro: extrairMensagemErroApiExterna(json, `Stone/Pagar.me HTTP ${resp.status}`),
    };
  }
  return {
    ok: true,
    order: json,
    normalizado: normalizarStatusStoneOrder(json),
  };
}

function normalizarCobrancaResposta(doc) {
  if (!doc) return null;
  return {
    cobrancaId: String(doc.cobrancaId || ''),
    provedor: doc.provedor === 'stone_connect' ? 'stone_connect' : 'mercadopago_point',
    formaPagamento: String(doc.formaPagamento || 'cartao_credito'),
    valor: Number(doc.valor || 0),
    parcelas: Number(doc.parcelas || 1),
    status: String(doc.status || 'pendente'),
    detalheStatus: String(doc.detalheStatus || ''),
    externalReference: String(doc.externalReference || ''),
    criadoEm: Number(doc.criadoEm || 0),
    atualizadoEm: Number(doc.atualizadoEm || 0),
  };
}

const ESTADOS_TERMINAIS = new Set(['aprovado', 'cancelado', 'recusado', 'expirado']);

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') return res.status(200).end();

  if (req.method !== 'POST') {
    return res.status(405).json({ configurado: false, sucesso: false, erro: 'Método não permitido.' });
  }

  const rawSa = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!rawSa) {
    return res.status(503).json({
      configurado: false,
      sucesso: false,
      erro: 'FIREBASE_SERVICE_ACCOUNT_JSON não configurado no servidor.',
    });
  }

  let serviceAccount;
  try {
    serviceAccount = parseServiceAccountEnv(rawSa);
  } catch (err) {
    return res.status(500).json({
      configurado: false,
      sucesso: false,
      erro: `FIREBASE_SERVICE_ACCOUNT_JSON inválido: ${String(err?.message || err || 'formato incorreto')}`,
    });
  }

  const projectId = serviceAccount.project_id;
  const query = obterQueryParams(req);

  try {
    const accessToken = await obterAccessTokenAdmin(serviceAccount);

    // -------------------------------------------------------------------------
    // 1. WEBHOOKS OPCIONAIS (?webhook=mercadopago|stone&loja=...&segredo=...)
    // -------------------------------------------------------------------------
    if (query.webhook === 'mercadopago' || query.webhook === 'stone') {
      if (!checarRateLimitBucket(req, 'webhook', RATE_MAX_WEBHOOK)) {
        return res.status(429).json({ ok: false, erro: 'Muitas notificações de webhook.' });
      }

      const lojaId = sanitizarIdDoc(query.loja);
      const segredo = String(query.segredo || '').trim();
      if (!lojaId || !segredo) {
        return res.status(403).json({ ok: false, erro: 'Parâmetros de webhook inválidos.' });
      }

      const cfgDoc = await lerDocFirestoreAdmin(
        projectId,
        accessToken,
        `maquininha_config/${encodeURIComponent(lojaId)}`
      ).catch(() => null);
      if (!cfgDoc || !compararTempoConstante(segredo, String(cfgDoc.webhookToken || ''))) {
        return res.status(403).json({ ok: false, erro: 'Assinatura de webhook inválida.' });
      }

      const body = req.body || {};
      const cobrancaPath = `maquininha_cobrancas/${encodeURIComponent(lojaId)}`;
      const cobrancaAtual = await lerDocFirestoreAdmin(projectId, accessToken, cobrancaPath).catch(() => null);

      if (query.webhook === 'mercadopago') {
        const orderId = String(body?.data?.id || body?.id || query['data.id'] || '').trim();
        const infoMp = await resolverTokenMercadoPago(projectId, accessToken, lojaId, cfgDoc);
        if (!orderId || !infoMp.token) {
          return res.status(200).json({ ok: true, ignorado: true });
        }
        const consulta = await consultarOrderMercadoPagoApi(infoMp.token, orderId);
        if (!consulta.ok) {
          return res.status(200).json({ ok: true, processado: false });
        }
        if (cobrancaAtual && String(cobrancaAtual.cobrancaId || '') === orderId) {
          await gravarDocFirestoreAdmin(projectId, accessToken, cobrancaPath, {
            status: consulta.normalizado.status,
            detalheStatus: consulta.normalizado.detalheStatus,
            statusBruto: String(consulta.order?.status || ''),
            atualizadoEm: Date.now(),
          });
        }
        return res.status(200).json({
          ok: true,
          status: consulta.normalizado.status,
        });
      }

      // Webhook Stone Connect / Pagar.me
      const orderId = String(body?.data?.order?.id || body?.data?.id || body?.id || '').trim();
      const stoneKey = String(cfgDoc?.stoneSecretKey || '').trim();
      if (!orderId || !stoneKey) {
        return res.status(200).json({ ok: true, ignorado: true });
      }
      const consulta = await consultarOrderStoneApi(
        stoneKey,
        String(cfgDoc?.stoneServiceRefererName || ''),
        orderId
      );
      if (!consulta.ok) {
        return res.status(200).json({ ok: true, processado: false });
      }
      if (cobrancaAtual && String(cobrancaAtual.cobrancaId || '') === orderId) {
        await gravarDocFirestoreAdmin(projectId, accessToken, cobrancaPath, {
          status: consulta.normalizado.status,
          detalheStatus: consulta.normalizado.detalheStatus,
          statusBruto: String(consulta.order?.status || ''),
          atualizadoEm: Date.now(),
        });
      }
      return res.status(200).json({
        ok: true,
        status: consulta.normalizado.status,
      });
    }

    // -------------------------------------------------------------------------
    // 2. AÇÕES AUTENTICADAS DO PDV DA LOJA
    // -------------------------------------------------------------------------
    if (!checarRateLimitBucket(req, 'pdv', RATE_MAX_PDV)) {
      return res.status(429).json({
        configurado: true,
        sucesso: false,
        erro: 'Muitas requisições à maquininha. Aguarde alguns segundos.',
      });
    }

    const sessao =
      verificarCookieUsuarioAuth(req) || (await verificarFirebaseIdTokenBearer(req));
    if (!sessao || (!sessao.is_master && !sessao.lojaId)) {
      return res.status(401).json({
        configurado: true,
        sucesso: false,
        erro: 'Sessão autenticada obrigatória para operar a maquininha.',
      });
    }

    const body = req.body || {};
    const acao = String(body.acao || '').trim();
    const lojaId = sanitizarIdDoc(body.lojaId || sessao.lojaId);
    if (!lojaId) {
      return res.status(400).json({ configurado: true, sucesso: false, erro: 'lojaId obrigatório.' });
    }

    const autorizadoLoja = Boolean(
      sessao.is_master || (sessao.lojaId && String(sessao.lojaId) === lojaId)
    );
    if (!autorizadoLoja) {
      return res.status(403).json({
        configurado: true,
        sucesso: false,
        erro: 'Sem permissão para gerenciar a maquininha de outra loja.',
      });
    }

    const podeConfigurarAvancado = Boolean(
      sessao.is_master || ['admin_loja', 'admin', 'gerente'].includes(String(sessao.role || ''))
    );

    // -------------------------------------------------------------------------
    // 2.1 OBTER CONFIGURAÇÃO
    // -------------------------------------------------------------------------
    if (acao === 'obter_config') {
      const cfgDoc = await garantirConfigMaquininhaLoja(projectId, accessToken, lojaId);
      const infoMp = await resolverTokenMercadoPago(projectId, accessToken, lojaId, cfgDoc);
      return res.status(200).json({
        configurado: true,
        sucesso: true,
        config: sanitizarConfigParaFrontend(cfgDoc, infoMp, req, lojaId),
      });
    }

    // -------------------------------------------------------------------------
    // 2.2 SALVAR CONFIGURAÇÃO (somente admin/gerente/master)
    // -------------------------------------------------------------------------
    if (acao === 'salvar_config') {
      if (!podeConfigurarAvancado) {
        return res.status(403).json({
          configurado: true,
          sucesso: false,
          erro: 'Apenas administrador ou gerente pode alterar as configurações da maquininha.',
        });
      }
      const cfgAtual = await garantirConfigMaquininhaLoja(projectId, accessToken, lojaId);

      const provedorNovo = PROVEDORES_MAQUININHA.includes(String(body.provedor || ''))
        ? String(body.provedor)
        : cfgAtual.provedor === 'stone_connect'
        ? 'stone_connect'
        : 'mercadopago_point';

      let mpAccessTokenFinal = String(cfgAtual.mpAccessToken || '');
      if (body.limparMpToken) {
        mpAccessTokenFinal = '';
      } else if (typeof body.mpAccessToken === 'string' && body.mpAccessToken.trim()) {
        mpAccessTokenFinal = body.mpAccessToken.trim().slice(0, 300);
      }

      let stoneSecretKeyFinal = String(cfgAtual.stoneSecretKey || '');
      if (body.limparStoneKey) {
        stoneSecretKeyFinal = '';
      } else if (typeof body.stoneSecretKey === 'string' && body.stoneSecretKey.trim()) {
        stoneSecretKeyFinal = body.stoneSecretKey.trim().slice(0, 300);
      }

      const webhookTokenFinal = body.regenerarWebhookToken
        ? crypto.randomBytes(16).toString('hex')
        : String(cfgAtual.webhookToken || crypto.randomBytes(16).toString('hex'));

      const novaCfg = {
        lojaId,
        ativo: Boolean(body.ativo),
        provedor: provedorNovo,
        finalizarAutoAoAprovar:
          body.finalizarAutoAoAprovar !== undefined
            ? Boolean(body.finalizarAutoAoAprovar)
            : cfgAtual.finalizarAutoAoAprovar !== false,
        enviarPixParaMaquininha:
          body.enviarPixParaMaquininha !== undefined
            ? Boolean(body.enviarPixParaMaquininha)
            : cfgAtual.enviarPixParaMaquininha !== false,
        imprimirComprovante:
          body.imprimirComprovante !== undefined
            ? Boolean(body.imprimirComprovante)
            : Boolean(cfgAtual.imprimirComprovante),
        quemPagaJuros:
          body.quemPagaJuros === 'buyer' ||
          (body.quemPagaJuros === undefined && cfgAtual.quemPagaJuros === 'buyer')
            ? 'buyer'
            : 'seller',
        mpAccessToken: mpAccessTokenFinal,
        mpTerminalId: String(body.mpTerminalId ?? cfgAtual.mpTerminalId ?? '').trim().slice(0, 120),
        mpTerminalNome: String(body.mpTerminalNome ?? cfgAtual.mpTerminalNome ?? '').trim().slice(0, 80),
        stoneSecretKey: stoneSecretKeyFinal,
        stoneSerialDispositivo: String(
          body.stoneSerialDispositivo ?? cfgAtual.stoneSerialDispositivo ?? ''
        )
          .trim()
          .slice(0, 80),
        stoneServiceRefererName: String(
          body.stoneServiceRefererName ?? cfgAtual.stoneServiceRefererName ?? ''
        )
          .trim()
          .slice(0, 120),
        webhookToken: webhookTokenFinal,
        atualizadoEm: Date.now(),
      };

      await gravarDocFirestoreAdmin(
        projectId,
        accessToken,
        `maquininha_config/${encodeURIComponent(lojaId)}`,
        novaCfg
      );

      const infoMp = await resolverTokenMercadoPago(projectId, accessToken, lojaId, novaCfg);
      return res.status(200).json({
        configurado: true,
        sucesso: true,
        config: sanitizarConfigParaFrontend(novaCfg, infoMp, req, lojaId),
      });
    }

    // -------------------------------------------------------------------------
    // 2.3 TESTAR CONEXÃO (somente admin/gerente/master)
    // -------------------------------------------------------------------------
    if (acao === 'testar_conexao') {
      if (!podeConfigurarAvancado) {
        return res.status(403).json({
          configurado: true,
          sucesso: false,
          erro: 'Sem permissão para testar a conexão da maquininha.',
        });
      }
      const cfgDoc = await garantirConfigMaquininhaLoja(projectId, accessToken, lojaId);
      const provedor =
        body.provedor === 'stone_connect' ||
        (!body.provedor && cfgDoc.provedor === 'stone_connect')
          ? 'stone_connect'
          : 'mercadopago_point';

      if (provedor === 'stone_connect') {
        const keyTeste = String(body.stoneSecretKey || cfgDoc.stoneSecretKey || '').trim();
        const referer = String(
          body.stoneServiceRefererName ?? cfgDoc.stoneServiceRefererName ?? ''
        ).trim();
        if (!keyTeste) {
          return res.status(400).json({
            configurado: true,
            sucesso: false,
            erro: 'Informe a Chave Secreta do Pagar.me / Stone (sk_...) para testar.',
          });
        }
        const stoneResp = await fetch('https://api.pagar.me/core/v5/orders?size=1', {
          method: 'GET',
          headers: montarHeadersStone(keyTeste, referer),
        });
        const stoneJson = await stoneResp.json().catch(() => ({}));
        if (!stoneResp.ok) {
          return res.status(400).json({
            configurado: true,
            sucesso: false,
            erro: extrairMensagemErroApiExterna(
              stoneJson,
              'Chave Secreta Stone / Pagar.me inválida ou sem permissão Connect.'
            ),
          });
        }
        return res.status(200).json({
          configurado: true,
          sucesso: true,
          stoneOk: true,
        });
      }

      // Mercado Pago Point
      let mpTokenTeste = String(body.mpAccessToken || '').trim();
      if (!mpTokenTeste) {
        const infoMp = await resolverTokenMercadoPago(projectId, accessToken, lojaId, cfgDoc);
        mpTokenTeste = infoMp.token;
      }
      if (!mpTokenTeste) {
        return res.status(400).json({
          configurado: true,
          sucesso: false,
          erro: 'Informe o Access Token do Mercado Pago para testar.',
        });
      }

      const meResp = await fetch('https://api.mercadopago.com/users/me', {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${mpTokenTeste}`,
          'Content-Type': 'application/json',
        },
      });
      const meJson = await meResp.json().catch(() => ({}));
      if (!meResp.ok || !meJson?.id) {
        return res.status(400).json({
          configurado: true,
          sucesso: false,
          erro: meJson?.message || 'Access Token do Mercado Pago inválido ou expirado.',
        });
      }

      const listaTerminais = await listarTerminaisMercadoPagoApi(mpTokenTeste);
      return res.status(200).json({
        configurado: true,
        sucesso: true,
        conta: {
          id: meJson.id,
          nickname: String(meJson.nickname || ''),
          email: String(meJson.email || ''),
        },
        terminais: listaTerminais.ok ? listaTerminais.terminais : [],
        avisoTerminais: listaTerminais.ok ? undefined : listaTerminais.erro,
      });
    }

    // -------------------------------------------------------------------------
    // 2.4 LISTAR TERMINAIS MERCADO PAGO POINT
    // -------------------------------------------------------------------------
    if (acao === 'listar_terminais_mp') {
      if (!podeConfigurarAvancado) {
        return res.status(403).json({
          configurado: true,
          sucesso: false,
          erro: 'Sem permissão para listar maquininhas.',
        });
      }
      const cfgDoc = await garantirConfigMaquininhaLoja(projectId, accessToken, lojaId);
      let mpToken = String(body.mpAccessToken || '').trim();
      if (!mpToken) {
        const infoMp = await resolverTokenMercadoPago(projectId, accessToken, lojaId, cfgDoc);
        mpToken = infoMp.token;
      }
      if (!mpToken) {
        return res.status(400).json({
          configurado: true,
          sucesso: false,
          erro: 'Access Token do Mercado Pago não configurado.',
        });
      }

      const resTerminais = await listarTerminaisMercadoPagoApi(mpToken);
      if (!resTerminais.ok) {
        return res.status(400).json({
          configurado: true,
          sucesso: false,
          erro: resTerminais.erro || 'Não foi possível buscar as maquininhas Point.',
        });
      }
      return res.status(200).json({
        configurado: true,
        sucesso: true,
        terminais: resTerminais.terminais,
      });
    }

    // -------------------------------------------------------------------------
    // 2.5 ALTERAR MODO DO TERMINAL MERCADO PAGO POINT (PDV / STANDALONE)
    // -------------------------------------------------------------------------
    if (acao === 'configurar_modo_terminal_mp') {
      if (!podeConfigurarAvancado) {
        return res.status(403).json({
          configurado: true,
          sucesso: false,
          erro: 'Sem permissão para alterar o modo de operação da maquininha.',
        });
      }
      const cfgDoc = await garantirConfigMaquininhaLoja(projectId, accessToken, lojaId);
      let mpToken = String(body.mpAccessToken || '').trim();
      if (!mpToken) {
        const infoMp = await resolverTokenMercadoPago(projectId, accessToken, lojaId, cfgDoc);
        mpToken = infoMp.token;
      }
      const terminalId = String(body.terminalId || cfgDoc.mpTerminalId || '').trim();
      const modo = String(body.modo || '').trim().toUpperCase();
      if (!mpToken || !terminalId) {
        return res.status(400).json({
          configurado: true,
          sucesso: false,
          erro: 'Token Mercado Pago e Terminal ID são obrigatórios.',
        });
      }
      if (!['PDV', 'STANDALONE'].includes(modo)) {
        return res.status(400).json({
          configurado: true,
          sucesso: false,
          erro: 'Modo de terminal inválido. Use PDV ou STANDALONE.',
        });
      }

      const setupResp = await fetch('https://api.mercadopago.com/terminals/v1/setup', {
        method: 'PATCH',
        headers: {
          Authorization: `Bearer ${mpToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          terminals: [
            {
              id: terminalId,
              operating_mode: modo,
            },
          ],
        }),
      });
      const setupJson = await setupResp.json().catch(() => ({}));
      if (!setupResp.ok) {
        return res.status(400).json({
          configurado: true,
          sucesso: false,
          erro: extrairMensagemErroApiExterna(
            setupJson,
            `Não foi possível mudar o terminal para o modo ${modo}.`
          ),
        });
      }

      return res.status(200).json({
        configurado: true,
        sucesso: true,
        terminalId,
        modo,
      });
    }

    // -------------------------------------------------------------------------
    // 2.6 CRIAR COBRANÇA NA MAQUININHA (CRÉDITO / DÉBITO / PIX)
    // -------------------------------------------------------------------------
    if (acao === 'criar_cobranca') {
      const cfgDoc = await garantirConfigMaquininhaLoja(projectId, accessToken, lojaId);
      const provedor =
        cfgDoc.provedor === 'stone_connect' ? 'stone_connect' : 'mercadopago_point';

      const valor = Number(Number(body.valor || 0).toFixed(2));
      if (!Number.isFinite(valor) || valor <= 0) {
        return res.status(400).json({
          configurado: true,
          sucesso: false,
          erro: 'Informe um valor maior que zero para cobrar na maquininha.',
        });
      }

      const formaPagamento = String(body.formaPagamento || '').trim();
      if (!FORMAS_MAQUININHA.includes(formaPagamento)) {
        return res.status(400).json({
          configurado: true,
          sucesso: false,
          erro: 'Forma de pagamento inválida para maquininha.',
        });
      }

      const parcelas = Math.max(1, Math.min(12, Math.round(Number(body.parcelas || 1) || 1)));
      const quemPagaJuros = cfgDoc.quemPagaJuros === 'buyer' ? 'buyer' : 'seller';
      const imprimirComprovante = Boolean(cfgDoc.imprimirComprovante);
      const externalReference = String(
        body.referenciaExterna || `pdv_${lojaId}_${Date.now()}`
      )
        .trim()
        .slice(0, 64);
      const descricao = String(body.descricao || 'Venda PDV').trim().slice(0, 120);
      const agora = Date.now();

      if (provedor === 'mercadopago_point') {
        const infoMp = await resolverTokenMercadoPago(projectId, accessToken, lojaId, cfgDoc);
        const terminalId = String(body.terminalId || cfgDoc.mpTerminalId || '').trim();
        if (!infoMp.token || !terminalId) {
          return res.status(400).json({
            configurado: true,
            sucesso: false,
            erro: 'Mercado Pago Point não está configurado (verifique o Access Token e o Terminal ID).',
          });
        }

        const mpPayload = montarPayloadMercadoPagoPoint({
          valor,
          formaPagamento,
          terminalId,
          parcelas,
          quemPagaJuros,
          imprimirComprovante,
          descricao,
          externalReference,
        });

        const mpResp = await fetch('https://api.mercadopago.com/v1/orders', {
          method: 'POST',
          headers: {
            Authorization: `Bearer ${infoMp.token}`,
            'Content-Type': 'application/json',
            'X-Idempotency-Key': `${lojaId}_${agora}_${crypto.randomBytes(4).toString('hex')}`,
          },
          body: JSON.stringify(mpPayload),
        });
        const mpJson = await mpResp.json().catch(() => ({}));
        const cobrancaId = String(mpJson?.id || '').trim();
        if (!mpResp.ok || !cobrancaId) {
          return res.status(mpResp.status >= 400 ? mpResp.status : 502).json({
            configurado: true,
            sucesso: false,
            erro: extrairMensagemErroApiExterna(
              mpJson,
              'Mercado Pago Point não aceitou a cobrança. Confira se a máquina está em Modo PDV e conectada à internet.'
            ),
          });
        }

        const norm = normalizarStatusMercadoPagoOrder(mpJson);
        const cobrancaDoc = {
          lojaId,
          cobrancaId,
          provedor: 'mercadopago_point',
          formaPagamento,
          valor,
          parcelas: formaPagamento === 'cartao_credito' ? parcelas : 1,
          status: norm.status,
          detalheStatus: norm.detalheStatus,
          statusBruto: String(mpJson?.status || ''),
          externalReference,
          criadoEm: agora,
          atualizadoEm: agora,
        };
        await gravarDocFirestoreAdmin(
          projectId,
          accessToken,
          `maquininha_cobrancas/${encodeURIComponent(lojaId)}`,
          cobrancaDoc
        );

        return res.status(200).json({
          configurado: true,
          sucesso: true,
          cobranca: normalizarCobrancaResposta(cobrancaDoc),
        });
      }

      // Stone Connect / Pagar.me v5
      const stoneKey = String(cfgDoc.stoneSecretKey || '').trim();
      if (!stoneKey) {
        return res.status(400).json({
          configurado: true,
          sucesso: false,
          erro: 'Chave Secreta Stone / Pagar.me não configurada para esta loja.',
        });
      }

      const stonePayload = montarPayloadStoneConnect({
        valor,
        formaPagamento,
        serialDispositivo: String(cfgDoc.stoneSerialDispositivo || ''),
        parcelas,
        quemPagaJuros,
        imprimirComprovante,
        descricao,
        nomeExibicao: String(body.nomeExibicao || ''),
        externalReference,
      });

      const stoneResp = await fetch('https://api.pagar.me/core/v5/orders', {
        method: 'POST',
        headers: montarHeadersStone(stoneKey, String(cfgDoc.stoneServiceRefererName || '')),
        body: JSON.stringify(stonePayload),
      });
      const stoneJson = await stoneResp.json().catch(() => ({}));
      const cobrancaId = String(stoneJson?.id || '').trim();
      if (!stoneResp.ok || !cobrancaId) {
        return res.status(stoneResp.status >= 400 ? stoneResp.status : 502).json({
          configurado: true,
          sucesso: false,
          erro: extrairMensagemErroApiExterna(
            stoneJson,
            'Stone Connect não aceitou o pedido. Confira a chave Pagar.me e o serial da maquininha.'
          ),
        });
      }

      const norm = normalizarStatusStoneOrder(stoneJson);
      const cobrancaDoc = {
        lojaId,
        cobrancaId,
        provedor: 'stone_connect',
        formaPagamento,
        valor,
        parcelas: formaPagamento === 'cartao_credito' ? parcelas : 1,
        status: norm.status,
        detalheStatus: norm.detalheStatus,
        statusBruto: String(stoneJson?.status || ''),
        externalReference,
        criadoEm: agora,
        atualizadoEm: agora,
      };
      await gravarDocFirestoreAdmin(
        projectId,
        accessToken,
        `maquininha_cobrancas/${encodeURIComponent(lojaId)}`,
        cobrancaDoc
      );

      return res.status(200).json({
        configurado: true,
        sucesso: true,
        cobranca: normalizarCobrancaResposta(cobrancaDoc),
      });
    }

    // -------------------------------------------------------------------------
    // 2.7 CONSULTAR COBRANÇA ATIVA
    // -------------------------------------------------------------------------
    if (acao === 'consultar_cobranca') {
      const cfgDoc = await garantirConfigMaquininhaLoja(projectId, accessToken, lojaId);
      const cobrancaPath = `maquininha_cobrancas/${encodeURIComponent(lojaId)}`;
      const cobrancaAtual = await lerDocFirestoreAdmin(projectId, accessToken, cobrancaPath).catch(
        () => null
      );
      const cobrancaId = String(body.cobrancaId || cobrancaAtual?.cobrancaId || '').trim();
      if (!cobrancaId) {
        return res.status(400).json({
          configurado: true,
          sucesso: false,
          erro: 'ID da cobrança na maquininha não informado.',
        });
      }

      if (
        cobrancaAtual &&
        String(cobrancaAtual.cobrancaId || '') === cobrancaId &&
        ESTADOS_TERMINAIS.has(String(cobrancaAtual.status || ''))
      ) {
        return res.status(200).json({
          configurado: true,
          sucesso: true,
          cobranca: normalizarCobrancaResposta(cobrancaAtual),
        });
      }

      const provedor =
        cobrancaAtual?.provedor ||
        (cfgDoc.provedor === 'stone_connect' ? 'stone_connect' : 'mercadopago_point');

      let consulta;
      if (provedor === 'stone_connect') {
        const stoneKey = String(cfgDoc.stoneSecretKey || '').trim();
        if (!stoneKey) {
          return res.status(400).json({
            configurado: true,
            sucesso: false,
            erro: 'Chave Secreta Stone / Pagar.me ausente.',
          });
        }
        consulta = await consultarOrderStoneApi(
          stoneKey,
          String(cfgDoc.stoneServiceRefererName || ''),
          cobrancaId
        );
      } else {
        const infoMp = await resolverTokenMercadoPago(projectId, accessToken, lojaId, cfgDoc);
        if (!infoMp.token) {
          return res.status(400).json({
            configurado: true,
            sucesso: false,
            erro: 'Access Token do Mercado Pago ausente.',
          });
        }
        consulta = await consultarOrderMercadoPagoApi(infoMp.token, cobrancaId);
      }

      if (!consulta.ok) {
        return res.status(502).json({
          configurado: true,
          sucesso: false,
          erro: consulta.erro || 'Falha ao consultar status na maquininha.',
        });
      }

      const agora = Date.now();
      const atualizada = {
        ...(cobrancaAtual || {
          lojaId,
          cobrancaId,
          provedor,
          formaPagamento: 'cartao_credito',
          valor: 0,
          parcelas: 1,
          criadoEm: agora,
        }),
        status: consulta.normalizado.status,
        detalheStatus: consulta.normalizado.detalheStatus,
        statusBruto: String(consulta.order?.status || ''),
        atualizadoEm: agora,
      };
      await gravarDocFirestoreAdmin(projectId, accessToken, cobrancaPath, {
        status: atualizada.status,
        detalheStatus: atualizada.detalheStatus,
        statusBruto: atualizada.statusBruto,
        atualizadoEm: agora,
      }).catch(() => {});

      return res.status(200).json({
        configurado: true,
        sucesso: true,
        cobranca: normalizarCobrancaResposta(atualizada),
      });
    }

    // -------------------------------------------------------------------------
    // 2.8 CANCELAR COBRANÇA PENDENTE NA MAQUININHA
    // -------------------------------------------------------------------------
    if (acao === 'cancelar_cobranca') {
      const cfgDoc = await garantirConfigMaquininhaLoja(projectId, accessToken, lojaId);
      const cobrancaPath = `maquininha_cobrancas/${encodeURIComponent(lojaId)}`;
      const cobrancaAtual = await lerDocFirestoreAdmin(projectId, accessToken, cobrancaPath).catch(
        () => null
      );
      const cobrancaId = String(body.cobrancaId || cobrancaAtual?.cobrancaId || '').trim();
      if (!cobrancaId) {
        return res.status(400).json({
          configurado: true,
          sucesso: false,
          erro: 'ID da cobrança para cancelar não informado.',
        });
      }

      const provedor =
        cobrancaAtual?.provedor ||
        (cfgDoc.provedor === 'stone_connect' ? 'stone_connect' : 'mercadopago_point');
      const agora = Date.now();

      if (provedor === 'stone_connect') {
        const stoneKey = String(cfgDoc.stoneSecretKey || '').trim();
        if (!stoneKey) {
          return res.status(400).json({
            configurado: true,
            sucesso: false,
            erro: 'Chave Secreta Stone / Pagar.me ausente.',
          });
        }
        const cancelResp = await fetch(
          `https://api.pagar.me/core/v5/orders/${encodeURIComponent(cobrancaId)}/closed`,
          {
            method: 'PATCH',
            headers: montarHeadersStone(stoneKey, String(cfgDoc.stoneServiceRefererName || '')),
            body: JSON.stringify({ status: 'canceled' }),
          }
        );
        const cancelJson = await cancelResp.json().catch(() => ({}));
        if (!cancelResp.ok) {
          return res.status(400).json({
            configurado: true,
            sucesso: false,
            erro: extrairMensagemErroApiExterna(
              cancelJson,
              'Não foi possível cancelar o pedido na maquininha Stone.'
            ),
          });
        }
      } else {
        const infoMp = await resolverTokenMercadoPago(projectId, accessToken, lojaId, cfgDoc);
        if (!infoMp.token) {
          return res.status(400).json({
            configurado: true,
            sucesso: false,
            erro: 'Access Token do Mercado Pago ausente.',
          });
        }
        const cancelResp = await fetch(
          `https://api.mercadopago.com/v1/orders/${encodeURIComponent(cobrancaId)}/cancel`,
          {
            method: 'POST',
            headers: {
              Authorization: `Bearer ${infoMp.token}`,
              'Content-Type': 'application/json',
              'X-Idempotency-Key': `cancel_${cobrancaId}_${agora}`,
              'x-allow-cancelable-status': 'at_terminal',
            },
          }
        );
        const cancelJson = await cancelResp.json().catch(() => ({}));
        if (!cancelResp.ok) {
          return res.status(400).json({
            configurado: true,
            sucesso: false,
            erro: extrairMensagemErroApiExterna(
              cancelJson,
              'Não foi possível cancelar a cobrança na maquininha Point.'
            ),
          });
        }
      }

      const atualizada = {
        ...(cobrancaAtual || {
          lojaId,
          cobrancaId,
          provedor,
          formaPagamento: 'cartao_credito',
          valor: 0,
          parcelas: 1,
          criadoEm: agora,
        }),
        status: 'cancelado',
        detalheStatus: 'Cobrança cancelada pelo operador do caixa.',
        atualizadoEm: agora,
      };
      await gravarDocFirestoreAdmin(projectId, accessToken, cobrancaPath, {
        status: 'cancelado',
        detalheStatus: atualizada.detalheStatus,
        atualizadoEm: agora,
      }).catch(() => {});

      return res.status(200).json({
        configurado: true,
        sucesso: true,
        cobranca: normalizarCobrancaResposta(atualizada),
      });
    }

    return res.status(400).json({
      configurado: true,
      sucesso: false,
      erro: `Ação desconhecida: ${acao}`,
    });
  } catch (err) {
    console.error('[api/maquininha] Erro:', err);
    return res.status(500).json({
      configurado: true,
      sucesso: false,
      erro: err?.message || 'Erro interno no serviço de maquininha.',
    });
  }
}
