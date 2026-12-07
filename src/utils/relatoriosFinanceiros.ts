import {
  ItemEstoque,
  MembroEquipe,
  OrdemServico,
  StatusOrdemServico,
  Venda,
} from '../types';
import { adicionarDiasIso, obterDataLocalISO } from '../lib/dateUtils';
import {
  calcularDiasRestantesGarantia,
  isOsAtrasada,
  ORDEM_STATUS_OS,
  STATUS_OS_META,
} from './formatters';

export type PeriodoFiltroRelatorio =
  | 'hoje'
  | '7dias'
  | '30dias'
  | 'mes'
  | 'mes_anterior'
  | 'ano'
  | 'todos'
  | 'personalizado';

export interface MetricasVendaCalculadas {
  valorTotal: number;
  custoTotal: number;
  lucroReal: number;
  margemPercentual: number;
  qtdItens: number;
  itensSemCusto: number;
  estornada: boolean;
}

const MS_POR_DIA = 24 * 60 * 60 * 1000;

function construirDataLocalValidada(
  ano: number,
  mes: number,
  dia: number,
  hora = 0,
  minuto = 0,
  segundo = 0,
  ms = 0
): Date | null {
  if (!Number.isInteger(ano) || !Number.isInteger(mes) || !Number.isInteger(dia)) return null;
  if (ano < 1900 || ano > 2200 || mes < 1 || mes > 12 || dia < 1 || dia > 31) return null;
  const d = new Date(ano, mes - 1, dia, hora, minuto, segundo, ms);
  if (
    Number.isNaN(d.getTime()) ||
    d.getFullYear() !== ano ||
    d.getMonth() !== mes - 1 ||
    d.getDate() !== dia
  ) {
    return null;
  }
  return d;
}

/**
 * Converte Date, timestamp numérico, YYYY-MM-DD, DD/MM/YYYY ou string ISO em Date local validada.
 * Retorna `null` quando ausente ou inválida (nunca assume "hoje").
 */
export function parseDataFlexivel(
  valor?: string | number | Date | null,
  fimDoDia = false
): Date | null {
  if (valor === null || valor === undefined || valor === '') return null;

  if (valor instanceof Date) {
    return Number.isNaN(valor.getTime()) ? null : new Date(valor.getTime());
  }

  if (typeof valor === 'number') {
    if (!Number.isFinite(valor) || valor <= 0) return null;
    const d = new Date(valor);
    return Number.isNaN(d.getTime()) ? null : d;
  }

  const texto = String(valor).trim();
  if (!texto) return null;

  const h = fimDoDia ? 23 : 0;
  const m = fimDoDia ? 59 : 0;
  const s = fimDoDia ? 59 : 0;
  const ms = fimDoDia ? 999 : 0;

  const matchIsoPuro = /^(\d{4})-(\d{2})-(\d{2})$/.exec(texto);
  if (matchIsoPuro) {
    return construirDataLocalValidada(
      Number(matchIsoPuro[1]),
      Number(matchIsoPuro[2]),
      Number(matchIsoPuro[3]),
      h,
      m,
      s,
      ms
    );
  }

  const matchBrPuro = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(texto);
  if (matchBrPuro) {
    return construirDataLocalValidada(
      Number(matchBrPuro[3]),
      Number(matchBrPuro[2]),
      Number(matchBrPuro[1]),
      h,
      m,
      s,
      ms
    );
  }

  const matchIsoPrefixo =
    /^(\d{4})-(\d{2})-(\d{2})[T\s](\d{2}):(\d{2})(?::(\d{2}))?/.exec(texto);
  if (matchIsoPrefixo && !/[zZ]|[+-]\d{2}:?\d{2}$/.test(texto)) {
    return construirDataLocalValidada(
      Number(matchIsoPrefixo[1]),
      Number(matchIsoPrefixo[2]),
      Number(matchIsoPrefixo[3]),
      Number(matchIsoPrefixo[4]),
      Number(matchIsoPrefixo[5]),
      Number(matchIsoPrefixo[6] || 0),
      0
    );
  }

  const d = new Date(texto);
  return Number.isNaN(d.getTime()) ? null : d;
}

/**
 * Converte data/hora/timestamp de venda ou OS para Date local, preservando horários como 00:15.
 */
export function parseDataVenda(
  v?: { timestamp?: number; data?: string; hora?: string } | null
): Date | null {
  if (!v) return null;

  if (typeof v.timestamp === 'number' && Number.isFinite(v.timestamp) && v.timestamp > 0) {
    const d = new Date(v.timestamp);
    if (!Number.isNaN(d.getTime())) return d;
  }

  if (typeof v.data === 'string' && v.data.trim()) {
    const dataLimpa = v.data.trim();
    const baseData = parseDataFlexivel(dataLimpa, false);
    if (!baseData) return null;

    if (typeof v.hora === 'string' && v.hora.trim()) {
      const mHora = /^(\d{1,2}):(\d{2})(?::(\d{2}))?/.exec(v.hora.trim());
      if (mHora) {
        const hh = Number(mHora[1]);
        const mm = Number(mHora[2]);
        const ss = Number(mHora[3] || 0);
        if (
          Number.isFinite(hh) &&
          Number.isFinite(mm) &&
          Number.isFinite(ss) &&
          hh >= 0 &&
          hh <= 23 &&
          mm >= 0 &&
          mm <= 59 &&
          ss >= 0 &&
          ss <= 59
        ) {
          return new Date(
            baseData.getFullYear(),
            baseData.getMonth(),
            baseData.getDate(),
            hh,
            mm,
            ss,
            0
          );
        }
      }
    }

    if (/^(\d{4}-\d{2}-\d{2}|\d{2}\/\d{2}\/\d{4})$/.test(dataLimpa)) {
      return new Date(
        baseData.getFullYear(),
        baseData.getMonth(),
        baseData.getDate(),
        12,
        0,
        0,
        0
      );
    }

    return baseData;
  }

  return null;
}

/**
 * Identifica itens de mão de obra / serviço contínuo sem estoque físico limitado.
 */
export function ehItemEstoqueIlimitado(
  item?: Partial<Pick<ItemEstoque, 'estoqueIlimitado' | 'tipo'>> | null
): boolean {
  if (!item) return false;
  if (item.estoqueIlimitado === true) return true;
  if (item.tipo === 'servico') return true;
  return false;
}

/**
 * Índice O(1) `codigo -> precoCusto (> 0)` com base no estoque da assistência.
 */
export function construirMapaCustoPorCodigo(estoque?: ItemEstoque[]): Map<string, number> {
  const mapa = new Map<string, number>();
  if (!Array.isArray(estoque)) return mapa;

  for (const e of estoque) {
    const cod = String(e?.codigo || '').trim();
    const custo = Number(e?.precoCusto);
    if (cod && Number.isFinite(custo) && custo > 0) {
      mapa.set(cod, custo);
    }
  }
  return mapa;
}

/**
 * Obtém o custo unitário real de um item vendido ou aplicado em OS.
 * Serviços têm custo 0 cadastrado (mão de obra própria).
 */
export function obterCustoUnitarioItem(
  item?: { codigo?: string; preco_custo?: number; tipo?: string } | null,
  mapaCusto?: Map<string, number>
): { custo: number; cadastrado: boolean } {
  if (!item) return { custo: 0, cadastrado: false };
  if (item.tipo === 'servico') return { custo: 0, cadastrado: true };

  const custoItem = Number(item.preco_custo);
  if (Number.isFinite(custoItem) && custoItem > 0) {
    return { custo: custoItem, cadastrado: true };
  }

  const cod = String(item.codigo || '').trim();
  if (cod && mapaCusto) {
    const custoMapa = mapaCusto.get(cod);
    if (typeof custoMapa === 'number' && Number.isFinite(custoMapa) && custoMapa > 0) {
      return { custo: custoMapa, cadastrado: true };
    }
  }

  return { custo: 0, cadastrado: false };
}

/**
 * Calcula métricas consistentes de uma venda (receita, CMV real de peças, lucro e margem).
 * Vendas estornadas têm custo, lucro e margem zerados.
 */
export function calcularMetricasVenda(
  venda: Venda,
  mapaCusto?: Map<string, number>
): MetricasVendaCalculadas {
  const valorTotal = Number(venda?.valorTotal) || 0;
  const statusStr = String(venda?.status || '').toLowerCase();
  const estornada = statusStr === 'estornada' || statusStr === 'cancelada';

  let qtdItens = 0;
  let custoTotal = 0;
  let itensSemCusto = 0;

  const itens = Array.isArray(venda?.itens) ? venda.itens : [];
  for (const it of itens) {
    const q = Number(it?.quantidade) || 0;
    qtdItens += q;
    const { custo, cadastrado } = obterCustoUnitarioItem(it, mapaCusto);
    if (!cadastrado && q > 0) {
      itensSemCusto += 1;
    }
    custoTotal += custo * q;
  }

  if (estornada) {
    return {
      valorTotal,
      custoTotal: 0,
      lucroReal: 0,
      margemPercentual: 0,
      qtdItens,
      itensSemCusto,
      estornada: true,
    };
  }

  custoTotal = Number(custoTotal.toFixed(2));
  const lucroReal = Number((valorTotal - custoTotal).toFixed(2));
  const margemPercentual = valorTotal > 0 ? (lucroReal / valorTotal) * 100 : 0;

  return {
    valorTotal,
    custoTotal,
    lucroReal,
    margemPercentual,
    qtdItens,
    itensSemCusto,
    estornada: false,
  };
}

/**
 * Verifica se uma Date pertence ao período selecionado no calendário local.
 */
export function estaNoPeriodo(
  dt: Date | null,
  periodo: PeriodoFiltroRelatorio,
  referencia: Date = new Date(),
  dataInicioIso?: string,
  dataFimIso?: string
): boolean {
  if (periodo === 'todos') return true;
  if (!dt || Number.isNaN(dt.getTime())) return false;

  const ref =
    referencia instanceof Date && !Number.isNaN(referencia.getTime())
      ? referencia
      : new Date();
  const inicioHoje = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate(), 0, 0, 0, 0);
  const fimHoje = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate(), 23, 59, 59, 999);
  const ms = dt.getTime();

  if (periodo === 'hoje') {
    return ms >= inicioHoje.getTime() && ms <= fimHoje.getTime();
  }
  if (periodo === '7dias') {
    const inicio7 = new Date(ref.getFullYear(), ref.getMonth(), ref.getDate() - 6, 0, 0, 0, 0);
    return ms >= inicio7.getTime() && ms <= fimHoje.getTime();
  }
  if (periodo === '30dias') {
    const inicio30 = new Date(
      ref.getFullYear(),
      ref.getMonth(),
      ref.getDate() - 29,
      0,
      0,
      0,
      0
    );
    return ms >= inicio30.getTime() && ms <= fimHoje.getTime();
  }
  if (periodo === 'mes') {
    return dt.getFullYear() === ref.getFullYear() && dt.getMonth() === ref.getMonth();
  }
  if (periodo === 'mes_anterior') {
    const mesAnt = (ref.getMonth() + 11) % 12;
    const anoAnt = ref.getMonth() === 0 ? ref.getFullYear() - 1 : ref.getFullYear();
    return dt.getFullYear() === anoAnt && dt.getMonth() === mesAnt;
  }
  if (periodo === 'ano') {
    return dt.getFullYear() === ref.getFullYear();
  }
  if (periodo === 'personalizado') {
    const inicio = dataInicioIso ? parseDataFlexivel(dataInicioIso, false) : null;
    const fim = dataFimIso ? parseDataFlexivel(dataFimIso, true) : null;
    if (inicio && ms < inicio.getTime()) return false;
    if (fim && ms > fim.getTime()) return false;
    return true;
  }
  return true;
}

/**
 * Calcula a janela imediatamente anterior com a mesma duração em dias (inclusive).
 */
export function calcularPeriodoAnterior(
  dataInicioIso: string,
  dataFimIso: string
): { inicioAnteriorIso: string; fimAnteriorIso: string } {
  const dtInicio = parseDataFlexivel(dataInicioIso, false);
  const dtFim = parseDataFlexivel(dataFimIso, false);
  if (!dtInicio || !dtFim) {
    const hoje = obterDataLocalISO();
    return { inicioAnteriorIso: hoje, fimAnteriorIso: hoje };
  }

  const utcInicio = Date.UTC(dtInicio.getFullYear(), dtInicio.getMonth(), dtInicio.getDate());
  const utcFim = Date.UTC(dtFim.getFullYear(), dtFim.getMonth(), dtFim.getDate());
  const spanDias = Math.max(0, Math.round((utcFim - utcInicio) / MS_POR_DIA));

  const fimAnteriorIso = adicionarDiasIso(obterDataLocalISO(dtInicio), -1);
  const inicioAnteriorIso = adicionarDiasIso(fimAnteriorIso, -spanDias);
  return { inicioAnteriorIso, fimAnteriorIso };
}

export interface ProducaoTecnicoResumo {
  membro: MembroEquipe;
  totalOs: number;
  emAberto: number;
  concluidas: number;
  retornos: number;
  receitaServicos: number;
  receitaPecas: number;
  receitaTotal: number;
  comissaoEstimada: number;
}

export interface MetricasOsBancada {
  ordensPeriodo: OrdemServico[];
  totalOs: number;
  emAberto: number;
  aguardandoPeca: number;
  emReparo: number;
  prontas: number;
  entregues: number;
  semConserto: number;
  retornosGarantia: number;
  atrasadas: number;
  faturamentoOs: number;
  valorPecasOs: number;
  valorServicosOs: number;
  ticketMedioOs: number;
  taxaConversao: number;
  taxaRetornoGarantia: number;
  distribuicaoStatus: { status: StatusOrdemServico; label: string; cor: string; qtd: number }[];
  topMarcasModelos: { nome: string; qtd: number; valorTotal: number }[];
  topServicosPecasOs: { nome: string; tipo: string; qtd: number; valorTotal: number }[];
  producaoTecnicos: ProducaoTecnicoResumo[];
}

export function calcularMetricasOsBancada(
  ordens: OrdemServico[],
  equipe: MembroEquipe[],
  periodo: PeriodoFiltroRelatorio,
  referencia: Date = new Date(),
  dataInicioIso?: string,
  dataFimIso?: string
): MetricasOsBancada {
  const hojeIso = obterDataLocalISO(referencia);
  const ordensPeriodo = (ordens || []).filter((os) =>
    estaNoPeriodo(
      parseDataVenda({
        timestamp: os.timestampAbertura,
        data: os.dataAbertura,
        hora: os.horaAbertura,
      }),
      periodo,
      referencia,
      dataInicioIso,
      dataFimIso
    )
  );

  const contagemStatus: Record<StatusOrdemServico, number> = {
    aguardando_analise: 0,
    em_orcamento: 0,
    aguardando_peca: 0,
    aprovado: 0,
    em_reparo: 0,
    pronto: 0,
    entregue: 0,
    sem_conserto: 0,
  };

  let emAberto = 0;
  let retornosGarantia = 0;
  let atrasadas = 0;

  const mapaMarcas = new Map<string, { nome: string; qtd: number; valorTotal: number }>();
  const mapaItens = new Map<string, { nome: string; tipo: string; qtd: number; valorTotal: number }>();

  for (const os of ordensPeriodo) {
    if (contagemStatus[os.status] !== undefined) {
      contagemStatus[os.status] += 1;
    }
    if (os.status !== 'entregue' && os.status !== 'sem_conserto') {
      emAberto += 1;
    }
    if (os.ehRetornoGarantia) {
      retornosGarantia += 1;
    }
    if (isOsAtrasada(os, hojeIso)) {
      atrasadas += 1;
    }

    const aparelhoChave = `${os.aparelho?.marca || ''} ${os.aparelho?.modelo || ''}`.trim() ||
      os.aparelho?.tipo ||
      'Aparelho não informado';
    const marcaAtual = mapaMarcas.get(aparelhoChave) || {
      nome: aparelhoChave,
      qtd: 0,
      valorTotal: 0,
    };
    marcaAtual.qtd += 1;
    if (os.status !== 'sem_conserto') {
      marcaAtual.valorTotal += Number(os.valorTotal) || 0;
    }
    mapaMarcas.set(aparelhoChave, marcaAtual);

    if (os.status !== 'sem_conserto') {
      for (const it of os.itens || []) {
        const chaveItem = it.estoqueItemId || it.codigo || it.nome;
        const atualItem = mapaItens.get(chaveItem) || {
          nome: it.nome,
          tipo: it.tipo,
          qtd: 0,
          valorTotal: 0,
        };
        atualItem.qtd += Number(it.quantidade) || 0;
        atualItem.valorTotal += Number(it.subtotal) || 0;
        mapaItens.set(chaveItem, atualItem);
      }
    }
  }

  const osFaturaveis = ordensPeriodo.filter(
    (o) => o.status === 'entregue' || o.status === 'pronto'
  );
  const faturamentoOs = Number(
    osFaturaveis.reduce((a, o) => a + (Number(o.valorTotal) || 0), 0).toFixed(2)
  );
  const valorPecasOs = Number(
    osFaturaveis.reduce((a, o) => a + (Number(o.valorPecas) || 0), 0).toFixed(2)
  );
  const valorServicosOs = Number(
    osFaturaveis.reduce((a, o) => a + (Number(o.valorServicos) || 0), 0).toFixed(2)
  );
  const ticketMedioOs = osFaturaveis.length > 0 ? faturamentoOs / osFaturaveis.length : 0;

  const entregues = contagemStatus.entregue;
  const prontas = contagemStatus.pronto;
  const semConserto = contagemStatus.sem_conserto;
  const finalizadasOuProntas = entregues + prontas;
  const baseConversao = finalizadasOuProntas + semConserto;
  const taxaConversao = baseConversao > 0 ? (finalizadasOuProntas / baseConversao) * 100 : 0;
  const taxaRetornoGarantia =
    finalizadasOuProntas > 0 ? (retornosGarantia / finalizadasOuProntas) * 100 : 0;

  const distribuicaoStatus = ORDEM_STATUS_OS.map((st) => ({
    status: st,
    label: STATUS_OS_META[st].labelCurto,
    cor: STATUS_OS_META[st].cor,
    qtd: contagemStatus[st],
  }));

  const topMarcasModelos = Array.from(mapaMarcas.values())
    .sort((a, b) => b.qtd - a.qtd || b.valorTotal - a.valorTotal)
    .slice(0, 8);

  const topServicosPecasOs = Array.from(mapaItens.values())
    .sort((a, b) => b.valorTotal - a.valorTotal || b.qtd - a.qtd)
    .slice(0, 8);

  const producaoTecnicos: ProducaoTecnicoResumo[] = (equipe || []).map((m) => {
    const osTec = ordensPeriodo.filter((o) => o.tecnicoId === m.id);
    const concluidasTec = osTec.filter((o) => o.status === 'entregue' || o.status === 'pronto');
    const receitaServicos = Number(
      concluidasTec.reduce((a, o) => a + (Number(o.valorServicos) || 0), 0).toFixed(2)
    );
    const receitaPecas = Number(
      concluidasTec.reduce((a, o) => a + (Number(o.valorPecas) || 0), 0).toFixed(2)
    );
    const receitaTotal = Number(
      concluidasTec.reduce((a, o) => a + (Number(o.valorTotal) || 0), 0).toFixed(2)
    );
    const perc = Number(m.comissaoPercentual || 0);
    const comissaoEstimada = Number(((receitaServicos * perc) / 100).toFixed(2));

    return {
      membro: m,
      totalOs: osTec.length,
      emAberto: osTec.filter((o) => o.status !== 'entregue' && o.status !== 'sem_conserto').length,
      concluidas: concluidasTec.length,
      retornos: osTec.filter((o) => Boolean(o.ehRetornoGarantia)).length,
      receitaServicos,
      receitaPecas,
      receitaTotal,
      comissaoEstimada,
    };
  });

  return {
    ordensPeriodo,
    totalOs: ordensPeriodo.length,
    emAberto,
    aguardandoPeca: contagemStatus.aguardando_peca,
    emReparo: contagemStatus.em_reparo,
    prontas,
    entregues,
    semConserto,
    retornosGarantia,
    atrasadas,
    faturamentoOs,
    valorPecasOs,
    valorServicosOs,
    ticketMedioOs,
    taxaConversao,
    taxaRetornoGarantia,
    distribuicaoStatus,
    topMarcasModelos,
    topServicosPecasOs,
    producaoTecnicos,
  };
}

export interface PecaParadaInsight {
  id: string;
  codigo: string;
  nome: string;
  categoria: string;
  qtdEstoque: number;
  qtdSaida: number;
  precoCusto: number;
  precoVenda: number;
  valorCustoParado: number;
  valorVendaParado: number;
  motivo: string;
}

export interface PecaReposicaoInsight {
  id: string;
  codigo: string;
  nome: string;
  categoria: string;
  qtdEstoque: number;
  estoqueMinimo: number;
  qtdSaida: number;
  precoCusto: number;
  precoVenda: number;
  motivo: string;
}

export interface InteligenciaAssistencia {
  naoInvestir: PecaParadaInsight[];
  investirMais: PecaReposicaoInsight[];
  totalCapitalParadoCusto: number;
  totalCapitalParadoVenda: number;
  alertasBancada: {
    osAguardandoPeca: number;
    osAtrasadas: number;
    garantiasVencendo15d: number;
    taxaRetornoGarantia: number;
  };
}

export function calcularInteligenciaAssistencia(
  estoque: ItemEstoque[],
  vendasValidas: Venda[],
  ordens: OrdemServico[],
  hojeIso = obterDataLocalISO()
): InteligenciaAssistencia {
  const saidasPorId = new Map<string, number>();
  const saidasPorCodigo = new Map<string, number>();
  const osIdsComVenda = new Set<string>();

  for (const v of vendasValidas || []) {
    if (v.status === 'estornada') continue;
    if (v.origem === 'os' && v.osId) {
      osIdsComVenda.add(v.osId);
    }
    for (const it of v.itens || []) {
      const q = Number(it.quantidade) || 0;
      if (it.estoqueItemId) {
        saidasPorId.set(it.estoqueItemId, (saidasPorId.get(it.estoqueItemId) || 0) + q);
      }
      const cod = String(it.codigo || '').trim();
      if (cod) {
        saidasPorCodigo.set(cod, (saidasPorCodigo.get(cod) || 0) + q);
      }
    }
  }

  for (const os of ordens || []) {
    if (os.status === 'sem_conserto' || osIdsComVenda.has(os.id)) continue;
    for (const it of os.itens || []) {
      if (it.tipo === 'servico' || !it.baixadoEstoque) continue;
      const q = Number(it.quantidade) || 0;
      if (it.estoqueItemId) {
        saidasPorId.set(it.estoqueItemId, (saidasPorId.get(it.estoqueItemId) || 0) + q);
      }
      const cod = String(it.codigo || '').trim();
      if (cod) {
        saidasPorCodigo.set(cod, (saidasPorCodigo.get(cod) || 0) + q);
      }
    }
  }

  const naoInvestir: PecaParadaInsight[] = [];
  const investirMais: PecaReposicaoInsight[] = [];
  let totalCapitalParadoCusto = 0;
  let totalCapitalParadoVenda = 0;

  for (const item of estoque || []) {
    if (!item || item.ativo === false || ehItemEstoqueIlimitado(item)) continue;
    const qtd = Number(item.quantidade) || 0;
    const min = Number(item.estoqueMinimo) || 0;
    const custo = Number(item.precoCusto) || 0;
    const venda = Number(item.precoVenda) || 0;
    const cod = String(item.codigo || '').trim();
    const qtdSaida = Math.max(saidasPorId.get(item.id) || 0, saidasPorCodigo.get(cod) || 0);

    if (qtd <= min || (qtdSaida >= 2 && qtd <= Math.max(min + 2, 5))) {
      investirMais.push({
        id: item.id,
        codigo: item.codigo,
        nome: item.nome,
        categoria: item.categoria,
        qtdEstoque: qtd,
        estoqueMinimo: min,
        qtdSaida,
        precoCusto: custo,
        precoVenda: venda,
        motivo:
          qtd <= 0
            ? `Peça zerada no estoque (mínimo ${min} un) com ${qtdSaida} saída(s). Repor com urgência para não travar a bancada.`
            : `Estoque baixo (${qtd} un / mínimo ${min}) e giro ativo (${qtdSaida} saída(s)). Recomendado repor em lote.`,
      });
    } else if (qtd >= 3 && qtdSaida <= 1) {
      const valorCustoParado = Number((qtd * custo).toFixed(2));
      const valorVendaParado = Number((qtd * venda).toFixed(2));
      totalCapitalParadoCusto += valorCustoParado;
      totalCapitalParadoVenda += valorVendaParado;
      naoInvestir.push({
        id: item.id,
        codigo: item.codigo,
        nome: item.nome,
        categoria: item.categoria,
        qtdEstoque: qtd,
        qtdSaida,
        precoCusto: custo,
        precoVenda: venda,
        valorCustoParado,
        valorVendaParado,
        motivo: `${qtd} un paradas na prateleira (${qtdSaida} saída(s) registrada(s)). Evite novas compras deste modelo até girar o lote atual.`,
      });
    }
  }

  naoInvestir.sort((a, b) => b.valorCustoParado - a.valorCustoParado);
  investirMais.sort((a, b) => a.qtdEstoque - b.qtdEstoque || b.qtdSaida - a.qtdSaida);

  const osAguardandoPeca = (ordens || []).filter((o) => o.status === 'aguardando_peca').length;
  const osAtrasadas = (ordens || []).filter((o) => isOsAtrasada(o, hojeIso)).length;
  const garantiasVencendo15d = (ordens || []).filter((o) => {
    if (o.status !== 'entregue' || !o.garantiaAte) return false;
    const dias = calcularDiasRestantesGarantia(o.garantiaAte, hojeIso);
    return dias !== null && dias >= 0 && dias <= 15;
  }).length;
  const totalEntregues = (ordens || []).filter(
    (o) => o.status === 'entregue' || o.status === 'pronto'
  ).length;
  const totalRetornos = (ordens || []).filter((o) => Boolean(o.ehRetornoGarantia)).length;
  const taxaRetornoGarantia =
    totalEntregues > 0 ? Number(((totalRetornos / totalEntregues) * 100).toFixed(1)) : 0;

  return {
    naoInvestir,
    investirMais,
    totalCapitalParadoCusto: Number(totalCapitalParadoCusto.toFixed(2)),
    totalCapitalParadoVenda: Number(totalCapitalParadoVenda.toFixed(2)),
    alertasBancada: {
      osAguardandoPeca,
      osAtrasadas,
      garantiasVencendo15d,
      taxaRetornoGarantia,
    },
  };
}
