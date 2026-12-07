import React, { useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import {
  AlertTriangle,
  BarChart3,
  Calendar,
  Check,
  ChevronDown,
  ChevronUp,
  ClipboardCopy,
  DollarSign,
  Download,
  ExternalLink,
  Package,
  Percent,
  Printer,
  Receipt,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
  TrendingUp,
  Wrench,
  X,
} from 'lucide-react';
import {
  DespesaOperacional,
  ItemEstoque,
  LogAuditoria,
  MembroEquipe,
  OrdemServico,
  StatusOrdemServico,
  Venda,
} from '../types';
import {
  formatarMoeda,
  formatarNumeroOs,
  formatarNumeroVenda,
  ORDEM_STATUS_OS,
  STATUS_OS_META,
} from '../utils/formatters';
import { formatarDataIsoParaBr, obterDataLocalISO } from '../lib/dateUtils';
import {
  exportarAuditoriaCSV,
  exportarEstoqueCSV,
  exportarOrdensServicoCSV,
  exportarProducaoTecnicosCSV,
  exportarVendasCSV,
} from '../lib/exportUtils';
import { useVoltarHierarquico } from '../hooks/useVoltarHierarquico';
import {
  calcularMetricasOsBancada,
  calcularMetricasVenda,
  construirMapaCustoPorCodigo,
  ehItemEstoqueIlimitado,
  estaNoPeriodo,
  obterCustoUnitarioItem,
  parseDataVenda,
  PeriodoFiltroRelatorio,
} from '../utils/relatoriosFinanceiros';

export type AbaCentralRelatorios =
  | 'faturamento'
  | 'vendas'
  | 'os'
  | 'tecnicos'
  | 'estoque'
  | 'auditoria';

interface CentralRelatoriosModalProps {
  visivel: boolean;
  nomeLoja: string;
  vendas: Venda[];
  ordens: OrdemServico[];
  estoque: ItemEstoque[];
  despesas: DespesaOperacional[];
  equipe: MembroEquipe[];
  logsAuditoria: LogAuditoria[];
  podeEstornar: boolean;
  abaInicial?: AbaCentralRelatorios;
  onFechar: () => void;
  onEstornarVenda: (vendaId: string, motivo: string) => void;
  onVerCupom: (venda: Venda) => void;
  onAbrirOs?: (os: OrdemServico) => void;
  onAbrirGraficosBI?: () => void;
}

const CORES_FORMA_PGTO: Record<string, { label: string; cor: string }> = {
  pix: { label: 'PIX', cor: '#10B981' },
  cartao_credito: { label: 'Crédito', cor: '#2563EB' },
  cartao_debito: { label: 'Débito', cor: '#D97706' },
  dinheiro: { label: 'Dinheiro', cor: '#6B7280' },
  fiado: { label: 'Fiado', cor: '#DC2626' },
};

const LABEL_PERIODO: Record<PeriodoFiltroRelatorio, string> = {
  hoje: 'Hoje',
  '7dias': 'Últimos 7 dias',
  '30dias': 'Últimos 30 dias',
  mes: 'Este Mês',
  mes_anterior: 'Mês Anterior',
  ano: 'Este Ano',
  todos: 'Todo o Período',
  personalizado: 'Personalizado',
};

export const CentralRelatoriosModal: React.FC<CentralRelatoriosModalProps> = ({
  visivel,
  nomeLoja,
  vendas,
  ordens,
  estoque,
  despesas,
  equipe,
  logsAuditoria,
  podeEstornar,
  abaInicial = 'faturamento',
  onFechar,
  onEstornarVenda,
  onVerCupom,
  onAbrirOs,
  onAbrirGraficosBI,
}) => {
  const [abaAtiva, setAbaAtiva] = useState<AbaCentralRelatorios>(abaInicial);
  const [periodoFiltro, setPeriodoFiltro] = useState<PeriodoFiltroRelatorio>('todos');
  const [dataInicio, setDataInicio] = useState<string>('');
  const [dataFim, setDataFim] = useState<string>('');
  const [modoGraficoDiario, setModoGraficoDiario] = useState<'evolucao' | 'origem'>('evolucao');
  const [resumoCopiado, setResumoCopiado] = useState(false);

  // Filtros Aba Vendas
  const [origemFiltro, setOrigemFiltro] = useState<'todas' | 'os' | 'balcao'>('todas');
  const [statusVendaFiltro, setStatusVendaFiltro] = useState<'todas' | 'concluida' | 'estornada'>(
    'todas'
  );
  const [formaPgtoFiltro, setFormaPgtoFiltro] = useState<
    'todas' | 'pix' | 'dinheiro' | 'cartoes' | 'fiado'
  >('todas');
  const [operadorFiltro, setOperadorFiltro] = useState<string>('todos');
  const [buscaVendas, setBuscaVendas] = useState<string>('');
  const [vendaExpandidaId, setVendaExpandidaId] = useState<string | null>(null);
  const [vendaEstornar, setVendaEstornar] = useState<Venda | null>(null);
  const [motivoEstorno, setMotivoEstorno] = useState<string>('');
  const [erroEstorno, setErroEstorno] = useState<string>('');
  const [paginaVendas, setPaginaVendas] = useState<number>(1);
  const itensPorPaginaVendas = 20;

  // Filtros Aba OS
  const [buscaOs, setBuscaOs] = useState<string>('');
  const [statusOsFiltro, setStatusOsFiltro] = useState<'todos' | StatusOrdemServico>('todos');
  const [tecnicoOsFiltro, setTecnicoOsFiltro] = useState<string>('todos');

  // Filtros Aba Estoque
  const [buscaEstoque, setBuscaEstoque] = useState<string>('');
  const [filtroEstoque, setFiltroEstoque] = useState<
    'todos' | 'zerados' | 'baixo' | 'peca' | 'acessorio' | 'servico'
  >('todos');
  const [paginaEstoque, setPaginaEstoque] = useState<number>(1);
  const itensPorPaginaEstoque = 50;

  // Filtros Aba Auditoria
  const [buscaAuditoria, setBuscaAuditoria] = useState<string>('');
  const [operadorAuditoria, setOperadorAuditoria] = useState<string>('todos');

  useEffect(() => {
    if (visivel) {
      setAbaAtiva(abaInicial || 'faturamento');
      setVendaEstornar(null);
      setVendaExpandidaId(null);
    }
  }, [visivel, abaInicial]);

  useEffect(() => {
    setPaginaVendas(1);
  }, [
    periodoFiltro,
    dataInicio,
    dataFim,
    origemFiltro,
    statusVendaFiltro,
    formaPgtoFiltro,
    operadorFiltro,
    buscaVendas,
  ]);

  useEffect(() => {
    setPaginaEstoque(1);
  }, [buscaEstoque, filtroEstoque]);

  const handleVoltarOuFechar = () => {
    if (vendaEstornar) {
      setVendaEstornar(null);
      return;
    }
    if (vendaExpandidaId) {
      setVendaExpandidaId(null);
      return;
    }
    onFechar();
  };

  useVoltarHierarquico(visivel, handleVoltarOuFechar);

  const mapaCusto = useMemo(() => construirMapaCustoPorCodigo(estoque), [estoque]);

  const vendasNoPeriodo = useMemo(
    () =>
      (vendas || []).filter((v) =>
        estaNoPeriodo(parseDataVenda(v), periodoFiltro, new Date(), dataInicio, dataFim)
      ),
    [vendas, periodoFiltro, dataInicio, dataFim]
  );

  const despesasNoPeriodo = useMemo(
    () =>
      (despesas || []).filter((d) =>
        estaNoPeriodo(parseDataVenda({ data: d.data }), periodoFiltro, new Date(), dataInicio, dataFim)
      ),
    [despesas, periodoFiltro, dataInicio, dataFim]
  );

  const metricasOs = useMemo(
    () =>
      calcularMetricasOsBancada(ordens, equipe, periodoFiltro, new Date(), dataInicio, dataFim),
    [ordens, equipe, periodoFiltro, dataInicio, dataFim]
  );

  // Métricas Master (Aba 1)
  const metricasFaturamento = useMemo(() => {
    const concluidas = vendasNoPeriodo.filter((v) => v.status === 'concluida');
    const estornadas = vendasNoPeriodo.filter((v) => v.status === 'estornada');

    let faturamentoBruto = 0;
    let custoTotal = 0;
    let qtdItensTotal = 0;
    let receitaOs = 0;
    let qtdOs = 0;
    let receitaBalcao = 0;
    let qtdBalcao = 0;

    const porFormaMap = new Map<string, number>();
    const porDiaMap = new Map<
      string,
      { data: string; faturamento: number; lucro: number; os: number; balcao: number }
    >();

    for (const v of concluidas) {
      const m = calcularMetricasVenda(v, mapaCusto);
      faturamentoBruto += m.valorTotal;
      custoTotal += m.custoTotal;
      qtdItensTotal += m.qtdItens;

      if (v.origem === 'os') {
        receitaOs += m.valorTotal;
        qtdOs += 1;
      } else {
        receitaBalcao += m.valorTotal;
        qtdBalcao += 1;
      }

      porFormaMap.set(v.formaPagamento, (porFormaMap.get(v.formaPagamento) || 0) + m.valorTotal);

      const atualDia = porDiaMap.get(v.data) || {
        data: v.data,
        faturamento: 0,
        lucro: 0,
        os: 0,
        balcao: 0,
      };
      atualDia.faturamento += m.valorTotal;
      atualDia.lucro += m.lucroReal;
      if (v.origem === 'os') atualDia.os += m.valorTotal;
      else atualDia.balcao += m.valorTotal;
      porDiaMap.set(v.data, atualDia);
    }

    const totalDespesas = despesasNoPeriodo.reduce((a, d) => a + (Number(d.valor) || 0), 0);
    const despesasPagas = despesasNoPeriodo
      .filter((d) => d.pago)
      .reduce((a, d) => a + (Number(d.valor) || 0), 0);
    const despesasPendentes = Math.max(0, totalDespesas - despesasPagas);

    const lucroBruto = Number((faturamentoBruto - custoTotal).toFixed(2));
    const lucroLiquidoReal = Number((lucroBruto - totalDespesas).toFixed(2));
    const margemLiquida = faturamentoBruto > 0 ? (lucroLiquidoReal / faturamentoBruto) * 100 : 0;
    const ticketMedio = concluidas.length > 0 ? faturamentoBruto / concluidas.length : 0;
    const valorEstornos = estornadas.reduce((a, v) => a + (Number(v.valorTotal) || 0), 0);

    const dadosForma = Array.from(porFormaMap.entries())
      .map(([chave, valor]) => {
        const meta = CORES_FORMA_PGTO[chave] || { label: chave.toUpperCase(), cor: '#64748B' };
        return {
          chave,
          name: meta.label,
          cor: meta.cor,
          value: Number(valor.toFixed(2)),
        };
      })
      .sort((a, b) => b.value - a.value);

    const dadosDia = Array.from(porDiaMap.values())
      .sort((a, b) => a.data.localeCompare(b.data))
      .slice(-20)
      .map((d) => ({
        ...d,
        label: formatarDataIsoParaBr(d.data).slice(0, 5),
        faturamento: Number(d.faturamento.toFixed(2)),
        lucro: Number(d.lucro.toFixed(2)),
        os: Number(d.os.toFixed(2)),
        balcao: Number(d.balcao.toFixed(2)),
      }));

    const mapaDespCat = new Map<string, { categoria: string; valor: number; qtd: number }>();
    for (const d of despesasNoPeriodo) {
      const atual = mapaDespCat.get(d.categoria) || {
        categoria: d.categoria,
        valor: 0,
        qtd: 0,
      };
      atual.valor += Number(d.valor) || 0;
      atual.qtd += 1;
      mapaDespCat.set(d.categoria, atual);
    }
    const despesasPorCategoria = Array.from(mapaDespCat.values()).sort(
      (a, b) => b.valor - a.valor
    );

    return {
      qtdConcluidas: concluidas.length,
      qtdItensTotal,
      faturamentoBruto: Number(faturamentoBruto.toFixed(2)),
      custoTotal: Number(custoTotal.toFixed(2)),
      totalDespesas: Number(totalDespesas.toFixed(2)),
      despesasPagas: Number(despesasPagas.toFixed(2)),
      despesasPendentes: Number(despesasPendentes.toFixed(2)),
      lucroBruto,
      lucroLiquidoReal,
      margemLiquida,
      ticketMedio,
      receitaOs: Number(receitaOs.toFixed(2)),
      qtdOs,
      receitaBalcao: Number(receitaBalcao.toFixed(2)),
      qtdBalcao,
      qtdEstornos: estornadas.length,
      valorEstornos: Number(valorEstornos.toFixed(2)),
      dadosForma,
      dadosDia,
      despesasPorCategoria,
    };
  }, [vendasNoPeriodo, despesasNoPeriodo, mapaCusto]);

  // Base de Vendas (Aba 2) — sem filtro de forma de pagamento, para manter totais dos botões sincronizados
  const vendasBaseAba = useMemo(() => {
    const termo = buscaVendas.trim().toLowerCase();
    return vendasNoPeriodo
      .filter((v) => {
        if (statusVendaFiltro !== 'todas' && v.status !== statusVendaFiltro) return false;
        if (origemFiltro !== 'todas' && v.origem !== origemFiltro) return false;
        if (operadorFiltro !== 'todos' && v.operadorId !== operadorFiltro) return false;
        if (termo) {
          const emNum = formatarNumeroVenda(v.numeroVenda).toLowerCase().includes(termo);
          const emOs = v.osNumero ? formatarNumeroOs(v.osNumero).toLowerCase().includes(termo) : false;
          const emCliente = (v.clienteNome || '').toLowerCase().includes(termo);
          const emOp = (v.operadorNome || '').toLowerCase().includes(termo);
          const emItem = (v.itens || []).some(
            (it) =>
              (it.nome || '').toLowerCase().includes(termo) ||
              (it.codigo || '').toLowerCase().includes(termo)
          );
          if (!emNum && !emOs && !emCliente && !emOp && !emItem) return false;
        }
        return true;
      })
      .sort(
        (a, b) =>
          (parseDataVenda(b)?.getTime() || b.timestamp || 0) -
          (parseDataVenda(a)?.getTime() || a.timestamp || 0)
      );
  }, [vendasNoPeriodo, statusVendaFiltro, origemFiltro, operadorFiltro, buscaVendas]);

  const totaisRapidosFormaPgto = useMemo(() => {
    const concluidas = vendasBaseAba.filter((v) => v.status === 'concluida');
    const somaPor = (pred: (fp: string) => boolean) => {
      const filtradas = concluidas.filter((v) => pred(v.formaPagamento));
      return {
        qtd: filtradas.length,
        total: filtradas.reduce((a, v) => a + (Number(v.valorTotal) || 0), 0),
      };
    };
    return {
      todas: {
        qtd: concluidas.length,
        total: concluidas.reduce((a, v) => a + (Number(v.valorTotal) || 0), 0),
      },
      pix: somaPor((fp) => fp === 'pix'),
      dinheiro: somaPor((fp) => fp === 'dinheiro'),
      cartoes: somaPor((fp) => fp === 'cartao_credito' || fp === 'cartao_debito'),
      fiado: somaPor((fp) => fp === 'fiado'),
    };
  }, [vendasBaseAba]);

  const vendasFiltradasAba = useMemo(() => {
    if (formaPgtoFiltro === 'todas') return vendasBaseAba;
    return vendasBaseAba.filter((v) => {
      if (formaPgtoFiltro === 'cartoes') {
        return v.formaPagamento === 'cartao_credito' || v.formaPagamento === 'cartao_debito';
      }
      return v.formaPagamento === formaPgtoFiltro;
    });
  }, [vendasBaseAba, formaPgtoFiltro]);

  const totalPaginasVendas = Math.max(
    1,
    Math.ceil(vendasFiltradasAba.length / itensPorPaginaVendas)
  );
  const paginaVendasSegura = Math.min(Math.max(1, paginaVendas), totalPaginasVendas);
  const vendasPaginadas = vendasFiltradasAba.slice(
    (paginaVendasSegura - 1) * itensPorPaginaVendas,
    paginaVendasSegura * itensPorPaginaVendas
  );

  // Filtro Aba OS
  const ordensFiltradasAba = useMemo(() => {
    const termo = buscaOs.trim().toLowerCase();
    return metricasOs.ordensPeriodo
      .filter((o) => {
        if (statusOsFiltro !== 'todos' && o.status !== statusOsFiltro) return false;
        if (tecnicoOsFiltro !== 'todos' && o.tecnicoId !== tecnicoOsFiltro) return false;
        if (termo) {
          const texto = [
            formatarNumeroOs(o.numero),
            o.clienteNome,
            o.clienteTelefone,
            o.aparelho?.tipo,
            o.aparelho?.marca,
            o.aparelho?.modelo,
            o.aparelho?.imeiOuSerie,
            o.defeitoRelatado,
          ]
            .filter(Boolean)
            .join(' ')
            .toLowerCase();
          if (!texto.includes(termo)) return false;
        }
        return true;
      })
      .sort((a, b) => (b.timestampAbertura || 0) - (a.timestampAbertura || 0));
  }, [metricasOs.ordensPeriodo, statusOsFiltro, tecnicoOsFiltro, buscaOs]);

  // Dados Aba Técnicos
  const dadosGraficoTecnicos = useMemo(
    () =>
      metricasOs.producaoTecnicos.map((t) => ({
        nome: t.membro.nome.split(' ')[0],
        maoDeObra: t.receitaServicos,
        pecas: t.receitaPecas,
        comissao: t.comissaoEstimada,
      })),
    [metricasOs.producaoTecnicos]
  );

  // Métricas e Filtro Aba Estoque
  const metricasEstoque = useMemo(() => {
    const ativos = (estoque || []).filter((e) => e.ativo !== false);
    const fisicos = ativos.filter((e) => !ehItemEstoqueIlimitado(e));
    const totalUnidades = fisicos.reduce((a, e) => a + (Number(e.quantidade) || 0), 0);
    const valorCusto = fisicos.reduce(
      (a, e) => a + (Number(e.precoCusto) || 0) * (Number(e.quantidade) || 0),
      0
    );
    const valorVenda = fisicos.reduce(
      (a, e) => a + (Number(e.precoVenda) || 0) * (Number(e.quantidade) || 0),
      0
    );
    const lucroProjetado = valorVenda - valorCusto;
    const zerados = fisicos.filter((e) => (Number(e.quantidade) || 0) <= 0).length;
    const baixos = fisicos.filter((e) => e.quantidade <= e.estoqueMinimo).length;
    return {
      totalCadastrados: ativos.length,
      fisicos,
      totalUnidades,
      valorCusto,
      valorVenda,
      lucroProjetado,
      zerados,
      baixos,
    };
  }, [estoque]);

  const estoqueFiltrado = useMemo(() => {
    const termo = buscaEstoque.trim().toLowerCase();
    return (estoque || []).filter((e) => {
      if (e.ativo === false) return false;
      if (termo) {
        const emNome = (e.nome || '').toLowerCase().includes(termo);
        const emCod = (e.codigo || '').toLowerCase().includes(termo);
        const emMod = (e.modeloCompativel || '').toLowerCase().includes(termo);
        const emLoc = (e.localizacao || '').toLowerCase().includes(termo);
        if (!emNome && !emCod && !emMod && !emLoc) return false;
      }
      const ilim = ehItemEstoqueIlimitado(e);
      if (filtroEstoque === 'zerados') return !ilim && (Number(e.quantidade) || 0) <= 0;
      if (filtroEstoque === 'baixo') return !ilim && e.quantidade <= e.estoqueMinimo;
      if (filtroEstoque === 'peca') return e.tipo === 'peca';
      if (filtroEstoque === 'acessorio') return e.tipo === 'acessorio';
      if (filtroEstoque === 'servico') return e.tipo === 'servico';
      return true;
    });
  }, [estoque, buscaEstoque, filtroEstoque]);

  const totalPaginasEstoque = Math.max(
    1,
    Math.ceil(estoqueFiltrado.length / itensPorPaginaEstoque)
  );
  const paginaEstoqueSegura = Math.min(Math.max(1, paginaEstoque), totalPaginasEstoque);
  const estoquePaginado = estoqueFiltrado.slice(
    (paginaEstoqueSegura - 1) * itensPorPaginaEstoque,
    paginaEstoqueSegura * itensPorPaginaEstoque
  );

  // Filtro Aba Auditoria
  const logsFiltrados = useMemo(() => {
    const termo = buscaAuditoria.trim().toLowerCase();
    return (logsAuditoria || []).filter((l) => {
      if (operadorAuditoria !== 'todos' && l.operadorId !== operadorAuditoria) return false;
      if (termo) {
        const alvo = `${l.acao} ${l.detalhes} ${l.operadorNome}`.toLowerCase();
        if (!alvo.includes(termo)) return false;
      }
      return true;
    });
  }, [logsAuditoria, operadorAuditoria, buscaAuditoria]);

  const handleCopiarResumo = async () => {
    const linhas = [
      `📊 *RESUMO FINANCEIRO — ${nomeLoja.toUpperCase()}*`,
      `📅 Período: ${
        periodoFiltro === 'personalizado'
          ? `${formatarDataIsoParaBr(dataInicio) || 'Início'} até ${formatarDataIsoParaBr(dataFim) || 'Hoje'}`
          : LABEL_PERIODO[periodoFiltro]
      }`,
      ``,
      `💵 *Faturamento Bruto:* ${formatarMoeda(metricasFaturamento.faturamentoBruto)}`,
      `🔧 *Ordens de Serviço:* ${formatarMoeda(metricasFaturamento.receitaOs)} (${metricasFaturamento.qtdOs})`,
      `🛒 *Vendas Balcão:* ${formatarMoeda(metricasFaturamento.receitaBalcao)} (${metricasFaturamento.qtdBalcao})`,
      `🏷️ *Custo de Peças (CMV):* -${formatarMoeda(metricasFaturamento.custoTotal)}`,
      `🧾 *Despesas Operacionais:* -${formatarMoeda(metricasFaturamento.totalDespesas)}`,
      `💰 *Lucro Líquido Real:* ${formatarMoeda(metricasFaturamento.lucroLiquidoReal)} (${metricasFaturamento.margemLiquida.toFixed(1)}%)`,
      ``,
      `🛠️ *Bancada:* ${metricasOs.totalOs} OS no período • Conversão ${metricasOs.taxaConversao.toFixed(0)}% • Retornos em garantia: ${metricasOs.retornosGarantia}`,
    ];
    try {
      await navigator.clipboard.writeText(linhas.join('\n'));
      setResumoCopiado(true);
      window.setTimeout(() => setResumoCopiado(false), 2500);
    } catch {
      // Fallback silencioso
    }
  };

  if (!visivel) return null;

  return (
    <div
      className="fixed inset-0 flex items-center justify-center bg-black/50 backdrop-blur-sm p-2 sm:p-4"
      style={{ zIndex: 9990 }}
      onClick={handleVoltarOuFechar}
    >
      <div
        className="bg-[#FAF7F2] border-2 border-stone-300 rounded-2xl w-full max-w-7xl max-h-[96vh] flex flex-col shadow-2xl overflow-hidden text-slate-800"
        onClick={(e) => e.stopPropagation()}
      >
        {/* CABEÇALHO EDITORIAL */}
        <div className="shrink-0 p-3.5 sm:p-4 bg-[#F4EFEA] border-b border-stone-300 flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-sky-600 to-emerald-500 flex items-center justify-center shadow-md text-white shrink-0">
              <TrendingUp size={20} />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-black flex flex-wrap items-center gap-2 text-slate-900">
                <span>Central de Relatórios & Lucro da Assistência</span>
                <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-emerald-100 text-emerald-800 border border-emerald-300">
                  {nomeLoja || 'Assistência Técnica'}
                </span>
              </h2>
              <p className="text-xs text-stone-600 font-medium">
                Lucro líquido real, histórico completo de OS/balcão, comissões da bancada, peças e auditoria local
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {onAbrirGraficosBI && (
              <button
                type="button"
                onClick={onAbrirGraficosBI}
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-extrabold cursor-pointer shadow-xs"
              >
                <BarChart3 size={14} />
                <span>Gráficos & BI</span>
              </button>
            )}
            <button
              type="button"
              onClick={handleVoltarOuFechar}
              className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-stone-200/90 hover:bg-stone-300 text-stone-800 text-xs font-bold border border-stone-300 cursor-pointer"
            >
              <X size={15} />
              <span>Voltar</span>
            </button>
          </div>
        </div>

        {/* ABAS DE NAVEGAÇÃO */}
        <div className="shrink-0 flex border-b border-stone-300 bg-[#EFECE6] overflow-x-auto px-3 sm:px-4 gap-1.5 pt-2">
          {(
            [
              {
                id: 'faturamento' as const,
                icon: <TrendingUp size={14} />,
                label: 'Faturamento & Lucro Real',
              },
              {
                id: 'vendas' as const,
                icon: <Receipt size={14} />,
                label: `Vendas & Cupons (${vendasFiltradasAba.length})`,
              },
              {
                id: 'os' as const,
                icon: <Wrench size={14} />,
                label: `Inteligência OS (${ordensFiltradasAba.length})`,
              },
              {
                id: 'tecnicos' as const,
                icon: <ShieldCheck size={14} />,
                label: 'Produção & Comissões',
              },
              {
                id: 'estoque' as const,
                icon: <Package size={14} />,
                label: `Estoque Peças (${metricasEstoque.totalCadastrados})`,
              },
              {
                id: 'auditoria' as const,
                icon: <ShieldAlert size={14} />,
                label: `Auditoria Local (${logsAuditoria.length})`,
              },
            ] as const
          ).map((t) => {
            const ativo = abaAtiva === t.id;
            return (
              <button
                key={t.id}
                type="button"
                onClick={() => setAbaAtiva(t.id)}
                className={`flex items-center gap-1.5 px-3.5 py-2.5 text-xs sm:text-[13px] rounded-t-lg whitespace-nowrap cursor-pointer transition ${
                  ativo
                    ? 'bg-[#141414] text-white border-2 border-[#292524] font-extrabold shadow-[2px_2px_0px_#292524]'
                    : 'bg-[#FAF7F2] text-stone-800 border-2 border-stone-300 hover:bg-stone-100 font-semibold'
                }`}
              >
                {t.icon}
                <span>{t.label}</span>
              </button>
            );
          })}
        </div>

        {/* BARRA DE PERÍODO COMPARTILHADA (EXCETO ESTOQUE/AUDITORIA) */}
        {abaAtiva !== 'estoque' && abaAtiva !== 'auditoria' && (
          <div className="shrink-0 px-4 py-2.5 bg-[#EAE5DD] border-b border-stone-300 flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-800 mr-1">
                <Calendar size={14} className="text-sky-700" />
                Período:
              </span>
              {(
                [
                  'hoje',
                  '7dias',
                  '30dias',
                  'mes',
                  'mes_anterior',
                  'ano',
                  'todos',
                ] as PeriodoFiltroRelatorio[]
              ).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPeriodoFiltro(p)}
                  className={`px-2.5 py-1 text-[11px] font-bold rounded-lg border cursor-pointer transition ${
                    periodoFiltro === p
                      ? 'bg-[#141414] text-white border-[#292524]'
                      : 'bg-white text-slate-800 border-stone-300 hover:bg-stone-100'
                  }`}
                >
                  {LABEL_PERIODO[p]}
                </button>
              ))}
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <div className="inline-flex items-center gap-1.5 bg-white border border-stone-300 rounded-lg px-2 py-1 text-[11px]">
                <input
                  type="date"
                  value={dataInicio}
                  onChange={(e) => {
                    setDataInicio(e.target.value);
                    setPeriodoFiltro('personalizado');
                  }}
                  className="bg-transparent outline-none font-semibold text-slate-800"
                />
                <span className="text-slate-400">até</span>
                <input
                  type="date"
                  value={dataFim}
                  onChange={(e) => {
                    setDataFim(e.target.value);
                    setPeriodoFiltro('personalizado');
                  }}
                  className="bg-transparent outline-none font-semibold text-slate-800"
                />
              </div>

              <button
                type="button"
                onClick={handleCopiarResumo}
                className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-[11px] font-extrabold cursor-pointer ${
                  resumoCopiado
                    ? 'bg-emerald-600 text-white'
                    : 'bg-sky-600 hover:bg-sky-700 text-white'
                }`}
              >
                {resumoCopiado ? <Check size={13} /> : <ClipboardCopy size={13} />}
                <span>{resumoCopiado ? 'Resumo Copiado!' : 'Copiar Resumo'}</span>
              </button>
            </div>
          </div>
        )}

        {/* CORPO PRINCIPAL */}
        <div className="flex-1 overflow-y-auto p-3.5 sm:p-5 space-y-5 bg-[#FAF7F2]">
          {/* ========================================================== */}
          {/* ABA 1: FATURAMENTO & LUCRO REAL                            */}
          {/* ========================================================== */}
          {abaAtiva === 'faturamento' && (
            <div className="space-y-5">
              {/* 5 KPIs MASTER */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
                {/* 1. LUCRO LÍQUIDO REAL */}
                <div className="bg-gradient-to-br from-emerald-50 to-emerald-100/80 border-2 border-emerald-300 p-4 rounded-2xl shadow-xs">
                  <div className="flex items-center justify-between gap-2 mb-1.5">
                    <span className="text-[11px] uppercase tracking-wider font-extrabold text-emerald-900">
                      💰 Lucro Líquido Real
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-300">
                      {metricasFaturamento.margemLiquida.toFixed(1)}%
                    </span>
                  </div>
                  <div
                    className={`text-2xl font-black font-mono ${
                      metricasFaturamento.lucroLiquidoReal < 0
                        ? 'text-rose-700'
                        : 'text-[#059669]'
                    }`}
                  >
                    {formatarMoeda(metricasFaturamento.lucroLiquidoReal)}
                  </div>
                  <p className="text-[11px] text-emerald-900/80 mt-1">
                    Lucro Bruto − Despesas Operacionais
                  </p>
                </div>

                {/* 2. FATURAMENTO BRUTO */}
                <div className="bg-white border border-slate-200 p-4 rounded-2xl shadow-xs">
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-[11px] uppercase tracking-wider font-bold text-slate-600">
                      💵 Faturamento Bruto
                    </span>
                    <DollarSign size={15} className="text-sky-600" />
                  </div>
                  <div className="text-2xl font-black font-mono text-slate-900">
                    {formatarMoeda(metricasFaturamento.faturamentoBruto)}
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1">
                    {metricasFaturamento.qtdConcluidas} atendimentos ({metricasFaturamento.qtdItensTotal} itens)
                  </p>
                </div>

                {/* 3. CUSTO DE PEÇAS + DESPESAS */}
                <div className="bg-white border border-slate-200 p-4 rounded-2xl shadow-xs">
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-[11px] uppercase tracking-wider font-bold text-rose-700">
                      🏷️ (-) Peças + Despesas
                    </span>
                    <Percent size={15} className="text-rose-500" />
                  </div>
                  <div className="text-2xl font-black font-mono text-rose-600">
                    -{formatarMoeda(metricasFaturamento.custoTotal + metricasFaturamento.totalDespesas)}
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1">
                    CMV: {formatarMoeda(metricasFaturamento.custoTotal)} • Desp:{' '}
                    {formatarMoeda(metricasFaturamento.totalDespesas)}
                  </p>
                </div>

                {/* 4. OS VS BALCÃO */}
                <div className="bg-white border border-slate-200 p-4 rounded-2xl shadow-xs">
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-[11px] uppercase tracking-wider font-bold text-sky-800">
                      🔧 OS vs 🛒 Balcão
                    </span>
                    <Wrench size={15} className="text-sky-600" />
                  </div>
                  <div className="space-y-1 text-xs">
                    <div className="flex justify-between">
                      <span className="text-slate-500">
                        OS ({metricasFaturamento.qtdOs}):
                      </span>
                      <span className="font-extrabold font-mono text-sky-700">
                        {formatarMoeda(metricasFaturamento.receitaOs)}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-500">
                        Balcão ({metricasFaturamento.qtdBalcao}):
                      </span>
                      <span className="font-extrabold font-mono text-indigo-700">
                        {formatarMoeda(metricasFaturamento.receitaBalcao)}
                      </span>
                    </div>
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1.5 pt-1 border-t border-slate-100">
                    Ticket médio: <b>{formatarMoeda(metricasFaturamento.ticketMedio)}</b>
                  </p>
                </div>

                {/* 5. ESTORNOS & RETORNOS */}
                <div className="bg-white border border-slate-200 p-4 rounded-2xl shadow-xs">
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-[11px] uppercase tracking-wider font-bold text-amber-800">
                      🛡️ Estornos & Retornos
                    </span>
                    <RotateCcw size={15} className="text-amber-600" />
                  </div>
                  <div className="text-xl font-black font-mono text-rose-700">
                    {formatarMoeda(metricasFaturamento.valorEstornos)}
                  </div>
                  <p className="text-[11px] text-slate-500 mt-1">
                    {metricasFaturamento.qtdEstornos} estorno(s) •{' '}
                    <b>{metricasOs.retornosGarantia}</b> retorno(s) garantia
                  </p>
                </div>
              </div>

              {/* GRÁFICOS: EVOLUÇÃO DIÁRIA E FORMAS DE PAGAMENTO */}
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                <div className="lg:col-span-2 bg-white border border-slate-200 p-4 rounded-2xl shadow-xs">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                    <h3 className="text-sm font-extrabold text-slate-900">
                      {modoGraficoDiario === 'evolucao'
                        ? 'Evolução Diária: Lucro Líquido Real vs Faturamento Bruto'
                        : 'Receita Diária por Canal: Ordens de Serviço vs Balcão'}
                    </h3>
                    <div className="inline-flex border border-slate-300 rounded-lg overflow-hidden text-xs font-bold">
                      <button
                        type="button"
                        onClick={() => setModoGraficoDiario('evolucao')}
                        className={`px-2.5 py-1 cursor-pointer ${
                          modoGraficoDiario === 'evolucao'
                            ? 'bg-slate-900 text-white'
                            : 'bg-white text-slate-700'
                        }`}
                      >
                        Lucro × Faturamento
                      </button>
                      <button
                        type="button"
                        onClick={() => setModoGraficoDiario('origem')}
                        className={`px-2.5 py-1 border-l border-slate-300 cursor-pointer ${
                          modoGraficoDiario === 'origem'
                            ? 'bg-slate-900 text-white'
                            : 'bg-white text-slate-700'
                        }`}
                      >
                        OS × Balcão
                      </button>
                    </div>
                  </div>

                  {metricasFaturamento.dadosDia.length > 0 ? (
                    <div className="h-64 w-full">
                      <ResponsiveContainer width="100%" height="100%">
                        {modoGraficoDiario === 'evolucao' ? (
                          <AreaChart data={metricasFaturamento.dadosDia}>
                            <defs>
                              <linearGradient id="crCorLucro" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="5%" stopColor="#10B981" stopOpacity={0.45} />
                                <stop offset="95%" stopColor="#10B981" stopOpacity={0.03} />
                              </linearGradient>
                              <linearGradient id="crCorFat" x1="0" y1="0" x2="0" y2="1">
                                <stop offset="5%" stopColor="#2563EB" stopOpacity={0.35} />
                                <stop offset="95%" stopColor="#2563EB" stopOpacity={0.03} />
                              </linearGradient>
                            </defs>
                            <CartesianGrid strokeDasharray="3 3" vertical={false} />
                            <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                            <YAxis tick={{ fontSize: 11 }} />
                            <Tooltip
                              formatter={(val: unknown, name: unknown) => [
                                formatarMoeda(Number(val) || 0),
                                name === 'lucro' ? 'Lucro Bruto' : 'Faturamento Bruto',
                              ]}
                            />
                            <Legend
                              formatter={(v) =>
                                v === 'lucro' ? 'Lucro Bruto' : 'Faturamento Bruto'
                              }
                            />
                            <Area
                              type="monotone"
                              dataKey="faturamento"
                              stroke="#2563EB"
                              strokeWidth={2.5}
                              fill="url(#crCorFat)"
                            />
                            <Area
                              type="monotone"
                              dataKey="lucro"
                              stroke="#10B981"
                              strokeWidth={2.5}
                              fill="url(#crCorLucro)"
                            />
                          </AreaChart>
                        ) : (
                          <BarChart data={metricasFaturamento.dadosDia}>
                            <CartesianGrid strokeDasharray="3 3" vertical={false} />
                            <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                            <YAxis tick={{ fontSize: 11 }} />
                            <Tooltip formatter={(val) => formatarMoeda(Number(val) || 0)} />
                            <Legend />
                            <Bar
                              dataKey="os"
                              name="Ordens de Serviço"
                              fill="#0284c7"
                              radius={[4, 4, 0, 0]}
                            />
                            <Bar
                              dataKey="balcao"
                              name="Venda Balcão"
                              fill="#10b981"
                              radius={[4, 4, 0, 0]}
                            />
                          </BarChart>
                        )}
                      </ResponsiveContainer>
                    </div>
                  ) : (
                    <div className="h-64 flex items-center justify-center text-slate-400 text-xs">
                      Nenhuma venda ou recebimento de OS no período selecionado.
                    </div>
                  )}
                </div>

                {/* PIZZA FORMAS DE PAGAMENTO */}
                <div className="bg-white border border-slate-200 p-4 rounded-2xl shadow-xs flex flex-col">
                  <h3 className="text-sm font-extrabold text-slate-900 mb-2">
                    Receita por Forma de Pagamento
                  </h3>
                  {metricasFaturamento.dadosForma.length > 0 ? (
                    <div className="h-64 flex-1">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie
                            data={metricasFaturamento.dadosForma}
                            dataKey="value"
                            nameKey="name"
                            cx="50%"
                            cy="50%"
                            innerRadius={45}
                            outerRadius={80}
                            paddingAngle={4}
                          >
                            {metricasFaturamento.dadosForma.map((item, idx) => (
                              <Cell key={idx} fill={item.cor} />
                            ))}
                          </Pie>
                          <Tooltip formatter={(val) => formatarMoeda(Number(val) || 0)} />
                          <Legend />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                  ) : (
                    <div className="h-64 flex items-center justify-center text-slate-400 text-xs">
                      Sem dados de pagamento neste período.
                    </div>
                  )}
                </div>
              </div>

              {/* DESPESAS OPERACIONAIS POR CATEGORIA */}
              {metricasFaturamento.despesasPorCategoria.length > 0 && (
                <div className="bg-white border border-slate-200 p-4 rounded-2xl shadow-xs space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-extrabold text-slate-900">
                      Despesas Operacionais por Categoria ({despesasNoPeriodo.length} lançamentos)
                    </h3>
                    <div className="text-xs font-bold text-slate-600">
                      Pagas:{' '}
                      <b className="text-emerald-700">
                        {formatarMoeda(metricasFaturamento.despesasPagas)}
                      </b>{' '}
                      • Em aberto:{' '}
                      <b className="text-rose-700">
                        {formatarMoeda(metricasFaturamento.despesasPendentes)}
                      </b>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
                    {metricasFaturamento.despesasPorCategoria.map((d) => {
                      const pct =
                        metricasFaturamento.totalDespesas > 0
                          ? (d.valor / metricasFaturamento.totalDespesas) * 100
                          : 0;
                      return (
                        <div
                          key={d.categoria}
                          className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1.5"
                        >
                          <div className="flex justify-between font-bold text-slate-800">
                            <span>
                              {d.categoria} ({d.qtd})
                            </span>
                            <span>
                              {formatarMoeda(d.valor)} ({pct.toFixed(0)}%)
                            </span>
                          </div>
                          <div className="h-2 rounded-full bg-slate-200 overflow-hidden">
                            <div
                              className="h-full bg-rose-500 rounded-full"
                              style={{ width: `${Math.min(100, Math.max(pct, 3))}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ========================================================== */}
          {/* ABA 2: HISTÓRICO DE VENDAS & CUPONS (ESTILO COMPLETO)      */}
          {/* ========================================================== */}
          {abaAtiva === 'vendas' && (
            <div className="space-y-4">
              {/* Botões rápidos sincronizados por Forma de Pagamento */}
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                {[
                  {
                    id: 'todas' as const,
                    label: 'Todas',
                    info: totaisRapidosFormaPgto.todas,
                    corAtivo: 'bg-slate-900 text-white border-slate-900',
                  },
                  {
                    id: 'pix' as const,
                    label: '📱 PIX',
                    info: totaisRapidosFormaPgto.pix,
                    corAtivo: 'bg-emerald-600 text-white border-emerald-700',
                  },
                  {
                    id: 'dinheiro' as const,
                    label: '💵 Dinheiro',
                    info: totaisRapidosFormaPgto.dinheiro,
                    corAtivo: 'bg-slate-700 text-white border-slate-800',
                  },
                  {
                    id: 'cartoes' as const,
                    label: '💳 Cartões',
                    info: totaisRapidosFormaPgto.cartoes,
                    corAtivo: 'bg-blue-600 text-white border-blue-700',
                  },
                  {
                    id: 'fiado' as const,
                    label: '📝 Fiado',
                    info: totaisRapidosFormaPgto.fiado,
                    corAtivo: 'bg-rose-600 text-white border-rose-700',
                  },
                ].map((btn) => (
                  <button
                    key={btn.id}
                    type="button"
                    onClick={() => setFormaPgtoFiltro(btn.id)}
                    className={`p-2.5 rounded-xl border text-left cursor-pointer transition ${
                      formaPgtoFiltro === btn.id
                        ? btn.corAtivo
                        : 'bg-white border-slate-200 hover:bg-slate-50 text-slate-800'
                    }`}
                  >
                    <div className="text-[11px] font-bold opacity-90">{btn.label}</div>
                    <div className="text-sm font-black font-mono mt-0.5">
                      {formatarMoeda(btn.info.total)}
                    </div>
                    <div className="text-[10px] opacity-80">{btn.info.qtd} atendimentos</div>
                  </button>
                ))}
              </div>

              {/* Barra de Filtros e CSV */}
              <div className="bg-white border border-slate-200 rounded-2xl p-3.5 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="relative flex-1 min-w-[220px]">
                    <Search size={15} className="absolute left-3 top-2.5 text-slate-400" />
                    <input
                      type="text"
                      value={buscaVendas}
                      onChange={(e) => setBuscaVendas(e.target.value)}
                      placeholder="Buscar por nº venda, nº OS, cliente, operador, peça ou serviço..."
                      className="w-full pl-9 pr-3 py-2 border border-slate-300 rounded-xl text-xs"
                    />
                  </div>
                  <button
                    type="button"
                    onClick={() => exportarVendasCSV(vendasFiltradasAba)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer"
                  >
                    <Download size={14} />
                    <span>Exportar Vendas (CSV)</span>
                  </button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                  <select
                    value={origemFiltro}
                    onChange={(e) => setOrigemFiltro(e.target.value as typeof origemFiltro)}
                    className="border border-slate-300 rounded-lg p-2 font-semibold bg-white"
                  >
                    <option value="todas">Origem: OS + Balcão</option>
                    <option value="os">🔧 Somente OS</option>
                    <option value="balcao">🛒 Somente Balcão</option>
                  </select>

                  <select
                    value={statusVendaFiltro}
                    onChange={(e) =>
                      setStatusVendaFiltro(e.target.value as typeof statusVendaFiltro)
                    }
                    className="border border-slate-300 rounded-lg p-2 font-semibold bg-white"
                  >
                    <option value="todas">Status: Todas</option>
                    <option value="concluida">✅ Concluídas</option>
                    <option value="estornada">↩️ Estornadas</option>
                  </select>

                  <select
                    value={operadorFiltro}
                    onChange={(e) => setOperadorFiltro(e.target.value)}
                    className="border border-slate-300 rounded-lg p-2 font-semibold bg-white"
                  >
                    <option value="todos">Todos os Operadores</option>
                    {equipe.map((op) => (
                      <option key={op.id} value={op.id}>
                        {op.nome}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Cards Expansíveis */}
              <div className="space-y-2.5">
                {vendasPaginadas.length > 0 ? (
                  vendasPaginadas.map((v) => {
                    const m = calcularMetricasVenda(v, mapaCusto);
                    const expandida = vendaExpandidaId === v.id;
                    const ehOs = v.origem === 'os';
                    return (
                      <div
                        key={v.id}
                        className={`border rounded-2xl overflow-hidden transition ${
                          v.status === 'estornada'
                            ? 'bg-rose-50/70 border-rose-200'
                            : ehOs
                              ? 'bg-sky-50/40 border-sky-200'
                              : 'bg-white border-slate-200'
                        }`}
                      >
                        <div className="p-3.5 flex flex-wrap items-center justify-between gap-3">
                          <div>
                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="font-black text-sm text-slate-900">
                                {formatarNumeroVenda(v.numeroVenda)}
                              </span>
                              <span
                                className={`text-[10px] font-extrabold px-2 py-0.5 rounded-full border ${
                                  ehOs
                                    ? 'bg-sky-100 text-sky-800 border-sky-200'
                                    : 'bg-indigo-100 text-indigo-800 border-indigo-200'
                                }`}
                              >
                                {ehOs && v.osNumero
                                  ? `🔧 ${formatarNumeroOs(v.osNumero)}`
                                  : '🛒 Balcão'}
                              </span>
                              <span
                                className={`text-[10px] font-bold px-2 py-0.5 rounded-full ${
                                  m.estornada
                                    ? 'bg-rose-100 text-rose-700'
                                    : 'bg-emerald-100 text-emerald-700'
                                }`}
                              >
                                {m.estornada ? 'Estornada' : 'Concluída'}
                              </span>
                            </div>
                            <div className="text-xs text-slate-600 mt-0.5">
                              {formatarDataIsoParaBr(v.data)} {v.hora} •{' '}
                              <b>{v.clienteNome || 'Consumidor'}</b> • {v.operadorNome} •{' '}
                              <span className="uppercase font-bold">
                                {CORES_FORMA_PGTO[v.formaPagamento]?.label || v.formaPagamento}
                              </span>
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-3">
                            <div className="text-right">
                              <div className="text-[10px] text-slate-500">Total</div>
                              <div className="font-black text-sm text-slate-900">
                                {formatarMoeda(m.valorTotal)}
                              </div>
                            </div>

                            {m.estornada ? (
                              <div className="bg-rose-100 border border-rose-200 px-2.5 py-1 rounded-xl text-right">
                                <div className="text-[10px] font-extrabold text-rose-700">
                                  Venda Estornada
                                </div>
                                <div className="text-xs font-black font-mono text-rose-800">
                                  Lucro R$ 0,00
                                </div>
                              </div>
                            ) : (
                              <div className="bg-emerald-50 border border-emerald-300 px-2.5 py-1 rounded-xl text-right">
                                <div className="text-[10px] font-extrabold text-emerald-700">
                                  Só Lucro Real
                                </div>
                                <div className="text-xs font-black font-mono text-emerald-800">
                                  +{formatarMoeda(m.lucroReal)} ({m.margemPercentual.toFixed(0)}%)
                                </div>
                              </div>
                            )}

                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                onClick={() => onVerCupom(v)}
                                title="Ver Cupom"
                                className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700 cursor-pointer"
                              >
                                <Printer size={14} />
                              </button>
                              {podeEstornar && v.status === 'concluida' && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setVendaEstornar(v);
                                    setMotivoEstorno('');
                                    setErroEstorno('');
                                  }}
                                  title="Estornar Venda"
                                  className="p-2 rounded-xl bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 cursor-pointer"
                                >
                                  <RotateCcw size={14} />
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => setVendaExpandidaId(expandida ? null : v.id)}
                                title="Expandir itens"
                                className="p-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700 cursor-pointer"
                              >
                                {expandida ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
                              </button>
                            </div>
                          </div>
                        </div>

                        {expandida && (
                          <div className="p-3.5 bg-slate-50 border-t border-slate-200 space-y-2 text-xs">
                            {m.estornada && (
                              <div className="p-2 rounded-lg bg-rose-100/80 border border-rose-200 text-rose-800">
                                <b>Motivo do estorno:</b> {v.motivoEstorno || 'Não informado'}
                                {v.operadorEstornoNome ? ` • Por: ${v.operadorEstornoNome}` : ''}
                                {v.dataEstorno ? ` em ${v.dataEstorno}` : ''}
                              </div>
                            )}
                            <div className="font-bold text-slate-600 uppercase text-[11px]">
                              Itens da venda ({v.itens.length}):
                            </div>
                            <div className="space-y-1.5">
                              {v.itens.map((it, idx) => {
                                const { custo: custoUnit } = obterCustoUnitarioItem(it, mapaCusto);
                                const custoTotalItem = custoUnit * it.quantidade;
                                const lucroItem = it.subtotal - custoTotalItem;
                                const margemItem =
                                  it.subtotal > 0 ? (lucroItem / it.subtotal) * 100 : 0;
                                return (
                                  <div
                                    key={idx}
                                    className="flex flex-wrap items-center justify-between gap-2 p-2 rounded-lg bg-white border border-slate-200"
                                  >
                                    <div>
                                      <span className="font-bold text-slate-900">
                                        {it.quantidade}x {it.nome}
                                      </span>
                                      <div className="text-[10px] text-slate-500">
                                        Cód: {it.codigo} •{' '}
                                        {it.tipo === 'servico' ? 'Serviço / Mão de obra' : 'Peça / Acessório'}
                                      </div>
                                    </div>
                                    <div className="flex items-center gap-4 text-right">
                                      <div>
                                        <div className="font-bold text-slate-800">
                                          Venda: {formatarMoeda(it.subtotal)}
                                        </div>
                                        <div className="text-[10px] text-slate-500">
                                          Custo: {formatarMoeda(custoTotalItem)}
                                        </div>
                                      </div>
                                      <div
                                        className={`font-extrabold ${
                                          m.estornada ? 'text-rose-600' : 'text-emerald-700'
                                        }`}
                                      >
                                        {m.estornada
                                          ? 'Estornado'
                                          : `+${formatarMoeda(lucroItem)} (${margemItem.toFixed(0)}%)`}
                                      </div>
                                    </div>
                                  </div>
                                );
                              })}
                            </div>
                          </div>
                        )}
                      </div>
                    );
                  })
                ) : (
                  <div className="p-8 text-center bg-white border border-slate-200 rounded-2xl text-xs text-slate-500">
                    Nenhuma venda ou recebimento encontrado com os filtros aplicados.
                  </div>
                )}
              </div>

              {totalPaginasVendas > 1 && (
                <div className="flex items-center justify-center gap-2 pt-1 text-xs">
                  <button
                    type="button"
                    disabled={paginaVendasSegura <= 1}
                    onClick={() => setPaginaVendas((p) => Math.max(1, p - 1))}
                    className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 disabled:opacity-40 cursor-pointer"
                  >
                    Anterior
                  </button>
                  <span className="text-slate-600 font-semibold">
                    Página {paginaVendasSegura} de {totalPaginasVendas}
                  </span>
                  <button
                    type="button"
                    disabled={paginaVendasSegura >= totalPaginasVendas}
                    onClick={() => setPaginaVendas((p) => Math.min(totalPaginasVendas, p + 1))}
                    className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 disabled:opacity-40 cursor-pointer"
                  >
                    Próxima
                  </button>
                </div>
              )}
            </div>
          )}

          {/* ========================================================== */}
          {/* ABA 3: INTELIGÊNCIA DE OS & BANCADA                        */}
          {/* ========================================================== */}
          {abaAtiva === 'os' && (
            <div className="space-y-4">
              {/* 4 KPIs de Bancada */}
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="bg-white border border-slate-200 p-3.5 rounded-2xl">
                  <div className="text-[11px] font-bold text-slate-500 uppercase">
                    OS no Período
                  </div>
                  <div className="text-2xl font-black text-slate-900 mt-0.5">
                    {metricasOs.totalOs}
                  </div>
                  <div className="text-[11px] text-sky-700 font-bold">
                    {metricasOs.emAberto} em bancada/abertas • {metricasOs.aguardandoPeca} aguard.
                    peça
                  </div>
                </div>
                <div className="bg-white border border-slate-200 p-3.5 rounded-2xl">
                  <div className="text-[11px] font-bold text-slate-500 uppercase">
                    Faturamento & Ticket OS
                  </div>
                  <div className="text-2xl font-black text-sky-700 mt-0.5">
                    {formatarMoeda(metricasOs.faturamentoOs)}
                  </div>
                  <div className="text-[11px] text-slate-600">
                    Peças: {formatarMoeda(metricasOs.valorPecasOs)} • M.O.:{' '}
                    {formatarMoeda(metricasOs.valorServicosOs)}
                  </div>
                </div>
                <div className="bg-white border border-emerald-200 p-3.5 rounded-2xl">
                  <div className="text-[11px] font-bold text-emerald-700 uppercase">
                    Conversão / Conclusão
                  </div>
                  <div className="text-2xl font-black text-emerald-700 mt-0.5">
                    {metricasOs.taxaConversao.toFixed(1)}%
                  </div>
                  <div className="text-[11px] text-slate-600">
                    {metricasOs.entregues + metricasOs.prontas} concluídas •{' '}
                    {metricasOs.semConserto} sem conserto
                  </div>
                </div>
                <div className="bg-white border border-amber-200 p-3.5 rounded-2xl">
                  <div className="text-[11px] font-bold text-amber-800 uppercase">
                    Retornos & Atrasos
                  </div>
                  <div className="text-2xl font-black text-rose-700 mt-0.5">
                    {metricasOs.retornosGarantia} retorno(s)
                  </div>
                  <div className="text-[11px] text-slate-600">
                    Taxa garantia: {metricasOs.taxaRetornoGarantia.toFixed(1)}% •{' '}
                    <b>{metricasOs.atrasadas}</b> atrasadas
                  </div>
                </div>
              </div>

              {/* Rankings Lado a Lado */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5">
                  <h3 className="text-xs font-extrabold text-slate-800 uppercase">
                    📱 Top Marcas & Modelos Atendidos
                  </h3>
                  {metricasOs.topMarcasModelos.length > 0 ? (
                    <div className="space-y-1.5">
                      {metricasOs.topMarcasModelos.map((m, idx) => (
                        <div
                          key={m.nome}
                          className="flex items-center justify-between p-2 rounded-xl bg-slate-50 border border-slate-200 text-xs"
                        >
                          <span className="font-bold text-slate-800">
                            #{idx + 1} {m.nome}
                          </span>
                          <span className="text-slate-600 font-semibold">
                            <b>{m.qtd} OS</b> • {formatarMoeda(m.valorTotal)}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-400">Sem OS registradas neste período.</p>
                  )}
                </div>

                <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-2.5">
                  <h3 className="text-xs font-extrabold text-slate-800 uppercase">
                    🔧 Serviços & Peças Campeões em OS
                  </h3>
                  {metricasOs.topServicosPecasOs.length > 0 ? (
                    <div className="space-y-1.5">
                      {metricasOs.topServicosPecasOs.map((it, idx) => (
                        <div
                          key={it.nome}
                          className="flex items-center justify-between p-2 rounded-xl bg-slate-50 border border-slate-200 text-xs"
                        >
                          <span className="font-bold text-slate-800 truncate pr-2">
                            #{idx + 1} {it.nome}
                          </span>
                          <span className="text-emerald-700 font-extrabold shrink-0">
                            {it.qtd}x • {formatarMoeda(it.valorTotal)}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p className="text-xs text-slate-400">
                      Nenhum serviço ou peça lançado em OS neste período.
                    </p>
                  )}
                </div>
              </div>

              {/* Lista Filtrada de OS */}
              <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
                <div className="p-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 flex-1">
                    <div className="relative min-w-[200px] flex-1">
                      <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
                      <input
                        type="text"
                        value={buscaOs}
                        onChange={(e) => setBuscaOs(e.target.value)}
                        placeholder="Buscar OS, cliente, marca, modelo ou IMEI..."
                        className="w-full pl-8 pr-3 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                      />
                    </div>
                    <select
                      value={statusOsFiltro}
                      onChange={(e) =>
                        setStatusOsFiltro(e.target.value as 'todos' | StatusOrdemServico)
                      }
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-bold bg-white"
                    >
                      <option value="todos">Todos Status</option>
                      {ORDEM_STATUS_OS.map((st) => (
                        <option key={st} value={st}>
                          {STATUS_OS_META[st].label}
                        </option>
                      ))}
                    </select>
                    <select
                      value={tecnicoOsFiltro}
                      onChange={(e) => setTecnicoOsFiltro(e.target.value)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs font-bold bg-white"
                    >
                      <option value="todos">Todos Técnicos</option>
                      {equipe.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.nome}
                        </option>
                      ))}
                    </select>
                  </div>
                  <button
                    type="button"
                    onClick={() => exportarOrdensServicoCSV(ordensFiltradasAba)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold cursor-pointer"
                  >
                    <Download size={13} />
                    <span>Exportar OS (CSV)</span>
                  </button>
                </div>

                <div className="divide-y divide-slate-200">
                  {ordensFiltradasAba.length > 0 ? (
                    ordensFiltradasAba.map((o) => {
                      const st = STATUS_OS_META[o.status];
                      return (
                        <div
                          key={o.id}
                          className="p-3 flex flex-wrap items-center justify-between gap-2 text-xs hover:bg-slate-50"
                        >
                          <div>
                            <div className="font-extrabold text-slate-900 flex flex-wrap items-center gap-1.5">
                              <span>{formatarNumeroOs(o.numero)}</span>
                              <span>— {o.clienteNome}</span>
                              <span
                                className="px-2 py-0.5 rounded-full text-[10px] font-extrabold border"
                                style={{
                                  backgroundColor: st.bg,
                                  color: st.cor,
                                  borderColor: st.borda,
                                }}
                              >
                                {st.labelCurto}
                              </span>
                              {o.ehRetornoGarantia && (
                                <span className="px-1.5 py-0.5 rounded bg-rose-100 text-rose-800 text-[10px] font-bold">
                                  Garantia
                                </span>
                              )}
                            </div>
                            <div className="text-slate-600 mt-0.5">
                              {o.aparelho.tipo} • {o.aparelho.marca} {o.aparelho.modelo} • Entrada:{' '}
                              {formatarDataIsoParaBr(o.dataAbertura)}
                              {o.tecnicoNome ? ` • Técnico: ${o.tecnicoNome}` : ''}
                            </div>
                          </div>
                          <div className="flex items-center gap-2.5">
                            <span className="font-black text-slate-900">
                              {formatarMoeda(o.valorTotal)}
                            </span>
                            {onAbrirOs && (
                              <button
                                type="button"
                                onClick={() => {
                                  onFechar();
                                  onAbrirOs(o);
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-50 border border-sky-200 text-sky-800 font-bold cursor-pointer"
                              >
                                <ExternalLink size={12} />
                                <span>Abrir OS</span>
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })
                  ) : (
                    <div className="p-6 text-center text-xs text-slate-400">
                      Nenhuma OS localizada para os filtros selecionados.
                    </div>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* ========================================================== */}
          {/* ABA 4: PRODUÇÃO & COMISSÕES TÉCNICOS                       */}
          {/* ========================================================== */}
          {abaAtiva === 'tecnicos' && (
            <div className="space-y-4">
              {dadosGraficoTecnicos.length > 0 && (
                <div className="bg-white border border-slate-200 rounded-2xl p-4 h-72 flex flex-col">
                  <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                    <h3 className="text-xs font-extrabold text-slate-800 uppercase">
                      Comparativo por Técnico: Mão de Obra vs Peças
                    </h3>
                    <button
                      type="button"
                      onClick={() =>
                        exportarProducaoTecnicosCSV(
                          metricasOs.producaoTecnicos.map((t) => ({
                            nome: t.membro.nome,
                            cargo: t.membro.cargo,
                            totalOs: t.totalOs,
                            emAberto: t.emAberto,
                            concluidas: t.concluidas,
                            retornos: t.retornos,
                            receitaServicos: t.receitaServicos,
                            receitaPecas: t.receitaPecas,
                            receitaTotal: t.receitaTotal,
                            percentualComissao: Number(t.membro.comissaoPercentual || 0),
                            comissaoEstimada: t.comissaoEstimada,
                          }))
                        )
                      }
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-bold cursor-pointer"
                    >
                      <Download size={13} />
                      <span>Exportar Produção CSV</span>
                    </button>
                  </div>
                  <div className="flex-1 min-h-0">
                    <ResponsiveContainer width="100%" height="100%">
                      <BarChart data={dadosGraficoTecnicos}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} />
                        <XAxis dataKey="nome" tick={{ fontSize: 11 }} />
                        <YAxis tick={{ fontSize: 11 }} />
                        <Tooltip formatter={(val) => formatarMoeda(Number(val) || 0)} />
                        <Legend />
                        <Bar
                          dataKey="maoDeObra"
                          name="Mão de Obra"
                          fill="#0284c7"
                          radius={[4, 4, 0, 0]}
                        />
                        <Bar dataKey="pecas" name="Peças" fill="#10b981" radius={[4, 4, 0, 0]} />
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              )}

              <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
                <div className="p-3 bg-slate-50 border-b border-slate-200 flex items-center gap-2 text-xs font-extrabold text-slate-700">
                  <Wrench size={14} className="text-sky-600" />
                  <span>Desempenho & Comissão Estimada por Técnico (sobre Mão de Obra)</span>
                </div>
                <div className="divide-y divide-slate-200">
                  {metricasOs.producaoTecnicos.map((item) => (
                    <div
                      key={item.membro.id}
                      className="p-3.5 flex flex-wrap items-center justify-between gap-3 text-xs"
                    >
                      <div>
                        <div className="font-black text-sm text-slate-900">
                          {item.membro.nome}{' '}
                          <span className="text-xs font-semibold text-slate-500">
                            ({item.membro.cargo})
                          </span>
                        </div>
                        <div className="text-slate-600 mt-0.5">
                          OS: <b>{item.totalOs}</b> • Em bancada: <b>{item.emAberto}</b> •
                          Prontas/Entregues: <b className="text-emerald-700">{item.concluidas}</b>{' '}
                          • Retornos: <b className="text-rose-700">{item.retornos}</b>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-4 text-right">
                        <div>
                          <div className="text-[11px] text-slate-500">Serviços (Mão de Obra)</div>
                          <div className="font-extrabold text-slate-900">
                            {formatarMoeda(item.receitaServicos)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-slate-500">Peças</div>
                          <div className="font-extrabold text-slate-900">
                            {formatarMoeda(item.receitaPecas)}
                          </div>
                        </div>
                        <div>
                          <div className="text-[11px] text-slate-500">Total OS</div>
                          <div className="font-black text-sky-700">
                            {formatarMoeda(item.receitaTotal)}
                          </div>
                        </div>
                        <div className="bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1.5">
                          <div className="text-[10px] font-bold text-emerald-700">
                            Comissão ({item.membro.comissaoPercentual || 0}%)
                          </div>
                          <div className="font-black text-emerald-900">
                            {formatarMoeda(item.comissaoEstimada)}
                          </div>
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {/* ========================================================== */}
          {/* ABA 5: ESTOQUE DE PEÇAS & LUCRO PROJETADO                  */}
          {/* ========================================================== */}
          {abaAtiva === 'estoque' && (
            <div className="space-y-4">
              <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
                <div className="bg-white border border-slate-200 p-3.5 rounded-2xl">
                  <div className="text-[11px] font-bold text-slate-500 uppercase">
                    Itens / Unidades Físicas
                  </div>
                  <div className="text-xl font-black text-slate-900 mt-0.5">
                    {metricasEstoque.totalCadastrados} itens
                  </div>
                  <div className="text-[11px] text-slate-500">
                    {metricasEstoque.totalUnidades} un físicas em estoque
                  </div>
                </div>
                <div className="bg-rose-50/60 border border-rose-200 p-3.5 rounded-2xl">
                  <div className="text-[11px] font-bold text-rose-800 uppercase">
                    Capital em Custo
                  </div>
                  <div className="text-xl font-black text-rose-700 mt-0.5">
                    {formatarMoeda(metricasEstoque.valorCusto)}
                  </div>
                  <div className="text-[11px] text-rose-700/80">Investido em peças</div>
                </div>
                <div className="bg-sky-50/60 border border-sky-200 p-3.5 rounded-2xl">
                  <div className="text-[11px] font-bold text-sky-800 uppercase">
                    Potencial de Venda
                  </div>
                  <div className="text-xl font-black text-sky-700 mt-0.5">
                    {formatarMoeda(metricasEstoque.valorVenda)}
                  </div>
                  <div className="text-[11px] text-sky-700/80">Faturamento projetado</div>
                </div>
                <div className="bg-emerald-50 border-2 border-emerald-300 p-3.5 rounded-2xl">
                  <div className="text-[11px] font-bold text-emerald-800 uppercase">
                    Lucro Projetado Estoque
                  </div>
                  <div className="text-xl font-black text-emerald-700 mt-0.5">
                    {formatarMoeda(metricasEstoque.lucroProjetado)}
                  </div>
                  <div className="text-[11px] text-emerald-800/80">
                    {metricasEstoque.baixos} item(ns) no mínimo • {metricasEstoque.zerados} zerado(s)
                  </div>
                </div>
              </div>

              <div className="bg-[#EAE5DD] border border-stone-300 rounded-2xl p-3 flex flex-wrap items-center justify-between gap-2">
                <div className="relative flex-1 min-w-[200px]">
                  <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
                  <input
                    type="text"
                    value={buscaEstoque}
                    onChange={(e) => setBuscaEstoque(e.target.value)}
                    placeholder="Buscar peça, código, modelo compatível ou gaveta..."
                    className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-300 text-xs bg-white"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5 text-xs">
                  {(
                    [
                      { id: 'todos' as const, label: 'Todos' },
                      { id: 'zerados' as const, label: `🚨 Zerados (${metricasEstoque.zerados})` },
                      { id: 'baixo' as const, label: `📉 Baixo (${metricasEstoque.baixos})` },
                      { id: 'peca' as const, label: '🔧 Peças' },
                      { id: 'acessorio' as const, label: '🎧 Acessórios' },
                      { id: 'servico' as const, label: '🛠️ Serviços' },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setFiltroEstoque(f.id)}
                      className={`px-2.5 py-1.5 rounded-lg font-bold cursor-pointer ${
                        filtroEstoque === f.id
                          ? 'bg-sky-600 text-white'
                          : 'bg-white border border-slate-300 text-slate-700'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => exportarEstoqueCSV(estoqueFiltrado)}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-bold cursor-pointer"
                >
                  <Download size={13} />
                  <span>Exportar Estoque CSV</span>
                </button>
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[10px] font-bold">
                    <tr>
                      <th className="p-3">Peça / Serviço</th>
                      <th className="p-3">Código / Local</th>
                      <th className="p-3">Categoria / Tipo</th>
                      <th className="p-3 text-right">Saldo / Mín</th>
                      <th className="p-3 text-right">P. Custo</th>
                      <th className="p-3 text-right">P. Venda</th>
                      <th className="p-3 text-right">Lucro Unit.</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {estoquePaginado.map((it) => {
                      const ilim = ehItemEstoqueIlimitado(it);
                      const lucroUnit = it.precoVenda - it.precoCusto;
                      const margemUnit = it.precoVenda > 0 ? (lucroUnit / it.precoVenda) * 100 : 0;
                      const baixo = !ilim && it.quantidade <= it.estoqueMinimo;
                      return (
                        <tr key={it.id} className="hover:bg-slate-50">
                          <td className="p-3">
                            <div className="font-bold text-slate-900">{it.nome}</div>
                            {it.modeloCompativel && (
                              <div className="text-[10px] text-slate-500">
                                Compatível: {it.modeloCompativel}
                              </div>
                            )}
                          </td>
                          <td className="p-3 text-slate-600">
                            <div className="font-mono">{it.codigo}</div>
                            {it.localizacao && (
                              <div className="text-[10px] text-slate-400">{it.localizacao}</div>
                            )}
                          </td>
                          <td className="p-3 text-slate-600">
                            <div>{it.categoria}</div>
                            <span className="text-[10px] uppercase font-bold text-slate-400">
                              {it.tipo}
                            </span>
                          </td>
                          <td
                            className={`p-3 text-right font-extrabold ${
                              baixo ? 'text-rose-600' : 'text-slate-900'
                            }`}
                          >
                            {ilim ? '∞ Serviço' : `${it.quantidade} (Mín: ${it.estoqueMinimo})`}
                          </td>
                          <td className="p-3 text-right text-rose-600">
                            {formatarMoeda(it.precoCusto)}
                          </td>
                          <td className="p-3 text-right text-sky-700 font-bold">
                            {formatarMoeda(it.precoVenda)}
                          </td>
                          <td className="p-3 text-right font-extrabold text-emerald-700">
                            +{formatarMoeda(lucroUnit)} ({margemUnit.toFixed(0)}%)
                          </td>
                        </tr>
                      );
                    })}
                    {estoquePaginado.length === 0 && (
                      <tr>
                        <td colSpan={7} className="p-6 text-center text-slate-400">
                          Nenhum item encontrado com os filtros atuais.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>

              {totalPaginasEstoque > 1 && (
                <div className="flex items-center justify-between text-xs text-slate-600">
                  <span>
                    Exibindo {(paginaEstoqueSegura - 1) * itensPorPaginaEstoque + 1}–
                    {Math.min(paginaEstoqueSegura * itensPorPaginaEstoque, estoqueFiltrado.length)}{' '}
                    de {estoqueFiltrado.length} itens
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      disabled={paginaEstoqueSegura <= 1}
                      onClick={() => setPaginaEstoque((p) => Math.max(1, p - 1))}
                      className="px-3 py-1 rounded-lg bg-white border border-slate-300 disabled:opacity-40 cursor-pointer"
                    >
                      Anterior
                    </button>
                    <span>
                      Página {paginaEstoqueSegura} de {totalPaginasEstoque}
                    </span>
                    <button
                      type="button"
                      disabled={paginaEstoqueSegura >= totalPaginasEstoque}
                      onClick={() => setPaginaEstoque((p) => Math.min(totalPaginasEstoque, p + 1))}
                      className="px-3 py-1 rounded-lg bg-white border border-slate-300 disabled:opacity-40 cursor-pointer"
                    >
                      Próxima
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* ========================================================== */}
          {/* ABA 6: AUDITORIA LOCAL                                     */}
          {/* ========================================================== */}
          {abaAtiva === 'auditoria' && (
            <div className="space-y-4">
              <div className="bg-white border border-slate-200 rounded-2xl p-3.5 flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap items-center gap-2 flex-1">
                  <div className="relative flex-1 min-w-[200px]">
                    <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
                    <input
                      type="text"
                      value={buscaAuditoria}
                      onChange={(e) => setBuscaAuditoria(e.target.value)}
                      placeholder="Buscar por ação, operador ou detalhes..."
                      className="w-full pl-8 pr-3 py-1.5 rounded-xl border border-slate-300 text-xs"
                    />
                  </div>
                  <select
                    value={operadorAuditoria}
                    onChange={(e) => setOperadorAuditoria(e.target.value)}
                    className="px-2.5 py-1.5 rounded-xl border border-slate-300 text-xs font-bold"
                  >
                    <option value="todos">Todos os Operadores</option>
                    {equipe.map((op) => (
                      <option key={op.id} value={op.id}>
                        {op.nome}
                      </option>
                    ))}
                  </select>
                </div>

                <button
                  type="button"
                  onClick={() => exportarAuditoriaCSV(logsFiltrados)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-slate-900 text-white text-xs font-bold cursor-pointer"
                >
                  <Download size={13} />
                  <span>Exportar Auditoria (CSV)</span>
                </button>
              </div>

              <div className="bg-white border border-slate-200 rounded-2xl overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-600 uppercase text-[10px] font-bold">
                    <tr>
                      <th className="p-3">Data / Hora</th>
                      <th className="p-3">Operador</th>
                      <th className="p-3">Ação</th>
                      <th className="p-3">Detalhes</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {logsFiltrados.length > 0 ? (
                      logsFiltrados.map((l) => (
                        <tr key={l.id} className="hover:bg-slate-50">
                          <td className="p-3 font-mono text-slate-600 whitespace-nowrap">
                            {l.dataHora}
                          </td>
                          <td className="p-3 font-bold text-slate-900">{l.operadorNome}</td>
                          <td className="p-3">
                            <span className="px-2 py-0.5 rounded bg-sky-50 border border-sky-200 text-sky-800 font-bold text-[11px]">
                              {l.acao}
                            </span>
                          </td>
                          <td className="p-3 text-slate-700">{l.detalhes}</td>
                        </tr>
                      ))
                    ) : (
                      <tr>
                        <td colSpan={4} className="p-6 text-center text-slate-400">
                          Nenhum evento de auditoria registrado ainda.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* MODAL DEDICADO DE CONFIRMAÇÃO DE ESTORNO */}
      {vendaEstornar && (
        <div
          className="fixed inset-0 flex items-center justify-center bg-black/60 backdrop-blur-xs p-4"
          style={{ zIndex: 9999 }}
          onClick={() => setVendaEstornar(null)}
        >
          <div
            className="bg-white border border-slate-200 rounded-2xl max-w-md w-full p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2.5 text-rose-600">
              <AlertTriangle size={22} />
              <h3 className="text-base font-black text-slate-900">
                Estornar Venda {formatarNumeroVenda(vendaEstornar.numeroVenda)}?
              </h3>
            </div>
            <p className="text-xs text-slate-600 leading-relaxed">
              O valor de <b>{formatarMoeda(vendaEstornar.valorTotal)}</b> será cancelado e as peças
              vendidas no balcão retornarão ao estoque local.
            </p>
            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Motivo do Cancelamento / Estorno *
              </label>
              <input
                type="text"
                autoFocus
                value={motivoEstorno}
                onChange={(e) => {
                  setMotivoEstorno(e.target.value);
                  setErroEstorno('');
                }}
                placeholder="Ex: Cliente desistiu, forma de pagamento lançada errada..."
                className="w-full border border-slate-300 rounded-xl p-2.5 text-xs"
              />
              {erroEstorno && <p className="text-xs text-rose-600 font-bold mt-1">{erroEstorno}</p>}
            </div>
            <div className="flex justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setVendaEstornar(null)}
                className="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-xs font-bold cursor-pointer"
              >
                Voltar
              </button>
              <button
                type="button"
                onClick={() => {
                  if (!motivoEstorno.trim()) {
                    setErroEstorno('Informe o motivo do estorno para registrar na auditoria.');
                    return;
                  }
                  onEstornarVenda(vendaEstornar.id, motivoEstorno.trim());
                  setVendaEstornar(null);
                }}
                className="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold cursor-pointer"
              >
                Confirmar Estorno
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
