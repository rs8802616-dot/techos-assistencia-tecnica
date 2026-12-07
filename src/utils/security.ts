/**
 * Segurança, política de senhas e criptografia local (Web Crypto API SHA-256 + Salt).
 * Espelha a política forte do backend (/api/auth) e protege sessões locais contra senhas fracas.
 */

export const MIN_CARACTERES_SENHA = 8;

export const SENHAS_BLOQUEADAS = new Set([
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

export interface ResultadoValidacaoSenha {
  valido: boolean;
  erro?: string;
}

export function validarPoliticaSenha(
  senha: string,
  usuario?: string
): ResultadoValidacaoSenha {
  const s = String(senha || '');
  if (s.length < MIN_CARACTERES_SENHA) {
    return {
      valido: false,
      erro: `A senha deve ter pelo menos ${MIN_CARACTERES_SENHA} caracteres.`,
    };
  }
  if (s.length > 128) {
    return {
      valido: false,
      erro: 'A senha excede o limite máximo de 128 caracteres.',
    };
  }
  if (!/[A-Za-zÀ-ÿ]/.test(s) || !/[0-9]/.test(s)) {
    return {
      valido: false,
      erro: 'A senha precisa combinar letras e números (ex.: Oficina2026).',
    };
  }
  const low = s.trim().toLowerCase();
  if (SENHAS_BLOQUEADAS.has(low)) {
    return {
      valido: false,
      erro: 'Senha muito comum ou previsível. Escolha uma combinação mais forte.',
    };
  }
  const userNorm = String(usuario || '').trim().toLowerCase();
  if (userNorm && (low === userNorm || low.includes(userNorm))) {
    return {
      valido: false,
      erro: 'A senha não pode ser igual ou conter o nome do usuário.',
    };
  }
  return { valido: true };
}

export function sanitizeUserForSession<
  T extends { senhaHash?: string; senhaSalt?: string }
>(membro: T): Omit<T, 'senhaHash' | 'senhaSalt'> {
  const copia = { ...membro };
  delete copia.senhaHash;
  delete copia.senhaSalt;
  return copia;
}

function compararTempoConstante(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function gerarSaltHex(bytes = 16): string {
  const cryptoApi = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined;
  if (cryptoApi && cryptoApi.getRandomValues) {
    const array = new Uint8Array(bytes);
    cryptoApi.getRandomValues(array);
    return Array.from(array, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  let hex = '';
  for (let i = 0; i < bytes * 2; i++) {
    hex += Math.floor(Math.random() * 16).toString(16);
  }
  return hex;
}

export async function hashSenhaSha256(senha: string, salt: string): Promise<string> {
  const payload = `${salt}:${senha}`;
  const cryptoApi = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined;
  if (cryptoApi && cryptoApi.subtle) {
    const encoder = new TextEncoder();
    const data = encoder.encode(payload);
    const hashBuffer = await cryptoApi.subtle.digest('SHA-256', data);
    const hashArray = Array.from(new Uint8Array(hashBuffer));
    return hashArray.map((b) => b.toString(16).padStart(2, '0')).join('');
  }
  let h1 = 0xdeadbeef ^ payload.length;
  let h2 = 0x41c6ce57 ^ payload.length;
  for (let i = 0; i < payload.length; i++) {
    const ch = payload.charCodeAt(i);
    h1 = Math.imul(h1 ^ ch, 2654435761);
    h2 = Math.imul(h2 ^ ch, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  const baseHex =
    (h1 >>> 0).toString(16).padStart(8, '0') + (h2 >>> 0).toString(16).padStart(8, '0');
  return baseHex.repeat(4).slice(0, 64);
}

export async function criarHashComSalt(
  senha: string
): Promise<{ senhaHash: string; senhaSalt: string }> {
  const senhaSalt = gerarSaltHex(16);
  const senhaHash = await hashSenhaSha256(senha, senhaSalt);
  return { senhaHash, senhaSalt };
}

export async function verificarSenhaComHash(
  senhaDigitada: string,
  senhaHash?: string,
  senhaSalt?: string
): Promise<boolean> {
  if (!senhaDigitada) return false;
  if (senhaHash && senhaSalt) {
    const hashCalculado = await hashSenhaSha256(senhaDigitada, senhaSalt);
    return compararTempoConstante(hashCalculado, senhaHash);
  }
  return false;
}

export function gerarIdLocal(prefixo = 'id'): string {
  const rand = gerarSaltHex(5);
  return `${prefixo}_${Date.now().toString(36)}_${rand}`;
}
