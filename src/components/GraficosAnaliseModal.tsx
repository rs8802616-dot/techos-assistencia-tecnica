import React, { useEffect, useMemo, useState } from 'react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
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
  Check,
  ClipboardCopy,
  ExternalLink,
  PackagePlus,
  Search,
  ShieldAlert,
  TrendingUp,
  Wrench,
  X,
} from 'lucide-react';
import {
  DespesaOperacional,
  ItemEstoque,
  MembroEquipe,
  OrdemServico,
  Venda,
} from '../types';
import { formatarMoeda, formatarNumeroOs, formatarNumeroVenda, STATUS_OS_META } from '../utils/formatters';
import {
  adicionarDiasIso,
  formatarDataIsoParaBr,
  obterDataLocalISO,
} from '../lib/dateUtils';
import { useVoltarHierarquico } from '../hooks/useVoltarHierarquico';
import {
  calcularInteligenciaAssistencia,
  calcularMetricasOsBancada,
  calcularMetricasVenda,
  calcularPeriodoAnterior,
  construirMapaCustoPorCodigo,
  ehItemEstoqueIlimitado,
  estaNoPeriodo,
  obterCustoUnitarioItem,
  parseDataVenda,
  PeriodoFiltroRelatorio,
} from '../utils/relatoriosFinanceiros';

interface GraficosAnaliseModalProps {
  visivel: boolean;
  nomeLoja: string;
  vendas: Venda[];
  ordens: OrdemServico[];
  estoque: ItemEstoque[];
  despesas: DespesaOperacional[];
  equipe: MembroEquipe[];
  onFechar: () => void;
  onAbrirReposicao?: () => void;
  onAbrirOs?: (os: OrdemServico) => void;
}

type AbaBI =
  | 'grafico'
  | 'formas_pgto'
  | 'estornos_garantias'
  | 'estoque_chart'
  | 'ranking'
  | 'inteligencia';

const CORES_CATEGORIA = [
  '#0284C7',
  '#10B981',
  '#F59E0B',
  '#8B5CF6',
  '#EF4444',
  '#EC4899',
  '#14B8A6',
  '#6366F1',
];

function obterCorCategoria(nome: string, idx: number): string {
  let hash = 0;
  for (let i = 0; i < nome.length; i++) {
    hash = nome.charCodeAt(i) + ((hash << 5) - hash);
  }
  return CORES_CATEGORIA[Math.abs(hash + idx) % CORES_CATEGORIA.length];
}

function formatarEixoYCompacto(v: unknown): string {
  const num = Number(v) || 0;
  if (num >= 1000000) return `R$${(num / 1000000).toFixed(1)}M`;
  if (num >= 1000) {
    const k = num / 1000;
    return k % 1 === 0 ? `R$${k}k` : `R$${k.toFixed(1)}k`;
  }
  return `R$${num}`;
}

export const GraficosAnaliseModal: React.FC<GraficosAnaliseModalProps> = ({
  visivel,
  nomeLoja,
  vendas,
  ordens,
  estoque,
  despesas,
  equipe,
  onFechar,
  onAbrirReposicao,
  onAbrirOs,
}) => {
  const [abaAtiva, setAbaAtiva] = useState<AbaBI>('grafico');
  const [chartKey, setChartKey] = useState(0);

  const hojeIso = obterDataLocalISO();
  const seteDiasAtrasIso = adicionarDiasIso(hojeIso, -6);
  const trintaDiasAtrasIso = adicionarDiasIso(hojeIso, -29);
  const inicioAnoIso = `${hojeIso.slice(0, 4)}-01-01`;

  // Aba 1: BI Principal
  const [periodoFiltro, setPeriodoFiltro] = useState<'hoje' | '7dias' | '30dias' | 'ano' | 'tudo' | 'custom'>('30dias');
  const [dataInicioCustom, setDataInicioCustom] = useState<string>(trintaDiasAtrasIso);
  const [dataFimCustom, setDataFimCustom] = useState<string>(hojeIso);
  const [tipoCurva, setTipoCurva] = useState<'area' | 'barras' | 'linha'>('area');
  const [modoSerieCurva, setModoSerieCurva] = useState<'fat_lucro' | 'so_fat' | 'os_balcao'>('fat_lucro');
  const [metricaTop, setMetricaTop] = useState<'faturamento' | 'quantidade'>('faturamento');
  const [categoriaTop, setCategoriaTop] = useState<string>('Todas');
  const [buscaTabela, setBuscaTabela] = useState<string>('');
  const [copiadoFeedback, setCopiadoFeedback] = useState(false);

  // Aba 2: Formas de Pagamento
  const [periodoFormaPgto, setPeriodoFormaPgto] = useState<PeriodoFiltroRelatorio>('mes');

  // Aba 3: Estornos & Garantias
  const [agrupamentoEstorno, setAgrupamentoEstorno] = useState<'dia' | 'semana' | 'mes' | 'ano'>('mes');

  // Aba 5: Ranking Top 10
  const [periodoRanking, setPeriodoRanking] = useState<'hoje' | '7dias' | '30dias' | 'ano' | 'todos'>('todos');
  const [ordenacaoRanking, setOrdenacaoRanking] = useState<'unidades' | 'faturamento'>('unidades');

  useVoltarHierarquico(visivel, onFechar);

  useEffect(() => {
    if (!visivel) return;
    const t = window.setTimeout(() => {
      setChartKey((k) => k + 1);
      try {
        window.dispatchEvent(new Event('resize'));
      } catch {
        // ignore
      }
    }, 70);
    return () => window.clearTimeout(t);
  }, [visivel, abaAtiva, periodoFiltro, periodoFormaPgto, agrupamentoEstorno]);

  const mapaCusto = useMemo(() => construirMapaCustoPorCodigo(estoque), [estoque]);
  const mapaEstoqueMeta = useMemo(() => {
    const mapa = new Map<string, ItemEstoque>();
    for (const it of estoque || []) {
      if (it.id) mapa.set(it.id, it);
      if (it.codigo) mapa.set(it.codigo.trim(), it);
    }
    return mapa;
  }, [estoque]);

  const vendasValidas = useMemo(
    () => (vendas || []).filter((v) => v && v.status !== 'estornada'),
    [vendas]
  );
  const vendasEstornadas = useMemo(
    () => (vendas || []).filter((v) => v && v.status === 'estornada'),
    [vendas]
  );

  // Período efetivo para Aba 1 (BI)
  const periodoEfetivoBI: PeriodoFiltroRelatorio = useMemo(() => {
    if (periodoFiltro === 'tudo') return 'todos';
    if (periodoFiltro === 'custom') return 'personalizado';
    return periodoFiltro;
  }, [periodoFiltro]);

  const vendasPainel = useMemo(
    () =>
      vendasValidas.filter((v) =>
        estaNoPeriodo(
          parseDataVenda(v),
          periodoEfetivoBI,
          new Date(),
          dataInicioCustom,
          dataFimCustom
        )
      ),
    [vendasValidas, periodoEfetivoBI, dataInicioCustom, dataFimCustom]
  );

  const ordensPainel = useMemo(
    () =>
      (ordens || []).filter((o) =>
        estaNoPeriodo(
          parseDataVenda({
            timestamp: o.timestampAbertura,
            data: o.dataAbertura,
            hora: o.horaAbertura,
          }),
          periodoEfetivoBI,
          new Date(),
          dataInicioCustom,
          dataFimCustom
        )
      ),
    [ordens, periodoEfetivoBI, dataInicioCustom, dataFimCustom]
  );

  const despesasPainel = useMemo(
    () =>
      (despesas || []).filter((d) =>
        estaNoPeriodo(
          parseDataVenda({ data: d.data }),
          periodoEfetivoBI,
          new Date(),
          dataInicioCustom,
          dataFimCustom
        )
      ),
    [despesas, periodoEfetivoBI, dataInicioCustom, dataFimCustom]
  );

  // Variação vs período anterior
  const variacaoPercentual = useMemo(() => {
    const fatAtual = vendasPainel.reduce((a, v) => a + (Number(v.valorTotal) || 0), 0);
    if (periodoFiltro === 'tudo' || !dataInicioCustom || !dataFimCustom) return 0;
    const { inicioAnteriorIso, fimAnteriorIso } = calcularPeriodoAnterior(
      dataInicioCustom,
      dataFimCustom
    );
    const vendasAnteriores = vendasValidas.filter((v) =>
      estaNoPeriodo(
        parseDataVenda(v),
        'personalizado',
        new Date(),
        inicioAnteriorIso,
        fimAnteriorIso
      )
    );
    const fatAnterior = vendasAnteriores.reduce((a, v) => a + (Number(v.valorTotal) || 0), 0);
    if (fatAnterior <= 0) return fatAtual > 0 ? 100 : 0;
    return Number((((fatAtual - fatAnterior) / fatAnterior) * 100).toFixed(1));
  }, [vendasPainel, vendasValidas, periodoFiltro, dataInicioCustom, dataFimCustom]);

  // Agregados da Aba 1 (BI)
  const dadosBI = useMemo(() => {
    let faturamentoTotal = 0;
    let custoTotal = 0;
    const mapaDia = new Map<
      string,
      { data: string; faturamento: number; lucro: number; os: number; balcao: number }
    >();
    const mapaItens = new Map<
      string,
      {
        codigo: string;
        nome: string;
        categoria: string;
        qtdVendida: number;
        faturamentoTotal: number;
        custoTotal: number;
      }
    >();
    const mapaCategorias = new Map<string, number>();

    for (const v of vendasPainel) {
      const m = calcularMetricasVenda(v, mapaCusto);
      faturamentoTotal += m.valorTotal;
      custoTotal += m.custoTotal;

      const atualDia = mapaDia.get(v.data) || {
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
      mapaDia.set(v.data, atualDia);

      for (const it of v.itens || []) {
        const metaEst =
          (it.estoqueItemId ? mapaEstoqueMeta.get(it.estoqueItemId) : undefined) ||
          mapaEstoqueMeta.get(String(it.codigo || '').trim());
        const categoria =
          metaEst?.categoria || (it.tipo === 'servico' ? 'Serviços / Mão de Obra' : 'Peças & Acessórios');
        const chave = it.codigo || it.nome;
        const { custo } = obterCustoUnitarioItem(it, mapaCusto);
        const sub = Number(it.subtotal) || (Number(it.preco_unitario) || 0) * (Number(it.quantidade) || 0);
        const q = Number(it.quantidade) || 0;

        const atualItem = mapaItens.get(chave) || {
          codigo: it.codigo,
          nome: it.nome,
          categoria,
          qtdVendida: 0,
          faturamentoTotal: 0,
          custoTotal: 0,
        };
        atualItem.qtdVendida += q;
        atualItem.faturamentoTotal += sub;
        atualItem.custoTotal += custo * q;
        mapaItens.set(chave, atualItem);

        mapaCategorias.set(categoria, (mapaCategorias.get(categoria) || 0) + sub);
      }
    }

    const totalDespesas = despesasPainel.reduce((a, d) => a + (Number(d.valor) || 0), 0);
    const lucroLiquidoReal = Number((faturamentoTotal - custoTotal - totalDespesas).toFixed(2));
    const margemLiquida = faturamentoTotal > 0 ? (lucroLiquidoReal / faturamentoTotal) * 100 : 0;
    const ticketMedio = vendasPainel.length > 0 ? faturamentoTotal / vendasPainel.length : 0;

    const dadosCurva = Array.from(mapaDia.values())
      .sort((a, b) => a.data.localeCompare(b.data))
      .map((d) => ({
        ...d,
        label: formatarDataIsoParaBr(d.data).slice(0, 5),
        faturamento: Number(d.faturamento.toFixed(2)),
        lucro: Number(d.lucro.toFixed(2)),
        os: Number(d.os.toFixed(2)),
        balcao: Number(d.balcao.toFixed(2)),
      }));

    const itensAgregados = Array.from(mapaItens.values())
      .map((i) => ({
        ...i,
        precoMedio: i.qtdVendida > 0 ? i.faturamentoTotal / i.qtdVendida : 0,
        lucroEstimado: i.faturamentoTotal - i.custoTotal,
        porcentagemTotal:
          faturamentoTotal > 0 ? (i.faturamentoTotal / faturamentoTotal) * 100 : 0,
      }))
      .sort((a, b) => b.faturamentoTotal - a.faturamentoTotal);

    const itemCampeao = itensAgregados[0] || null;
    const categoriasDisponiveis = [
      'Todas',
      ...Array.from(new Set(itensAgregados.map((i) => i.categoria))),
    ];

    const topProdutosFiltrados = itensAgregados
      .filter((i) => categoriaTop === 'Todas' || i.categoria === categoriaTop)
      .sort((a, b) =>
        metricaTop === 'faturamento'
          ? b.faturamentoTotal - a.faturamentoTotal
          : b.qtdVendida - a.qtdVendida
      )
      .slice(0, 6);

    const dadosCategorias = Array.from(mapaCategorias.entries())
      .map(([nome, valor], idx) => ({
        nome,
        valor: Number(valor.toFixed(2)),
        porcentagem: faturamentoTotal > 0 ? Math.round((valor / faturamentoTotal) * 100) : 0,
        cor: obterCorCategoria(nome, idx),
      }))
      .sort((a, b) => b.valor - a.valor);

    // Horários de Pico (Balcão + Abertura OS)
    const faixasMap = [
      { faixa: '08h–10h', min: 8, max: 10, qtd: 0 },
      { faixa: '10h–12h', min: 10, max: 12, qtd: 0 },
      { faixa: '12h–14h', min: 12, max: 14, qtd: 0 },
      { faixa: '14h–16h', min: 14, max: 16, qtd: 0 },
      { faixa: '16h–18h', min: 16, max: 18, qtd: 0 },
      { faixa: '18h–20h', min: 18, max: 20, qtd: 0 },
      { faixa: 'Outros', min: -1, max: -1, qtd: 0 },
    ];
    const somarHorario = (dt: Date | null) => {
      if (!dt) return;
      const h = dt.getHours();
      const slot = faixasMap.find((f) => f.min >= 0 && h >= f.min && h < f.max);
      if (slot) slot.qtd += 1;
      else faixasMap[faixasMap.length - 1].qtd += 1;
    };
    vendasPainel.forEach((v) => somarHorario(parseDataVenda(v)));
    ordensPainel.forEach((o) =>
      somarHorario(
        parseDataVenda({
          timestamp: o.timestampAbertura,
          data: o.dataAbertura,
          hora: o.horaAbertura,
        })
      )
    );
    const maxAtendFaixa = Math.max(0, ...faixasMap.map((f) => f.qtd));
    const faixaPico = faixasMap.find((f) => f.qtd === maxAtendFaixa && f.qtd > 0)?.faixa || '';
    const faixasComCor = faixasMap.map((f) => ({
      ...f,
      cor:
        f.qtd > 0 && f.qtd === maxAtendFaixa
          ? '#DC2626'
          : f.qtd >= maxAtendFaixa * 0.65 && f.qtd > 0
            ? '#F59E0B'
            : '#3B82F6',
    }));

    return {
      faturamentoTotal: Number(faturamentoTotal.toFixed(2)),
      custoTotal: Number(custoTotal.toFixed(2)),
      totalDespesas: Number(totalDespesas.toFixed(2)),
      lucroLiquidoReal,
      margemLiquida,
      ticketMedio,
      volumeAtendimentos: vendasPainel.length,
      itemCampeao,
      dadosCurva,
      itensAgregados,
      categoriasDisponiveis,
      topProdutosFiltrados,
      dadosCategorias,
      horariosPico: {
        faixas: faixasComCor,
        maxAtendFaixa,
        faixaPico,
      },
    };
  }, [
    vendasPainel,
    ordensPainel,
    despesasPainel,
    mapaCusto,
    mapaEstoqueMeta,
    categoriaTop,
    metricaTop,
  ]);

  const tabelaAnaliticaFiltrada = useMemo(() => {
    const t = buscaTabela.trim().toLowerCase();
    if (!t) return dadosBI.itensAgregados;
    return dadosBI.itensAgregados.filter(
      (i) =>
        i.nome.toLowerCase().includes(t) ||
        i.codigo.toLowerCase().includes(t) ||
        i.categoria.toLowerCase().includes(t)
    );
  }, [dadosBI.itensAgregados, buscaTabela]);

  // Aba 2 & Painel de Reconciliação: Formas de Pagamento
  const calcularFormasPagamento = (listaVendas: Venda[]) => {
    const grupos: Record<
      string,
      { nome: string; valor: number; qtd: number; cor: string; icone: string }
    > = {
      pix: { nome: 'PIX (Instantâneo)', valor: 0, qtd: 0, cor: '#10B981', icone: '📱' },
      dinheiro: { nome: 'Dinheiro Físico', valor: 0, qtd: 0, cor: '#6B7280', icone: '💵' },
      cartao_credito: { nome: 'Cartão de Crédito', valor: 0, qtd: 0, cor: '#2563EB', icone: '💳' },
      cartao_debito: { nome: 'Cartão de Débito', valor: 0, qtd: 0, cor: '#D97706', icone: '💳' },
      fiado: { nome: 'Fiado (A Prazo)', valor: 0, qtd: 0, cor: '#DC2626', icone: '📝' },
    };

    for (const v of listaVendas) {
      const g = grupos[v.formaPagamento];
      if (!g) continue;
      g.valor += Number(v.valorTotal) || 0;
      g.qtd += 1;
    }

    const totalGeral = listaVendas.reduce((a, v) => a + (Number(v.valorTotal) || 0), 0);
    const totalQtd = listaVendas.length;
    const ticketMedioGeral = totalQtd > 0 ? totalGeral / totalQtd : 0;

    const lista = Object.entries(grupos)
      .filter(([, g]) => g.qtd > 0 || g.valor > 0)
      .map(([chave, g]) => ({
        chave,
        ...g,
        valor: Number(g.valor.toFixed(2)),
        porcentagem: totalGeral > 0 ? (g.valor / totalGeral) * 100 : 0,
        ticketMedio: g.qtd > 0 ? g.valor / g.qtd : 0,
      }))
      .sort((a, b) => b.valor - a.valor);

    const valorAVista = grupos.pix.valor + grupos.dinheiro.valor;
    const pctAVista = totalGeral > 0 ? (valorAVista / totalGeral) * 100 : 0;
    const valorFiado = grupos.fiado.valor;
    const pctFiado = totalGeral > 0 ? (valorFiado / totalGeral) * 100 : 0;
    const lider = lista[0] || null;
    const maiorTicket = [...lista].sort((a, b) => b.ticketMedio - a.ticketMedio)[0] || null;

    return {
      lista,
      totalGeral,
      totalQtd,
      ticketMedioGeral,
      lider,
      maiorTicket,
      valorAVista,
      pctAVista,
      valorFiado,
      pctFiado,
    };
  };

  const reconciliacaoPainel = useMemo(
    () => calcularFormasPagamento(vendasPainel),
    [vendasPainel]
  );

  const dadosFormasPgtoAba = useMemo(() => {
    const filtradas = vendasValidas.filter((v) =>
      estaNoPeriodo(parseDataVenda(v), periodoFormaPgto)
    );
    return calcularFormasPagamento(filtradas);
  }, [vendasValidas, periodoFormaPgto]);

  // Aba 3: Estornos & Garantias
  const dadosEstornosGarantias = useMemo(() => {
    const mapa = new Map<string, { label: string; estornado: number }>();
    for (const v of vendasEstornadas) {
      const dt = parseDataVenda(v);
      const dataStr = v.data || (dt ? obterDataLocalISO(dt) : '');
      let chave = dataStr;
      let label = formatarDataIsoParaBr(dataStr).slice(0, 5);
      if (agrupamentoEstorno === 'semana' && dt) {
        const inicioSem = adicionarDiasIso(obterDataLocalISO(dt), -dt.getDay());
        chave = inicioSem;
        label = `Sem ${formatarDataIsoParaBr(inicioSem).slice(0, 5)}`;
      } else if (agrupamentoEstorno === 'mes' && dataStr.length >= 7) {
        chave = dataStr.slice(0, 7);
        label = `${dataStr.slice(5, 7)}/${dataStr.slice(0, 4)}`;
      } else if (agrupamentoEstorno === 'ano' && dataStr.length >= 4) {
        chave = dataStr.slice(0, 4);
        label = chave;
      }
      const atual = mapa.get(chave) || { label, estornado: 0 };
      atual.estornado += Number(v.valorTotal) || 0;
      mapa.set(chave, atual);
    }

    const totalDevolvido = vendasEstornadas.reduce((a, v) => a + (Number(v.valorTotal) || 0), 0);
    const graficoEstornos = Array.from(mapa.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([, v]) => ({ ...v, estornado: Number(v.estornado.toFixed(2)) }));

    const retornos = (ordens || []).filter((o) => Boolean(o.ehRetornoGarantia));
    const semConserto = (ordens || []).filter((o) => o.status === 'sem_conserto');
    const entregues = (ordens || []).filter(
      (o) => o.status === 'entregue' || o.status === 'pronto'
    );
    const inteligenciaTemp = calcularInteligenciaAssistencia(
      estoque,
      vendasValidas,
      ordens,
      hojeIso
    );

    const comparativoBancada = [
      { label: 'Entregues / Prontas', qtd: entregues.length, cor: '#10B981' },
      { label: 'Retornos Garantia', qtd: retornos.length, cor: '#D97706' },
      { label: 'Sem Conserto', qtd: semConserto.length, cor: '#DC2626' },
    ];

    const listaRiscos = [...retornos, ...semConserto].sort(
      (a, b) => (b.timestampAbertura || 0) - (a.timestampAbertura || 0)
    );

    return {
      totalDevolvido,
      graficoEstornos,
      retornosCount: retornos.length,
      semConsertoCount: semConserto.length,
      garantiasVencendo15d: inteligenciaTemp.alertasBancada.garantiasVencendo15d,
      comparativoBancada,
      listaRiscos,
    };
  }, [vendasEstornadas, agrupamentoEstorno, ordens, estoque, vendasValidas, hojeIso]);

  // Aba 4: Visão Geral do Estoque
  const dadosEstoqueBI = useMemo(() => {
    const fisicos = (estoque || []).filter((e) => e.ativo !== false && !ehItemEstoqueIlimitado(e));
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

    const mapaCat = new Map<string, { categoria: string; custo: number; venda: number }>();
    for (const item of fisicos) {
      const cat = item.categoria || 'Outros';
      const atual = mapaCat.get(cat) || { categoria: cat, custo: 0, venda: 0 };
      atual.custo += (Number(item.precoCusto) || 0) * (Number(item.quantidade) || 0);
      atual.venda += (Number(item.precoVenda) || 0) * (Number(item.quantidade) || 0);
      mapaCat.set(cat, atual);
    }

    const porCategoria = Array.from(mapaCat.values())
      .map((c) => ({
        categoria: c.categoria,
        custo: Number(c.custo.toFixed(2)),
        venda: Number(c.venda.toFixed(2)),
      }))
      .sort((a, b) => b.venda - a.venda);

    const maiorCapital = [...fisicos]
      .map((e) => ({
        ...e,
        capitalCusto: Number(((Number(e.precoCusto) || 0) * (Number(e.quantidade) || 0)).toFixed(2)),
      }))
      .sort((a, b) => b.capitalCusto - a.capitalCusto)
      .slice(0, 10);

    const abaixoMinimo = fisicos
      .filter((e) => e.quantidade <= e.estoqueMinimo)
      .sort((a, b) => a.quantidade - b.quantidade);

    return {
      totalPecas: fisicos.length,
      totalUnidades,
      valorCusto,
      valorVenda,
      lucroProjetado,
      porCategoria,
      maiorCapital,
      abaixoMinimo,
    };
  }, [estoque]);

  // Aba 5: Ranking Top 10
  const dadosRanking = useMemo(() => {
    const filtradas = vendasValidas.filter((v) =>
      estaNoPeriodo(parseDataVenda(v), periodoRanking)
    );
    const mapa = new Map<
      string,
      { codigo: string; nome: string; categoria: string; qtd: number; faturamento: number }
    >();

    for (const v of filtradas) {
      for (const it of v.itens || []) {
        const chave = it.codigo || it.nome;
        const atual = mapa.get(chave) || {
          codigo: it.codigo,
          nome: it.nome,
          categoria: it.tipo === 'servico' ? 'Serviço' : 'Peça/Acessório',
          qtd: 0,
          faturamento: 0,
        };
        atual.qtd += Number(it.quantidade) || 0;
        atual.faturamento +=
          Number(it.subtotal) || (Number(it.preco_unitario) || 0) * (Number(it.quantidade) || 0);
        mapa.set(chave, atual);
      }
    }

    const todos = Array.from(mapa.values());
    const metricaVal = (x: (typeof todos)[number]) =>
      ordenacaoRanking === 'unidades' ? x.qtd : x.faturamento;

    const maisVendidos = [...todos].sort((a, b) => metricaVal(b) - metricaVal(a)).slice(0, 10);
    const menosVendidos = [...todos].sort((a, b) => metricaVal(a) - metricaVal(b)).slice(0, 10);

    return {
      totalDistintos: todos.length,
      maisVendidos,
      menosVendidos,
      maxMais: maisVendidos[0] ? Math.max(1, metricaVal(maisVendidos[0])) : 1,
      maxMenos:
        menosVendidos.length > 0
          ? Math.max(1, ...menosVendidos.map((x) => metricaVal(x)))
          : 1,
    };
  }, [vendasValidas, periodoRanking, ordenacaoRanking]);

  // Aba 6: Inteligência (Dono)
  const inteligenciaDono = useMemo(
    () => calcularInteligenciaAssistencia(estoque, vendasValidas, ordens, hojeIso),
    [estoque, vendasValidas, ordens, hojeIso]
  );

  const metricasOsGeral = useMemo(
    () => calcularMetricasOsBancada(ordens, equipe, 'todos'),
    [ordens, equipe]
  );

  const handleCopiarResumoBI = async () => {
    const linhas = [
      `📊 *PAINEL BI — ${nomeLoja.toUpperCase()}*`,
      `📅 Intervalo: ${periodoFiltro === 'tudo' ? 'Todo o Histórico' : `${formatarDataIsoParaBr(dataInicioCustom)} até ${formatarDataIsoParaBr(dataFimCustom)}`}`,
      `💵 *Faturamento:* ${formatarMoeda(dadosBI.faturamentoTotal)} (${variacaoPercentual >= 0 ? '+' : ''}${variacaoPercentual.toFixed(1)}% vs anterior)`,
      `💰 *Lucro Líquido Real:* ${formatarMoeda(dadosBI.lucroLiquidoReal)} (${dadosBI.margemLiquida.toFixed(1)}%)`,
      `🧾 *Atendimentos:* ${dadosBI.volumeAtendimentos} • Ticket Médio: ${formatarMoeda(dadosBI.ticketMedio)}`,
      dadosBI.itemCampeao
        ? `🏆 *Campeão:* ${dadosBI.itemCampeao.nome} (${dadosBI.itemCampeao.qtdVendida}x • ${formatarMoeda(dadosBI.itemCampeao.faturamentoTotal)})`
        : '',
      dadosBI.horariosPico.faixaPico
        ? `🔥 *Horário de Pico:* ${dadosBI.horariosPico.faixaPico}`
        : '',
    ]
      .filter(Boolean)
      .join('\n');

    try {
      await navigator.clipboard.writeText(linhas);
      setCopiadoFeedback(true);
      window.setTimeout(() => setCopiadoFeedback(false), 2500);
    } catch {
      // ignore
    }
  };

  if (!visivel) return null;

  return (
    <div
      className="fixed inset-0 flex flex-col bg-slate-100 text-slate-900 overflow-hidden"
      style={{ zIndex: 9995 }}
    >
      {/* CABEÇALHO SUPERIOR */}
      <div className="shrink-0 px-4 py-3 bg-gradient-to-r from-slate-900 via-sky-950 to-slate-900 text-white flex items-center justify-between gap-3 border-b border-slate-700">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-9 h-9 rounded-xl bg-sky-500/20 border border-sky-400/40 flex items-center justify-center text-sky-300 shrink-0">
            <BarChart3 size={20} />
          </div>
          <div className="min-w-0">
            <h2 className="text-sm sm:text-base font-black truncate">
              Painel de Inteligência & Gráficos (BI) — {nomeLoja}
            </h2>
            <p className="text-[11px] text-sky-200/80 truncate">
              Análise visual de faturamento, lucro real, horários de pico, garantias, estoque e decisões de compra
            </p>
          </div>
        </div>
        <button
          type="button"
          onClick={onFechar}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-white/10 hover:bg-white/20 text-white text-xs font-extrabold border border-white/20 cursor-pointer shrink-0"
        >
          <X size={15} />
          <span>Fechar</span>
        </button>
      </div>

      {/* BARRA STICKY DE ABAS EM AZUL (#0284c7) IGUAL AO ORIGINAL */}
      <div className="shrink-0 bg-white border-b border-slate-200 px-3 sm:px-4 py-2 flex items-center gap-2 overflow-x-auto shadow-2xs">
        {(
          [
            { id: 'grafico' as const, label: 'Painel de Inteligência & Gráficos' },
            { id: 'formas_pgto' as const, label: 'Formas de Pagamento' },
            {
              id: 'estornos_garantias' as const,
              label: `Estornos, Garantias & Sem Conserto (${vendasEstornadas.length + dadosEstornosGarantias.retornosCount})`,
            },
            { id: 'estoque_chart' as const, label: 'Visão Geral do Estoque' },
            { id: 'ranking' as const, label: 'Ranking Top 10' },
            { id: 'inteligencia' as const, label: '💡 Inteligência (Dono)' },
          ] as const
        ).map((tab) => {
          const ativa = abaAtiva === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setAbaAtiva(tab.id)}
              style={{
                background: ativa ? '#0284c7' : '#ffffff',
                color: ativa ? '#ffffff' : '#334155',
                borderColor: ativa ? '#0284c7' : '#e2e8f0',
              }}
              className="px-3.5 py-2 rounded-lg border text-xs font-extrabold whitespace-nowrap cursor-pointer transition shrink-0"
            >
              {tab.label}
            </button>
          );
        })}
      </div>

      {/* CONTEÚDO ROLÁVEL */}
      <div className="flex-1 overflow-y-auto p-3.5 sm:p-5 space-y-4">
        {/* ============================================================ */}
        {/* ABA 1: PAINEL DE INTELIGÊNCIA & GRÁFICOS (BI)                */}
        {/* ============================================================ */}
        {abaAtiva === 'grafico' && (
          <div className="space-y-4">
            {/* Cabeçalho de Filtros BI */}
            <div className="bg-[#E4E3E0] border border-slate-300 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3 shadow-2xs">
              <div>
                <h1 className="text-sm sm:text-base font-black text-slate-900 flex items-center gap-2">
                  <span className="bg-sky-100 text-sky-700 px-2 py-0.5 rounded-md text-xs font-black">
                    BI
                  </span>
                  PAINEL DE INTELIGÊNCIA DA ASSISTÊNCIA TÉCNICA
                </h1>
                <p className="text-xs text-slate-600 mt-0.5">
                  Curva de faturamento e lucro real, pico da bancada/balcão e ranking de peças e serviços.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <div className="inline-flex items-center gap-1.5 bg-white border border-slate-300 rounded-lg px-2 py-1 text-xs">
                  <input
                    type="date"
                    value={dataInicioCustom}
                    onChange={(e) => {
                      setDataInicioCustom(e.target.value);
                      setPeriodoFiltro('custom');
                    }}
                    className="outline-none font-semibold text-slate-800"
                  />
                  <span className="text-slate-400">até</span>
                  <input
                    type="date"
                    value={dataFimCustom}
                    onChange={(e) => {
                      setDataFimCustom(e.target.value);
                      setPeriodoFiltro('custom');
                    }}
                    className="outline-none font-semibold text-slate-800"
                  />
                  <button
                    type="button"
                    onClick={() => setPeriodoFiltro('custom')}
                    className="px-2 py-0.5 rounded bg-slate-100 text-[10px] font-black text-slate-800 cursor-pointer"
                  >
                    FILTRAR
                  </button>
                </div>

                <div className="inline-flex border border-slate-300 rounded-lg overflow-hidden bg-white">
                  {[
                    { id: 'hoje' as const, label: 'Hoje', ini: hojeIso },
                    { id: '7dias' as const, label: '7 Dias', ini: seteDiasAtrasIso },
                    { id: '30dias' as const, label: '30 Dias', ini: trintaDiasAtrasIso },
                    { id: 'ano' as const, label: 'Ano', ini: inicioAnoIso },
                    { id: 'tudo' as const, label: 'Tudo', ini: '' },
                  ].map((p, idx, arr) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setPeriodoFiltro(p.id);
                        if (p.ini) {
                          setDataInicioCustom(p.ini);
                          setDataFimCustom(hojeIso);
                        }
                      }}
                      className={`px-2.5 py-1.5 text-xs font-extrabold cursor-pointer ${
                        idx < arr.length - 1 ? 'border-r border-slate-200' : ''
                      } ${
                        periodoFiltro === p.id
                          ? 'bg-[#0284c7] text-white'
                          : 'bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>

                <button
                  type="button"
                  onClick={handleCopiarResumoBI}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-extrabold text-white cursor-pointer ${
                    copiadoFeedback ? 'bg-emerald-600' : 'bg-[#0284c7] hover:bg-sky-700'
                  }`}
                >
                  {copiadoFeedback ? <Check size={13} /> : <ClipboardCopy size={13} />}
                  <span>{copiadoFeedback ? 'COPIADO!' : 'COPIAR RESUMO'}</span>
                </button>
              </div>
            </div>

            {vendasPainel.length === 0 && vendasValidas.length > 0 && periodoFiltro !== 'tudo' && (
              <div className="bg-blue-50 border border-blue-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 text-xs text-blue-900 font-semibold">
                <span>
                  Nenhum atendimento concluído neste intervalo — há <b>{vendasValidas.length}</b>{' '}
                  registro(s) no histórico total.
                </span>
                <button
                  type="button"
                  onClick={() => setPeriodoFiltro('tudo')}
                  className="px-3 py-1.5 rounded-lg bg-[#0284c7] text-white font-bold cursor-pointer"
                >
                  Ver Todo o Histórico
                </button>
              </div>
            )}

            {/* 4 KPIs Executivos */}
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs">
                <div className="text-[11px] font-extrabold text-slate-500 uppercase">
                  Faturamento Total
                </div>
                <div className="text-2xl font-black font-mono text-slate-900 mt-1">
                  {formatarMoeda(dadosBI.faturamentoTotal)}
                </div>
                <div
                  className={`text-xs font-extrabold mt-1 ${
                    variacaoPercentual >= 0 ? 'text-emerald-700' : 'text-rose-600'
                  }`}
                >
                  {periodoFiltro === 'tudo'
                    ? 'Histórico consolidado'
                    : `${variacaoPercentual >= 0 ? '↗ +' : '↘ '}${variacaoPercentual.toFixed(1)}% vs período anterior`}
                </div>
              </div>

              <div className="bg-emerald-50/70 border border-emerald-200 rounded-xl p-4 shadow-2xs">
                <div className="text-[11px] font-extrabold text-emerald-800 uppercase">
                  Lucro Líquido Real
                </div>
                <div
                  className={`text-2xl font-black font-mono mt-1 ${
                    dadosBI.lucroLiquidoReal < 0 ? 'text-rose-700' : 'text-emerald-700'
                  }`}
                >
                  {formatarMoeda(dadosBI.lucroLiquidoReal)}
                </div>
                <div className="text-xs font-bold text-emerald-800 mt-1">
                  Margem líquida: {dadosBI.margemLiquida.toFixed(1)}% (após peças e despesas)
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs">
                <div className="text-[11px] font-extrabold text-slate-500 uppercase">
                  Atendimentos & Ticket Médio
                </div>
                <div className="text-2xl font-black font-mono text-sky-700 mt-1">
                  {formatarMoeda(dadosBI.ticketMedio)}
                </div>
                <div className="text-xs font-bold text-slate-600 mt-1">
                  {dadosBI.volumeAtendimentos} venda(s)/OS finalizadas no período
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs">
                <div className="text-[11px] font-extrabold text-slate-500 uppercase">
                  Serviço / Peça Campeão
                </div>
                <div
                  className="text-base font-black text-slate-900 mt-1.5 truncate"
                  title={dadosBI.itemCampeao?.nome || 'Sem dados'}
                >
                  {dadosBI.itemCampeao ? dadosBI.itemCampeao.nome : 'Nenhum item no período'}
                </div>
                <div className="text-xs font-bold text-sky-700 font-mono mt-1">
                  {dadosBI.itemCampeao
                    ? `${dadosBI.itemCampeao.qtdVendida}x • ${formatarMoeda(dadosBI.itemCampeao.faturamentoTotal)}`
                    : 'Sem vendas'}
                </div>
              </div>
            </div>

            {/* Curva de Faturamento & Lucro */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 shadow-2xs space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-black text-slate-900">
                    CURVA DE FATURAMENTO & LUCRO POR PERÍODO
                  </h3>
                  <p className="text-xs text-slate-500">
                    Acompanhe a evolução diária das receitas de OS e vendas de balcão.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex border border-slate-300 rounded-lg overflow-hidden text-xs font-extrabold">
                    {[
                      { id: 'fat_lucro' as const, label: 'Fat. + Lucro' },
                      { id: 'so_fat' as const, label: 'Só Faturamento' },
                      { id: 'os_balcao' as const, label: 'OS × Balcão' },
                    ].map((m, idx) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => setModoSerieCurva(m.id)}
                        className={`px-2.5 py-1 cursor-pointer ${
                          idx > 0 ? 'border-l border-slate-300' : ''
                        } ${
                          modoSerieCurva === m.id
                            ? 'bg-slate-900 text-white'
                            : 'bg-white text-slate-700'
                        }`}
                      >
                        {m.label}
                      </button>
                    ))}
                  </div>

                  <div className="inline-flex border border-slate-300 rounded-lg overflow-hidden text-xs font-extrabold">
                    {(['area', 'barras', 'linha'] as const).map((tp, idx) => (
                      <button
                        key={tp}
                        type="button"
                        onClick={() => setTipoCurva(tp)}
                        className={`px-2.5 py-1 cursor-pointer ${
                          idx > 0 ? 'border-l border-slate-300' : ''
                        } ${
                          tipoCurva === tp
                            ? 'bg-[#0284c7] text-white'
                            : 'bg-white text-slate-700'
                        }`}
                      >
                        {tp === 'area' ? 'Área' : tp === 'barras' ? 'Barras' : 'Linha'}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="h-64 w-full">
                {dadosBI.dadosCurva.length > 0 ? (
                  <ResponsiveContainer key={`curva-${chartKey}-${tipoCurva}-${modoSerieCurva}`} width="100%" height="100%">
                    {tipoCurva === 'area' ? (
                      <AreaChart data={dadosBI.dadosCurva}>
                        <defs>
                          <linearGradient id="biFat" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#0284C7" stopOpacity={0.4} />
                            <stop offset="95%" stopColor="#0284C7" stopOpacity={0.02} />
                          </linearGradient>
                          <linearGradient id="biLucro" x1="0" y1="0" x2="0" y2="1">
                            <stop offset="5%" stopColor="#10B981" stopOpacity={0.45} />
                            <stop offset="95%" stopColor="#10B981" stopOpacity={0.02} />
                          </linearGradient>
                        </defs>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} />
                        <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                        <YAxis tick={{ fontSize: 11 }} tickFormatter={formatarEixoYCompacto} />
                        <Tooltip formatter={(val) => formatarMoeda(Number(val) || 0)} />
                        <Legend />
                        {modoSerieCurva === 'os_balcao' ? (
                          <>
                            <Area type="monotone" dataKey="os" name="Ordens de Serviço" stroke="#0284C7" fill="url(#biFat)" strokeWidth={2.5} />
                            <Area type="monotone" dataKey="balcao" name="Venda Balcão" stroke="#10B981" fill="url(#biLucro)" strokeWidth={2.5} />
                          </>
                        ) : (
                          <>
                            <Area type="monotone" dataKey="faturamento" name="Faturamento Bruto" stroke="#0284C7" fill="url(#biFat)" strokeWidth={2.5} />
                            {modoSerieCurva === 'fat_lucro' && (
                              <Area type="monotone" dataKey="lucro" name="Lucro Bruto" stroke="#10B981" fill="url(#biLucro)" strokeWidth={2.5} />
                            )}
                          </>
                        )}
                      </AreaChart>
                    ) : tipoCurva === 'barras' ? (
                      <BarChart data={dadosBI.dadosCurva}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} />
                        <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                        <YAxis tick={{ fontSize: 11 }} tickFormatter={formatarEixoYCompacto} />
                        <Tooltip formatter={(val) => formatarMoeda(Number(val) || 0)} />
                        <Legend />
                        {modoSerieCurva === 'os_balcao' ? (
                          <>
                            <Bar dataKey="os" name="Ordens de Serviço" fill="#0284C7" radius={[4, 4, 0, 0]} />
                            <Bar dataKey="balcao" name="Venda Balcão" fill="#10B981" radius={[4, 4, 0, 0]} />
                          </>
                        ) : (
                          <>
                            <Bar dataKey="faturamento" name="Faturamento Bruto" fill="#0284C7" radius={[4, 4, 0, 0]} />
                            {modoSerieCurva === 'fat_lucro' && (
                              <Bar dataKey="lucro" name="Lucro Bruto" fill="#10B981" radius={[4, 4, 0, 0]} />
                            )}
                          </>
                        )}
                      </BarChart>
                    ) : (
                      <LineChart data={dadosBI.dadosCurva}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} />
                        <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                        <YAxis tick={{ fontSize: 11 }} tickFormatter={formatarEixoYCompacto} />
                        <Tooltip formatter={(val) => formatarMoeda(Number(val) || 0)} />
                        <Legend />
                        {modoSerieCurva === 'os_balcao' ? (
                          <>
                            <Line type="monotone" dataKey="os" name="Ordens de Serviço" stroke="#0284C7" strokeWidth={2.5} />
                            <Line type="monotone" dataKey="balcao" name="Venda Balcão" stroke="#10B981" strokeWidth={2.5} />
                          </>
                        ) : (
                          <>
                            <Line type="monotone" dataKey="faturamento" name="Faturamento Bruto" stroke="#0284C7" strokeWidth={2.5} />
                            {modoSerieCurva === 'fat_lucro' && (
                              <Line type="monotone" dataKey="lucro" name="Lucro Bruto" stroke="#10B981" strokeWidth={2.5} />
                            )}
                          </>
                        )}
                      </LineChart>
                    )}
                  </ResponsiveContainer>
                ) : (
                  <div className="h-full flex items-center justify-center text-xs text-slate-400">
                    Nenhum dado diário para exibir neste intervalo.
                  </div>
                )}
              </div>
            </div>

            {/* Linha do Meio: Top Peças/Serviços + Donut por Categoria */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
                <div className="p-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs sm:text-sm font-black text-slate-900">
                      TOP PEÇAS & SERVIÇOS MAIS UTILIZADOS
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Pódio dos itens com maior faturamento ou volume na assistência.
                    </p>
                  </div>
                  <div className="inline-flex border border-slate-300 rounded-lg overflow-hidden text-[11px] font-extrabold">
                    <button
                      type="button"
                      onClick={() => setMetricaTop('faturamento')}
                      className={`px-2.5 py-1 cursor-pointer ${
                        metricaTop === 'faturamento' ? 'bg-rose-600 text-white' : 'bg-white text-slate-700'
                      }`}
                    >
                      💰 Faturamento
                    </button>
                    <button
                      type="button"
                      onClick={() => setMetricaTop('quantidade')}
                      className={`px-2.5 py-1 border-l border-slate-300 cursor-pointer ${
                        metricaTop === 'quantidade' ? 'bg-blue-600 text-white' : 'bg-white text-slate-700'
                      }`}
                    >
                      📦 Qtd (un)
                    </button>
                  </div>
                </div>

                <div className="p-3.5 space-y-3">
                  <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                    {dadosBI.categoriasDisponiveis.map((cat, cIdx) => {
                      const ativa = categoriaTop === cat;
                      const corPill = cat === 'Todas' ? '#0284C7' : obterCorCategoria(cat, cIdx);
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => setCategoriaTop(cat)}
                          style={{
                            background: ativa ? corPill : '#F8FAFC',
                            color: ativa ? '#FFFFFF' : '#334155',
                            borderColor: ativa ? corPill : '#CBD5E1',
                          }}
                          className="px-2.5 py-1 rounded-full border text-[11px] font-extrabold whitespace-nowrap cursor-pointer"
                        >
                          {cat}
                        </button>
                      );
                    })}
                  </div>

                  <div className="space-y-2">
                    {dadosBI.topProdutosFiltrados.length > 0 ? (
                      dadosBI.topProdutosFiltrados.map((item, idx) => {
                        const base =
                          metricaTop === 'faturamento'
                            ? dadosBI.topProdutosFiltrados[0].faturamentoTotal
                            : dadosBI.topProdutosFiltrados[0].qtdVendida;
                        const atual =
                          metricaTop === 'faturamento' ? item.faturamentoTotal : item.qtdVendida;
                        const pct = base > 0 ? (atual / base) * 100 : 0;
                        const cor = obterCorCategoria(item.categoria, idx);
                        const medalha =
                          idx === 0 ? '🥇 #1' : idx === 1 ? '🥈 #2' : idx === 2 ? '🥉 #3' : `#${idx + 1}`;
                        return (
                          <div
                            key={`${item.codigo}_${idx}`}
                            className="p-2.5 rounded-lg border border-slate-200 bg-slate-50/60 space-y-1.5 text-xs"
                          >
                            <div className="flex items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <span className="px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 font-black text-[10px] shrink-0">
                                  {medalha}
                                </span>
                                <span className="font-extrabold text-slate-900 truncate">
                                  {item.nome}
                                </span>
                              </div>
                              <span className="font-mono font-black text-slate-900 shrink-0">
                                {metricaTop === 'faturamento'
                                  ? formatarMoeda(item.faturamentoTotal)
                                  : `${item.qtdVendida} un`}
                              </span>
                            </div>
                            <div className="h-2 rounded-full bg-slate-200 overflow-hidden">
                              <div
                                className="h-full rounded-full"
                                style={{ width: `${Math.min(100, Math.max(pct, 4))}%`, background: cor }}
                              />
                            </div>
                          </div>
                        );
                      })
                    ) : (
                      <div className="py-10 text-center text-xs text-slate-400">
                        Sem movimentação nesta categoria/período.
                      </div>
                    )}
                  </div>
                </div>
              </div>

              {/* Donut Faturamento por Categoria */}
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
                <div className="p-3.5 bg-slate-50 border-b border-slate-200">
                  <h3 className="text-xs sm:text-sm font-black text-slate-900">
                    FATURAMENTO POR CATEGORIA
                  </h3>
                  <p className="text-[11px] text-slate-500">
                    Participação de serviços, telas, baterias e acessórios na receita.
                  </p>
                </div>

                <div className="p-3.5 space-y-3">
                  <div className="h-52 relative flex items-center justify-center">
                    {dadosBI.dadosCategorias.length > 0 ? (
                      <>
                        <ResponsiveContainer key={`cat-${chartKey}`} width="100%" height="100%">
                          <PieChart>
                            <Pie
                              data={dadosBI.dadosCategorias}
                              dataKey="valor"
                              nameKey="nome"
                              innerRadius={56}
                              outerRadius={82}
                              paddingAngle={3}
                            >
                              {dadosBI.dadosCategorias.map((c, i) => (
                                <Cell key={i} fill={c.cor} stroke="#FFFFFF" strokeWidth={2} />
                              ))}
                            </Pie>
                            <Tooltip formatter={(val) => formatarMoeda(Number(val) || 0)} />
                          </PieChart>
                        </ResponsiveContainer>
                        <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                          <div className="w-24 h-24 rounded-full bg-sky-50 border border-sky-200 flex flex-col items-center justify-center text-center px-1">
                            <span className="text-[9px] font-black text-sky-700">TOTAL MIX</span>
                            <span className="text-xs font-black text-slate-900">
                              {formatarMoeda(dadosBI.faturamentoTotal)}
                            </span>
                          </div>
                        </div>
                      </>
                    ) : (
                      <div className="text-xs text-slate-400">Nenhuma categoria faturada.</div>
                    )}
                  </div>

                  <div className="space-y-1.5">
                    {dadosBI.dadosCategorias.map((cat) => (
                      <div
                        key={cat.nome}
                        className="flex items-center justify-between px-2.5 py-1.5 rounded-lg border text-xs"
                        style={{
                          background: `${cat.cor}12`,
                          borderColor: `${cat.cor}40`,
                          borderLeft: `4px solid ${cat.cor}`,
                        }}
                      >
                        <span className="font-bold text-slate-900">{cat.nome}</span>
                        <div className="flex items-center gap-2">
                          <span
                            className="px-2 py-0.5 rounded-full text-[10px] font-black text-white"
                            style={{ background: cat.cor }}
                          >
                            {cat.porcentagem}%
                          </span>
                          <span className="font-mono font-extrabold text-slate-900">
                            {formatarMoeda(cat.valor)}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            {/* Linha de Baixo: Horários de Pico + Reconciliação por Forma de Pagamento */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
                <div className="p-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs sm:text-sm font-black text-slate-900">
                      HORÁRIOS DE PICO DO BALCÃO & BANCADA
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Concentração de aberturas de OS e vendas de balcão por faixa horária.
                    </p>
                  </div>
                  <span
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-black text-white ${
                      dadosBI.horariosPico.maxAtendFaixa > 0 ? 'bg-rose-600' : 'bg-slate-500'
                    }`}
                  >
                    {dadosBI.horariosPico.maxAtendFaixa > 0
                      ? `🔥 Pico ${dadosBI.horariosPico.faixaPico}`
                      : 'Sem movimentação'}
                  </span>
                </div>
                <div className="p-3.5 space-y-2.5">
                  <div className="flex flex-wrap gap-2 text-[11px] font-bold">
                    <span className="px-2 py-0.5 rounded-full bg-rose-50 text-rose-700 border border-rose-200">
                      ● Pico Máximo
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-amber-50 text-amber-800 border border-amber-200">
                      ● Movimento Alto
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-blue-50 text-blue-700 border border-blue-200">
                      ● Horário Regular
                    </span>
                  </div>
                  <div className="h-52">
                    <ResponsiveContainer key={`pico-${chartKey}`} width="100%" height="100%">
                      <BarChart data={dadosBI.horariosPico.faixas}>
                        <CartesianGrid strokeDasharray="3 3" vertical={false} />
                        <XAxis dataKey="faixa" tick={{ fontSize: 11 }} />
                        <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                        <Tooltip formatter={(val) => [`${Number(val) || 0} atend.`, 'Volume']} />
                        <Bar dataKey="qtd" radius={[4, 4, 0, 0]}>
                          {dadosBI.horariosPico.faixas.map((f, i) => (
                            <Cell key={i} fill={f.cor} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  </div>
                </div>
              </div>

              {/* Reconciliação por Forma de Pagamento */}
              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden shadow-2xs">
                <div className="p-3.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-xs sm:text-sm font-black text-slate-900">
                      RECONCILIAÇÃO POR FORMA DE PAGAMENTO
                    </h3>
                    <p className="text-[11px] text-slate-500">
                      Recebimentos de OS + Balcão por canal no período.
                    </p>
                  </div>
                  {reconciliacaoPainel.lider && (
                    <span className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-extrabold">
                      {reconciliacaoPainel.lider.icone} {reconciliacaoPainel.lider.nome} (
                      {reconciliacaoPainel.lider.porcentagem.toFixed(0)}%)
                    </span>
                  )}
                </div>
                <div className="p-3.5 space-y-2.5">
                  {reconciliacaoPainel.lista.length > 0 ? (
                    reconciliacaoPainel.lista.map((f) => (
                      <div
                        key={f.chave}
                        className="p-2.5 rounded-lg border text-xs space-y-1.5"
                        style={{
                          background: `${f.cor}10`,
                          borderColor: `${f.cor}35`,
                        }}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-extrabold text-slate-900">
                            {f.icone} {f.nome} ({f.qtd})
                          </span>
                          <div className="flex items-center gap-2">
                            <span
                              className="px-2 py-0.5 rounded-full text-[10px] font-black text-white"
                              style={{ background: f.cor }}
                            >
                              {f.porcentagem.toFixed(1)}%
                            </span>
                            <span className="font-mono font-black text-slate-900">
                              {formatarMoeda(f.valor)}
                            </span>
                          </div>
                        </div>
                        <div className="h-2.5 rounded-full bg-white border border-slate-200 overflow-hidden">
                          <div
                            className="h-full rounded-full"
                            style={{
                              width: `${Math.min(100, Math.max(f.porcentagem, 3))}%`,
                              background: f.cor,
                            }}
                          />
                        </div>
                      </div>
                    ))
                  ) : (
                    <div className="py-10 text-center text-xs text-slate-400">
                      Nenhum pagamento registrado no período.
                    </div>
                  )}
                </div>
              </div>
            </div>

            {/* Tabela Analítica de Performance */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3 shadow-2xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-black text-slate-900">
                    TABELA ANALÍTICA DE PERFORMANCE (PEÇAS, ACESSÓRIOS & SERVIÇOS)
                  </h3>
                  <p className="text-xs text-slate-500">
                    Auditoria item a item com preço médio, receita total e participação no faturamento.
                  </p>
                </div>
                <div className="relative min-w-[220px]">
                  <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
                  <input
                    type="text"
                    value={buscaTabela}
                    onChange={(e) => setBuscaTabela(e.target.value)}
                    placeholder="Buscar peça ou serviço..."
                    className="w-full pl-8 pr-3 py-1.5 border border-slate-300 rounded-lg text-xs"
                  />
                </div>
              </div>

              <div className="overflow-x-auto border border-slate-200 rounded-lg">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 text-slate-600 font-extrabold uppercase text-[10px]">
                    <tr>
                      <th className="p-2.5">Rank</th>
                      <th className="p-2.5">Peça / Serviço</th>
                      <th className="p-2.5">Categoria</th>
                      <th className="p-2.5 text-right">Preço Médio</th>
                      <th className="p-2.5 text-center">Qtd</th>
                      <th className="p-2.5 text-right">Faturamento</th>
                      <th className="p-2.5 text-right">Lucro Est.</th>
                      <th className="p-2.5 text-right">% Total</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {tabelaAnaliticaFiltrada.map((it, idx) => {
                      const rank = idx + 1;
                      const bgRank =
                        rank === 1
                          ? 'bg-amber-400 text-slate-950'
                          : rank === 2
                            ? 'bg-slate-300 text-slate-900'
                            : rank === 3
                              ? 'bg-amber-700 text-white'
                              : 'bg-slate-100 text-slate-800';
                      const corCat = obterCorCategoria(it.categoria, idx);
                      return (
                        <tr key={`${it.codigo}_${idx}`} className="hover:bg-slate-50">
                          <td className="p-2.5">
                            <span
                              className={`inline-flex items-center justify-center w-6 h-6 rounded font-black text-[11px] ${bgRank}`}
                            >
                              {rank}
                            </span>
                          </td>
                          <td className="p-2.5 font-bold text-slate-900">{it.nome}</td>
                          <td className="p-2.5">
                            <span
                              className="px-2 py-0.5 rounded text-[10px] font-bold border"
                              style={{
                                color: corCat,
                                borderColor: corCat,
                                background: `${corCat}15`,
                              }}
                            >
                              {it.categoria}
                            </span>
                          </td>
                          <td className="p-2.5 text-right text-slate-600">
                            {formatarMoeda(it.precoMedio)}
                          </td>
                          <td className="p-2.5 text-center font-bold">{it.qtdVendida} un</td>
                          <td className="p-2.5 text-right font-black text-emerald-700">
                            {formatarMoeda(it.faturamentoTotal)}
                          </td>
                          <td className="p-2.5 text-right font-bold text-sky-700">
                            {formatarMoeda(it.lucroEstimado)}
                          </td>
                          <td className="p-2.5 text-right">
                            <span className="font-bold text-slate-700">
                              {it.porcentagemTotal.toFixed(1)}%
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                    {tabelaAnaliticaFiltrada.length === 0 && (
                      <tr>
                        <td colSpan={8} className="p-6 text-center text-slate-400">
                          Nenhum item localizado para o período.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* ============================================================ */}
        {/* ABA 2: FORMAS DE PAGAMENTO & DIAGNÓSTICO FINANCEIRO          */}
        {/* ============================================================ */}
        {abaAtiva === 'formas_pgto' && (
          <div className="space-y-4">
            <div className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-2.5">
              <div className="text-xs font-extrabold text-slate-800">
                Filtrar Período de Pagamento:
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-1.5">
                {[
                  { id: 'hoje' as const, label: 'Hoje' },
                  { id: '7dias' as const, label: '7 Dias' },
                  { id: '30dias' as const, label: '30 Dias' },
                  { id: 'mes' as const, label: 'Este Mês' },
                  { id: 'mes_anterior' as const, label: 'Mês Anterior' },
                  { id: 'ano' as const, label: 'Este Ano' },
                  { id: 'todos' as const, label: 'Todo Histórico' },
                ].map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setPeriodoFormaPgto(p.id)}
                    className={`py-2 px-2 rounded-lg border text-xs font-bold cursor-pointer ${
                      periodoFormaPgto === p.id
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-800 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {p.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm font-black text-slate-900">
                  Formas de Pagamento & Liquidez
                </h3>
                <p className="text-xs text-slate-500">
                  Total de <b>{dadosFormasPgtoAba.totalQtd}</b> recebimentos no período.
                </p>
              </div>
              <div className="flex gap-3">
                <div className="px-3 py-1.5 rounded-lg border border-slate-200 text-right">
                  <div className="text-[10px] font-bold text-slate-500">Total Faturado</div>
                  <div className="text-base font-black text-slate-900">
                    {formatarMoeda(dadosFormasPgtoAba.totalGeral)}
                  </div>
                </div>
                <div className="px-3 py-1.5 rounded-lg border border-slate-200 text-right">
                  <div className="text-[10px] font-bold text-slate-500">Ticket Médio</div>
                  <div className="text-base font-black text-sky-700">
                    {formatarMoeda(dadosFormasPgtoAba.ticketMedioGeral)}
                  </div>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
              {dadosFormasPgtoAba.lista.map((f) => (
                <div key={f.chave} className="bg-white border border-slate-200 rounded-xl p-3">
                  <div className="text-xs font-extrabold text-slate-700">
                    {f.icone} {f.nome}
                  </div>
                  <div className="text-lg font-black text-slate-900 mt-1">
                    {formatarMoeda(f.valor)}
                  </div>
                  <div className="flex justify-between text-[11px] text-slate-500 mt-1">
                    <span>{f.qtd} receb.</span>
                    <b className="text-slate-900">{f.porcentagem.toFixed(1)}%</b>
                  </div>
                  <div className="text-[11px] text-slate-600 mt-1.5 pt-1 border-t border-dashed border-slate-200">
                    Média: <b>{formatarMoeda(f.ticketMedio)}</b>
                  </div>
                </div>
              ))}
            </div>

            {/* 4 Cards de Diagnóstico Financeiro */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
              <h4 className="text-sm font-black text-slate-900">
                🧠 Diagnóstico Financeiro Automático
              </h4>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
                <div className="p-3 rounded-lg border border-slate-200 bg-slate-50">
                  <div className="font-extrabold text-slate-900 mb-1">🏆 Método Campeão</div>
                  {dadosFormasPgtoAba.lider ? (
                    <p className="text-slate-700">
                      <b>{dadosFormasPgtoAba.lider.nome}</b> responde por{' '}
                      <b className="text-emerald-700">
                        {dadosFormasPgtoAba.lider.porcentagem.toFixed(1)}%
                      </b>{' '}
                      ({formatarMoeda(dadosFormasPgtoAba.lider.valor)}).
                    </p>
                  ) : (
                    <p className="text-slate-400">Sem dados no período.</p>
                  )}
                </div>

                <div className="p-3 rounded-lg border border-slate-200 bg-slate-50">
                  <div className="font-extrabold text-slate-900 mb-1">
                    ⚡ Liquidez Imediata (PIX + Dinheiro)
                  </div>
                  <p className="text-slate-700">
                    <b>{formatarMoeda(dadosFormasPgtoAba.valorAVista)}</b> (
                    {dadosFormasPgtoAba.pctAVista.toFixed(1)}% do total sem taxa de cartão).
                  </p>
                </div>

                <div className="p-3 rounded-lg border border-slate-200 bg-slate-50">
                  <div className="font-extrabold text-slate-900 mb-1">🎫 Maior Ticket Médio</div>
                  {dadosFormasPgtoAba.maiorTicket ? (
                    <p className="text-slate-700">
                      <b>{dadosFormasPgtoAba.maiorTicket.nome}</b> possui média de{' '}
                      <b>{formatarMoeda(dadosFormasPgtoAba.maiorTicket.ticketMedio)}</b> por
                      atendimento.
                    </p>
                  ) : (
                    <p className="text-slate-400">Sem dados no período.</p>
                  )}
                </div>

                <div className="p-3 rounded-lg border border-slate-200 bg-slate-50">
                  <div className="font-extrabold text-slate-900 mb-1">📝 Vendas no Fiado</div>
                  <p className="text-slate-700">
                    <b>{formatarMoeda(dadosFormasPgtoAba.valorFiado)}</b> (
                    {dadosFormasPgtoAba.pctFiado.toFixed(1)}% do total).
                  </p>
                  {dadosFormasPgtoAba.pctFiado > 15 && (
                    <p className="text-rose-600 font-bold mt-1">
                      ⚠️ Acima de 15% em fiado! Acompanhe os recebimentos em Clientes.
                    </p>
                  )}
                </div>
              </div>
            </div>

            {/* 2 Gráficos lado a lado */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-white border border-slate-200 rounded-xl p-4 h-72 flex flex-col">
                <h4 className="text-xs font-extrabold text-slate-800 mb-2">
                  Distribuição Percentual (%)
                </h4>
                <div className="flex-1 min-h-0">
                  {dadosFormasPgtoAba.lista.length > 0 ? (
                    <ResponsiveContainer key={`fp-pie-${chartKey}-${periodoFormaPgto}`} width="100%" height="100%">
                      <PieChart>
                        <Pie
                          data={dadosFormasPgtoAba.lista}
                          dataKey="valor"
                          nameKey="nome"
                          innerRadius={45}
                          outerRadius={80}
                          paddingAngle={3}
                        >
                          {dadosFormasPgtoAba.lista.map((it, idx) => (
                            <Cell key={idx} fill={it.cor} />
                          ))}
                        </Pie>
                        <Tooltip formatter={(val) => formatarMoeda(Number(val) || 0)} />
                        <Legend />
                      </PieChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="h-full flex items-center justify-center text-xs text-slate-400">
                      Sem dados para exibir.
                    </div>
                  )}
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-4 h-72 flex flex-col">
                <h4 className="text-xs font-extrabold text-slate-800 mb-2">
                  Volume Financeiro por Método (R$)
                </h4>
                <div className="flex-1 min-h-0">
                  {dadosFormasPgtoAba.lista.length > 0 ? (
                    <ResponsiveContainer key={`fp-bar-${chartKey}-${periodoFormaPgto}`} width="100%" height="100%">
                      <BarChart layout="vertical" data={dadosFormasPgtoAba.lista}>
                        <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                        <XAxis type="number" tickFormatter={formatarEixoYCompacto} tick={{ fontSize: 10 }} />
                        <YAxis dataKey="nome" type="category" width={125} tick={{ fontSize: 10 }} />
                        <Tooltip formatter={(val) => formatarMoeda(Number(val) || 0)} />
                        <Bar dataKey="valor" name="Total" radius={[0, 4, 4, 0]}>
                          {dadosFormasPgtoAba.lista.map((it, idx) => (
                            <Cell key={idx} fill={it.cor} />
                          ))}
                        </Bar>
                      </BarChart>
                    </ResponsiveContainer>
                  ) : (
                    <div className="h-full flex items-center justify-center text-xs text-slate-400">
                      Sem dados para exibir.
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ============================================================ */}
        {/* ABA 3: ESTORNOS, GARANTIAS & OS SEM CONSERTO                 */}
        {/* ============================================================ */}
        {abaAtiva === 'estornos_garantias' && (
          <div className="space-y-4">
            {/* Bloco 1: Estornos */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-black text-slate-900">
                    🔄 Devoluções & Vendas Estornadas
                  </h3>
                  <p className="text-xs text-slate-500">
                    Acompanhe valores estornados no caixa ao longo do tempo.
                  </p>
                </div>
                <div className="text-right px-3 py-1.5 rounded-lg border border-rose-200 bg-rose-50">
                  <div className="text-[10px] font-bold text-rose-700">Total Estornado</div>
                  <div className="text-base font-black text-rose-700">
                    {formatarMoeda(dadosEstornosGarantias.totalDevolvido)}
                  </div>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <span className="text-xs font-extrabold text-slate-700">Agrupar por:</span>
                {(['dia', 'semana', 'mes', 'ano'] as const).map((g) => (
                  <button
                    key={g}
                    type="button"
                    onClick={() => setAgrupamentoEstorno(g)}
                    className={`px-3 py-1 rounded-lg border text-xs font-bold cursor-pointer ${
                      agrupamentoEstorno === g
                        ? 'bg-[#0284c7] text-white border-[#0284c7]'
                        : 'bg-white text-slate-700 border-slate-200'
                    }`}
                  >
                    {g.toUpperCase()}
                  </button>
                ))}
              </div>

              <div className="h-56">
                {dadosEstornosGarantias.graficoEstornos.length > 0 ? (
                  <ResponsiveContainer key={`est-${chartKey}-${agrupamentoEstorno}`} width="100%" height="100%">
                    <BarChart data={dadosEstornosGarantias.graficoEstornos}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="label" tick={{ fontSize: 10 }} />
                      <YAxis tickFormatter={formatarEixoYCompacto} tick={{ fontSize: 10 }} />
                      <Tooltip formatter={(val) => formatarMoeda(Number(val) || 0)} />
                      <Bar dataKey="estornado" name="Valor Estornado" fill="#DC2626" radius={[4, 4, 0, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                ) : (
                  <div className="h-full flex items-center justify-center text-xs text-slate-400">
                    Nenhum estorno registrado até o momento.
                  </div>
                )}
              </div>

              {vendasEstornadas.length > 0 && (
                <div className="divide-y divide-slate-200 border border-slate-200 rounded-lg">
                  {vendasEstornadas.map((v) => (
                    <div
                      key={v.id}
                      className="p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                    >
                      <div>
                        <span className="font-extrabold text-slate-900">
                          {formatarNumeroVenda(v.numeroVenda)} — {formatarDataIsoParaBr(v.data)} {v.hora}
                        </span>
                        <div className="text-slate-500">
                          Operador: <b>{v.operadorNome}</b> • Motivo:{' '}
                          <i>{v.motivoEstorno || 'Não especificado'}</i>
                        </div>
                      </div>
                      <span className="font-black text-rose-600">
                        {formatarMoeda(v.valorTotal)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Bloco 2: Riscos da Bancada (Garantias & Sem Conserto) */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-4">
              <h3 className="text-sm font-black text-slate-900">
                🛡️ Riscos da Bancada: Garantias, Retornos & OS Sem Conserto
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-200">
                  <div className="text-xs font-bold text-amber-800">🛡️ Retornos em Garantia</div>
                  <div className="text-2xl font-black text-amber-700 mt-0.5">
                    {dadosEstornosGarantias.retornosCount} OS
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-rose-50 border border-rose-200">
                  <div className="text-xs font-bold text-rose-800">❌ OS Sem Conserto</div>
                  <div className="text-2xl font-black text-rose-700 mt-0.5">
                    {dadosEstornosGarantias.semConsertoCount} OS
                  </div>
                </div>
                <div className="p-3.5 rounded-xl bg-sky-50 border border-sky-200">
                  <div className="text-xs font-bold text-sky-800">
                    ⏳ Garantias Vencendo (15d)
                  </div>
                  <div className="text-2xl font-black text-sky-700 mt-0.5">
                    {dadosEstornosGarantias.garantiasVencendo15d} OS
                  </div>
                </div>
              </div>

              <div className="h-52">
                <ResponsiveContainer key={`bancada-risco-${chartKey}`} width="100%" height="100%">
                  <BarChart data={dadosEstornosGarantias.comparativoBancada}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="label" tick={{ fontSize: 11 }} />
                    <YAxis allowDecimals={false} tick={{ fontSize: 11 }} />
                    <Tooltip formatter={(val) => [`${Number(val) || 0} OS`, 'Quantidade']} />
                    <Bar dataKey="qtd" radius={[4, 4, 0, 0]}>
                      {dadosEstornosGarantias.comparativoBancada.map((item, idx) => (
                        <Cell key={idx} fill={item.cor} />
                      ))}
                    </Bar>
                  </BarChart>
                </ResponsiveContainer>
              </div>

              {dadosEstornosGarantias.listaRiscos.length > 0 && (
                <div className="overflow-x-auto border border-slate-200 rounded-lg">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-slate-50 text-slate-600 font-bold uppercase text-[10px]">
                      <tr>
                        <th className="p-2.5">OS</th>
                        <th className="p-2.5">Tipo</th>
                        <th className="p-2.5">Cliente / Aparelho</th>
                        <th className="p-2.5">Status</th>
                        <th className="p-2.5 text-right">Ação</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {dadosEstornosGarantias.listaRiscos.map((os) => (
                        <tr key={os.id}>
                          <td className="p-2.5 font-extrabold">{formatarNumeroOs(os.numero)}</td>
                          <td className="p-2.5">
                            {os.ehRetornoGarantia ? (
                              <span className="px-2 py-0.5 rounded bg-amber-100 text-amber-800 font-bold text-[10px]">
                                Retorno Garantia
                              </span>
                            ) : (
                              <span className="px-2 py-0.5 rounded bg-rose-100 text-rose-800 font-bold text-[10px]">
                                Sem Conserto
                              </span>
                            )}
                          </td>
                          <td className="p-2.5">
                            <div className="font-bold text-slate-900">{os.clienteNome}</div>
                            <div className="text-[11px] text-slate-500">
                              {os.aparelho.marca} {os.aparelho.modelo}
                            </div>
                          </td>
                          <td className="p-2.5">{STATUS_OS_META[os.status].labelCurto}</td>
                          <td className="p-2.5 text-right">
                            {onAbrirOs && (
                              <button
                                type="button"
                                onClick={() => {
                                  onFechar();
                                  onAbrirOs(os);
                                }}
                                className="inline-flex items-center gap-1 px-2.5 py-1 rounded bg-sky-50 border border-sky-200 text-sky-800 font-bold cursor-pointer"
                              >
                                <ExternalLink size={11} />
                                <span>Abrir</span>
                              </button>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ============================================================ */}
        {/* ABA 4: VISÃO GERAL DO ESTOQUE                                */}
        {/* ============================================================ */}
        {abaAtiva === 'estoque_chart' && (
          <div className="space-y-4">
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="bg-white border border-slate-200 rounded-xl p-3.5">
                <div className="text-xs font-bold text-slate-500">Peças Físicas</div>
                <div className="text-xl font-black text-slate-900 mt-0.5">
                  {dadosEstoqueBI.totalPecas} tipos
                </div>
                <div className="text-[11px] text-slate-500">
                  {dadosEstoqueBI.totalUnidades} un em estoque
                </div>
              </div>
              <div className="bg-rose-50 border border-rose-200 rounded-xl p-3.5">
                <div className="text-xs font-bold text-rose-800">Capital em Custo</div>
                <div className="text-xl font-black text-rose-700 mt-0.5">
                  {formatarMoeda(dadosEstoqueBI.valorCusto)}
                </div>
              </div>
              <div className="bg-sky-50 border border-sky-200 rounded-xl p-3.5">
                <div className="text-xs font-bold text-sky-800">Potencial de Venda</div>
                <div className="text-xl font-black text-sky-700 mt-0.5">
                  {formatarMoeda(dadosEstoqueBI.valorVenda)}
                </div>
              </div>
              <div className="bg-emerald-50 border-2 border-emerald-300 rounded-xl p-3.5">
                <div className="text-xs font-bold text-emerald-800">Lucro Projetado</div>
                <div className="text-xl font-black text-emerald-700 mt-0.5">
                  {formatarMoeda(dadosEstoqueBI.lucroProjetado)}
                </div>
              </div>
            </div>

            <div className="bg-white border border-slate-200 rounded-xl p-4 h-72 flex flex-col">
              <h3 className="text-xs font-extrabold text-slate-800 mb-2">
                Valor em Estoque por Categoria (Custo vs Potencial de Venda)
              </h3>
              <div className="flex-1 min-h-0">
                <ResponsiveContainer key={`est-cat-${chartKey}`} width="100%" height="100%">
                  <BarChart data={dadosEstoqueBI.porCategoria}>
                    <CartesianGrid strokeDasharray="3 3" vertical={false} />
                    <XAxis dataKey="categoria" tick={{ fontSize: 10 }} />
                    <YAxis tickFormatter={formatarEixoYCompacto} tick={{ fontSize: 10 }} />
                    <Tooltip formatter={(val) => formatarMoeda(Number(val) || 0)} />
                    <Legend />
                    <Bar dataKey="custo" name="Valor em Custo" fill="#F43F5E" radius={[4, 4, 0, 0]} />
                    <Bar dataKey="venda" name="Potencial de Venda" fill="#0284C7" radius={[4, 4, 0, 0]} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5">
                <h4 className="text-xs font-extrabold text-slate-800 uppercase">
                  💰 Peças com Maior Capital Imobilizado
                </h4>
                <div className="space-y-1.5 text-xs">
                  {dadosEstoqueBI.maiorCapital.map((e) => (
                    <div
                      key={e.id}
                      className="flex items-center justify-between p-2 rounded-lg bg-slate-50 border border-slate-200"
                    >
                      <div>
                        <div className="font-bold text-slate-900">{e.nome}</div>
                        <div className="text-[10px] text-slate-500">
                          {e.quantidade} un × {formatarMoeda(e.precoCusto)}
                        </div>
                      </div>
                      <span className="font-black text-rose-700">
                        {formatarMoeda(e.capitalCusto)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="bg-white border border-amber-200 rounded-xl p-4 space-y-2.5">
                <div className="flex items-center justify-between">
                  <h4 className="text-xs font-extrabold text-amber-900 uppercase">
                    ⚠️ Peças Abaixo do Estoque Mínimo ({dadosEstoqueBI.abaixoMinimo.length})
                  </h4>
                  {onAbrirReposicao && (
                    <button
                      type="button"
                      onClick={() => {
                        onFechar();
                        onAbrirReposicao();
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-[11px] font-bold cursor-pointer"
                    >
                      <PackagePlus size={12} />
                      <span>Entrada em Lote</span>
                    </button>
                  )}
                </div>
                <div className="space-y-1.5 text-xs">
                  {dadosEstoqueBI.abaixoMinimo.length > 0 ? (
                    dadosEstoqueBI.abaixoMinimo.map((e) => (
                      <div
                        key={e.id}
                        className="flex items-center justify-between p-2 rounded-lg bg-amber-50 border border-amber-200"
                      >
                        <span className="font-bold text-slate-900">{e.nome}</span>
                        <span className="font-extrabold text-rose-700">
                          Saldo: {e.quantidade} (Mín: {e.estoqueMinimo})
                        </span>
                      </div>
                    ))
                  ) : (
                    <p className="text-slate-400">Nenhuma peça abaixo do estoque mínimo.</p>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ============================================================ */}
        {/* ABA 5: RANKING TOP 10 (CAMPEÕES VS BAIXO GIRO)               */}
        {/* ============================================================ */}
        {abaAtiva === 'ranking' && (
          <div className="space-y-4">
            <div className="bg-white border border-slate-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-xs font-black text-slate-900">🏆 Ranking Top 10</span>
                <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-slate-100 border border-slate-200">
                  {dadosRanking.totalDistintos} itens
                </span>
                <div className="inline-flex gap-1 bg-slate-50 p-1 rounded-lg border border-slate-200">
                  {[
                    { id: 'hoje' as const, label: 'Hoje' },
                    { id: '7dias' as const, label: '7 Dias' },
                    { id: '30dias' as const, label: '30 Dias' },
                    { id: 'ano' as const, label: 'Ano' },
                    { id: 'todos' as const, label: 'Tudo' },
                  ].map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setPeriodoRanking(p.id)}
                      className={`px-2.5 py-1 rounded text-xs font-bold cursor-pointer ${
                        periodoRanking === p.id
                          ? 'bg-[#0284c7] text-white'
                          : 'text-slate-600 hover:bg-white'
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="inline-flex border border-slate-300 rounded-lg overflow-hidden text-xs font-extrabold">
                <button
                  type="button"
                  onClick={() => setOrdenacaoRanking('unidades')}
                  className={`px-3 py-1 cursor-pointer ${
                    ordenacaoRanking === 'unidades'
                      ? 'bg-slate-900 text-white'
                      : 'bg-white text-slate-700'
                  }`}
                >
                  Qtd (un)
                </button>
                <button
                  type="button"
                  onClick={() => setOrdenacaoRanking('faturamento')}
                  className={`px-3 py-1 border-l border-slate-300 cursor-pointer ${
                    ordenacaoRanking === 'faturamento'
                      ? 'bg-slate-900 text-white'
                      : 'bg-white text-slate-700'
                  }`}
                >
                  Faturamento (R$)
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Mais Vendidos / Utilizados */}
              <div className="bg-white border border-emerald-200 rounded-xl overflow-hidden shadow-2xs">
                <div className="p-3 bg-emerald-50 border-b border-emerald-200 font-black text-xs text-emerald-800">
                  🔥 Mais Utilizados / Vendidos (Top 10)
                </div>
                <div className="p-3 space-y-2">
                  {dadosRanking.maisVendidos.map((it, idx) => {
                    const val = ordenacaoRanking === 'unidades' ? it.qtd : it.faturamento;
                    const pct = (val / dadosRanking.maxMais) * 100;
                    return (
                      <div key={it.codigo + idx} className="space-y-1 text-xs">
                        <div className="flex justify-between font-bold text-slate-900">
                          <span className="truncate pr-2">
                            #{idx + 1} {it.nome}
                          </span>
                          <span className="font-mono text-emerald-700 shrink-0">
                            {it.qtd} un • {formatarMoeda(it.faturamento)}
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-emerald-100 overflow-hidden">
                          <div
                            className="h-full bg-emerald-500 rounded-full"
                            style={{ width: `${Math.min(100, Math.max(pct, 4))}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                  {dadosRanking.maisVendidos.length === 0 && (
                    <p className="text-xs text-slate-400 text-center py-6">Sem dados no período.</p>
                  )}
                </div>
              </div>

              {/* Menos Vendidos */}
              <div className="bg-white border border-rose-200 rounded-xl overflow-hidden shadow-2xs">
                <div className="p-3 bg-rose-50 border-b border-rose-200 font-black text-xs text-rose-800">
                  🧊 Menor Saída / Baixo Giro (Top 10)
                </div>
                <div className="p-3 space-y-2">
                  {dadosRanking.menosVendidos.map((it, idx) => {
                    const val = ordenacaoRanking === 'unidades' ? it.qtd : it.faturamento;
                    const pct = (val / dadosRanking.maxMenos) * 100;
                    return (
                      <div key={it.codigo + idx} className="space-y-1 text-xs">
                        <div className="flex justify-between font-bold text-slate-900">
                          <span className="truncate pr-2">
                            #{idx + 1} {it.nome}
                          </span>
                          <span className="font-mono text-rose-700 shrink-0">
                            {it.qtd} un • {formatarMoeda(it.faturamento)}
                          </span>
                        </div>
                        <div className="h-2 rounded-full bg-rose-100 overflow-hidden">
                          <div
                            className="h-full bg-rose-400 rounded-full"
                            style={{ width: `${Math.min(100, Math.max(pct, 4))}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                  {dadosRanking.menosVendidos.length === 0 && (
                    <p className="text-xs text-slate-400 text-center py-6">Sem dados no período.</p>
                  )}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ============================================================ */}
        {/* ABA 6: INTELIGÊNCIA (PARA O DONO)                            */}
        {/* ============================================================ */}
        {abaAtiva === 'inteligencia' && (
          <div className="space-y-4">
            <div className="bg-gradient-to-r from-sky-50 to-sky-100 border border-sky-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <h3 className="text-sm sm:text-base font-black text-sky-900">
                  🧠 Inteligência de Peças & Bancada (Para o Dono)
                </h3>
                <p className="text-xs text-sky-800">
                  Identifique onde pausar compras, o que repor com urgência e os gargalos da assistência.
                </p>
              </div>
              {inteligenciaDono.totalCapitalParadoCusto > 0 && (
                <div className="bg-white border border-rose-200 rounded-xl px-3.5 py-2 text-right">
                  <div className="text-[11px] font-bold text-rose-800">
                    Capital em Peças Paradas (Custo / Venda)
                  </div>
                  <div className="text-sm font-black font-mono text-rose-700">
                    {formatarMoeda(inteligenciaDono.totalCapitalParadoCusto)} /{' '}
                    {formatarMoeda(inteligenciaDono.totalCapitalParadoVenda)}
                  </div>
                </div>
              )}
            </div>

            {/* Diagnóstico da Bancada (4 Cards) */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="bg-white border border-orange-200 rounded-xl p-3.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-orange-800">
                  <Wrench size={14} />
                  <span>OS Aguardando Peça</span>
                </div>
                <div className="text-2xl font-black text-orange-700 mt-1">
                  {inteligenciaDono.alertasBancada.osAguardandoPeca}
                </div>
              </div>
              <div className="bg-white border border-rose-200 rounded-xl p-3.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-rose-800">
                  <AlertTriangle size={14} />
                  <span>OS com Prazo Atrasado</span>
                </div>
                <div className="text-2xl font-black text-rose-700 mt-1">
                  {inteligenciaDono.alertasBancada.osAtrasadas}
                </div>
              </div>
              <div className="bg-white border border-emerald-200 rounded-xl p-3.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-emerald-800">
                  <TrendingUp size={14} />
                  <span>Taxa de Aprovação / Conversão</span>
                </div>
                <div className="text-2xl font-black text-emerald-700 mt-1">
                  {metricasOsGeral.taxaConversao.toFixed(1)}%
                </div>
              </div>
              <div className="bg-white border border-amber-200 rounded-xl p-3.5">
                <div className="flex items-center gap-1.5 text-xs font-bold text-amber-800">
                  <ShieldAlert size={14} />
                  <span>Índice Retorno Garantia</span>
                </div>
                <div className="text-2xl font-black text-amber-700 mt-1">
                  {inteligenciaDono.alertasBancada.taxaRetornoGarantia.toFixed(1)}%
                </div>
              </div>
            </div>

            {/* Peças Paradas / Pausar Compras */}
            <div className="bg-white border border-amber-200 rounded-xl p-4 space-y-3">
              <h4 className="text-sm font-black text-amber-900">
                🛑 Peças Paradas / Pausar Compras ({inteligenciaDono.naoInvestir.length})
              </h4>
              {inteligenciaDono.naoInvestir.length > 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {inteligenciaDono.naoInvestir.map((it) => (
                    <div
                      key={it.id}
                      className="p-3 rounded-xl bg-amber-50 border border-amber-200 flex flex-col justify-between text-xs space-y-2"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <b className="text-amber-950">{it.nome}</b>
                          <span className="px-1.5 py-0.5 rounded bg-amber-100 border border-amber-300 font-mono text-[10px]">
                            {it.codigo}
                          </span>
                        </div>
                        <p className="text-amber-900 mt-1.5 leading-relaxed">{it.motivo}</p>
                      </div>
                      <div className="flex justify-between pt-2 border-t border-dashed border-amber-300 font-bold text-amber-900">
                        <span>Saldo: {it.qtdEstoque} un</span>
                        <span>Parado: {formatarMoeda(it.valorCustoParado)}</span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-3 rounded-lg bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-semibold">
                  Excelente! Nenhuma peça com excesso parado detectada.
                </div>
              )}
            </div>

            {/* Peças para Reposição Urgente */}
            <div className="bg-white border border-emerald-200 rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="text-sm font-black text-emerald-900">
                  🚀 Peças de Alto Giro para Reposição Urgente ({inteligenciaDono.investirMais.length})
                </h4>
                {onAbrirReposicao && (
                  <button
                    type="button"
                    onClick={() => {
                      onFechar();
                      onAbrirReposicao();
                    }}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer"
                  >
                    <PackagePlus size={14} />
                    <span>+ Abrir Entrada em Lote</span>
                  </button>
                )}
              </div>

              {inteligenciaDono.investirMais.length > 0 ? (
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3">
                  {inteligenciaDono.investirMais.map((it) => (
                    <div
                      key={it.id}
                      className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 flex flex-col justify-between text-xs space-y-2"
                    >
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <b className="text-emerald-950">{it.nome}</b>
                          <span className="px-1.5 py-0.5 rounded bg-emerald-100 border border-emerald-300 font-mono text-[10px]">
                            {it.codigo}
                          </span>
                        </div>
                        <p className="text-emerald-900 mt-1.5 leading-relaxed">{it.motivo}</p>
                      </div>
                      <div className="flex justify-between pt-2 border-t border-dashed border-emerald-300 font-bold text-emerald-900">
                        <span>
                          Estoque: {it.qtdEstoque} / Mín: {it.estoqueMinimo}
                        </span>
                        <span>Saídas: {it.qtdSaida} un</span>
                      </div>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600">
                  Nenhum alerta de reposição urgente no momento.
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
