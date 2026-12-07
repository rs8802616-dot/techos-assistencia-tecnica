import React, { useEffect, useRef, useState } from 'react';
import { Camera, X } from 'lucide-react';
import {
  capturarRecorteCentroVideo,
  criarLeitorZXing,
  decodificarCanvasZXing,
  obterStreamCameraOtimizado,
  prepararVideoElement,
  validarCodigoBarrasConfiavel,
} from '../lib/barcodeScanner';
import { useVoltarHierarquico } from '../hooks/useVoltarHierarquico';

interface LeitorCameraModalProps {
  visivel: boolean;
  titulo?: string;
  onFechar: () => void;
  onCodigoDetectado: (codigo: string) => void;
}

export const LeitorCameraModal: React.FC<LeitorCameraModalProps> = ({
  visivel,
  titulo = 'Escanear Código de Barras / QR Code',
  onFechar,
  onCodigoDetectado,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [erroCamera, setErroCamera] = useState<string>('');
  const [codigoManual, setCodigoManual] = useState<string>('');

  useVoltarHierarquico(visivel, onFechar);

  useEffect(() => {
    if (!visivel) return;
    let ativo = true;
    let intervaloId: number | null = null;
    const reader = criarLeitorZXing();

    const iniciar = async () => {
      setErroCamera('');
      try {
        const stream = await obterStreamCameraOtimizado('environment');
        if (!ativo) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          await prepararVideoElement(videoRef.current, stream);
        }

        intervaloId = window.setInterval(() => {
          if (!ativo || !videoRef.current) return;
          const canvas = capturarRecorteCentroVideo(videoRef.current);
          if (!canvas) return;
          const lido = decodificarCanvasZXing(canvas);
          if (lido && validarCodigoBarrasConfiavel(lido)) {
            ativo = false;
            if (intervaloId) window.clearInterval(intervaloId);
            onCodigoDetectado(lido);
            onFechar();
          }
        }, 280);
      } catch (err) {
        setErroCamera(
          err instanceof Error
            ? err.message
            : 'Não foi possível acessar a câmera neste aparelho.'
        );
      }
    };

    iniciar();

    return () => {
      ativo = false;
      if (intervaloId) window.clearInterval(intervaloId);
      try {
        reader.reset();
      } catch {
        // ignora
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, [visivel, onCodigoDetectado, onFechar]);

  if (!visivel) return null;

  return (
    <div className="leitor-tela">
      <div className="w-full max-w-md flex items-center justify-between text-white mb-3">
        <div className="flex items-center gap-2 font-bold text-sm">
          <Camera size={18} className="text-emerald-400" />
          <span>{titulo}</span>
        </div>
        <button
          type="button"
          onClick={onFechar}
          className="w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center text-white cursor-pointer"
          aria-label="Fechar câmera"
        >
          <X size={18} />
        </button>
      </div>

      <div id="video-container">
        <video ref={videoRef} id="video-webcam" playsInline muted autoPlay />
        <div className="mira-scanner">
          <div className="linha-laser" />
        </div>
      </div>

      {erroCamera ? (
        <div className="mt-3 max-w-md w-full bg-red-950/90 border border-red-400/50 text-red-100 text-xs rounded-xl p-3 text-center">
          {erroCamera}
        </div>
      ) : (
        <p className="text-slate-300 text-xs mt-3 text-center max-w-sm">
          Aponte a câmera para o código de barras da peça, acessório ou etiqueta de OS.
        </p>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          const cod = codigoManual.trim();
          if (!cod) return;
          onCodigoDetectado(cod);
          setCodigoManual('');
          onFechar();
        }}
        className="mt-4 w-full max-w-md flex gap-2"
      >
        <input
          type="text"
          value={codigoManual}
          onChange={(e) => setCodigoManual(e.target.value)}
          placeholder="Ou digite o código / IMEI aqui..."
          className="flex-1 px-3 py-2 rounded-lg bg-white text-slate-900 text-sm outline-none"
        />
        <button
          type="submit"
          className="px-4 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-sm font-bold cursor-pointer"
        >
          Usar
        </button>
      </form>
    </div>
  );
};
