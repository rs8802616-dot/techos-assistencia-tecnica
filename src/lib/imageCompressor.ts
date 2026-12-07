/**
 * Utilitário 100% local de compressão adaptativa e otimização de imagens para peças, logos e fotos de OS.
 * Garante que nenhuma foto ocupe espaço excessivo no banco de dados local (IndexedDB / localStorage).
 */

export const LIMITE_FOTOS_POR_OS = 6;

export const PERFIL_FOTO_OS = {
  maxDimensao: 640,
  qualidade: 0.68,
  maxTamanhoKB: 55,
} as const;

export const PERFIL_FOTO_ITEM = {
  maxDimensao: 360,
  qualidade: 0.68,
  maxTamanhoKB: 35,
} as const;

export const PERFIL_LOGO_LOJA = {
  maxDimensao: 300,
  qualidade: 0.72,
  maxTamanhoKB: 30,
} as const;

export function calcularTamanhoImagemKB(origem: string): number {
  if (!origem) return 0;
  if (origem.startsWith('data:')) {
    const base64Data = origem.split(',')[1] || '';
    const bytes = (base64Data.length * 3) / 4;
    return Math.round((bytes / 1024) * 10) / 10;
  }
  return Math.round((origem.length / 1024) * 10) / 10;
}

function codificarCanvasImagem(
  img: HTMLImageElement,
  maxDimensao: number,
  qualidade: number
): string {
  let width = img.naturalWidth || img.width;
  let height = img.naturalHeight || img.height;

  if (width > maxDimensao || height > maxDimensao) {
    if (width >= height) {
      height = Math.round((height * maxDimensao) / width);
      width = maxDimensao;
    } else {
      width = Math.round((width * maxDimensao) / height);
      height = maxDimensao;
    }
  }

  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, width);
  canvas.height = Math.max(1, height);
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) return '';

  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);

  try {
    const webp = canvas.toDataURL('image/webp', qualidade);
    if (webp && webp.startsWith('data:image/webp') && webp.length > 50) {
      return webp;
    }
  } catch {
    // Fallback para JPEG caso WebP não esteja disponível
  }

  return canvas.toDataURL('image/jpeg', qualidade);
}

import { validarDataUrlImagemSegura } from './imageSecurity';

export async function comprimirImagemLocal(
  arquivoOuDataUrl: File | string,
  maxDimensao: number = PERFIL_FOTO_OS.maxDimensao,
  qualidade: number = PERFIL_FOTO_OS.qualidade,
  maxTamanhoKB: number = PERFIL_FOTO_OS.maxTamanhoKB
): Promise<string> {
  const dataUrl =
    typeof arquivoOuDataUrl === 'string'
      ? arquivoOuDataUrl
      : await new Promise<string>((resolve, reject) => {
          const reader = new FileReader();
          reader.onload = () => resolve(String(reader.result || ''));
          reader.onerror = () => reject(new Error('Falha ao ler imagem.'));
          reader.readAsDataURL(arquivoOuDataUrl);
        });

  if (!dataUrl || !dataUrl.startsWith('data:image/')) {
    throw new Error('Formato de imagem inválido.');
  }

  const checagemSegura = validarDataUrlImagemSegura(dataUrl);
  if (!checagemSegura.valido) {
    throw new Error(checagemSegura.erro || 'Imagem bloqueada pela verificação de segurança.');
  }

  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => {
      try {
        let melhorResultado = codificarCanvasImagem(img, maxDimensao, qualidade) || dataUrl;
        let melhorKB = calcularTamanhoImagemKB(melhorResultado);

        if (melhorKB > maxTamanhoKB) {
          const passosQualidade = Array.from(
            new Set([qualidade, 0.56, 0.45, 0.36].filter((q) => q <= qualidade || q < 0.6))
          );

          let dimAtual = maxDimensao;
          for (let rodada = 0; rodada < 5; rodada++) {
            for (const q of passosQualidade) {
              const tentativa = codificarCanvasImagem(img, dimAtual, q);
              if (!tentativa) continue;
              const kb = calcularTamanhoImagemKB(tentativa);
              if (kb < melhorKB) {
                melhorResultado = tentativa;
                melhorKB = kb;
              }
              if (kb <= maxTamanhoKB) {
                resolve(tentativa);
                return;
              }
            }
            if (dimAtual <= 280) break;
            dimAtual = Math.max(280, Math.round(dimAtual * 0.8));
          }
        }

        const originalKB = calcularTamanhoImagemKB(dataUrl);
        resolve(melhorKB <= originalKB ? melhorResultado : dataUrl);
      } catch {
        resolve(dataUrl);
      }
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}
