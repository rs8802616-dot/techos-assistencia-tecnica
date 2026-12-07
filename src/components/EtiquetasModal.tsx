import React, { useState } from 'react';
import { Printer, Tag, X } from 'lucide-react';
import { ConfigAssistencia, ItemEstoque, OrdemServico } from '../types';
import { formatarMoeda, formatarNumeroOs } from '../utils/formatters';
import { formatarDataIsoParaBr } from '../lib/dateUtils';
import { imprimirDocumentoA4 } from '../utils/impressaoTermica';
import { useVoltarHierarquico } from '../hooks/useVoltarHierarquico';

interface EtiquetasModalProps {
  visivel: boolean;
  estoque: ItemEstoque[];
  ordens: OrdemServico[];
  config: ConfigAssistencia;
  onFechar: () => void;
}

export const EtiquetasModal: React.FC<EtiquetasModalProps> = ({
  visivel,
  estoque,
  ordens,
  config,
  onFechar,
}) => {
  const [modo, setModo] = useState<'os' | 'pecas'>('os');
  const [selecionadasOs, setSelecionadasOs] = useState<string[]>([]);
  const [selecionadasPecas, setSelecionadasPecas] = useState<string[]>([]);

  useVoltarHierarquico(visivel, onFechar);

  if (!visivel) return null;

  const ordensAbertas = ordens.filter((o) => o.status !== 'entregue' && o.status !== 'sem_conserto');
  const itensFisicos = estoque.filter((e) => !e.estoqueIlimitado && e.ativo !== false);

  const listaOsImprimir =
    selecionadasOs.length > 0
      ? ordensAbertas.filter((o) => selecionadasOs.includes(o.id))
      : ordensAbertas.slice(0, 6);

  const listaPecasImprimir =
    selecionadasPecas.length > 0
      ? itensFisicos.filter((p) => selecionadasPecas.includes(p.id))
      : itensFisicos.slice(0, 6);

  return (
    <div className="modal-overlay" onClick={onFechar}>
      <div className="modal-container max-w-4xl space-y-3" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-slate-200 pb-2">
          <div className="flex items-center gap-2">
            <Tag size={18} className="text-sky-600" />
            <h3 className="font-black text-base text-slate-900">
              Impressão de Etiquetas (Bancada / Peças)
            </h3>
          </div>
          <button type="button" onClick={onFechar} className="btn-fechar-modal">
            <X size={16} />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex gap-1.5">
            <button
              type="button"
              onClick={() => setModo('os')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                modo === 'os' ? 'bg-sky-600 text-white' : 'bg-slate-100 text-slate-700'
              }`}
            >
              📱 Etiquetas de Aparelho (OS)
            </button>
            <button
              type="button"
              onClick={() => setModo('pecas')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                modo === 'pecas' ? 'bg-sky-600 text-white' : 'bg-slate-100 text-slate-700'
              }`}
            >
              📦 Etiquetas de Peças / Gavetas
            </button>
          </div>

          <button
            type="button"
            onClick={() =>
              imprimirDocumentoA4(
                'area-etiquetas-imprimir',
                modo === 'os' ? 'Etiquetas_OS' : 'Etiquetas_Pecas'
              )
            }
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-extrabold cursor-pointer"
          >
            <Printer size={14} />
            <span>Imprimir Selecionadas</span>
          </button>
        </div>

        {/* Seleção rápida */}
        <div className="max-h-36 overflow-y-auto border border-slate-200 rounded-xl p-2 bg-slate-50 flex flex-wrap gap-1.5">
          {modo === 'os'
            ? ordensAbertas.map((o) => {
                const mar = selecionadasOs.includes(o.id);
                return (
                  <button
                    key={o.id}
                    type="button"
                    onClick={() =>
                      setSelecionadasOs((prev) =>
                        mar ? prev.filter((x) => x !== o.id) : [...prev, o.id]
                      )
                    }
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold border cursor-pointer ${
                      mar ? 'bg-sky-600 text-white border-sky-600' : 'bg-white text-slate-700 border-slate-300'
                    }`}
                  >
                    {formatarNumeroOs(o.numero)} • {o.clienteNome}
                  </button>
                );
              })
            : itensFisicos.map((p) => {
                const mar = selecionadasPecas.includes(p.id);
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() =>
                      setSelecionadasPecas((prev) =>
                        mar ? prev.filter((x) => x !== p.id) : [...prev, p.id]
                      )
                    }
                    className={`px-2.5 py-1 rounded-lg text-xs font-bold border cursor-pointer ${
                      mar ? 'bg-sky-600 text-white border-sky-600' : 'bg-white text-slate-700 border-slate-300'
                    }`}
                  >
                    {p.codigo} • {p.nome}
                  </button>
                );
              })}
        </div>

        {/* Área de Impressão */}
        <div id="area-etiquetas-imprimir" className="grid-etiquetas-impressao">
          {modo === 'os'
            ? listaOsImprimir.map((os) => (
                <div key={os.id} className="etiqueta-prateleira-card text-left space-y-1">
                  <div className="flex justify-between items-center border-b border-slate-300 pb-0.5 text-[10px] font-bold">
                    <span>{config.nome}</span>
                    <span>{formatarDataIsoParaBr(os.dataAbertura)}</span>
                  </div>
                  <div className="text-base font-black text-center">
                    {formatarNumeroOs(os.numero)}
                  </div>
                  <div className="text-xs font-bold truncate">{os.clienteNome}</div>
                  <div className="text-[11px] truncate">
                    {os.aparelho.marca} {os.aparelho.modelo}
                  </div>
                  <div className="text-[10px] text-slate-700 truncate">
                    Def: {os.defeitoRelatado}
                  </div>
                  {os.aparelho.senhaDesbloqueio && (
                    <div className="text-[10px] font-bold">
                      Senha: {os.aparelho.senhaDesbloqueio}
                    </div>
                  )}
                </div>
              ))
            : listaPecasImprimir.map((p) => (
                <div key={p.id} className="etiqueta-prateleira-card space-y-1">
                  <div className="text-[10px] font-bold uppercase text-slate-600 border-b border-slate-300 pb-0.5">
                    {p.localizacao || p.categoria}
                  </div>
                  <div className="text-xs font-extrabold leading-tight">{p.nome}</div>
                  {p.modeloCompativel && (
                    <div className="text-[10px] text-slate-600">{p.modeloCompativel}</div>
                  )}
                  <div className="text-lg font-black">{formatarMoeda(p.precoVenda)}</div>
                  <div className="text-[10px] font-mono text-slate-700">COD: {p.codigo}</div>
                </div>
              ))}
        </div>
      </div>
    </div>
  );
};
