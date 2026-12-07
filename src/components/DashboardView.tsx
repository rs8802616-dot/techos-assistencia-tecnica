import React, { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  Package,
  PieChart,
  Plus,
  TrendingUp,
  Truck,
  Wrench,
} from 'lucide-react';
import {
  DespesaOperacional,
  ItemEstoque,
  OrdemServico,
  SessaoCaixaTurno,
  Venda,
} from '../types';
import {
  formatarMoeda,
  formatarNumeroOs,
  isOsAtrasada,
  STATUS_OS_META,
} from '../utils/formatters';
import { formatarDataIsoParaBr, obterDataLocalISO } from '../lib/dateUtils';

interface DashboardViewProps {
  ordens: OrdemServico[];
  estoque: ItemEstoque[];
  vendas: Venda[];
  despesas: DespesaOperacional[];
  sessaoCaixaAtiva: SessaoCaixaTurno | null;
  podeVerFinanceiro?: boolean;
  podeGerenciarEstoque?: boolean;
  onNovaOs: () => void;
  onAbrirOs: (os: OrdemServico) => void;
  onIrParaAba: (aba: 'os' | 'orcamentos' | 'pdv' | 'estoque' | 'garantias' | 'clientes') => void;
  onAbrirReposicao: () => void;
  onAbrirAgenda?: () => void;
  onAbrirCaixa: () => void;
  onAbrirDespesas: () => void;
  onAbrirRelatorios?: () => void;
  onAbrirGraficosBI?: () => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  ordens,
  estoque,
  vendas,
  despesas,
  sessaoCaixaAtiva,
  podeVerFinanceiro = true,
  podeGerenciarEstoque = true,
  onNovaOs,
  onAbrirOs,
  onIrParaAba,
  onAbrirReposicao,
  onAbrirAgenda,
  onAbrirRelatorios,
  onAbrirGraficosBI,
}) => {
  const hoje = obterDataLocalISO();
  const mesAtualPrefixo = hoje.slice(0, 7);

  const resumo = useMemo(() => {
    const vendasConcluidas = vendas.filter((v) => v.status === 'concluida');
    const vendasHoje = vendasConcluidas.filter((v) => v.data === hoje);
    const vendasMes = vendasConcluidas.filter((v) => v.data.startsWith(mesAtualPrefixo));

    const faturamentoHoje = vendasHoje.reduce((a, v) => a + v.valorTotal, 0);
    const faturamentoMes = vendasMes.reduce((a, v) => a + v.valorTotal, 0);
    const custoPecasMes = vendasMes.reduce(
      (a, v) =>
        a + v.itens.reduce((acc, it) => acc + (Number(it.preco_custo) || 0) * it.quantidade, 0),
      0
    );
    const despesasMes = despesas
      .filter((d) => d.data.startsWith(mesAtualPrefixo))
      .reduce((a, d) => a + d.valor, 0);
    const lucroLiquidoMes = faturamentoMes - custoPecasMes - despesasMes;

    const osAbertas = ordens.filter(
      (o) => o.status !== 'entregue' && o.status !== 'sem_conserto'
    );
    const osProntas = ordens.filter((o) => o.status === 'pronto');
    const osAguardandoPeca = ordens.filter((o) => o.status === 'aguardando_peca');
    const osAtrasadas = ordens.filter((o) => isOsAtrasada(o, hoje));

    const pecasCriticas = estoque.filter(
      (e) => e.ativo !== false && !e.estoqueIlimitado && e.quantidade <= e.estoqueMinimo
    );

    return {
      faturamentoHoje,
      qtdHoje: vendasHoje.length,
      faturamentoMes,
      despesasMes,
      lucroLiquidoMes,
      osAbertas,
      osProntas,
      osAguardandoPeca,
      osAtrasadas,
      pecasCriticas,
    };
  }, [vendas, despesas, ordens, estoque, hoje, mesAtualPrefixo]);

  return (
    <div className="space-y-4">
      {/* Ações Rápidas da Assistência */}
      <div className="bg-white border border-slate-200 rounded-2xl p-4 shadow-2xs flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-sm sm:text-base font-black text-slate-900">
            Resumo Operacional da Bancada & Loja
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            {formatarDataIsoParaBr(hoje)} • Caixa{' '}
            <b className={sessaoCaixaAtiva ? 'text-emerald-700' : 'text-rose-700'}>
              {sessaoCaixaAtiva ? 'Aberto' : 'Fechado'}
            </b>
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={onNovaOs}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-extrabold cursor-pointer shadow-xs"
          >
            <Plus size={15} strokeWidth={2.5} />
            <span>Nova OS</span>
          </button>
          {onAbrirAgenda && (
            <button
              type="button"
              onClick={onAbrirAgenda}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 text-xs font-bold cursor-pointer"
            >
              <CalendarClock size={14} className="text-amber-700" />
              <span>Agenda & Peças</span>
              {resumo.osAtrasadas.length + resumo.osAguardandoPeca.length > 0 && (
                <span className="px-1.5 py-0.5 rounded-full bg-amber-600 text-white text-[10px] font-black">
                  {resumo.osAtrasadas.length + resumo.osAguardandoPeca.length}
                </span>
              )}
            </button>
          )}
          {podeVerFinanceiro && onAbrirRelatorios && (
            <button
              type="button"
              onClick={onAbrirRelatorios}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-800 text-xs font-bold cursor-pointer"
            >
              <PieChart size={14} className="text-sky-700" />
              <span>Relatórios</span>
            </button>
          )}
          {podeVerFinanceiro && onAbrirGraficosBI && (
            <button
              type="button"
              onClick={onAbrirGraficosBI}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 border border-emerald-200 text-emerald-800 text-xs font-bold cursor-pointer"
            >
              <TrendingUp size={14} className="text-emerald-700" />
              <span>Gráficos BI</span>
            </button>
          )}
        </div>
      </div>

      {/* KPIs Executivos */}
      <div
        className={`grid grid-cols-2 ${
          podeVerFinanceiro ? 'md:grid-cols-3 xl:grid-cols-6' : 'md:grid-cols-3'
        } gap-2.5`}
      >
        <div className="card-kpi-item border-slate-200 bg-white">
          <div className="flex items-center justify-between gap-2">
            <span className="card-kpi-titulo">OS em Aberto</span>
            <span className="w-7 h-7 rounded-lg bg-sky-50 text-sky-600 flex items-center justify-center shrink-0">
              <Wrench size={14} />
            </span>
          </div>
          <div className="card-kpi-valor text-sky-700">{resumo.osAbertas.length}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Em análise ou bancada</div>
        </div>

        <div className="card-kpi-item border-slate-200 bg-white">
          <div className="flex items-center justify-between gap-2">
            <span className="card-kpi-titulo">Prontas Retirada</span>
            <span className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
              <CheckCircle2 size={14} />
            </span>
          </div>
          <div className="card-kpi-valor text-emerald-700">{resumo.osProntas.length}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Aguardando cliente</div>
        </div>

        <div className="card-kpi-item border-slate-200 bg-white">
          <div className="flex items-center justify-between gap-2">
            <span className="card-kpi-titulo">Aguardando Peça</span>
            <span className="w-7 h-7 rounded-lg bg-orange-50 text-orange-600 flex items-center justify-center shrink-0">
              <Truck size={14} />
            </span>
          </div>
          <div className="card-kpi-valor text-orange-700">{resumo.osAguardandoPeca.length}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">
            {resumo.osAtrasadas.length} atrasada(s)
          </div>
        </div>

        {podeVerFinanceiro && (
          <>
            <div className="card-kpi-item border-slate-200 bg-white">
              <div className="card-kpi-titulo">Faturamento Hoje</div>
              <div className="card-kpi-valor text-slate-900">
                {formatarMoeda(resumo.faturamentoHoje)}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                {resumo.qtdHoje} recebimento(s)
              </div>
            </div>

            <div className="card-kpi-item border-slate-200 bg-white">
              <div className="card-kpi-titulo">Faturamento do Mês</div>
              <div className="card-kpi-valor text-slate-900">
                {formatarMoeda(resumo.faturamentoMes)}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">
                Despesas: {formatarMoeda(resumo.despesasMes)}
              </div>
            </div>

            <div className="card-kpi-item border-slate-200 bg-white">
              <div className="flex items-center justify-between gap-2">
                <span className="card-kpi-titulo">Lucro Líquido Mês</span>
                <span className="w-7 h-7 rounded-lg bg-emerald-50 text-emerald-600 flex items-center justify-center shrink-0">
                  <TrendingUp size={14} />
                </span>
              </div>
              <div
                className={`card-kpi-valor ${
                  resumo.lucroLiquidoMes < 0 ? 'text-rose-700' : 'text-emerald-700'
                }`}
              >
                {formatarMoeda(resumo.lucroLiquidoMes)}
              </div>
              <div className="text-[11px] text-slate-500 mt-0.5">Receita - Peças - Desp.</div>
            </div>
          </>
        )}
      </div>

      {/* Blocos Operacionais */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-3.5">
        {/* Prioridades da Bancada */}
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
          <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
            <span className="text-xs font-extrabold uppercase text-slate-800 flex items-center gap-1.5">
              <AlertTriangle size={14} className="text-amber-600" />
              <span>Prioridades & Aguardando Peça</span>
            </span>
            <button
              type="button"
              onClick={() => onIrParaAba('os')}
              className="text-xs font-bold text-sky-700 hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <span>Ver todas</span>
              <ArrowRight size={12} />
            </button>
          </div>
          <div className="divide-y divide-slate-200">
            {resumo.osAbertas.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                Nenhuma OS aberta no momento.
              </div>
            ) : (
              <>
                {resumo.osAbertas.slice(0, 12).map((os) => {
                  const meta = STATUS_OS_META[os.status];
                  const atrasada = isOsAtrasada(os, hoje);
                  return (
                    <div
                      key={os.id}
                      onClick={() => onAbrirOs(os)}
                      className="p-3.5 hover:bg-sky-50/50 cursor-pointer flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-extrabold text-slate-900 flex items-center gap-1.5 flex-wrap">
                          <span>{formatarNumeroOs(os.numero)}</span>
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
                          {atrasada && (
                            <span className="px-1.5 py-0.5 rounded bg-red-600 text-white text-[10px] font-bold">
                              ATRASADA
                            </span>
                          )}
                        </div>
                        <div className="text-slate-700 font-semibold truncate mt-0.5">
                          {os.clienteNome} • {os.aparelho.marca} {os.aparelho.modelo}
                        </div>
                        {os.status === 'aguardando_peca' && os.pecaEncomendada?.descricao && (
                          <div className="text-[11px] text-orange-700 font-bold truncate">
                            📦 {os.pecaEncomendada.descricao}
                          </div>
                        )}
                      </div>
                      <span className="font-black text-slate-900 shrink-0">
                        {formatarMoeda(os.valorTotal)}
                      </span>
                    </div>
                  );
                })}
                {resumo.osAbertas.length > 12 && (
                  <button
                    type="button"
                    onClick={() => onIrParaAba('os')}
                    className="w-full py-2.5 px-4 bg-slate-50 hover:bg-sky-50 text-xs font-extrabold text-sky-700 text-center cursor-pointer transition-colors"
                  >
                    Ver todas as {resumo.osAbertas.length} OS abertas →
                  </button>
                )}
              </>
            )}
          </div>
        </div>

        {/* Reposição Crítica de Peças */}
        <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-2xs">
          <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
            <span className="text-xs font-extrabold uppercase text-slate-800 flex items-center gap-1.5">
              <Package size={14} className="text-rose-600" />
              <span>Peças & Acessórios para Repor ({resumo.pecasCriticas.length})</span>
            </span>
            {podeGerenciarEstoque && (
              <button
                type="button"
                onClick={onAbrirReposicao}
                className="text-xs font-bold text-emerald-700 hover:underline inline-flex items-center gap-1 cursor-pointer"
              >
                <span>Dar Entrada em Lote</span>
                <ArrowRight size={12} />
              </button>
            )}
          </div>
          <div className="divide-y divide-slate-200">
            {resumo.pecasCriticas.length === 0 ? (
              <div className="p-6 text-center text-xs text-slate-500">
                Tudo certo! Nenhuma peça abaixo do estoque mínimo.
              </div>
            ) : (
              <>
                {resumo.pecasCriticas.slice(0, 12).map((it) => (
                  <div
                    key={it.id}
                    onClick={() => onIrParaAba('estoque')}
                    className="p-3.5 hover:bg-amber-50/50 cursor-pointer flex items-center justify-between gap-2 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-bold text-slate-900 truncate">{it.nome}</div>
                      <div className="text-[11px] text-slate-500">
                        {it.codigo} {it.modeloCompativel ? `• ${it.modeloCompativel}` : ''}
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-black shrink-0 ${
                        it.quantidade <= 0
                          ? 'bg-red-100 text-red-700'
                          : 'bg-amber-100 text-amber-800'
                      }`}
                    >
                      {it.quantidade} un (Mín: {it.estoqueMinimo})
                    </span>
                  </div>
                ))}
                {resumo.pecasCriticas.length > 12 && (
                  <button
                    type="button"
                    onClick={() => onIrParaAba('estoque')}
                    className="w-full py-2.5 px-4 bg-slate-50 hover:bg-amber-50 text-xs font-extrabold text-amber-800 text-center cursor-pointer transition-colors"
                  >
                    Ver todas as {resumo.pecasCriticas.length} peças críticas →
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
