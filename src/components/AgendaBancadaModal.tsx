import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CalendarClock,
  CheckCircle2,
  MapPin,
  MessageCircle,
  PackageCheck,
  Truck,
  Wallet,
  X,
} from 'lucide-react';
import { ConfigAssistencia, OrdemServico } from '../types';
import {
  calcularDiasParadoPronto,
  formatarMoeda,
  formatarNumeroOs,
  gerarLinkWhatsApp,
  isOsAtrasada,
  montarMensagemOsWhatsApp,
} from '../utils/formatters';
import {
  adicionarDiasIso,
  formatarDataIsoParaBr,
  obterDataLocalISO,
} from '../lib/dateUtils';
import { useVoltarHierarquico } from '../hooks/useVoltarHierarquico';

interface AgendaBancadaModalProps {
  visivel: boolean;
  ordens: OrdemServico[];
  config: ConfigAssistencia;
  onFechar: () => void;
  onAbrirOs: (os: OrdemServico) => void;
  onPecaChegou: (os: OrdemServico) => void;
  onAbrirFinalizar: (os: OrdemServico) => void;
}

type AbaAgenda = 'entregas' | 'pecas' | 'prontos';

export const AgendaBancadaModal: React.FC<AgendaBancadaModalProps> = ({
  visivel,
  ordens,
  config,
  onFechar,
  onAbrirOs,
  onPecaChegou,
  onAbrirFinalizar,
}) => {
  const [aba, setAba] = useState<AbaAgenda>('entregas');
  const hoje = obterDataLocalISO();
  const limite7Dias = adicionarDiasIso(hoje, 7);

  useVoltarHierarquico(visivel, onFechar);

  const dados = useMemo(() => {
    const abertas = ordens.filter(
      (o) => o.status !== 'entregue' && o.status !== 'sem_conserto'
    );

    const atrasadas = abertas
      .filter((o) => isOsAtrasada(o, hoje))
      .sort((a, b) => (a.previsaoEntrega || '').localeCompare(b.previsaoEntrega || ''));

    const previstasHoje = abertas.filter(
      (o) => o.status !== 'pronto' && o.previsaoEntrega === hoje
    );

    const proximos7Dias = abertas
      .filter(
        (o) =>
          o.status !== 'pronto' &&
          o.previsaoEntrega &&
          o.previsaoEntrega > hoje &&
          o.previsaoEntrega <= limite7Dias
      )
      .sort((a, b) => (a.previsaoEntrega || '').localeCompare(b.previsaoEntrega || ''));

    const aguardandoPeca = ordens
      .filter((o) => o.status === 'aguardando_peca')
      .sort((a, b) =>
        (a.pecaEncomendada?.previsaoChegada || '9999-12-31').localeCompare(
          b.pecaEncomendada?.previsaoChegada || '9999-12-31'
        )
      );

    const prontos = ordens
      .filter((o) => o.status === 'pronto')
      .map((os) => ({ os, diasParado: calcularDiasParadoPronto(os, hoje) }))
      .sort((a, b) => b.diasParado - a.diasParado);

    return { atrasadas, previstasHoje, proximos7Dias, aguardandoPeca, prontos };
  }, [ordens, hoje, limite7Dias]);

  if (!visivel) return null;

  return (
    <div className="modal-overlay" onClick={onFechar}>
      <div
        className="bg-white rounded-2xl w-full max-w-3xl max-h-[90vh] flex flex-col overflow-hidden shadow-2xl border border-slate-300"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-slate-900 text-white px-4 py-3 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2">
            <CalendarClock size={18} className="text-sky-400" />
            <h3 className="font-black text-base m-0">
              Agenda da Bancada, Peças & Retiradas
            </h3>
          </div>
          <button
            type="button"
            onClick={onFechar}
            className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center text-white cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        <div className="bg-slate-100 border-b border-slate-200 px-3 py-2 flex flex-wrap gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => setAba('entregas')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
              aba === 'entregas'
                ? 'bg-sky-600 text-white'
                : 'bg-white text-slate-700 border border-slate-200'
            }`}
          >
            Entregas ({dados.atrasadas.length + dados.previstasHoje.length + dados.proximos7Dias.length})
          </button>
          <button
            type="button"
            onClick={() => setAba('pecas')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
              aba === 'pecas'
                ? 'bg-orange-600 text-white'
                : 'bg-white text-slate-700 border border-slate-200'
            }`}
          >
            Peças Encomendadas ({dados.aguardandoPeca.length})
          </button>
          <button
            type="button"
            onClick={() => setAba('prontos')}
            className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
              aba === 'prontos'
                ? 'bg-emerald-600 text-white'
                : 'bg-white text-slate-700 border border-slate-200'
            }`}
          >
            Prontos p/ Retirada ({dados.prontos.length})
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-4">
          {aba === 'entregas' && (
            <div className="space-y-4">
              {dados.atrasadas.length + dados.previstasHoje.length + dados.proximos7Dias.length ===
              0 ? (
                <div className="vazio">
                  Nenhuma entrega atrasada ou prevista para os próximos 7 dias.
                </div>
              ) : (
                <>
                  {[
                    {
                      titulo: 'Atrasadas',
                      lista: dados.atrasadas,
                      corClasse: 'border-rose-200 bg-rose-50/70',
                      badgeClasse: 'bg-rose-600 text-white',
                    },
                    {
                      titulo: 'Previstas para Hoje',
                      lista: dados.previstasHoje,
                      corClasse: 'border-amber-200 bg-amber-50/70',
                      badgeClasse: 'bg-amber-600 text-white',
                    },
                    {
                      titulo: 'Próximos 7 Dias',
                      lista: dados.proximos7Dias,
                      corClasse: 'border-slate-200 bg-slate-50',
                      badgeClasse: 'bg-sky-600 text-white',
                    },
                  ]
                    .filter((g) => g.lista.length > 0)
                    .map((grupo) => (
                      <div key={grupo.titulo} className="space-y-2">
                        <div className="text-xs font-extrabold uppercase text-slate-700 flex items-center gap-1.5">
                          <AlertTriangle size={13} className="text-amber-600" />
                          <span>
                            {grupo.titulo} ({grupo.lista.length})
                          </span>
                        </div>
                        {grupo.lista.map((os) => {
                          const linkWpp = gerarLinkWhatsApp(
                            os.clienteTelefone,
                            montarMensagemOsWhatsApp(
                              os.status === 'aguardando_peca' ? 'aguardando_peca' : 'orcamento',
                              os,
                              config
                            )
                          );
                          return (
                            <div
                              key={os.id}
                              className={`p-3 rounded-xl border ${grupo.corClasse} flex flex-wrap items-center justify-between gap-2 text-xs`}
                            >
                              <div className="min-w-0">
                                <div className="font-black text-slate-900 flex items-center gap-1.5 flex-wrap">
                                  <span>{formatarNumeroOs(os.numero)}</span>
                                  <span
                                    className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${grupo.badgeClasse}`}
                                  >
                                    Prev. {formatarDataIsoParaBr(os.previsaoEntrega)}
                                  </span>
                                  {os.aparelho.localizacaoBancada && (
                                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-white border border-slate-200 text-[10px] text-slate-700 font-bold">
                                      <MapPin size={10} />
                                      {os.aparelho.localizacaoBancada}
                                    </span>
                                  )}
                                </div>
                                <div className="font-bold text-slate-800 mt-0.5">
                                  {os.clienteNome} • {os.aparelho.marca} {os.aparelho.modelo}
                                </div>
                                <div className="text-slate-600 truncate">
                                  {os.defeitoRelatado}
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                {linkWpp && (
                                  <a
                                    href={linkWpp}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="px-2.5 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700 font-bold inline-flex items-center gap-1 no-underline"
                                  >
                                    <MessageCircle size={12} />
                                    <span>WhatsApp</span>
                                  </a>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    onFechar();
                                    onAbrirOs(os);
                                  }}
                                  className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 font-bold text-slate-800 cursor-pointer"
                                >
                                  Abrir OS
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    ))}
                </>
              )}
            </div>
          )}

          {aba === 'pecas' && (
            <div className="space-y-2.5">
              {dados.aguardandoPeca.length === 0 ? (
                <div className="vazio">
                  Nenhuma Ordem de Serviço aguardando chegada de peça no momento.
                </div>
              ) : (
                dados.aguardandoPeca.map((os) => {
                  const prev = os.pecaEncomendada?.previsaoChegada;
                  const atrasadaPeca = Boolean(prev && prev < hoje);
                  const linkWpp = gerarLinkWhatsApp(
                    os.clienteTelefone,
                    montarMensagemOsWhatsApp('aguardando_peca', os, config)
                  );
                  return (
                    <div
                      key={os.id}
                      className="p-3 rounded-xl border border-orange-200 bg-orange-50/50 flex flex-wrap items-center justify-between gap-2.5 text-xs"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="font-black text-slate-900 flex items-center gap-1.5 flex-wrap">
                          <span>{formatarNumeroOs(os.numero)}</span>
                          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-orange-100 text-orange-900 text-[10px] font-bold">
                            <Truck size={11} />
                            {os.pecaEncomendada?.descricao || 'Peça encomendada'}
                          </span>
                          {atrasadaPeca && (
                            <span className="px-2 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-bold">
                              Chegada atrasada
                            </span>
                          )}
                        </div>
                        <div className="text-slate-700 font-semibold">
                          {os.clienteNome} • {os.aparelho.marca} {os.aparelho.modelo}
                        </div>
                        <div className="text-[11px] text-slate-500">
                          {os.pecaEncomendada?.fornecedor
                            ? `Fornecedor: ${os.pecaEncomendada.fornecedor} • `
                            : ''}
                          Previsão:{' '}
                          {prev ? formatarDataIsoParaBr(prev) : 'Não informada'}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {linkWpp && (
                          <a
                            href={linkWpp}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="p-1.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-700"
                            title="Avisar cliente no WhatsApp"
                          >
                            <MessageCircle size={14} />
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            onFechar();
                            onAbrirOs(os);
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 font-bold text-slate-700 cursor-pointer"
                        >
                          Abrir
                        </button>
                        <button
                          type="button"
                          onClick={() => onPecaChegou(os)}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold cursor-pointer"
                        >
                          <PackageCheck size={13} />
                          <span>Peça Chegou → Em Reparo</span>
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}

          {aba === 'prontos' && (
            <div className="space-y-2.5">
              {dados.prontos.length === 0 ? (
                <div className="vazio">Nenhum aparelho pronto aguardando retirada.</div>
              ) : (
                dados.prontos.map(({ os, diasParado }) => {
                  const riscoAbandono = diasParado >= 30;
                  const alertaDemora = diasParado >= 7;
                  const linkLembrete = gerarLinkWhatsApp(
                    os.clienteTelefone,
                    montarMensagemOsWhatsApp('lembrete_retirada', os, config)
                  );

                  return (
                    <div
                      key={os.id}
                      className={`p-3 rounded-xl border flex flex-wrap items-center justify-between gap-2.5 text-xs ${
                        riscoAbandono
                          ? 'border-rose-300 bg-rose-50/70'
                          : alertaDemora
                            ? 'border-amber-200 bg-amber-50/60'
                            : 'border-emerald-200 bg-emerald-50/50'
                      }`}
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="font-black text-slate-900 flex items-center gap-1.5 flex-wrap">
                          <CheckCircle2 size={14} className="text-emerald-600" />
                          <span>{formatarNumeroOs(os.numero)}</span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold ${
                              riscoAbandono
                                ? 'bg-rose-600 text-white'
                                : alertaDemora
                                  ? 'bg-amber-600 text-white'
                                  : 'bg-emerald-100 text-emerald-800'
                            }`}
                          >
                            {riscoAbandono
                              ? `Parado há ${diasParado}d (Risco Abandono)`
                              : diasParado === 0
                                ? 'Pronto hoje'
                                : `Parado há ${diasParado}d`}
                          </span>
                          {os.aparelho.localizacaoBancada && (
                            <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-bold text-slate-700">
                              <MapPin size={10} />
                              {os.aparelho.localizacaoBancada}
                            </span>
                          )}
                        </div>
                        <div className="text-slate-800 font-bold">
                          {os.clienteNome} • {os.aparelho.marca} {os.aparelho.modelo}
                        </div>
                        <div className="text-slate-600">
                          Restante: <b>{formatarMoeda(os.valorRestante)}</b> • Tel:{' '}
                          {os.clienteTelefone || 'Não informado'}
                        </div>
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        {linkLembrete && (
                          <a
                            href={linkLembrete}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 text-emerald-800 font-bold no-underline"
                          >
                            <MessageCircle size={13} />
                            <span>Lembrete WhatsApp</span>
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            onFechar();
                            onAbrirOs(os);
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 font-bold text-slate-700 cursor-pointer"
                        >
                          Abrir
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            onFechar();
                            onAbrirFinalizar(os);
                          }}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold cursor-pointer"
                        >
                          <Wallet size={13} />
                          <span>Finalizar</span>
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
