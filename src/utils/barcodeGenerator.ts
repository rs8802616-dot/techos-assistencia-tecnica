/**
 * Gerador real de códigos de barras 1D (ISO/IEC 15420 EAN-13 / EAN-8 e ISO/IEC 15417 Code 128)
 * Produz módulos binários exatos e barras SVG escaneáveis por leitores laser USB/Bluetooth e câmeras.
 */

export type FormatoCodigoBarras = 'EAN-13' | 'EAN-8' | 'CODE-128';

export interface SegmentoBarraReal {
  x: number;
  w: number;
  guard?: boolean;
}

export interface CodigoBarrasGerado {
  formato: FormatoCodigoBarras;
  codigoNormalizado: string;
  bits: string;
  totalModulos: number;
  barras: SegmentoBarraReal[];
}

const EAN_L_CODES = [
  '0001101',
  '0011001',
  '0010011',
  '0111101',
  '0100011',
  '0110001',
  '0101111',
  '0111011',
  '0110111',
  '0001011',
];

const EAN_G_CODES = [
  '0100111',
  '0110011',
  '0011011',
  '0100001',
  '0011101',
  '0111001',
  '0000101',
  '0010001',
  '0001001',
  '0010111',
];

const EAN_R_CODES = [
  '1110010',
  '1100110',
  '1101100',
  '1000010',
  '1011100',
  '1001110',
  '1010000',
  '1000100',
  '1001000',
  '1110100',
];

const EAN13_PARITY = [
  'LLLLLL',
  'LLGLGG',
  'LLGGLG',
  'LLGGGL',
  'LGLLGG',
  'LGGLLG',
  'LGGGLL',
  'LGLGLG',
  'LGLGGL',
  'LGGLGL',
];

// Tabela oficial ISO/IEC 15417 de larguras (símbolos 0..106)
const CODE128_PATTERNS: number[][] = [
  [2, 1, 2, 2, 2, 2], [2, 2, 2, 1, 2, 2], [2, 2, 2, 2, 2, 1], [1, 2, 1, 2, 2, 3],
  [1, 2, 1, 3, 2, 2], [1, 3, 1, 2, 2, 2], [1, 2, 2, 2, 1, 3], [1, 2, 2, 3, 1, 2],
  [1, 3, 2, 2, 1, 2], [2, 2, 1, 2, 1, 3], [2, 2, 1, 3, 1, 2], [2, 3, 1, 2, 1, 2],
  [1, 1, 2, 2, 3, 2], [1, 2, 2, 1, 3, 2], [1, 2, 2, 2, 3, 1], [1, 1, 3, 2, 2, 2],
  [1, 2, 3, 1, 2, 2], [1, 2, 3, 2, 2, 1], [2, 2, 3, 2, 1, 1], [2, 2, 1, 1, 3, 2],
  [2, 2, 1, 2, 3, 1], [2, 1, 3, 2, 1, 2], [2, 2, 3, 1, 1, 2], [3, 1, 2, 1, 3, 1],
  [3, 1, 1, 2, 2, 2], [3, 2, 1, 1, 2, 2], [3, 2, 1, 2, 2, 1], [3, 1, 2, 2, 1, 2],
  [3, 2, 2, 1, 1, 2], [3, 2, 2, 2, 1, 1], [2, 1, 2, 1, 2, 3], [2, 1, 2, 3, 2, 1],
  [2, 3, 2, 1, 2, 1], [1, 1, 1, 3, 2, 3], [1, 3, 1, 1, 2, 3], [1, 3, 1, 3, 2, 1],
  [1, 1, 2, 3, 1, 3], [1, 3, 2, 1, 1, 3], [1, 3, 2, 3, 1, 1], [2, 1, 1, 3, 1, 3],
  [2, 3, 1, 1, 1, 3], [2, 3, 1, 3, 1, 1], [1, 1, 2, 1, 3, 3], [1, 1, 2, 3, 3, 1],
  [1, 3, 2, 1, 3, 1], [1, 1, 3, 1, 2, 3], [1, 1, 3, 3, 2, 1], [1, 3, 3, 1, 2, 1],
  [3, 1, 3, 1, 2, 1], [2, 1, 1, 3, 3, 1], [2, 3, 1, 1, 3, 1], [2, 1, 3, 1, 1, 3],
  [2, 1, 3, 3, 1, 1], [2, 1, 3, 1, 3, 1], [3, 1, 1, 1, 2, 3], [3, 1, 1, 3, 2, 1],
  [3, 3, 1, 1, 2, 1], [3, 1, 2, 1, 1, 3], [3, 1, 2, 3, 1, 1], [3, 3, 2, 1, 1, 1],
  [3, 1, 4, 1, 1, 1], [2, 2, 1, 4, 1, 1], [4, 3, 1, 1, 1, 1], [1, 1, 1, 2, 2, 4],
  [1, 1, 1, 4, 2, 2], [1, 2, 1, 1, 2, 4], [1, 2, 1, 4, 2, 1], [1, 4, 1, 1, 2, 2],
  [1, 4, 1, 2, 2, 1], [1, 1, 2, 2, 1, 4], [1, 1, 2, 4, 1, 2], [1, 2, 2, 1, 1, 4],
  [1, 2, 2, 4, 1, 1], [1, 4, 2, 1, 1, 2], [1, 4, 2, 2, 1, 1], [2, 4, 1, 2, 1, 1],
  [2, 2, 1, 1, 1, 4], [4, 1, 3, 1, 1, 1], [2, 4, 1, 1, 1, 2], [1, 3, 4, 1, 1, 1],
  [1, 1, 1, 2, 4, 2], [1, 2, 1, 1, 4, 2], [1, 2, 1, 2, 4, 1], [1, 1, 4, 2, 1, 2],
  [1, 2, 4, 1, 1, 2], [1, 2, 4, 2, 1, 1], [4, 1, 1, 2, 1, 2], [4, 2, 1, 1, 1, 2],
  [4, 2, 1, 2, 1, 1], [2, 1, 2, 1, 4, 1], [2, 1, 4, 1, 2, 1], [4, 1, 2, 1, 2, 1],
  [1, 1, 1, 1, 4, 3], [1, 1, 1, 3, 4, 1], [1, 3, 1, 1, 4, 1], [1, 1, 4, 1, 1, 3],
  [1, 1, 4, 3, 1, 1], [4, 1, 1, 1, 1, 3], [4, 1, 1, 3, 1, 1], [1, 1, 3, 1, 4, 1],
  [1, 1, 4, 1, 3, 1], [3, 1, 1, 1, 4, 1], [4, 1, 1, 1, 3, 1],
  [2, 1, 1, 4, 1, 2], // 103: START A
  [2, 1, 1, 2, 1, 4], // 104: START B
  [2, 1, 1, 2, 3, 2], // 105: START C
  [2, 3, 3, 1, 1, 1, 2], // 106: STOP
];

export function calcularDigitoVerificadorEan13(dozeDigitos: string): number {
  let soma = 0;
  for (let i = 0; i < 12; i++) {
    const n = Number(dozeDigitos[i]);
    soma += i % 2 === 0 ? n : n * 3;
  }
  return (10 - (soma % 10)) % 10;
}

export function validarEan13(codigo: string): boolean {
  if (!/^\d{13}$/.test(codigo)) return false;
  return calcularDigitoVerificadorEan13(codigo.slice(0, 12)) === Number(codigo[12]);
}

export function calcularDigitoVerificadorEan8(seteDigitos: string): number {
  let soma = 0;
  for (let i = 0; i < 7; i++) {
    const n = Number(seteDigitos[i]);
    soma += i % 2 === 0 ? n * 3 : n;
  }
  return (10 - (soma % 10)) % 10;
}

export function validarEan8(codigo: string): boolean {
  if (!/^\d{8}$/.test(codigo)) return false;
  return calcularDigitoVerificadorEan8(codigo.slice(0, 7)) === Number(codigo[7]);
}

function sanitizarParaCode128B(texto: string): string {
  // Remove acentos e mantém caracteres imprimíveis ASCII 32..126 suportados no Code 128-B
  const semAcentos = texto.normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  let limpo = '';
  for (let i = 0; i < semAcentos.length; i++) {
    const code = semAcentos.charCodeAt(i);
    if (code >= 32 && code <= 126) {
      limpo += semAcentos[i];
    }
  }
  return limpo.trim() || '000000';
}

function padroesParaBits(simbolos: number[], quietZone: number): string {
  let bits = '0'.repeat(quietZone);
  for (const sym of simbolos) {
    const padrao = CODE128_PATTERNS[sym];
    for (let i = 0; i < padrao.length; i++) {
      const bit = i % 2 === 0 ? '1' : '0';
      bits += bit.repeat(padrao[i]);
    }
  }
  bits += '0'.repeat(quietZone);
  return bits;
}

function bitsParaSegmentos(bits: string, isGuardPos?: (pos: number) => boolean): SegmentoBarraReal[] {
  const barras: SegmentoBarraReal[] = [];
  let i = 0;
  while (i < bits.length) {
    if (bits[i] === '1') {
      const inicio = i;
      let guard = false;
      while (i < bits.length && bits[i] === '1') {
        if (isGuardPos?.(i)) guard = true;
        i++;
      }
      barras.push({ x: inicio, w: i - inicio, guard });
    } else {
      i++;
    }
  }
  return barras;
}

function codificarEan13(codigo13: string): CodigoBarrasGerado {
  const quietEsq = 9;
  const quietDir = 9;
  const primeiro = Number(codigo13[0]);
  const paridade = EAN13_PARITY[primeiro];

  let corpo = '101'; // Start guard (3)
  for (let i = 1; i <= 6; i++) {
    const dig = Number(codigo13[i]);
    corpo += paridade[i - 1] === 'L' ? EAN_L_CODES[dig] : EAN_G_CODES[dig];
  }
  corpo += '01010'; // Center guard (5)
  for (let i = 7; i <= 12; i++) {
    const dig = Number(codigo13[i]);
    corpo += EAN_R_CODES[dig];
  }
  corpo += '101'; // End guard (3)

  const bits = '0'.repeat(quietEsq) + corpo + '0'.repeat(quietDir);
  const isGuard = (pos: number) => {
    const rel = pos - quietEsq;
    return (rel >= 0 && rel < 3) || (rel >= 45 && rel < 50) || (rel >= 92 && rel < 95);
  };

  return {
    formato: 'EAN-13',
    codigoNormalizado: codigo13,
    bits,
    totalModulos: bits.length,
    barras: bitsParaSegmentos(bits, isGuard),
  };
}

function codificarEan8(codigo8: string): CodigoBarrasGerado {
  const quiet = 7;
  let corpo = '101'; // Start (3)
  for (let i = 0; i < 4; i++) {
    corpo += EAN_L_CODES[Number(codigo8[i])];
  }
  corpo += '01010'; // Center (5)
  for (let i = 4; i < 8; i++) {
    corpo += EAN_R_CODES[Number(codigo8[i])];
  }
  corpo += '101'; // End (3)

  const bits = '0'.repeat(quiet) + corpo + '0'.repeat(quiet);
  const isGuard = (pos: number) => {
    const rel = pos - quiet;
    return (rel >= 0 && rel < 3) || (rel >= 31 && rel < 36) || (rel >= 64 && rel < 67);
  };

  return {
    formato: 'EAN-8',
    codigoNormalizado: codigo8,
    bits,
    totalModulos: bits.length,
    barras: bitsParaSegmentos(bits, isGuard),
  };
}

function codificarCode128(textoBruto: string): CodigoBarrasGerado {
  const texto = sanitizarParaCode128B(textoBruto);
  const simbolos: number[] = [];

  // Usa Code 128-C para sequências numéricas longas (>= 6 dígitos), trocando para Code B se sobrar 1 dígito ímpar
  if (/^\d{6,}$/.test(texto)) {
    simbolos.push(105); // START C
    let idx = 0;
    while (idx + 1 < texto.length) {
      simbolos.push(Number(texto.slice(idx, idx + 2)));
      idx += 2;
    }
    if (idx < texto.length) {
      simbolos.push(100); // CODE B
      simbolos.push(texto.charCodeAt(idx) - 32);
    }
  } else {
    simbolos.push(104); // START B
    for (let i = 0; i < texto.length; i++) {
      simbolos.push(texto.charCodeAt(i) - 32);
    }
  }

  let checksum = simbolos[0];
  for (let i = 1; i < simbolos.length; i++) {
    checksum += i * simbolos[i];
  }
  simbolos.push(checksum % 103);
  simbolos.push(106); // STOP

  const bits = padroesParaBits(simbolos, 10);
  return {
    formato: 'CODE-128',
    codigoNormalizado: texto,
    bits,
    totalModulos: bits.length,
    barras: bitsParaSegmentos(bits),
  };
}

/**
 * Gera a estrutura de código de barras escaneável real:
 * - 13 dígitos com DV EAN válido -> EAN-13
 * - 8 dígitos com DV EAN válido  -> EAN-8
 * - Qualquer outro código (interno, 11/12/14 dígitos, alfanumérico) -> Code 128
 */
export function gerarCodigoBarrasReal(codigo: string): CodigoBarrasGerado {
  const limpo = String(codigo ?? '').trim();
  if (validarEan13(limpo)) {
    return codificarEan13(limpo);
  }
  if (validarEan8(limpo)) {
    return codificarEan8(limpo);
  }
  return codificarCode128(limpo || '000000');
}

export function gerarSvgCodigoBarrasHtml(codigo: string, alturaPx = 28): string {
  const gerado = gerarCodigoBarrasReal(codigo);
  const alturaBase = 24;
  const alturaGuard = 27;
  const rects = gerado.barras
    .map(
      (b) =>
        `<rect x="${b.x}" y="0" width="${b.w}" height="${b.guard ? alturaGuard : alturaBase}" fill="#000000" />`
    )
    .join('');
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${gerado.totalModulos} ${alturaGuard}" shape-rendering="crispEdges" preserveAspectRatio="none" style="width:100%;height:${alturaPx}px;display:block;background:#ffffff;">${rects}</svg>`;
}
