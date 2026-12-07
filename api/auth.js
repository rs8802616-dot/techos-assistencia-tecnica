import crypto from 'node:crypto';
import {
  DURACAO_SESSAO_SEGUNDOS,
  assinarTokenSessao,
  extrairServiceAccountOpcional,
  lerSessaoCookie,
  montarHeaderSetCookieSessao,
  obterSegredoSessao,
} from './_authGuard.js';
import {
  BLOQUEIO_MS,
  MAX_TENTATIVAS_LOCKOUT,
  chaveRevogacaoLoja,
  escolherEstadoLockout,
  normalizarEstadoLockout,
  sanitizarChaveLockout,
} from './_lockoutUtils.js';

export const DEFAULT_PROJECT_ID = 'gen-lang-client-0672680374';
export const DEFAULT_DATABASE_ID = 'ai-studio-9e85a6f9-5799-4312-8468-162bb462d926';

const PBKDF2_ITERACOES = 210000;
const PBKDF2_KEYLEN = 32;
const PBKDF2_DIGEST = 'sha256';
const RATE_LIMIT_JANELA_MS = 60 * 1000;
const RATE_LIMIT_MAX_REQS = 25;

const SENHAS_FRACAS_BLOQUEADAS = new Set([
  '12345678',
  '123456789',
  '1234567890',
  '87654321',
  '00000000',
  '11111111',
  'password',
  'qwerty123',
  'admin123',
  'admin1234',
  'techos123',
  'assistencia',
  'senha123',
  'senha1234',
  'mudar123',
]);

const memLockout = new Map();
const memRateLimit = new Map();
let cachedOAuthToken = { token: '', exp: 0, clientEmail: '' };

export function obterDatabaseId() {
  return (
    String(process.env.FIREBASE_DATABASE_ID || DEFAULT_DATABASE_ID).trim() ||
    DEFAULT_DATABASE_ID
  );
}

function obterPepper() {
  return String(
    process.env.SENHA_PEPPER || process.env.AUTH_PEPPER || 'techos-assistencia-pepper-v1'
  );
}

export function normalizarIdentificador(valor) {
  return String(valor || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9._@-]/g, '');
}

export function resolverRolePorCargo(cargo) {
  const norm = String(cargo || '').trim();
  if (norm === 'Dono / Administrador') return 'dono';
  if (norm === 'Loja / Funcionário') return 'loja';
  if (norm === 'Atendente / Caixa') return 'atendente';
  return 'tecnico';
}

export function validarPoliticaSenhaServidor(senha, usuario = '') {
  const s = String(senha || '');
  if (s.length < 8) {
    return { valido: false, erro: 'A senha deve ter pelo menos 8 caracteres.' };
  }
  if (s.length > 128) {
    return { valido: false, erro: 'A senha excede o tamanho máximo permitido (128).' };
  }
  if (!/[A-Za-zÀ-ÿ]/.test(s) || !/[0-9]/.test(s)) {
    return {
      valido: false,
      erro: 'A senha deve combinar letras e números (ex.: Oficina2026).',
    };
  }
  const low = s.toLowerCase();
  if (SENHAS_FRACAS_BLOQUEADAS.has(low)) {
    return { valido: false, erro: 'Senha muito comum. Escolha uma senha mais forte.' };
  }
  const userNorm = normalizarIdentificador(usuario);
  if (userNorm && (low === userNorm || low.includes(userNorm))) {
    return { valido: false, erro: 'A senha não pode ser igual ou conter o nome de usuário.' };
  }
  return { valido: true };
}

export function criarHashSenhaPbkdf2(senha, saltHex = crypto.randomBytes(16).toString('hex')) {
  const pepper = obterPepper();
  const digest = crypto
    .pbkdf2Sync(`${pepper}:${senha}`, saltHex, PBKDF2_ITERACOES, PBKDF2_KEYLEN, PBKDF2_DIGEST)
    .toString('hex');
  return `pbkdf2_sha256$${PBKDF2_ITERACOES}$${saltHex}$${digest}`;
}

export function verificarHashSenhaPbkdf2(senhaDigitada, hashArmazenado) {
  const partes = String(hashArmazenado || '').split('$');
  if (partes.length !== 4 || partes[0] !== 'pbkdf2_sha256') {
    return false;
  }
  const iteracoes = Number(partes[1]);
  const saltHex = partes[2];
  const hashHex = partes[3];
  if (!Number.isFinite(iteracoes) || iteracoes < 10000 || !saltHex || !hashHex) {
    return false;
  }
  const pepper = obterPepper();
  const derivado = crypto.pbkdf2Sync(
    `${pepper}:${senhaDigitada}`,
    saltHex,
    iteracoes,
    hashHex.length / 2,
    PBKDF2_DIGEST
  );
  const esperado = Buffer.from(hashHex, 'hex');
  return derivado.length === esperado.length && crypto.timingSafeEqual(derivado, esperado);
}

function toBase64Url(input) {
  return Buffer.from(input).toString('base64url');
}

function assinarJwtRs256(payload, clientEmail, privateKey) {
  const header = { alg: 'RS256', typ: 'JWT' };
  const segmentoHeader = toBase64Url(JSON.stringify(header));
  const segmentoPayload = toBase64Url(JSON.stringify(payload));
  const conteudo = `${segmentoHeader}.${segmentoPayload}`;
  const signer = crypto.createSign('RSA-SHA256');
  signer.update(conteudo);
  signer.end();
  const assinatura = signer.sign(privateKey).toString('base64url');
  return `${conteudo}.${assinatura}`;
}

export function criarFirebaseCustomToken(sa, uid, claims = {}) {
  const agora = Math.floor(Date.now() / 1000);
  const payload = {
    iss: sa.client_email,
    sub: sa.client_email,
    aud: 'https://identitytoolkit.googleapis.com/google.identity.identitytoolkit.v1.IdentityToolkit',
    iat: agora,
    exp: agora + 3600,
    uid: String(uid),
    claims,
  };
  return assinarJwtRs256(payload, sa.client_email, sa.private_key);
}

async function obterAccessTokenAdmin(sa) {
  const agora = Math.floor(Date.now() / 1000);
  if (
    cachedOAuthToken.token &&
    cachedOAuthToken.clientEmail === sa.client_email &&
    cachedOAuthToken.exp - 60 > agora
  ) {
    return cachedOAuthToken.token;
  }

  const jwt = assinarJwtRs256(
    {
      iss: sa.client_email,
      scope: 'https://www.googleapis.com/auth/datastore',
      aud: 'https://oauth2.googleapis.com/token',
      iat: agora,
      exp: agora + 3500,
    },
    sa.client_email,
    sa.private_key
  );

  const resp = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt,
    }),
  });

  if (!resp.ok) {
    const txt = await resp.text().catch(() => '');
    throw new Error(`Falha ao autenticar Service Account (${resp.status}): ${txt.slice(0, 180)}`);
  }

  const dados = await resp.json();
  cachedOAuthToken = {
    token: dados.access_token,
    exp: agora + Number(dados.expires_in || 3600),
    clientEmail: sa.client_email,
  };
  return dados.access_token;
}

function toFirestoreValue(val) {
  if (val === null || val === undefined) return { nullValue: null };
  if (typeof val === 'boolean') return { booleanValue: val };
  if (typeof val === 'number') {
    return Number.isInteger(val) ? { integerValue: String(val) } : { doubleValue: val };
  }
  if (typeof val === 'string') return { stringValue: val };
  if (Array.isArray(val)) {
    return { arrayValue: { values: val.map((item) => toFirestoreValue(item)) } };
  }
  if (typeof val === 'object') {
    const fields = {};
    for (const [k, v] of Object.entries(val)) {
      if (v !== undefined) {
        fields[k] = toFirestoreValue(v);
      }
    }
    return { mapValue: { fields } };
  }
  return { stringValue: String(val) };
}

function fromFirestoreValue(v) {
  if (!v || typeof v !== 'object') return undefined;
  if ('stringValue' in v) return v.stringValue;
  if ('booleanValue' in v) return Boolean(v.booleanValue);
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return Number(v.doubleValue);
  if ('nullValue' in v) return null;
  if ('timestampValue' in v) return v.timestampValue;
  if ('arrayValue' in v) {
    return Array.isArray(v.arrayValue?.values)
      ? v.arrayValue.values.map((x) => fromFirestoreValue(x))
      : [];
  }
  if ('mapValue' in v) {
    return fromFirestoreFields(v.mapValue?.fields || {});
  }
  return undefined;
}

function fromFirestoreFields(fields = {}) {
  const out = {};
  for (const [k, v] of Object.entries(fields)) {
    out[k] = fromFirestoreValue(v);
  }
  return out;
}

function docUrl(sa, colecao, docId) {
  const projectId = sa.project_id || DEFAULT_PROJECT_ID;
  const dbId = obterDatabaseId();
  return `https://firestore.googleapis.com/v1/projects/${encodeURIComponent(
    projectId
  )}/databases/${encodeURIComponent(dbId)}/documents/${encodeURIComponent(
    colecao
  )}/${encodeURIComponent(docId)}`;
}

async function lerDocFirestore(sa, accessToken, colecao, docId) {
  const resp = await fetch(docUrl(sa, colecao, docId), {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (resp.status === 404) return null;
  if (!resp.ok) {
    const txt = await resp.text().catch(() => '');
    throw new Error(`Firestore GET ${colecao}/${docId} falhou (${resp.status}): ${txt.slice(0, 140)}`);
  }
  const data = await resp.json();
  return fromFirestoreFields(data.fields || {});
}

async function gravarDocFirestore(sa, accessToken, colecao, docId, payload) {
  const fields = {};
  for (const [k, v] of Object.entries(payload)) {
    if (v !== undefined) {
      fields[k] = toFirestoreValue(v);
    }
  }
  const resp = await fetch(docUrl(sa, colecao, docId), {
    method: 'PATCH',
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ fields }),
  });
  if (!resp.ok) {
    const txt = await resp.text().catch(() => '');
    throw new Error(`Firestore PATCH ${colecao}/${docId} falhou (${resp.status}): ${txt.slice(0, 140)}`);
  }
}

function extrairIpCliente(req) {
  const fwd = String(req?.headers?.['x-forwarded-for'] || '').split(',')[0].trim();
  return fwd || String(req?.socket?.remoteAddress || 'desconhecido');
}

function verificarRateLimitIp(ip) {
  const agora = Date.now();
  const atual = memRateLimit.get(ip);
  if (!atual || agora > atual.resetEm) {
    memRateLimit.set(ip, { contagem: 1, resetEm: agora + RATE_LIMIT_JANELA_MS });
    return { permitido: true };
  }
  atual.contagem += 1;
  if (atual.contagem > RATE_LIMIT_MAX_REQS) {
    return {
      permitido: false,
      retryAfter: Math.max(1, Math.ceil((atual.resetEm - agora) / 1000)),
    };
  }
  return { permitido: true };
}

function montarIdCredencial(lojaId, usuario) {
  return `cred_${sanitizarChaveLockout(lojaId)}__${sanitizarChaveLockout(
    normalizarIdentificador(usuario)
  )}`;
}

function montarChaveLockout(lojaId, usuario) {
  return `${sanitizarChaveLockout(lojaId)}__op__${sanitizarChaveLockout(
    normalizarIdentificador(usuario)
  )}`;
}

async function consultarEstadoLockout(sa, accessToken, lojaId, lockoutKey) {
  const agora = Date.now();
  const memEstado = memLockout.get(lockoutKey) || null;
  let fsEstado = null;
  let revogadoEm = 0;

  try {
    const [docReg, docRevLoja] = await Promise.all([
      lerDocFirestore(sa, accessToken, 'controle_login', lockoutKey),
      lerDocFirestore(sa, accessToken, 'controle_login', chaveRevogacaoLoja(lojaId)),
    ]);
    fsEstado = docReg;
    revogadoEm = Number(docRevLoja?.revogadoEm || 0);
  } catch {
    // fallback para estado em memoria
  }

  const escolhido = escolherEstadoLockout(memEstado, fsEstado, agora, revogadoEm);
  memLockout.set(lockoutKey, escolhido);
  return escolhido;
}

async function registrarFalhaLockout(sa, accessToken, lockoutKey, estadoAnterior) {
  const agora = Date.now();
  const base = normalizarEstadoLockout(estadoAnterior, agora);
  const tentativas = base.tentativas + 1;
  const bloqueadoAte = tentativas >= MAX_TENTATIVAS_LOCKOUT ? agora + BLOQUEIO_MS : 0;
  const novoEstado = {
    tentativas,
    bloqueadoAte,
    atualizadoEm: agora,
    revogadoEm: Number(base.revogadoEm || 0),
  };
  memLockout.set(lockoutKey, normalizarEstadoLockout(novoEstado, agora));
  try {
    await gravarDocFirestore(sa, accessToken, 'controle_login', lockoutKey, novoEstado);
  } catch {
    // segue com registro em memoria
  }
  return normalizarEstadoLockout(novoEstado, agora);
}

async function limparLockout(sa, accessToken, lockoutKey) {
  const agora = Date.now();
  const zerado = { tentativas: 0, bloqueadoAte: 0, atualizadoEm: agora, revogadoEm: agora };
  memLockout.set(lockoutKey, { ...zerado, segundosRestantes: 0 });
  try {
    await gravarDocFirestore(sa, accessToken, 'controle_login', lockoutKey, zerado);
  } catch {
    // ignora
  }
}

function aplicarCorsSeguro(req, res) {
  res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate, proxy-revalidate');
  res.setHeader('Pragma', 'no-cache');
  res.setHeader('Vary', 'Origin');

  const origin = req?.headers?.origin;
  const host = req?.headers?.host;
  if (!origin) return;

  try {
    const parsedOrigin = new URL(origin);
    const sameHost = host && parsedOrigin.host.toLowerCase() === String(host).toLowerCase();
    const isLocalhost =
      parsedOrigin.hostname === 'localhost' || parsedOrigin.hostname === '127.0.0.1';
    const isVercelPreview = parsedOrigin.hostname.endsWith('.vercel.app');
    if (sameHost || isLocalhost || isVercelPreview) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    }
  } catch {
    // origem invalida ignorada
  }
}

async function lerBodyJson(req) {
  if (req.body && typeof req.body === 'object') return req.body;
  if (typeof req.body === 'string') {
    try {
      return JSON.parse(req.body);
    } catch {
      return {};
    }
  }
  if (req.body === undefined && req && typeof req[Symbol.asyncIterator] === 'function') {
    try {
      const chunks = [];
      let total = 0;
      const LIMITE_BYTES = 64 * 1024;
      for await (const chunk of req) {
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        total += buf.length;
        if (total > LIMITE_BYTES) {
          return {};
        }
        chunks.push(buf);
      }
      const bruto = Buffer.concat(chunks).toString('utf8').trim();
      return bruto ? JSON.parse(bruto) : {};
    } catch {
      return {};
    }
  }
  return {};
}

export default async function handler(req, res) {
  aplicarCorsSeguro(req, res);
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Método não permitido.' });
  }

  const body = req.method === 'POST' ? await lerBodyJson(req) : {};
  const acao = String(req.query?.acao || body?.acao || '').trim();
  const lojaId = sanitizarChaveLockout(body?.lojaId || req.query?.lojaId || 'loja-matriz');

  const sa = extrairServiceAccountOpcional();
  const dbId = obterDatabaseId();

  if (acao === 'logout') {
    res.setHeader('Set-Cookie', montarHeaderSetCookieSessao('', req, 0));
    return res.status(200).json({ ok: true, autenticado: false, databaseId: dbId });
  }

  if (!sa) {
    if (acao === 'status_auth') {
      return res.status(200).json({
        ok: true,
        servidorConfigurado: false,
        autenticado: false,
        precisaSetup: false,
        temLoginLoja: false,
        databaseId: dbId,
      });
    }
    return res.status(503).json({
      ok: false,
      servidorConfigurado: false,
      error:
        'Servidor Firebase aguardando variável FIREBASE_SERVICE_ACCOUNT_JSON na Vercel. Enquanto isso, o modo local no navegador segue funcionando normalmente.',
    });
  }

  const segredoSessao = obterSegredoSessao(sa);
  const ip = extrairIpCliente(req);

  if (acao === 'status_auth') {
    const sessao = lerSessaoCookie(req, segredoSessao);
    let precisaSetup = false;
    let bootstrapDoc = null;
    try {
      const accessToken = await obterAccessTokenAdmin(sa);
      bootstrapDoc = await lerDocFirestore(
        sa,
        accessToken,
        'config_sistema',
        `bootstrap_${lojaId}`
      );
      precisaSetup = !bootstrapDoc?.adminInicializado;
    } catch {
      precisaSetup = false;
    }

    const ehAdminSessao = Boolean(
      sessao && ['master', 'dono', 'admin', 'admin_loja'].includes(String(sessao.role || '').toLowerCase())
    );

    return res.status(200).json({
      ok: true,
      servidorConfigurado: true,
      autenticado: Boolean(sessao),
      precisaSetup,
      temLoginLoja: Boolean(bootstrapDoc?.lojaUsuario),
      adminUsuario: ehAdminSessao ? bootstrapDoc?.adminUsuario || null : null,
      lojaUsuario: ehAdminSessao ? bootstrapDoc?.lojaUsuario || null : null,
      databaseId: dbId,
      sessao: sessao
        ? {
            uid: sessao.uid,
            role: sessao.role,
            lojaId: sessao.lojaId,
            lojaNome: sessao.lojaNome,
            nome: sessao.nome,
            usuario: sessao.usuario,
            operadorId: sessao.operadorId,
            permissoes: sessao.permissoes || null,
          }
        : null,
    });
  }

  const rl = verificarRateLimitIp(ip);
  if (!rl.permitido) {
    return res.status(429).json({
      ok: false,
      error: `Muitas requisições seguidas. Aguarde ${rl.retryAfter}s para tentar novamente.`,
      retryAfter: rl.retryAfter,
    });
  }

  const accessToken = await obterAccessTokenAdmin(sa);

  if (acao === 'renovar_token') {
    const sessao = lerSessaoCookie(req, segredoSessao);
    if (!sessao) {
      return res.status(401).json({ ok: false, error: 'Sessão expirada ou ausente.' });
    }
    const customToken = criarFirebaseCustomToken(sa, sessao.uid, {
      role: sessao.role,
      lojaId: sessao.lojaId,
      usuario: sessao.usuario,
      nome: sessao.nome,
      operadorId: sessao.operadorId,
    });
    return res.status(200).json({
      ok: true,
      customToken,
      databaseId: dbId,
      sessao: {
        uid: sessao.uid,
        role: sessao.role,
        lojaId: sessao.lojaId,
        lojaNome: sessao.lojaNome,
        nome: sessao.nome,
        usuario: sessao.usuario,
        operadorId: sessao.operadorId,
        permissoes: sessao.permissoes || null,
      },
    });
  }

  if (acao === 'inicializar_admin') {
    const nome = String(body?.nome || '').trim();
    const usuario = normalizarIdentificador(body?.usuario);
    const senha = String(body?.senha || '');
    const lojaNome = String(body?.lojaNome || 'Minha Assistência Técnica').trim();
    const lojaUsuario = normalizarIdentificador(body?.lojaUsuario);
    const lojaSenha = String(body?.lojaSenha || '');

    if (!nome || !usuario || usuario.length < 3) {
      return res.status(400).json({
        ok: false,
        error: 'Informe nome e usuário válido (mín. 3 caracteres) para o Administrador.',
      });
    }

    const pol = validarPoliticaSenhaServidor(senha, usuario);
    if (!pol.valido) {
      return res.status(400).json({ ok: false, error: pol.erro });
    }

    const configurarLoja = Boolean(lojaUsuario || lojaSenha);
    if (configurarLoja) {
      if (!lojaUsuario || lojaUsuario.length < 3 || !lojaSenha) {
        return res.status(400).json({
          ok: false,
          error: 'Para configurar o login da Loja, informe usuário (mín. 3 chars) e senha.',
        });
      }
      if (lojaUsuario === usuario) {
        return res.status(400).json({
          ok: false,
          error: 'O usuário da Loja/Funcionário deve ser diferente do usuário do Administrador.',
        });
      }
      const polLoja = validarPoliticaSenhaServidor(lojaSenha, lojaUsuario);
      if (!polLoja.valido) {
        return res.status(400).json({ ok: false, error: `Login da Loja: ${polLoja.erro}` });
      }
    }

    const bootstrapDocId = `bootstrap_${lojaId}`;
    const jaExiste = await lerDocFirestore(sa, accessToken, 'config_sistema', bootstrapDocId);
    if (jaExiste?.adminInicializado) {
      return res.status(409).json({
        ok: false,
        error: 'Administrador mestre já configurado nesta loja. Faça login normalmente.',
      });
    }

    const uid = `uid_${lojaId}_membro_dono`;
    const operadorId = 'membro_dono';
    const senhaHash = criarHashSenhaPbkdf2(senha);
    const agoraIso = new Date().toISOString();

    const gravacoes = [
      gravarDocFirestore(sa, accessToken, 'credenciais_acesso', montarIdCredencial(lojaId, usuario), {
        uid,
        lojaId,
        lojaNome,
        operadorId,
        nome,
        usuario,
        cargo: 'Dono / Administrador',
        role: 'dono',
        ativo: true,
        senhaHash,
        criadoEm: agoraIso,
        atualizadoEm: agoraIso,
      }),
      gravarDocFirestore(sa, accessToken, 'assistencias', lojaId, {
        lojaId,
        nome: lojaNome,
        criadoEm: agoraIso,
        atualizadoEm: agoraIso,
      }),
      gravarDocFirestore(sa, accessToken, 'config_sistema', bootstrapDocId, {
        lojaId,
        adminInicializado: true,
        adminUsuario: usuario,
        lojaUsuario: configurarLoja ? lojaUsuario : '',
        inicializadoEm: agoraIso,
      }),
    ];

    if (configurarLoja) {
      gravacoes.push(
        gravarDocFirestore(
          sa,
          accessToken,
          'credenciais_acesso',
          montarIdCredencial(lojaId, lojaUsuario),
          {
            uid: `uid_${lojaId}_membro_loja`,
            lojaId,
            lojaNome,
            operadorId: 'membro_loja',
            nome: 'Loja / Funcionário',
            usuario: lojaUsuario,
            cargo: 'Loja / Funcionário',
            role: 'loja',
            ativo: true,
            senhaHash: criarHashSenhaPbkdf2(lojaSenha),
            criadoEm: agoraIso,
            atualizadoEm: agoraIso,
          }
        )
      );
    }

    await Promise.all(gravacoes);

    const claims = { role: 'dono', lojaId, usuario, nome, operadorId };
    const sessaoPayload = { ...claims, uid, lojaNome };
    const tokenCookie = assinarTokenSessao(sessaoPayload, segredoSessao);
    const customToken = criarFirebaseCustomToken(sa, uid, claims);

    res.setHeader('Set-Cookie', montarHeaderSetCookieSessao(tokenCookie, req, DURACAO_SESSAO_SEGUNDOS));
    return res.status(200).json({
      ok: true,
      customToken,
      databaseId: dbId,
      sessao: sessaoPayload,
    });
  }

  if (acao === 'login') {
    const usuario = normalizarIdentificador(body?.usuario);
    const senha = String(body?.senha || '');
    if (!usuario || !senha) {
      return res.status(400).json({ ok: false, error: 'Informe usuário e senha.' });
    }

    const lockoutKey = montarChaveLockout(lojaId, usuario);
    const estadoLock = await consultarEstadoLockout(sa, accessToken, lojaId, lockoutKey);
    if (estadoLock.segundosRestantes > 0) {
      return res.status(429).json({
        ok: false,
        bloqueado: true,
        segundosRestantes: estadoLock.segundosRestantes,
        error: `Conta temporariamente bloqueada após ${MAX_TENTATIVAS_LOCKOUT} tentativas incorretas. Aguarde ${Math.ceil(
          estadoLock.segundosRestantes / 60
        )} min.`,
      });
    }

    const cred = await lerDocFirestore(
      sa,
      accessToken,
      'credenciais_acesso',
      montarIdCredencial(lojaId, usuario)
    );

    if (!cred || cred.ativo === false || !verificarHashSenhaPbkdf2(senha, cred.senhaHash)) {
      const falha = await registrarFalhaLockout(sa, accessToken, lockoutKey, estadoLock);
      const restantes = Math.max(0, MAX_TENTATIVAS_LOCKOUT - falha.tentativas);
      return res.status(falha.segundosRestantes > 0 ? 429 : 401).json({
        ok: false,
        bloqueado: falha.segundosRestantes > 0,
        segundosRestantes: falha.segundosRestantes,
        tentativasRestantes: restantes,
        error:
          falha.segundosRestantes > 0
            ? 'Muitas tentativas incorretas. Acesso bloqueado por 15 minutos.'
            : `Usuário ou senha incorretos (${restantes} tentativa(s) restante(s)).`,
      });
    }

    await limparLockout(sa, accessToken, lockoutKey);

    const claims = {
      role: String(cred.role || 'tecnico'),
      lojaId: String(cred.lojaId || lojaId),
      usuario: String(cred.usuario || usuario),
      nome: String(cred.nome || usuario),
      operadorId: String(cred.operadorId || 'membro_dono'),
    };
    const sessaoPayload = {
      ...claims,
      uid: String(cred.uid || `uid_${lojaId}_${claims.operadorId}`),
      lojaNome: String(cred.lojaNome || 'Minha Assistência Técnica'),
    };

    const tokenCookie = assinarTokenSessao(sessaoPayload, segredoSessao);
    const customToken = criarFirebaseCustomToken(sa, sessaoPayload.uid, claims);

    res.setHeader('Set-Cookie', montarHeaderSetCookieSessao(tokenCookie, req, DURACAO_SESSAO_SEGUNDOS));
    return res.status(200).json({
      ok: true,
      customToken,
      databaseId: dbId,
      sessao: sessaoPayload,
    });
  }

  if (acao === 'cadastrar_ou_atualizar_credencial') {
    const sessao = lerSessaoCookie(req, segredoSessao);
    if (!sessao || !['master', 'dono', 'admin'].includes(String(sessao.role || '').toLowerCase())) {
      return res.status(403).json({
        ok: false,
        error: 'Apenas o Dono / Administrador autenticado pode gerenciar senhas na nuvem.',
      });
    }

    const lojaAlvo = sanitizarChaveLockout(sessao.lojaId || lojaId);
    const usuario = normalizarIdentificador(body?.usuario);
    const senha = String(body?.senha || '');
    const nome = String(body?.nome || '').trim();
    const cargo = String(body?.cargo || 'Técnico').trim();
    const operadorId = String(body?.operadorId || '').trim();
    const role = resolverRolePorCargo(cargo);

    if (!usuario || usuario.length < 3 || !nome || !operadorId) {
      return res.status(400).json({
        ok: false,
        error: 'Informe nome, operadorId e usuário válido (mín. 3 caracteres).',
      });
    }

    const pol = validarPoliticaSenhaServidor(senha, usuario);
    if (!pol.valido) {
      return res.status(400).json({ ok: false, error: pol.erro });
    }

    const bootstrapDocId = `bootstrap_${lojaAlvo}`;
    const bootstrapAtual =
      operadorId === 'membro_loja' || operadorId === 'membro_dono'
        ? await lerDocFirestore(sa, accessToken, 'config_sistema', bootstrapDocId)
        : null;

    if (operadorId === 'membro_loja' && bootstrapAtual?.adminUsuario === usuario) {
      return res.status(400).json({
        ok: false,
        error: 'O login da Loja não pode usar o mesmo usuário do Administrador.',
      });
    }
    if (operadorId === 'membro_dono' && bootstrapAtual?.lojaUsuario === usuario) {
      return res.status(400).json({
        ok: false,
        error: 'O usuário do Administrador deve ser diferente do usuário da Loja.',
      });
    }

    const uid = `uid_${lojaAlvo}_${sanitizarChaveLockout(operadorId)}`;
    const senhaHash = criarHashSenhaPbkdf2(senha);
    const agoraIso = new Date().toISOString();

    const operacoes = [
      gravarDocFirestore(
        sa,
        accessToken,
        'credenciais_acesso',
        montarIdCredencial(lojaAlvo, usuario),
        {
          uid,
          lojaId: lojaAlvo,
          lojaNome: sessao.lojaNome || 'Minha Assistência Técnica',
          operadorId,
          nome,
          usuario,
          cargo,
          role,
          ativo: body?.ativo !== false,
          senhaHash,
          atualizadoEm: agoraIso,
        }
      ),
    ];

    if (operadorId === 'membro_loja' && bootstrapAtual) {
      const usuarioAntigo = normalizarIdentificador(bootstrapAtual.lojaUsuario);
      if (usuarioAntigo && usuarioAntigo !== usuario) {
        operacoes.push(
          gravarDocFirestore(
            sa,
            accessToken,
            'credenciais_acesso',
            montarIdCredencial(lojaAlvo, usuarioAntigo),
            { ativo: false, atualizadoEm: agoraIso }
          )
        );
      }
      operacoes.push(
        gravarDocFirestore(sa, accessToken, 'config_sistema', bootstrapDocId, {
          ...bootstrapAtual,
          lojaUsuario: usuario,
        })
      );
    } else if (operadorId === 'membro_dono' && bootstrapAtual) {
      const adminAntigo = normalizarIdentificador(bootstrapAtual.adminUsuario);
      if (adminAntigo && adminAntigo !== usuario) {
        operacoes.push(
          gravarDocFirestore(
            sa,
            accessToken,
            'credenciais_acesso',
            montarIdCredencial(lojaAlvo, adminAntigo),
            { ativo: false, atualizadoEm: agoraIso }
          )
        );
      }
      operacoes.push(
        gravarDocFirestore(sa, accessToken, 'config_sistema', bootstrapDocId, {
          ...bootstrapAtual,
          adminUsuario: usuario,
        })
      );
    }

    await Promise.all(operacoes);

    return res.status(200).json({ ok: true, uid, usuario, role });
  }

  return res.status(400).json({ ok: false, error: 'Ação de autenticação desconhecida.' });
}
