import React, { useEffect, useRef, useState } from 'react';
import { Check, Eraser, PenTool, RotateCcw, Trash2 } from 'lucide-react';

interface AssinaturaCanvasProps {
  valor?: string;
  onChange: (base64: string) => void;
  titulo?: string;
  altura?: number;
}

export const AssinaturaCanvas: React.FC<AssinaturaCanvasProps> = ({
  valor,
  onChange,
  titulo = 'Assinatura Digital do Cliente',
  altura = 110,
}) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const desenhandoRef = useRef(false);
  const ultimoPontoRef = useRef<{ x: number; y: number } | null>(null);
  const [editando, setEditando] = useState(!valor);
  const [temTraco, setTemTraco] = useState(false);

  useEffect(() => {
    setEditando(!valor);
    setTemTraco(false);
  }, [valor]);

  const limparCanvas = () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setTemTraco(false);
    ultimoPontoRef.current = null;
  };

  const obterPosicao = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    const rect = canvas.getBoundingClientRect();
    const scaleX = canvas.width / Math.max(1, rect.width);
    const scaleY = canvas.height / Math.max(1, rect.height);
    return {
      x: (e.clientX - rect.left) * scaleX,
      y: (e.clientY - rect.top) * scaleY,
    };
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    desenhandoRef.current = true;
    const pos = obterPosicao(e);
    ultimoPontoRef.current = pos;

    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.fillStyle = '#0f172a';
      ctx.beginPath();
      ctx.arc(pos.x, pos.y, 1.3, 0, Math.PI * 2);
      ctx.fill();
      setTemTraco(true);
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!desenhandoRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    const anterior = ultimoPontoRef.current;
    if (!canvas || !ctx || !anterior) return;

    const atual = obterPosicao(e);
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(anterior.x, anterior.y);
    ctx.lineTo(atual.x, atual.y);
    ctx.stroke();

    ultimoPontoRef.current = atual;
    if (!temTraco) setTemTraco(true);
  };

  const encerrarTraco = () => {
    desenhandoRef.current = false;
    ultimoPontoRef.current = null;
  };

  const confirmarAssinatura = () => {
    const canvas = canvasRef.current;
    if (!canvas || !temTraco) return;

    // Exporta PNG leve (máx 360x110) para manter o banco local enxuto
    const destino = document.createElement('canvas');
    destino.width = 360;
    destino.height = 110;
    const dCtx = destino.getContext('2d');
    if (!dCtx) return;
    dCtx.clearRect(0, 0, destino.width, destino.height);
    dCtx.drawImage(canvas, 0, 0, destino.width, destino.height);

    const dataUrl = destino.toDataURL('image/png');
    onChange(dataUrl);
    setEditando(false);
    setTemTraco(false);
  };

  return (
    <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="text-xs font-extrabold uppercase text-slate-700 inline-flex items-center gap-1.5">
          <PenTool size={13} className="text-sky-600" />
          <span>{titulo}</span>
        </span>

        {valor && !editando && (
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setEditando(true);
                setTemTraco(false);
              }}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-[11px] font-bold text-slate-700 cursor-pointer"
            >
              <RotateCcw size={11} />
              <span>Refazer</span>
            </button>
            <button
              type="button"
              onClick={() => {
                onChange('');
                setEditando(true);
                setTemTraco(false);
              }}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-rose-50 border border-rose-200 hover:bg-rose-100 text-[11px] font-bold text-rose-700 cursor-pointer"
            >
              <Trash2 size={11} />
              <span>Remover</span>
            </button>
          </div>
        )}
      </div>

      {valor && !editando ? (
        <div className="bg-white border border-emerald-200 rounded-xl p-2 flex flex-col items-center justify-center">
          <img
            src={valor}
            alt="Assinatura salva"
            className="max-h-20 w-auto object-contain"
          />
          <span className="text-[10px] font-bold text-emerald-700 mt-1">
            ✓ Assinatura registrada (sai na impressão A4)
          </span>
        </div>
      ) : (
        <div className="space-y-2">
          <div className="relative bg-white border border-dashed border-slate-300 rounded-xl overflow-hidden">
            <canvas
              ref={canvasRef}
              width={520}
              height={Math.round((altura / 110) * 160)}
              onPointerDown={handlePointerDown}
              onPointerMove={handlePointerMove}
              onPointerUp={encerrarTraco}
              onPointerCancel={encerrarTraco}
              onPointerLeave={encerrarTraco}
              style={{ height: `${altura}px` }}
              className="w-full block touch-none cursor-crosshair"
            />
            <div className="pointer-events-none absolute inset-x-6 bottom-3 border-b border-dashed border-slate-300 text-center">
              <span className="bg-white px-2 text-[10px] font-semibold text-slate-400">
                Assine acima desta linha (mouse ou dedo)
              </span>
            </div>
          </div>

          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={limparCanvas}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-xs font-bold text-slate-700 cursor-pointer"
              >
                <Eraser size={12} />
                <span>Limpar</span>
              </button>
              {valor && (
                <button
                  type="button"
                  onClick={() => setEditando(false)}
                  className="px-2.5 py-1.5 rounded-lg bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
                >
                  Manter Anterior
                </button>
              )}
            </div>

            <button
              type="button"
              disabled={!temTraco}
              onClick={confirmarAssinatura}
              className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-extrabold transition-colors ${
                temTraco
                  ? 'bg-emerald-600 hover:bg-emerald-700 text-white cursor-pointer'
                  : 'bg-slate-200 text-slate-400 cursor-not-allowed'
              }`}
            >
              <Check size={13} />
              <span>Confirmar Assinatura</span>
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
