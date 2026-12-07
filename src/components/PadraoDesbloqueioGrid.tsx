import React, { useState } from 'react';
import { RotateCcw } from 'lucide-react';

interface PadraoDesbloqueioGridProps {
  valor: number[];
  onChange?: (novoPadrao: number[]) => void;
  readOnly?: boolean;
  tamanho?: number;
}

const PONTOS = [1, 2, 3, 4, 5, 6, 7, 8, 9];

function coordsPonto(ponto: number, tamanho: number): { x: number; y: number } {
  const idx = ponto - 1;
  const col = idx % 3;
  const row = Math.floor(idx / 3);
  const passo = tamanho / 3;
  return {
    x: passo * col + passo / 2,
    y: passo * row + passo / 2,
  };
}

export const PadraoDesbloqueioGrid: React.FC<PadraoDesbloqueioGridProps> = ({
  valor,
  onChange,
  readOnly = false,
  tamanho = 126,
}) => {
  const [arrastando, setArrastando] = useState(false);

  const adicionarPonto = (p: number) => {
    if (readOnly || !onChange) return;
    if (valor.includes(p)) return;
    onChange([...valor, p]);
  };

  const pontosSvg = valor.map((p) => coordsPonto(p, tamanho));

  return (
    <div className="inline-flex flex-col items-center gap-1.5 select-none">
      <div
        style={{ width: tamanho, height: tamanho }}
        className={`relative rounded-xl border ${
          readOnly
            ? 'border-slate-300 bg-white'
            : 'border-slate-300 bg-slate-50 shadow-inner'
        }`}
        onPointerUp={() => setArrastando(false)}
        onPointerLeave={() => setArrastando(false)}
      >
        <svg
          width={tamanho}
          height={tamanho}
          className="absolute inset-0 pointer-events-none"
        >
          {pontosSvg.length > 1 && (
            <polyline
              fill="none"
              stroke="#0284c7"
              strokeWidth={readOnly ? 2.5 : 3.2}
              strokeLinecap="round"
              strokeLinejoin="round"
              points={pontosSvg.map((pt) => `${pt.x},${pt.y}`).join(' ')}
            />
          )}
        </svg>

        <div className="grid grid-cols-3 grid-rows-3 w-full h-full relative z-10">
          {PONTOS.map((p) => {
            const ordem = valor.indexOf(p);
            const ativo = ordem !== -1;
            const ehInicio = ordem === 0;
            return (
              <button
                key={p}
                type="button"
                disabled={readOnly}
                onPointerDown={(e) => {
                  if (readOnly) return;
                  e.preventDefault();
                  setArrastando(true);
                  if (valor.includes(p)) {
                    onChange?.([p]);
                  } else {
                    adicionarPonto(p);
                  }
                }}
                onPointerEnter={() => {
                  if (arrastando) adicionarPonto(p);
                }}
                className={`flex items-center justify-center ${
                  readOnly ? 'cursor-default' : 'cursor-pointer'
                }`}
                title={readOnly ? undefined : `Ponto ${p}`}
              >
                <span
                  style={{
                    width: readOnly ? 13 : 18,
                    height: readOnly ? 13 : 18,
                  }}
                  className={`rounded-full flex items-center justify-center text-[9px] font-black transition-all ${
                    ativo
                      ? ehInicio
                        ? 'bg-emerald-600 text-white ring-3 ring-emerald-200'
                        : 'bg-sky-600 text-white ring-3 ring-sky-200'
                      : 'bg-slate-300 text-slate-600 hover:bg-sky-300'
                  }`}
                >
                  {ativo ? ordem + 1 : ''}
                </span>
              </button>
            );
          })}
        </div>
      </div>

      {!readOnly && (
        <div className="flex items-center gap-2 text-[11px]">
          <span className="font-mono font-bold text-slate-600">
            {valor.length > 0 ? `Seq: ${valor.join('→')}` : 'Clique ou arraste'}
          </span>
          {valor.length > 0 && (
            <button
              type="button"
              onClick={() => onChange?.([])}
              className="inline-flex items-center gap-0.5 text-red-600 hover:underline font-bold cursor-pointer"
            >
              <RotateCcw size={11} />
              <span>Limpar</span>
            </button>
          )}
        </div>
      )}
    </div>
  );
};
