// Vercel Serverless Function / Express Handler: /api/pix-online
// PIX Automático Multi-Banco por Loja (Mercado Pago, Woovi/OpenPix, Asaas, PagBank):
// - POST ?webhook=<provedor>&loja=<lojaId>&segredo=<secret> -> Webhook com revalidação obrigatória na API do banco
// - POST acao pública Delivery (status_publico_delivery, criar_cobranca_delivery, consultar_cobranca_delivery)
// - POST sessão autenticada PDV/Loja (obter_config, salvar_config, testar_conexao, criar_cobranca, consultar_cobranca, cancelar_cobranca)

import crypto from 'node:crypto';
import { parseServiceAccountEnv } from './_serviceAccount.js';
import { verificarCookieUsuarioAuth, verificarFirebaseIdTokenBearer } from './_authGuard.js';
import { resolverDocumentoLojaPorSlugOuId } from './_lojaLookup.js';
import {
  PROVEDORES_PIX_ONLINE,
  STATUS_PIX_ONLINE,
  compararTempoConstantePix,
  descreverProvedorPixOnlineServer,
  extrairDadosCobrancaCriadaPixOnline,
  extrairErroApiProvedor,
  extrairReferenciaWebhookPix,
  limparDigitosDocumento,
  mascararSegredoPix,
  montarPayloadCobrancaPixOnline,
  montarWebhookUrlPixOnline,
  normalizarAmbientePixOnline,
  normalizarProvedorPixOnline,
  normalizarStatusPixOnline,
  obterBaseUrlProvedorPix,
  validarConfigPixOnlineParaCobranca,
  validarValorPagoConfirmado,
} from './_pixOnlineUtils.js';

const RATE_JANELA_MS = 60 * 1000;
const RATE_MAX_WEBHOOK = 120;
const RATE_MAX_DELIVERY = 90;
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

function obterOriginRequisicao(req) {
  const protoRaw = String(req?.headers?.['x-forwarded-proto'] || '').split(',')[0].trim();
  const host = String(req?.headers?.['x-forwarded-host'] || req?.headers?.host || '').split(',')[0].trim();
  if (!host) return '';
  const proto = protoRaw || (host.includes('localhost') || host.startsWith('127.') ? 'http' : 'https');
  return `${proto}://${host}`;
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
  return extrairDocFirestore(await resp.json());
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

async function consultarColecaoPorCampoAdmin(projectId, accessToken, colecao, campo, valor, limite = 10) {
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

async function resolverLojaCanonica(projectId, accessToken, lojaIdOuSlug) {
  return resolverDocumentoLojaPorSlugOuId({
    slugOuId: lojaIdOuSlug,
    lerDocPorId: (id) =>
      lerDocFirestoreAdmin(projectId, accessToken, `assistencias/${encodeURIComponent(id)}`).catch(() => null),
    buscarPorSlug: (slug) =>
      consultarColecaoPorCampoAdmin(projectId, accessToken, 'assistencias', 'slug', slug, 10).catch(() => []),
  });
}

function obterHeadersProvedor(provedor, apiToken, extraHeaders = {}) {
  const prov = normalizarProvedorPixOnline(provedor);
  const token = String(apiToken || '').trim();
  const base = {
    'Content-Type': 'application/json',
    ...extraHeaders,
  };
  if (prov === PROVEDORES_PIX_ONLINE.WOOVI) {
    return { ...base, Authorization: token };
  }
  if (prov === PROVEDORES_PIX_ONLINE.ASAAS) {
    return { ...base, access_token: token, 'User-Agent': 'EstoqueMobilePDV/1.0' };
  }
  return { ...base, Authorization: `Bearer ${token}` };
}

async function garantirConfigPixOnlineLoja(projectId, accessToken, lojaId) {
  const cfgPath = `config_pix_online/${encodeURIComponent(lojaId)}`;
  const existente = await lerDocFirestoreAdmin(projectId, accessToken, cfgPath).catch(() => null);
  if (existente && existente.webhookSecret) {
    return existente;
  }
  const novoDoc = {
    lojaId,
    ativo: Boolean(existente?.ativo),
    ativoNoDelivery: existente?.ativoNoDelivery !== false,
    provedor: normalizarProvedorPixOnline(existente?.provedor),
    ambiente: normalizarAmbientePixOnline(existente?.ambiente),
    finalizarAutoAoAprovar: existente?.finalizarAutoAoAprovar !== false,
    expiracaoSegundos: Number(existente?.expiracaoSegundos || 600) || 600,
    apiToken: String(existente?.apiToken || ''),
    asaasChavePix: String(existente?.asaasChavePix || ''),
    pagbankDocumentoPadrao: String(existente?.pagbankDocumentoPadrao || ''),
    webhookSecret: existente?.webhookSecret || crypto.randomBytes(18).toString('hex'),
    atualizadoEm: Date.now(),
  };
  await gravarDocFirestoreAdmin(projectId, accessToken, cfgPath, novoDoc);
  return novoDoc;
}

function sanitizarConfigParaFrontend(cfgDoc, req, lojaId, incluirWebhookUrl = false) {
  const apiToken = String(cfgDoc?.apiToken || '').trim();
  const provedor = normalizarProvedorPixOnline(cfgDoc?.provedor);
  const webhookUrl = incluirWebhookUrl
    ? montarWebhookUrlPixOnline({
        origin: obterOriginRequisicao(req),
        provedor,
        lojaId,
        webhookSecret: String(cfgDoc?.webhookSecret || ''),
      })
    : undefined;
  return {
    lojaId,
    ativo: Boolean(cfgDoc?.ativo),
    ativoNoDelivery: cfgDoc?.ativoNoDelivery !== false,
    provedor,
    ambiente: normalizarAmbientePixOnline(cfgDoc?.ambiente),
    finalizarAutoAoAprovar: cfgDoc?.finalizarAutoAoAprovar !== false,
    expiracaoSegundos: Number(cfgDoc?.expiracaoSegundos || 600) || 600,
    tokenConfigurado: Boolean(apiToken),
    tokenMascarado: apiToken ? mascararSegredoPix(apiToken) : '',
    asaasChavePix: String(cfgDoc?.asaasChavePix || ''),
    pagbankDocumentoPadrao: String(cfgDoc?.pagbankDocumentoPadrao || ''),
    ...(webhookUrl !== undefined ? { webhookUrl } : {}),
    atualizadoEm: Number(cfgDoc?.atualizadoEm || 0),
  };
}

function sanitizarCobrancaParaFrontend(cobrancaDoc) {
  if (!cobrancaDoc) return null;
  return {
    cobrancaId: String(cobrancaDoc.id || cobrancaDoc._docId || ''),
    provedorId: String(cobrancaDoc.provedorId || ''),
    externalRef: String(cobrancaDoc.externalRef || ''),
    provedor: normalizarProvedorPixOnline(cobrancaDoc.provedor),
    provedorNome: descreverProvedorPixOnlineServer(cobrancaDoc.provedor),
    ambiente: normalizarAmbientePixOnline(cobrancaDoc.ambiente),
    valor: Number(cobrancaDoc.valor || 0),
    qrCode: String(cobrancaDoc.qrCode || ''),
    qrCodeBase64: String(cobrancaDoc.qrCodeBase64 || ''),
    linkPagamento: String(cobrancaDoc.linkPagamento || ''),
    status: String(cobrancaDoc.status || STATUS_PIX_ONLINE.PENDENTE),
    pago: cobrancaDoc.status === STATUS_PIX_ONLINE.PAGO,
    origem: String(cobrancaDoc.origem || 'pdv'),
    criadoEm: Number(cobrancaDoc.criadoEm || 0),
    expiraEm: Number(cobrancaDoc.expiraEm || 0),
    pagoEm: Number(cobrancaDoc.pagoEm || 0),
  };
}

async function criarCobrancaNoProvedor({ cfgDoc, valor, descricao, externalRef, webhookUrl, emailPagador }) {
  const prov = normalizarProvedorPixOnline(cfgDoc.provedor);
  const amb = normalizarAmbientePixOnline(cfgDoc.ambiente);
  const baseUrl = obterBaseUrlProvedorPix(prov, amb);
  const expiracaoSegundos = Number(cfgDoc.expiracaoSegundos || 600) || 600;

  const payload = montarPayloadCobrancaPixOnline({
    provedor: prov,
    valor,
    descricao,
    externalRef,
    expiracaoSegundos,
    webhookUrl,
    asaasChavePix: cfgDoc.asaasChavePix,
    pagbankDocumentoPadrao: cfgDoc.pagbankDocumentoPadrao,
    emailPagador,
  });

  let endpoint = `${baseUrl}/v1/payments`;
  const extraHeaders = {};
  if (prov === PROVEDORES_PIX_ONLINE.MERCADOPAGO) {
    extraHeaders['X-Idempotency-Key'] = `${externalRef}_${crypto.randomBytes(4).toString('hex')}`;
  } else if (prov === PROVEDORES_PIX_ONLINE.WOOVI) {
    endpoint = `${baseUrl}/api/v1/charge`;
  } else if (prov === PROVEDORES_PIX_ONLINE.ASAAS) {
    endpoint = `${baseUrl}/v3/pix/qrCodes/static`;
  } else if (prov === PROVEDORES_PIX_ONLINE.PAGBANK) {
    endpoint = `${baseUrl}/orders`;
  }

  const resp = await fetch(endpoint, {
    method: 'POST',
    headers: obterHeadersProvedor(prov, cfgDoc.apiToken, extraHeaders),
    body: JSON.stringify(payload),
  });
  const respJson = await resp.json().catch(() => ({}));
  if (!resp.ok) {
    return {
      ok: false,
      httpStatus: resp.status,
      erro: extrairErroApiProvedor(respJson, `${descreverProvedorPixOnlineServer(prov)} HTTP ${resp.status}`),
    };
  }
  const extraido = extrairDadosCobrancaCriadaPixOnline(prov, respJson, externalRef);
  if (!extraido.ok) {
    return { ok: false, httpStatus: 502, erro: extraido.erro };
  }
  return {
    ok: true,
    ...extraido,
    expiracaoSegundos,
  };
}

async function reconsultarCobrancaNoProvedor(cfgDoc, cobrancaDoc, extraPaymentId = '') {
  const prov = normalizarProvedorPixOnline(cobrancaDoc.provedor || cfgDoc.provedor);
  const amb = normalizarAmbientePixOnline(cobrancaDoc.ambiente || cfgDoc.ambiente);
  const baseUrl = obterBaseUrlProvedorPix(prov, amb);
  const token = String(cfgDoc.apiToken || '').trim();
  const provedorId = String(cobrancaDoc.provedorId || '').trim();
  const externalRef = String(cobrancaDoc.externalRef || '').trim();

  if (!token) {
    return { ok: false, erro: 'Token do provedor PIX não configurado na loja.' };
  }

  try {
    if (prov === PROVEDORES_PIX_ONLINE.WOOVI) {
      const idConsulta = provedorId || externalRef;
      const resp = await fetch(`${baseUrl}/api/v1/charge/${encodeURIComponent(idConsulta)}`, {
        method: 'GET',
        headers: obterHeadersProvedor(prov, token),
      });
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        return { ok: false, erro: extrairErroApiProvedor(json, `Woovi HTTP ${resp.status}`) };
      }
      return { ok: true, ...normalizarStatusPixOnline(prov, json) };
    }

    if (prov === PROVEDORES_PIX_ONLINE.ASAAS) {
      // Se veio payment.id pelo webhook, consulta diretamente o pagamento individual e valida vínculo
      const pid = String(extraPaymentId || cobrancaDoc.asaasPaymentId || '').trim();
      if (pid) {
        const respPay = await fetch(`${baseUrl}/v3/payments/${encodeURIComponent(pid)}`, {
          method: 'GET',
          headers: obterHeadersProvedor(prov, token),
        });
        const payJson = await respPay.json().catch(() => ({}));
        if (respPay.ok && payJson?.id) {
          const pertenceACobranca =
            (provedorId && String(payJson.pixQrCodeId || '').trim() === provedorId) ||
            (externalRef && String(payJson.externalReference || '').trim() === externalRef);
          if (pertenceACobranca) {
            return {
              ok: true,
              ...normalizarStatusPixOnline(prov, payJson),
              asaasPaymentId: String(payJson.id),
            };
          }
        }
      }

      const respLista = await fetch(
        `${baseUrl}/v3/payments?externalReference=${encodeURIComponent(externalRef)}&limit=5`,
        {
          method: 'GET',
          headers: obterHeadersProvedor(prov, token),
        }
      );
      const listaJson = await respLista.json().catch(() => ({}));
      if (!respLista.ok) {
        return { ok: false, erro: extrairErroApiProvedor(listaJson, `Asaas HTTP ${respLista.status}`) };
      }
      const norm = normalizarStatusPixOnline(prov, listaJson, { provedorId, externalRef });
      const encontrado = Array.isArray(listaJson?.data)
        ? listaJson.data.find(
            (item) =>
              (provedorId && String(item?.pixQrCodeId || '') === provedorId) ||
              (externalRef && String(item?.externalReference || '') === externalRef)
          )
        : null;
      return {
        ok: true,
        ...norm,
        ...(encontrado?.id ? { asaasPaymentId: String(encontrado.id) } : {}),
      };
    }

    if (prov === PROVEDORES_PIX_ONLINE.PAGBANK) {
      const resp = await fetch(`${baseUrl}/orders/${encodeURIComponent(provedorId)}`, {
        method: 'GET',
        headers: obterHeadersProvedor(prov, token),
      });
      const json = await resp.json().catch(() => ({}));
      if (!resp.ok) {
        return { ok: false, erro: extrairErroApiProvedor(json, `PagBank HTTP ${resp.status}`) };
      }
      return { ok: true, ...normalizarStatusPixOnline(prov, json) };
    }

    // Mercado Pago
    const resp = await fetch(`${baseUrl}/v1/payments/${encodeURIComponent(provedorId)}`, {
      method: 'GET',
      headers: obterHeadersProvedor(prov, token),
    });
    const json = await resp.json().catch(() => ({}));
    if (!resp.ok) {
      return { ok: false, erro: extrairErroApiProvedor(json, `Mercado Pago HTTP ${resp.status}`) };
    }
    return { ok: true, ...normalizarStatusPixOnline(prov, json) };
  } catch (err) {
    return { ok: false, erro: err?.message || 'Erro de comunicação ao consultar status no banco.' };
  }
}

async function cancelarCobrancaNoProvedor(cfgDoc, cobrancaDoc) {
  const prov = normalizarProvedorPixOnline(cobrancaDoc.provedor || cfgDoc.provedor);
  const amb = normalizarAmbientePixOnline(cobrancaDoc.ambiente || cfgDoc.ambiente);
  const baseUrl = obterBaseUrlProvedorPix(prov, amb);
  const token = String(cfgDoc.apiToken || '').trim();
  const provedorId = String(cobrancaDoc.provedorId || '').trim();
  const externalRef = String(cobrancaDoc.externalRef || '').trim();
  if (!token) return;

  try {
    if (prov === PROVEDORES_PIX_ONLINE.MERCADOPAGO && provedorId) {
      await fetch(`${baseUrl}/v1/payments/${encodeURIComponent(provedorId)}`, {
        method: 'PUT',
        headers: obterHeadersProvedor(prov, token),
        body: JSON.stringify({ status: 'cancelled' }),
      });
    } else if (prov === PROVEDORES_PIX_ONLINE.WOOVI && (provedorId || externalRef)) {
      await fetch(`${baseUrl}/api/v1/charge/${encodeURIComponent(provedorId || externalRef)}`, {
        method: 'DELETE',
        headers: obterHeadersProvedor(prov, token),
      });
    } else if (prov === PROVEDORES_PIX_ONLINE.ASAAS && provedorId) {
      await fetch(`${baseUrl}/v3/pix/qrCodes/static/${encodeURIComponent(provedorId)}`, {
        method: 'DELETE',
        headers: obterHeadersProvedor(prov, token),
      });
    }
  } catch {
    // Falha no cancelamento remoto não deve impedir cancelamento local na loja
  }
}

async function publicarEstadoDisplaySeAtivo(projectId, accessToken, lojaId, estadoPatch) {
  try {
    const dispCfg = await lerDocFirestoreAdmin(
      projectId,
      accessToken,
      `display_pix_config/${encodeURIComponent(lojaId)}`
    ).catch(() => null);
    if (!dispCfg?.ativo || !dispCfg?.displayToken) return;
    await gravarDocFirestoreAdmin(
      projectId,
      accessToken,
      `display_pix_estado/${encodeURIComponent(lojaId)}`,
      {
        ...estadoPatch,
        lojaId,
        displayToken: String(dispCfg.displayToken),
        nomeLoja: String(estadoPatch.nomeLoja || dispCfg.nomeExibicao || 'LOJA').slice(0, 60),
      }
    );
  } catch {}
}

async function aplicarConfirmacaoPagamentoPix({
  projectId,
  accessToken,
  lojaId,
  cobrancaDoc,
  statusNormalizado,
  valorPagoConfirmado = 0,
  viaWebhook = false,
  asaasPaymentId = '',
}) {
  const agora = Date.now();
  const jaEstavaPago = cobrancaDoc.status === STATUS_PIX_ONLINE.PAGO;
  let statusFinal = jaEstavaPago ? STATUS_PIX_ONLINE.PAGO : statusNormalizado;

  if (statusFinal === STATUS_PIX_ONLINE.PAGO && !jaEstavaPago) {
    if (!validarValorPagoConfirmado(cobrancaDoc.valor, valorPagoConfirmado)) {
      statusFinal = STATUS_PIX_ONLINE.PENDENTE;
    }
  }

  const patchCobranca = {
    status: statusFinal,
    ultimaChecagemEm: agora,
    ...(asaasPaymentId ? { asaasPaymentId } : {}),
    ...(statusFinal === STATUS_PIX_ONLINE.PAGO && !jaEstavaPago
      ? {
          pagoEm: agora,
          confirmadoVia: viaWebhook ? 'webhook' : 'polling',
          valorPagoConfirmado: Number(valorPagoConfirmado || cobrancaDoc.valor || 0),
        }
      : {}),
  };

  const cobrancaAtualizada = await gravarDocFirestoreAdmin(
    projectId,
    accessToken,
    `cobrancas_pix_online/${encodeURIComponent(cobrancaDoc.id)}`,
    patchCobranca
  );

  if (statusFinal === STATUS_PIX_ONLINE.PAGO) {
    // 1. Se for cobrança de pedido Delivery, marca pagamentoConfirmado = true automaticamente
    const pedidoId = sanitizarIdDoc(cobrancaDoc.pedidoDeliveryId);
    if (pedidoId) {
      const pedidoDoc = await lerDocFirestoreAdmin(
        projectId,
        accessToken,
        `pedidos_delivery/${encodeURIComponent(pedidoId)}`
      ).catch(() => null);
      if (pedidoDoc && !pedidoDoc.pagamentoConfirmado) {
        const lojaDoPedido = sanitizarIdDoc(pedidoDoc.supermercadoId || pedidoDoc.lojaId);
        if (!lojaDoPedido || lojaDoPedido === lojaId) {
          await gravarDocFirestoreAdmin(
            projectId,
            accessToken,
            `pedidos_delivery/${encodeURIComponent(pedidoId)}`,
            {
              pagamentoConfirmado: true,
              pagamentoConfirmadoEm: agora,
              pagamentoProvedor: normalizarProvedorPixOnline(cobrancaDoc.provedor),
              pagamentoCobrancaId: cobrancaDoc.id,
            }
          ).catch(() => {});
        }
      }
    }

    // 2. Se for PDV/Comanda e a loja usar Display PIX CYD, muda a telinha para "PAGO ✓"
    if (cobrancaDoc.origem !== 'delivery') {
      const estadoAtual = await lerDocFirestoreAdmin(
        projectId,
        accessToken,
        `display_pix_estado/${encodeURIComponent(lojaId)}`
      ).catch(() => null);
      const mesmaCobrancaNoDisplay =
        estadoAtual &&
        (String(estadoAtual.cobrancaId || '') === cobrancaDoc.id ||
          String(estadoAtual.cobrancaId || '') === String(cobrancaDoc.provedorId || '') ||
          estadoAtual.status === 'aguardando_pix');
      if (mesmaCobrancaNoDisplay) {
        await publicarEstadoDisplaySeAtivo(projectId, accessToken, lojaId, {
          status: 'pago',
          cobrancaId: cobrancaDoc.id,
          rev: agora,
          atualizadoEm: agora,
          ultimaChecagemMpEm: agora,
        });
      }
    }
  }

  return cobrancaAtualizada || { ...cobrancaDoc, ...patchCobranca };
}

async function localizarCobrancaPorWebhook(projectId, accessToken, lojaId, provedor, ref) {
  if (ref.provedorId) {
    const porProvedor = await consultarColecaoPorCampoAdmin(
      projectId,
      accessToken,
      'cobrancas_pix_online',
      'provedorId',
      ref.provedorId,
      10
    ).catch(() => []);
    const valida = porProvedor.find(
      (doc) => String(doc.lojaId || '') === lojaId && normalizarProvedorPixOnline(doc.provedor) === provedor
    );
    if (valida) return valida;
  }

  if (ref.externalRef) {
    const porRef = await consultarColecaoPorCampoAdmin(
      projectId,
      accessToken,
      'cobrancas_pix_online',
      'externalRef',
      ref.externalRef,
      10
    ).catch(() => []);
    const validaRef = porRef.find(
      (doc) => String(doc.lojaId || '') === lojaId && normalizarProvedorPixOnline(doc.provedor) === provedor
    );
    if (validaRef) return validaRef;
  }

  return null;
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'POST, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');

  if (req.method === 'OPTIONS') return res.status(200).end();
  if (req.method !== 'POST') {
    return res.status(405).json({ configurado: false, sucesso: false, ok: false, erro: 'Método não permitido. Use POST.' });
  }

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

    // =========================================================================
    // 1. WEBHOOK MULTI-BANCO ISOLADO POR LOJA
    //    POST /api/pix-online?webhook=<provedor>&loja=<lojaId>&segredo=<secret>
    // =========================================================================
    if (query.webhook) {
      if (!checarRateLimitBucket(req, 'pix_webhook', RATE_MAX_WEBHOOK)) {
        return res.status(429).json({ ok: false, erro: 'Muitas notificações de webhook.' });
      }
      const provedorWebhook = normalizarProvedorPixOnline(query.webhook);
      const lojaId = sanitizarIdDoc(query.loja);
      const segredo = String(query.segredo || '').trim();
      if (!lojaId || !segredo) {
        return res.status(403).json({ ok: false, erro: 'Parâmetros de webhook inválidos.' });
      }

      const cfgDoc = await lerDocFirestoreAdmin(
        projectId,
        accessToken,
        `config_pix_online/${encodeURIComponent(lojaId)}`
      ).catch(() => null);
      if (!cfgDoc || !compararTempoConstantePix(segredo, String(cfgDoc.webhookSecret || ''))) {
        return res.status(403).json({ ok: false, erro: 'Assinatura de webhook inválida.' });
      }

      const body = req.body && typeof req.body === 'object' ? req.body : {};
      // Ping de verificação enviado pelo Woovi/Asaas ao cadastrar a URL
      if (
        body.evento === 'teste_webhook' ||
        String(body.event || '').toUpperCase().includes('WEBHOOK_VERIFICATION')
      ) {
        return res.status(200).json({ ok: true, verificacao: true });
      }

      const ref = extrairReferenciaWebhookPix(provedorWebhook, body, query);
      if (!ref.provedorId && !ref.externalRef) {
        return res.status(200).json({ ok: true, ignorado: true });
      }

      const cobrancaDoc = await localizarCobrancaPorWebhook(
        projectId,
        accessToken,
        lojaId,
        provedorWebhook,
        ref
      );
      if (!cobrancaDoc) {
        return res.status(200).json({ ok: true, ignorado: true, motivo: 'cobranca_nao_localizada' });
      }

      if (cobrancaDoc.status === STATUS_PIX_ONLINE.PAGO) {
        return res.status(200).json({ ok: true, pago: true, idempotente: true, status: STATUS_PIX_ONLINE.PAGO });
      }

      // Nunca confia no payload cru do webhook: sempre revalida direto na API oficial do banco
      const consultaBanco = await reconsultarCobrancaNoProvedor(cfgDoc, cobrancaDoc, ref.paymentId);
      if (!consultaBanco.ok) {
        return res.status(200).json({ ok: true, pago: false, erroConsulta: consultaBanco.erro });
      }

      const atualizada = await aplicarConfirmacaoPagamentoPix({
        projectId,
        accessToken,
        lojaId,
        cobrancaDoc,
        statusNormalizado: consultaBanco.status,
        valorPagoConfirmado: consultaBanco.valorPagoConfirmado,
        viaWebhook: true,
        asaasPaymentId: consultaBanco.asaasPaymentId || ref.paymentId || '',
      });

      return res.status(200).json({
        ok: true,
        pago: atualizada.status === STATUS_PIX_ONLINE.PAGO,
        status: atualizada.status,
        cobrancaId: atualizada.id,
      });
    }

    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const acao = String(body.acao || '').trim();

    // =========================================================================
    // 2. ROTAS PÚBLICAS DO CARDÁPIO DELIVERY (AUTENTICADAS POR pedidoId + PIN)
    // =========================================================================
    if (acao === 'status_publico_delivery') {
      if (!checarRateLimitBucket(req, 'pix_delivery', RATE_MAX_DELIVERY)) {
        return res.status(429).json({ configurado: true, sucesso: false, erro: 'Aguarde alguns instantes.' });
      }
      const lojaDoc = await resolverLojaCanonica(projectId, accessToken, body.lojaId);
      const lojaCanonId = sanitizarIdDoc(lojaDoc?.id || body.lojaId);
      if (!lojaCanonId) {
        return res.status(200).json({ configurado: true, sucesso: true, ativoNoDelivery: false, provedorNome: '' });
      }
      const cfgDoc = await lerDocFirestoreAdmin(
        projectId,
        accessToken,
        `config_pix_online/${encodeURIComponent(lojaCanonId)}`
      ).catch(() => null);
      const valid = validarConfigPixOnlineParaCobranca(cfgDoc);
      const ativoDelivery = Boolean(valid.valido && cfgDoc?.ativoNoDelivery !== false);
      return res.status(200).json({
        configurado: true,
        sucesso: true,
        ativoNoDelivery: ativoDelivery,
        provedor: ativoDelivery ? normalizarProvedorPixOnline(cfgDoc.provedor) : '',
        provedorNome: ativoDelivery ? descreverProvedorPixOnlineServer(cfgDoc.provedor) : '',
      });
    }

    if (acao === 'criar_cobranca_delivery' || acao === 'consultar_cobranca_delivery') {
      if (!checarRateLimitBucket(req, 'pix_delivery', RATE_MAX_DELIVERY)) {
        return res.status(429).json({ configurado: true, sucesso: false, erro: 'Muitas consultas PIX. Aguarde.' });
      }
      const lojaDoc = await resolverLojaCanonica(projectId, accessToken, body.lojaId);
      const lojaCanonId = sanitizarIdDoc(lojaDoc?.id || body.lojaId);
      const pedidoId = sanitizarIdDoc(body.pedidoId);
      const pinInformado = String(body.codigoEntregaPin || '').trim();
      if (!lojaCanonId || !pedidoId || pinInformado.length < 4) {
        return res.status(400).json({ configurado: true, sucesso: false, erro: 'Dados do pedido inválidos.' });
      }

      const pedidoDoc = await lerDocFirestoreAdmin(
        projectId,
        accessToken,
        `pedidos_delivery/${encodeURIComponent(pedidoId)}`
      ).catch(() => null);
      if (!pedidoDoc || !compararTempoConstantePix(pinInformado, String(pedidoDoc.codigoEntregaPin || '').trim())) {
        return res.status(403).json({ configurado: true, sucesso: false, erro: 'PIN ou pedido inválido.' });
      }

      const lojaPedido = sanitizarIdDoc(pedidoDoc.supermercadoId || pedidoDoc.lojaId);
      if (
        lojaPedido &&
        lojaPedido !== lojaCanonId &&
        lojaPedido !== sanitizarIdDoc(lojaDoc?.slug || '') &&
        lojaPedido !== sanitizarIdDoc(body.lojaId)
      ) {
        return res.status(403).json({ configurado: true, sucesso: false, erro: 'Pedido não pertence a esta loja.' });
      }

      const cfgDoc = await lerDocFirestoreAdmin(
        projectId,
        accessToken,
        `config_pix_online/${encodeURIComponent(lojaCanonId)}`
      ).catch(() => null);
      const valid = validarConfigPixOnlineParaCobranca(cfgDoc);
      if (!valid.valido || cfgDoc?.ativoNoDelivery === false) {
        return res.status(400).json({
          configurado: true,
          sucesso: false,
          erro: 'PIX Automático não está ativado para pedidos Delivery nesta loja.',
        });
      }

      if (acao === 'criar_cobranca_delivery') {
        if (pedidoDoc.formaPagamento !== 'pix') {
          return res.status(400).json({ configurado: true, sucesso: false, erro: 'Pedido não é em PIX.' });
        }
        if (pedidoDoc.status === 'cancelado') {
          return res.status(400).json({ configurado: true, sucesso: false, erro: 'Pedido já cancelado.' });
        }
        if (pedidoDoc.pagamentoConfirmado) {
          return res.status(200).json({
            configurado: true,
            sucesso: true,
            pago: true,
            status: STATUS_PIX_ONLINE.PAGO,
            cobranca: null,
          });
        }

        const valorReal = Number(Number(pedidoDoc.valorTotal || 0).toFixed(2));
        if (!Number.isFinite(valorReal) || valorReal <= 0) {
          return res.status(400).json({ configurado: true, sucesso: false, erro: 'Valor do pedido inválido.' });
        }

        const agora = Date.now();
        const cobrancaExistenteId = sanitizarIdDoc(pedidoDoc.cobrancaPixOnlineId);
        if (cobrancaExistenteId) {
          const existente = await lerDocFirestoreAdmin(
            projectId,
            accessToken,
            `cobrancas_pix_online/${encodeURIComponent(cobrancaExistenteId)}`
          ).catch(() => null);
          if (
            existente &&
            existente.lojaId === lojaCanonId &&
            existente.pedidoDeliveryId === pedidoId &&
            normalizarProvedorPixOnline(existente.provedor) === valid.provedor &&
            Math.abs(Number(existente.valor || 0) - valorReal) < 0.01 &&
            (existente.status === STATUS_PIX_ONLINE.PAGO ||
              (existente.status === STATUS_PIX_ONLINE.PENDENTE && Number(existente.expiraEm || 0) > agora + 15_000))
          ) {
            return res.status(200).json({
              configurado: true,
              sucesso: true,
              cobranca: sanitizarCobrancaParaFrontend(existente),
            });
          }
        }

        const externalRef = `dlv_${pedidoDoc.numeroPedido || 'ped'}_${agora}_${crypto.randomBytes(3).toString('hex')}`;
        const webhookUrl = montarWebhookUrlPixOnline({
          origin: obterOriginRequisicao(req),
          provedor: valid.provedor,
          lojaId: lojaCanonId,
          webhookSecret: String(cfgDoc.webhookSecret || ''),
        });
        const criada = await criarCobrancaNoProvedor({
          cfgDoc,
          valor: valorReal,
          descricao: `Pedido Delivery #${pedidoDoc.numeroPedido || pedidoId.slice(-6)}`,
          externalRef,
          webhookUrl,
          emailPagador: 'delivery@pdv.local',
        });
        if (!criada.ok) {
          return res.status(criada.httpStatus >= 400 ? criada.httpStatus : 502).json({
            configurado: true,
            sucesso: false,
            erro: criada.erro,
          });
        }

        const cobrancaDocId = `pix_${lojaCanonId.slice(0, 32)}_${agora}_${crypto.randomBytes(4).toString('hex')}`;
        const novaCobranca = {
          id: cobrancaDocId,
          lojaId: lojaCanonId,
          provedor: valid.provedor,
          ambiente: normalizarAmbientePixOnline(cfgDoc.ambiente),
          provedorId: criada.provedorId,
          externalRef,
          valor: valorReal,
          qrCode: criada.qrCode,
          qrCodeBase64: criada.qrCodeBase64 || '',
          linkPagamento: criada.linkPagamento || '',
          status: STATUS_PIX_ONLINE.PENDENTE,
          origem: 'delivery',
          pedidoDeliveryId: pedidoId,
          criadoEm: agora,
          expiraEm: agora + criada.expiracaoSegundos * 1000,
          ultimaChecagemEm: agora,
        };
        await gravarDocFirestoreAdmin(
          projectId,
          accessToken,
          `cobrancas_pix_online/${encodeURIComponent(cobrancaDocId)}`,
          novaCobranca
        );
        await gravarDocFirestoreAdmin(
          projectId,
          accessToken,
          `pedidos_delivery/${encodeURIComponent(pedidoId)}`,
          { cobrancaPixOnlineId: cobrancaDocId }
        ).catch(() => {});

        return res.status(200).json({
          configurado: true,
          sucesso: true,
          cobranca: sanitizarCobrancaParaFrontend(novaCobranca),
        });
      }

      // consultar_cobranca_delivery
      const cobrancaId = sanitizarIdDoc(body.cobrancaId || pedidoDoc.cobrancaPixOnlineId);
      if (!cobrancaId) {
        return res.status(400).json({ configurado: true, sucesso: false, erro: 'cobrancaId ausente.' });
      }
      const cobrancaDoc = await lerDocFirestoreAdmin(
        projectId,
        accessToken,
        `cobrancas_pix_online/${encodeURIComponent(cobrancaId)}`
      ).catch(() => null);
      if (!cobrancaDoc || cobrancaDoc.lojaId !== lojaCanonId || cobrancaDoc.pedidoDeliveryId !== pedidoId) {
        return res.status(404).json({ configurado: true, sucesso: false, erro: 'Cobrança não encontrada.' });
      }
      if (cobrancaDoc.status === STATUS_PIX_ONLINE.PAGO || pedidoDoc.pagamentoConfirmado) {
        const finalDoc =
          cobrancaDoc.status === STATUS_PIX_ONLINE.PAGO
            ? cobrancaDoc
            : await aplicarConfirmacaoPagamentoPix({
                projectId,
                accessToken,
                lojaId: lojaCanonId,
                cobrancaDoc,
                statusNormalizado: STATUS_PIX_ONLINE.PAGO,
                valorPagoConfirmado: cobrancaDoc.valor,
                viaWebhook: false,
              });
        return res.status(200).json({
          configurado: true,
          sucesso: true,
          cobranca: sanitizarCobrancaParaFrontend(finalDoc),
        });
      }
      const consulta = await reconsultarCobrancaNoProvedor(cfgDoc, cobrancaDoc);
      if (!consulta.ok) {
        return res.status(200).json({
          configurado: true,
          sucesso: true,
          cobranca: sanitizarCobrancaParaFrontend(cobrancaDoc),
          aviso: consulta.erro,
        });
      }
      const atualizada = await aplicarConfirmacaoPagamentoPix({
        projectId,
        accessToken,
        lojaId: lojaCanonId,
        cobrancaDoc,
        statusNormalizado: consulta.status,
        valorPagoConfirmado: consulta.valorPagoConfirmado,
        viaWebhook: false,
        asaasPaymentId: consulta.asaasPaymentId || '',
      });
      return res.status(200).json({
        configurado: true,
        sucesso: true,
        cobranca: sanitizarCobrancaParaFrontend(atualizada),
      });
    }

    // =========================================================================
    // 3. AÇÕES AUTENTICADAS DO PDV / PAINEL DA LOJA
    // =========================================================================
    if (!checarRateLimitBucket(req, 'pix_pdv', RATE_MAX_PDV)) {
      return res.status(429).json({
        configurado: true,
        sucesso: false,
        erro: 'Muitas requisições ao PIX Automático. Aguarde alguns segundos.',
      });
    }

    const sessao = verificarCookieUsuarioAuth(req) || (await verificarFirebaseIdTokenBearer(req));
    if (!sessao || (!sessao.is_master && !sessao.lojaId)) {
      return res.status(401).json({
        configurado: true,
        sucesso: false,
        erro: 'Sessão autenticada obrigatória.',
      });
    }

    const lojaId = sanitizarIdDoc(body.lojaId || sessao.lojaId);
    if (!lojaId) {
      return res.status(400).json({ configurado: true, sucesso: false, erro: 'lojaId obrigatório.' });
    }

    const autorizadoLoja = Boolean(sessao.is_master || (sessao.lojaId && String(sessao.lojaId) === lojaId));
    if (!autorizadoLoja) {
      return res.status(403).json({
        configurado: true,
        sucesso: false,
        erro: 'Sem permissão para gerenciar o PIX Automático de outra loja.',
      });
    }

    const podeConfigurarAvancado = Boolean(
      sessao.is_master || ['admin_loja', 'admin', 'gerente', 'dona_app'].includes(String(sessao.role || ''))
    );

    if (acao === 'obter_config') {
      const cfgDoc = await garantirConfigPixOnlineLoja(projectId, accessToken, lojaId);
      return res.status(200).json({
        configurado: true,
        sucesso: true,
        config: sanitizarConfigParaFrontend(cfgDoc, req, lojaId, podeConfigurarAvancado),
      });
    }

    if (acao === 'salvar_config') {
      if (!podeConfigurarAvancado) {
        return res.status(403).json({
          configurado: true,
          sucesso: false,
          erro: 'Apenas o administrador da loja ou dono do app pode alterar as credenciais bancárias do PIX.',
        });
      }
      const cfgAtual = await garantirConfigPixOnlineLoja(projectId, accessToken, lojaId);
      let apiTokenFinal = String(cfgAtual.apiToken || '');
      if (body.limparToken) {
        apiTokenFinal = '';
      } else if (typeof body.apiToken === 'string' && body.apiToken.trim()) {
        apiTokenFinal = body.apiToken.trim().slice(0, 500);
      }

      const webhookSecretFinal = body.regenerarWebhookSecret
        ? crypto.randomBytes(18).toString('hex')
        : String(cfgAtual.webhookSecret || crypto.randomBytes(18).toString('hex'));

      const novaCfg = {
        lojaId,
        ativo: Boolean(body.ativo),
        ativoNoDelivery:
          body.ativoNoDelivery !== undefined ? Boolean(body.ativoNoDelivery) : cfgAtual.ativoNoDelivery !== false,
        provedor: normalizarProvedorPixOnline(body.provedor ?? cfgAtual.provedor),
        ambiente: normalizarAmbientePixOnline(body.ambiente ?? cfgAtual.ambiente),
        finalizarAutoAoAprovar:
          body.finalizarAutoAoAprovar !== undefined
            ? Boolean(body.finalizarAutoAoAprovar)
            : cfgAtual.finalizarAutoAoAprovar !== false,
        expiracaoSegundos: Math.max(
          60,
          Math.min(86400, Number(body.expiracaoSegundos ?? cfgAtual.expiracaoSegundos ?? 600) || 600)
        ),
        apiToken: apiTokenFinal,
        asaasChavePix: String(body.asaasChavePix ?? cfgAtual.asaasChavePix ?? '').trim().slice(0, 140),
        pagbankDocumentoPadrao: limparDigitosDocumento(
          body.pagbankDocumentoPadrao ?? cfgAtual.pagbankDocumentoPadrao ?? ''
        ).slice(0, 14),
        webhookSecret: webhookSecretFinal,
        atualizadoEm: Date.now(),
      };

      await gravarDocFirestoreAdmin(projectId, accessToken, `config_pix_online/${encodeURIComponent(lojaId)}`, novaCfg);

      return res.status(200).json({
        configurado: true,
        sucesso: true,
        config: sanitizarConfigParaFrontend(novaCfg, req, lojaId, true),
      });
    }

    if (acao === 'testar_conexao') {
      if (!podeConfigurarAvancado) {
        return res.status(403).json({
          configurado: true,
          sucesso: false,
          erro: 'Sem permissão para testar integração bancária.',
        });
      }
      const cfgAtual = await garantirConfigPixOnlineLoja(projectId, accessToken, lojaId);
      const provedor = normalizarProvedorPixOnline(body.provedor ?? cfgAtual.provedor);
      const ambiente = normalizarAmbientePixOnline(body.ambiente ?? cfgAtual.ambiente);
      const tokenTeste = String(body.apiToken || cfgAtual.apiToken || '').trim();
      if (!tokenTeste) {
        return res.status(400).json({
          configurado: true,
          sucesso: false,
          erro: `Informe o Token/Chave API do ${descreverProvedorPixOnlineServer(provedor)} para testar.`,
        });
      }

      const baseUrl = obterBaseUrlProvedorPix(provedor, ambiente);

      if (provedor === PROVEDORES_PIX_ONLINE.WOOVI) {
        const resp = await fetch(`${baseUrl}/api/v1/charge?limit=1`, {
          method: 'GET',
          headers: obterHeadersProvedor(provedor, tokenTeste),
        });
        const json = await resp.json().catch(() => ({}));
        if (!resp.ok) {
          return res.status(400).json({
            configurado: true,
            sucesso: false,
            erro: extrairErroApiProvedor(json, 'AppID Woovi/OpenPix inválido ou sem permissão.'),
          });
        }
        return res.status(200).json({
          configurado: true,
          sucesso: true,
          mensagem: `Woovi / OpenPix conectado em ${ambiente === 'homologacao' ? 'Sandbox' : 'Produção'}!`,
        });
      }

      if (provedor === PROVEDORES_PIX_ONLINE.ASAAS) {
        const respInfo = await fetch(`${baseUrl}/v3/myAccount/commercialInfo`, {
          method: 'GET',
          headers: obterHeadersProvedor(provedor, tokenTeste),
        });
        const jsonInfo = await respInfo.json().catch(() => ({}));
        if (!respInfo.ok) {
          return res.status(400).json({
            configurado: true,
            sucesso: false,
            erro: extrairErroApiProvedor(jsonInfo, 'API Key do Asaas inválida ou ambiente incorreto.'),
          });
        }
        let chavesPixAsaas = [];
        try {
          const respKeys = await fetch(`${baseUrl}/v3/pix/addressKeys?limit=10`, {
            method: 'GET',
            headers: obterHeadersProvedor(provedor, tokenTeste),
          });
          const jsonKeys = await respKeys.json().catch(() => ({}));
          if (respKeys.ok && Array.isArray(jsonKeys?.data)) {
            chavesPixAsaas = jsonKeys.data
              .filter((k) => k?.key && k?.status !== 'DELETED')
              .map((k) => ({
                chave: String(k.key),
                tipo: String(k.type || ''),
                status: String(k.status || ''),
              }));
          }
        } catch {}

        const nomeConta = jsonInfo?.tradingName || jsonInfo?.companyName || jsonInfo?.name || jsonInfo?.email || 'Conta Asaas';
        return res.status(200).json({
          configurado: true,
          sucesso: true,
          mensagem: `Asaas conectado (${nomeConta})!`,
          chavesPixAsaas,
        });
      }

      if (provedor === PROVEDORES_PIX_ONLINE.PAGBANK) {
        const resp = await fetch(`${baseUrl}/public-keys`, {
          method: 'POST',
          headers: obterHeadersProvedor(provedor, tokenTeste),
          body: JSON.stringify({ type: 'card' }),
        });
        const json = await resp.json().catch(() => ({}));
        if (resp.status === 401 || resp.status === 403) {
          return res.status(400).json({
            configurado: true,
            sucesso: false,
            erro: extrairErroApiProvedor(json, 'Token PagBank inválido ou sem permissão.'),
          });
        }
        if (!resp.ok && !json?.public_key) {
          return res.status(400).json({
            configurado: true,
            sucesso: false,
            erro: extrairErroApiProvedor(json, `PagBank HTTP ${resp.status}`),
          });
        }
        return res.status(200).json({
          configurado: true,
          sucesso: true,
          mensagem: `PagBank conectado em ${ambiente === 'homologacao' ? 'Sandbox' : 'Produção'}!`,
        });
      }

      // Mercado Pago
      const mpResp = await fetch(`${baseUrl}/users/me`, {
        method: 'GET',
        headers: obterHeadersProvedor(provedor, tokenTeste),
      });
      const mpJson = await mpResp.json().catch(() => ({}));
      if (!mpResp.ok || !mpJson?.id) {
        return res.status(400).json({
          configurado: true,
          sucesso: false,
          erro: extrairErroApiProvedor(mpJson, 'Access Token do Mercado Pago inválido ou expirado.'),
        });
      }
      return res.status(200).json({
        configurado: true,
        sucesso: true,
        mensagem: `Mercado Pago conectado: ${mpJson.nickname || mpJson.email || mpJson.id}`,
      });
    }

    if (acao === 'criar_cobranca') {
      const cfgDoc = await garantirConfigPixOnlineLoja(projectId, accessToken, lojaId);
      const valid = validarConfigPixOnlineParaCobranca(cfgDoc);
      if (!valid.valido) {
        return res.status(400).json({ configurado: true, sucesso: false, erro: valid.erro });
      }
      const valor = Number(Number(body.valor || 0).toFixed(2));
      if (!Number.isFinite(valor) || valor <= 0) {
        return res.status(400).json({
          configurado: true,
          sucesso: false,
          erro: 'Informe um valor maior que zero para gerar cobrança PIX.',
        });
      }

      const origem = body.origem === 'comanda' ? 'comanda' : 'pdv';
      const agora = Date.now();
      const externalRef = String(
        body.externalRef || `${origem}_${lojaId.slice(0, 24)}_${agora}_${crypto.randomBytes(3).toString('hex')}`
      )
        .trim()
        .slice(0, 64);
      const webhookUrl = montarWebhookUrlPixOnline({
        origin: obterOriginRequisicao(req),
        provedor: valid.provedor,
        lojaId,
        webhookSecret: String(cfgDoc.webhookSecret || ''),
      });

      const criada = await criarCobrancaNoProvedor({
        cfgDoc,
        valor,
        descricao: body.descricao || `Venda PIX (${origem.toUpperCase()})`,
        externalRef,
        webhookUrl,
        emailPagador: body.emailPagador || 'cliente@pdv.local',
      });
      if (!criada.ok) {
        return res.status(criada.httpStatus >= 400 ? criada.httpStatus : 502).json({
          configurado: true,
          sucesso: false,
          erro: criada.erro,
        });
      }

      const cobrancaDocId = `pix_${lojaId.slice(0, 32)}_${agora}_${crypto.randomBytes(4).toString('hex')}`;
      const novaCobranca = {
        id: cobrancaDocId,
        lojaId,
        provedor: valid.provedor,
        ambiente: normalizarAmbientePixOnline(cfgDoc.ambiente),
        provedorId: criada.provedorId,
        externalRef,
        valor,
        qrCode: criada.qrCode,
        qrCodeBase64: criada.qrCodeBase64 || '',
        linkPagamento: criada.linkPagamento || '',
        status: STATUS_PIX_ONLINE.PENDENTE,
        origem,
        criadoEm: agora,
        expiraEm: agora + criada.expiracaoSegundos * 1000,
        ultimaChecagemEm: agora,
      };
      await gravarDocFirestoreAdmin(
        projectId,
        accessToken,
        `cobrancas_pix_online/${encodeURIComponent(cobrancaDocId)}`,
        novaCobranca
      );

      // Se a loja tiver Display PIX CYD ativo, publica automaticamente na telinha de balcão
      await publicarEstadoDisplaySeAtivo(projectId, accessToken, lojaId, {
        status: 'aguardando_pix',
        valor,
        payloadPix: criada.qrCode.slice(0, 600),
        nomeLoja: String(body.nomeLoja || '').slice(0, 60),
        txid: externalRef.slice(0, 40),
        modoCobranca: valid.provedor,
        cobrancaId: cobrancaDocId,
        rev: agora,
        atualizadoEm: agora,
        expiraEm: novaCobranca.expiraEm,
        ultimaChecagemMpEm: agora,
      });

      return res.status(200).json({
        configurado: true,
        sucesso: true,
        cobranca: sanitizarCobrancaParaFrontend(novaCobranca),
      });
    }

    if (acao === 'consultar_cobranca') {
      const cobrancaId = sanitizarIdDoc(body.cobrancaId);
      if (!cobrancaId) {
        return res.status(400).json({ configurado: true, sucesso: false, erro: 'cobrancaId obrigatório.' });
      }
      const cobrancaDoc = await lerDocFirestoreAdmin(
        projectId,
        accessToken,
        `cobrancas_pix_online/${encodeURIComponent(cobrancaId)}`
      ).catch(() => null);
      if (!cobrancaDoc || cobrancaDoc.lojaId !== lojaId) {
        return res.status(404).json({
          configurado: true,
          sucesso: false,
          erro: 'Cobrança PIX não encontrada para esta loja.',
        });
      }
      if (cobrancaDoc.status === STATUS_PIX_ONLINE.PAGO) {
        return res.status(200).json({
          configurado: true,
          sucesso: true,
          cobranca: sanitizarCobrancaParaFrontend(cobrancaDoc),
        });
      }

      const cfgDoc = await garantirConfigPixOnlineLoja(projectId, accessToken, lojaId);
      const consulta = await reconsultarCobrancaNoProvedor(cfgDoc, cobrancaDoc);
      if (!consulta.ok) {
        return res.status(200).json({
          configurado: true,
          sucesso: true,
          cobranca: sanitizarCobrancaParaFrontend(cobrancaDoc),
          aviso: consulta.erro,
        });
      }
      const atualizada = await aplicarConfirmacaoPagamentoPix({
        projectId,
        accessToken,
        lojaId,
        cobrancaDoc,
        statusNormalizado: consulta.status,
        valorPagoConfirmado: consulta.valorPagoConfirmado,
        viaWebhook: false,
        asaasPaymentId: consulta.asaasPaymentId || '',
      });
      return res.status(200).json({
        configurado: true,
        sucesso: true,
        cobranca: sanitizarCobrancaParaFrontend(atualizada),
      });
    }

    if (acao === 'cancelar_cobranca') {
      const cobrancaId = sanitizarIdDoc(body.cobrancaId);
      if (!cobrancaId) {
        return res.status(400).json({ configurado: true, sucesso: false, erro: 'cobrancaId obrigatório.' });
      }
      const cobrancaDoc = await lerDocFirestoreAdmin(
        projectId,
        accessToken,
        `cobrancas_pix_online/${encodeURIComponent(cobrancaId)}`
      ).catch(() => null);
      if (!cobrancaDoc || cobrancaDoc.lojaId !== lojaId) {
        return res.status(404).json({
          configurado: true,
          sucesso: false,
          erro: 'Cobrança PIX não encontrada para esta loja.',
        });
      }
      if (cobrancaDoc.status === STATUS_PIX_ONLINE.PAGO) {
        return res.status(200).json({
          configurado: true,
          sucesso: true,
          cobranca: sanitizarCobrancaParaFrontend(cobrancaDoc),
        });
      }

      const cfgDoc = await garantirConfigPixOnlineLoja(projectId, accessToken, lojaId);
      await cancelarCobrancaNoProvedor(cfgDoc, cobrancaDoc);

      const agora = Date.now();
      const atualizada = await gravarDocFirestoreAdmin(
        projectId,
        accessToken,
        `cobrancas_pix_online/${encodeURIComponent(cobrancaId)}`,
        {
          status: STATUS_PIX_ONLINE.CANCELADO,
          canceladoEm: agora,
          ultimaChecagemEm: agora,
        }
      );

      // Se o Display CYD estiver exibindo esta cobrança, volta para livre
      const estadoAtual = await lerDocFirestoreAdmin(
        projectId,
        accessToken,
        `display_pix_estado/${encodeURIComponent(lojaId)}`
      ).catch(() => null);
      if (estadoAtual && String(estadoAtual.cobrancaId || '') === cobrancaId) {
        await publicarEstadoDisplaySeAtivo(projectId, accessToken, lojaId, {
          status: 'livre',
          valor: 0,
          payloadPix: '',
          txid: '',
          cobrancaId: '',
          rev: agora,
          atualizadoEm: agora,
        });
      }

      return res.status(200).json({
        configurado: true,
        sucesso: true,
        cobranca: sanitizarCobrancaParaFrontend(atualizada),
      });
    }

    return res.status(400).json({
      configurado: true,
      sucesso: false,
      erro: `Ação desconhecida: ${acao}`,
    });
  } catch (err) {
    console.error('[api/pix-online] Erro:', err);
    return res.status(500).json({
      configurado: true,
      sucesso: false,
      ok: false,
      erro: err?.message || 'Erro interno no serviço PIX Automático.',
    });
  }
}
