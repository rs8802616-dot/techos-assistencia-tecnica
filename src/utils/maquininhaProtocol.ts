export type ProvedorMaquininha = 'mercadopago_point' | 'stone_connect';

export type FormaPagamentoMaquininha = 'cartao_credito' | 'cartao_debito' | 'pix';

export type StatusCobrancaMaquininha =
  | 'pendente'
  | 'aprovado'
  | 'cancelado'
  | 'recusado'
  | 'expirado';

export type QuemPagaJurosParcela = 'seller' | 'buyer';

export interface TerminalMercadoPagoInfo {
  id: string;
  pos_id?: string | number;
  store_id?: string | number;
  operating_mode?: 'PDV' | 'STANDALONE' | string;
}

export interface ConfigMaquininha {
  lojaId: string;
  ativo: boolean;
  provedor: ProvedorMaquininha;
  finalizarAutoAoAprovar: boolean;
  enviarPixParaMaquininha: boolean;
  imprimirComprovante: boolean;
  quemPagaJuros: QuemPagaJurosParcela;
  // Mercado Pago Point (Orders API v1)
  mercadopagoConfigurado: boolean;
  mercadopagoTokenMascarado: string;
  usaTokenDisplayPix: boolean;
  mpTerminalId: string;
  mpTerminalNome: string;
  // Stone Connect (Pagar.me API v5)
  stoneConfigurado: boolean;
  stoneKeyMascarada: string;
  stoneSerialDispositivo: string;
  stoneServiceRefererName: string;
  // Webhooks opcionais
  webhookMercadoPagoUrl?: string;
  webhookStoneUrl?: string;
  atualizadoEm?: number;
}

export interface CobrancaMaquininhaAtiva {
  cobrancaId: string;
  provedor: ProvedorMaquininha;
  formaPagamento: FormaPagamentoMaquininha;
  valor: number;
  parcelas: number;
  status: StatusCobrancaMaquininha;
  detalheStatus: string;
  externalReference?: string;
  criadoEm?: number;
  atualizadoEm?: number;
}

export function isMaquininhaPronta(config?: ConfigMaquininha | null): boolean {
  if (!config?.ativo) return false;
  if (config.provedor === 'mercadopago_point') {
    const temToken = Boolean(config.mercadopagoConfigurado || config.usaTokenDisplayPix);
    const temTerminal = Boolean(String(config.mpTerminalId || '').trim());
    return temToken && temTerminal;
  }
  if (config.provedor === 'stone_connect') {
    return Boolean(config.stoneConfigurado);
  }
  return false;
}

export function suportaFormaNaMaquininha(
  config: ConfigMaquininha | null | undefined,
  forma: string
): boolean {
  if (!isMaquininhaPronta(config)) return false;
  if (forma === 'cartao_credito' || forma === 'cartao_debito') return true;
  if (forma === 'pix') {
    return config?.enviarPixParaMaquininha !== false;
  }
  return false;
}

export function descreverProvedorMaquininha(provedor: ProvedorMaquininha): string {
  return provedor === 'stone_connect' ? 'Stone Connect' : 'Mercado Pago Point';
}

export function descreverFormaMaquininha(
  forma: FormaPagamentoMaquininha,
  parcelas = 1
): string {
  if (forma === 'cartao_credito') {
    const p = Math.max(1, Math.min(12, Math.round(Number(parcelas) || 1)));
    return p > 1 ? `Crédito ${p}x` : 'Crédito à vista';
  }
  if (forma === 'cartao_debito') return 'Débito';
  return 'PIX QR na Máquina';
}
