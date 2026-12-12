import crypto from 'node:crypto';
import {
  DURACAO_MASTER_GATE_SEGUNDOS,
  DURACAO_SESSAO_SEGUNDOS,
  NOME_COOKIE_MASTER_GATE,
  assinarTokenSessao,
  extrairServiceAccountOpcional,
  lerCookieAssinadoPorNome,
  lerSessaoCookie,
  montarHeaderSetCookieNome,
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
const RATE_LIMIT_STATUS_MAX = 90;
const MAX_AUDITORIA_EVENTOS = 150;
const HORAS_SESSAO_ATIVA_LISTA = 12;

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
const memRateLimitStatus = new Map();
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

export const CHAVES_PERMISSOES_SERVIDOR = [
  'abrir_os',
  'editar_os',
  'finalizar_os',
  'gerenciar_orcamentos',
  'gerenciar_garantias',
  'vender_balcao',
  'gestao_caixa',
  'dar_desconto',
  'alterar_preco',
  'estornar_venda',
  'reimprimir_comprovante',
  'gerenciar_estoque',
  'repor_estoque',
  'excluir_estoque',
  'imprimir_etiquetas',
  'gerenciar_clientes',
  'ver_custo_lucro',
  'gerenciar_despesas',
  'ver_relatorios',
  'configuracoes',
];

export function sanitizarPermissoesOperadorServidor(raw, role = 'loja') {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const roleNorm = String(role || '').toLowerCase();
  const ehAdmin = ['master', 'dono', 'admin', 'admin_loja'].includes(roleNorm);
  /** @type {Record<string, boolean>} */
  const out = {};
  let temAlguma = false;
  for (const chave of CHAVES_PERMISSOES_SERVIDOR) {
    if (typeof raw[chave] === 'boolean') {
      out[chave] = raw[chave];
      temAlguma = true;
    }
  }
  if (!temAlguma) return null;
  if (!ehAdmin) {
    out.configuracoes = false;
  }
  return out;
}

export function resolverPermissoesSalvasBootstrap(bootstrapDoc, credDoc, operadorId, role) {
  const roleNorm = String(role || '').toLowerCase();
  if (['master', 'dono', 'admin', 'admin_loja'].includes(roleNorm)) {
    return null;
  }
  const opId = String(operadorId || '').trim();
  const mapaEquipe =
    bootstrapDoc?.permissoesEquipe && typeof bootstrapDoc.permissoesEquipe === 'object'
      ? bootstrapDoc.permissoesEquipe
      : null;
  const candidatas =
    opId === 'membro_loja' || roleNorm === 'loja'
      ? bootstrapDoc?.lojaPermissoes || mapaEquipe?.[opId] || credDoc?.permissoes || null
      : mapaEquipe?.[opId] || credDoc?.permissoes || null;
  return sanitizarPermissoesOperadorServidor(candidatas, roleNorm);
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

async function obterAccessTokenAdmin(sa, timeoutMs = 0) {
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

  const fetchOpts = {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: jwt,
    }),
  };
  if (timeoutMs > 0 && typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    fetchOpts.signal = AbortSignal.timeout(timeoutMs);
  }

  const resp = await fetch('https://oauth2.googleapis.com/token', fetchOpts);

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

async function lerDocFirestore(sa, accessToken, colecao, docId, timeoutMs = 0) {
  const fetchOpts = {
    headers: { Authorization: `Bearer ${accessToken}` },
  };
  if (timeoutMs > 0 && typeof AbortSignal !== 'undefined' && typeof AbortSignal.timeout === 'function') {
    fetchOpts.signal = AbortSignal.timeout(timeoutMs);
  }
  const resp = await fetch(docUrl(sa, colecao, docId), fetchOpts);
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

function mascararIp(ip) {
  const bruto = String(ip || '').trim();
  if (!bruto || bruto === 'desconhecido') return 'oculto';
  if (bruto.includes('.')) {
    const partes = bruto.split('.');
    if (partes.length === 4) {
      return `${partes[0]}.${partes[1]}.${partes[2]}.xxx`;
    }
  }
  if (bruto.includes(':')) {
    const segs = bruto.split(':').filter(Boolean);
    if (segs.length >= 2) {
      return `${segs.slice(0, 3).join(':')}::xxx`;
    }
  }
  return 'oculto';
}

function formatarDataHoraBr(ts = Date.now()) {
  try {
    return new Intl.DateTimeFormat('pt-BR', {
      timeZone: 'America/Sao_Paulo',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false,
    }).format(new Date(ts));
  } catch {
    return new Date(ts).toISOString();
  }
}

function verificarRateLimitBucket(ip, mapa, limiteMax) {
  const agora = Date.now();
  const atual = mapa.get(ip);
  if (!atual || agora > atual.resetEm) {
    mapa.set(ip, { contagem: 1, resetEm: agora + RATE_LIMIT_JANELA_MS });
    return { permitido: true };
  }
  atual.contagem += 1;
  if (atual.contagem > limiteMax) {
    return {
      permitido: false,
      retryAfter: Math.max(1, Math.ceil((atual.resetEm - agora) / 1000)),
    };
  }
  if (mapa.size > 500) {
    for (const [k, v] of mapa.entries()) {
      if (agora > v.resetEm) mapa.delete(k);
    }
  }
  return { permitido: true };
}

function verificarRateLimitIp(ip) {
  return verificarRateLimitBucket(ip, memRateLimit, RATE_LIMIT_MAX_REQS);
}

function verificarRateLimitStatusIp(ip) {
  return verificarRateLimitBucket(ip, memRateLimitStatus, RATE_LIMIT_STATUS_MAX);
}

function extrairHostsRequisicao(req) {
  const candidatos = [req?.headers?.['x-forwarded-host'], req?.headers?.host];
  const hosts = [];
  for (const bruto of candidatos) {
    if (!bruto) continue;
    const primeiro = String(bruto).split(',')[0].trim().toLowerCase();
    if (primeiro && !hosts.includes(primeiro)) {
      hosts.push(primeiro);
    }
  }
  return hosts;
}

function isOrigemPermitida(req) {
  const origin = req?.headers?.origin;
  if (!origin) return true;
  const hostsReq = extrairHostsRequisicao(req);
  try {
    const parsedOrigin = new URL(origin);
    const originHost = parsedOrigin.host.toLowerCase();
    const sameHost = hostsReq.includes(originHost);
    const isLocalhost =
      parsedOrigin.hostname === 'localhost' || parsedOrigin.hostname === '127.0.0.1';
    const isVercelPreview = parsedOrigin.hostname.endsWith('.vercel.app');
    return Boolean(sameHost || isLocalhost || isVercelPreview);
  } catch {
    return false;
  }
}

function compararStringsSeguro(a, b) {
  const sa = String(a || '');
  const sb = String(b || '');
  if (!sa || !sb) return false;
  const ba = Buffer.from(sa, 'utf8');
  const bb = Buffer.from(sb, 'utf8');
  return ba.length === bb.length && crypto.timingSafeEqual(ba, bb);
}

function isSessaoMaster(sessao) {
  return Boolean(
    sessao &&
      (sessao.is_master === true || String(sessao.role || '').toLowerCase() === 'master')
  );
}

export function isRegistroDoProgramador(reg, masterUserEnv = process.env.MASTER_ADMIN_USER) {
  if (!reg || typeof reg !== 'object') return false;
  const masterUser = normalizarIdentificador(masterUserEnv || '');
  const role = String(reg.role || '').toLowerCase();
  const acao = String(reg.acao || '').toUpperCase();
  const operadorId = String(reg.operadorId || '');
  const usuario = normalizarIdentificador(reg.usuario || '');
  return (
    role === 'master' ||
    operadorId === 'master_programador' ||
    acao.includes('MASTER') ||
    Boolean(masterUser && usuario === masterUser)
  );
}

function isSessaoAdmin(sessao) {
  return Boolean(
    sessao &&
      (isSessaoMaster(sessao) ||
        ['dono', 'admin', 'admin_loja'].includes(String(sessao.role || '').toLowerCase()))
  );
}

function sanitizarTextoCurto(valor, maxLen = 140) {
  return String(valor || '')
    .replace(/[\r\n\t]+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

function docIdSessao(lojaId, operadorId) {
  return `sessao_${sanitizarChaveLockout(lojaId)}__${sanitizarChaveLockout(operadorId || 'op')}`;
}

function docIdIndiceSessoes(lojaId) {
  return `sessoes_idx_${sanitizarChaveLockout(lojaId)}`;
}

function docIdAuditoria(lojaId) {
  return `auditoria_${sanitizarChaveLockout(lojaId)}`;
}

async function registrarAuditoriaSeguranca(sa, accessToken, lojaId, evento) {
  try {
    const lojaLimpa = sanitizarChaveLockout(lojaId);
    const idDoc = docIdAuditoria(lojaLimpa);
    const atual = await lerDocFirestore(sa, accessToken, 'config_sistema', idDoc).catch(() => null);
    const listaAtual = Array.isArray(atual?.eventos) ? atual.eventos : [];
    const ts = Date.now();
    const novoEvento = {
      id: `aud_${ts.toString(36)}_${crypto.randomBytes(3).toString('hex')}`,
      timestamp: ts,
      dataHora: formatarDataHoraBr(ts),
      usuario: sanitizarTextoCurto(evento.usuario || 'sistema', 60),
      nome: sanitizarTextoCurto(evento.nome || '', 80),
      role: sanitizarTextoCurto(evento.role || '', 30),
      acao: sanitizarTextoCurto(evento.acao || 'EVENTO', 40),
      sucesso: evento.sucesso !== false,
      motivo: sanitizarTextoCurto(evento.motivo || '', 180),
      dispositivoInfo: sanitizarTextoCurto(evento.dispositivoInfo || '', 90),
      ipMascarado: sanitizarTextoCurto(evento.ipMascarado || 'oculto', 40),
    };
    const eventos = [novoEvento, ...listaAtual].slice(0, MAX_AUDITORIA_EVENTOS);
    await gravarDocFirestore(sa, accessToken, 'config_sistema', idDoc, {
      lojaId: lojaLimpa,
      atualizadoEm: ts,
      eventos,
    });
  } catch {
    // auditoria nunca bloqueia autenticacao
  }
}

async function registrarSessaoAtivaServidor(
  sa,
  accessToken,
  lojaId,
  sessaoPayload,
  dispositivoInfo,
  ip
) {
  try {
    const lojaLimpa = sanitizarChaveLockout(lojaId);
    const operadorId = sanitizarTextoCurto(sessaoPayload.operadorId || 'membro_dono', 60);
    const ts = Date.now();
    const dataLogin = formatarDataHoraBr(ts);
    const registroSessao = {
      sessaoId: String(sessaoPayload.sessaoId || ''),
      lojaId: lojaLimpa,
      operadorId,
      usuario: sanitizarTextoCurto(sessaoPayload.usuario || '', 60),
      nome: sanitizarTextoCurto(sessaoPayload.nome || '', 80),
      role: sanitizarTextoCurto(sessaoPayload.role || 'tecnico', 30),
      dispositivoInfo: sanitizarTextoCurto(dispositivoInfo || 'Navegador Web', 90),
      ipMascarado: mascararIp(ip),
      dataLogin,
      ultimaAtividade: dataLogin,
      timestampLogin: ts,
      revogada: false,
      motivoInvalidacao: '',
    };

    const idIdx = docIdIndiceSessoes(lojaLimpa);
    const idxAtual = await lerDocFirestore(sa, accessToken, 'config_sistema', idIdx).catch(() => null);
    const operadoresAtuais = Array.isArray(idxAtual?.operadores)
      ? idxAtual.operadores.filter((x) => typeof x === 'string' && x.trim().length > 0)
      : [];
    const operadoresUnicos = Array.from(new Set([...operadoresAtuais, operadorId])).slice(-40);

    await Promise.all([
      gravarDocFirestore(
        sa,
        accessToken,
        'config_sistema',
        docIdSessao(lojaLimpa, operadorId),
        registroSessao
      ),
      gravarDocFirestore(sa, accessToken, 'config_sistema', idIdx, {
        lojaId: lojaLimpa,
        atualizadoEm: ts,
        operadores: operadoresUnicos,
      }),
    ]);
  } catch {
    // falha silenciosa para nao derrubar login se escrita auxiliar falhar
  }
}

async function revogarSessaoServidor(sa, accessToken, lojaId, operadorId, motivo) {
  try {
    const lojaLimpa = sanitizarChaveLockout(lojaId);
    const opLimpo = sanitizarTextoCurto(operadorId || 'membro_loja', 60);
    const idDoc = docIdSessao(lojaLimpa, opLimpo);
    const atual = await lerDocFirestore(sa, accessToken, 'config_sistema', idDoc).catch(() => null);
    await gravarDocFirestore(sa, accessToken, 'config_sistema', idDoc, {
      ...(atual || {}),
      lojaId: lojaLimpa,
      operadorId: opLimpo,
      revogada: true,
      motivoInvalidacao: sanitizarTextoCurto(
        motivo || 'Sua sessão foi encerrada por segurança. Faça login novamente.',
        200
      ),
      revogadaEm: Date.now(),
    });
  } catch {
    // ignora
  }
}

async function validarSessaoServidor(sa, accessToken, sessao, timeoutMs = 0) {
  if (!sessao || !sessao.sessaoId) {
    return { valida: true };
  }
  try {
    const idDoc = docIdSessao(sessao.lojaId || 'loja-matriz', sessao.operadorId || 'membro_dono');
    const doc = await lerDocFirestore(sa, accessToken, 'config_sistema', idDoc, timeoutMs);
    if (!doc) {
      return { valida: true };
    }
    if (doc.revogada === true) {
      return {
        valida: false,
        motivo:
          doc.motivoInvalidacao ||
          'Sua sessão foi encerrada por segurança. Faça login novamente.',
      };
    }
    if (doc.sessaoId && String(doc.sessaoId) !== String(sessao.sessaoId)) {
      return {
        valida: false,
        motivo: `Esta conta foi acessada em outro dispositivo (${
          doc.dispositivoInfo || 'Outro aparelho'
        }). Para sua segurança, esta sessão foi encerrada.`,
      };
    }
    return { valida: true };
  } catch {
    return { valida: true };
  }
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

function normalizarSlugLojaServer(texto) {
  return String(texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

async function lerRegistroLojas(sa, accessToken, timeoutMs = 6000) {
  const reg = await lerDocFirestore(sa, accessToken, 'config_sistema', 'lojas_registry', timeoutMs).catch(
    () => null
  );
  const listaBruta = Array.isArray(reg?.lojas) ? reg.lojas : [];
  const mapa = new Map();
  mapa.set('loja-matriz', {
    lojaId: 'loja-matriz',
    nome: 'Loja Matriz (Padrão)',
    slug: 'loja-matriz',
    ativa: true,
    padrao: true,
    criadoEm: 0,
  });
  for (const item of listaBruta) {
    if (!item || !item.lojaId) continue;
    const idLimpo = sanitizarChaveLockout(item.lojaId);
    mapa.set(idLimpo, {
      lojaId: idLimpo,
      nome: sanitizarTextoCurto(item.nome || idLimpo, 120) || idLimpo,
      slug: normalizarSlugLojaServer(item.slug || idLimpo) || idLimpo,
      cnpj: item.cnpj ? sanitizarTextoCurto(item.cnpj, 24) : '',
      telefone: item.telefone ? sanitizarTextoCurto(item.telefone, 24) : '',
      cidade: item.cidade ? sanitizarTextoCurto(item.cidade, 60) : '',
      limiteUsuarios: Number.isFinite(Number(item.limiteUsuarios)) ? Number(item.limiteUsuarios) : 0,
      modulosLiberados:
        item.modulosLiberados && typeof item.modulosLiberados === 'object'
          ? item.modulosLiberados
          : null,
      ativa: item.ativa !== false,
      padrao: idLimpo === 'loja-matriz' || Boolean(item.padrao),
      criadoEm: Number(item.criadoEm || 0),
      adminUsuario: item.adminUsuario ? String(item.adminUsuario) : undefined,
    });
  }
  return Array.from(mapa.values());
}

async function verificarLojaAutorizada(sa, accessToken, lojaId, timeoutMs = 4500) {
  const idLimpo = sanitizarChaveLockout(lojaId || 'loja-matriz');
  if (idLimpo === 'loja-matriz') {
    const lista = await lerRegistroLojas(sa, accessToken, timeoutMs);
    const matriz = lista.find((l) => l.lojaId === 'loja-matriz');
    return { existe: true, ativa: matriz ? matriz.ativa !== false : true, loja: matriz || null };
  }
  const lista = await lerRegistroLojas(sa, accessToken, timeoutMs);
  const encontrada = lista.find(
    (l) => l.lojaId === idLimpo || l.slug === normalizarSlugLojaServer(idLimpo)
  );
  if (encontrada) {
    return { existe: true, ativa: encontrada.ativa !== false, loja: encontrada };
  }
  const [boot, assist] = await Promise.all([
    lerDocFirestore(sa, accessToken, 'config_sistema', `bootstrap_${idLimpo}`, timeoutMs).catch(() => null),
    lerDocFirestore(sa, accessToken, 'assistencias', idLimpo, timeoutMs).catch(() => null),
  ]);
  if (boot || assist) {
    return { existe: true, ativa: true, loja: null };
  }
  return { existe: false, ativa: false, loja: null };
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
  const hostsReq = extrairHostsRequisicao(req);
  if (!origin) return;

  try {
    const parsedOrigin = new URL(origin);
    const sameHost = hostsReq.includes(parsedOrigin.host.toLowerCase());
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

function resumirSessaoPublica(sessao) {
  if (!sessao) return null;
  return {
    uid: sessao.uid,
    role: sessao.role,
    is_master: isSessaoMaster(sessao),
    lojaId: sessao.lojaId,
    lojaNome: sessao.lojaNome,
    nome: sessao.nome,
    usuario: sessao.usuario,
    operadorId: sessao.operadorId,
    sessaoId: sessao.sessaoId || undefined,
    permissoes: sessao.permissoes || null,
  };
}

export default async function handler(req, res) {
  aplicarCorsSeguro(req, res);
  if (req.method === 'OPTIONS') {
    return res.status(204).end();
  }
  if (req.method !== 'GET' && req.method !== 'POST') {
    return res.status(405).json({ ok: false, error: 'Método não permitido.' });
  }
  if (req.method === 'POST' && !isOrigemPermitida(req)) {
    return res.status(403).json({ ok: false, error: 'Origem da requisição não autorizada.' });
  }

  const body = req.method === 'POST' ? await lerBodyJson(req) : {};
  const acao = String(req.query?.acao || body?.acao || '').trim();
  const lojaId = sanitizarChaveLockout(body?.lojaId || req.query?.lojaId || 'loja-matriz');
  const dispositivoInfo = sanitizarTextoCurto(body?.dispositivoInfo || '', 90);
  const ip = extrairIpCliente(req);
  const ipMascarado = mascararIp(ip);

  const sa = extrairServiceAccountOpcional();
  const dbId = obterDatabaseId();

  if (acao === 'logout') {
    if (sa) {
      try {
        const segredoSessao = obterSegredoSessao(sa);
        const sessao = lerSessaoCookie(req, segredoSessao);
        if (sessao) {
          const accessToken = await obterAccessTokenAdmin(sa);
          const idDoc = docIdSessao(sessao.lojaId || lojaId, sessao.operadorId || 'membro_dono');
          const atual = await lerDocFirestore(sa, accessToken, 'config_sistema', idDoc).catch(() => null);
          if (!sessao.sessaoId || !atual?.sessaoId || atual.sessaoId === sessao.sessaoId) {
            await revogarSessaoServidor(
              sa,
              accessToken,
              sessao.lojaId || lojaId,
              sessao.operadorId || 'membro_dono',
              'Sessão encerrada pelo usuário.'
            );
          }
          await registrarAuditoriaSeguranca(sa, accessToken, sessao.lojaId || lojaId, {
            usuario: sessao.usuario,
            nome: sessao.nome,
            role: sessao.role,
            acao: 'LOGOUT',
            sucesso: true,
            motivo: sanitizarTextoCurto(body?.motivo || 'Logout voluntário', 120),
            dispositivoInfo: dispositivoInfo || atual?.dispositivoInfo || '',
            ipMascarado,
          });
        }
      } catch {
        // logout sempre prossegue e limpa cookie
      }
    }
    res.setHeader('Set-Cookie', [
      montarHeaderSetCookieSessao('', req, 0),
      montarHeaderSetCookieNome(NOME_COOKIE_MASTER_GATE, '', req, 0),
    ]);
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
        lojaSenhaRevogada: false,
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
  const acoesLeituraStatus = new Set([
    'status_auth',
    'verificar_sessao',
    'checar_status_lockout',
    'checar_sessao_master',
  ]);
  const rl = acoesLeituraStatus.has(acao)
    ? verificarRateLimitStatusIp(ip)
    : verificarRateLimitIp(ip);
  if (!rl.permitido) {
    return res.status(429).json({
      ok: false,
      servidorConfigurado: true,
      error: `Muitas requisições seguidas. Aguarde ${rl.retryAfter}s para tentar novamente.`,
      retryAfter: rl.retryAfter,
    });
  }

  if (acao === 'validar_master_token') {
    const masterTokenEnv = String(process.env.MASTER_PORTAL_TOKEN || '').trim();
    if (!masterTokenEnv) {
      return res.status(503).json({
        ok: false,
        configurado: false,
        validado: false,
        error:
          'Portal do Programador aguardando configuração de MASTER_PORTAL_TOKEN, MASTER_ADMIN_USER e MASTER_ADMIN_PASS na Vercel.',
      });
    }
    const tokenRecebido = String(body?.token || '').trim();
    if (!compararStringsSeguro(tokenRecebido, masterTokenEnv)) {
      return res.status(401).json({
        ok: false,
        configurado: true,
        validado: false,
        error: 'Token do Portal do Programador inválido.',
      });
    }
    const gateToken = assinarTokenSessao(
      { tipo: 'master_gate', ok: true },
      segredoSessao,
      DURACAO_MASTER_GATE_SEGUNDOS
    );
    res.setHeader(
      'Set-Cookie',
      montarHeaderSetCookieNome(
        NOME_COOKIE_MASTER_GATE,
        gateToken,
        req,
        DURACAO_MASTER_GATE_SEGUNDOS
      )
    );
    return res.status(200).json({ ok: true, configurado: true, validado: true });
  }

  if (acao === 'checar_sessao_master') {
    const gate = lerCookieAssinadoPorNome(req, NOME_COOKIE_MASTER_GATE, segredoSessao);
    if (!gate || gate.tipo !== 'master_gate') {
      return res.status(401).json({ ok: false, validado: false });
    }
    const novoGate = assinarTokenSessao(
      { tipo: 'master_gate', ok: true },
      segredoSessao,
      DURACAO_MASTER_GATE_SEGUNDOS
    );
    res.setHeader(
      'Set-Cookie',
      montarHeaderSetCookieNome(
        NOME_COOKIE_MASTER_GATE,
        novoGate,
        req,
        DURACAO_MASTER_GATE_SEGUNDOS
      )
    );
    return res.status(200).json({ ok: true, validado: true });
  }

  if (acao === 'status_auth') {
    const sessao = lerSessaoCookie(req, segredoSessao);
    let precisaSetup = false;
    let bootstrapDoc = null;
    let modulosLiberadosLoja = null;
    let limiteUsuariosLoja = 0;
    let sessaoValida = Boolean(sessao);
    let sessaoEncerrada = false;
    let motivoEncerramento = '';

    try {
      const accessToken = await obterAccessTokenAdmin(sa, 4500);
      const authLoja = await verificarLojaAutorizada(sa, accessToken, lojaId, 4500);
      if (!authLoja.existe && !isSessaoMaster(sessao)) {
        return res.status(200).json({
          ok: true,
          servidorConfigurado: true,
          autenticado: false,
          lojaNaoEncontrada: true,
          precisaSetup: false,
          databaseId: dbId,
          sessao: null,
        });
      }
      if (!authLoja.ativa && !isSessaoMaster(sessao)) {
        return res.status(200).json({
          ok: true,
          servidorConfigurado: true,
          autenticado: false,
          lojaBloqueada: true,
          precisaSetup: false,
          databaseId: dbId,
          sessao: null,
        });
      }

      const sessaoMesmaLoja =
        sessao && (isSessaoMaster(sessao) || !sessao.lojaId || sanitizarChaveLockout(sessao.lojaId) === lojaId);

      modulosLiberadosLoja = authLoja.loja?.modulosLiberados || null;
      limiteUsuariosLoja = Number(authLoja.loja?.limiteUsuarios || 0) || 0;

      const [boot, checkSessao] = await Promise.all([
        lerDocFirestore(sa, accessToken, 'config_sistema', `bootstrap_${lojaId}`, 4500),
        sessaoMesmaLoja
          ? validarSessaoServidor(sa, accessToken, sessao, 4500)
          : Promise.resolve({ valida: false, motivo: 'Sessão pertence a outra loja.' }),
      ]);
      bootstrapDoc = boot;
      precisaSetup = !bootstrapDoc?.adminInicializado;
      if (sessao && (!sessaoMesmaLoja || !checkSessao.valida)) {
        sessaoValida = false;
        if (sessaoMesmaLoja && !checkSessao.valida) {
          sessaoEncerrada = true;
          motivoEncerramento = checkSessao.motivo || 'Sessão encerrada por segurança.';
          res.setHeader('Set-Cookie', montarHeaderSetCookieSessao('', req, 0));
        }
      }
    } catch {
      precisaSetup = false;
    }

    const ehAdminSessao = Boolean(sessaoValida && isSessaoAdmin(sessao));
    const lojaSenhaRevogada = Boolean(bootstrapDoc?.lojaSenhaRevogada);
    const sessaoComPerms = sessaoValida
      ? {
          ...sessao,
          permissoes:
            resolverPermissoesSalvasBootstrap(
              bootstrapDoc,
              null,
              sessao?.operadorId,
              sessao?.role
            ) ||
            sessao?.permissoes ||
            null,
        }
      : null;

    return res.status(200).json({
      ok: true,
      servidorConfigurado: true,
      autenticado: sessaoValida,
      sessaoEncerrada,
      motivoEncerramento: sessaoEncerrada ? motivoEncerramento : undefined,
      precisaSetup,
      temLoginLoja: Boolean(bootstrapDoc?.lojaUsuario),
      lojaSenhaRevogada,
      lojaUsuarioRevogado: lojaSenhaRevogada ? bootstrapDoc?.lojaUsuario || null : null,
      adminUsuario: ehAdminSessao ? bootstrapDoc?.adminUsuario || null : null,
      lojaUsuario: ehAdminSessao ? bootstrapDoc?.lojaUsuario || null : null,
      lojaPermissoes: ehAdminSessao
        ? sanitizarPermissoesOperadorServidor(bootstrapDoc?.lojaPermissoes, 'loja')
        : undefined,
      permissoesEquipe: ehAdminSessao ? bootstrapDoc?.permissoesEquipe || null : undefined,
      modulosLiberados: modulosLiberadosLoja,
      limiteUsuarios: limiteUsuariosLoja,
      databaseId: dbId,
      sessao: sessaoComPerms ? resumirSessaoPublica(sessaoComPerms) : null,
    });
  }

  const accessToken = await obterAccessTokenAdmin(sa);

  if (acao === 'verificar_sessao') {
    const sessao = lerSessaoCookie(req, segredoSessao);
    if (!sessao) {
      return res.status(200).json({
        ok: true,
        autenticado: false,
        sessaoEncerrada: true,
        motivoEncerramento: 'Sua sessão expirou. Faça login novamente.',
        sessao: null,
      });
    }
    const [check, bootSessao] = await Promise.all([
      validarSessaoServidor(sa, accessToken, sessao),
      lerDocFirestore(
        sa,
        accessToken,
        'config_sistema',
        `bootstrap_${sanitizarChaveLockout(sessao.lojaId || lojaId)}`
      ).catch(() => null),
    ]);
    if (!check.valida) {
      res.setHeader('Set-Cookie', montarHeaderSetCookieSessao('', req, 0));
      return res.status(200).json({
        ok: true,
        autenticado: false,
        sessaoEncerrada: true,
        motivoEncerramento: check.motivo,
        sessao: null,
      });
    }
    const sessaoAtualizada = {
      ...sessao,
      permissoes:
        resolverPermissoesSalvasBootstrap(bootSessao, null, sessao.operadorId, sessao.role) ||
        sessao.permissoes ||
        null,
    };
    return res.status(200).json({
      ok: true,
      autenticado: true,
      sessaoEncerrada: false,
      sessao: resumirSessaoPublica(sessaoAtualizada),
    });
  }

  if (acao === 'checar_status_lockout') {
    const usuarioReq = normalizarIdentificador(body?.usuario || req.query?.usuario || '');
    const chavesParaChecar = [];
    if (usuarioReq) {
      chavesParaChecar.push(montarChaveLockout(lojaId, usuarioReq));
    } else {
      const boot = await lerDocFirestore(
        sa,
        accessToken,
        'config_sistema',
        `bootstrap_${lojaId}`
      ).catch(() => null);
      if (boot?.lojaUsuario) {
        chavesParaChecar.push(montarChaveLockout(lojaId, normalizarIdentificador(boot.lojaUsuario)));
      }
      if (boot?.adminUsuario) {
        chavesParaChecar.push(montarChaveLockout(lojaId, normalizarIdentificador(boot.adminUsuario)));
      }
    }

    if (chavesParaChecar.length === 0) {
      return res.status(200).json({
        ok: true,
        bloqueado: false,
        segundosRestantes: 0,
        tentativas: 0,
        revogadoEm: 0,
      });
    }

    const estados = await Promise.all(
      chavesParaChecar.map((chave) => consultarEstadoLockout(sa, accessToken, lojaId, chave))
    );
    const maior = estados.reduce(
      (acc, cur) => (cur.segundosRestantes > acc.segundosRestantes ? cur : acc),
      estados[0]
    );
    return res.status(200).json({
      ok: true,
      bloqueado: maior.segundosRestantes > 0,
      segundosRestantes: maior.segundosRestantes,
      tentativas: maior.tentativas,
      revogadoEm: maior.revogadoEm || 0,
    });
  }

  if (acao === 'renovar_token') {
    const sessao = lerSessaoCookie(req, segredoSessao);
    if (!sessao) {
      return res.status(401).json({ ok: false, error: 'Sessão expirada ou ausente.' });
    }
    const [check, bootRen] = await Promise.all([
      validarSessaoServidor(sa, accessToken, sessao),
      lerDocFirestore(
        sa,
        accessToken,
        'config_sistema',
        `bootstrap_${sanitizarChaveLockout(sessao.lojaId || lojaId)}`
      ).catch(() => null),
    ]);
    if (!check.valida) {
      res.setHeader('Set-Cookie', montarHeaderSetCookieSessao('', req, 0));
      return res.status(401).json({
        ok: false,
        sessaoEncerrada: true,
        error: check.motivo || 'Sessão encerrada por segurança.',
      });
    }
    const sessaoAtualizada = {
      ...sessao,
      permissoes:
        resolverPermissoesSalvasBootstrap(bootRen, null, sessao.operadorId, sessao.role) ||
        sessao.permissoes ||
        null,
    };
    const customToken = criarFirebaseCustomToken(sa, sessao.uid, {
      role: sessao.role,
      ...(isSessaoMaster(sessao) ? { is_master: true } : {}),
      lojaId: sessao.lojaId,
      usuario: sessao.usuario,
      nome: sessao.nome,
      operadorId: sessao.operadorId,
    });
    return res.status(200).json({
      ok: true,
      customToken,
      databaseId: dbId,
      sessao: resumirSessaoPublica(sessaoAtualizada),
    });
  }

  if (acao === 'autenticar_master') {
    const masterUserEnv = normalizarIdentificador(process.env.MASTER_ADMIN_USER || '');
    const masterPassEnv = String(process.env.MASTER_ADMIN_PASS || '').trim();
    if (!masterUserEnv || !masterPassEnv) {
      return res.status(503).json({
        ok: false,
        configurado: false,
        error:
          'Credenciais do Programador (MASTER_ADMIN_USER / MASTER_ADMIN_PASS) não configuradas na Vercel.',
      });
    }

    const gate = lerCookieAssinadoPorNome(req, NOME_COOKIE_MASTER_GATE, segredoSessao);
    if (!gate || gate.tipo !== 'master_gate') {
      return res.status(401).json({
        ok: false,
        error: 'Link exclusivo do Programador não validado. Acesse pelo link autorizado.',
      });
    }

    const lockoutKey = `master__${sanitizarChaveLockout(ip)}`;
    const estadoLock = await consultarEstadoLockout(sa, accessToken, lojaId, lockoutKey);
    if (estadoLock.segundosRestantes > 0) {
      return res.status(429).json({
        ok: false,
        bloqueado: true,
        segundosRestantes: estadoLock.segundosRestantes,
        tentativas: estadoLock.tentativas || MAX_TENTATIVAS_LOCKOUT,
        error: `Acesso Master bloqueado após ${MAX_TENTATIVAS_LOCKOUT} tentativas incorretas. Aguarde ${Math.ceil(
          estadoLock.segundosRestantes / 60
        )} min.`,
      });
    }

    const usuarioDigitado = normalizarIdentificador(body?.usuario);
    const senhaDigitada = String(body?.senha || '').trim();
    if (
      !compararStringsSeguro(usuarioDigitado, masterUserEnv) ||
      !compararStringsSeguro(senhaDigitada, masterPassEnv)
    ) {
      const falha = await registrarFalhaLockout(sa, accessToken, lockoutKey, estadoLock);
      const restantes = Math.max(0, MAX_TENTATIVAS_LOCKOUT - falha.tentativas);
      const bloqueouAgora = falha.segundosRestantes > 0;
      await registrarAuditoriaSeguranca(sa, accessToken, lojaId, {
        usuario: usuarioDigitado || 'desconhecido',
        role: 'master',
        acao: bloqueouAgora ? 'CONTA_BLOQUEADA' : 'LOGIN_MASTER_FALHA',
        sucesso: false,
        motivo: bloqueouAgora
          ? `Tentativas Master excedidas (${falha.tentativas}/${MAX_TENTATIVAS_LOCKOUT})`
          : `Credencial Master incorreta (tentativa ${falha.tentativas}/${MAX_TENTATIVAS_LOCKOUT})`,
        dispositivoInfo,
        ipMascarado,
      });
      return res.status(bloqueouAgora ? 429 : 401).json({
        ok: false,
        bloqueado: bloqueouAgora,
        segundosRestantes: falha.segundosRestantes,
        tentativas: falha.tentativas,
        tentativasRestantes: restantes,
        error: bloqueouAgora
          ? 'Muitas tentativas incorretas. Acesso bloqueado por 15 minutos.'
          : `Login ou senha do Programador incorretos (${restantes} tentativa(s) restante(s)).`,
      });
    }

    await limparLockout(sa, accessToken, lockoutKey);

    const sessaoId = crypto.randomBytes(16).toString('hex');
    const claims = {
      role: 'master',
      is_master: true,
      lojaId,
      usuario: masterUserEnv,
      nome: 'Programador Master',
      operadorId: 'master_programador',
    };
    const sessaoPayload = {
      ...claims,
      uid: 'uid_master_programador',
      lojaNome: 'Portal do Programador',
      sessaoId,
    };

    const tokenCookie = assinarTokenSessao(sessaoPayload, segredoSessao);
    const customToken = criarFirebaseCustomToken(sa, sessaoPayload.uid, claims);

    await Promise.all([
      registrarSessaoAtivaServidor(sa, accessToken, lojaId, sessaoPayload, dispositivoInfo, ip),
      registrarAuditoriaSeguranca(sa, accessToken, lojaId, {
        usuario: claims.usuario,
        nome: claims.nome,
        role: 'master',
        acao: 'LOGIN_MASTER_SUCESSO',
        sucesso: true,
        motivo: 'Acesso exclusivo do Programador Master autenticado',
        dispositivoInfo,
        ipMascarado,
      }),
    ]);

    res.setHeader(
      'Set-Cookie',
      montarHeaderSetCookieSessao(tokenCookie, req, DURACAO_SESSAO_SEGUNDOS)
    );
    return res.status(200).json({
      ok: true,
      customToken,
      databaseId: dbId,
      sessao: sessaoPayload,
    });
  }

  if (acao === 'inicializar_admin') {
    const sessaoMaster = lerSessaoCookie(req, segredoSessao);
    if (!isSessaoMaster(sessaoMaster)) {
      return res.status(403).json({
        ok: false,
        error: 'O cadastro inicial de acessos é realizado exclusivamente pelo Portal do Programador.',
      });
    }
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
        senhaRevogada: false,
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
        lojaSenhaRevogada: false,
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
            senhaRevogada: false,
            senhaHash: criarHashSenhaPbkdf2(lojaSenha),
            criadoEm: agoraIso,
            atualizadoEm: agoraIso,
          }
        )
      );
    }

    await Promise.all(gravacoes);

    const sessaoId = crypto.randomBytes(16).toString('hex');
    const claims = { role: 'dono', lojaId, usuario, nome, operadorId };
    const sessaoPayload = { ...claims, uid, lojaNome, sessaoId };
    const tokenCookie = assinarTokenSessao(sessaoPayload, segredoSessao);
    const customToken = criarFirebaseCustomToken(sa, uid, claims);

    await Promise.all([
      registrarSessaoAtivaServidor(sa, accessToken, lojaId, sessaoPayload, dispositivoInfo, ip),
      registrarAuditoriaSeguranca(sa, accessToken, lojaId, {
        usuario,
        nome,
        role: 'dono',
        acao: 'SETUP_INICIAL',
        sucesso: true,
        motivo: configurarLoja
          ? `Admin "${usuario}" e Login da Loja "${lojaUsuario}" criados`
          : `Admin "${usuario}" criado no servidor`,
        dispositivoInfo,
        ipMascarado,
      }),
    ]);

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

    const authLoja = await verificarLojaAutorizada(sa, accessToken, lojaId);
    if (!authLoja.existe) {
      return res.status(404).json({
        ok: false,
        lojaNaoEncontrada: true,
        error: 'Link de loja não reconhecido ou não cadastrado.',
      });
    }
    if (!authLoja.ativa) {
      return res.status(403).json({
        ok: false,
        lojaBloqueada: true,
        error: 'O acesso desta loja está temporariamente suspenso.',
      });
    }

    const lockoutKey = montarChaveLockout(lojaId, usuario);
    const estadoLock = await consultarEstadoLockout(sa, accessToken, lojaId, lockoutKey);
    if (estadoLock.segundosRestantes > 0) {
      await registrarAuditoriaSeguranca(sa, accessToken, lojaId, {
        usuario,
        acao: 'LOGIN_BLOQUEADO',
        sucesso: false,
        motivo: `Tentativa durante lockout (${Math.ceil(estadoLock.segundosRestantes / 60)} min restantes)`,
        dispositivoInfo,
        ipMascarado,
      });
      return res.status(429).json({
        ok: false,
        bloqueado: true,
        segundosRestantes: estadoLock.segundosRestantes,
        tentativas: estadoLock.tentativas || MAX_TENTATIVAS_LOCKOUT,
        error: `Conta temporariamente bloqueada após ${MAX_TENTATIVAS_LOCKOUT} tentativas incorretas. Aguarde ${Math.ceil(
          estadoLock.segundosRestantes / 60
        )} min ou peça ao Admin para liberar.`,
      });
    }

    const cred = await lerDocFirestore(
      sa,
      accessToken,
      'credenciais_acesso',
      montarIdCredencial(lojaId, usuario)
    );

    if (cred && cred.ativo !== false && cred.senhaRevogada === true) {
      return res.status(409).json({
        ok: false,
        senhaRevogada: true,
        usuarioRevogado: String(cred.usuario || usuario),
        error:
          'A senha da loja foi revogada pelo Administrador. Cadastre uma nova senha para continuar.',
      });
    }

    if (!cred || cred.ativo === false || !verificarHashSenhaPbkdf2(senha, cred.senhaHash)) {
      const falha = await registrarFalhaLockout(sa, accessToken, lockoutKey, estadoLock);
      const restantes = Math.max(0, MAX_TENTATIVAS_LOCKOUT - falha.tentativas);
      const bloqueouAgora = falha.segundosRestantes > 0;
      await registrarAuditoriaSeguranca(sa, accessToken, lojaId, {
        usuario,
        role: cred?.role || '',
        acao: bloqueouAgora ? 'CONTA_BLOQUEADA' : 'LOGIN_FALHA',
        sucesso: false,
        motivo: !cred
          ? 'Usuário inexistente'
          : cred.ativo === false
            ? 'Conta desativada'
            : bloqueouAgora
              ? `Senha incorreta (${falha.tentativas}/${MAX_TENTATIVAS_LOCKOUT}) — Bloqueado 15 min`
              : `Senha incorreta (tentativa ${falha.tentativas}/${MAX_TENTATIVAS_LOCKOUT})`,
        dispositivoInfo,
        ipMascarado,
      });
      return res.status(bloqueouAgora ? 429 : 401).json({
        ok: false,
        bloqueado: bloqueouAgora,
        segundosRestantes: falha.segundosRestantes,
        tentativas: falha.tentativas,
        tentativasRestantes: restantes,
        error: bloqueouAgora
          ? 'Muitas tentativas incorretas. Acesso bloqueado por 15 minutos.'
          : `Usuário ou senha incorretos (${restantes} tentativa(s) restante(s)).`,
      });
    }

    const [, bootLogin] = await Promise.all([
      limparLockout(sa, accessToken, lockoutKey),
      lerDocFirestore(
        sa,
        accessToken,
        'config_sistema',
        `bootstrap_${sanitizarChaveLockout(cred.lojaId || lojaId)}`
      ).catch(() => null),
    ]);

    const sessaoId = crypto.randomBytes(16).toString('hex');
    const claims = {
      role: String(cred.role || 'tecnico'),
      lojaId: String(cred.lojaId || lojaId),
      usuario: String(cred.usuario || usuario),
      nome: String(cred.nome || usuario),
      operadorId: String(cred.operadorId || 'membro_dono'),
    };
    const permissoesSessao = resolverPermissoesSalvasBootstrap(
      bootLogin,
      cred,
      claims.operadorId,
      claims.role
    );
    const sessaoPayload = {
      ...claims,
      uid: String(cred.uid || `uid_${lojaId}_${claims.operadorId}`),
      lojaNome: String(cred.lojaNome || 'Minha Assistência Técnica'),
      sessaoId,
      ...(permissoesSessao ? { permissoes: permissoesSessao } : {}),
    };

    const tokenCookie = assinarTokenSessao(sessaoPayload, segredoSessao);
    const customToken = criarFirebaseCustomToken(sa, sessaoPayload.uid, claims);

    await Promise.all([
      registrarSessaoAtivaServidor(
        sa,
        accessToken,
        claims.lojaId,
        sessaoPayload,
        dispositivoInfo,
        ip
      ),
      registrarAuditoriaSeguranca(sa, accessToken, claims.lojaId, {
        usuario: claims.usuario,
        nome: claims.nome,
        role: claims.role,
        acao: 'LOGIN_SUCESSO',
        sucesso: true,
        motivo: `Login realizado com sucesso (${claims.role})`,
        dispositivoInfo,
        ipMascarado,
      }),
    ]);

    res.setHeader('Set-Cookie', montarHeaderSetCookieSessao(tokenCookie, req, DURACAO_SESSAO_SEGUNDOS));
    return res.status(200).json({
      ok: true,
      customToken,
      databaseId: dbId,
      sessao: sessaoPayload,
    });
  }

  if (acao === 'redefinir_senha_revogada') {
    const usuarioBody = normalizarIdentificador(body?.usuario || '');
    const novaSenha = String(body?.novaSenha || '');
    const bootstrapDocId = `bootstrap_${lojaId}`;
    const bootstrapDoc = await lerDocFirestore(sa, accessToken, 'config_sistema', bootstrapDocId);

    if (!bootstrapDoc?.lojaSenhaRevogada || !bootstrapDoc?.lojaUsuario) {
      return res.status(403).json({
        ok: false,
        error: 'A redefinição de senha da loja não está liberada pelo Administrador.',
      });
    }

    const lojaUsuarioOficial = normalizarIdentificador(bootstrapDoc.lojaUsuario);
    const usuarioAlvo = usuarioBody || lojaUsuarioOficial;
    if (!usuarioAlvo || usuarioAlvo !== lojaUsuarioOficial) {
      return res.status(403).json({
        ok: false,
        error: 'A redefinição rápida só se aplica ao usuário oficial da Loja.',
      });
    }

    const pol = validarPoliticaSenhaServidor(novaSenha, usuarioAlvo);
    if (!pol.valido) {
      return res.status(400).json({ ok: false, error: pol.erro });
    }

    const credId = montarIdCredencial(lojaId, usuarioAlvo);
    const credAtual = await lerDocFirestore(sa, accessToken, 'credenciais_acesso', credId);
    if (!credAtual || credAtual.senhaRevogada !== true) {
      return res.status(403).json({
        ok: false,
        error: 'Esta conta não está marcada com senha revogada.',
      });
    }

    const agoraIso = new Date().toISOString();
    const novoHash = criarHashSenhaPbkdf2(novaSenha);
    const sessaoId = crypto.randomBytes(16).toString('hex');

    await Promise.all([
      gravarDocFirestore(sa, accessToken, 'credenciais_acesso', credId, {
        ...credAtual,
        senhaHash: novoHash,
        senhaRevogada: false,
        ativo: true,
        atualizadoEm: agoraIso,
      }),
      gravarDocFirestore(sa, accessToken, 'config_sistema', bootstrapDocId, {
        ...bootstrapDoc,
        lojaSenhaRevogada: false,
        atualizadoEm: agoraIso,
      }),
      limparLockout(sa, accessToken, montarChaveLockout(lojaId, usuarioAlvo)),
    ]);

    const claims = {
      role: String(credAtual.role || 'loja'),
      lojaId: String(credAtual.lojaId || lojaId),
      usuario: usuarioAlvo,
      nome: String(credAtual.nome || 'Loja / Funcionário'),
      operadorId: String(credAtual.operadorId || 'membro_loja'),
    };
    const permissoesRedef = resolverPermissoesSalvasBootstrap(
      bootstrapDoc,
      credAtual,
      claims.operadorId,
      claims.role
    );
    const sessaoPayload = {
      ...claims,
      uid: String(credAtual.uid || `uid_${lojaId}_membro_loja`),
      lojaNome: String(credAtual.lojaNome || 'Minha Assistência Técnica'),
      sessaoId,
      ...(permissoesRedef ? { permissoes: permissoesRedef } : {}),
    };

    const tokenCookie = assinarTokenSessao(sessaoPayload, segredoSessao);
    const customToken = criarFirebaseCustomToken(sa, sessaoPayload.uid, claims);

    await Promise.all([
      registrarSessaoAtivaServidor(sa, accessToken, lojaId, sessaoPayload, dispositivoInfo, ip),
      registrarAuditoriaSeguranca(sa, accessToken, lojaId, {
        usuario: usuarioAlvo,
        nome: claims.nome,
        role: claims.role,
        acao: 'SENHA_REDEFINIDA',
        sucesso: true,
        motivo: 'Nova senha da Loja cadastrada após revogação pelo Administrador',
        dispositivoInfo,
        ipMascarado,
      }),
    ]);

    res.setHeader('Set-Cookie', montarHeaderSetCookieSessao(tokenCookie, req, DURACAO_SESSAO_SEGUNDOS));
    return res.status(200).json({
      ok: true,
      customToken,
      databaseId: dbId,
      sessao: sessaoPayload,
    });
  }

  if (acao === 'revogar_lockout') {
    const sessao = lerSessaoCookie(req, segredoSessao);
    if (!isSessaoAdmin(sessao)) {
      return res.status(403).json({
        ok: false,
        error: 'Apenas o Dono / Administrador autenticado pode desbloquear tentativas.',
      });
    }
    const lojaAlvo = sanitizarChaveLockout(sessao.lojaId || lojaId);
    const agora = Date.now();
    const prefixoLoja = `${lojaAlvo}__`;
    for (const k of [...memLockout.keys()]) {
      if (k.startsWith(prefixoLoja)) {
        memLockout.delete(k);
      }
    }

    const bootstrapDoc = await lerDocFirestore(
      sa,
      accessToken,
      'config_sistema',
      `bootstrap_${lojaAlvo}`
    ).catch(() => null);

    const tarefas = [
      gravarDocFirestore(sa, accessToken, 'controle_login', chaveRevogacaoLoja(lojaAlvo), {
        revogadoEm: agora,
        lojaId: lojaAlvo,
        atualizadoEm: agora,
      }),
      registrarAuditoriaSeguranca(sa, accessToken, lojaAlvo, {
        usuario: sessao.usuario,
        nome: sessao.nome,
        role: sessao.role,
        acao: 'LOCKOUT_REVOGADO',
        sucesso: true,
        motivo: 'Bloqueio por tentativas incorretas (15 min) liberado pelo Admin',
        dispositivoInfo,
        ipMascarado,
      }),
    ];
    if (bootstrapDoc?.lojaUsuario) {
      tarefas.push(
        limparLockout(sa, accessToken, montarChaveLockout(lojaAlvo, bootstrapDoc.lojaUsuario))
      );
    }
    if (bootstrapDoc?.adminUsuario) {
      tarefas.push(
        limparLockout(sa, accessToken, montarChaveLockout(lojaAlvo, bootstrapDoc.adminUsuario))
      );
    }
    await Promise.all(tarefas);

    return res.status(200).json({
      ok: true,
      revogado: true,
      revogadoEm: agora,
    });
  }

  if (acao === 'revogar_senha_loja') {
    const sessao = lerSessaoCookie(req, segredoSessao);
    if (!isSessaoAdmin(sessao)) {
      return res.status(403).json({
        ok: false,
        error: 'Apenas o Dono / Administrador autenticado pode revogar a senha da loja.',
      });
    }
    const lojaAlvo = sanitizarChaveLockout(sessao.lojaId || lojaId);
    const bootstrapDocId = `bootstrap_${lojaAlvo}`;
    const bootstrapAtual = await lerDocFirestore(sa, accessToken, 'config_sistema', bootstrapDocId);

    const lojaUsuario = normalizarIdentificador(bootstrapAtual?.lojaUsuario || '');
    if (!lojaUsuario) {
      return res.status(400).json({
        ok: false,
        error: 'Configure primeiro um Usuário da Loja em Equipe & Acessos antes de revogar.',
      });
    }

    const credId = montarIdCredencial(lojaAlvo, lojaUsuario);
    const credAtual = await lerDocFirestore(sa, accessToken, 'credenciais_acesso', credId);
    const agoraIso = new Date().toISOString();

    await Promise.all([
      gravarDocFirestore(sa, accessToken, 'credenciais_acesso', credId, {
        ...(credAtual || {
          uid: `uid_${lojaAlvo}_membro_loja`,
          lojaId: lojaAlvo,
          lojaNome: sessao.lojaNome || 'Minha Assistência Técnica',
          operadorId: 'membro_loja',
          nome: 'Loja / Funcionário',
          usuario: lojaUsuario,
          cargo: 'Loja / Funcionário',
          role: 'loja',
          ativo: true,
        }),
        senhaHash: '',
        senhaRevogada: true,
        atualizadoEm: agoraIso,
      }),
      gravarDocFirestore(sa, accessToken, 'config_sistema', bootstrapDocId, {
        ...bootstrapAtual,
        lojaSenhaRevogada: true,
        atualizadoEm: agoraIso,
      }),
      revogarSessaoServidor(
        sa,
        accessToken,
        lojaAlvo,
        'membro_loja',
        'A senha da loja foi revogada pelo Administrador. Cadastre uma nova senha no login.'
      ),
      gravarDocFirestore(sa, accessToken, 'controle_login', chaveRevogacaoLoja(lojaAlvo), {
        revogadoEm: Date.now(),
        lojaId: lojaAlvo,
        atualizadoEm: Date.now(),
      }),
      registrarAuditoriaSeguranca(sa, accessToken, lojaAlvo, {
        usuario: sessao.usuario,
        nome: sessao.nome,
        role: sessao.role,
        acao: 'SENHA_LOJA_REVOGADA',
        sucesso: true,
        motivo: `Senha do acesso "${lojaUsuario}" revogada (redefinição obrigatória ativada)`,
        dispositivoInfo,
        ipMascarado,
      }),
    ]);

    return res.status(200).json({
      ok: true,
      revogada: true,
      lojaUsuario,
    });
  }

  if (acao === 'encerrar_sessao_remota') {
    const sessao = lerSessaoCookie(req, segredoSessao);
    if (!isSessaoAdmin(sessao)) {
      return res.status(403).json({
        ok: false,
        error: 'Apenas o Dono / Administrador pode desconectar sessões remotas.',
      });
    }
    const lojaAlvo = sanitizarChaveLockout(sessao.lojaId || lojaId);
    const operadorAlvo = sanitizarTextoCurto(body?.operadorId || '', 60);
    if (!operadorAlvo) {
      return res.status(400).json({ ok: false, error: 'Informe o operadorId da sessão.' });
    }
    if (operadorAlvo === 'master_programador' && !isSessaoMaster(sessao)) {
      return res.status(403).json({
        ok: false,
        error: 'Esta sessão não pode ser gerenciada pelo Administrador da loja.',
      });
    }
    const motivo = sanitizarTextoCurto(
      body?.motivo || 'Sessão desconectada remotamente pelo Administrador.',
      180
    );
    await Promise.all([
      revogarSessaoServidor(sa, accessToken, lojaAlvo, operadorAlvo, motivo),
      registrarAuditoriaSeguranca(sa, accessToken, lojaAlvo, {
        usuario: sessao.usuario,
        nome: sessao.nome,
        role: sessao.role,
        acao: 'SESSAO_ENCERRADA_REMOTA',
        sucesso: true,
        motivo: `Sessão "${operadorAlvo}" encerrada pelo Admin`,
        dispositivoInfo,
        ipMascarado,
      }),
    ]);
    return res.status(200).json({ ok: true });
  }

  if (acao === 'listar_seguranca') {
    const sessao = lerSessaoCookie(req, segredoSessao);
    if (!isSessaoAdmin(sessao)) {
      return res.status(403).json({
        ok: false,
        error: 'Apenas o Dono / Administrador pode consultar sessões e auditoria.',
      });
    }
    const lojaAlvo = sanitizarChaveLockout(sessao.lojaId || lojaId);
    const [bootstrapDoc, idxDoc, audDoc] = await Promise.all([
      lerDocFirestore(sa, accessToken, 'config_sistema', `bootstrap_${lojaAlvo}`).catch(() => null),
      lerDocFirestore(sa, accessToken, 'config_sistema', docIdIndiceSessoes(lojaAlvo)).catch(() => null),
      lerDocFirestore(sa, accessToken, 'config_sistema', docIdAuditoria(lojaAlvo)).catch(() => null),
    ]);

    const operadores = Array.from(
      new Set([
        'membro_dono',
        'membro_loja',
        ...(Array.isArray(idxDoc?.operadores) ? idxDoc.operadores : []),
      ])
    );
    const limiteMs = HORAS_SESSAO_ATIVA_LISTA * 60 * 60 * 1000;
    const agora = Date.now();
    const docsSessao = await Promise.all(
      operadores.map((opId) =>
        lerDocFirestore(sa, accessToken, 'config_sistema', docIdSessao(lojaAlvo, opId)).catch(() => null)
      )
    );

    const sessoesAtivas = docsSessao
      .filter((d) => {
        if (!d || d.revogada === true || !d.sessaoId) return false;
        const ts = Number(d.timestampLogin || 0);
        return !ts || agora - ts <= limiteMs;
      })
      .map((d) => ({
        sessaoId: String(d.sessaoId),
        operadorId: String(d.operadorId || ''),
        usuario: String(d.usuario || ''),
        nome: String(d.nome || ''),
        role: String(d.role || ''),
        dispositivoInfo: String(d.dispositivoInfo || 'Navegador Web'),
        ipMascarado: String(d.ipMascarado || 'oculto'),
        dataLogin: String(d.dataLogin || ''),
        atual: Boolean(sessao.sessaoId && String(d.sessaoId) === String(sessao.sessaoId)),
      }));

    const eventosBrutos = Array.isArray(audDoc?.eventos) ? audDoc.eventos : [];
    const ehMaster = isSessaoMaster(sessao);
    // O Administrador da loja nunca enxerga acessos, tentativas ou sessões do Programador.
    const sessoesVisiveis = ehMaster
      ? sessoesAtivas
      : sessoesAtivas.filter((s) => !isRegistroDoProgramador(s));
    const eventosAuditoria = ehMaster
      ? eventosBrutos
      : eventosBrutos.filter((ev) => !isRegistroDoProgramador(ev));
    return res.status(200).json({
      ok: true,
      sessoesAtivas: sessoesVisiveis,
      eventosAuditoria,
      lojaSenhaRevogada: Boolean(bootstrapDoc?.lojaSenhaRevogada),
      lojaUsuario: bootstrapDoc?.lojaUsuario || null,
      adminUsuario: bootstrapDoc?.adminUsuario || null,
      lojaPermissoes: sanitizarPermissoesOperadorServidor(bootstrapDoc?.lojaPermissoes, 'loja'),
      permissoesEquipe: bootstrapDoc?.permissoesEquipe || null,
    });
  }

  if (acao === 'listar_lojas_master') {
    const sessao = lerSessaoCookie(req, segredoSessao);
    if (!isSessaoMaster(sessao)) {
      return res.status(403).json({ ok: false, error: 'Apenas o Programador Master pode listar lojas.' });
    }
    const lojas = await lerRegistroLojas(sa, accessToken);
    return res.status(200).json({ ok: true, lojas });
  }

  if (acao === 'criar_loja_master') {
    const sessao = lerSessaoCookie(req, segredoSessao);
    if (!isSessaoMaster(sessao)) {
      return res.status(403).json({ ok: false, error: 'Apenas o Programador Master pode criar lojas.' });
    }
    const nome = sanitizarTextoCurto(body?.nome || '', 120);
    const slugBruto = normalizarSlugLojaServer(body?.slug || nome);
    if (!nome || !slugBruto || slugBruto.length < 3) {
      return res.status(400).json({
        ok: false,
        error: 'Informe um nome e identificador (slug) válido com pelo menos 3 caracteres.',
      });
    }
    const adminNome = sanitizarTextoCurto(body?.adminNome || 'Administrador', 80) || 'Administrador';
    const adminUsuario = normalizarIdentificador(body?.adminUsuario || '');
    const adminSenha = String(body?.adminSenha || '');
    const lojaUsuario = normalizarIdentificador(body?.lojaUsuario || '');
    const lojaSenha = String(body?.lojaSenha || '');

    if (!adminUsuario || !adminSenha) {
      return res.status(400).json({
        ok: false,
        error: 'Informe o usuário e senha do Administrador da nova loja.',
      });
    }
    const checkAdmin = validarPoliticaSenhaServidor(adminSenha);
    if (!checkAdmin.ok) {
      return res.status(400).json({ ok: false, error: `Senha do Admin: ${checkAdmin.erro}` });
    }
    if ((lojaUsuario && !lojaSenha) || (!lojaUsuario && lojaSenha)) {
      return res.status(400).json({
        ok: false,
        error: 'Para criar o login da Loja / Funcionário, preencha usuário e senha.',
      });
    }
    if (lojaUsuario && lojaSenha) {
      if (lojaUsuario === adminUsuario) {
        return res.status(400).json({
          ok: false,
          error: 'O usuário da Loja / Funcionário deve ser diferente do usuário Admin.',
        });
      }
      const checkLoja = validarPoliticaSenhaServidor(lojaSenha);
      if (!checkLoja.ok) {
        return res.status(400).json({ ok: false, error: `Senha da Loja: ${checkLoja.erro}` });
      }
    }

    const lojasAtuais = await lerRegistroLojas(sa, accessToken);
    if (lojasAtuais.some((l) => l.lojaId === slugBruto || l.slug === slugBruto)) {
      return res.status(409).json({
        ok: false,
        error: `Já existe uma loja cadastrada com o identificador "${slugBruto}".`,
      });
    }

    const agoraMs = Date.now();
    const agoraIso = new Date(agoraMs).toISOString();
    const cnpj = sanitizarTextoCurto(body?.cnpj || '', 24);
    const telefone = sanitizarTextoCurto(body?.telefone || '', 24);
    const cidade = sanitizarTextoCurto(body?.cidade || '', 60);
    const limiteUsuarios = Math.max(0, Number(body?.limiteUsuarios || 0) || 0);
    const modulosLiberados =
      body?.modulosLiberados && typeof body.modulosLiberados === 'object'
        ? body.modulosLiberados
        : null;

    const novaLoja = {
      lojaId: slugBruto,
      nome,
      slug: slugBruto,
      cnpj,
      telefone,
      cidade,
      limiteUsuarios,
      modulosLiberados,
      ativa: true,
      padrao: false,
      criadoEm: agoraMs,
      adminUsuario,
    };

    const tarefas = [
      gravarDocFirestore(sa, accessToken, 'config_sistema', 'lojas_registry', {
        lojas: [...lojasAtuais, novaLoja],
        atualizadoEm: agoraIso,
      }),
      gravarDocFirestore(sa, accessToken, 'config_sistema', `bootstrap_${slugBruto}`, {
        lojaId: slugBruto,
        lojaNome: nome,
        adminInicializado: true,
        adminUsuario,
        adminNome,
        lojaUsuario: lojaUsuario || null,
        lojaSenhaRevogada: false,
        atualizadoEm: agoraIso,
      }),
      gravarDocFirestore(sa, accessToken, 'credenciais_acesso', montarIdCredencial(slugBruto, adminUsuario), {
        uid: `uid_${slugBruto}_membro_dono`,
        lojaId: slugBruto,
        lojaNome: nome,
        operadorId: 'membro_dono',
        nome: adminNome,
        usuario: adminUsuario,
        cargo: 'Dono / Administrador',
        role: 'dono',
        ativo: true,
        senhaRevogada: false,
        senhaHash: criarHashSenhaPbkdf2(adminSenha),
        atualizadoEm: agoraIso,
      }),
      gravarDocFirestore(sa, accessToken, 'assistencias', slugBruto, {
        lojaId: slugBruto,
        nome,
        subtitulo: 'Assistência Técnica Especializada',
        cnpjOuCpf: cnpj,
        telefone,
        whatsapp: telefone,
        cidade,
        atualizadoEm: agoraIso,
      }),
    ];

    if (lojaUsuario && lojaSenha) {
      tarefas.push(
        gravarDocFirestore(sa, accessToken, 'credenciais_acesso', montarIdCredencial(slugBruto, lojaUsuario), {
          uid: `uid_${slugBruto}_membro_loja`,
          lojaId: slugBruto,
          lojaNome: nome,
          operadorId: 'membro_loja',
          nome: 'Loja / Funcionário',
          usuario: lojaUsuario,
          cargo: 'Loja / Funcionário',
          role: 'loja',
          ativo: true,
          senhaRevogada: false,
          senhaHash: criarHashSenhaPbkdf2(lojaSenha),
          atualizadoEm: agoraIso,
        })
      );
    }

    await Promise.all(tarefas);
    return res.status(200).json({ ok: true, loja: novaLoja });
  }

  if (acao === 'alternar_loja_master') {
    const sessao = lerSessaoCookie(req, segredoSessao);
    if (!isSessaoMaster(sessao)) {
      return res.status(403).json({ ok: false, error: 'Apenas o Programador Master pode alterar lojas.' });
    }
    const alvoId = sanitizarChaveLockout(body?.lojaId || '');
    const ativa = body?.ativa !== false;
    const lojasAtuais = await lerRegistroLojas(sa, accessToken);
    const atualizadas = lojasAtuais.map((l) =>
      l.lojaId === alvoId ? { ...l, ativa: l.padrao ? true : ativa } : l
    );
    await gravarDocFirestore(sa, accessToken, 'config_sistema', 'lojas_registry', {
      lojas: atualizadas,
      atualizadoEm: new Date().toISOString(),
    });
    return res.status(200).json({ ok: true, lojas: atualizadas });
  }

  if (acao === 'atualizar_loja_master') {
    const sessao = lerSessaoCookie(req, segredoSessao);
    if (!isSessaoMaster(sessao)) {
      return res.status(403).json({ ok: false, error: 'Apenas o Programador Master pode editar lojas.' });
    }
    const alvoId = sanitizarChaveLockout(body?.lojaId || '');
    const nome = sanitizarTextoCurto(body?.nome || '', 120);
    if (!alvoId || !nome) {
      return res.status(400).json({ ok: false, error: 'Informe o identificador e o nome da loja.' });
    }
    const cnpj = sanitizarTextoCurto(body?.cnpj || '', 24);
    const telefone = sanitizarTextoCurto(body?.telefone || '', 24);
    const cidade = sanitizarTextoCurto(body?.cidade || '', 60);
    const limiteUsuarios = Math.max(0, Number(body?.limiteUsuarios || 0) || 0);
    const modulosLiberados =
      body?.modulosLiberados && typeof body.modulosLiberados === 'object'
        ? body.modulosLiberados
        : null;

    const lojasAtuais = await lerRegistroLojas(sa, accessToken);
    const atualizadas = lojasAtuais.map((l) =>
      l.lojaId === alvoId
        ? { ...l, nome, cnpj, telefone, cidade, limiteUsuarios, modulosLiberados }
        : l
    );
    const agoraIso = new Date().toISOString();
    const assistAtual = await lerDocFirestore(sa, accessToken, 'assistencias', alvoId).catch(() => null);
    await Promise.all([
      gravarDocFirestore(sa, accessToken, 'config_sistema', 'lojas_registry', {
        lojas: atualizadas,
        atualizadoEm: agoraIso,
      }),
      gravarDocFirestore(sa, accessToken, 'assistencias', alvoId, {
        ...(assistAtual || {}),
        lojaId: alvoId,
        nome,
        cnpjOuCpf: cnpj || assistAtual?.cnpjOuCpf || '',
        telefone: telefone || assistAtual?.telefone || '',
        cidade: cidade || assistAtual?.cidade || '',
        atualizadoEm: agoraIso,
      }),
    ]);
    return res.status(200).json({ ok: true, lojas: atualizadas });
  }

  if (acao === 'excluir_loja_master') {
    const sessao = lerSessaoCookie(req, segredoSessao);
    if (!isSessaoMaster(sessao)) {
      return res.status(403).json({ ok: false, error: 'Apenas o Programador Master pode excluir lojas.' });
    }
    const alvoId = sanitizarChaveLockout(body?.lojaId || '');
    if (!alvoId || alvoId === 'loja-matriz') {
      return res.status(400).json({ ok: false, error: 'A Loja Matriz padrão não pode ser excluída.' });
    }
    const lojasAtuais = await lerRegistroLojas(sa, accessToken);
    const atualizadas = lojasAtuais.filter((l) => l.lojaId !== alvoId);
    await gravarDocFirestore(sa, accessToken, 'config_sistema', 'lojas_registry', {
      lojas: atualizadas,
      atualizadoEm: new Date().toISOString(),
    });
    return res.status(200).json({ ok: true, lojas: atualizadas });
  }

  if (acao === 'master_configurar_acessos') {
    const sessao = lerSessaoCookie(req, segredoSessao);
    if (!isSessaoMaster(sessao)) {
      return res.status(403).json({
        ok: false,
        error: 'Apenas o Programador Master autenticado pode configurar acessos iniciais.',
      });
    }

    const lojaAlvo = sanitizarChaveLockout(body?.lojaId || sessao.lojaId || lojaId);
    const bootstrapDocId = `bootstrap_${lojaAlvo}`;
    const [bootstrapAtual, assistenciaAtual] = await Promise.all([
      lerDocFirestore(sa, accessToken, 'config_sistema', bootstrapDocId).catch(() => null),
      lerDocFirestore(sa, accessToken, 'assistencias', lojaAlvo).catch(() => null),
    ]);

    const lojaNome = sanitizarTextoCurto(
      body?.lojaNome || assistenciaAtual?.nome || 'Minha Assistência Técnica',
      120
    );
    const adminNome = sanitizarTextoCurto(body?.adminNome || 'Administrador', 80) || 'Administrador';
    const adminUsuario = normalizarIdentificador(body?.adminUsuario || '');
    const adminSenha = String(body?.adminSenha || '');
    const lojaUsuario = normalizarIdentificador(body?.lojaUsuario || '');
    const lojaSenha = String(body?.lojaSenha || '');

    const configAdmin = Boolean(adminUsuario || adminSenha);
    const configLoja = Boolean(lojaUsuario || lojaSenha);
    if (!configAdmin && !configLoja) {
      return res.status(400).json({
        ok: false,
        error: 'Preencha os dados do Administrador e/ou da Loja / Funcionário para salvar.',
      });
    }

    const adminEfetivo = configAdmin
      ? adminUsuario
      : normalizarIdentificador(bootstrapAtual?.adminUsuario || '');
    const lojaEfetivo = configLoja
      ? lojaUsuario
      : normalizarIdentificador(bootstrapAtual?.lojaUsuario || '');

    if (configAdmin) {
      if (!adminUsuario || adminUsuario.length < 3) {
        return res.status(400).json({
          ok: false,
          error: 'Usuário do Administrador deve ter no mínimo 3 caracteres.',
        });
      }
      const polAdmin = validarPoliticaSenhaServidor(adminSenha, adminUsuario);
      if (!polAdmin.valido) {
        return res.status(400).json({ ok: false, error: `Administrador: ${polAdmin.erro}` });
      }
    }

    if (configLoja) {
      if (!lojaUsuario || lojaUsuario.length < 3) {
        return res.status(400).json({
          ok: false,
          error: 'Usuário da Loja/Funcionário deve ter no mínimo 3 caracteres.',
        });
      }
      const polLoja = validarPoliticaSenhaServidor(lojaSenha, lojaUsuario);
      if (!polLoja.valido) {
        return res.status(400).json({ ok: false, error: `Loja: ${polLoja.erro}` });
      }
    }

    if (adminEfetivo && lojaEfetivo && adminEfetivo === lojaEfetivo) {
      return res.status(400).json({
        ok: false,
        error: 'O usuário da Loja/Funcionário deve ser diferente do usuário do Administrador.',
      });
    }

    const agoraIso = new Date().toISOString();
    const tarefas = [
      gravarDocFirestore(sa, accessToken, 'assistencias', lojaAlvo, {
        ...(assistenciaAtual || {}),
        lojaId: lojaAlvo,
        nome: lojaNome,
        criadoEm: assistenciaAtual?.criadoEm || agoraIso,
        atualizadoEm: agoraIso,
      }),
      gravarDocFirestore(sa, accessToken, 'config_sistema', bootstrapDocId, {
        ...(bootstrapAtual || {}),
        lojaId: lojaAlvo,
        adminInicializado: Boolean(bootstrapAtual?.adminInicializado || configAdmin),
        adminUsuario: adminEfetivo,
        lojaUsuario: lojaEfetivo,
        lojaSenhaRevogada: configLoja ? false : Boolean(bootstrapAtual?.lojaSenhaRevogada),
        inicializadoEm: bootstrapAtual?.inicializadoEm || agoraIso,
        atualizadoEm: agoraIso,
      }),
    ];

    if (configAdmin) {
      const adminAntigo = normalizarIdentificador(bootstrapAtual?.adminUsuario || '');
      if (adminAntigo && adminAntigo !== adminUsuario) {
        const credAnt = await lerDocFirestore(
          sa,
          accessToken,
          'credenciais_acesso',
          montarIdCredencial(lojaAlvo, adminAntigo)
        ).catch(() => null);
        tarefas.push(
          gravarDocFirestore(
            sa,
            accessToken,
            'credenciais_acesso',
            montarIdCredencial(lojaAlvo, adminAntigo),
            { ...(credAnt || {}), ativo: false, atualizadoEm: agoraIso }
          )
        );
      }
      tarefas.push(
        gravarDocFirestore(
          sa,
          accessToken,
          'credenciais_acesso',
          montarIdCredencial(lojaAlvo, adminUsuario),
          {
            uid: `uid_${lojaAlvo}_membro_dono`,
            lojaId: lojaAlvo,
            lojaNome,
            operadorId: 'membro_dono',
            nome: adminNome,
            usuario: adminUsuario,
            cargo: 'Dono / Administrador',
            role: 'dono',
            ativo: true,
            senhaRevogada: false,
            senhaHash: criarHashSenhaPbkdf2(adminSenha),
            atualizadoEm: agoraIso,
          }
        ),
        revogarSessaoServidor(
          sa,
          accessToken,
          lojaAlvo,
          'membro_dono',
          'As credenciais do Administrador foram atualizadas pelo Programador.'
        ),
        limparLockout(sa, accessToken, montarChaveLockout(lojaAlvo, adminUsuario))
      );
    }

    if (configLoja) {
      const lojaAntiga = normalizarIdentificador(bootstrapAtual?.lojaUsuario || '');
      if (lojaAntiga && lojaAntiga !== lojaUsuario) {
        const credLojaAnt = await lerDocFirestore(
          sa,
          accessToken,
          'credenciais_acesso',
          montarIdCredencial(lojaAlvo, lojaAntiga)
        ).catch(() => null);
        tarefas.push(
          gravarDocFirestore(
            sa,
            accessToken,
            'credenciais_acesso',
            montarIdCredencial(lojaAlvo, lojaAntiga),
            { ...(credLojaAnt || {}), ativo: false, atualizadoEm: agoraIso }
          )
        );
      }
      tarefas.push(
        gravarDocFirestore(
          sa,
          accessToken,
          'credenciais_acesso',
          montarIdCredencial(lojaAlvo, lojaUsuario),
          {
            uid: `uid_${lojaAlvo}_membro_loja`,
            lojaId: lojaAlvo,
            lojaNome,
            operadorId: 'membro_loja',
            nome: 'Loja / Funcionário',
            usuario: lojaUsuario,
            cargo: 'Loja / Funcionário',
            role: 'loja',
            ativo: true,
            senhaRevogada: false,
            senhaHash: criarHashSenhaPbkdf2(lojaSenha),
            atualizadoEm: agoraIso,
          }
        ),
        revogarSessaoServidor(
          sa,
          accessToken,
          lojaAlvo,
          'membro_loja',
          'As credenciais da Loja foram atualizadas pelo Programador.'
        ),
        limparLockout(sa, accessToken, montarChaveLockout(lojaAlvo, lojaUsuario))
      );
    }

    await Promise.all([
      ...tarefas,
      registrarAuditoriaSeguranca(sa, accessToken, lojaAlvo, {
        usuario: sessao.usuario,
        nome: sessao.nome,
        role: 'master',
        acao: 'MASTER_CONFIGUROU_ACESSO',
        sucesso: true,
        motivo: `Programador configurou: ${[
          configAdmin ? `Admin=@${adminUsuario}` : null,
          configLoja ? `Loja=@${lojaUsuario}` : null,
        ]
          .filter(Boolean)
          .join(' • ')}`,
        dispositivoInfo,
        ipMascarado,
      }),
    ]);

    return res.status(200).json({
      ok: true,
      lojaNome,
      adminUsuario: adminEfetivo || null,
      lojaUsuario: lojaEfetivo || null,
    });
  }

  if (acao === 'salvar_permissoes_operador') {
    const sessao = lerSessaoCookie(req, segredoSessao);
    if (!isSessaoAdmin(sessao)) {
      return res.status(403).json({
        ok: false,
        error: 'Apenas o Dono / Administrador autenticado pode alterar permissões de acesso.',
      });
    }

    const lojaAlvo = sanitizarChaveLockout(sessao.lojaId || lojaId);
    const operadorId = sanitizarTextoCurto(body?.operadorId || 'membro_loja', 60) || 'membro_loja';
    const cargo = sanitizarTextoCurto(body?.cargo || 'Loja / Funcionário', 80);
    const roleAlvo =
      operadorId === 'membro_dono' ? 'dono' : resolverRolePorCargo(cargo || 'Loja / Funcionário');

    if (operadorId === 'membro_dono') {
      return res.status(400).json({
        ok: false,
        error: 'O Administrador principal sempre possui acesso total ao sistema.',
      });
    }

    const permissoesLimpas = sanitizarPermissoesOperadorServidor(body?.permissoes, roleAlvo);
    if (!permissoesLimpas) {
      return res.status(400).json({
        ok: false,
        error: 'Informe um conjunto válido de permissões.',
      });
    }

    const bootstrapDocId = `bootstrap_${lojaAlvo}`;
    const bootstrapAtual =
      (await lerDocFirestore(sa, accessToken, 'config_sistema', bootstrapDocId).catch(() => null)) ||
      { lojaId: lojaAlvo, adminInicializado: true };

    const agoraIso = new Date().toISOString();
    const mapaEquipeAtual =
      bootstrapAtual.permissoesEquipe && typeof bootstrapAtual.permissoesEquipe === 'object'
        ? { ...bootstrapAtual.permissoesEquipe }
        : {};
    mapaEquipeAtual[operadorId] = permissoesLimpas;

    const novoBootstrap = {
      ...bootstrapAtual,
      lojaId: lojaAlvo,
      ...(operadorId === 'membro_loja' ? { lojaPermissoes: permissoesLimpas } : {}),
      permissoesEquipe: mapaEquipeAtual,
      atualizadoEm: agoraIso,
    };

    const usuarioCred = normalizarIdentificador(
      body?.usuario || (operadorId === 'membro_loja' ? bootstrapAtual?.lojaUsuario || '' : '')
    );

    const tarefas = [
      gravarDocFirestore(sa, accessToken, 'config_sistema', bootstrapDocId, novoBootstrap),
    ];

    if (usuarioCred) {
      const credId = montarIdCredencial(lojaAlvo, usuarioCred);
      const credExistente = await lerDocFirestore(
        sa,
        accessToken,
        'credenciais_acesso',
        credId
      ).catch(() => null);
      if (credExistente) {
        tarefas.push(
          gravarDocFirestore(sa, accessToken, 'credenciais_acesso', credId, {
            ...credExistente,
            permissoes: permissoesLimpas,
            atualizadoEm: agoraIso,
          })
        );
      }
    }

    const qtdLiberadas = Object.entries(permissoesLimpas).filter(
      ([k, v]) => k !== 'configuracoes' && v === true
    ).length;

    tarefas.push(
      registrarAuditoriaSeguranca(sa, accessToken, lojaAlvo, {
        usuario: sessao.usuario,
        nome: sessao.nome,
        role: sessao.role,
        acao: 'PERMISSOES_ATUALIZADAS',
        sucesso: true,
        motivo: `Permissões de "${usuarioCred || operadorId}" atualizadas (${qtdLiberadas} função(ões) liberada(s))`,
        dispositivoInfo,
        ipMascarado,
      })
    );

    await Promise.all(tarefas);

    return res.status(200).json({
      ok: true,
      operadorId,
      permissoes: permissoesLimpas,
    });
  }

  if (acao === 'cadastrar_ou_atualizar_credencial') {
    const sessao = lerSessaoCookie(req, segredoSessao);
    if (!isSessaoAdmin(sessao)) {
      return res.status(403).json({
        ok: false,
        error: 'Apenas o Dono / Administrador autenticado pode gerenciar senhas na nuvem.',
      });
    }

    const lojaAlvo = sanitizarChaveLockout(sessao.lojaId || lojaId);
    const usuario = normalizarIdentificador(body?.usuario);
    const senha = String(body?.senha || '');
    const senhaAtual = String(body?.senhaAtual || '');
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

    if (operadorId === 'membro_dono' && !isSessaoMaster(sessao)) {
      const adminAtualUser = normalizarIdentificador(
        bootstrapAtual?.adminUsuario || sessao.usuario || ''
      );
      const credAtualAdmin = adminAtualUser
        ? await lerDocFirestore(
            sa,
            accessToken,
            'credenciais_acesso',
            montarIdCredencial(lojaAlvo, adminAtualUser)
          )
        : null;
      if (
        !credAtualAdmin ||
        !senhaAtual ||
        !verificarHashSenhaPbkdf2(senhaAtual, credAtualAdmin.senhaHash)
      ) {
        return res.status(401).json({
          ok: false,
          error: 'Informe corretamente a Senha Atual do Administrador para confirmar a alteração.',
        });
      }
    }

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
    const permissoesEnviadas = sanitizarPermissoesOperadorServidor(
      body?.permissoes ||
        (operadorId === 'membro_loja'
          ? bootstrapAtual?.lojaPermissoes
          : bootstrapAtual?.permissoesEquipe?.[operadorId]),
      role
    );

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
          senhaRevogada: false,
          senhaHash,
          ...(permissoesEnviadas ? { permissoes: permissoesEnviadas } : {}),
          atualizadoEm: agoraIso,
        }
      ),
    ];

    if (operadorId === 'membro_loja' && bootstrapAtual) {
      const usuarioAntigo = normalizarIdentificador(bootstrapAtual.lojaUsuario);
      if (usuarioAntigo && usuarioAntigo !== usuario) {
        const credAntiga = await lerDocFirestore(
          sa,
          accessToken,
          'credenciais_acesso',
          montarIdCredencial(lojaAlvo, usuarioAntigo)
        ).catch(() => null);
        operacoes.push(
          gravarDocFirestore(
            sa,
            accessToken,
            'credenciais_acesso',
            montarIdCredencial(lojaAlvo, usuarioAntigo),
            { ...(credAntiga || {}), ativo: false, atualizadoEm: agoraIso }
          )
        );
      }
      operacoes.push(
        gravarDocFirestore(sa, accessToken, 'config_sistema', bootstrapDocId, {
          ...bootstrapAtual,
          lojaUsuario: usuario,
          lojaSenhaRevogada: false,
          ...(permissoesEnviadas ? { lojaPermissoes: permissoesEnviadas } : {}),
        })
      );
    } else if (operadorId === 'membro_dono' && bootstrapAtual) {
      const adminAntigo = normalizarIdentificador(bootstrapAtual.adminUsuario);
      if (adminAntigo && adminAntigo !== usuario) {
        const credAdminAntiga = await lerDocFirestore(
          sa,
          accessToken,
          'credenciais_acesso',
          montarIdCredencial(lojaAlvo, adminAntigo)
        ).catch(() => null);
        operacoes.push(
          gravarDocFirestore(
            sa,
            accessToken,
            'credenciais_acesso',
            montarIdCredencial(lojaAlvo, adminAntigo),
            { ...(credAdminAntiga || {}), ativo: false, atualizadoEm: agoraIso }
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

    let sessaoAtualizada = null;
    if (operadorId === 'membro_dono') {
      const novoSessaoId = crypto.randomBytes(16).toString('hex');
      sessaoAtualizada = {
        uid,
        role: 'dono',
        lojaId: lojaAlvo,
        lojaNome: sessao.lojaNome || 'Minha Assistência Técnica',
        nome,
        usuario,
        operadorId: 'membro_dono',
        sessaoId: novoSessaoId,
      };
      const novoTokenCookie = assinarTokenSessao(sessaoAtualizada, segredoSessao);
      res.setHeader(
        'Set-Cookie',
        montarHeaderSetCookieSessao(novoTokenCookie, req, DURACAO_SESSAO_SEGUNDOS)
      );
      await registrarSessaoAtivaServidor(
        sa,
        accessToken,
        lojaAlvo,
        sessaoAtualizada,
        dispositivoInfo,
        ip
      );
    } else {
      await Promise.all([
        revogarSessaoServidor(
          sa,
          accessToken,
          lojaAlvo,
          operadorId,
          'A senha deste acesso foi alterada pelo Administrador. Faça login com a nova senha.'
        ),
        limparLockout(sa, accessToken, montarChaveLockout(lojaAlvo, usuario)),
      ]);
    }

    await registrarAuditoriaSeguranca(sa, accessToken, lojaAlvo, {
      usuario: sessao.usuario,
      nome: sessao.nome,
      role: sessao.role,
      acao: 'SENHA_ALTERADA',
      sucesso: true,
      motivo: `Credencial "${usuario}" (${cargo}) criada/atualizada`,
      dispositivoInfo,
      ipMascarado,
    });

    return res.status(200).json({
      ok: true,
      uid,
      usuario,
      role,
      ...(sessaoAtualizada ? { sessao: sessaoAtualizada } : {}),
    });
  }

  return res.status(400).json({ ok: false, error: 'Ação de autenticação desconhecida.' });
}
