import {
  BrowserMultiFormatReader,
  BarcodeFormat,
  DecodeHintType,
  BinaryBitmap,
  RGBLuminanceSource,
  HybridBinarizer,
  MultiFormatReader,
} from '@zxing/library';

export const FORMATOS_BARRAS_PADRAO = [
  BarcodeFormat.EAN_13,
  BarcodeFormat.EAN_8,
  BarcodeFormat.UPC_A,
  BarcodeFormat.UPC_E,
  BarcodeFormat.CODE_128,
  BarcodeFormat.QR_CODE,
  BarcodeFormat.DATA_MATRIX,
];

export function validarCodigoBarrasConfiavel(codigo: string): boolean {
  if (!codigo) return false;
  const limpo = codigo.trim();
  if (limpo.length < 3 || limpo.length > 80) return false;
  return /^[A-Za-z0-9_\-.]+$/.test(limpo);
}

export function criarHintsLeitor(): Map<DecodeHintType, unknown> {
  const hints = new Map<DecodeHintType, unknown>();
  hints.set(DecodeHintType.POSSIBLE_FORMATS, FORMATOS_BARRAS_PADRAO);
  hints.set(DecodeHintType.TRY_HARDER, true);
  return hints;
}

export function criarLeitorZXing(): BrowserMultiFormatReader {
  return new BrowserMultiFormatReader(criarHintsLeitor(), 120);
}

export function criarMultiFormatReaderPuro(): MultiFormatReader {
  const reader = new MultiFormatReader();
  reader.setHints(criarHintsLeitor());
  return reader;
}

export async function obterStreamCameraOtimizado(
  facingMode: 'environment' | 'user' = 'environment'
): Promise<MediaStream> {
  if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
    throw new Error('Câmera não suportada neste navegador ou ambiente sem HTTPS/localhost.');
  }
  try {
    return await navigator.mediaDevices.getUserMedia({
      audio: false,
      video: { facingMode: { ideal: facingMode }, width: { ideal: 1280 }, height: { ideal: 720 } },
    });
  } catch {
    return await navigator.mediaDevices.getUserMedia({ audio: false, video: true });
  }
}

export async function prepararVideoElement(
  video: HTMLVideoElement,
  stream: MediaStream
): Promise<void> {
  video.setAttribute('playsinline', 'true');
  video.setAttribute('webkit-playsinline', 'true');
  video.muted = true;
  video.autoplay = true;
  video.srcObject = stream;
  try {
    await video.play();
  } catch {
    // ignora
  }
}

export function decodificarCanvasZXing(canvas: HTMLCanvasElement): string | null {
  try {
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    const { width, height } = canvas;
    const imageData = ctx.getImageData(0, 0, width, height);
    const rgba = imageData.data;
    const luminances = new Uint8ClampedArray(width * height);
    for (let i = 0; i < luminances.length; i++) {
      const offset = i * 4;
      luminances[i] = (rgba[offset] * 306 + rgba[offset + 1] * 601 + rgba[offset + 2] * 117) >> 10;
    }
    const source = new RGBLuminanceSource(luminances, width, height);
    const bitmap = new BinaryBitmap(new HybridBinarizer(source));
    const result = criarMultiFormatReaderPuro().decode(bitmap);
    return result?.getText()?.trim() || null;
  } catch {
    return null;
  }
}

export function capturarRecorteCentroVideo(video: HTMLVideoElement): HTMLCanvasElement | null {
  if (!video || video.videoWidth === 0 || video.videoHeight === 0) return null;
  try {
    const vw = video.videoWidth;
    const vh = video.videoHeight;
    const cropW = Math.floor(vw * 0.72);
    const cropH = Math.floor(vh * 0.52);
    const cropX = Math.floor((vw - cropW) / 2);
    const cropY = Math.floor((vh - cropH) / 2);
    const canvas = document.createElement('canvas');
    canvas.width = cropW;
    canvas.height = cropH;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(video, cropX, cropY, cropW, cropH, 0, 0, cropW, cropH);
    return canvas;
  } catch {
    return null;
  }
}
