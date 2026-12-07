export const ALLOWED_IMAGE_MIMES = [
  'image/jpeg',
  'image/jpg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/avif',
];

export const FORBIDDEN_CONTENT_TYPES = [
  'text/html',
  'text/plain',
  'text/xml',
  'application/xml',
  'application/json',
  'application/javascript',
  'text/javascript',
  'image/svg+xml',
];

export const LIMITE_PADRAO_LARGURA_REMOTA = 6000;
export const LIMITE_PADRAO_ALTURA_REMOTA = 6000;
export const LIMITE_PADRAO_PIXELS_REMOTO = 25_000_000;

export const LIMITE_PADRAO_LARGURA_UPLOAD = 10000;
export const LIMITE_PADRAO_ALTURA_UPLOAD = 10000;
export const LIMITE_PADRAO_PIXELS_UPLOAD = 50_000_000;
export const LIMITE_PADRAO_BYTES_UPLOAD = 12 * 1024 * 1024;

function toUint8Array(entrada) {
  if (!entrada) return null;
  if (entrada instanceof Uint8Array) return entrada;
  if (entrada instanceof ArrayBuffer) return new Uint8Array(entrada);
  if (ArrayBuffer.isView(entrada)) {
    return new Uint8Array(entrada.buffer, entrada.byteOffset, entrada.byteLength);
  }
  return null;
}

function asciiAt(b, inicio, fim) {
  const limite = Math.min(fim, b.length);
  let out = '';
  for (let i = inicio; i < limite; i++) {
    out += String.fromCharCode(b[i]);
  }
  return out;
}

function readUint16BE(b, i) {
  return (b[i] << 8) | b[i + 1];
}

function readUint32BE(b, i) {
  return ((b[i] << 24) | (b[i + 1] << 16) | (b[i + 2] << 8) | b[i + 3]) >>> 0;
}

function readUint16LE(b, i) {
  return b[i] | (b[i + 1] << 8);
}

function readUint24LE(b, i) {
  return b[i] | (b[i + 1] << 8) | (b[i + 2] << 16);
}

function readUint32LE(b, i) {
  return (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0;
}

/**
 * Detecta o MIME real da imagem pela assinatura binária (magic bytes).
 * Compatível com Node ESM e Navegador (apenas Uint8Array).
 */
export function detectarMimeImagemPorBytes(entrada) {
  const b = toUint8Array(entrada);
  if (!b || b.length < 3) return null;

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
  if (
    b.length >= 12 &&
    b[0] === 0x52 &&
    b[1] === 0x49 &&
    b[2] === 0x46 &&
    b[3] === 0x46 &&
    b[8] === 0x57 &&
    b[9] === 0x45 &&
    b[10] === 0x42 &&
    b[11] === 0x50
  ) {
    return 'image/webp';
  }
  if (
    b.length >= 12 &&
    b[4] === 0x66 &&
    b[5] === 0x74 &&
    b[6] === 0x79 &&
    b[7] === 0x70
  ) {
    const marca = asciiAt(b, 8, 32);
    if (marca.startsWith('avif') || marca.startsWith('avis') || marca.includes('avif')) {
      return 'image/avif';
    }
  }
  return null;
}

/**
 * Extrai largura e altura diretamente do cabeçalho binário sem descomprimir pixels,
 * permitindo bloquear bombas de descompressão (pixel bombs) antes de carregar na memória/GPU.
 */
export function extrairDimensoesImagemPorBytes(entrada) {
  const b = toUint8Array(entrada);
  if (!b) return null;

  const mimeType = detectarMimeImagemPorBytes(b);
  if (!mimeType) return null;

  if (mimeType === 'image/png') {
    if (b.length < 24 || asciiAt(b, 12, 16) !== 'IHDR') return null;
    const width = readUint32BE(b, 16);
    const height = readUint32BE(b, 20);
    return width > 0 && height > 0 ? { width, height, mimeType } : null;
  }

  if (mimeType === 'image/gif') {
    if (b.length < 10) return null;
    const width = readUint16LE(b, 6);
    const height = readUint16LE(b, 8);
    return width > 0 && height > 0 ? { width, height, mimeType } : null;
  }

  if (mimeType === 'image/webp') {
    if (b.length < 25) return null;
    const fourCC = asciiAt(b, 12, 16);
    if (fourCC === 'VP8 ') {
      if (b.length < 30 || b[23] !== 0x9d || b[24] !== 0x01 || b[25] !== 0x2a) {
        return null;
      }
      const width = readUint16LE(b, 26) & 0x3fff;
      const height = readUint16LE(b, 28) & 0x3fff;
      return width > 0 && height > 0 ? { width, height, mimeType } : null;
    }
    if (fourCC === 'VP8L') {
      if (b[20] !== 0x2f) return null;
      const bits = readUint32LE(b, 21);
      const width = (bits & 0x3fff) + 1;
      const height = ((bits >>> 14) & 0x3fff) + 1;
      return width > 0 && height > 0 ? { width, height, mimeType } : null;
    }
    if (fourCC === 'VP8X') {
      if (b.length < 30) return null;
      const width = 1 + readUint24LE(b, 24);
      const height = 1 + readUint24LE(b, 27);
      return width > 0 && height > 0 ? { width, height, mimeType } : null;
    }
    return null;
  }

  if (mimeType === 'image/jpeg') {
    let offset = 2;
    for (let iter = 0; iter < 4096 && offset + 1 < b.length; iter++) {
      if (b[offset] !== 0xff) break;
      while (offset < b.length && b[offset] === 0xff) {
        offset++;
      }
      if (offset >= b.length) break;
      const marker = b[offset];
      offset++;

      if (marker === 0x00 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) {
        continue;
      }
      if (marker === 0xd9 || marker === 0xda) {
        break;
      }
      if (offset + 1 >= b.length) break;

      const segmentLen = readUint16BE(b, offset);
      if (segmentLen < 2) break;

      const isSof =
        (marker >= 0xc0 && marker <= 0xc3) ||
        (marker >= 0xc5 && marker <= 0xc7) ||
        (marker >= 0xc9 && marker <= 0xcb) ||
        (marker >= 0xcd && marker <= 0xcf);

      if (isSof) {
        if (offset + 6 >= b.length) break;
        const height = readUint16BE(b, offset + 3);
        const width = readUint16BE(b, offset + 5);
        return width > 0 && height > 0 ? { width, height, mimeType } : null;
      }

      offset += segmentLen;
    }
    return null;
  }

  if (mimeType === 'image/avif') {
    const limite = Math.min(b.length, 65536);
    let melhor = null;
    let maiorArea = 0;

    for (let i = 4; i + 16 <= limite; i++) {
      if (b[i] === 0x69 && b[i + 1] === 0x73 && b[i + 2] === 0x70 && b[i + 3] === 0x65) {
        const boxSize = readUint32BE(b, i - 4);
        if (boxSize < 20 || boxSize > 1024) continue;
        if (b[i + 4] !== 0) continue;
        const width = readUint32BE(b, i + 8);
        const height = readUint32BE(b, i + 12);
        if (width > 0 && height > 0) {
          const area = width * height;
          if (area > maiorArea) {
            maiorArea = area;
            melhor = { width, height, mimeType };
          }
        }
      }
    }
    return melhor;
  }

  return null;
}

/**
 * Executa validação binária completa (tamanho em bytes, magic bytes, dimensões e limites anti-pixel bomb).
 */
export function validarImagemBinariaSegura(
  entrada,
  {
    minBytes = 16,
    maxBytes = LIMITE_PADRAO_BYTES_UPLOAD,
    maxLargura = LIMITE_PADRAO_LARGURA_UPLOAD,
    maxAltura = LIMITE_PADRAO_ALTURA_UPLOAD,
    maxPixels = LIMITE_PADRAO_PIXELS_UPLOAD,
  } = {}
) {
  const b = toUint8Array(entrada);
  if (!b || b.byteLength < minBytes) {
    return {
      valido: false,
      motivo: 'tamanho_invalido',
      erro: 'Arquivo inválido ou pequeno demais para ser uma imagem real.',
    };
  }
  if (b.byteLength > maxBytes) {
    return {
      valido: false,
      motivo: 'tamanho_excedido',
      erro: `Arquivo muito grande (${(b.byteLength / (1024 * 1024)).toFixed(1)} MB). Limite máximo: ${(maxBytes / (1024 * 1024)).toFixed(1)} MB.`,
    };
  }

  const mimeDetectado = detectarMimeImagemPorBytes(b);
  if (!mimeDetectado || !ALLOWED_IMAGE_MIMES.includes(mimeDetectado)) {
    return {
      valido: false,
      motivo: 'mime_invalido',
      erro: 'Formato não permitido ou arquivo suspeito. Use apenas JPG, PNG, WebP, GIF ou AVIF válidos.',
    };
  }

  const dims = extrairDimensoesImagemPorBytes(b);
  if (!dims || !Number.isFinite(dims.width) || !Number.isFinite(dims.height) || dims.width <= 0 || dims.height <= 0) {
    return {
      valido: false,
      motivo: 'cabecalho_corrompido',
      erro: 'Não foi possível validar as dimensões desta imagem (arquivo corrompido ou adulterado).',
    };
  }

  const pixelsTotais = dims.width * dims.height;
  if (dims.width > maxLargura || dims.height > maxAltura || pixelsTotais > maxPixels) {
    return {
      valido: false,
      motivo: 'pixel_bomb',
      erro: 'Imagem bloqueada por segurança: dimensões excessivas (possível bomba de descompressão).',
      width: dims.width,
      height: dims.height,
    };
  }

  return {
    valido: true,
    mimeType: dims.mimeType,
    width: dims.width,
    height: dims.height,
    bytes: b.byteLength,
  };
}
