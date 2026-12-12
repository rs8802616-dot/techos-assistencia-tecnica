// Vercel Serverless Function / Express Handler: /api/display-pix
// Controlador do Display PIX (Cheap Yellow Display / ESP32 CYD 2.8" e 3.5"):
// - GET ?token=dpx_...&rev=...      -> Polling leve do ESP32 CYD (retorna JSON enxuto ou unchanged:true)
// - POST ?webhook=mercadopago...    -> Webhook opcional do Mercado Pago (revalida pagamento na API MP)
// - POST (sessao autenticada)       -> obter_config, salvar_config, atualizar_display, criar_cobranca_mp, consultar_cobranca_mp, testar_mercadopago

import crypto from 'node:crypto';
import { parseServiceAccountEnv } from './_serviceAccount.js';
import { verificarCookieUsuarioAuth, verificarFirebaseIdTokenBearer } from './_authGuard.js';

const RATE_JANELA_MS = 60 * 1000;
const RATE_MAX_POLL_ESP = 180;
const RATE_MAX_WEBHOOK = 90;
const RATE_MAX_PDV = 90;
const TEMPO_EXIBICAO_PAGO_MS = 8000;
const TEMPO_EXPIRACAO_PIX_MS = 10 * 60 * 1000;
const INTERVALO_CHECK_MP_NO_GET_MS = 2500;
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
  const prefixo = texto.slice(0, Math.min(8, Math.max(4, texto.indexOf('-') + 1 || 4)));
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

function montarWebhookUrl(req, lojaId, webhookToken) {
  if (!lojaId || !webhookToken) return '';
  const protoRaw = String(req?.headers?.['x-forwarded-proto'] || '').split(',')[0].trim();
  const host = String(req?.headers?.['x-forwarded-host'] || req?.headers?.host || '').split(',')[0].trim();
  if (!host) return '';
  const proto = protoRaw || (host.includes('localhost') || host.startsWith('127.') ? 'http' : 'https');
  return `${proto}://${host}/api/display-pix?webhook=mercadopago&loja=${encodeURIComponent(
    lojaId
  )}&segredo=${encodeURIComponent(webhookToken)}`;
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

async function consultarColecaoPorCampoAdmin(projectId, accessToken, colecao, campo, valor, limite = 1) {
  const url = `https://firestore.googleapis.com/v1/projects/${projectId}/databases/${encodeURIComponent(process.env.FIREBASE_DATABASE_ID || 'ai-studio-9e85a6f9-5799-4312-8468-162bb462d926')}/documents:runQuery`;
  const resp = await fetch(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      structuredQuery: {
        from: [{ collectionId: colecao }],
        where: {
          fieldFilter: {
            field: { fieldPath: campo },
            op: 'EQUAL',
            value:
              typeof valor === 'number' && Number.isInteger(valor)
                ? { integerValue: String(valor) }
                : { stringValue: String(valor) },
          },
        },
        limit: limite,
      },
    }),
  });
  if (!resp.ok) throw new Error(`Firestore runQuery ${resp.status}`);
  const rows = await resp.json();
  if (!Array.isArray(rows)) return [];
  const docs = [];
  for (const row of rows) {
    if (row?.document) {
      const parsed = extrairDocFirestore(row.document);
      if (parsed) docs.push(parsed);
    }
  }
  return docs;
}

async function consultarStatusPagamentoMercadoPago(mpAccessToken, paymentId) {
  const tokenLimpo = String(mpAccessToken || '').trim();
  const pid = String(paymentId || '').trim();
  if (!tokenLimpo || !pid) {
    return { ok: false, status: '', erro: 'Token ou paymentId ausente.' };
  }
  try {
    const resp = await fetch(
      `https://api.mercadopago.com/v1/payments/${encodeURIComponent(pid)}`,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${tokenLimpo}`,
          'Content-Type': 'application/json',
        },
      }
    );
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      return {
        ok: false,
        status: '',
        erro: data?.message || `Mercado Pago HTTP ${resp.status}`,
      };
    }
    return {
      ok: true,
      status: String(data?.status || '').toLowerCase(),
      statusDetail: String(data?.status_detail || ''),
      transactionAmount: Number(data?.transaction_amount || 0),
    };
  } catch (err) {
    return { ok: false, status: '', erro: err?.message || 'Erro ao consultar Mercado Pago.' };
  }
}

async function garantirConfigDisplayLoja(projectId, accessToken, lojaId) {
  const cfgPath = `display_pix_config/${encodeURIComponent(lojaId)}`;
  const existente = await lerDocFirestoreAdmin(projectId, accessToken, cfgPath).catch(() => null);
  if (existente && existente.displayToken) {
    return existente;
  }
  const novoDoc = {
    lojaId,
    ativo: Boolean(existente?.ativo),
    nomeExibicao: String(existente?.nomeExibicao || '').slice(0, 60),
    displayToken: existente?.displayToken || `dpx_${crypto.randomBytes(24).toString('hex')}`,
    modoConfirmacao: existente?.modoConfirmacao === 'mercadopago' ? 'mercadopago' : 'manual',
    finalizarAutoMercadoPago: existente?.finalizarAutoMercadoPago ?? true,
    mpAccessToken: String(existente?.mpAccessToken || ''),
    mpWebhookToken: existente?.mpWebhookToken || crypto.randomBytes(16).toString('hex'),
    atualizadoEm: Date.now(),
  };
  await gravarDocFirestoreAdmin(projectId, accessToken, cfgPath, novoDoc);
  return novoDoc;
}

function sanitizarConfigParaFrontend(cfgDoc, req, lojaId) {
  const tokenMp = String(cfgDoc?.mpAccessToken || '').trim();
  const webhookToken = String(cfgDoc?.mpWebhookToken || '').trim();
  return {
    lojaId,
    ativo: Boolean(cfgDoc?.ativo),
    nomeExibicao: String(cfgDoc?.nomeExibicao || ''),
    displayToken: String(cfgDoc?.displayToken || ''),
    modoConfirmacao: cfgDoc?.modoConfirmacao === 'mercadopago' ? 'mercadopago' : 'manual',
    finalizarAutoMercadoPago: cfgDoc?.finalizarAutoMercadoPago !== false,
    mercadopagoConfigurado: Boolean(tokenMp),
    mercadopagoTokenMascarado: tokenMp ? mascararSegredo(tokenMp) : '',
    webhookUrl: montarWebhookUrl(req, lojaId, webhookToken),
    atualizadoEm: Number(cfgDoc?.atualizadoEm || 0),
  };
}

function normalizarRespostaEspEstado(estadoDoc, nomePadrao = '') {
  if (!estadoDoc) {
    return {
      status: 'livre',
      valor: 0,
      loja: nomePadrao,
      payload: '',
      txid: '',
      modo: 'chave_estatica',
      rev: 0,
    };
  }
  const agora = Date.now();
  let status = String(estadoDoc.status || 'livre');
  if (status === 'pago' && agora - Number(estadoDoc.atualizadoEm || 0) > TEMPO_EXIBICAO_PAGO_MS) {
    status = 'livre';
  } else if (
    status === 'aguardando_pix' &&
    Number(estadoDoc.expiraEm || 0) > 0 &&
    agora > Number(estadoDoc.expiraEm)
  ) {
    status = 'livre';
  }
  const isLivre = status === 'livre';
  return {
    status,
    valor: isLivre ? 0 : Number(estadoDoc.valor || 0),
    loja: String(estadoDoc.nomeLoja || nomePadrao || ''),
    payload: status === 'aguardando_pix' ? String(estadoDoc.payloadPix || '') : '',
    txid: isLivre ? '' : String(estadoDoc.txid || ''),
    modo: String(estadoDoc.modoCobranca || 'chave_estatica'),
    rev: isLivre && estadoDoc.status !== 'livre' ? 0 : Number(estadoDoc.rev || 0),
  };
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') return res.status(200).end();

  const rawSa = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;
  if (!rawSa) {
    return res.status(503).json({
      configurado: false,
      sucesso: false,
      ok: false,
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
      ok: false,
      erro: `FIREBASE_SERVICE_ACCOUNT_JSON inválido: ${String(err?.message || err || 'formato incorreto')}`,
    });
  }

  const projectId = serviceAccount.project_id;
  const query = obterQueryParams(req);

  try {
    const accessToken = await obterAccessTokenAdmin(serviceAccount);

    // -------------------------------------------------------------------------
    // 1. POLLING DO ESP32 CYD (GET /api/display-pix?token=dpx_...&rev=...)
    // -------------------------------------------------------------------------
    if (req.method === 'GET') {
      if (!checarRateLimitBucket(req, 'poll', RATE_MAX_POLL_ESP)) {
        return res.status(429).json({ ok: false, erro: 'Muitas requisições de polling.' });
      }
      const token = String(query.token || '').trim();
      if (!/^dpx_[a-f0-9]{16,96}$/i.test(token)) {
        return res.status(403).json({ ok: false, erro: 'Token de display inválido.' });
      }

      const estados = await consultarColecaoPorCampoAdmin(
        projectId,
        accessToken,
        'display_pix_estado',
        'displayToken',
        token,
        1
      ).catch(() => []);
      let estadoDoc = estados[0] || null;
      let cfgDoc = null;

      if (!estadoDoc || !compararTempoConstante(token, String(estadoDoc.displayToken || ''))) {
        const configs = await consultarColecaoPorCampoAdmin(
          projectId,
          accessToken,
          'display_pix_config',
          'displayToken',
          token,
          1
        ).catch(() => []);
        cfgDoc = configs[0] || null;
        if (!cfgDoc || !compararTempoConstante(token, String(cfgDoc.displayToken || ''))) {
          return res.status(403).json({ ok: false, erro: 'Display não autorizado ou token revogado.' });
        }
        const lojaCfgId = sanitizarIdDoc(cfgDoc.lojaId || cfgDoc._docId);
        estadoDoc = await lerDocFirestoreAdmin(
          projectId,
          accessToken,
          `display_pix_estado/${encodeURIComponent(lojaCfgId)}`
        ).catch(() => null);
      }

      // Checagem ativa no Mercado Pago se estiver aguardando PIX dinâmico
      const agora = Date.now();
      if (
        estadoDoc &&
        estadoDoc.status === 'aguardando_pix' &&
        estadoDoc.modoCobranca === 'mercadopago' &&
        estadoDoc.cobrancaId &&
        (!estadoDoc.expiraEm || agora <= Number(estadoDoc.expiraEm)) &&
        agora - Number(estadoDoc.ultimaChecagemMpEm || 0) >= INTERVALO_CHECK_MP_NO_GET_MS
      ) {
        const lojaEstId = sanitizarIdDoc(estadoDoc.lojaId || estadoDoc._docId);
        if (!cfgDoc && lojaEstId) {
          cfgDoc = await lerDocFirestoreAdmin(
            projectId,
            accessToken,
            `display_pix_config/${encodeURIComponent(lojaEstId)}`
          ).catch(() => null);
        }
        if (cfgDoc?.mpAccessToken) {
          const mpRes = await consultarStatusPagamentoMercadoPago(
            cfgDoc.mpAccessToken,
            estadoDoc.cobrancaId
          );
          if (mpRes.ok && mpRes.status === 'approved') {
            const novaRev = Date.now();
            const patchPago = {
              status: 'pago',
              rev: novaRev,
              atualizadoEm: novaRev,
              ultimaChecagemMpEm: novaRev,
            };
            await gravarDocFirestoreAdmin(
              projectId,
              accessToken,
              `display_pix_estado/${encodeURIComponent(lojaEstId)}`,
              patchPago
            );
            estadoDoc = { ...estadoDoc, ...patchPago };
          } else {
            await gravarDocFirestoreAdmin(
              projectId,
              accessToken,
              `display_pix_estado/${encodeURIComponent(lojaEstId)}`,
              { ultimaChecagemMpEm: agora }
            ).catch(() => {});
          }
        }
      }

      const resposta = normalizarRespostaEspEstado(estadoDoc, String(cfgDoc?.nomeExibicao || ''));
      const revCliente = String(query.rev || '').trim();
      if (revCliente && revCliente === String(resposta.rev)) {
        return res.status(200).json({ ok: true, unchanged: true, rev: resposta.rev });
      }
      return res.status(200).json({ ok: true, ...resposta });
    }

    if (req.method !== 'POST') {
      return res.status(405).json({ ok: false, sucesso: false, erro: 'Método não permitido.' });
    }

    // -------------------------------------------------------------------------
    // 2. WEBHOOK OPCIONAL MERCADO PAGO (?webhook=mercadopago&loja=...&segredo=...)
    // -------------------------------------------------------------------------
    if (query.webhook === 'mercadopago') {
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
        `display_pix_config/${encodeURIComponent(lojaId)}`
      ).catch(() => null);
      if (!cfgDoc || !compararTempoConstante(segredo, String(cfgDoc.mpWebhookToken || ''))) {
        return res.status(403).json({ ok: false, erro: 'Assinatura de webhook inválida.' });
      }

      const body = req.body || {};
      const paymentId = String(body?.data?.id || body?.id || query['data.id'] || '').trim();
      if (!paymentId || !cfgDoc.mpAccessToken) {
        return res.status(200).json({ ok: true, ignorado: true });
      }

      const mpRes = await consultarStatusPagamentoMercadoPago(cfgDoc.mpAccessToken, paymentId);
      if (!mpRes.ok) {
        return res.status(200).json({ ok: true, aprovado: false });
      }

      if (mpRes.status === 'approved') {
        const estadoPath = `display_pix_estado/${encodeURIComponent(lojaId)}`;
        const estadoAtual = await lerDocFirestoreAdmin(projectId, accessToken, estadoPath).catch(() => null);
        const mesmaCobranca = estadoAtual?.cobrancaId && String(estadoAtual.cobrancaId) === paymentId;
        const aguardando = estadoAtual?.status === 'aguardando_pix';
        if (mesmaCobranca || aguardando) {
          const agora = Date.now();
          await gravarDocFirestoreAdmin(projectId, accessToken, estadoPath, {
            lojaId,
            displayToken: String(cfgDoc.displayToken || ''),
            status: 'pago',
            cobrancaId: paymentId,
            rev: agora,
            atualizadoEm: agora,
            ultimaChecagemMpEm: agora,
          });
        }
      }
      return res.status(200).json({ ok: true, aprovado: mpRes.status === 'approved' });
    }

    // -------------------------------------------------------------------------
    // 3. AÇÕES AUTENTICADAS DO PDV DA LOJA
    // -------------------------------------------------------------------------
    if (!checarRateLimitBucket(req, 'pdv', RATE_MAX_PDV)) {
      return res.status(429).json({
        configurado: true,
        sucesso: false,
        erro: 'Muitas requisições ao Display PIX. Aguarde alguns segundos.',
      });
    }

    const sessao =
      verificarCookieUsuarioAuth(req) || (await verificarFirebaseIdTokenBearer(req));
    if (!sessao || (!sessao.is_master && !sessao.lojaId)) {
      return res.status(401).json({
        configurado: true,
        sucesso: false,
        erro: 'Sessão autenticada obrigatória para controlar o Display PIX.',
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
        erro: 'Sem permissão para gerenciar o Display PIX de outra loja.',
      });
    }

    const podeConfigurarAvancado = Boolean(
      sessao.is_master || ['admin_loja', 'admin', 'gerente'].includes(String(sessao.role || ''))
    );

    if (acao === 'obter_config') {
      const cfgDoc = await garantirConfigDisplayLoja(projectId, accessToken, lojaId);
      const estadoDoc = await lerDocFirestoreAdmin(
        projectId,
        accessToken,
        `display_pix_estado/${encodeURIComponent(lojaId)}`
      ).catch(() => null);
      return res.status(200).json({
        configurado: true,
        sucesso: true,
        config: sanitizarConfigParaFrontend(cfgDoc, req, lojaId),
        estado: normalizarRespostaEspEstado(estadoDoc, String(cfgDoc.nomeExibicao || '')),
      });
    }

    if (acao === 'salvar_config') {
      if (!podeConfigurarAvancado) {
        return res.status(403).json({
          configurado: true,
          sucesso: false,
          erro: 'Apenas administrador ou gerente pode alterar as configurações do Display PIX.',
        });
      }
      const cfgAtual = await garantirConfigDisplayLoja(projectId, accessToken, lojaId);
      const displayTokenFinal = body.regenerarToken
        ? `dpx_${crypto.randomBytes(24).toString('hex')}`
        : String(cfgAtual.displayToken);
      let mpAccessTokenFinal = String(cfgAtual.mpAccessToken || '');
      if (body.limparMpToken) {
        mpAccessTokenFinal = '';
      } else if (typeof body.mpAccessToken === 'string' && body.mpAccessToken.trim()) {
        mpAccessTokenFinal = body.mpAccessToken.trim().slice(0, 300);
      }

      const novaCfg = {
        lojaId,
        ativo: Boolean(body.ativo),
        nomeExibicao: String(body.nomeExibicao ?? cfgAtual.nomeExibicao ?? '').trim().slice(0, 60),
        displayToken: displayTokenFinal,
        modoConfirmacao: body.modoConfirmacao === 'mercadopago' ? 'mercadopago' : 'manual',
        finalizarAutoMercadoPago:
          body.finalizarAutoMercadoPago !== undefined
            ? Boolean(body.finalizarAutoMercadoPago)
            : cfgAtual.finalizarAutoMercadoPago !== false,
        mpAccessToken: mpAccessTokenFinal,
        mpWebhookToken: String(cfgAtual.mpWebhookToken || crypto.randomBytes(16).toString('hex')),
        atualizadoEm: Date.now(),
      };

      await gravarDocFirestoreAdmin(
        projectId,
        accessToken,
        `display_pix_config/${encodeURIComponent(lojaId)}`,
        novaCfg
      );

      // Mantém displayToken sincronizado no documento de estado em tempo real
      await gravarDocFirestoreAdmin(
        projectId,
        accessToken,
        `display_pix_estado/${encodeURIComponent(lojaId)}`,
        {
          lojaId,
          displayToken: displayTokenFinal,
          nomeLoja: novaCfg.nomeExibicao,
          rev: Date.now(),
          atualizadoEm: Date.now(),
        }
      );

      return res.status(200).json({
        configurado: true,
        sucesso: true,
        config: sanitizarConfigParaFrontend(novaCfg, req, lojaId),
      });
    }

    if (acao === 'atualizar_display') {
      const status = String(body.status || 'livre').trim();
      if (!['livre', 'aguardando_pix', 'pago'].includes(status)) {
        return res.status(400).json({ configurado: true, sucesso: false, erro: 'Status de display inválido.' });
      }
      const cfgDoc = await garantirConfigDisplayLoja(projectId, accessToken, lojaId);
      const agora = Date.now();
      const valorNum = Number(body.valor || 0);
      const novoEstado = {
        lojaId,
        displayToken: String(cfgDoc.displayToken),
        status,
        valor: status === 'livre' ? 0 : Number.isFinite(valorNum) && valorNum >= 0 ? Number(valorNum.toFixed(2)) : 0,
        payloadPix: status === 'aguardando_pix' ? String(body.payloadPix || '').trim().slice(0, 600) : '',
        nomeLoja: String(body.nomeLoja || cfgDoc.nomeExibicao || 'LOJA').trim().slice(0, 60),
        txid: status === 'livre' ? '' : String(body.txid || '').trim().slice(0, 40),
        modoCobranca: 'chave_estatica',
        cobrancaId: '',
        rev: agora,
        atualizadoEm: agora,
        expiraEm: status === 'aguardando_pix' ? agora + TEMPO_EXPIRACAO_PIX_MS : 0,
        ultimaChecagemMpEm: 0,
      };
      await gravarDocFirestoreAdmin(
        projectId,
        accessToken,
        `display_pix_estado/${encodeURIComponent(lojaId)}`,
        novoEstado
      );
      return res.status(200).json({
        configurado: true,
        sucesso: true,
        estado: normalizarRespostaEspEstado(novoEstado, novaCfgFallbackNome(cfgDoc)),
      });
    }

    if (acao === 'criar_cobranca_mp') {
      const cfgDoc = await garantirConfigDisplayLoja(projectId, accessToken, lojaId);
      const mpToken = String(cfgDoc.mpAccessToken || '').trim();
      if (!mpToken) {
        return res.status(400).json({
          configurado: true,
          sucesso: false,
          erro: 'Access Token do Mercado Pago não configurado para esta loja.',
        });
      }

      const valor = Number(Number(body.valor || 0).toFixed(2));
      if (!Number.isFinite(valor) || valor <= 0) {
        return res.status(400).json({
          configurado: true,
          sucesso: false,
          erro: 'Informe um valor maior que zero para gerar cobrança PIX no Mercado Pago.',
        });
      }

      const nomeLoja = String(body.nomeLoja || cfgDoc.nomeExibicao || 'PDV Loja').trim().slice(0, 60);
      const descricao = String(body.descricao || `Venda PIX - ${nomeLoja}`).trim().slice(0, 120);
      const refExterna = String(body.txid || `pdv_${lojaId}_${Date.now()}`).trim().slice(0, 60);
      const webhookUrl = montarWebhookUrl(req, lojaId, String(cfgDoc.mpWebhookToken || ''));
      const payerEmail = String(body.emailPagador || 'cliente@pdv.local').trim();

      const mpPayload = {
        transaction_amount: valor,
        payment_method_id: 'pix',
        description: descricao,
        external_reference: refExterna,
        payer: {
          email: payerEmail,
        },
        ...(webhookUrl.startsWith('https://') ? { notification_url: webhookUrl } : {}),
      };

      const mpResp = await fetch('https://api.mercadopago.com/v1/payments', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${mpToken}`,
          'Content-Type': 'application/json',
          'X-Idempotency-Key': `${lojaId}_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
        },
        body: JSON.stringify(mpPayload),
      });
      const mpJson = await mpResp.json().catch(() => ({}));
      const qrCode = String(mpJson?.point_of_interaction?.transaction_data?.qr_code || '').trim();
      const cobrancaId = String(mpJson?.id || '').trim();

      if (!mpResp.ok || !qrCode || !cobrancaId) {
        return res.status(mpResp.status >= 400 ? mpResp.status : 502).json({
          configurado: true,
          sucesso: false,
          erro: mpJson?.message || 'Mercado Pago não retornou o código PIX.',
        });
      }

      const agora = Date.now();
      const novoEstado = {
        lojaId,
        displayToken: String(cfgDoc.displayToken),
        status: 'aguardando_pix',
        valor,
        payloadPix: qrCode.slice(0, 600),
        nomeLoja,
        txid: refExterna.slice(0, 40),
        modoCobranca: 'mercadopago',
        cobrancaId,
        rev: agora,
        atualizadoEm: agora,
        expiraEm: agora + TEMPO_EXPIRACAO_PIX_MS,
        ultimaChecagemMpEm: agora,
      };
      await gravarDocFirestoreAdmin(
        projectId,
        accessToken,
        `display_pix_estado/${encodeURIComponent(lojaId)}`,
        novoEstado
      );

      return res.status(200).json({
        configurado: true,
        sucesso: true,
        cobrancaId,
        payloadPix: qrCode,
        valor,
        status: 'aguardando_pix',
      });
    }

    if (acao === 'consultar_cobranca_mp') {
      const cfgDoc = await garantirConfigDisplayLoja(projectId, accessToken, lojaId);
      const mpToken = String(cfgDoc.mpAccessToken || '').trim();
      const estadoPath = `display_pix_estado/${encodeURIComponent(lojaId)}`;
      const estadoAtual = await lerDocFirestoreAdmin(projectId, accessToken, estadoPath).catch(() => null);
      const cobrancaId = String(body.cobrancaId || estadoAtual?.cobrancaId || '').trim();
      if (!mpToken || !cobrancaId) {
        return res.status(400).json({
          configurado: true,
          sucesso: false,
          erro: 'Token Mercado Pago ou cobrança não informados.',
        });
      }

      if (estadoAtual?.status === 'pago' && String(estadoAtual?.cobrancaId || '') === cobrancaId) {
        return res.status(200).json({
          configurado: true,
          sucesso: true,
          pago: true,
          status: 'pago',
          cobrancaId,
        });
      }

      const mpRes = await consultarStatusPagamentoMercadoPago(mpToken, cobrancaId);
      if (!mpRes.ok) {
        return res.status(502).json({
          configurado: true,
          sucesso: false,
          erro: mpRes.erro || 'Não foi possível consultar o status no Mercado Pago.',
        });
      }

      if (mpRes.status === 'approved') {
        const agora = Date.now();
        await gravarDocFirestoreAdmin(projectId, accessToken, estadoPath, {
          lojaId,
          displayToken: String(cfgDoc.displayToken),
          status: 'pago',
          cobrancaId,
          rev: agora,
          atualizadoEm: agora,
          ultimaChecagemMpEm: agora,
        });
        return res.status(200).json({
          configurado: true,
          sucesso: true,
          pago: true,
          status: 'pago',
          cobrancaId,
        });
      }

      return res.status(200).json({
        configurado: true,
        sucesso: true,
        pago: false,
        status: mpRes.status || 'pending',
        cobrancaId,
      });
    }

    if (acao === 'testar_mercadopago') {
      if (!podeConfigurarAvancado) {
        return res.status(403).json({
          configurado: true,
          sucesso: false,
          erro: 'Sem permissão para testar integração bancária.',
        });
      }
      const cfgDoc = await garantirConfigDisplayLoja(projectId, accessToken, lojaId);
      const tokenTeste = String(body.mpAccessToken || cfgDoc.mpAccessToken || '').trim();
      if (!tokenTeste) {
        return res.status(400).json({
          configurado: true,
          sucesso: false,
          erro: 'Informe o Access Token do Mercado Pago para testar.',
        });
      }

      const mpResp = await fetch('https://api.mercadopago.com/users/me', {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${tokenTeste}`,
          'Content-Type': 'application/json',
        },
      });
      const mpJson = await mpResp.json().catch(() => ({}));
      if (!mpResp.ok || !mpJson?.id) {
        return res.status(400).json({
          configurado: true,
          sucesso: false,
          erro: mpJson?.message || 'Access Token do Mercado Pago inválido ou expirado.',
        });
      }
      return res.status(200).json({
        configurado: true,
        sucesso: true,
        conta: {
          id: mpJson.id,
          nickname: String(mpJson.nickname || ''),
          email: String(mpJson.email || ''),
        },
      });
    }

    return res.status(400).json({ configurado: true, sucesso: false, erro: `Ação desconhecida: ${acao}` });
  } catch (err) {
    console.error('[api/display-pix] Erro:', err);
    return res.status(500).json({
      configurado: true,
      sucesso: false,
      ok: false,
      erro: err?.message || 'Erro interno no serviço Display PIX.',
    });
  }
}

function novaCfgFallbackNome(cfgDoc) {
  return String(cfgDoc?.nomeExibicao || '');
}
