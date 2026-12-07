// Helpers compartilhados para controle e revogação de lockout de login (5 falhas / 15 min)
// Permite que limpezas ou revogações no Firestore superem caches em memória de instâncias quentes.

export const MAX_TENTATIVAS_LOCKOUT = 5;
export const BLOQUEIO_MS = 15 * 60 * 1000;
export const CHAVE_REVOGACAO_GLOBAL = '__revogacao_global__';

/** Sanitiza identificador para composição segura da chave de lockout no Firestore. */
export function sanitizarChaveLockout(valor) {
  return String(valor || 'local').replace(/[^a-zA-Z0-9._-]/g, '_');
}

/** Gera o ID do documento marcador de revogação de lockout por loja no Firestore. */
export function chaveRevogacaoLoja(lojaId) {
  return `__revogacao_loja__${sanitizarChaveLockout(lojaId)}`;
}

/** Identifica documentos marcadores de revogação dentro da coleção `controle_login`. */
export function isChaveMarcadorRevogacao(docId) {
  return String(docId || '').startsWith('__revogacao_');
}

/** Extrai o escopo (master, loja ou operador) e o ID sanitizado da loja a partir da chave de lockout. */
export function extrairContextoChaveLockout(lockoutKey) {
  const chave = String(lockoutKey || '');
  if (chave.startsWith('master__')) {
    return { tipo: 'master', safeLojaId: null };
  }
  const idxOp = chave.indexOf('__op__');
  if (idxOp > 0) {
    return { tipo: 'operador', safeLojaId: chave.slice(0, idxOp) };
  }
  const idxSep = chave.indexOf('__');
  if (idxSep > 0) {
    return { tipo: 'loja', safeLojaId: chave.slice(0, idxSep) };
  }
  return { tipo: 'desconhecido', safeLojaId: null };
}

/**
 * Normaliza um registro bruto de lockout, expirando bloqueios vencidos ou janelas antigas.
 * @param {Record<string, any> | null} [reg]
 * @param {number} [agora]
 */
export function normalizarEstadoLockout(reg = null, agora = Date.now()) {
  const tentativas = Number(reg?.tentativas || 0);
  const bloqueadoAte = Number(reg?.bloqueadoAte || 0);
  const atualizadoEm = Number(reg?.atualizadoEm || 0);
  const revogadoEm = Number(reg?.revogadoEm || 0);

  if (bloqueadoAte > 0 && bloqueadoAte <= agora) {
    return { tentativas: 0, bloqueadoAte: 0, atualizadoEm, revogadoEm, segundosRestantes: 0 };
  }
  if (bloqueadoAte === 0 && tentativas > 0 && atualizadoEm > 0 && agora - atualizadoEm > BLOQUEIO_MS) {
    return { tentativas: 0, bloqueadoAte: 0, atualizadoEm, revogadoEm, segundosRestantes: 0 };
  }
  const segundosRestantes =
    bloqueadoAte > agora ? Math.max(1, Math.ceil((bloqueadoAte - agora) / 1000)) : 0;
  return { tentativas, bloqueadoAte, atualizadoEm, revogadoEm, segundosRestantes };
}

/** Aplica timestamp de revogação caso as tentativas registradas não sejam posteriores à revogação. */
export function aplicarRevogacaoEmEstadoLockout(estado = null, revogadoEm = 0, agora = Date.now()) {
  const norm = normalizarEstadoLockout(estado, agora);
  const revEfetivo = Math.max(Number(revogadoEm || 0), Number(norm.revogadoEm || 0));
  if (revEfetivo > 0 && norm.atualizadoEm <= revEfetivo) {
    return {
      tentativas: 0,
      bloqueadoAte: 0,
      atualizadoEm: revEfetivo,
      revogadoEm: revEfetivo,
      segundosRestantes: 0,
    };
  }
  return { ...norm, revogadoEm: revEfetivo };
}

/**
 * Reconcilia estado em memória com Firestore e marcadores de revogação.
 * @param {Record<string, any> | null} [memEstado]
 * @param {Record<string, any> | null} [fsEstado]
 * @param {number} [agora]
 * @param {number} [revogadoEm]
 */
export function escolherEstadoLockout(memEstado = null, fsEstado = null, agora = Date.now(), revogadoEm = 0) {
  const revMax = Math.max(
    Number(revogadoEm || 0),
    Number(memEstado?.revogadoEm || 0),
    Number(fsEstado?.revogadoEm || 0)
  );
  const memLimpo = aplicarRevogacaoEmEstadoLockout(memEstado, revMax, agora);
  if (!fsEstado) return memLimpo;

  const fsLimpo = aplicarRevogacaoEmEstadoLockout(fsEstado, revMax, agora);

  if (
    fsLimpo.atualizadoEm > memLimpo.atualizadoEm &&
    fsLimpo.tentativas === 0 &&
    fsLimpo.bloqueadoAte === 0
  ) {
    return fsLimpo;
  }
  if (
    memLimpo.atualizadoEm > fsLimpo.atualizadoEm &&
    memLimpo.tentativas === 0 &&
    memLimpo.bloqueadoAte === 0
  ) {
    return memLimpo;
  }

  const memBloq = memLimpo.bloqueadoAte > agora;
  const fsBloq = fsLimpo.bloqueadoAte > agora;
  if (memBloq || fsBloq) {
    const bloqueadoAte = Math.max(memLimpo.bloqueadoAte, fsLimpo.bloqueadoAte);
    const tentativas = Math.max(memLimpo.tentativas, fsLimpo.tentativas);
    const atualizadoEm = Math.max(memLimpo.atualizadoEm, fsLimpo.atualizadoEm);
    return {
      tentativas,
      bloqueadoAte,
      atualizadoEm,
      revogadoEm: revMax,
      segundosRestantes: Math.max(1, Math.ceil((bloqueadoAte - agora) / 1000)),
    };
  }

  if (fsLimpo.atualizadoEm > memLimpo.atualizadoEm) return fsLimpo;
  if (memLimpo.atualizadoEm > fsLimpo.atualizadoEm) return memLimpo;
  return fsLimpo.tentativas >= memLimpo.tentativas ? fsLimpo : memLimpo;
}
