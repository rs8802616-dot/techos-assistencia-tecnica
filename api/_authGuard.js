import crypto from 'node:crypto';
import { parseServiceAccountEnv } from './_serviceAccount.js';

export const NOME_COOKIE_SESSAO = 'techos_auth_session';
export const DURACAO_SESSAO_SEGUNDOS = 8 * 60 * 60;
export const NOME_COOKIE_MASTER_GATE = 'techos_master_gate';
export const DURACAO_MASTER_GATE_SEGUNDOS = 2 * 60 * 60;

export function extrairServiceAccountOpcional() {
  const candidatos = [
    process.env.FIREBASE_SERVICE_ACCOUNT_JSON,
    process.env.GOOGLE_SERVICE_ACCOUNT_JSON,
    process.env.FIREBASE_SERVICE_ACCOUNT_BASE64,
  ].filter(Boolean);

  for (const bruto of candidatos) {
    try {
      return parseServiceAccountEnv(bruto);
    } catch {
      // tenta proximo candidato
    }
  }

  if (
    process.env.FIREBASE_PROJECT_ID &&
    process.env.FIREBASE_CLIENT_EMAIL &&
    process.env.FIREBASE_PRIVATE_KEY
  ) {
    try {
      return parseServiceAccountEnv(
        JSON.stringify({
          type: 'service_account',
          project_id: process.env.FIREBASE_PROJECT_ID,
          client_email: process.env.FIREBASE_CLIENT_EMAIL,
          private_key: process.env.FIREBASE_PRIVATE_KEY,
        })
      );
    } catch {
      return null;
    }
  }

  return null;
}

export function obterSegredoSessao(sa = null) {
  const explicito = String(process.env.AUTH_SESSION_SECRET || '').trim();
  if (explicito.length >= 24) {
    return explicito;
  }
  const baseKey = sa?.private_key || process.env.SENHA_PEPPER || 'techos-local-fallback-key';
  return crypto.createHash('sha256').update(`techos_session_v1:${baseKey}`).digest('hex');
}

function toBase64Url(input) {
  return Buffer.from(input).toString('base64url');
}

function fromBase64Url(b64u) {
  return Buffer.from(String(b64u || ''), 'base64url').toString('utf8');
}

export function assinarTokenSessao(payload, segredo, duracaoSegundos = DURACAO_SESSAO_SEGUNDOS) {
  const agora = Math.floor(Date.now() / 1000);
  const completo = {
    ...payload,
    iat: agora,
    exp: agora + Math.max(60, Number(duracaoSegundos) || DURACAO_SESSAO_SEGUNDOS),
  };
  const body = toBase64Url(JSON.stringify(completo));
  const sig = crypto.createHmac('sha256', segredo).update(body).digest('base64url');
  return `${body}.${sig}`;
}

export function verificarTokenSessao(token, segredo) {
  if (!token || typeof token !== 'string' || !token.includes('.')) return null;
  const partes = token.split('.');
  if (partes.length !== 2) return null;
  const [body, sig] = partes;
  if (!body || !sig) return null;

  const esperado = crypto.createHmac('sha256', segredo).update(body).digest('base64url');
  const bufA = Buffer.from(sig);
  const bufB = Buffer.from(esperado);
  if (bufA.length !== bufB.length || !crypto.timingSafeEqual(bufA, bufB)) {
    return null;
  }

  try {
    const parsed = JSON.parse(fromBase64Url(body));
    const agora = Math.floor(Date.now() / 1000);
    if (!parsed || typeof parsed !== 'object' || Number(parsed.exp || 0) <= agora) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

export function extrairCookies(req) {
  const bruto = String(req?.headers?.cookie || '');
  const out = {};
  for (const parte of bruto.split(';')) {
    const idx = parte.indexOf('=');
    if (idx <= 0) continue;
    const k = parte.slice(0, idx).trim();
    const v = parte.slice(idx + 1).trim();
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  }
  return out;
}

export function lerCookieAssinadoPorNome(req, nomeCookie, segredo) {
  const cookies = extrairCookies(req);
  const bruto = cookies[nomeCookie];
  return verificarTokenSessao(bruto, segredo);
}

export function lerSessaoCookie(req, segredo) {
  return lerCookieAssinadoPorNome(req, NOME_COOKIE_SESSAO, segredo);
}

export function montarHeaderSetCookieNome(
  nomeCookie,
  token,
  req,
  maxAge = DURACAO_SESSAO_SEGUNDOS
) {
  const proto = String(req?.headers?.['x-forwarded-proto'] || '').toLowerCase();
  const isHttps = proto === 'https' || process.env.VERCEL_ENV === 'production';
  const partes = [
    `${nomeCookie}=${encodeURIComponent(token || '')}`,
    'Path=/',
    'HttpOnly',
    'SameSite=Lax',
    `Max-Age=${Math.max(0, Number(maxAge) || 0)}`,
  ];
  if (isHttps) {
    partes.push('Secure');
  }
  return partes.join('; ');
}

export function montarHeaderSetCookieSessao(token, req, maxAge = DURACAO_SESSAO_SEGUNDOS) {
  return montarHeaderSetCookieNome(NOME_COOKIE_SESSAO, token, req, maxAge);
}

export function exigirSessaoValida(req) {
  const sa = extrairServiceAccountOpcional();
  const segredo = obterSegredoSessao(sa);
  return lerSessaoCookie(req, segredo);
}
