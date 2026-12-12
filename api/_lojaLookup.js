// Helpers compartilhados para resolução segura de documentos de loja no Firestore.
// Evita que documentos parciais/fantasmas (criados apenas com campos de entrega como taxa_entrega)
// sejam confundidos com documentos reais da loja (que possuem nome, CNPJ, tokens ou senha).

const CAMPOS_IDENTIDADE_LOJA = [
  'nome',
  'cnpj',
  'token_admin',
  'token_caixa',
  'token_garcom',
  'token_cozinha',
  'senhaHash',
  'senhaHashPbkdf2',
  'senha',
  'senhaAdmin',
];

const CAMPOS_TOKEN_PAINEL = [
  'token_admin',
  'token_caixa',
  'token_garcom',
  'token_cozinha',
];

function temCampoTextoNaoVazio(docObj, campos) {
  if (!docObj || typeof docObj !== 'object') return false;
  return campos.some((campo) => typeof docObj[campo] === 'string' && docObj[campo].trim().length > 0);
}

/** Normaliza nome ou ID da loja para slug em minúsculas sem acentos. */
export function normalizarSlugLojaServer(nomeOuId) {
  const limpo = String(nomeOuId || 'loja-centro')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return limpo || 'loja-centro';
}

/** Verifica se o documento possui campos reais de loja (ignora `id`/`_docId` sintéticos do REST parser). */
export function isDocumentoLojaValido(lojaDoc) {
  return temCampoTextoNaoVazio(lojaDoc, CAMPOS_IDENTIDADE_LOJA);
}

/** Verifica se o documento possui ao menos um token secreto de acesso ao painel. */
export function possuiTokenPainelLoja(lojaDoc) {
  return temCampoTextoNaoVazio(lojaDoc, CAMPOS_TOKEN_PAINEL);
}

/** Compara se um documento de loja válido corresponde ao slug ou ID informado. */
export function lojaCorrespondeSlug(lojaDoc, slugOuId) {
  if (!isDocumentoLojaValido(lojaDoc) || !slugOuId) return false;
  const slugLimpo = String(slugOuId).trim().toLowerCase();
  const idLower = String(lojaDoc.id || lojaDoc._docId || '').toLowerCase();
  const slugField = String(lojaDoc.slug || '').toLowerCase();
  return (
    idLower === slugLimpo ||
    Boolean(slugField && slugField === slugLimpo) ||
    normalizarSlugLojaServer(lojaDoc.nome || idLower) === slugLimpo ||
    (slugLimpo === 'loja-centro' && idLower === 'loja_matriz_01')
  );
}

/**
 * Localiza um documento de loja válido por ID ou slug, ignorando documentos fantasmas
 * e priorizando documentos com tokens de painel quando `exigirTokenPainel` estiver ativo.
 */
export async function resolverDocumentoLojaPorSlugOuId({
  slugOuId,
  lerDocPorId,
  buscarPorSlug,
  listarTodas = undefined,
  exigirTokenPainel = false,
}) {
  const raw = String(slugOuId || '').trim();
  if (!raw) return null;
  const slugLimpo = raw.toLowerCase();

  let fallbackValido = null;
  const registrarCandidato = (doc) => {
    if (!isDocumentoLojaValido(doc)) return null;
    if (!exigirTokenPainel || possuiTokenPainelLoja(doc)) {
      return doc;
    }
    if (!fallbackValido) fallbackValido = doc;
    return null;
  };

  const direta = await lerDocPorId(raw);
  const aceitoDireto = registrarCandidato(direta);
  if (aceitoDireto) return aceitoDireto;

  if (slugLimpo === 'loja-centro') {
    const matriz = await lerDocPorId('loja_matriz_01');
    const aceitoMatriz = registrarCandidato(matriz);
    if (aceitoMatriz) return aceitoMatriz;
  }

  const porSlug = await buscarPorSlug(slugLimpo);
  if (Array.isArray(porSlug)) {
    for (const candidato of porSlug) {
      const aceito = registrarCandidato(candidato);
      if (aceito) return aceito;
    }
  }

  if (raw !== slugLimpo) {
    const porSlugRaw = await buscarPorSlug(raw);
    if (Array.isArray(porSlugRaw)) {
      for (const candidato of porSlugRaw) {
        const aceito = registrarCandidato(candidato);
        if (aceito) return aceito;
      }
    }
  }

  if (typeof listarTodas === 'function') {
    const todas = await listarTodas();
    if (Array.isArray(todas)) {
      for (const candidato of todas) {
        if (!lojaCorrespondeSlug(candidato, slugLimpo)) continue;
        const aceito = registrarCandidato(candidato);
        if (aceito) return aceito;
      }
    }
  }

  return fallbackValido;
}
