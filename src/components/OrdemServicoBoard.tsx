import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  Camera,
  CheckCircle2,
  Columns3,
  LayoutGrid,
  MapPin,
  MessageCircle,
  Pencil,
  Printer,
  RotateCcw,
  Smartphone,
  Table2,
  Truck,
  UserCheck,
  Wallet,
  Wrench,
  X,
} from 'lucide-react';
import {
  ConfigAssistencia,
  OrdemServico,
  PrioridadeOS,
  StatusOrdemServico,
} from '../types';
import {
  calcularDiasParadoPronto,
  calcularTempoDecorridoAbertura,
  formatarMoeda,
  formatarNumeroOs,
  gerarLinkWhatsApp,
  isOsAtrasada,
  montarMensagemOsWhatsApp,
  ORDEM_STATUS_OS,
  PRIORIDADE_OS_META,
  STATUS_OS_META,
  TipoMensagemOsWhatsApp,
} from '../utils/formatters';
import { formatarDataIsoParaBr, obterDataLocalISO } from '../lib/dateUtils';
import { obterFotoCache } from '../lib/imageIndexedDB';

interface OrdemServicoBoardProps {
  ordens: OrdemServico[];
  config: ConfigAssistencia;
  busca: string;
  podeEditarOs: boolean;
  podeFinalizarOs: boolean;
  onNovaOs: () => void;
  onEditarOs: (os: OrdemServico) => void;
  onAbrirFotosOs?: (os: OrdemServico) => void;
  onMudarStatus: (osId: string, novoStatus: StatusOrdemServico) => void;
  onAbrirImprimir: (os: OrdemServico) => void;
  onAbrirFinalizar: (os: OrdemServico) => void;
  onAbrirRetornoGarantia?: (os: OrdemServico) => void;
}

type FiltroStatusTab = 'abertas' | 'todas' | 'atrasadas' | StatusOrdemServico;
type ModoVisualizacao = 'cards' | 'kanban' | 'tabela';

const COLUNAS_KANBAN: StatusOrdemServico[] = [
  'aguardando_analise',
  'em_orcamento',
  'aguardando_peca',
  'aprovado',
  'em_reparo',
  'pronto',
];

export const OrdemServicoBoard: React.FC<OrdemServicoBoardProps> = ({
  ordens,
  config,
  busca,
  podeEditarOs,
  podeFinalizarOs,
  onEditarOs,
  onAbrirFotosOs,
  onMudarStatus,
  onAbrirImprimir,
  onAbrirFinalizar,
  onAbrirRetornoGarantia,
}) => {
  const [modo, setModo] = useState<ModoVisualizacao>('cards');
  const [filtroStatus, setFiltroStatus] = useState<FiltroStatusTab>('abertas');
  const [filtroPrioridade, setFiltroPrioridade] = useState<'todas' | PrioridadeOS>('todas');
  const [dragOverStatus, setDragOverStatus] = useState<StatusOrdemServico | null>(null);
  const [fotoZoomSrc, setFotoZoomSrc] = useState<string | null>(null);
  const hoje = obterDataLocalISO();

  const contadores = useMemo(() => {
    const mapa: Record<StatusOrdemServico, number> = {
      aguardando_analise: 0,
      em_orcamento: 0,
      aguardando_peca: 0,
      aprovado: 0,
      em_reparo: 0,
      pronto: 0,
      entregue: 0,
      sem_conserto: 0,
    };
    let atrasadas = 0;
    let abertas = 0;
    for (const os of ordens) {
      mapa[os.status] = (mapa[os.status] || 0) + 1;
      if (os.status !== 'entregue' && os.status !== 'sem_conserto') {
        abertas++;
      }
      if (isOsAtrasada(os, hoje)) {
        atrasadas++;
      }
    }
    return { mapa, atrasadas, abertas };
  }, [ordens, hoje]);

  const ordensFiltradas = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return [...ordens]
      .filter((os) => {
        if (modo !== 'kanban') {
          if (filtroStatus === 'abertas') {
            if (os.status === 'entregue' || os.status === 'sem_conserto') return false;
          } else if (filtroStatus === 'atrasadas') {
            if (!isOsAtrasada(os, hoje)) return false;
          } else if (filtroStatus !== 'todas') {
            if (os.status !== filtroStatus) return false;
          }
        }

        if (filtroPrioridade !== 'todas' && os.prioridade !== filtroPrioridade) {
          return false;
        }

        if (!termo) return true;
        const campos = [
          formatarNumeroOs(os.numero),
          String(os.numero),
          os.clienteNome,
          os.clienteTelefone,
          os.aparelho.tipo,
          os.aparelho.marca,
          os.aparelho.modelo,
          os.aparelho.imeiOuSerie || '',
          os.defeitoRelatado,
          os.tecnicoNome || '',
        ]
          .join(' ')
          .toLowerCase();
        return campos.includes(termo);
      })
      .sort((a, b) => {
        const atrasoA = isOsAtrasada(a, hoje) ? 1 : 0;
        const atrasoB = isOsAtrasada(b, hoje) ? 1 : 0;
        if (atrasoA !== atrasoB) return atrasoB - atrasoA;
        return b.numero - a.numero;
      });
  }, [ordens, modo, filtroStatus, filtroPrioridade, busca, hoje]);

  const indicadoresLimpos: {
    chave: FiltroStatusTab;
    titulo: string;
    qtd: number;
    cor: string;
  }[] = [
    { chave: 'abertas', titulo: 'Abertas', qtd: contadores.abertas, cor: '#0284c7' },
    { chave: 'em_orcamento', titulo: 'Em Orçamento', qtd: contadores.mapa.em_orcamento, cor: '#d97706' },
    { chave: 'aguardando_peca', titulo: 'Aguard. Peça', qtd: contadores.mapa.aguardando_peca, cor: '#ea580c' },
    {
      chave: 'em_reparo',
      titulo: 'Em Bancada',
      qtd: contadores.mapa.em_reparo + contadores.mapa.aprovado,
      cor: '#6d28d9',
    },
    { chave: 'pronto', titulo: 'Prontas', qtd: contadores.mapa.pronto, cor: '#059669' },
  ];

  return (
    <div className="space-y-3">
      {/* Faixa enxuta de indicadores */}
      <div className="flex flex-wrap gap-2">
        {indicadoresLimpos.map((ind) => {
          const ativo = filtroStatus === ind.chave && modo !== 'kanban';
          return (
            <button
              key={ind.chave}
              type="button"
              onClick={() => {
                if (modo === 'kanban') setModo('cards');
                setFiltroStatus((prev) => (prev === ind.chave ? 'abertas' : ind.chave));
              }}
              className={`flex-1 min-w-[120px] rounded-xl px-3.5 py-2.5 text-left cursor-pointer transition-all border ${
                ativo
                  ? 'border-sky-500 bg-sky-50/50 ring-2 ring-sky-500/15'
                  : 'border-slate-200 bg-white hover:border-slate-300'
              }`}
            >
              <div className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wide text-slate-500 truncate">
                <span
                  className="w-2 h-2 rounded-full shrink-0"
                  style={{ backgroundColor: ind.cor }}
                />
                <span className="truncate">{ind.titulo}</span>
              </div>
              <div className="text-xl font-black leading-tight mt-0.5 text-slate-900">
                {ind.qtd}
              </div>
            </button>
          );
        })}

        {contadores.atrasadas > 0 && (
          <button
            type="button"
            onClick={() => {
              if (modo === 'kanban') setModo('cards');
              setFiltroStatus((prev) => (prev === 'atrasadas' ? 'abertas' : 'atrasadas'));
            }}
            className={`min-w-[120px] rounded-xl px-3.5 py-2.5 text-left cursor-pointer transition-all border ${
              filtroStatus === 'atrasadas'
                ? 'border-rose-500 bg-rose-50 ring-2 ring-rose-500/15'
                : 'border-rose-200 bg-rose-50/60 hover:border-rose-300'
            }`}
          >
            <div className="flex items-center gap-1.5 text-[10.5px] font-bold uppercase tracking-wide text-rose-700 truncate">
              <span className="w-2 h-2 rounded-full bg-rose-600 shrink-0" />
              <span>Atrasadas</span>
            </div>
            <div className="text-xl font-black leading-tight mt-0.5 text-rose-700">
              {contadores.atrasadas}
            </div>
          </button>
        )}
      </div>

      {/* Barra única compacta: Status + Prioridade + Alternador de Visualização */}
      <div className="bg-white border border-slate-200 rounded-xl px-3 py-2 flex flex-wrap items-center justify-between gap-2 shadow-2xs">
        <div className="flex flex-wrap items-center gap-2">
          {modo !== 'kanban' ? (
            <select
              value={filtroStatus}
              onChange={(e) => setFiltroStatus(e.target.value as FiltroStatusTab)}
              className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-bold text-slate-800 outline-none"
            >
              <option value="abertas">Status: Em Aberto ({contadores.abertas})</option>
              <option value="todas">Status: Todas ({ordens.length})</option>
              {contadores.atrasadas > 0 && (
                <option value="atrasadas">Atrasadas ({contadores.atrasadas})</option>
              )}
              {ORDEM_STATUS_OS.map((st) => (
                <option key={st} value={st}>
                  {STATUS_OS_META[st].label} ({contadores.mapa[st]})
                </option>
              ))}
            </select>
          ) : (
            <span className="text-xs font-bold text-slate-600 px-1">
              Arraste os cartões entre as colunas da bancada
            </span>
          )}

          <select
            value={filtroPrioridade}
            onChange={(e) => setFiltroPrioridade(e.target.value as 'todas' | PrioridadeOS)}
            className="px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-bold text-slate-700 outline-none"
          >
            <option value="todas">Prioridade: Todas</option>
            <option value="urgente">Urgente</option>
            <option value="alta">Alta</option>
            <option value="normal">Normal</option>
          </select>
        </div>

        <div className="inline-flex bg-slate-100 p-0.5 rounded-lg border border-slate-200">
          <button
            type="button"
            onClick={() => setModo('cards')}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-bold cursor-pointer ${
              modo === 'cards' ? 'bg-white text-sky-700 shadow-2xs' : 'text-slate-600'
            }`}
            title="Visualização em Cartões"
          >
            <LayoutGrid size={13} />
            <span>Cards</span>
          </button>
          <button
            type="button"
            onClick={() => setModo('kanban')}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-bold cursor-pointer ${
              modo === 'kanban' ? 'bg-white text-sky-700 shadow-2xs' : 'text-slate-600'
            }`}
            title="Quadro Kanban da Bancada"
          >
            <Columns3 size={13} />
            <span>Kanban</span>
          </button>
          <button
            type="button"
            onClick={() => setModo('tabela')}
            className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md text-xs font-bold cursor-pointer ${
              modo === 'tabela' ? 'bg-white text-sky-700 shadow-2xs' : 'text-slate-600'
            }`}
            title="Visualização em Lista Compacta"
          >
            <Table2 size={13} />
            <span>Lista</span>
          </button>
        </div>
      </div>

      {/* MODO KANBAN */}
      {modo === 'kanban' ? (
        <div className="kanban-grid">
          {COLUNAS_KANBAN.map((colStatus) => {
            const meta = STATUS_OS_META[colStatus];
            const listaCol = ordensFiltradas.filter((o) => o.status === colStatus);
            const isOver = dragOverStatus === colStatus;
            return (
              <div
                key={colStatus}
                className={`kanban-col ${isOver ? 'ring-2 ring-sky-500' : ''}`}
                onDragOver={(e) => {
                  if (!podeEditarOs) return;
                  e.preventDefault();
                  setDragOverStatus(colStatus);
                }}
                onDragLeave={() => setDragOverStatus(null)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragOverStatus(null);
                  if (!podeEditarOs) return;
                  const osId = e.dataTransfer.getData('text/plain');
                  if (osId) onMudarStatus(osId, colStatus);
                }}
              >
                <div
                  className="kanban-col-header"
                  style={{ backgroundColor: meta.bg, color: meta.cor }}
                >
                  <span>{meta.labelCurto}</span>
                  <span className="px-2 py-0.5 rounded-full bg-white/80 text-[11px] font-black">
                    {listaCol.length}
                  </span>
                </div>
                <div className="kanban-col-body">
                  {listaCol.length === 0 ? (
                    <div className="text-center py-8 text-[11px] text-slate-500 border border-dashed border-slate-300 rounded-xl bg-white/40">
                      Arraste uma OS aqui
                    </div>
                  ) : (
                    listaCol.map((os) => {
                      const atrasada = isOsAtrasada(os, hoje);
                      const prio = PRIORIDADE_OS_META[os.prioridade];
                      return (
                        <div
                          key={os.id}
                          draggable={podeEditarOs}
                          onDragStart={(e) => {
                            e.dataTransfer.setData('text/plain', os.id);
                          }}
                          onClick={() => onEditarOs(os)}
                          className="bg-white border border-slate-200 hover:border-sky-400 rounded-xl p-2.5 space-y-1.5 cursor-pointer shadow-2xs"
                        >
                          <div className="flex items-center justify-between gap-1">
                            <span className="font-black text-xs text-slate-900">
                              {formatarNumeroOs(os.numero)}
                            </span>
                            <div className="flex items-center gap-1">
                              {atrasada && (
                                <span className="px-1.5 py-0.5 rounded bg-red-600 text-white text-[9px] font-black">
                                  ATRASADA
                                </span>
                              )}
                              {os.prioridade !== 'normal' && (
                                <span
                                  style={{ background: prio.bg, color: prio.cor }}
                                  className="px-1.5 py-0.5 rounded text-[9px] font-black"
                                >
                                  {prio.label}
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="text-xs font-bold text-slate-800 truncate">
                            {os.clienteNome}
                          </div>
                          <div className="text-[11px] text-slate-600 truncate">
                            📱 {os.aparelho.marca} {os.aparelho.modelo}
                          </div>
                          {os.status === 'aguardando_peca' && os.pecaEncomendada?.descricao && (
                            <div className="text-[10px] text-orange-800 bg-orange-50 px-1.5 py-0.5 rounded truncate font-semibold">
                              📦 {os.pecaEncomendada.descricao}
                            </div>
                          )}

                          <div className="pt-1.5 border-t border-slate-100 flex items-center justify-between gap-1">
                            <span className="text-xs font-black text-slate-900">
                              {formatarMoeda(os.valorTotal)}
                            </span>
                            {os.status === 'pronto' && podeFinalizarOs ? (
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  onAbrirFinalizar(os);
                                }}
                                className="px-2 py-1 rounded bg-emerald-600 text-white text-[10px] font-bold cursor-pointer"
                              >
                                Receber
                              </button>
                            ) : (
                              podeEditarOs &&
                              meta.proximoStatus && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    onMudarStatus(os.id, meta.proximoStatus!);
                                  }}
                                  className="px-2 py-1 rounded bg-sky-50 text-sky-700 border border-sky-200 text-[10px] font-bold cursor-pointer"
                                >
                                  Avançar →
                                </button>
                              )
                            )}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              </div>
            );
          })}
        </div>
      ) : ordensFiltradas.length === 0 ? (
        <div className="vazio">
          Nenhuma Ordem de Serviço encontrada com os filtros atuais. Clique em <b>+ Nova OS</b> para abrir um atendimento.
        </div>
      ) : modo === 'tabela' ? (
        /* MODO LISTA / TABELA */
        <div className="os-tabela-wrap">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-slate-100 text-slate-700 border-b border-slate-200">
                <th className="py-2.5 px-3 font-extrabold">OS</th>
                <th className="py-2.5 px-3 font-extrabold">Status</th>
                <th className="py-2.5 px-3 font-extrabold">Cliente</th>
                <th className="py-2.5 px-3 font-extrabold">Aparelho</th>
                <th className="py-2.5 px-3 font-extrabold">Entrada / Prev.</th>
                <th className="py-2.5 px-3 font-extrabold text-right">Total</th>
                <th className="py-2.5 px-3 font-extrabold text-right">Ações</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200">
              {ordensFiltradas.map((os) => {
                const meta = STATUS_OS_META[os.status];
                const atrasada = isOsAtrasada(os, hoje);
                return (
                  <tr key={os.id} className="hover:bg-sky-50/40">
                    <td className="py-2.5 px-3 font-black text-slate-900 whitespace-nowrap">
                      {formatarNumeroOs(os.numero)}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      <span
                        style={{
                          background: meta.bg,
                          color: meta.cor,
                          border: `1px solid ${meta.borda}`,
                        }}
                        className="os-status-pill"
                      >
                        {meta.labelCurto}
                      </span>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-bold text-slate-900">{os.clienteNome}</div>
                      <div className="text-[11px] text-slate-500">{os.clienteTelefone}</div>
                    </td>
                    <td className="py-2.5 px-3">
                      <div className="font-semibold text-slate-800">
                        {os.aparelho.marca} {os.aparelho.modelo}
                      </div>
                      <div className="text-[11px] text-slate-500 truncate max-w-[220px]">
                        {os.defeitoRelatado}
                      </div>
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap text-[11px]">
                      <div>{calcularTempoDecorridoAbertura(os.dataAbertura, hoje)}</div>
                      {os.previsaoEntrega && (
                        <div className={atrasada ? 'text-red-600 font-bold' : 'text-slate-500'}>
                          Prev: {formatarDataIsoParaBr(os.previsaoEntrega)}
                        </div>
                      )}
                    </td>
                    <td className="py-2.5 px-3 text-right font-black text-slate-900 whitespace-nowrap">
                      {formatarMoeda(os.valorTotal)}
                    </td>
                    <td className="py-2.5 px-3 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => onEditarOs(os)}
                          className="px-2 py-1 rounded bg-slate-100 hover:bg-slate-200 font-bold cursor-pointer"
                        >
                          Editar
                        </button>
                        <button
                          type="button"
                          onClick={() => onAbrirImprimir(os)}
                          className="px-2 py-1 rounded bg-white border border-slate-300 font-bold cursor-pointer"
                        >
                          Imprimir
                        </button>
                        {podeFinalizarOs && os.status !== 'entregue' && os.status !== 'sem_conserto' && (
                          <button
                            type="button"
                            onClick={() => onAbrirFinalizar(os)}
                            className="px-2 py-1 rounded bg-emerald-600 text-white font-bold cursor-pointer"
                          >
                            Receber
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      ) : (
        /* MODO CARDS (Padrão) */
        <div className="grid grid-cols-1 xl:grid-cols-2 2xl:grid-cols-3 gap-3.5">
          {ordensFiltradas.map((os) => {
            const meta = STATUS_OS_META[os.status];
            const prio = PRIORIDADE_OS_META[os.prioridade];
            const atrasada = isOsAtrasada(os, hoje);
            const diasParadoPronto = calcularDiasParadoPronto(os, hoje);
            const tipoWhats: TipoMensagemOsWhatsApp =
              os.status === 'pronto'
                ? diasParadoPronto >= 7
                  ? 'lembrete_retirada'
                  : 'pronto'
                : os.status === 'entregue'
                  ? 'entrega'
                  : os.status === 'aguardando_peca'
                    ? 'aguardando_peca'
                    : os.status === 'em_orcamento'
                      ? 'orcamento'
                      : 'entrada';
            const linkWhats = gerarLinkWhatsApp(
              os.clienteTelefone,
              montarMensagemOsWhatsApp(tipoWhats, os, config)
            );
            const abrirFotos = () =>
              onAbrirFotosOs ? onAbrirFotosOs(os) : onEditarOs(os);

            return (
              <div
                key={os.id}
                className="os-card flex flex-col justify-between overflow-hidden"
                style={{ borderTop: `3px solid ${meta.cor}` }}
              >
                <div>
                  {/* Topo enxuto */}
                  <div className="px-3.5 py-2.5 bg-white border-b border-slate-100 flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-black text-sm text-slate-900">
                        {formatarNumeroOs(os.numero)}
                      </span>
                      <span
                        style={{
                          background: meta.bg,
                          color: meta.cor,
                          border: `1px solid ${meta.borda}`,
                        }}
                        className="os-status-pill"
                      >
                        {meta.labelCurto}
                      </span>
                      {atrasada ? (
                        <span className="inline-flex items-center gap-1 bg-rose-600 text-white px-2 py-0.5 rounded-full text-[10px] font-extrabold">
                          <AlertTriangle size={10} />
                          Atrasada
                        </span>
                      ) : diasParadoPronto >= 7 ? (
                        <span
                          className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-extrabold text-white ${
                            diasParadoPronto >= 30 ? 'bg-rose-600' : 'bg-amber-600'
                          }`}
                        >
                          Parado há {diasParadoPronto}d
                        </span>
                      ) : os.ehRetornoGarantia ? (
                        <span className="os-status-pill bg-purple-50 text-purple-800 border border-purple-200">
                          Garantia
                        </span>
                      ) : (
                        os.prioridade === 'urgente' && (
                          <span
                            style={{
                              background: prio.bg,
                              color: prio.cor,
                              border: `1px solid ${prio.borda}`,
                            }}
                            className="os-status-pill"
                          >
                            {prio.label}
                          </span>
                        )
                      )}
                    </div>

                    <span className="text-[11px] text-slate-500 font-semibold">
                      {calcularTempoDecorridoAbertura(os.dataAbertura, hoje)} • {os.horaAbertura}
                    </span>
                  </div>

                  {/* Corpo do Card */}
                  <div className="p-3.5 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-extrabold text-slate-900 text-sm flex items-center gap-1.5 truncate">
                          <UserCheck size={14} className="text-sky-600 shrink-0" />
                          <span className="truncate">{os.clienteNome}</span>
                        </div>
                        <div className="text-xs text-slate-500 font-medium">
                          {os.clienteTelefone || 'Sem telefone'}
                        </div>
                      </div>

                      <div className="text-right shrink-0">
                        <div className="text-base font-black text-slate-900">
                          {formatarMoeda(os.valorTotal)}
                        </div>
                        {os.pago ? (
                          <div className="inline-flex items-center justify-end gap-1 text-[11px] font-bold text-emerald-700">
                            <CheckCircle2 size={11} />
                            <span>Pago</span>
                          </div>
                        ) : (
                          os.sinalPago > 0 && (
                            <div className="text-[11px] font-bold text-amber-700">
                              Restante: {formatarMoeda(os.valorRestante)}
                            </div>
                          )
                        )}
                      </div>
                    </div>

                    <div className="bg-slate-50/90 border border-slate-200/70 rounded-xl p-3 space-y-1.5">
                      <div className="flex items-center justify-between gap-2 text-xs font-bold text-slate-800 flex-wrap">
                        <span className="inline-flex items-center gap-1.5">
                          <Smartphone size={14} className="text-slate-500 shrink-0" />
                          {os.aparelho.tipo} — {os.aparelho.marca} {os.aparelho.modelo}
                        </span>
                        <div className="flex items-center gap-1.5 flex-wrap">
                          {os.aparelho.localizacaoBancada && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-bold text-slate-700">
                              <MapPin size={10} className="text-sky-600" />
                              {os.aparelho.localizacaoBancada}
                            </span>
                          )}
                          {os.aparelho.imeiOuSerie && (
                            <span className="text-[11px] font-mono text-slate-500">
                              SN/IMEI: {os.aparelho.imeiOuSerie}
                            </span>
                          )}
                        </div>
                      </div>
                      <p className="text-xs text-slate-600 line-clamp-2">
                        <b>Defeito:</b> {os.defeitoRelatado || 'Não informado'}
                      </p>
                      {os.laudoTecnico && (
                        <p className="text-xs text-sky-900 line-clamp-1">
                          <b>Laudo:</b> {os.laudoTecnico}
                        </p>
                      )}
                      {os.status === 'aguardando_peca' && os.pecaEncomendada?.descricao && (
                        <div className="mt-1 px-2 py-1 rounded-lg bg-orange-50 border border-orange-200 text-[11px] font-bold text-orange-900 flex items-center gap-1.5">
                          <Truck size={12} className="shrink-0" />
                          <span>
                            Encomenda: {os.pecaEncomendada.descricao}
                            {os.pecaEncomendada.previsaoChegada
                              ? ` (Prev. ${formatarDataIsoParaBr(os.pecaEncomendada.previsaoChegada)})`
                              : ''}
                          </span>
                        </div>
                      )}

                      {os.fotosIds && os.fotosIds.length > 0 && (
                        <div className="pt-1.5 flex items-center gap-1.5 flex-wrap">
                          {os.fotosIds.slice(0, 3).map((fid) => {
                            const src = obterFotoCache(fid);
                            return src ? (
                              <img
                                key={fid}
                                src={src}
                                alt="Foto aparelho"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setFotoZoomSrc(src);
                                }}
                                className="w-12 h-12 rounded-lg object-cover border border-slate-200 cursor-pointer hover:opacity-90 transition-opacity"
                                title="Clique para ampliar foto"
                              />
                            ) : (
                              <div
                                key={fid}
                                onClick={abrirFotos}
                                className="w-12 h-12 rounded-lg border border-slate-200 bg-white flex items-center justify-center text-slate-400 cursor-pointer"
                              >
                                <Camera size={14} />
                              </div>
                            );
                          })}
                          <button
                            type="button"
                            onClick={abrirFotos}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:border-sky-300 hover:text-sky-700 text-[11px] font-bold text-slate-600 cursor-pointer"
                            title="Gerenciar ou anexar mais fotos"
                          >
                            <Camera size={12} />
                            <span>
                              {os.fotosIds.length} {os.fotosIds.length === 1 ? 'foto' : 'fotos'} • +
                            </span>
                          </button>
                        </div>
                      )}
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-slate-500">
                      <span className="inline-flex items-center gap-1 font-semibold">
                        <Wrench size={12} className="text-slate-400" />
                        Técnico: <b className="text-slate-700">{os.tecnicoNome || 'Não atribuído'}</b>
                      </span>
                      {os.previsaoEntrega && (
                        <span
                          className={`inline-flex items-center gap-1 font-bold ${
                            atrasada ? 'text-rose-600' : 'text-slate-500'
                          }`}
                        >
                          <CalendarClock size={12} />
                          Previsão: {formatarDataIsoParaBr(os.previsaoEntrega)}
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Rodapé Simplificado: 2 botões principais + ícones compactos */}
                <div className="px-3.5 py-2 bg-slate-50/70 border-t border-slate-100 flex items-center justify-between gap-2">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onEditarOs(os)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-800 text-xs font-bold cursor-pointer"
                    >
                      <Pencil size={13} />
                      <span>Abrir</span>
                    </button>

                    {(!os.fotosIds || os.fotosIds.length === 0) && (
                      <button
                        type="button"
                        onClick={abrirFotos}
                        className="p-1.5 rounded-lg bg-white border border-slate-200 hover:border-sky-300 hover:text-sky-700 text-slate-600 cursor-pointer"
                        title="Adicionar fotos do aparelho"
                      >
                        <Camera size={14} />
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => onAbrirImprimir(os)}
                      className="p-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 cursor-pointer"
                      title="Imprimir OS (A4 ou Térmica)"
                    >
                      <Printer size={14} />
                    </button>

                    {linkWhats && (
                      <a
                        href={linkWhats}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="p-1.5 rounded-lg bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 text-emerald-700"
                        title="Enviar WhatsApp para cliente"
                      >
                        <MessageCircle size={14} />
                      </a>
                    )}

                    {os.status === 'entregue' && !os.ehRetornoGarantia && onAbrirRetornoGarantia && (
                      <button
                        type="button"
                        onClick={() => onAbrirRetornoGarantia(os)}
                        className="p-1.5 rounded-lg bg-purple-50 border border-purple-200 hover:bg-purple-100 text-purple-700 cursor-pointer"
                        title="Abrir OS de Retorno em Garantia"
                      >
                        <RotateCcw size={14} />
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-1.5">
                    {os.status === 'pronto' && podeFinalizarOs ? (
                      <button
                        type="button"
                        onClick={() => onAbrirFinalizar(os)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer shadow-xs"
                      >
                        <Wallet size={13} />
                        <span>Finalizar</span>
                      </button>
                    ) : podeEditarOs && meta.proximoStatus && meta.proximoStatus !== 'entregue' ? (
                      <button
                        type="button"
                        onClick={() => onMudarStatus(os.id, meta.proximoStatus!)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold cursor-pointer"
                      >
                        <span>{meta.proximoLabel}</span>
                        <ArrowRight size={13} />
                      </button>
                    ) : (
                      podeFinalizarOs &&
                      os.status !== 'entregue' &&
                      os.status !== 'sem_conserto' && (
                        <button
                          type="button"
                          onClick={() => onAbrirFinalizar(os)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer shadow-xs"
                        >
                          <Wallet size={13} />
                          <span>Finalizar</span>
                        </button>
                      )
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {fotoZoomSrc && (
        <div
          className="fixed inset-0 z-[10050] bg-black/85 flex items-center justify-center p-4"
          onClick={() => setFotoZoomSrc(null)}
        >
          <button
            type="button"
            onClick={() => setFotoZoomSrc(null)}
            className="fixed top-4 right-4 w-9 h-9 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
            title="Fechar visualização"
          >
            <X size={18} />
          </button>
          <img
            src={fotoZoomSrc}
            alt="Foto ampliada do aparelho"
            onClick={(e) => e.stopPropagation()}
            className="max-w-full max-h-[90vh] rounded-xl shadow-2xl"
          />
        </div>
      )}
    </div>
  );
};
