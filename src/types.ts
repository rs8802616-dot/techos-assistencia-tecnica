/// <reference types="vite/client" />

export type CargoEquipe =
  | 'Dono / Administrador'
  | 'Loja / Funcionário'
  | 'Técnico'
  | 'Atendente / Caixa';

export interface PermissoesMembro {
  abrir_os: boolean;
  editar_os: boolean;
  finalizar_os: boolean;
  vender_balcao: boolean;
  gestao_caixa: boolean;
  dar_desconto: boolean;
  estornar_venda: boolean;
  gerenciar_estoque: boolean;
  gerenciar_clientes: boolean;
  ver_relatorios: boolean;
  configuracoes: boolean;
}

export const PERMISSOES_DONO_PADRAO: PermissoesMembro = {
  abrir_os: true,
  editar_os: true,
  finalizar_os: true,
  vender_balcao: true,
  gestao_caixa: true,
  dar_desconto: true,
  estornar_venda: true,
  gerenciar_estoque: true,
  gerenciar_clientes: true,
  ver_relatorios: true,
  configuracoes: true,
};

export const PERMISSOES_TECNICO_PADRAO: PermissoesMembro = {
  abrir_os: true,
  editar_os: true,
  finalizar_os: false,
  vender_balcao: true,
  gestao_caixa: false,
  dar_desconto: false,
  estornar_venda: false,
  gerenciar_estoque: true,
  gerenciar_clientes: true,
  ver_relatorios: false,
  configuracoes: false,
};

export const PERMISSOES_ATENDENTE_PADRAO: PermissoesMembro = {
  abrir_os: true,
  editar_os: true,
  finalizar_os: true,
  vender_balcao: true,
  gestao_caixa: true,
  dar_desconto: true,
  estornar_venda: false,
  gerenciar_estoque: false,
  gerenciar_clientes: true,
  ver_relatorios: false,
  configuracoes: false,
};

export const PERMISSOES_LOJA_FUNCIONARIO_PADRAO: PermissoesMembro = {
  abrir_os: true,
  editar_os: true,
  finalizar_os: true,
  vender_balcao: true,
  gestao_caixa: true,
  dar_desconto: false,
  estornar_venda: false,
  gerenciar_estoque: false,
  gerenciar_clientes: true,
  ver_relatorios: false,
  configuracoes: false,
};

export interface MembroEquipe {
  id: string;
  nome: string;
  cargo: CargoEquipe;
  usuario: string;
  senhaHash?: string;
  senhaSalt?: string;
  comissaoPercentual?: number;
  ativo: boolean;
  permissoes: PermissoesMembro;
  dataCadastro: string;
}

export interface ConfigAssistencia {
  nome: string;
  subtitulo: string;
  cnpjOuCpf: string;
  telefone: string;
  whatsapp: string;
  endereco: string;
  cidade: string;
  chavePix: string;
  logoBase64?: string;
  garantiaPadraoDias: number;
  termoEntrada: string;
  termoGarantia: string;
  permitirVendaSemEstoque: boolean;
  somAtivo: boolean;
  proximoNumeroOs: number;
  proximoNumeroVenda: number;
  proximoNumeroOrcamento?: number;
}

export interface CompraFiadoItem {
  codigo: string;
  nome: string;
  quantidade: number;
  preco_unitario: number;
  subtotal: number;
}

export interface CompraFiado {
  id: string;
  vendaId: string;
  osNumero?: number;
  data: string;
  hora: string;
  timestamp: number;
  valorTotal: number;
  valorPago: number;
  saldoRestante: number;
  itens: CompraFiadoItem[];
  operadorNome: string;
  status: 'pendente' | 'parcial' | 'quitada';
}

export interface PagamentoFiado {
  id: string;
  data: string;
  hora: string;
  timestamp: number;
  valorPago: number;
  formaPagamento: 'dinheiro' | 'pix' | 'cartao_debito' | 'cartao_credito';
  operadorNome: string;
  saldoAnterior: number;
  saldoRestante: number;
  observacao?: string;
}

export interface Cliente {
  id: string;
  nome: string;
  telefone: string;
  cpfOuCnpj?: string;
  email?: string;
  endereco?: string;
  observacoes?: string;
  limiteFiado?: number;
  saldoDevedorTotal: number;
  compras: CompraFiado[];
  pagamentos: PagamentoFiado[];
  dataCadastro: string;
  ativo: boolean;
}

export type TipoItemEstoque = 'peca' | 'acessorio' | 'servico';

export const CATEGORIAS_ASSISTENCIA = [
  'Telas & Displays',
  'Baterias',
  'Conectores & Flex',
  'Placas & Componentes',
  'Cabos & Carregadores',
  'Capas & Películas',
  'Fones & Áudio',
  'Peças Informática / PC',
  'Serviços / Mão de Obra',
  'Outros',
] as const;

export interface ItemEstoque {
  id: string;
  codigo: string;
  nome: string;
  categoria: string;
  tipo: TipoItemEstoque;
  marca?: string;
  modeloCompativel?: string;
  localizacao?: string;
  quantidade: number;
  estoqueMinimo: number;
  estoqueIlimitado?: boolean;
  precoCusto: number;
  precoVenda: number;
  fornecedor?: string;
  garantiaDias?: number;
  descricao?: string;
  foto?: string;
  ativo: boolean;
  criadoEm: string;
  atualizadoEm: string;
}

export type StatusOrdemServico =
  | 'aguardando_analise'
  | 'em_orcamento'
  | 'aguardando_peca'
  | 'aprovado'
  | 'em_reparo'
  | 'pronto'
  | 'entregue'
  | 'sem_conserto';

export type TipoFotoOS = 'entrada' | 'bancada' | 'saida';

export interface PecaEncomendadaOS {
  descricao: string;
  fornecedor?: string;
  previsaoChegada?: string;
  valorPrevisto?: number;
}

export type PrioridadeOS = 'normal' | 'alta' | 'urgente';

export type StatusChecklist = 'ok' | 'defeito' | 'nao_testado';

export const CHECKLIST_ITENS_PADRAO: { chave: string; label: string }[] = [
  { chave: 'liga', label: 'Liga / Inicializa' },
  { chave: 'tela', label: 'Tela / Display' },
  { chave: 'touch', label: 'Touchscreen' },
  { chave: 'carregamento', label: 'Carregamento / Conector' },
  { chave: 'bateria', label: 'Bateria' },
  { chave: 'audio_mic', label: 'Áudio / Microfone' },
  { chave: 'cameras', label: 'Câmeras' },
  { chave: 'wifi_sinal', label: 'Wi-Fi / Rede / Chip' },
  { chave: 'biometria', label: 'Biometria / Face ID' },
  { chave: 'alto_falante', label: 'Alto-falante / Auricular' },
  { chave: 'botoes', label: 'Botões Físicos' },
  { chave: 'carcaca', label: 'Carcaça / Tampa / Parafusos' },
];

export const DEFEITOS_RAPIDOS_OS: string[] = [
  'Tela quebrada / sem imagem',
  'Não carrega / conector com folga',
  'Bateria descarregando rápido / inchada',
  'Aparelho molhou / oxidação',
  'Não liga / curto em placa',
  'Sem áudio / microfone falhando',
  'Formatação / sistema travando',
  'Superaquecimento / limpeza',
];

export const LAUDOS_RAPIDOS_OS: string[] = [
  'Necessária substituição do display frontal',
  'Conector de carga danificado — troca necessária',
  'Bateria com baixa saúde — substituição recomendada',
  'Placa com oxidação — banho químico e desoxidação',
  'Troca de pasta térmica e limpeza interna completa',
  'Reinstalação do sistema operacional com backup',
];

export const TIPOS_APARELHO_PADRAO = [
  'Celular / Smartphone',
  'Notebook',
  'Computador / PC',
  'Tablet',
  'Console / Videogame',
  'Smartwatch',
  'TV / Monitor',
  'Caixa de Som / Áudio',
  'Impressora',
  'Outro Equipamento',
] as const;

export const ACESSORIOS_COMUNS_OS = [
  'Carregador',
  'Cabo USB',
  'Capa / Case',
  'Chip SIM',
  'Cartão SD',
  'Gaveta SIM',
  'Fonte Notebook',
  'Bolsa / Mochila',
  'Controle',
] as const;

export interface AparelhoOS {
  tipo: string;
  marca: string;
  modelo: string;
  cor?: string;
  imeiOuSerie?: string;
  senhaDesbloqueio?: string;
  padraoDesbloqueio?: number[];
  acessoriosEntregues: string[];
  observacoesAparelho?: string;
  localizacaoBancada?: string;
}

export interface ItemOrdemServico {
  id: string;
  tipo: 'peca' | 'servico';
  estoqueItemId?: string;
  codigo?: string;
  nome: string;
  quantidade: number;
  precoCusto: number;
  precoUnitario: number;
  subtotal: number;
  baixadoEstoque: boolean;
}

export interface EventoOrdemServico {
  id: string;
  dataHora: string;
  usuario: string;
  statusAnterior?: StatusOrdemServico;
  statusNovo?: StatusOrdemServico;
  descricao: string;
}

export interface OrdemServico {
  id: string;
  numero: number;
  status: StatusOrdemServico;
  prioridade: PrioridadeOS;
  clienteId: string;
  clienteNome: string;
  clienteTelefone: string;
  clienteCpf?: string;
  aparelho: AparelhoOS;
  checklistEntrada: Record<string, StatusChecklist>;
  checklistSaida?: Record<string, StatusChecklist>;
  assinaturaEntradaBase64?: string;
  assinaturaEntregaBase64?: string;
  defeitoRelatado: string;
  laudoTecnico: string;
  servicoExecutado: string;
  tecnicoId?: string;
  tecnicoNome?: string;
  itens: ItemOrdemServico[];
  desconto: number;
  sinalPago: number;
  valorPecas: number;
  valorServicos: number;
  valorTotal: number;
  valorRestante: number;
  garantiaDias: number;
  garantiaAte?: string;
  previsaoEntrega?: string;
  dataAbertura: string;
  horaAbertura: string;
  timestampAbertura: number;
  dataConclusao?: string;
  dataEntrega?: string;
  horaEntrega?: string;
  formaPagamento?: FormaPagamento;
  vendaIdGerada?: string;
  pago: boolean;
  fotosIds: string[];
  fotosMeta?: Record<string, TipoFotoOS>;
  pecaEncomendada?: PecaEncomendadaOS;
  ehRetornoGarantia?: boolean;
  osOrigemId?: string;
  osOrigemNumero?: number;
  historico: EventoOrdemServico[];
}

export type CategoriaDespesa =
  | 'Compra de Peça Avulsa'
  | 'Aluguel'
  | 'Energia / Água / Internet'
  | 'Ferramentas & Insumos'
  | 'Frete / Motoboy'
  | 'Marketing'
  | 'Outros';

export interface DespesaOperacional {
  id: string;
  data: string;
  categoria: CategoriaDespesa | string;
  descricao: string;
  valor: number;
  formaPagamento: 'dinheiro' | 'pix' | 'cartao_debito' | 'cartao_credito' | 'boleto';
  pago: boolean;
  fornecedor?: string;
  observacao?: string;
}

export type FormaPagamento = 'pix' | 'dinheiro' | 'cartao_credito' | 'cartao_debito' | 'fiado';

export interface ItemCarrinho {
  id: string;
  estoqueItemId: string;
  codigo: string;
  nome: string;
  tipo: TipoItemEstoque;
  marca?: string;
  modeloCompativel?: string;
  quantidade: number;
  preco_unitario: number;
  preco_custo: number;
  subtotal: number;
  foto?: string;
  estoqueDisponivel: number;
  estoqueIlimitado?: boolean;
}

export interface VendaItem {
  estoqueItemId?: string;
  codigo: string;
  nome: string;
  tipo?: TipoItemEstoque | 'servico' | 'peca' | 'acessorio';
  quantidade: number;
  preco_unitario: number;
  preco_custo: number;
  subtotal: number;
}

export interface Venda {
  id: string;
  numeroVenda: number;
  origem: 'balcao' | 'os';
  osId?: string;
  osNumero?: number;
  data: string;
  hora: string;
  timestamp: number;
  operadorId: string;
  operadorNome: string;
  clienteId?: string;
  clienteNome?: string;
  itens: VendaItem[];
  subtotal: number;
  desconto: number;
  valorTotal: number;
  formaPagamento: FormaPagamento;
  valorRecebido?: number;
  troco?: number;
  cpfNaNota?: string;
  status: 'concluida' | 'estornada';
  dataEstorno?: string;
  operadorEstornoNome?: string;
  motivoEstorno?: string;
}

export interface MovimentacaoCaixa {
  id: string;
  sessaoId: string;
  tipo: 'suprimento' | 'sangria' | 'venda' | 'estorno';
  valor: number;
  descricao: string;
  operadorId: string;
  operadorNome: string;
  dataHora: string;
}

export interface SessaoCaixaTurno {
  id: string;
  operadorId: string;
  operadorNome: string;
  dataAbertura: string;
  horaAbertura: string;
  timestampAbertura: number;
  status: 'aberto' | 'fechado';
  valorInicialSuprimento: number;
  dataFechamento?: string;
  horaFechamento?: string;
  timestampFechamento?: number;
  valorDinheiroInformado?: number;
  valorCartaoInformado?: number;
  valorPixInformado?: number;
  valorTotalInformado?: number;
  valorDinheiroEsperado?: number;
  valorCartaoEsperado?: number;
  valorPixEsperado?: number;
  valorFiadoEsperado?: number;
  valorTotalVendasTurno?: number;
  valorTotalEsperadoGeral?: number;
  diferencaDinheiro?: number;
  diferencaCartao?: number;
  diferencaPix?: number;
  diferencaTotalGeral?: number;
  observacoesFechamento?: string;
}

export interface LogAuditoria {
  id: string;
  operadorId: string;
  operadorNome: string;
  acao: string;
  detalhes: string;
  dataHora: string;
}

export type StatusOrcamentoRapido = 'aberto' | 'aprovado' | 'recusado' | 'convertido';

export interface OrcamentoRapido {
  id: string;
  numero: number;
  status: StatusOrcamentoRapido;
  clienteId?: string;
  clienteNome: string;
  clienteTelefone: string;
  aparelho: {
    tipo: string;
    marca: string;
    modelo: string;
  };
  defeitoRelatado: string;
  observacoes?: string;
  itens: ItemOrdemServico[];
  desconto: number;
  valorTotal: number;
  garantiaDias: number;
  validadeDias: number;
  validoAte: string;
  dataCriacao: string;
  horaCriacao: string;
  osConvertidaId?: string;
  osConvertidaNumero?: number;
}

export interface BackupAssistencia {
  versao: 1;
  app: 'assistencia-tecnica-local';
  exportadoEm: string;
  dados: {
    config: ConfigAssistencia;
    equipe: MembroEquipe[];
    clientes: Cliente[];
    estoque: ItemEstoque[];
    ordens: OrdemServico[];
    orcamentos?: OrcamentoRapido[];
    vendas: Venda[];
    sessoesCaixa: SessaoCaixaTurno[];
    movimentacoesCaixa: MovimentacaoCaixa[];
    despesas?: DespesaOperacional[];
    logsAuditoria: LogAuditoria[];
    imagens?: Record<string, string>;
  };
}
