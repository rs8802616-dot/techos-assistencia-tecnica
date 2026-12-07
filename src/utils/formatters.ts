import {
  ConfigAssistencia,
  ItemOrdemServico,
  OrcamentoRapido,
  OrdemServico,
  PrioridadeOS,
  StatusOrdemServico,
} from '../types';
import { formatarDataIsoParaBr, obterDataLocalISO } from '../lib/dateUtils';
import { apenasNumeros } from '../lib/mascaras';

export function formatarMoeda(valor: number): string {
  const num = Number(valor) || 0;
  return num.toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

export function formatarNumeroOs(numero?: number): string {
  const n = Math.max(1, Math.floor(Number(numero) || 1));
  return `#OS-${String(n).padStart(4, '0')}`;
}

export function formatarNumeroVenda(numero?: number): string {
  const n = Math.max(1, Math.floor(Number(numero) || 1));
  return `#${String(n).padStart(4, '0')}`;
}

export function formatarNumeroOrcamento(numero?: number): string {
  const n = Math.max(1, Math.floor(Number(numero) || 1));
  return `#ORC-${String(n).padStart(4, '0')}`;
}

export interface StatusOsMeta {
  id: StatusOrdemServico;
  label: string;
  labelCurto: string;
  bg: string;
  cor: string;
  borda: string;
  proximoStatus?: StatusOrdemServico;
  proximoLabel?: string;
}

export const ORDEM_STATUS_OS: StatusOrdemServico[] = [
  'aguardando_analise',
  'em_orcamento',
  'aguardando_peca',
  'aprovado',
  'em_reparo',
  'pronto',
  'entregue',
  'sem_conserto',
];

export const STATUS_OS_META: Record<StatusOrdemServico, StatusOsMeta> = {
  aguardando_analise: {
    id: 'aguardando_analise',
    label: 'Aguardando Análise',
    labelCurto: 'Análise',
    bg: '#f1f5f9',
    cor: '#334155',
    borda: '#cbd5e1',
    proximoStatus: 'em_orcamento',
    proximoLabel: 'Fazer Orçamento',
  },
  em_orcamento: {
    id: 'em_orcamento',
    label: 'Orçamento Enviado',
    labelCurto: 'Orçamento',
    bg: '#fef3c7',
    cor: '#92400e',
    borda: '#fcd34d',
    proximoStatus: 'aprovado',
    proximoLabel: 'Aprovar Orçamento',
  },
  aguardando_peca: {
    id: 'aguardando_peca',
    label: 'Aguardando Peça',
    labelCurto: 'Aguard. Peça',
    bg: '#fff7ed',
    cor: '#c2410c',
    borda: '#fdba74',
    proximoStatus: 'em_reparo',
    proximoLabel: 'Peça Chegou → Bancada',
  },
  aprovado: {
    id: 'aprovado',
    label: 'Aprovado / Aguard. Bancada',
    labelCurto: 'Aprovado',
    bg: '#e0f2fe',
    cor: '#0369a1',
    borda: '#7dd3fc',
    proximoStatus: 'em_reparo',
    proximoLabel: 'Iniciar Reparo',
  },
  em_reparo: {
    id: 'em_reparo',
    label: 'Em Bancada / Reparo',
    labelCurto: 'Em Reparo',
    bg: '#ede9fe',
    cor: '#5b21b6',
    borda: '#c4b5fd',
    proximoStatus: 'pronto',
    proximoLabel: 'Marcar Pronto',
  },
  pronto: {
    id: 'pronto',
    label: 'Pronto p/ Retirada',
    labelCurto: 'Pronto',
    bg: '#dcfce7',
    cor: '#166534',
    borda: '#86efac',
    proximoStatus: 'entregue',
    proximoLabel: 'Finalizar & Entregar',
  },
  entregue: {
    id: 'entregue',
    label: 'Entregue / Concluída',
    labelCurto: 'Entregue',
    bg: '#d1fae5',
    cor: '#065f46',
    borda: '#6ee7b7',
  },
  sem_conserto: {
    id: 'sem_conserto',
    label: 'Sem Conserto / Cancelada',
    labelCurto: 'Sem Conserto',
    bg: '#fee2e2',
    cor: '#991b1b',
    borda: '#fca5a5',
  },
};

export const PRIORIDADE_OS_META: Record<
  PrioridadeOS,
  { label: string; bg: string; cor: string; borda: string }
> = {
  normal: { label: 'Normal', bg: '#f8fafc', cor: '#475569', borda: '#cbd5e1' },
  alta: { label: 'Alta', bg: '#ffedd5', cor: '#c2410c', borda: '#fdba74' },
  urgente: { label: 'Urgente', bg: '#fee2e2', cor: '#b91c1c', borda: '#fca5a5' },
};

export function calcularTotaisOs(
  itens: ItemOrdemServico[],
  descontoEntrada = 0,
  sinalPago = 0,
  tipoDesconto: 'valor' | 'percentual' = 'valor'
): {
  valorPecas: number;
  valorServicos: number;
  valorBruto: number;
  custoPecas: number;
  descontoAplicado: number;
  valorTotal: number;
  lucroEstimadoOs: number;
  sinalAplicado: number;
  valorRestante: number;
} {
  let valorPecas = 0;
  let valorServicos = 0;
  let custoPecas = 0;
  for (const item of itens || []) {
    const qtd = Math.max(0, Number(item.quantidade) || 0);
    const unit = Math.max(0, Number(item.precoUnitario) || 0);
    const custoUnit = Math.max(0, Number(item.precoCusto) || 0);
    const sub = Number((qtd * unit).toFixed(2));
    if (item.tipo === 'servico') {
      valorServicos += sub;
    } else {
      valorPecas += sub;
      custoPecas += Number((qtd * custoUnit).toFixed(2));
    }
  }
  valorPecas = Number(valorPecas.toFixed(2));
  valorServicos = Number(valorServicos.toFixed(2));
  custoPecas = Number(custoPecas.toFixed(2));
  const valorBruto = Number((valorPecas + valorServicos).toFixed(2));
  const valDescRaw = Math.max(0, Number(descontoEntrada) || 0);
  const descontoCalculado =
    tipoDesconto === 'percentual'
      ? (valorBruto * Math.min(100, valDescRaw)) / 100
      : valDescRaw;
  const descontoAplicado = Number(Math.min(valorBruto, descontoCalculado).toFixed(2));
  const valorTotal = Number(Math.max(0, valorBruto - descontoAplicado).toFixed(2));
  const lucroEstimadoOs = Number((valorTotal - custoPecas).toFixed(2));
  const sinalAplicado = Number(Math.max(0, Number(sinalPago) || 0).toFixed(2));
  const valorRestante = Number(Math.max(0, valorTotal - sinalAplicado).toFixed(2));

  return {
    valorPecas,
    valorServicos,
    valorBruto,
    custoPecas,
    descontoAplicado,
    valorTotal,
    lucroEstimadoOs,
    sinalAplicado,
    valorRestante,
  };
}

export function isOsAtrasada(os: OrdemServico, hojeIso = obterDataLocalISO()): boolean {
  if (!os.previsaoEntrega) return false;
  if (os.status === 'entregue' || os.status === 'sem_conserto' || os.status === 'pronto') {
    return false;
  }
  return os.previsaoEntrega < hojeIso;
}

export function calcularTempoDecorridoAbertura(
  dataIso?: string,
  hojeIso = obterDataLocalISO()
): string {
  if (!dataIso) return '';
  if (dataIso === hojeIso) return 'Hoje';
  const p1 = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dataIso);
  const p2 = /^(\d{4})-(\d{2})-(\d{2})$/.exec(hojeIso);
  if (!p1 || !p2) return formatarDataIsoParaBr(dataIso);
  const d1 = new Date(Number(p1[1]), Number(p1[2]) - 1, Number(p1[3])).getTime();
  const d2 = new Date(Number(p2[1]), Number(p2[2]) - 1, Number(p2[3])).getTime();
  const dias = Math.round((d2 - d1) / 86400000);
  if (dias <= 0) return 'Hoje';
  if (dias === 1) return 'Há 1 dia';
  return `Há ${dias} dias`;
}

export function calcularDiasRestantesGarantia(
  garantiaAte?: string,
  hojeIso = obterDataLocalISO()
): number | null {
  if (!garantiaAte) return null;
  const p1 = /^(\d{4})-(\d{2})-(\d{2})$/.exec(garantiaAte);
  const p2 = /^(\d{4})-(\d{2})-(\d{2})$/.exec(hojeIso);
  if (!p1 || !p2) return null;
  const d1 = new Date(Number(p1[1]), Number(p1[2]) - 1, Number(p1[3])).getTime();
  const d2 = new Date(Number(p2[1]), Number(p2[2]) - 1, Number(p2[3])).getTime();
  return Math.round((d1 - d2) / 86400000);
}

export function calcularDiasParadoPronto(
  os: OrdemServico,
  hojeIso = obterDataLocalISO()
): number {
  if (os.status !== 'pronto') return 0;
  const refIso = os.dataConclusao || os.dataAbertura;
  const p1 = /^(\d{4})-(\d{2})-(\d{2})$/.exec(refIso || '');
  const p2 = /^(\d{4})-(\d{2})-(\d{2})$/.exec(hojeIso);
  if (!p1 || !p2) return 0;
  const d1 = new Date(Number(p1[1]), Number(p1[2]) - 1, Number(p1[3])).getTime();
  const d2 = new Date(Number(p2[1]), Number(p2[2]) - 1, Number(p2[3])).getTime();
  return Math.max(0, Math.round((d2 - d1) / 86400000));
}

export function gerarLinkWhatsApp(telefone: string, mensagem: string): string {
  const digitos = apenasNumeros(telefone);
  if (!digitos) return '';
  const numeroComDdi = digitos.startsWith('55') && digitos.length >= 12 ? digitos : `55${digitos}`;
  return `https://wa.me/${numeroComDdi}?text=${encodeURIComponent(mensagem)}`;
}

export type TipoMensagemOsWhatsApp =
  | 'entrada'
  | 'orcamento'
  | 'aguardando_peca'
  | 'pronto'
  | 'lembrete_retirada'
  | 'entrega';

export function montarMensagemOsWhatsApp(
  tipo: TipoMensagemOsWhatsApp,
  os: OrdemServico,
  config: ConfigAssistencia
): string {
  const numOs = formatarNumeroOs(os.numero);
  const aparelhoDesc = `${os.aparelho.tipo} ${os.aparelho.marca} ${os.aparelho.modelo}`.trim();
  const itensTexto =
    os.itens.length > 0
      ? os.itens
          .map((i) => `• ${i.quantidade}x ${i.nome}: ${formatarMoeda(i.subtotal)}`)
          .join('\n')
      : '• Em análise técnica';

  if (tipo === 'entrada') {
    return [
      `Olá *${os.clienteNome}*! 👋`,
      `Confirmamos a entrada do seu aparelho na *${config.nome}*:`,
      os.ehRetornoGarantia && os.osOrigemNumero
        ? `🛡️ *Atendimento em Garantia* (Ref. ${formatarNumeroOs(os.osOrigemNumero)})`
        : '',
      ``,
      `🔧 *OS:* ${numOs}`,
      `📱 *Aparelho:* ${aparelhoDesc}`,
      os.aparelho.imeiOuSerie ? `🔢 *IMEI/Série:* ${os.aparelho.imeiOuSerie}` : '',
      `⚠️ *Defeito relatado:* ${os.defeitoRelatado || '-'}`,
      os.previsaoEntrega ? `📅 *Previsão:* ${formatarDataIsoParaBr(os.previsaoEntrega)}` : '',
      os.sinalPago > 0 ? `💵 *Sinal pago:* ${formatarMoeda(os.sinalPago)}` : '',
      ``,
      `Assim que concluirmos a análise, avisamos por aqui!`,
    ]
      .filter(Boolean)
      .join('\n');
  }

  if (tipo === 'orcamento') {
    return [
      `Olá *${os.clienteNome}*! Passando para enviar o orçamento da sua *${numOs}*:`,
      ``,
      `📱 *Aparelho:* ${aparelhoDesc}`,
      os.laudoTecnico ? `🔍 *Diagnóstico:* ${os.laudoTecnico}` : '',
      os.status === 'aguardando_peca' && os.pecaEncomendada?.descricao
        ? `📦 *Peça sob encomenda:* ${os.pecaEncomendada.descricao}${os.pecaEncomendada.previsaoChegada ? ` (Prev.: ${formatarDataIsoParaBr(os.pecaEncomendada.previsaoChegada)})` : ''}`
        : '',
      ``,
      `📋 *Peças e Serviços:*`,
      itensTexto,
      ``,
      os.desconto > 0 ? `🏷️ *Desconto:* -${formatarMoeda(os.desconto)}` : '',
      `💰 *Total do Orçamento:* ${formatarMoeda(os.valorTotal)}`,
      os.sinalPago > 0 ? `💵 *Sinal já pago:* ${formatarMoeda(os.sinalPago)}` : '',
      os.sinalPago > 0 ? `👉 *Restante na retirada:* ${formatarMoeda(os.valorRestante)}` : '',
      `🛡️ *Garantia:* ${os.garantiaDias} dias`,
      ``,
      `Podemos autorizar o reparo?`,
    ]
      .filter(Boolean)
      .join('\n');
  }

  if (tipo === 'aguardando_peca') {
    return [
      `Olá *${os.clienteNome}*! Atualização sobre a *${numOs}* na *${config.nome}*:`,
      ``,
      `📱 *Aparelho:* ${aparelhoDesc}`,
      `📦 *Status:* Aguardando chegada de peça para concluir o reparo.`,
      os.pecaEncomendada?.descricao
        ? `🔩 *Peça encomendada:* ${os.pecaEncomendada.descricao}`
        : '',
      os.pecaEncomendada?.previsaoChegada
        ? `📅 *Previsão de chegada:* ${formatarDataIsoParaBr(os.pecaEncomendada.previsaoChegada)}`
        : '',
      ``,
      `Assim que a peça chegar à nossa bancada, damos andamento e avisamos por aqui!`,
    ]
      .filter(Boolean)
      .join('\n');
  }

  if (tipo === 'lembrete_retirada') {
    const diasParado = calcularDiasParadoPronto(os);
    return [
      `Olá *${os.clienteNome}*! 👋`,
      `Lembrando que seu aparelho da *${numOs}* já está *PRONTO PARA RETIRADA* na *${config.nome}*${diasParado > 0 ? ` há ${diasParado} dia(s)` : ''}.`,
      ``,
      `📱 *Aparelho:* ${aparelhoDesc}`,
      `💰 *Valor a acertar:* ${formatarMoeda(os.valorRestante)}`,
      config.chavePix ? `💠 *Chave PIX:* ${config.chavePix}` : '',
      config.endereco ? `📍 *Endereço:* ${config.endereco}` : '',
      ``,
      `Quando puder passar para retirar, ele já está separado te aguardando!`,
    ]
      .filter(Boolean)
      .join('\n');
  }

  if (tipo === 'pronto') {
    return [
      `Boa notícia, *${os.clienteNome}*! ✅`,
      `Seu aparelho da *${numOs}* já está *PRONTO PARA RETIRADA* na *${config.nome}*!`,
      ``,
      `📱 *Aparelho:* ${aparelhoDesc}`,
      os.servicoExecutado ? `🛠️ *Serviço realizado:* ${os.servicoExecutado}` : '',
      `💰 *Valor Total:* ${formatarMoeda(os.valorTotal)}`,
      os.sinalPago > 0 ? `💵 *Sinal já pago:* ${formatarMoeda(os.sinalPago)}` : '',
      `👉 *Valor a acertar:* ${formatarMoeda(os.valorRestante)}`,
      config.chavePix ? `💠 *Chave PIX:* ${config.chavePix}` : '',
      config.endereco ? `📍 *Endereço:* ${config.endereco}` : '',
      ``,
      `Te aguardamos!`,
    ]
      .filter(Boolean)
      .join('\n');
  }

  return [
    `Obrigado pela preferência, *${os.clienteNome}*! 🤝`,
    `Comprovante de entrega e garantia da *${numOs}* (${config.nome}):`,
    ``,
    `📱 *Aparelho:* ${aparelhoDesc}`,
    os.servicoExecutado ? `🛠️ *Serviço:* ${os.servicoExecutado}` : '',
    `💰 *Total:* ${formatarMoeda(os.valorTotal)}`,
    `🛡️ *Garantia:* ${os.garantiaDias} dias${os.garantiaAte ? ` (até ${formatarDataIsoParaBr(os.garantiaAte)})` : ''}`,
    ``,
    `Guarde esta mensagem como comprovante. Qualquer dúvida, estamos à disposição!`,
  ]
    .filter(Boolean)
    .join('\n');
}

export function montarMensagemOrcamentoRapidoWhatsApp(
  orc: OrcamentoRapido,
  config: ConfigAssistencia
): string {
  const numOrc = formatarNumeroOrcamento(orc.numero);
  const aparelhoDesc = `${orc.aparelho.tipo} ${orc.aparelho.marca} ${orc.aparelho.modelo}`.trim();
  const itensTexto =
    orc.itens.length > 0
      ? orc.itens
          .map((i) => `• ${i.quantidade}x ${i.nome}: ${formatarMoeda(i.subtotal)}`)
          .join('\n')
      : '• Serviço técnico conforme avaliação';

  return [
    `Olá *${orc.clienteNome}*! 👋`,
    `Segue o orçamento *${numOrc}* da *${config.nome}*:`,
    ``,
    `📱 *Aparelho:* ${aparelhoDesc}`,
    orc.defeitoRelatado ? `⚠️ *Relato:* ${orc.defeitoRelatado}` : '',
    ``,
    `📋 *Itens / Serviços:*`,
    itensTexto,
    ``,
    orc.desconto > 0 ? `🏷️ *Desconto:* -${formatarMoeda(orc.desconto)}` : '',
    `💰 *Total:* ${formatarMoeda(orc.valorTotal)}`,
    `🛡️ *Garantia:* ${orc.garantiaDias} dias`,
    `📅 *Validade do orçamento:* até ${formatarDataIsoParaBr(orc.validoAte)}`,
    orc.observacoes ? `📝 *Obs.:* ${orc.observacoes}` : '',
    ``,
    `Se aprovar, já abrimos a Ordem de Serviço e iniciamos o atendimento!`,
  ]
    .filter(Boolean)
    .join('\n');
}
