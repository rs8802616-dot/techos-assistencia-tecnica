import React from 'react';
import { ArrowRight, Smartphone, Wrench } from 'lucide-react';
import { OrdemServico, StatusOrdemServico } from '../types';
import { formatarMoeda, formatarNumeroOs, isOsAtrasada, STATUS_OS_META } from '../utils/formatters';
import { obterDataLocalISO } from '../lib/dateUtils';

interface OsLateralPanelProps {
  ordens: OrdemServico[];
  onNovaOs: () => void;
  onEditarOs: (os: OrdemServico) => void;
  onMudarStatus: (osId: string, novoStatus: StatusOrdemServico) => void;
  onAbrirFinalizar: (os: OrdemServico) => void;
}

export const OsLateralPanel: React.FC<OsLateralPanelProps> = ({
  ordens,
  onEditarOs,
  onMudarStatus,
  onAbrirFinalizar,
}) => {
  const hoje = obterDataLocalISO();
  const ativas = ordens
    .filter((o) => o.status !== 'entregue' && o.status !== 'sem_conserto')
    .sort((a, b) => {
      if (a.status === 'pronto' && b.status !== 'pronto') return -1;
      if (b.status === 'pronto' && a.status !== 'pronto') return 1;
      return b.numero - a.numero;
    });

  return (
    <div className="bg-white border border-slate-300 rounded-[14px] shadow-[0_4px_16px_rgba(15,23,42,0.06)] flex flex-col h-full min-h-0 overflow-hidden">
      <div className="px-3.5 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2">
          <Wrench size={15} className="text-sky-600" />
          <span className="font-extrabold text-sm text-slate-900">OS na Bancada</span>
        </div>
        <span className="px-2 py-0.5 rounded-full bg-sky-100 text-sky-800 text-[11px] font-extrabold">
          {ativas.length} ativas
        </span>
      </div>

      <div className="flex-1 overflow-y-auto p-2.5 space-y-2 bg-slate-50/70">
        {ativas.length === 0 ? (
          <div className="text-center py-10 px-4 text-xs text-slate-500">
            Nenhuma Ordem de Serviço ativa no momento.
          </div>
        ) : (
          ativas.map((os) => {
            const meta = STATUS_OS_META[os.status];
            const atrasada = isOsAtrasada(os, hoje);
            return (
              <div
                key={os.id}
                onClick={() => onEditarOs(os)}
                className="bg-white border border-slate-200 hover:border-sky-400 rounded-xl p-2.5 space-y-1.5 cursor-pointer transition-all shadow-2xs"
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="font-black text-xs text-slate-900">
                    {formatarNumeroOs(os.numero)}
                  </span>
                  <div className="flex items-center gap-1">
                    {atrasada && (
                      <span className="px-1.5 py-0.5 rounded bg-red-600 text-white text-[10px] font-extrabold">
                        ATRASADA
                      </span>
                    )}
                    <span
                      style={{
                        background: meta.bg,
                        color: meta.cor,
                        border: `1px solid ${meta.borda}`,
                      }}
                      className="px-2 py-0.5 rounded-full text-[10px] font-extrabold"
                    >
                      {meta.labelCurto}
                    </span>
                  </div>
                </div>

                <div className="text-xs font-bold text-slate-800 truncate">{os.clienteNome}</div>
                <div className="text-[11px] text-slate-600 flex items-center gap-1 truncate">
                  <Smartphone size={11} className="shrink-0 text-slate-400" />
                  <span className="truncate">
                    {os.aparelho.marca} {os.aparelho.modelo}
                  </span>
                </div>

                <div className="pt-1 flex items-center justify-between gap-1 border-t border-slate-100">
                  <span className="text-xs font-black text-slate-900">
                    {formatarMoeda(os.valorTotal)}
                  </span>
                  {os.status === 'pronto' ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onAbrirFinalizar(os);
                      }}
                      className="px-2 py-1 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer"
                    >
                      Receber
                    </button>
                  ) : meta.proximoStatus && meta.proximoStatus !== 'entregue' ? (
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onMudarStatus(os.id, meta.proximoStatus!);
                      }}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 text-[11px] font-bold cursor-pointer"
                    >
                      <span>{meta.proximoLabel}</span>
                      <ArrowRight size={11} />
                    </button>
                  ) : null}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );
};
