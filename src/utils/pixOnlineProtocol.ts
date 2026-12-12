export type ProvedorPixOnline = 'mercadopago' | 'woovi' | 'asaas' | 'pagbank';
export type AmbientePixOnline = 'producao' | 'homologacao';
export type StatusCobrancaPixOnline = 'pendente' | 'pago' | 'expirado' | 'cancelado' | 'recusado';

export interface ConfigPixOnline {
  lojaId: string;
  ativo: boolean;
  ativoNoDelivery: boolean;
  provedor: ProvedorPixOnline;
  ambiente: AmbientePixOnline;
  finalizarAutoAoAprovar: boolean;
  expiracaoSegundos: number;
  tokenConfigurado: boolean;
  tokenMascarado?: string;
  asaasChavePix?: string;
  pagbankDocumentoPadrao?: string;
  webhookUrl?: string;
  atualizadoEm?: number;
}

export interface CobrancaPixOnlineAtiva {
  cobrancaId: string;
  provedorId: string;
  externalRef: string;
  provedor: ProvedorPixOnline;
  provedorNome: string;
  ambiente: AmbientePixOnline;
  valor: number;
  qrCode: string;
  qrCodeBase64?: string;
  linkPagamento?: string;
  status: StatusCobrancaPixOnline;
  pago: boolean;
  origem: 'pdv' | 'comanda' | 'delivery' | string;
  criadoEm: number;
  expiraEm: number;
  pagoEm?: number;
}

export interface ChavePixAsaasInfo {
  chave: string;
  tipo: string;
  status: string;
}

export interface InfoCatalogoProvedorPix {
  id: ProvedorPixOnline;
  nome: string;
  subtitulo: string;
  tiposConta: string;
  webhookAutomaticoPorCobranca: boolean;
  ondeObterToken: string;
  placeholderToken: string;
}

export const CATALOGO_PROVEDORES_PIX: InfoCatalogoProvedorPix[] = [
  {
    id: 'mercadopago',
    nome: 'Mercado Pago',
    subtitulo: 'CPF ou CNPJ • Webhook enviado automático em cada venda',
    tiposConta: 'CPF ou CNPJ',
    webhookAutomaticoPorCobranca: true,
    ondeObterToken: 'Suas integrações → Credenciais de produção → Access Token (APP_USR-...)',
    placeholderToken: 'APP_USR-...',
  },
  {
    id: 'woovi',
    nome: 'Woovi / OpenPix',
    subtitulo: 'CNPJ / MEI • PIX instantâneo sem dados do pagador',
    tiposConta: 'CNPJ / MEI',
    webhookAutomaticoPorCobranca: false,
    ondeObterToken: 'Painel Woovi → API/Plugins → Nova Aplicação → AppID',
    placeholderToken: 'Q2xpZW50X0lk...',
  },
  {
    id: 'asaas',
    nome: 'Asaas',
    subtitulo: 'CPF ou CNPJ • QR dinâmico de uso único com sua Chave PIX',
    tiposConta: 'CPF ou CNPJ',
    webhookAutomaticoPorCobranca: false,
    ondeObterToken: 'Menu Minha Conta → Integrações → Chaves de API ($aact_...)',
    placeholderToken: '$aact_...',
  },
  {
    id: 'pagbank',
    nome: 'PagBank (PagSeguro)',
    subtitulo: 'CPF ou CNPJ • Orders API com notificação automática',
    tiposConta: 'CPF ou CNPJ',
    webhookAutomaticoPorCobranca: true,
    ondeObterToken: 'Painel PagBank → Vendas Online / Integrações → Token de Acesso',
    placeholderToken: 'Token Bearer do PagBank',
  },
];

export function descreverProvedorPixOnline(provedor?: string): string {
  const encontrado = CATALOGO_PROVEDORES_PIX.find((p) => p.id === provedor);
  return encontrado ? encontrado.nome : 'Mercado Pago';
}

export function isPixOnlinePronto(config?: ConfigPixOnline | null): boolean {
  if (!config || !config.ativo || !config.tokenConfigurado) return false;
  if (config.provedor === 'asaas' && !String(config.asaasChavePix || '').trim()) {
    return false;
  }
  if (config.provedor === 'pagbank') {
    const digits = String(config.pagbankDocumentoPadrao || '').replace(/\D/g, '');
    if (digits.length !== 11 && digits.length !== 14) return false;
  }
  return true;
}
