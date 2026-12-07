import React from 'react';
import { AlertTriangle, Bell, CheckCircle2, Package, Truck, X } from 'lucide-react';
import { ItemEstoque, OrdemServico } from '../types';
import {
  calcularDiasParadoPronto,
  formatarNumeroOs,
  isOsAtrasada,
} from '../utils/formatters';
import { formatarDataIsoParaBr, obterDataLocalISO } from '../lib/dateUtils';
import { useVoltarHierarquico } from '../hooks/useVoltarHierarquico';

interface CentroNotificacoesModalProps {
  visivel: boolean;
  ordens: OrdemServico[];
  estoque: ItemEstoque[];
  onFechar: () => void;
  onAbrirOs: (os: OrdemServico) => void;
  onAbrirItemEstoque: (item: ItemEstoque) => void;
}

export const CentroNotificacoesModal: React.FC<CentroNotificacoesModalProps> = ({
  visivel,
  ordens,
  estoque,
  onFechar,
  onAbrirOs,
  onAbrirItemEstoque,
}) => {
  useVoltarHierarquico(visivel, onFechar);

  if (!visivel) return null;

  const hoje = obterDataLocalISO();
  const osAtrasadas = ordens.filter((o) => isOsAtrasada(o, hoje));
  const osVencemHoje = ordens.filter(
    (o) =>
      o.previsaoEntrega === hoje &&
      o.status !== 'entregue' &&
      o.status !== 'sem_conserto' &&
      o.status !== 'pronto'
  );
  const osProntas = ordens.filter((o) => o.status === 'pronto');
  const osAguardandoPeca = ordens.filter((o) => o.status === 'aguardando_peca');
  const pecasBaixas = estoque.filter(
    (e) => e.ativo !== false && !e.estoqueIlimitado && e.quantidade <= e.estoqueMinimo
  );

  return (
    <div className="modal-overlay" onClick={onFechar}>
      <div className="modal-container max-w-2xl space-y-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
          <div className="flex items-center gap-2">
            <Bell className="text-amber-600" size={20} />
            <h3 className="font-black text-base text-slate-900">Alertas da Assistência Técnica</h3>
          </div>
          <button type="button" onClick={onFechar} className="btn-fechar-modal">
            <X size={16} />
          </button>
        </div>

        {/* OS Atrasadas / Hoje */}
        <div className="space-y-2">
          <div className="text-xs font-extrabold uppercase text-red-700 flex items-center gap-1.5">
            <AlertTriangle size={14} />
            <span>OS Atrasadas ou Previsão Hoje ({osAtrasadas.length + osVencemHoje.length})</span>
          </div>
          {osAtrasadas.length + osVencemHoje.length === 0 ? (
            <p className="text-xs text-slate-500 p-2.5 bg-slate-50 rounded-lg">
              Nenhuma OS atrasada no momento.
            </p>
          ) : (
            <div className="space-y-1.5">
              {[...osAtrasadas, ...osVencemHoje].map((os) => (
                <div
                  key={os.id}
                  onClick={() => {
                    onFechar();
                    onAbrirOs(os);
                  }}
                  className="p-2.5 rounded-xl border border-red-200 bg-red-50/70 flex items-center justify-between gap-2 text-xs cursor-pointer hover:bg-red-100/70"
                >
                  <div>
                    <div className="font-black text-red-900">
                      {formatarNumeroOs(os.numero)} — {os.clienteNome}
                    </div>
                    <div className="text-red-700">
                      {os.aparelho.marca} {os.aparelho.modelo} • Previsão:{' '}
                      {formatarDataIsoParaBr(os.previsaoEntrega)}
                    </div>
                  </div>
                  <span className="px-2 py-0.5 rounded bg-red-600 text-white font-bold text-[11px]">
                    {isOsAtrasada(os, hoje) ? 'ATRASADA' : 'HOJE'}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* OS Prontas */}
        <div className="space-y-2">
          <div className="text-xs font-extrabold uppercase text-emerald-700 flex items-center gap-1.5">
            <CheckCircle2 size={14} />
            <span>Aparelhos Prontos Aguardando Retirada ({osProntas.length})</span>
          </div>
          {osProntas.length === 0 ? (
            <p className="text-xs text-slate-500 p-2.5 bg-slate-50 rounded-lg">
              Nenhuma OS aguardando retirada.
            </p>
          ) : (
            <div className="space-y-1.5">
              {osProntas.map((os) => {
                const diasParado = calcularDiasParadoPronto(os, hoje);
                return (
                  <div
                    key={os.id}
                    onClick={() => {
                      onFechar();
                      onAbrirOs(os);
                    }}
                    className={`p-2.5 rounded-xl border flex items-center justify-between gap-2 text-xs cursor-pointer ${
                      diasParado >= 7
                        ? 'border-amber-200 bg-amber-50'
                        : 'border-emerald-200 bg-emerald-50'
                    }`}
                  >
                    <div>
                      <div className="font-black text-slate-900 flex items-center gap-1.5">
                        <span>
                          {formatarNumeroOs(os.numero)} — {os.clienteNome}
                        </span>
                        {diasParado >= 1 && (
                          <span
                            className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                              diasParado >= 7
                                ? 'bg-amber-600 text-white'
                                : 'bg-emerald-200 text-emerald-900'
                            }`}
                          >
                            Parado há {diasParado}d
                          </span>
                        )}
                      </div>
                      <div className="text-slate-700">
                        {os.aparelho.marca} {os.aparelho.modelo} • Tel: {os.clienteTelefone}
                      </div>
                    </div>
                    <span className="font-bold text-emerald-800">Abrir</span>
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Peças Encomendadas */}
        <div className="space-y-2">
          <div className="text-xs font-extrabold uppercase text-orange-700 flex items-center gap-1.5">
            <Truck size={14} />
            <span>Peças Encomendadas / Aguardando Chegada ({osAguardandoPeca.length})</span>
          </div>
          {osAguardandoPeca.length === 0 ? (
            <p className="text-xs text-slate-500 p-2.5 bg-slate-50 rounded-lg">
              Nenhuma OS aguardando peça no momento.
            </p>
          ) : (
            <div className="space-y-1.5">
              {osAguardandoPeca.map((os) => (
                <div
                  key={os.id}
                  onClick={() => {
                    onFechar();
                    onAbrirOs(os);
                  }}
                  className="p-2.5 rounded-xl border border-orange-200 bg-orange-50/70 flex items-center justify-between gap-2 text-xs cursor-pointer"
                >
                  <div>
                    <div className="font-black text-orange-950">
                      {formatarNumeroOs(os.numero)} — {os.pecaEncomendada?.descricao || 'Peça pendente'}
                    </div>
                    <div className="text-orange-800">
                      {os.clienteNome} • {os.aparelho.marca} {os.aparelho.modelo}
                      {os.pecaEncomendada?.previsaoChegada
                        ? ` • Prev: ${formatarDataIsoParaBr(os.pecaEncomendada.previsaoChegada)}`
                        : ''}
                    </div>
                  </div>
                  <span className="font-bold text-orange-800 shrink-0">Abrir</span>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Peças com Estoque Baixo */}
        <div className="space-y-2">
          <div className="text-xs font-extrabold uppercase text-amber-700 flex items-center gap-1.5">
            <Package size={14} />
            <span>Peças & Acessórios em Reposição ({pecasBaixas.length})</span>
          </div>
          {pecasBaixas.length === 0 ? (
            <p className="text-xs text-slate-500 p-2.5 bg-slate-50 rounded-lg">
              Todo o estoque está acima do nível mínimo.
            </p>
          ) : (
            <div className="space-y-1.5">
              {pecasBaixas.map((it) => (
                <div
                  key={it.id}
                  onClick={() => {
                    onFechar();
                    onAbrirItemEstoque(it);
                  }}
                  className="p-2.5 rounded-xl border border-amber-200 bg-amber-50 flex items-center justify-between gap-2 text-xs cursor-pointer"
                >
                  <div>
                    <div className="font-bold text-slate-900">
                      {it.nome} <span className="font-mono text-slate-500">[{it.codigo}]</span>
                    </div>
                    <div className="text-slate-600">{it.modeloCompativel || it.categoria}</div>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded font-black text-[11px] ${
                      it.quantidade <= 0
                        ? 'bg-red-600 text-white'
                        : 'bg-amber-200 text-amber-900'
                    }`}
                  >
                    {it.quantidade} un (Mín: {it.estoqueMinimo})
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
