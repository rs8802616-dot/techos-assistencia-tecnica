/**
 * Validação binária de imagens contra arquivos falsificados, SVG/HTML (XSS) e pixel bombs.
 * Compatível com navegador (File / Blob / DataURL) e Node ESM (Uint8Array / ArrayBuffer).
 */

export const ALLOWED_IMAGE_MIMES = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
] as const;

export const LIMITE_BYTES_UPLOAD_IMAGEM = 12 * 1024 * 1024;
export const LIMITE_DIMENSAO_UPLOAD_IMAGEM = 10000;
export const LIMITE_PIXELS_UPLOAD_IMAGEM = 50_000_000;

export interface ResultadoValidacaoImagem {
  valido: boolean;
  motivo?: string;
  erro?: string;
  mimeType?: string;
  width?: number;
  height?: number;
  bytes?: number;
}

function asciiAt(b: Uint8Array, inicio: number, fim: number): string {
  const limite = Math.min(fim, b.length);
  let out = '';
  for (let i = inicio; i < limite; i++) {
    out += String.fromCharCode(b[i]);
  }
  return out;
}

function contemAssinaturaTextoPerigoso(b: Uint8Array): boolean {
  const cabecalho = asciiAt(b, 0, Math.min(256, b.length)).trimStart().toLowerCase();
  return (
    cabecalho.startsWith('<svg') ||
    cabecalho.startsWith('<?xml') ||
    cabecalho.startsWith('<!doctype html') ||
    cabecalho.startsWith('<html') ||
    cabecalho.startsWith('<script')
  );
}

export function detectarMimeImagemPorBytes(b: Uint8Array): string | null {
  if (!b || b.length < 3) return null;
  if (contemAssinaturaTextoPerigoso(b)) return null;

  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    b.length >= 8 &&
    b[0] === 0x89 &&
    b[1] === 0x50 &&
    b[2] === 0x4e &&
    b[3] === 0x47 &&
    b[4] === 0x0d &&
    b[5] === 0x0a &&
    b[6] === 0x1a &&
    b[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (
    b.length >= 6 &&
    b[0] === 0x47 &&
    b[1] === 0x49 &&
    b[2] === 0x46 &&
    b[3] === 0x38 &&
    (b[4] === 0x37 || b[4] === 0x39) &&
    b[5] === 0x61
  ) {
    return 'image/gif';
  }
  if (b.length >= 12 && asciiAt(b, 0, 4) === 'RIFF' && asciiAt(b, 8, 12) === 'WEBP') {
    return 'image/webp';
  }
  if (b.length >= 12 && asciiAt(b, 4, 8) === 'ftyp') {
    const brand = asciiAt(b, 8, 12);
    if (brand === 'avif' || brand === 'avis' || brand === 'mif1') {
      return 'image/avif';
    }
  }
  return null;
}

export function extrairDimensoesImagemPorBytes(
  b: Uint8Array
): { width: number; height: number; mimeType: string } | null {
  const mime = detectarMimeImagemPorBytes(b);
  if (!mime) return null;

  if (mime === 'image/png' && b.length >= 24) {
    const width = ((b[16] << 24) | (b[17] << 16) | (b[18] << 8) | b[19]) >>> 0;
    const height = ((b[20] << 24) | (b[21] << 16) | (b[22] << 8) | b[23]) >>> 0;
    return { width, height, mimeType: mime };
  }

  if (mime === 'image/gif' && b.length >= 10) {
    const width = b[6] | (b[7] << 8);
    const height = b[8] | (b[9] << 8);
    return { width, height, mimeType: mime };
  }

  if (mime === 'image/webp' && b.length >= 30) {
    const chunk = asciiAt(b, 12, 16);
    if (chunk === 'VP8 ' && b.length >= 30) {
      const width = (b[26] | (b[27] << 8)) & 0x3fff;
      const height = (b[28] | (b[29] << 8)) & 0x3fff;
      return { width, height, mimeType: mime };
    }
    if (chunk === 'VP8L' && b.length >= 25) {
      const bits = (b[21] | (b[22] << 8) | (b[23] << 16) | (b[24] << 24)) >>> 0;
      const width = (bits & 0x3fff) + 1;
      const height = ((bits >> 14) & 0x3fff) + 1;
      return { width, height, mimeType: mime };
    }
    if (chunk === 'VP8X' && b.length >= 30) {
      const width = 1 + (b[24] | (b[25] << 8) | (b[26] << 16));
      const height = 1 + (b[27] | (b[28] << 8) | (b[29] << 16));
      return { width, height, mimeType: mime };
    }
  }

  if (mime === 'image/jpeg') {
    let i = 2;
    while (i + 4 < b.length) {
      if (b[i] !== 0xff) {
        i += 1;
        continue;
      }
      const marker = b[i + 1];
      if (marker === 0xd8 || marker === 0xd9 || marker === 0x00 || (marker >= 0xd0 && marker <= 0xd7)) {
        i += 2;
        continue;
      }
      const segLen = (b[i + 2] << 8) | b[i + 3];
      if (segLen < 2) break;
      const isSof =
        (marker >= 0xc0 && marker <= 0xc3) ||
        (marker >= 0xc5 && marker <= 0xc7) ||
        (marker >= 0xc9 && marker <= 0xcb) ||
        (marker >= 0xcd && marker <= 0xcf);
      if (isSof && i + 9 <= b.length) {
        const height = (b[i + 5] << 8) | b[i + 6];
        const width = (b[i + 7] << 8) | b[i + 8];
        return { width, height, mimeType: mime };
      }
      i += 2 + segLen;
    }
  }

  return null;
}

export function validarImagemBinariaSegura(
  bytes: Uint8Array,
  maxBytes = LIMITE_BYTES_UPLOAD_IMAGEM
): ResultadoValidacaoImagem {
  if (!bytes || bytes.byteLength < 8) {
    return {
      valido: false,
      motivo: 'tamanho_invalido',
      erro: 'Arquivo pequeno ou corrompido para ser uma imagem.',
    };
  }
  if (bytes.byteLength > maxBytes) {
    return {
      valido: false,
      motivo: 'tamanho_excedido',
      erro: `Arquivo excede o limite de ${(maxBytes / (1024 * 1024)).toFixed(1)} MB.`,
    };
  }

  const mimeType = detectarMimeImagemPorBytes(bytes);
  if (!mimeType || !(ALLOWED_IMAGE_MIMES as readonly string[]).includes(mimeType)) {
    return {
      valido: false,
      motivo: 'mime_invalido',
      erro: 'Formato não permitido ou suspeito (SVG/HTML bloqueados). Use JPG, PNG, WebP ou GIF.',
    };
  }

  const dims = extrairDimensoesImagemPorBytes(bytes);
  if (dims) {
    if (
      dims.width > LIMITE_DIMENSAO_UPLOAD_IMAGEM ||
      dims.height > LIMITE_DIMENSAO_UPLOAD_IMAGEM ||
      dims.width * dims.height > LIMITE_PIXELS_UPLOAD_IMAGEM
    ) {
      return {
        valido: false,
        motivo: 'pixel_bomb',
        erro: 'Imagem bloqueada por segurança: dimensões excessivas.',
        width: dims.width,
        height: dims.height,
      };
    }
    return {
      valido: true,
      mimeType: dims.mimeType,
      width: dims.width,
      height: dims.height,
      bytes: bytes.byteLength,
    };
  }

  return {
    valido: true,
    mimeType,
    bytes: bytes.byteLength,
  };
}

export function dataUrlParaUint8Array(dataUrl: string): { mimeDeclarado: string; bytes: Uint8Array } | null {
  const match = /^data:([^;,]+);base64,([A-Za-z0-9+/=\s]+)$/i.exec(String(dataUrl || '').trim());
  if (!match) return null;
  const mimeDeclarado = match[1].toLowerCase();
  const base64 = match[2].replace(/\s+/g, '');
  const binStr =
    typeof atob === 'function'
      ? atob(base64)
      : Buffer.from(base64, 'base64').toString('binary');
  const bytes = new Uint8Array(binStr.length);
  for (let i = 0; i < binStr.length; i++) {
    bytes[i] = binStr.charCodeAt(i);
  }
  return { mimeDeclarado, bytes };
}

export function validarDataUrlImagemSegura(dataUrl: string): ResultadoValidacaoImagem {
  const bruto = String(dataUrl || '').trim();
  if (/^data:image\/svg\+xml/i.test(bruto) || /^data:text\/html/i.test(bruto)) {
    return {
      valido: false,
      motivo: 'svg_bloqueado',
      erro: 'Arquivos SVG ou HTML são bloqueados por segurança.',
    };
  }
  const decoded = dataUrlParaUint8Array(bruto);
  if (!decoded) {
    return {
      valido: false,
      motivo: 'dataurl_invalido',
      erro: 'DataURL inválido ou não codificado em base64.',
    };
  }
  return validarImagemBinariaSegura(decoded.bytes);
}
