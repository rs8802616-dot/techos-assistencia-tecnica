/// <reference types="vite/client" />

export type CargoEquipe =
  | 'Dono / Administrador'
  | 'Loja / Funcionário'
  | 'Técnico'
  | 'Atendente / Caixa';

export interface PermissoesMembro {
  // 1. Bancada, OS, Orçamentos & Garantias
  abrir_os: boolean;
  editar_os: boolean;
  finalizar_os: boolean;
  gerenciar_orcamentos: boolean;
  gerenciar_garantias: boolean;

  // 2. PDV Balcão & Caixa / Turno
  vender_balcao: boolean;
  gestao_caixa: boolean;
  dar_desconto: boolean;
  alterar_preco: boolean;
  estornar_venda: boolean;
  reimprimir_comprovante: boolean;

  // 3. Estoque, Etiquetas & Clientes
  gerenciar_estoque: boolean;
  repor_estoque: boolean;
  excluir_estoque: boolean;
  imprimir_etiquetas: boolean;
  gerenciar_clientes: boolean;

  // 4. Financeiro, Custos, Relatórios & Admin
  ver_custo_lucro: boolean;
  gerenciar_despesas: boolean;
  ver_relatorios: boolean;
  configuracoes: boolean;
}

export type ChavePermissaoConfiguravelLoja = Exclude<keyof PermissoesMembro, 'configuracoes'>;

export interface ItemCatalogoPermissao {
  key: ChavePermissaoConfiguravelLoja;
  titulo: string;
  descricao: string;
  sensivel?: boolean;
}

export interface CategoriaCatalogoPermissao {
  id: string;
  titulo: string;
  itens: ItemCatalogoPermissao[];
}

export const CATALOGO_PERMISSOES_ASSISTENCIA: readonly CategoriaCatalogoPermissao[] = [
  {
    id: 'os_bancada',
    titulo: '1. Bancada, OS & Garantias',
    itens: [
      {
        key: 'abrir_os',
        titulo: 'Abrir Nova OS & Check-in',
        descricao: 'Registrar entrada de aparelho, checklist, fotos e senha',
      },
      {
        key: 'editar_os',
        titulo: 'Editar OS, Laudo & Peças',
        descricao: 'Atualizar diagnóstico técnico, status, peças e serviços',
      },
      {
        key: 'finalizar_os',
        titulo: 'Finalizar & Entregar OS',
        descricao: 'Receber pagamento na retirada e ativar prazo de garantia',
      },
      {
        key: 'gerenciar_orcamentos',
        titulo: 'Orçamentos Rápidos (Pré-OS)',
        descricao: 'Criar orçamentos, enviar no WhatsApp e converter em OS',
      },
      {
        key: 'gerenciar_garantias',
        titulo: 'Garantias & Retorno',
        descricao: 'Consultar garantias vigentes e abrir OS de retorno',
      },
    ],
  },
  {
    id: 'pdv_caixa',
    titulo: '2. PDV Balcão & Caixa / Turno',
    itens: [
      {
        key: 'vender_balcao',
        titulo: 'Vender no PDV Balcão',
        descricao: 'Vender acessórios e peças no caixa rápido',
      },
      {
        key: 'gestao_caixa',
        titulo: 'Caixa / Turno & Sangrias',
        descricao: 'Abrir/fechar turno de caixa, suprimentos e sangrias',
      },
      {
        key: 'dar_desconto',
        titulo: 'Conceder Desconto (PDV e OS)',
        descricao: 'Aplicar desconto em R$ ou % nas vendas e ordens',
      },
      {
        key: 'alterar_preco',
        titulo: 'Alterar Preço / Item Avulso',
        descricao: 'Mudar preço unitário ou lançar item avulso na OS',
      },
      {
        key: 'estornar_venda',
        titulo: 'Estornar / Cancelar Vendas',
        descricao: 'Cancelar venda concluída com devolução ao estoque',
        sensivel: true,
      },
      {
        key: 'reimprimir_comprovante',
        titulo: 'Imprimir 2ª Via & Termos',
        descricao: 'Imprimir via A4, cupom térmico e etiqueta de bancada',
      },
    ],
  },
  {
    id: 'estoque_clientes',
    titulo: '3. Estoque, Etiquetas & Clientes',
    itens: [
      {
        key: 'gerenciar_estoque',
        titulo: 'Cadastrar & Editar Peças/Serviços',
        descricao: 'Criar ou alterar peças, acessórios, serviços e fotos',
      },
      {
        key: 'repor_estoque',
        titulo: 'Entrada / Reposição de Lote',
        descricao: 'Lançar chegada de mercadorias e somar quantidades',
      },
      {
        key: 'excluir_estoque',
        titulo: 'Excluir Itens do Catálogo',
        descricao: 'Remover peças, acessórios ou serviços cadastrados',
        sensivel: true,
      },
      {
        key: 'imprimir_etiquetas',
        titulo: 'Gerar Etiquetas de Código/Preço',
        descricao: 'Imprimir etiquetas térmicas para gôndola e peças',
      },
      {
        key: 'gerenciar_clientes',
        titulo: 'Clientes, Fiado & Anti-Abandono',
        descricao: 'Cadastrar clientes, receber fiado e cobrar retirada',
      },
    ],
  },
  {
    id: 'financeiro_relatorios',
    titulo: '4. Custos, Despesas & Relatórios',
    itens: [
      {
        key: 'ver_custo_lucro',
        titulo: 'Ver Preço de Custo & Margem',
        descricao: 'Exibir custo de compra das peças e calculadora de margem',
        sensivel: true,
      },
      {
        key: 'gerenciar_despesas',
        titulo: 'Lançar Despesas da Loja',
        descricao: 'Registrar contas, fretes de peças e gastos operacionais',
        sensivel: true,
      },
      {
        key: 'ver_relatorios',
        titulo: 'Relatórios, DRE & Gráficos BI',
        descricao: 'Ver faturamento total, comissões e lucro líquido real',
        sensivel: true,
      },
    ],
  },
];

export const PERMISSOES_DONO_PADRAO: PermissoesMembro = {
  abrir_os: true,
  editar_os: true,
  finalizar_os: true,
  gerenciar_orcamentos: true,
  gerenciar_garantias: true,
  vender_balcao: true,
  gestao_caixa: true,
  dar_desconto: true,
  alterar_preco: true,
  estornar_venda: true,
  reimprimir_comprovante: true,
  gerenciar_estoque: true,
  repor_estoque: true,
  excluir_estoque: true,
  imprimir_etiquetas: true,
  gerenciar_clientes: true,
  ver_custo_lucro: true,
  gerenciar_despesas: true,
  ver_relatorios: true,
  configuracoes: true,
};

export const PERMISSOES_TECNICO_PADRAO: PermissoesMembro = {
  abrir_os: true,
  editar_os: true,
  finalizar_os: false,
  gerenciar_orcamentos: true,
  gerenciar_garantias: true,
  vender_balcao: true,
  gestao_caixa: false,
  dar_desconto: false,
  alterar_preco: false,
  estornar_venda: false,
  reimprimir_comprovante: true,
  gerenciar_estoque: true,
  repor_estoque: true,
  excluir_estoque: false,
  imprimir_etiquetas: true,
  gerenciar_clientes: true,
  ver_custo_lucro: false,
  gerenciar_despesas: false,
  ver_relatorios: false,
  configuracoes: false,
};

export const PERMISSOES_ATENDENTE_PADRAO: PermissoesMembro = {
  abrir_os: true,
  editar_os: true,
  finalizar_os: true,
  gerenciar_orcamentos: true,
  gerenciar_garantias: true,
  vender_balcao: true,
  gestao_caixa: true,
  dar_desconto: true,
  alterar_preco: false,
  estornar_venda: false,
  reimprimir_comprovante: true,
  gerenciar_estoque: false,
  repor_estoque: false,
  excluir_estoque: false,
  imprimir_etiquetas: true,
  gerenciar_clientes: true,
  ver_custo_lucro: false,
  gerenciar_despesas: false,
  ver_relatorios: false,
  configuracoes: false,
};

export const PERMISSOES_LOJA_FUNCIONARIO_PADRAO: PermissoesMembro = {
  abrir_os: true,
  editar_os: true,
  finalizar_os: true,
  gerenciar_orcamentos: true,
  gerenciar_garantias: true,
  vender_balcao: true,
  gestao_caixa: true,
  dar_desconto: false,
  alterar_preco: false,
  estornar_venda: false,
  reimprimir_comprovante: true,
  gerenciar_estoque: false,
  repor_estoque: false,
  excluir_estoque: false,
  imprimir_etiquetas: true,
  gerenciar_clientes: true,
  ver_custo_lucro: false,
  gerenciar_despesas: false,
  ver_relatorios: false,
  configuracoes: false,
};

export function normalizarPermissoesMembro(
  parcial?: Partial<Record<keyof PermissoesMembro, unknown>> | null,
  base: PermissoesMembro = PERMISSOES_LOJA_FUNCIONARIO_PADRAO,
  forcarSemConfiguracoes = false
): PermissoesMembro {
  const out: PermissoesMembro = { ...base };
  if (parcial && typeof parcial === 'object') {
    for (const chave of Object.keys(base) as Array<keyof PermissoesMembro>) {
      if (typeof parcial[chave] === 'boolean') {
        out[chave] = parcial[chave] as boolean;
      }
    }
  }
  if (forcarSemConfiguracoes) {
    out.configuracoes = false;
  }
  return out;
}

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

export interface NfceRegistro {
  ref: string;
  status: 'processando_autorizacao' | 'autorizado' | 'erro_autorizacao' | 'cancelado';
  ambiente: 'homologacao' | 'producao';
  numero?: string;
  serie?: string;
  chave?: string;
  danfeUrl?: string;
  xmlUrl?: string;
  qrcodeUrl?: string;
  mensagemSefaz?: string;
  emitidoEm?: string;
}

export interface ConfigFiscalAssistencia {
  habilitado: boolean;
  provedorFiscal?: 'focus_nfe' | 'nuvem_fiscal';
  ambiente: 'homologacao' | 'producao';
  tokenFocusNfe?: string;
  nuvemFiscalClientId?: string;
  nuvemFiscalClientSecret?: string;
  razaoSocial: string;
  nomeFantasia?: string;
  inscricaoEstadual: string;
  regimeTributario: '1' | '2' | '3' | '4';
  cep?: string;
  logradouro?: string;
  numero?: string;
  bairro?: string;
  municipio?: string;
  uf: string;
  codigoMunicipioIbge: string;
  serieNfce: number;
  proximoNumeroNfce: number;
  idCsc: string;
  codigoCsc: string;
  ncmPadrao: string;
  cfopPadrao: string;
  csosnPadrao: string;
  unidadePadrao?: string;
  certificadoA1ConfiguradoNaFocus?: boolean;
  emitirAutomaticoNoPdv: boolean;
  taxaCreditoPct: number;
  taxaDebitoPct: number;
  taxaPixOnlinePct: number;
}

export const CONFIG_FISCAL_PADRAO: ConfigFiscalAssistencia = {
  habilitado: false,
  provedorFiscal: 'focus_nfe',
  ambiente: 'homologacao',
  tokenFocusNfe: '',
  nuvemFiscalClientId: '',
  nuvemFiscalClientSecret: '',
  razaoSocial: '',
  nomeFantasia: '',
  inscricaoEstadual: '',
  regimeTributario: '1',
  cep: '',
  logradouro: '',
  numero: '',
  bairro: '',
  municipio: '',
  uf: 'SP',
  codigoMunicipioIbge: '',
  serieNfce: 1,
  proximoNumeroNfce: 1,
  idCsc: '000001',
  codigoCsc: '',
  ncmPadrao: '85177900',
  cfopPadrao: '5102',
  csosnPadrao: '102',
  unidadePadrao: 'UN',
  certificadoA1ConfiguradoNaFocus: false,
  emitirAutomaticoNoPdv: false,
  taxaCreditoPct: 3.49,
  taxaDebitoPct: 1.49,
  taxaPixOnlinePct: 0,
};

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
  nfce?: NfceRegistro;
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
