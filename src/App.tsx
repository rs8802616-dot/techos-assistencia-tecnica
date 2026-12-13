import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Bell,
  BookOpen,
  Calculator,
  CalendarClock,
  Camera,
  ChevronDown,
  ClipboardList,
  CreditCard,
  Crown,
  DollarSign,
  LayoutDashboard,
  LogOut,
  Menu,
  Monitor,
  Package,
  PackagePlus,
  Pencil,
  PieChart,
  Plus,
  QrCode,
  Receipt,
  Scale,
  Search,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Store,
  Tag,
  TrendingUp,
  Users,
  Wallet,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import {
  CATEGORIAS_ASSISTENCIA,
  CONFIG_FISCAL_PADRAO,
  Cliente,
  CompraFiado,
  ConfigAssistencia,
  ConfigFiscalAssistencia,
  DespesaOperacional,
  FormaPagamento,
  ItemCarrinho,
  ItemEstoque,
  LogAuditoria,
  MembroEquipe,
  MovimentacaoCaixa,
  OrcamentoRapido,
  OrdemServico,
  PERMISSOES_ATENDENTE_PADRAO,
  PERMISSOES_DONO_PADRAO,
  PERMISSOES_LOJA_FUNCIONARIO_PADRAO,
  PERMISSOES_TECNICO_PADRAO,
  SessaoCaixaTurno,
  StatusOrdemServico,
  TipoItemEstoque,
  Venda,
  VendaItem,
  normalizarPermissoesMembro,
} from './types';
import {
  aplicarDeltaEstoqueOs,
  aplicarEntradaLoteEstoque,
  CHAVES_BANCO_LOCAL,
  converterOrcamentoEmOs,
  criarOsRetornoGarantia,
  EntradaReposicaoEstoque,
  inicializarBancoLocalSeNecessario,
  limparParaUsoLimpo,
  preencherFotosPadraoEstoque,
} from './lib/localDatabase';
import { lerJsonStorage, salvarJsonStorage } from './lib/safeStorage';
import {
  carregarTodasImagensIndexedDB,
  importarImagensEmLoteIndexedDB,
  obterFotoCache,
  subscreverCacheImagens,
} from './lib/imageIndexedDB';
import {
  adicionarDiasIso,
  obterDataHoraBr,
  obterDataLocalISO,
  obterHoraLocalHHMM,
} from './lib/dateUtils';
import { tocarBeep, tocarSomAlerta, tocarSomSucesso } from './lib/soundUtils';
import {
  formatarMoeda,
  formatarNumeroOrcamento,
  formatarNumeroOs,
  isOsAtrasada,
  STATUS_OS_META,
} from './utils/formatters';
import { gerarIdLocal } from './utils/security';
import {
  SessaoServidor,
  checarSessaoMasterServidor,
  deslogarCloudSeguro,
  escutarEventosSessaoLocal,
  extrairLojaDaUrl,
  isAmbienteProducaoWeb,
  montarMembroDaSessao,
  notificarEventoSessaoLocal,
  obterLojaIdAtual,
  obterPermissoesPorRole,
  salvarLojaIdAtual,
  sincronizarSessaoFirebase,
  validarMasterTokenServidor,
  verificarSessaoAtivaServidor,
} from './lib/authClient';
import {
  StatusSyncNuvem,
  carregarEstadoNuvemLoja,
  cloudSyncAtivo,
  salvarConfigAssistenciaNuvem,
  salvarFotoMidiaNuvem,
  sincronizarColecaoNuvem,
  sincronizarLogsNovosNuvem,
} from './lib/cloudDatabase';
import { useVoltarHierarquico } from './hooks/useVoltarHierarquico';

import { DashboardView } from './components/DashboardView';
import { OrdemServicoBoard } from './components/OrdemServicoBoard';
import { AbaOsModal, OrdemServicoModal } from './components/OrdemServicoModal';
import { OrcamentosView } from './components/OrcamentosView';
import { AgendaBancadaModal } from './components/AgendaBancadaModal';
import { ImprimirOsModal } from './components/ImprimirOsModal';
import { FinalizarOsModal } from './components/FinalizarOsModal';
import { CaixaPdvLateralPanel } from './components/CaixaPdvLateralPanel';
import { CadastroItemModal } from './components/CadastroItemModal';
import { ReposicaoEstoqueModal } from './components/ReposicaoEstoqueModal';
import { GarantiasView } from './components/GarantiasView';
import { DespesasModal } from './components/DespesasModal';
import { ClientesView } from './components/ClientesView';
import { GestaoCaixaModal } from './components/GestaoCaixaModal';
import { CupomVendaModal } from './components/CupomVendaModal';
import { AbaCentralRelatorios, CentralRelatoriosModal } from './components/CentralRelatoriosModal';
import { GraficosAnaliseModal } from './components/GraficosAnaliseModal';
import { EtiquetasModal } from './components/EtiquetasModal';
import { CentroNotificacoesModal } from './components/CentroNotificacoesModal';
import { AbaConfigModal, ConfiguracoesModal } from './components/ConfiguracoesModal';
import { TelaLoginModal } from './components/TelaLoginModal';
import { TelaLoginGate } from './components/TelaLoginGate';
import { PainelProgramadorView } from './components/PainelProgramadorView';
import { UnrecognizedLinkView } from './components/UnrecognizedLinkView';
import { ManualUsuarioModal } from './components/ManualUsuarioModal';
import { LeitorCameraModal } from './components/LeitorCameraModal';
import {
  CentralAntiAbandonoModal,
  calcularDiasRetencaoOs,
} from './components/CentralAntiAbandonoModal';
import { CalculadoraPrecoReparoModal } from './components/CalculadoraPrecoReparoModal';
import { CentralPagamentosFiscalModal } from './components/CentralPagamentosFiscalModal';
import { ConfigPixOnlineModal } from './components/ConfigPixOnlineModal';
import { ConfigMaquininhaModal } from './components/ConfigMaquininhaModal';
import { ConfigDisplayPixModal } from './components/ConfigDisplayPixModal';
import {
  ConfigPixOnline,
  carregarConfigPixOnlineLocal,
  isPixOnlinePronto,
  obterConfigPixOnlineServidor,
} from './lib/pixOnlineClient';
import {
  ConfigMaquininha,
  carregarConfigMaquininhaLocal,
  isMaquininhaPronta,
  obterConfigMaquininhaServidor,
} from './lib/maquininhaClient';
import {
  ConfigDisplayPix,
  carregarConfigDisplayPixLocal,
  obterConfigDisplayPixServidor,
} from './lib/displayPixClient';

type AbaPrincipal =
  | 'dashboard'
  | 'os'
  | 'orcamentos'
  | 'pdv'
  | 'estoque'
  | 'garantias'
  | 'clientes';

const TITULOS_ABAS: Record<AbaPrincipal, { titulo: string; buscaPlaceholder: string }> = {
  dashboard: {
    titulo: 'Início',
    buscaPlaceholder: 'Buscar OS, cliente ou peça...',
  },
  os: {
    titulo: 'Ordens de Serviço',
    buscaPlaceholder: 'Buscar OS por nº, cliente, aparelho ou IMEI...',
  },
  orcamentos: {
    titulo: 'Orçamentos Rápidos',
    buscaPlaceholder: 'Buscar orçamento por nº, cliente ou aparelho...',
  },
  pdv: {
    titulo: 'PDV Balcão',
    buscaPlaceholder: 'Buscar acessório ou peça para lançar no caixa...',
  },
  estoque: {
    titulo: 'Estoque & Peças',
    buscaPlaceholder: 'Buscar peça por nome, código ou modelo compatível...',
  },
  garantias: {
    titulo: 'Garantias',
    buscaPlaceholder: 'Buscar garantia por OS, cliente ou IMEI...',
  },
  clientes: {
    titulo: 'Clientes',
    buscaPlaceholder: 'Buscar cliente por nome, telefone ou CPF...',
  },
};

export default function App() {
  const [estadoInicial] = useState(() => inicializarBancoLocalSeNecessario());

  const [config, setConfig] = useState<ConfigAssistencia>(estadoInicial.config);
  const [equipe, setEquipe] = useState<MembroEquipe[]>(estadoInicial.equipe);
  const [clientes, setClientes] = useState<Cliente[]>(estadoInicial.clientes);
  const [estoque, setEstoque] = useState<ItemEstoque[]>(estadoInicial.estoque);
  const [ordens, setOrdens] = useState<OrdemServico[]>(estadoInicial.ordens);
  const [orcamentos, setOrcamentos] = useState<OrcamentoRapido[]>(estadoInicial.orcamentos);
  const [vendas, setVendas] = useState<Venda[]>(estadoInicial.vendas);
  const [sessoesCaixa, setSessoesCaixa] = useState<SessaoCaixaTurno[]>(estadoInicial.sessoesCaixa);
  const [movimentacoesCaixa, setMovimentacoesCaixa] = useState<MovimentacaoCaixa[]>(
    estadoInicial.movimentacoesCaixa
  );
  const [despesas, setDespesas] = useState<DespesaOperacional[]>(estadoInicial.despesas);
  const [logsAuditoria, setLogsAuditoria] = useState<LogAuditoria[]>(estadoInicial.logsAuditoria);

  const [membroAtivoId, setMembroAtivoId] = useState<string>(() => {
    const salvo = lerJsonStorage<string>(CHAVES_BANCO_LOCAL.SESSAO_MEMBRO_ID, '');
    return salvo || estadoInicial.equipe[0]?.id || 'membro_dono';
  });

  const [sessaoNuvem, setSessaoNuvem] = useState<SessaoServidor | null>(null);
  const [statusNuvem, setStatusNuvem] = useState<StatusSyncNuvem>('offline');
  const [verificandoSessao, setVerificandoSessao] = useState<boolean>(true);
  const [servidorAuthConfigurado, setServidorAuthConfigurado] = useState<boolean>(() =>
    isAmbienteProducaoWeb()
  );
  const [isPortalMasterAutorizado, setIsPortalMasterAutorizado] = useState<boolean>(false);
  const [mostrarPainelProgramador, setMostrarPainelProgramador] = useState<boolean>(true);
  const [sessaoLocalAutorizada, setSessaoLocalAutorizada] = useState<boolean>(false);
  const [avisoSessaoEncerrada, setAvisoSessaoEncerrada] = useState<string>('');
  const [lojaSenhaRevogada, setLojaSenhaRevogada] = useState<boolean>(false);
  const [lojaUsuarioRevogado, setLojaUsuarioRevogado] = useState<string | null>(null);
  const [lojaNaoEncontrada, setLojaNaoEncontrada] = useState<boolean>(false);
  const [lojaBloqueada, setLojaBloqueada] = useState<boolean>(false);
  const [modulosPlanoLoja, setModulosPlanoLoja] = useState<Record<string, boolean> | null>(null);
  const hidratandoNuvemRef = useRef<boolean>(false);

  const [configPixOnline, setConfigPixOnline] = useState<ConfigPixOnline | null>(() =>
    carregarConfigPixOnlineLocal(obterLojaIdAtual())
  );
  const [configMaquininha, setConfigMaquininha] = useState<ConfigMaquininha | null>(() =>
    carregarConfigMaquininhaLocal(obterLojaIdAtual())
  );
  const [configDisplayPix, setConfigDisplayPix] = useState<ConfigDisplayPix | null>(() =>
    carregarConfigDisplayPixLocal(obterLojaIdAtual())
  );
  const [modalConfigPixOnlineAberto, setModalConfigPixOnlineAberto] = useState(false);
  const [modalConfigMaquininhaAberto, setModalConfigMaquininhaAberto] = useState(false);
  const [modalConfigDisplayPixAberto, setModalConfigDisplayPixAberto] = useState(false);
  const [modalCentralPagamentosVisivel, setModalCentralPagamentosVisivel] = useState(false);
  const [grupoMenuAberto, setGrupoMenuAberto] = useState<
    'atendimento' | 'estoque' | 'financeiro' | 'pagamentos' | 'config' | null
  >('atendimento');

  useEffect(() => {
    const lojaAlvo = sessaoNuvem?.lojaId || obterLojaIdAtual();
    if (!lojaAlvo) return;
    let ativo = true;
    obterConfigPixOnlineServidor(lojaAlvo)
      .then((r) => {
        if (ativo && r.sucesso && r.config) setConfigPixOnline(r.config);
      })
      .catch(() => {});
    obterConfigMaquininhaServidor(lojaAlvo)
      .then((r) => {
        if (ativo && r.sucesso && r.config) setConfigMaquininha(r.config);
      })
      .catch(() => {});
    obterConfigDisplayPixServidor(lojaAlvo)
      .then((r) => {
        if (ativo && r.sucesso && r.config) setConfigDisplayPix(r.config);
      })
      .catch(() => {});
    return () => {
      ativo = false;
    };
  }, [sessaoNuvem?.lojaId]);

  const [rotaMasterInfo] = useState(() => {
    if (typeof window === 'undefined') return { ehMasterUrl: false, token: '' };
    try {
      const url = new URL(window.location.href);
      const portal = String(url.searchParams.get('portal') || '').toLowerCase();
      const token = String(url.searchParams.get('token') || '').trim();
      if (token) {
        url.searchParams.delete('token');
        const qs = url.searchParams.toString();
        window.history.replaceState({}, '', `${url.pathname}${qs ? `?${qs}` : ''}`);
      }
      return { ehMasterUrl: portal === 'master', token };
    } catch {
      return { ehMasterUrl: false, token: '' };
    }
  });

  const membroAtivo = useMemo(() => {
    if (sessaoNuvem) {
      return montarMembroDaSessao(sessaoNuvem, equipe);
    }
    const local = equipe.find((m) => m.id === membroAtivoId && m.ativo) || equipe[0];
    if (!local) return local;
    const baseLocal =
      local.cargo === 'Dono / Administrador'
        ? PERMISSOES_DONO_PADRAO
        : local.cargo === 'Loja / Funcionário'
          ? PERMISSOES_LOJA_FUNCIONARIO_PADRAO
          : local.cargo === 'Atendente / Caixa'
            ? PERMISSOES_ATENDENTE_PADRAO
            : PERMISSOES_TECNICO_PADRAO;
    return {
      ...local,
      permissoes: normalizarPermissoesMembro(
        local.permissoes,
        baseLocal,
        local.cargo !== 'Dono / Administrador'
      ),
    };
  }, [sessaoNuvem, equipe, membroAtivoId]);

  const moduloPlanoAtivo = (chave: string) =>
    !modulosPlanoLoja || modulosPlanoLoja[chave] !== false;

  const podeAbrirOs = Boolean(membroAtivo?.permissoes?.abrir_os) && moduloPlanoAtivo('os');
  const podeGerenciarOrcamentos =
    Boolean(membroAtivo?.permissoes?.gerenciar_orcamentos) && moduloPlanoAtivo('orcamentos');
  const podeGerenciarGarantias =
    Boolean(membroAtivo?.permissoes?.gerenciar_garantias) && moduloPlanoAtivo('garantias');
  const podeVenderBalcao = Boolean(membroAtivo?.permissoes?.vender_balcao) && moduloPlanoAtivo('pdv');
  const podeGestaoCaixa = Boolean(membroAtivo?.permissoes?.gestao_caixa) && moduloPlanoAtivo('caixa');
  const podeReimprimir = Boolean(membroAtivo?.permissoes?.reimprimir_comprovante);
  const podeGerenciarEstoque =
    Boolean(membroAtivo?.permissoes?.gerenciar_estoque) && moduloPlanoAtivo('estoque');
  const podeReporEstoque = Boolean(
    (membroAtivo?.permissoes?.repor_estoque || membroAtivo?.permissoes?.gerenciar_estoque) &&
      moduloPlanoAtivo('estoque')
  );
  const podeExcluirEstoque =
    Boolean(membroAtivo?.permissoes?.excluir_estoque) && moduloPlanoAtivo('estoque');
  const podeImprimirEtiquetas =
    Boolean(membroAtivo?.permissoes?.imprimir_etiquetas) && moduloPlanoAtivo('etiquetas');
  const podeGerenciarClientes =
    Boolean(membroAtivo?.permissoes?.gerenciar_clientes) && moduloPlanoAtivo('clientes');
  const podeVerCustoLucro = Boolean(
    membroAtivo?.permissoes?.ver_custo_lucro || membroAtivo?.permissoes?.ver_relatorios
  );
  const podeGerenciarDespesas = Boolean(
    (membroAtivo?.permissoes?.gerenciar_despesas || membroAtivo?.permissoes?.ver_relatorios) &&
      moduloPlanoAtivo('despesas')
  );
  const podeVerFinanceiro =
    Boolean(membroAtivo?.permissoes?.ver_relatorios) && moduloPlanoAtivo('relatorios');
  const podeConfigurar = Boolean(membroAtivo?.permissoes?.configuracoes);
  const ehAdminAtivo = podeConfigurar;
  const sessaoLiberada = servidorAuthConfigurado
    ? Boolean(sessaoNuvem)
    : sessaoLocalAutorizada;

  // Persistência local automática
  useEffect(() => {
    salvarJsonStorage(CHAVES_BANCO_LOCAL.CONFIG, config);
  }, [config]);
  useEffect(() => {
    salvarJsonStorage(CHAVES_BANCO_LOCAL.EQUIPE, equipe);
  }, [equipe]);
  useEffect(() => {
    salvarJsonStorage(CHAVES_BANCO_LOCAL.CLIENTES, clientes);
  }, [clientes]);
  useEffect(() => {
    salvarJsonStorage(CHAVES_BANCO_LOCAL.ESTOQUE, estoque);
  }, [estoque]);
  useEffect(() => {
    salvarJsonStorage(CHAVES_BANCO_LOCAL.ORDENS, ordens);
  }, [ordens]);
  useEffect(() => {
    salvarJsonStorage(CHAVES_BANCO_LOCAL.ORCAMENTOS, orcamentos);
  }, [orcamentos]);
  useEffect(() => {
    salvarJsonStorage(CHAVES_BANCO_LOCAL.VENDAS, vendas);
  }, [vendas]);
  useEffect(() => {
    salvarJsonStorage(CHAVES_BANCO_LOCAL.SESSOES_CAIXA, sessoesCaixa);
  }, [sessoesCaixa]);
  useEffect(() => {
    salvarJsonStorage(CHAVES_BANCO_LOCAL.MOVIMENTACOES_CAIXA, movimentacoesCaixa);
  }, [movimentacoesCaixa]);
  useEffect(() => {
    salvarJsonStorage(CHAVES_BANCO_LOCAL.DESPESAS, despesas);
  }, [despesas]);
  useEffect(() => {
    salvarJsonStorage(CHAVES_BANCO_LOCAL.LOGS, logsAuditoria.slice(0, 200));
  }, [logsAuditoria]);
  useEffect(() => {
    salvarJsonStorage(CHAVES_BANCO_LOCAL.SESSAO_MEMBRO_ID, membroAtivo?.id || 'membro_dono');
  }, [membroAtivo?.id]);

  // Cache de imagens IndexedDB
  const [, setVersaoImagens] = useState(0);
  useEffect(() => {
    carregarTodasImagensIndexedDB().catch(() => {});
    return subscreverCacheImagens(() => setVersaoImagens((v) => v + 1));
  }, []);

  // UI e Navegação
  const [abaPrincipal, setAbaPrincipal] = useState<AbaPrincipal>('os');
  const [busca, setBusca] = useState('');
  const [filtroTipoEstoque, setFiltroTipoEstoque] = useState<'todos' | 'peca' | 'acessorio'>(
    'todos'
  );
  const [filtroCategoriaEstoque, setFiltroCategoriaEstoque] = useState<string>('todas');
  const [apenasEstoqueBaixo, setApenasEstoqueBaixo] = useState<boolean>(false);
  const [menuAtivo, setMenuAtivo] = useState(false);

  // Carrinho Balcão
  const [carrinho, setCarrinho] = useState<ItemCarrinho[]>([]);
  const [modalCarrinhoMobile, setModalCarrinhoMobile] = useState(false);

  // Modais
  const [modalOsAberto, setModalOsAberto] = useState(false);
  const [osEdicao, setOsEdicao] = useState<OrdemServico | null>(null);
  const [abaOsModalInicial, setAbaOsModalInicial] = useState<AbaOsModal>('atendimento');
  const [osParaImprimir, setOsParaImprimir] = useState<OrdemServico | null>(null);
  const [osParaFinalizar, setOsParaFinalizar] = useState<OrdemServico | null>(null);

  const [modalCadastroItem, setModalCadastroItem] = useState(false);
  const [modoCadastroModal, setModoCadastroModal] = useState<'estoque_fisico' | 'servico'>(
    'estoque_fisico'
  );
  const [itemEstoqueEdicao, setItemEstoqueEdicao] = useState<ItemEstoque | null>(null);
  const [codigoInicialCadastro, setCodigoInicialCadastro] = useState('');
  const [modalReposicaoVisivel, setModalReposicaoVisivel] = useState(false);

  const [modalDespesasVisivel, setModalDespesasVisivel] = useState(false);
  const [modalCaixaVisivel, setModalCaixaVisivel] = useState(false);
  const [cupomVendaAtual, setCupomVendaAtual] = useState<{
    venda: Venda;
    telefone?: string;
  } | null>(null);
  const [modalRelatoriosVisivel, setModalRelatoriosVisivel] = useState(false);
  const [abaRelatoriosInicial, setAbaRelatoriosInicial] =
    useState<AbaCentralRelatorios>('faturamento');
  const [modalGraficosVisivel, setModalGraficosVisivel] = useState(false);
  const [modalEtiquetasVisivel, setModalEtiquetasVisivel] = useState(false);
  const [modalNotificacoesVisivel, setModalNotificacoesVisivel] = useState(false);
  const [modalAgendaVisivel, setModalAgendaVisivel] = useState(false);
  const [modalAntiAbandonoVisivel, setModalAntiAbandonoVisivel] = useState(false);
  const [modalCalculadoraPrecoVisivel, setModalCalculadoraPrecoVisivel] = useState(false);
  const [modalConfigVisivel, setModalConfigVisivel] = useState(false);
  const [abaConfigInicial, setAbaConfigInicial] = useState<AbaConfigModal>('loja');
  const [configFiscal, setConfigFiscal] = useState<ConfigFiscalAssistencia>(() => ({
    ...CONFIG_FISCAL_PADRAO,
    ...lerJsonStorage<Partial<ConfigFiscalAssistencia>>(
      'assistencia_tec_v1_config_fiscal',
      CONFIG_FISCAL_PADRAO
    ),
  }));

  useEffect(() => {
    salvarJsonStorage('assistencia_tec_v1_config_fiscal', configFiscal);
  }, [configFiscal]);
  const [modalLoginVisivel, setModalLoginVisivel] = useState(false);
  const [modalManualVisivel, setModalManualVisivel] = useState(false);

  useVoltarHierarquico(menuAtivo, () => setMenuAtivo(false));
  useVoltarHierarquico(modalCarrinhoMobile, () => setModalCarrinhoMobile(false));

  const [cameraConfig, setCameraConfig] = useState<{
    visivel: boolean;
    onDetectado: (cod: string) => void;
  }>({ visivel: false, onDetectado: () => {} });

  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const fotosSincronizadasRef = useRef<Set<string>>(new Set());

  const sincronizarEstoqueImediatoNuvem = (novoEstoque: ItemEstoque[]) => {
    const lojaAlvo = sessaoNuvem?.lojaId || obterLojaIdAtual();
    if (!cloudSyncAtivo() || !lojaAlvo) return;
    const ehAdminNuvem = ['master', 'admin', 'admin_loja', 'dono'].includes(
      String(sessaoNuvem?.role || '').toLowerCase()
    );
    void sincronizarColecaoNuvem(lojaAlvo, 'estoque', novoEstoque, {
      permitirRemocao: ehAdminNuvem,
    }).catch(() => {});
  };

  const sincronizarEstadoAtualNuvem = async (lojaOverride?: string) => {
    const lojaAlvo = lojaOverride || sessaoNuvem?.lojaId || obterLojaIdAtual();
    if (!cloudSyncAtivo() || !lojaAlvo) return;
    setStatusNuvem('sincronizando');
    const ehAdminNuvem = ['master', 'admin', 'admin_loja', 'dono'].includes(
      String(sessaoNuvem?.role || '').toLowerCase()
    );
    try {
      const tarefas: Array<Promise<unknown>> = [
        sincronizarColecaoNuvem(lojaAlvo, 'clientes', clientes, {
          permitirRemocao: ehAdminNuvem,
        }),
        sincronizarColecaoNuvem(lojaAlvo, 'estoque', estoque, {
          permitirRemocao: ehAdminNuvem,
        }),
        sincronizarColecaoNuvem(lojaAlvo, 'ordens_servico', ordens, {
          permitirRemocao: ehAdminNuvem,
        }),
        sincronizarColecaoNuvem(lojaAlvo, 'orcamentos', orcamentos, {
          permitirRemocao: ehAdminNuvem,
        }),
        sincronizarColecaoNuvem(lojaAlvo, 'vendas', vendas, {
          apenasCriacao: !ehAdminNuvem,
        }),
        sincronizarColecaoNuvem(lojaAlvo, 'sessoes_caixa', sessoesCaixa),
        sincronizarColecaoNuvem(lojaAlvo, 'movimentacoes_caixa', movimentacoesCaixa, {
          apenasCriacao: !ehAdminNuvem,
        }),
        sincronizarLogsNovosNuvem(lojaAlvo, logsAuditoria.slice(0, 100)),
      ];

      if (ehAdminNuvem) {
        tarefas.unshift(
          salvarConfigAssistenciaNuvem(lojaAlvo, config),
          sincronizarColecaoNuvem(lojaAlvo, 'equipe', equipe, { permitirRemocao: true }),
          sincronizarColecaoNuvem(lojaAlvo, 'despesas', despesas, {
            permitirRemocao: true,
          })
        );
      } else if (podeGerenciarDespesas) {
        tarefas.push(
          sincronizarColecaoNuvem(lojaAlvo, 'despesas', despesas, {
            permitirRemocao: false,
          })
        );
      }

      const resultados = await Promise.allSettled(tarefas);
      const imagensLocais = await carregarTodasImagensIndexedDB();
      for (const [fotoId, dataUrl] of Object.entries(imagensLocais)) {
        if (fotosSincronizadasRef.current.has(fotoId)) continue;
        await salvarFotoMidiaNuvem(lojaAlvo, fotoId, dataUrl);
        fotosSincronizadasRef.current.add(fotoId);
      }
      const todasFalharam =
        resultados.length > 0 && resultados.every((r) => r.status === 'rejected');
      setStatusNuvem(todasFalharam ? 'erro' : 'conectado');
    } catch {
      setStatusNuvem('erro');
    }
  };

  const carregarOuSubirLojaNuvem = async (sessao: SessaoServidor) => {
    setStatusNuvem('sincronizando');
    hidratandoNuvemRef.current = true;
    try {
      const remotos = await carregarEstadoNuvemLoja(sessao.lojaId);
      if (remotos && remotos.possuiDados) {
        if (remotos.config) {
          setConfig((prev) => ({ ...prev, ...remotos.config }));
        }
        if (remotos.equipe.length > 0) {
          setEquipe((prevLocal) =>
            remotos.equipe.map((mNuvem) => {
              const local = prevLocal.find((m) => m.id === mNuvem.id);
              return local?.senhaHash
                ? { ...mNuvem, senhaHash: local.senhaHash, senhaSalt: local.senhaSalt }
                : mNuvem;
            })
          );
        }
        if (remotos.clientes.length > 0) setClientes(remotos.clientes);
        if (remotos.estoque.length > 0) {
          let localMaisNovoDetectado = false;
          setEstoque((prevLocal) => {
            const mapaLocal = new Map(prevLocal.map((it) => [it.id, it]));
            const mesclado = remotos.estoque.map((rem) => {
              const loc = mapaLocal.get(rem.id);
              if (
                loc &&
                loc.atualizadoEm &&
                rem.atualizadoEm &&
                loc.atualizadoEm.length > 10 &&
                loc.atualizadoEm > rem.atualizadoEm
              ) {
                localMaisNovoDetectado = true;
                return loc;
              }
              return rem;
            });
            return preencherFotosPadraoEstoque(mesclado);
          });
          if (localMaisNovoDetectado) {
            window.setTimeout(() => {
              void sincronizarEstadoAtualNuvem(sessao.lojaId);
            }, 350);
          }
        }
        if (remotos.ordens.length > 0) setOrdens(remotos.ordens);
        if (remotos.orcamentos.length > 0) setOrcamentos(remotos.orcamentos);
        if (remotos.vendas.length > 0) setVendas(remotos.vendas);
        if (remotos.sessoesCaixa.length > 0) setSessoesCaixa(remotos.sessoesCaixa);
        if (remotos.movimentacoesCaixa.length > 0) {
          setMovimentacoesCaixa(remotos.movimentacoesCaixa);
        }
        if (remotos.despesas.length > 0) setDespesas(remotos.despesas);
        if (remotos.logsAuditoria.length > 0) setLogsAuditoria(remotos.logsAuditoria);
        if (Object.keys(remotos.fotosMidia).length > 0) {
          await importarImagensEmLoteIndexedDB(remotos.fotosMidia);
        }
        setStatusNuvem('conectado');
      } else {
        await sincronizarEstadoAtualNuvem(sessao.lojaId);
      }
    } catch {
      setStatusNuvem('erro');
    } finally {
      window.setTimeout(() => {
        hidratandoNuvemRef.current = false;
      }, 300);
    }
  };

  const encerrarSessaoComMotivo = useCallback(
    async (motivo?: string, chamarApiLogout = true) => {
      setMenuAtivo(false);
      setModalConfigVisivel(false);
      setModalRelatoriosVisivel(false);
      setModalGraficosVisivel(false);
      setModalDespesasVisivel(false);
      setModalReposicaoVisivel(false);
      setModalCadastroItem(false);
      setModalLoginVisivel(false);

      if (chamarApiLogout) {
        await deslogarCloudSeguro(motivo || 'Logout');
        notificarEventoSessaoLocal({ type: 'LOGOUT', motivo });
      }

      setSessaoNuvem(null);
      setIsPortalMasterAutorizado(false);
      setSessaoLocalAutorizada(false);
      setStatusNuvem('offline');
      if (typeof window !== 'undefined' && window.location.search.includes('portal=master')) {
        window.history.replaceState({}, '', window.location.pathname || '/');
      }
      if (motivo) {
        setAvisoSessaoEncerrada(motivo);
      }
      mostrarToast(motivo ? 'Sessão encerrada por segurança.' : 'Sessão encerrada com segurança.');
    },
    []
  );

  const revalidarSessaoInicial = useCallback(async () => {
    const lojaUrl = extrairLojaDaUrl();
    if (lojaUrl) {
      salvarLojaIdAtual(lojaUrl);
    }
    const lojaId = obterLojaIdAtual();
    try {
      if (rotaMasterInfo.ehMasterUrl) {
        if (rotaMasterInfo.token) {
          const val = await validarMasterTokenServidor(rotaMasterInfo.token);
          if (val.validado) {
            setIsPortalMasterAutorizado(true);
          } else {
            setIsPortalMasterAutorizado(false);
            setAvisoSessaoEncerrada(
              val.error || 'Token do Portal do Programador inválido ou não configurado.'
            );
          }
        } else {
          const chk = await checarSessaoMasterServidor();
          setIsPortalMasterAutorizado(Boolean(chk.validado));
        }
      }

      const res = await sincronizarSessaoFirebase(lojaId);
      setServidorAuthConfigurado(Boolean(res.servidorConfigurado));
      setLojaNaoEncontrada(Boolean(res.lojaNaoEncontrada));
      setLojaBloqueada(Boolean(res.lojaBloqueada));
      setModulosPlanoLoja(res.modulosLiberados || null);
      setLojaSenhaRevogada(Boolean(res.lojaSenhaRevogada));
      setLojaUsuarioRevogado(res.lojaUsuarioRevogado || null);
      if (res.autenticado && res.sessao) {
        setSessaoNuvem(res.sessao);
        const ehMaster = Boolean(
          res.sessao.is_master || String(res.sessao.role || '').toLowerCase() === 'master'
        );
        setMostrarPainelProgramador(ehMaster);
        setAvisoSessaoEncerrada('');
        void carregarOuSubirLojaNuvem(res.sessao);
      } else {
        setSessaoNuvem(null);
        setStatusNuvem('offline');
        if (res.sessaoEncerrada && res.motivoEncerramento) {
          setAvisoSessaoEncerrada(res.motivoEncerramento);
        }
      }
    } catch {
      setStatusNuvem('offline');
    } finally {
      setVerificandoSessao(false);
    }
  }, [rotaMasterInfo.ehMasterUrl, rotaMasterInfo.token]);

  useEffect(() => {
    void revalidarSessaoInicial();
  }, [revalidarSessaoInicial]);

  // Monitoramento de sessão única e revogação remota (outras abas + servidor)
  useEffect(() => {
    if (!sessaoNuvem) return;

    const unsubLocal = escutarEventosSessaoLocal((ev) => {
      if (
        ev.type === 'NEW_LOGIN' &&
        ev.operadorId === sessaoNuvem.operadorId &&
        ev.sessaoId &&
        sessaoNuvem.sessaoId &&
        ev.sessaoId !== sessaoNuvem.sessaoId
      ) {
        void encerrarSessaoComMotivo(
          'Você foi desconectado porque esta conta entrou em outra aba ou dispositivo.',
          false
        );
      } else if (ev.type === 'LOGOUT') {
        void encerrarSessaoComMotivo(ev.motivo || 'Sessão encerrada em outra aba.', false);
      }
    });

    const checarServidor = async () => {
      const res = await verificarSessaoAtivaServidor(sessaoNuvem.lojaId);
      if (res.sessaoEncerrada) {
        void encerrarSessaoComMotivo(
          res.motivoEncerramento || 'Sua sessão foi encerrada por segurança.',
          false
        );
        return;
      }
      if (res.autenticado && res.sessao) {
        const atualStr = JSON.stringify(sessaoNuvem.permissoes || null);
        const novaStr = JSON.stringify(res.sessao.permissoes || null);
        if (atualStr !== novaStr) {
          setSessaoNuvem(res.sessao);
        }
      }
    };

    const intervaloId = window.setInterval(() => {
      void checarServidor();
    }, 25000);

    const onFoco = () => {
      void checarServidor();
    };
    const onVisivel = () => {
      if (document.visibilityState === 'visible') {
        void checarServidor();
      }
    };

    window.addEventListener('focus', onFoco);
    document.addEventListener('visibilitychange', onVisivel);

    return () => {
      unsubLocal();
      window.clearInterval(intervaloId);
      window.removeEventListener('focus', onFoco);
      document.removeEventListener('visibilitychange', onVisivel);
    };
  }, [sessaoNuvem, encerrarSessaoComMotivo]);

  const handleSairSessao = async () => {
    await encerrarSessaoComMotivo('', true);
  };

  useEffect(() => {
    if (!sessaoNuvem || !cloudSyncAtivo() || hidratandoNuvemRef.current) return;
    const timer = window.setTimeout(() => {
      void sincronizarEstadoAtualNuvem(sessaoNuvem.lojaId);
    }, 350);
    return () => window.clearTimeout(timer);
  }, [
    sessaoNuvem,
    config,
    equipe,
    clientes,
    estoque,
    ordens,
    orcamentos,
    vendas,
    sessoesCaixa,
    movimentacoesCaixa,
    despesas,
    logsAuditoria,
  ]);

  const mostrarToast = (msg: string) => {
    setToastMsg(msg);
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToastMsg(null), 3200);
  };

  const abrirModalOs = (os: OrdemServico | null, abaIni: AbaOsModal = 'atendimento') => {
    setOsEdicao(os);
    setAbaOsModalInicial(abaIni);
    setModalOsAberto(true);
  };

  const abrirCentralRelatorios = (aba: AbaCentralRelatorios = 'faturamento') => {
    setMenuAtivo(false);
    if (!podeVerFinanceiro) {
      mostrarToast('Acesso restrito ao Administrador.');
      return;
    }
    setAbaRelatoriosInicial(aba);
    setModalRelatoriosVisivel(true);
  };

  const registrarLog = (acao: string, detalhes: string) => {
    setLogsAuditoria((prev) => [
      {
        id: gerarIdLocal('log'),
        operadorId: membroAtivo.id,
        operadorNome: membroAtivo.nome,
        acao,
        detalhes,
        dataHora: obterDataHoraBr(),
      },
      ...prev.slice(0, 199),
    ]);
  };

  const sessaoCaixaAtiva = useMemo(
    () => sessoesCaixa.find((s) => s.status === 'aberto') || null,
    [sessoesCaixa]
  );

  const hoje = obterDataLocalISO();
  const pecasBaixasCount = useMemo(
    () =>
      estoque.filter(
        (e) => e.ativo !== false && !e.estoqueIlimitado && e.quantidade <= e.estoqueMinimo
      ).length,
    [estoque]
  );
  const osAbertasCount = useMemo(
    () => ordens.filter((o) => o.status !== 'entregue' && o.status !== 'sem_conserto').length,
    [ordens]
  );
  const orcamentosAbertosCount = useMemo(
    () => orcamentos.filter((o) => o.status === 'aberto' || o.status === 'aprovado').length,
    [orcamentos]
  );
  const agendaPendenciasCount = useMemo(
    () => ordens.filter((o) => isOsAtrasada(o, hoje) || o.status === 'aguardando_peca').length,
    [ordens, hoje]
  );
  const aparelhosRetidos15dCount = useMemo(
    () =>
      ordens.filter((o) => o.status !== 'entregue' && calcularDiasRetencaoOs(o, hoje) >= 15)
        .length,
    [ordens, hoje]
  );
  const totalNotificacoes = useMemo(() => {
    const atrasadas = ordens.filter((o) => isOsAtrasada(o, hoje)).length;
    const prontas = ordens.filter((o) => o.status === 'pronto').length;
    const aguardandoPeca = ordens.filter((o) => o.status === 'aguardando_peca').length;
    return atrasadas + prontas + aguardandoPeca + pecasBaixasCount;
  }, [ordens, pecasBaixasCount, hoje]);

  const totalItensCarrinho = useMemo(
    () => carrinho.reduce((acc, it) => acc + it.quantidade, 0),
    [carrinho]
  );

  const despesasPendentesCount = useMemo(
    () => despesas.filter((d) => !d.pago).length,
    [despesas]
  );

  const resumoEstoque = useMemo(() => {
    const fisicos = estoque.filter(
      (e) => e.ativo !== false && e.tipo !== 'servico' && !e.estoqueIlimitado
    );
    const custoTotal = fisicos.reduce(
      (acc, it) => acc + (Number(it.precoCusto) || 0) * it.quantidade,
      0
    );
    const vendaTotal = fisicos.reduce(
      (acc, it) => acc + (Number(it.precoVenda) || 0) * it.quantidade,
      0
    );
    return {
      totalItens: fisicos.length,
      criticos: fisicos.filter((e) => e.quantidade <= e.estoqueMinimo).length,
      custoTotal,
      vendaTotal,
    };
  }, [estoque]);

  const contagemTiposEstoque = useMemo(() => {
    const fisicos = estoque.filter((e) => e.ativo !== false && e.tipo !== 'servico');
    return {
      todos: fisicos.length,
      peca: fisicos.filter((e) => e.tipo === 'peca').length,
      acessorio: fisicos.filter((e) => e.tipo === 'acessorio').length,
    };
  }, [estoque]);

  // Leitor de Código de Barras USB (Keyboard Wedge)
  useEffect(() => {
    let buffer = '';
    let ultimoTempo = 0;

    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const ehInput =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);
      if (ehInput) return;

      if (e.key === 'F2') {
        e.preventDefault();
        abrirModalOs(null, 'atendimento');
        return;
      }
      if (e.key === 'F4') {
        e.preventDefault();
        setAbaPrincipal('pdv');
        return;
      }
      if (e.key === 'F8') {
        e.preventDefault();
        setAbaPrincipal('orcamentos');
        return;
      }

      const agora = Date.now();
      if (agora - ultimoTempo > 90) {
        buffer = '';
      }
      ultimoTempo = agora;

      if (e.key === 'Enter') {
        const codigo = buffer.trim();
        buffer = '';
        if (codigo.length >= 3) {
          const encontrado = estoque.find(
            (it) =>
              it.codigo.toLowerCase() === codigo.toLowerCase() &&
              it.ativo !== false &&
              it.tipo !== 'servico'
          );
          if (encontrado) {
            adicionarAoCarrinho(encontrado, 1);
            setAbaPrincipal('pdv');
          } else {
            const osNum = Number(codigo.replace(/\D/g, ''));
            const osAchada = osNum ? ordens.find((o) => o.numero === osNum) : undefined;
            if (osAchada) {
              abrirModalOs(osAchada, 'atendimento');
            }
          }
        }
        return;
      }

      if (e.key.length === 1) {
        buffer += e.key;
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [estoque, ordens]);

  // Estoque filtrado (somente itens físicos: Peças e Acessórios; Serviços ficam exclusivos na OS)
  const estoqueFiltrado = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return estoque
      .filter((it) => {
        if (it.ativo === false || it.tipo === 'servico') return false;
        if (filtroTipoEstoque !== 'todos' && it.tipo !== filtroTipoEstoque) return false;
        if (filtroCategoriaEstoque !== 'todas' && it.categoria !== filtroCategoriaEstoque) {
          return false;
        }
        if (apenasEstoqueBaixo && (it.estoqueIlimitado || it.quantidade > it.estoqueMinimo)) {
          return false;
        }
        if (!termo) return true;
        return [
          it.codigo,
          it.nome,
          it.marca || '',
          it.modeloCompativel || '',
          it.localizacao || '',
          it.categoria,
        ]
          .join(' ')
          .toLowerCase()
          .includes(termo);
      })
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  }, [estoque, busca, filtroTipoEstoque, filtroCategoriaEstoque, apenasEstoqueBaixo]);

  const estoquePdvFiltrado = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return estoque
      .filter((it) => {
        if (it.ativo === false || it.tipo === 'servico') return false;
        if (filtroTipoEstoque !== 'todos' && it.tipo !== filtroTipoEstoque) return false;
        if (!termo) return true;
        return [
          it.codigo,
          it.nome,
          it.marca || '',
          it.modeloCompativel || '',
          it.localizacao || '',
          it.categoria,
        ]
          .join(' ')
          .toLowerCase()
          .includes(termo);
      })
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  }, [estoque, busca, filtroTipoEstoque]);

  // Handlers de Cliente
  const handleSalvarCliente = (cli: Cliente) => {
    setClientes((prev) => {
      const existe = prev.some((c) => c.id === cli.id);
      return existe ? prev.map((c) => (c.id === cli.id ? cli : c)) : [cli, ...prev];
    });
    mostrarToast(`Cliente "${cli.nome}" salvo.`);
  };

  const handleSalvarClienteRapido = (dados: {
    nome: string;
    telefone: string;
    cpfOuCnpj?: string;
  }): Cliente => {
    const novo: Cliente = {
      id: gerarIdLocal('cli'),
      nome: dados.nome,
      telefone: dados.telefone,
      cpfOuCnpj: dados.cpfOuCnpj || undefined,
      saldoDevedorTotal: 0,
      compras: [],
      pagamentos: [],
      dataCadastro: obterDataLocalISO(),
      ativo: true,
    };
    setClientes((prev) => [novo, ...prev]);
    return novo;
  };

  // Handlers de Estoque
  const handleSalvarItemEstoque = (item: ItemEstoque) => {
    const itemAtualizado = { ...item, atualizadoEm: new Date().toISOString() };
    setEstoque((prev) => {
      const existe = prev.some((e) => e.id === itemAtualizado.id);
      const proximo = existe
        ? prev.map((e) => (e.id === itemAtualizado.id ? itemAtualizado : e))
        : [itemAtualizado, ...prev];
      sincronizarEstoqueImediatoNuvem(proximo);
      return proximo;
    });
    setModalCadastroItem(false);
    setItemEstoqueEdicao(null);
    tocarSomSucesso(config.somAtivo);
    mostrarToast(`Item "${item.nome}" salvo no estoque.`);
  };

  const handleExcluirItemEstoque = (id: string) => {
    if (!podeExcluirEstoque) {
      mostrarToast('Sem permissão para excluir itens do catálogo.');
      return;
    }
    if (!window.confirm('Deseja excluir este item do estoque?')) return;
    if (ehAdminAtivo) {
      setEstoque((prev) => {
        const proximo = prev.filter((e) => e.id !== id);
        sincronizarEstoqueImediatoNuvem(proximo);
        return proximo;
      });
    } else {
      const agoraSyncIso = new Date().toISOString();
      setEstoque((prev) => {
        const proximo = prev.map((e) =>
          e.id === id ? { ...e, ativo: false, atualizadoEm: agoraSyncIso } : e
        );
        sincronizarEstoqueImediatoNuvem(proximo);
        return proximo;
      });
    }
    setModalCadastroItem(false);
    setItemEstoqueEdicao(null);
    mostrarToast('Item removido do estoque.');
  };

  const handleConfirmarReposicaoLote = (
    entradas: EntradaReposicaoEstoque[],
    fornecedorGeral: string
  ) => {
    const agoraSyncIso = new Date().toISOString();
    setEstoque((prev) => {
      const proximo = aplicarEntradaLoteEstoque(prev, entradas).map((it) =>
        entradas.some((e) => e.estoqueItemId === it.id) ? { ...it, atualizadoEm: agoraSyncIso } : it
      );
      sincronizarEstoqueImediatoNuvem(proximo);
      return proximo;
    });
    setModalReposicaoVisivel(false);
    tocarSomSucesso(config.somAtivo);
    registrarLog(
      'ENTRADA_ESTOQUE_LOTE',
      `${entradas.length} item(ns) repostos${fornecedorGeral ? ` (${fornecedorGeral})` : ''}`
    );
    mostrarToast(`Entrada de ${entradas.length} item(ns) registrada no estoque!`);
  };

  // Handlers de OS
  const handleSalvarOs = (osFinal: OrdemServico, deveBaixarPecas: boolean) => {
    const osAnterior = ordens.find((o) => o.id === osFinal.id);
    const { estoqueAtualizado, itensAtualizados } = aplicarDeltaEstoqueOs(
      estoque,
      osAnterior?.itens || [],
      osFinal.itens,
      deveBaixarPecas
    );

    const osComItensAtualizados: OrdemServico = {
      ...osFinal,
      itens: itensAtualizados,
    };

    setEstoque(estoqueAtualizado);
    setOrdens((prev) => {
      const existe = prev.some((o) => o.id === osComItensAtualizados.id);
      return existe
        ? prev.map((o) => (o.id === osComItensAtualizados.id ? osComItensAtualizados : o))
        : [osComItensAtualizados, ...prev];
    });

    if (!osAnterior) {
      setConfig((prev) => ({
        ...prev,
        proximoNumeroOs: Math.max(prev.proximoNumeroOs + 1, osComItensAtualizados.numero + 1),
      }));
    }

    setModalOsAberto(false);
    setOsEdicao(null);
    tocarSomSucesso(config.somAtivo);
    registrarLog(
      'OS_SALVA',
      `${formatarNumeroOs(osComItensAtualizados.numero)} (${osComItensAtualizados.clienteNome})`
    );
    mostrarToast(`${formatarNumeroOs(osComItensAtualizados.numero)} salva com sucesso!`);
  };

  const handleAbrirRetornoGarantia = (osOrigem: OrdemServico) => {
    const novaOsRetorno = criarOsRetornoGarantia(
      osOrigem,
      config.proximoNumeroOs,
      membroAtivo.nome
    );
    setOrdens((prev) => [novaOsRetorno, ...prev]);
    setConfig((prev) => ({ ...prev, proximoNumeroOs: prev.proximoNumeroOs + 1 }));
    abrirModalOs(novaOsRetorno, 'atendimento');
    setAbaPrincipal('os');
    mostrarToast(
      `Retorno de garantia ${formatarNumeroOs(novaOsRetorno.numero)} aberto!`
    );
  };

  const handleMudarStatusOs = (osId: string, novoStatus: StatusOrdemServico) => {
    const alvo = ordens.find((o) => o.id === osId);
    if (!alvo) return;
    const deveBaixar =
      novoStatus === 'aprovado' ||
      novoStatus === 'em_reparo' ||
      novoStatus === 'pronto' ||
      novoStatus === 'entregue';

    const { estoqueAtualizado, itensAtualizados } = aplicarDeltaEstoqueOs(
      estoque,
      alvo.itens,
      alvo.itens,
      novoStatus === 'sem_conserto' ? false : deveBaixar
    );

    const atualizada: OrdemServico = {
      ...alvo,
      status: novoStatus,
      itens: itensAtualizados,
      dataConclusao:
        novoStatus === 'pronto' && !alvo.dataConclusao
          ? obterDataLocalISO()
          : alvo.dataConclusao,
      historico: [
        ...alvo.historico,
        {
          id: gerarIdLocal('ev'),
          dataHora: obterDataHoraBr(),
          usuario: membroAtivo.nome,
          statusAnterior: alvo.status,
          statusNovo: novoStatus,
          descricao: `Status alterado para "${STATUS_OS_META[novoStatus].label}"`,
        },
      ],
    };

    setEstoque(estoqueAtualizado);
    setOrdens((prev) => prev.map((o) => (o.id === osId ? atualizada : o)));
    tocarBeep(config.somAtivo);
    mostrarToast(`${formatarNumeroOs(alvo.numero)} → ${STATUS_OS_META[novoStatus].label}`);
  };

  const handlePecaChegou = (os: OrdemServico) => {
    const atualizada: OrdemServico = {
      ...os,
      status: 'em_reparo',
      historico: [
        ...os.historico,
        {
          id: gerarIdLocal('ev'),
          dataHora: obterDataHoraBr(),
          usuario: membroAtivo.nome,
          statusAnterior: os.status,
          statusNovo: 'em_reparo',
          descricao: `Peça encomendada (${os.pecaEncomendada?.descricao || 'peça'}) chegou — encaminhada para bancada`,
        },
      ],
    };
    const { estoqueAtualizado, itensAtualizados } = aplicarDeltaEstoqueOs(
      estoque,
      os.itens,
      os.itens,
      true
    );
    setEstoque(estoqueAtualizado);
    setOrdens((prev) =>
      prev.map((o) => (o.id === os.id ? { ...atualizada, itens: itensAtualizados } : o))
    );
    tocarSomSucesso(config.somAtivo);
    mostrarToast(`${formatarNumeroOs(os.numero)}: peça chegou e foi para bancada!`);
  };

  // Orçamentos Rápidos
  const handleSalvarOrcamento = (orc: OrcamentoRapido) => {
    let ehNovo = false;
    setOrcamentos((prev) => {
      const existe = prev.some((o) => o.id === orc.id);
      ehNovo = !existe;
      return existe ? prev.map((o) => (o.id === orc.id ? orc : o)) : [orc, ...prev];
    });
    if (ehNovo) {
      setConfig((prev) => ({
        ...prev,
        proximoNumeroOrcamento: Math.max(
          (prev.proximoNumeroOrcamento || 1) + 1,
          orc.numero + 1
        ),
      }));
    }
    tocarSomSucesso(config.somAtivo);
    mostrarToast(`Orçamento ${formatarNumeroOrcamento(orc.numero)} salvo.`);
  };

  const handleExcluirOrcamento = (id: string) => {
    if (!ehAdminAtivo) {
      mostrarToast('Apenas o Administrador pode excluir orçamentos.');
      return;
    }
    setOrcamentos((prev) => prev.filter((o) => o.id !== id));
    mostrarToast('Orçamento removido.');
  };

  const handleConverterOrcamentoEmOs = (orc: OrcamentoRapido) => {
    const cliExistente = orc.clienteId
      ? clientes.find((c) => c.id === orc.clienteId)
      : clientes.find(
          (c) => c.nome.trim().toLowerCase() === orc.clienteNome.trim().toLowerCase()
        );
    const clienteFinal =
      cliExistente ||
      handleSalvarClienteRapido({
        nome: orc.clienteNome,
        telefone: orc.clienteTelefone,
      });

    const numeroOs = config.proximoNumeroOs;
    const novaOsBruta = converterOrcamentoEmOs(orc, numeroOs, clienteFinal, membroAtivo.nome);
    const { estoqueAtualizado, itensAtualizados } = aplicarDeltaEstoqueOs(
      estoque,
      [],
      novaOsBruta.itens,
      true
    );
    const novaOs: OrdemServico = { ...novaOsBruta, itens: itensAtualizados };

    setEstoque(estoqueAtualizado);
    setOrdens((prev) => [novaOs, ...prev]);
    setConfig((prev) => ({ ...prev, proximoNumeroOs: numeroOs + 1 }));
    setOrcamentos((prev) =>
      prev.map((o) =>
        o.id === orc.id
          ? {
              ...o,
              status: 'convertido',
              osConvertidaId: novaOs.id,
              osConvertidaNumero: novaOs.numero,
            }
          : o
      )
    );
    registrarLog(
      'ORCAMENTO_CONVERTIDO_OS',
      `${formatarNumeroOrcamento(orc.numero)} → ${formatarNumeroOs(novaOs.numero)}`
    );
    tocarSomSucesso(config.somAtivo);
    setAbaPrincipal('os');
    abrirModalOs(novaOs, 'atendimento');
    mostrarToast(
      `Orçamento aprovado! ${formatarNumeroOs(novaOs.numero)} aberta para ${clienteFinal.nome}.`
    );
  };

  const lancarFiadoCliente = (clienteId: string, venda: Venda) => {
    const compra: CompraFiado = {
      id: gerarIdLocal('fiado'),
      vendaId: venda.id,
      osNumero: venda.osNumero,
      data: venda.data,
      hora: venda.hora,
      timestamp: venda.timestamp,
      valorTotal: venda.valorTotal,
      valorPago: 0,
      saldoRestante: venda.valorTotal,
      itens: venda.itens.map((i) => ({
        codigo: i.codigo,
        nome: i.nome,
        quantidade: i.quantidade,
        preco_unitario: i.preco_unitario,
        subtotal: i.subtotal,
      })),
      operadorNome: venda.operadorNome,
      status: 'pendente',
    };

    setClientes((prev) =>
      prev.map((c) =>
        c.id === clienteId
          ? {
              ...c,
              saldoDevedorTotal: Number((c.saldoDevedorTotal + venda.valorTotal).toFixed(2)),
              compras: [compra, ...c.compras],
            }
          : c
      )
    );
  };

  const handleConfirmarFinalizacaoOs = (dados: {
    os: OrdemServico;
    formaPagamento: FormaPagamento;
    valorRecebido?: number;
    troco?: number;
    garantiaDias: number;
    cpfNaNota?: string;
    assinaturaEntregaBase64?: string;
    imprimirDepois: boolean;
  }) => {
    const {
      os,
      formaPagamento,
      valorRecebido,
      troco,
      garantiaDias,
      cpfNaNota,
      assinaturaEntregaBase64,
      imprimirDepois,
    } = dados;

    const { estoqueAtualizado, itensAtualizados } = aplicarDeltaEstoqueOs(
      estoque,
      os.itens,
      os.itens,
      true
    );

    const hojeIso = obterDataLocalISO();
    const horaAgora = obterHoraLocalHHMM();
    const garantiaAte = adicionarDiasIso(hojeIso, garantiaDias);
    const numVenda = config.proximoNumeroVenda;

    const itensVenda: VendaItem[] =
      itensAtualizados.length > 0
        ? itensAtualizados.map((it) => ({
            estoqueItemId: it.estoqueItemId,
            codigo: it.codigo || 'OS',
            nome: it.nome,
            tipo: it.tipo,
            quantidade: it.quantidade,
            preco_unitario: it.precoUnitario,
            preco_custo: it.precoCusto,
            subtotal: it.subtotal,
          }))
        : [
            {
              codigo: formatarNumeroOs(os.numero),
              nome: `Serviço OS (${os.aparelho.marca} ${os.aparelho.modelo})`,
              tipo: 'servico',
              quantidade: 1,
              preco_unitario: os.valorTotal,
              preco_custo: 0,
              subtotal: os.valorTotal,
            },
          ];

    const vendaGerada: Venda = {
      id: gerarIdLocal('vnd'),
      numeroVenda: numVenda,
      origem: 'os',
      osId: os.id,
      osNumero: os.numero,
      data: hojeIso,
      hora: horaAgora,
      timestamp: Date.now(),
      operadorId: membroAtivo.id,
      operadorNome: membroAtivo.nome,
      clienteId: os.clienteId,
      clienteNome: os.clienteNome,
      itens: itensVenda,
      subtotal: Number((os.valorPecas + os.valorServicos).toFixed(2)),
      desconto: os.desconto,
      valorTotal: os.valorTotal,
      formaPagamento,
      valorRecebido,
      troco,
      cpfNaNota,
      status: 'concluida',
    };

    const osFinalizada: OrdemServico = {
      ...os,
      status: 'entregue',
      itens: itensAtualizados,
      garantiaDias,
      garantiaAte,
      dataConclusao: os.dataConclusao || hojeIso,
      dataEntrega: hojeIso,
      horaEntrega: horaAgora,
      formaPagamento,
      vendaIdGerada: vendaGerada.id,
      pago: formaPagamento !== 'fiado',
      assinaturaEntregaBase64: assinaturaEntregaBase64 || os.assinaturaEntregaBase64,
      historico: [
        ...os.historico,
        {
          id: gerarIdLocal('ev'),
          dataHora: obterDataHoraBr(),
          usuario: membroAtivo.nome,
          statusAnterior: os.status,
          statusNovo: 'entregue',
          descricao: `OS finalizada e entregue (${formaPagamento.toUpperCase()}) • Garantia ${garantiaDias} dias`,
        },
      ],
    };

    setEstoque(estoqueAtualizado);
    setOrdens((prev) => prev.map((o) => (o.id === os.id ? osFinalizada : o)));
    setVendas((prev) => [vendaGerada, ...prev]);
    setConfig((prev) => ({ ...prev, proximoNumeroVenda: prev.proximoNumeroVenda + 1 }));

    if (formaPagamento === 'fiado' && os.clienteId) {
      lancarFiadoCliente(os.clienteId, { ...vendaGerada, valorTotal: os.valorRestante });
    }

    setOsParaFinalizar(null);
    tocarSomSucesso(config.somAtivo);
    registrarLog(
      'OS_ENTREGUE',
      `${formatarNumeroOs(os.numero)} entregue por ${formatarMoeda(os.valorTotal)}`
    );
    mostrarToast(`${formatarNumeroOs(os.numero)} finalizada e entregue!`);

    if (imprimirDepois) {
      setOsParaImprimir(osFinalizada);
    }
  };

  // Carrinho Balcão (exclusivo para Acessórios e Peças; Serviços são lançados na OS)
  const adicionarAoCarrinho = (prod: ItemEstoque, qtd = 1) => {
    if (prod.tipo === 'servico') {
      mostrarToast('Serviços são lançados apenas dentro da Ordem de Serviço.');
      return;
    }
    if (!prod.estoqueIlimitado && prod.quantidade <= 0 && !config.permitirVendaSemEstoque) {
      tocarSomAlerta(config.somAtivo);
      mostrarToast(`Estoque zerado para "${prod.nome}".`);
      return;
    }

    setCarrinho((prev) => {
      const idx = prev.findIndex((c) => c.estoqueItemId === prod.id);
      if (idx >= 0) {
        const atual = prev[idx];
        const novaQtd = atual.quantidade + qtd;
        if (
          !prod.estoqueIlimitado &&
          !config.permitirVendaSemEstoque &&
          novaQtd > prod.quantidade
        ) {
          tocarSomAlerta(config.somAtivo);
          mostrarToast(`Disponível em estoque: ${prod.quantidade} un.`);
          return prev;
        }
        const copia = [...prev];
        copia[idx] = {
          ...atual,
          quantidade: novaQtd,
          subtotal: Number((novaQtd * atual.preco_unitario).toFixed(2)),
        };
        return copia;
      }

      return [
        ...prev,
        {
          id: gerarIdLocal('car'),
          estoqueItemId: prod.id,
          codigo: prod.codigo,
          nome: prod.nome,
          tipo: prod.tipo,
          marca: prod.marca,
          modeloCompativel: prod.modeloCompativel,
          quantidade: qtd,
          preco_unitario: prod.precoVenda,
          preco_custo: prod.precoCusto,
          subtotal: Number((qtd * prod.precoVenda).toFixed(2)),
          foto: prod.foto,
          estoqueDisponivel: prod.quantidade,
          estoqueIlimitado: prod.estoqueIlimitado,
        },
      ];
    });
    tocarBeep(config.somAtivo);
  };

  const handleFinalizarVendaBalcao = (dados: {
    formaPagamento: FormaPagamento;
    clienteId?: string;
    desconto: number;
    valorRecebido?: number;
    troco?: number;
    cpfNaNota?: string;
  }): boolean => {
    if (carrinho.length === 0) return false;
    if (dados.formaPagamento === 'fiado' && !dados.clienteId) {
      mostrarToast('Selecione um cliente para lançar venda no Fiado.');
      return false;
    }

    const subtotal = Number(carrinho.reduce((acc, it) => acc + it.subtotal, 0).toFixed(2));
    const desconto = Number(Math.min(subtotal, Math.max(0, dados.desconto)).toFixed(2));
    const valorTotal = Number(Math.max(0, subtotal - desconto).toFixed(2));

    const hojeIso = obterDataLocalISO();
    const agoraSyncIso = new Date().toISOString();
    setEstoque((prev) => {
      const proximo = prev.map((item) => {
        if (item.estoqueIlimitado) return item;
        const noCar = carrinho.find((c) => c.estoqueItemId === item.id);
        if (!noCar) return item;
        return {
          ...item,
          quantidade: Math.max(0, Number((item.quantidade - noCar.quantidade).toFixed(3))),
          atualizadoEm: agoraSyncIso,
        };
      });
      sincronizarEstoqueImediatoNuvem(proximo);
      return proximo;
    });

    const cli = dados.clienteId ? clientes.find((c) => c.id === dados.clienteId) : undefined;
    const novaVenda: Venda = {
      id: gerarIdLocal('vnd'),
      numeroVenda: config.proximoNumeroVenda,
      origem: 'balcao',
      data: hojeIso,
      hora: obterHoraLocalHHMM(),
      timestamp: Date.now(),
      operadorId: membroAtivo.id,
      operadorNome: membroAtivo.nome,
      clienteId: cli?.id,
      clienteNome: cli?.nome || 'Consumidor Balcão',
      itens: carrinho.map((c) => ({
        estoqueItemId: c.estoqueItemId,
        codigo: c.codigo,
        nome: c.nome,
        tipo: c.tipo,
        quantidade: c.quantidade,
        preco_unitario: c.preco_unitario,
        preco_custo: c.preco_custo,
        subtotal: c.subtotal,
      })),
      subtotal,
      desconto,
      valorTotal,
      formaPagamento: dados.formaPagamento,
      valorRecebido: dados.valorRecebido,
      troco: dados.troco,
      cpfNaNota: dados.cpfNaNota,
      status: 'concluida',
    };

    setVendas((prev) => [novaVenda, ...prev]);
    setConfig((prev) => ({ ...prev, proximoNumeroVenda: prev.proximoNumeroVenda + 1 }));

    if (dados.formaPagamento === 'fiado' && cli) {
      lancarFiadoCliente(cli.id, novaVenda);
    }

    setCarrinho([]);
    setModalCarrinhoMobile(false);
    setCupomVendaAtual({ venda: novaVenda, telefone: cli?.telefone });
    tocarSomSucesso(config.somAtivo);
    registrarLog('VENDA_BALCAO', `Venda #${novaVenda.numeroVenda} (${formatarMoeda(valorTotal)})`);
    return true;
  };

  const handleEstornarVenda = (vendaId: string, motivo: string) => {
    if (!membroAtivo.permissoes.estornar_venda) {
      mostrarToast('Acesso restrito: apenas o Administrador pode estornar vendas.');
      return;
    }
    const venda = vendas.find((v) => v.id === vendaId);
    if (!venda || venda.status === 'estornada') return;

    if (venda.origem === 'balcao') {
      const agoraSyncIso = new Date().toISOString();
      setEstoque((prev) => {
        const proximo = prev.map((item) => {
          if (item.estoqueIlimitado) return item;
          const itVenda = venda.itens.find((iv) => iv.estoqueItemId === item.id);
          if (!itVenda) return item;
          return {
            ...item,
            quantidade: Number((item.quantidade + itVenda.quantidade).toFixed(3)),
            atualizadoEm: agoraSyncIso,
          };
        });
        sincronizarEstoqueImediatoNuvem(proximo);
        return proximo;
      });
    }

    setVendas((prev) =>
      prev.map((v) =>
        v.id === vendaId
          ? {
              ...v,
              status: 'estornada',
              dataEstorno: obterDataHoraBr(),
              operadorEstornoNome: membroAtivo.nome,
              motivoEstorno: motivo,
            }
          : v
      )
    );
    mostrarToast('Venda estornada e estoque ajustado.');
  };

  // Caixa
  const handleAbrirCaixa = (valorInicial: number) => {
    const novaSessao: SessaoCaixaTurno = {
      id: gerarIdLocal('cx'),
      operadorId: membroAtivo.id,
      operadorNome: membroAtivo.nome,
      dataAbertura: obterDataLocalISO(),
      horaAbertura: obterHoraLocalHHMM(),
      timestampAbertura: Date.now(),
      status: 'aberto',
      valorInicialSuprimento: valorInicial,
    };
    setSessoesCaixa((prev) => [novaSessao, ...prev]);
    tocarSomSucesso(config.somAtivo);
    mostrarToast(`Caixa aberto com ${formatarMoeda(valorInicial)}.`);
  };

  const handleRegistrarMovimentacaoCaixa = (
    tipo: 'sangria' | 'suprimento',
    valor: number,
    descricao: string
  ) => {
    if (!sessaoCaixaAtiva) return;
    setMovimentacoesCaixa((prev) => [
      {
        id: gerarIdLocal('mov'),
        sessaoId: sessaoCaixaAtiva.id,
        tipo,
        valor,
        descricao,
        operadorId: membroAtivo.id,
        operadorNome: membroAtivo.nome,
        dataHora: obterDataHoraBr(),
      },
      ...prev,
    ]);
    mostrarToast(
      `${tipo === 'sangria' ? 'Sangria' : 'Suprimento'} de ${formatarMoeda(valor)} registrado.`
    );
  };

  const handleFecharCaixa = (dados: {
    dinheiroInformado: number;
    cartaoInformado: number;
    pixInformado: number;
    observacoes: string;
  }) => {
    if (!sessaoCaixaAtiva) return;
    const vendasTurno = vendas.filter(
      (v) => v.status === 'concluida' && v.timestamp >= sessaoCaixaAtiva.timestampAbertura
    );
    const movsTurno = movimentacoesCaixa.filter((m) => m.sessaoId === sessaoCaixaAtiva.id);
    const sup = movsTurno.filter((m) => m.tipo === 'suprimento').reduce((a, b) => a + b.valor, 0);
    const sang = movsTurno.filter((m) => m.tipo === 'sangria').reduce((a, b) => a + b.valor, 0);

    const dinEsp =
      sessaoCaixaAtiva.valorInicialSuprimento +
      vendasTurno.filter((v) => v.formaPagamento === 'dinheiro').reduce((a, b) => a + b.valorTotal, 0) +
      sup -
      sang;
    const cartEsp = vendasTurno
      .filter((v) => v.formaPagamento === 'cartao_credito' || v.formaPagamento === 'cartao_debito')
      .reduce((a, b) => a + b.valorTotal, 0);
    const pixEsp = vendasTurno
      .filter((v) => v.formaPagamento === 'pix')
      .reduce((a, b) => a + b.valorTotal, 0);
    const totalVendas = vendasTurno.reduce((a, b) => a + b.valorTotal, 0);

    const informadoTotal = dados.dinheiroInformado + dados.cartaoInformado + dados.pixInformado;
    const esperadoTotal = dinEsp + cartEsp + pixEsp;

    setSessoesCaixa((prev) =>
      prev.map((s) =>
        s.id === sessaoCaixaAtiva.id
          ? {
              ...s,
              status: 'fechado',
              dataFechamento: obterDataLocalISO(),
              horaFechamento: obterHoraLocalHHMM(),
              timestampFechamento: Date.now(),
              valorDinheiroInformado: dados.dinheiroInformado,
              valorCartaoInformado: dados.cartaoInformado,
              valorPixInformado: dados.pixInformado,
              valorTotalInformado: informadoTotal,
              valorDinheiroEsperado: dinEsp,
              valorCartaoEsperado: cartEsp,
              valorPixEsperado: pixEsp,
              valorTotalVendasTurno: totalVendas,
              valorTotalEsperadoGeral: esperadoTotal,
              diferencaTotalGeral: Number((informadoTotal - esperadoTotal).toFixed(2)),
              observacoesFechamento: dados.observacoes,
            }
          : s
      )
    );
    setModalCaixaVisivel(false);
    tocarSomSucesso(config.somAtivo);
    mostrarToast('Turno de caixa fechado com sucesso!');
  };

  const handleReceberPagamentoFiado = (
    clienteId: string,
    valor: number,
    formaPagamento: 'dinheiro' | 'pix' | 'cartao_debito' | 'cartao_credito',
    observacao?: string
  ) => {
    setClientes((prev) =>
      prev.map((c) => {
        if (c.id !== clienteId) return c;
        const abatido = Math.min(c.saldoDevedorTotal, valor);
        const novoSaldo = Number(Math.max(0, c.saldoDevedorTotal - abatido).toFixed(2));
        return {
          ...c,
          saldoDevedorTotal: novoSaldo,
          pagamentos: [
            {
              id: gerarIdLocal('pgto'),
              data: obterDataLocalISO(),
              hora: obterHoraLocalHHMM(),
              timestamp: Date.now(),
              valorPago: abatido,
              formaPagamento,
              operadorNome: membroAtivo.nome,
              saldoAnterior: c.saldoDevedorTotal,
              saldoRestante: novoSaldo,
              observacao,
            },
            ...c.pagamentos,
          ],
        };
      })
    );
    if (formaPagamento === 'dinheiro' && sessaoCaixaAtiva) {
      handleRegistrarMovimentacaoCaixa('suprimento', valor, 'Recebimento de Fiado em Dinheiro');
    }
    tocarSomSucesso(config.somAtivo);
    mostrarToast(`Recebimento de ${formatarMoeda(valor)} registrado.`);
  };

  const handleLimparParaUsoLimpo = async () => {
    if (!podeConfigurar) {
      mostrarToast('Acesso restrito ao Administrador.');
      return;
    }
    const limpo = await limparParaUsoLimpo(config, equipe);
    setConfig(limpo.config);
    setEquipe(limpo.equipe);
    setClientes([]);
    setEstoque([]);
    setOrdens([]);
    setOrcamentos([]);
    setVendas([]);
    setSessoesCaixa([]);
    setMovimentacoesCaixa([]);
    setDespesas([]);
    setLogsAuditoria([]);
    setCarrinho([]);
    mostrarToast('Banco local limpo. Sistema pronto para seus dados reais!');
  };

  const metaTopo = TITULOS_ABAS[abaPrincipal];

  const ehSessaoMasterAtiva = Boolean(
    sessaoNuvem &&
      (sessaoNuvem.is_master || String(sessaoNuvem.role || '').toLowerCase() === 'master')
  );
  const lojaUrlAtiva = extrairLojaDaUrl();
  const isLinkIncompletoOuInvalido = Boolean(
    !ehSessaoMasterAtiva &&
      (lojaNaoEncontrada ||
        lojaBloqueada ||
        (isAmbienteProducaoWeb() && !lojaUrlAtiva && !rotaMasterInfo.ehMasterUrl))
  );

  return verificandoSessao ? (
    <div className="min-h-screen bg-slate-950 text-white flex flex-col items-center justify-center gap-3 p-6">
      <div className="w-11 h-11 rounded-2xl bg-sky-500/20 border border-sky-400/30 text-sky-300 flex items-center justify-center">
        <Wrench size={20} className="animate-pulse" />
      </div>
      <div className="text-sm font-bold text-slate-200">Verificando sessão segura...</div>
    </div>
  ) : isLinkIncompletoOuInvalido ? (
    <UnrecognizedLinkView
      titulo={
        lojaBloqueada
          ? 'Acesso da Loja Temporariamente Suspenso'
          : 'Endereço Incompleto — Link de acesso não reconhecido'
      }
      descricao={
        lojaBloqueada
          ? 'O acesso desta assistência técnica foi suspenso pelo administrador do sistema. Entre em contato com o suporte para reativar.'
          : 'O link utilizado não contém um identificador de loja válido (?loja=...). Utilize o link exclusivo fornecido para a sua assistência técnica.'
      }
    />
  ) : !sessaoLiberada ? (
    <TelaLoginGate
      equipe={equipe}
      nomeLoja={config.nome}
      logoBase64={config.logoBase64}
      servidorConfigurado={servidorAuthConfigurado}
      isMasterMode={isPortalMasterAutorizado}
      lojaSenhaRevogadaInicial={lojaSenhaRevogada}
      lojaUsuarioRevogadoInicial={lojaUsuarioRevogado}
      avisoSessaoEncerrada={avisoSessaoEncerrada}
      onLimparAvisoSessaoEncerrada={() => setAvisoSessaoEncerrada('')}
      onLoginServidorSucesso={(novaSessao) => {
        const ehMaster = Boolean(
          novaSessao.is_master || String(novaSessao.role || '').toLowerCase() === 'master'
        );
        setSessaoNuvem(novaSessao);
        setServidorAuthConfigurado(true);
        setMostrarPainelProgramador(ehMaster);
        setAvisoSessaoEncerrada('');
        setLojaSenhaRevogada(false);
        setLojaUsuarioRevogado(null);
        notificarEventoSessaoLocal({
          type: 'NEW_LOGIN',
          operadorId: novaSessao.operadorId,
          sessaoId: novaSessao.sessaoId,
        });
        const perms = obterPermissoesPorRole(novaSessao.role).permissoes;
        setAbaPrincipal(perms.ver_relatorios ? 'dashboard' : 'pdv');
        void carregarOuSubirLojaNuvem(novaSessao);
        mostrarToast(`Bem-vindo, ${novaSessao.nome}!`);
      }}
      onLoginLocalSucesso={(m) => {
        setMembroAtivoId(m.id);
        setSessaoLocalAutorizada(true);
        setAvisoSessaoEncerrada('');
        setAbaPrincipal(m.permissoes.ver_relatorios ? 'dashboard' : 'pdv');
        mostrarToast(`Sessão iniciada como ${m.nome}.`);
      }}
    />
  ) : ehSessaoMasterAtiva && mostrarPainelProgramador && sessaoNuvem ? (
    <PainelProgramadorView
      sessaoNuvem={sessaoNuvem}
      nomeLojaAtual={config.nome}
      onAtualizarNomeLoja={(novoNome) => setConfig((prev) => ({ ...prev, nome: novoNome }))}
      onAbrirSistema={() => setMostrarPainelProgramador(false)}
      onSair={handleSairSessao}
    />
  ) : (
    <>
      <div className="app-shell">
        {menuAtivo && (
          <div
            className="nav-rail-overlay"
            onClick={() => setMenuAtivo(false)}
          />
        )}

        {/* MENU LATERAL RETRÁTIL (ABRE / RECUA EM DESKTOP E MOBILE) */}
        <aside className={`nav-rail ${menuAtivo ? 'ativo' : ''}`}>
          {/* Identidade da Assistência */}
          <div className="px-4 py-4 border-b border-white/10 flex items-center justify-between gap-2.5 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div
                className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 overflow-hidden ${
                  config.logoBase64
                    ? 'bg-white p-0.5'
                    : 'bg-sky-500/20 border border-sky-400/30 text-sky-400'
                }`}
              >
                {config.logoBase64 ? (
                  <img
                    src={config.logoBase64}
                    alt={config.nome}
                    className="w-full h-full object-contain rounded-lg"
                  />
                ) : (
                  <Wrench size={18} strokeWidth={2.2} />
                )}
              </div>
              <div className="min-w-0">
                <div className="font-extrabold text-[13.5px] text-white truncate leading-tight">
                  {config.nome}
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setMenuAtivo(false);
                    setModalLoginVisivel(true);
                  }}
                  className="mt-0.5 inline-flex items-center gap-1.5 text-[10px] font-semibold text-emerald-300/90 hover:text-white cursor-pointer"
                  title="Status da sincronização na nuvem (Firebase)"
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full shrink-0 ${
                      statusNuvem === 'conectado'
                        ? 'bg-emerald-400'
                        : statusNuvem === 'sincronizando'
                          ? 'bg-amber-400 animate-pulse'
                          : statusNuvem === 'erro'
                            ? 'bg-rose-400'
                            : 'bg-sky-400'
                    }`}
                  />
                  <span>
                    {statusNuvem === 'conectado'
                      ? 'Firebase Cloud • Online'
                      : statusNuvem === 'sincronizando'
                        ? 'Sincronizando nuvem...'
                        : statusNuvem === 'erro'
                          ? 'Reconectando • Local ativo'
                          : 'Banco Local • Conectar'}
                  </span>
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={() => setMenuAtivo(false)}
              className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 text-slate-300 flex items-center justify-center cursor-pointer shrink-0"
              title="Recuar menu"
            >
              <X size={16} />
            </button>
          </div>

          {/* Navegação Principal por Categorias Retráteis */}
          <nav className="flex-1 overflow-y-auto px-2.5 pb-3 space-y-2">
            <button
              type="button"
              onClick={() => {
                setAbaPrincipal('dashboard');
                setMenuAtivo(false);
              }}
              className={`nav-btn ${abaPrincipal === 'dashboard' ? 'ativo' : ''}`}
            >
              <span className="flex items-center gap-2.5">
                <LayoutDashboard size={16} className="shrink-0 opacity-85" />
                <span>Início (Painel)</span>
              </span>
            </button>

            {/* Categoria: Atendimento & O.S. */}
            <div
              className={`rounded-xl border transition-colors overflow-hidden ${
                grupoMenuAberto === 'atendimento'
                  ? 'border-sky-500/40 bg-slate-900/70'
                  : 'border-white/10 bg-white/[0.03]'
              }`}
            >
              <button
                type="button"
                onClick={() =>
                  setGrupoMenuAberto((g) => (g === 'atendimento' ? null : 'atendimento'))
                }
                className="w-full px-2.5 py-2 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-white/[0.04]"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <span className="w-6 h-6 rounded-lg bg-sky-500/20 text-sky-300 flex items-center justify-center shrink-0">
                    <Wrench size={13} />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[11.5px] font-extrabold text-slate-100 truncate">
                      Atendimento &amp; O.S.
                    </span>
                    <span className="block text-[9.5px] text-slate-400 truncate">
                      OS, Orçamentos, Agenda, Clientes
                    </span>
                  </span>
                </span>
                <ChevronDown
                  size={15}
                  className={`text-slate-400 shrink-0 transition-transform duration-200 ${
                    grupoMenuAberto === 'atendimento' ? 'rotate-180 text-sky-300' : ''
                  }`}
                />
              </button>

              {grupoMenuAberto === 'atendimento' && (
                <div className="px-1.5 pb-1.5 pt-0.5 space-y-0.5 border-t border-white/10">
                  <button
                    type="button"
                    onClick={() => {
                      setAbaPrincipal('os');
                      setMenuAtivo(false);
                    }}
                    className={`nav-btn ${abaPrincipal === 'os' ? 'ativo' : ''}`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Wrench size={15} className="shrink-0 opacity-85" />
                      <span>Ordens de Serviço</span>
                    </span>
                    {osAbertasCount > 0 && (
                      <span className="px-1.5 py-0.5 rounded-full bg-sky-500/25 text-sky-200 text-[10px] font-extrabold">
                        {osAbertasCount}
                      </span>
                    )}
                  </button>

                  {podeGerenciarOrcamentos && (
                    <button
                      type="button"
                      onClick={() => {
                        setAbaPrincipal('orcamentos');
                        setMenuAtivo(false);
                      }}
                      className={`nav-btn ${abaPrincipal === 'orcamentos' ? 'ativo' : ''}`}
                    >
                      <span className="flex items-center gap-2.5">
                        <ClipboardList size={15} className="shrink-0 opacity-85" />
                        <span>Orçamentos Rápidos</span>
                      </span>
                      {orcamentosAbertosCount > 0 && (
                        <span className="px-1.5 py-0.5 rounded-full bg-amber-500/25 text-amber-200 text-[10px] font-extrabold">
                          {orcamentosAbertosCount}
                        </span>
                      )}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setMenuAtivo(false);
                      setModalAgendaVisivel(true);
                    }}
                    className="nav-btn"
                  >
                    <span className="flex items-center gap-2.5">
                      <CalendarClock size={15} className="shrink-0 opacity-85" />
                      <span>Agenda &amp; Peças</span>
                    </span>
                    {agendaPendenciasCount > 0 && (
                      <span className="px-1.5 py-0.5 rounded-full bg-orange-500/25 text-orange-200 text-[10px] font-extrabold">
                        {agendaPendenciasCount}
                      </span>
                    )}
                  </button>

                  {podeGerenciarClientes && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuAtivo(false);
                        setModalAntiAbandonoVisivel(true);
                      }}
                      className="nav-btn"
                      title="Aparelhos não retirados há 15, 30 e 90+ dias com notificação legal"
                    >
                      <span className="flex items-center gap-2.5">
                        <Scale size={15} className="shrink-0 opacity-85" />
                        <span>Anti-Abandono</span>
                      </span>
                      {aparelhosRetidos15dCount > 0 && (
                        <span className="px-1.5 py-0.5 rounded-full bg-rose-500/30 text-rose-200 text-[10px] font-extrabold">
                          {aparelhosRetidos15dCount}
                        </span>
                      )}
                    </button>
                  )}

                  {podeGerenciarGarantias && (
                    <button
                      type="button"
                      onClick={() => {
                        setAbaPrincipal('garantias');
                        setMenuAtivo(false);
                      }}
                      className={`nav-btn ${abaPrincipal === 'garantias' ? 'ativo' : ''}`}
                    >
                      <span className="flex items-center gap-2.5">
                        <ShieldCheck size={15} className="shrink-0 opacity-85" />
                        <span>Garantias</span>
                      </span>
                    </button>
                  )}

                  {podeGerenciarClientes && (
                    <button
                      type="button"
                      onClick={() => {
                        setAbaPrincipal('clientes');
                        setMenuAtivo(false);
                      }}
                      className={`nav-btn ${abaPrincipal === 'clientes' ? 'ativo' : ''}`}
                    >
                      <span className="flex items-center gap-2.5">
                        <Users size={15} className="shrink-0 opacity-85" />
                        <span>Clientes</span>
                      </span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Categoria: PDV, Estoque & Preços */}
            <div
              className={`rounded-xl border transition-colors overflow-hidden ${
                grupoMenuAberto === 'estoque'
                  ? 'border-emerald-500/40 bg-slate-900/70'
                  : 'border-white/10 bg-white/[0.03]'
              }`}
            >
              <button
                type="button"
                onClick={() =>
                  setGrupoMenuAberto((g) => (g === 'estoque' ? null : 'estoque'))
                }
                className="w-full px-2.5 py-2 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-white/[0.04]"
              >
                <span className="flex items-center gap-2 min-w-0">
                  <span className="w-6 h-6 rounded-lg bg-emerald-500/20 text-emerald-300 flex items-center justify-center shrink-0">
                    <Package size={13} />
                  </span>
                  <span className="min-w-0">
                    <span className="block text-[11.5px] font-extrabold text-slate-100 truncate">
                      PDV, Estoque &amp; Preços
                    </span>
                    <span className="block text-[9.5px] text-slate-400 truncate">
                      Balcão, Peças, Calculadora, Etiquetas
                    </span>
                  </span>
                </span>
                <ChevronDown
                  size={15}
                  className={`text-slate-400 shrink-0 transition-transform duration-200 ${
                    grupoMenuAberto === 'estoque' ? 'rotate-180 text-emerald-300' : ''
                  }`}
                />
              </button>

              {grupoMenuAberto === 'estoque' && (
                <div className="px-1.5 pb-1.5 pt-0.5 space-y-0.5 border-t border-white/10">
                  {podeVenderBalcao && (
                    <button
                      type="button"
                      onClick={() => {
                        setAbaPrincipal('pdv');
                        setMenuAtivo(false);
                      }}
                      className={`nav-btn ${abaPrincipal === 'pdv' ? 'ativo' : ''}`}
                    >
                      <span className="flex items-center gap-2.5">
                        <ShoppingCart size={15} className="shrink-0 opacity-85" />
                        <span>PDV Balcão</span>
                      </span>
                      {totalItensCarrinho > 0 && (
                        <span className="px-1.5 py-0.5 rounded-full bg-emerald-500/25 text-emerald-300 text-[10px] font-extrabold">
                          {totalItensCarrinho}
                        </span>
                      )}
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => {
                      setAbaPrincipal('estoque');
                      setMenuAtivo(false);
                    }}
                    className={`nav-btn ${abaPrincipal === 'estoque' ? 'ativo' : ''}`}
                  >
                    <span className="flex items-center gap-2.5">
                      <Package size={15} className="shrink-0 opacity-85" />
                      <span>Estoque &amp; Peças</span>
                    </span>
                    {pecasBaixasCount > 0 && (
                      <span className="px-1.5 py-0.5 rounded-full bg-amber-500/25 text-amber-300 text-[10px] font-extrabold">
                        {pecasBaixasCount}
                      </span>
                    )}
                  </button>

                  {podeVerCustoLucro && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuAtivo(false);
                        setModalCalculadoraPrecoVisivel(true);
                      }}
                      className="nav-btn"
                      title="Calcular preço seguro somando peça, frete, maquininha, comissão e risco de quebra"
                    >
                      <span className="flex items-center gap-2.5">
                        <Calculator size={15} className="shrink-0 opacity-85" />
                        <span>Calc. Preço &amp; Risco</span>
                      </span>
                    </button>
                  )}

                  {podeImprimirEtiquetas && (
                    <button
                      type="button"
                      onClick={() => {
                        setMenuAtivo(false);
                        setModalEtiquetasVisivel(true);
                      }}
                      className="nav-btn"
                    >
                      <span className="flex items-center gap-2.5">
                        <Tag size={15} className="shrink-0 opacity-85" />
                        <span>Etiquetas</span>
                      </span>
                    </button>
                  )}
                </div>
              )}
            </div>

            {/* Categoria: Financeiro & Relatórios */}
            {(podeGestaoCaixa || podeGerenciarDespesas || podeVerFinanceiro) && (
              <div
                className={`rounded-xl border transition-colors overflow-hidden ${
                  grupoMenuAberto === 'financeiro'
                    ? 'border-amber-500/40 bg-slate-900/70'
                    : 'border-white/10 bg-white/[0.03]'
                }`}
              >
                <button
                  type="button"
                  onClick={() =>
                    setGrupoMenuAberto((g) => (g === 'financeiro' ? null : 'financeiro'))
                  }
                  className="w-full px-2.5 py-2 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-white/[0.04]"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span className="w-6 h-6 rounded-lg bg-amber-500/20 text-amber-300 flex items-center justify-center shrink-0">
                      <DollarSign size={13} />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-[11.5px] font-extrabold text-slate-100 truncate">
                        Financeiro &amp; BI
                      </span>
                      <span className="block text-[9.5px] text-slate-400 truncate">
                        Caixa, Despesas, Relatórios
                      </span>
                    </span>
                  </span>
                  <ChevronDown
                    size={15}
                    className={`text-slate-400 shrink-0 transition-transform duration-200 ${
                      grupoMenuAberto === 'financeiro' ? 'rotate-180 text-amber-300' : ''
                    }`}
                  />
                </button>

                {grupoMenuAberto === 'financeiro' && (
                  <div className="px-1.5 pb-1.5 pt-0.5 space-y-0.5 border-t border-white/10">
                    {podeGestaoCaixa && (
                      <button
                        type="button"
                        onClick={() => {
                          setMenuAtivo(false);
                          setModalCaixaVisivel(true);
                        }}
                        className="nav-btn"
                      >
                        <span className="flex items-center gap-2.5">
                          <DollarSign size={15} className="shrink-0 opacity-85" />
                          <span>Caixa / Turno</span>
                        </span>
                        <span
                          className={`inline-flex items-center gap-1 text-[10px] font-bold ${
                            sessaoCaixaAtiva ? 'text-emerald-300' : 'text-rose-300'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-1.5 rounded-full ${
                              sessaoCaixaAtiva ? 'bg-emerald-400' : 'bg-rose-400'
                            }`}
                          />
                          <span>{sessaoCaixaAtiva ? 'Aberto' : 'Fechado'}</span>
                        </span>
                      </button>
                    )}

                    {podeGerenciarDespesas && (
                      <button
                        type="button"
                        onClick={() => {
                          setMenuAtivo(false);
                          setModalDespesasVisivel(true);
                        }}
                        className="nav-btn"
                      >
                        <span className="flex items-center gap-2.5">
                          <Receipt size={15} className="shrink-0 opacity-85" />
                          <span>Despesas</span>
                        </span>
                        {despesasPendentesCount > 0 && (
                          <span className="px-1.5 py-0.5 rounded-full bg-rose-500/25 text-rose-300 text-[10px] font-extrabold">
                            {despesasPendentesCount}
                          </span>
                        )}
                      </button>
                    )}

                    {podeVerFinanceiro && (
                      <>
                        <button
                          type="button"
                          onClick={() => abrirCentralRelatorios('faturamento')}
                          className="nav-btn"
                        >
                          <span className="flex items-center gap-2.5">
                            <PieChart size={15} className="shrink-0 opacity-85" />
                            <span>Relatórios</span>
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => {
                            setMenuAtivo(false);
                            setModalGraficosVisivel(true);
                          }}
                          className="nav-btn"
                        >
                          <span className="flex items-center gap-2.5">
                            <TrendingUp size={15} className="shrink-0 opacity-85" />
                            <span>Gráficos BI</span>
                          </span>
                        </button>
                      </>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Categoria: Pagamentos & Fiscal */}
            {podeConfigurar && (() => {
              const qtdPagamentosAtivos = [
                Boolean(configFiscal.habilitado),
                Boolean(config.chavePix?.trim()),
                isPixOnlinePronto(configPixOnline),
                Boolean(configDisplayPix?.ativo),
                isMaquininhaPronta(configMaquininha),
              ].filter(Boolean).length;

              return (
                <div
                  className={`rounded-xl border transition-colors overflow-hidden ${
                    grupoMenuAberto === 'pagamentos'
                      ? 'border-teal-500/40 bg-slate-900/70'
                      : 'border-white/10 bg-white/[0.03]'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() =>
                      setGrupoMenuAberto((g) => (g === 'pagamentos' ? null : 'pagamentos'))
                    }
                    className="w-full px-2.5 py-2 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-white/[0.04]"
                  >
                    <span className="flex items-center gap-2 min-w-0">
                      <span className="w-6 h-6 rounded-lg bg-teal-500/20 text-teal-300 flex items-center justify-center shrink-0">
                        <Wallet size={13} />
                      </span>
                      <span className="min-w-0">
                        <span className="block text-[11.5px] font-extrabold text-slate-100 truncate">
                          Pagamentos &amp; Fiscal
                        </span>
                        <span className="block text-[9.5px] text-slate-400 truncate">
                          NFC-e, PIX, Maquininha, Display
                        </span>
                      </span>
                    </span>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {qtdPagamentosAtivos > 0 && (
                        <span className="px-1.5 py-0.5 rounded-full bg-emerald-500/25 text-emerald-300 text-[9.5px] font-extrabold">
                          {qtdPagamentosAtivos}
                        </span>
                      )}
                      <ChevronDown
                        size={15}
                        className={`text-slate-400 transition-transform duration-200 ${
                          grupoMenuAberto === 'pagamentos' ? 'rotate-180 text-teal-300' : ''
                        }`}
                      />
                    </div>
                  </button>

                  {grupoMenuAberto === 'pagamentos' && (
                    <div className="px-1.5 pb-1.5 pt-0.5 space-y-0.5 border-t border-white/10">
                      <button
                        type="button"
                        onClick={() => {
                          setMenuAtivo(false);
                          setModalCentralPagamentosVisivel(true);
                        }}
                        className="nav-btn"
                      >
                        <span className="flex items-center gap-2.5">
                          <Wallet size={15} className="shrink-0 text-emerald-400" />
                          <span>Central Pagamentos</span>
                        </span>
                        {qtdPagamentosAtivos > 0 && (
                          <span className="px-1.5 py-0.5 rounded-full bg-emerald-500/25 text-emerald-300 text-[9.5px] font-extrabold">
                            {qtdPagamentosAtivos} ativo{qtdPagamentosAtivos > 1 ? 's' : ''}
                          </span>
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setMenuAtivo(false);
                          setAbaConfigInicial('fiscal');
                          setModalConfigVisivel(true);
                        }}
                        className="nav-btn"
                      >
                        <span className="flex items-center gap-2.5">
                          <Receipt size={15} className="shrink-0 text-sky-400" />
                          <span>NFC-e (Focus / Nuvem)</span>
                        </span>
                        {configFiscal.habilitado && (
                          <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setMenuAtivo(false);
                          setAbaConfigInicial('fiscal');
                          setModalConfigVisivel(true);
                        }}
                        className="nav-btn"
                      >
                        <span className="flex items-center gap-2.5">
                          <QrCode size={15} className="shrink-0 text-emerald-400" />
                          <span>Chave PIX da Loja</span>
                        </span>
                        {Boolean(config.chavePix?.trim()) && (
                          <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setMenuAtivo(false);
                          setModalConfigPixOnlineAberto(true);
                        }}
                        className="nav-btn"
                      >
                        <span className="flex items-center gap-2.5">
                          <Zap size={15} className="shrink-0 text-teal-400" />
                          <span>PIX Automático</span>
                        </span>
                        {isPixOnlinePronto(configPixOnline) && (
                          <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setMenuAtivo(false);
                          setModalConfigMaquininhaAberto(true);
                        }}
                        className="nav-btn"
                      >
                        <span className="flex items-center gap-2.5">
                          <CreditCard size={15} className="shrink-0 text-indigo-400" />
                          <span>Maquininha (Point/Stone)</span>
                        </span>
                        {isMaquininhaPronta(configMaquininha) && (
                          <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                        )}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setMenuAtivo(false);
                          setModalConfigDisplayPixAberto(true);
                        }}
                        className="nav-btn"
                      >
                        <span className="flex items-center gap-2.5">
                          <Monitor size={15} className="shrink-0 text-amber-400" />
                          <span>Display PIX Balcão</span>
                        </span>
                        {Boolean(configDisplayPix?.ativo) && (
                          <span className="w-2 h-2 rounded-full bg-emerald-400 shrink-0" />
                        )}
                      </button>
                    </div>
                  )}
                </div>
              );
            })()}

            {/* Categoria: Sistema, Equipe & Segurança */}
            {podeConfigurar && (
              <div
                className={`rounded-xl border transition-colors overflow-hidden ${
                  grupoMenuAberto === 'config'
                    ? 'border-slate-500/50 bg-slate-900/70'
                    : 'border-white/10 bg-white/[0.03]'
                }`}
              >
                <button
                  type="button"
                  onClick={() =>
                    setGrupoMenuAberto((g) => (g === 'config' ? null : 'config'))
                  }
                  className="w-full px-2.5 py-2 flex items-center justify-between gap-2 text-left cursor-pointer hover:bg-white/[0.04]"
                >
                  <span className="flex items-center gap-2 min-w-0">
                    <span className="w-6 h-6 rounded-lg bg-slate-500/25 text-slate-200 flex items-center justify-center shrink-0">
                      <Settings size={13} />
                    </span>
                    <span className="min-w-0">
                      <span className="block text-[11.5px] font-extrabold text-slate-100 truncate">
                        Sistema &amp; Equipe
                      </span>
                      <span className="block text-[9.5px] text-slate-400 truncate">
                        Loja, Termos, Permissões, Segurança
                      </span>
                    </span>
                  </span>
                  <ChevronDown
                    size={15}
                    className={`text-slate-400 shrink-0 transition-transform duration-200 ${
                      grupoMenuAberto === 'config' ? 'rotate-180 text-slate-200' : ''
                    }`}
                  />
                </button>

                {grupoMenuAberto === 'config' && (
                  <div className="px-1.5 pb-1.5 pt-0.5 space-y-0.5 border-t border-white/10">
                    <button
                      type="button"
                      onClick={() => {
                        setMenuAtivo(false);
                        setAbaConfigInicial('loja');
                        setModalConfigVisivel(true);
                      }}
                      className="nav-btn"
                    >
                      <span className="flex items-center gap-2.5">
                        <Store size={15} className="shrink-0 opacity-85" />
                        <span>Dados da Loja &amp; Logo</span>
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setMenuAtivo(false);
                        setAbaConfigInicial('termos');
                        setModalConfigVisivel(true);
                      }}
                      className="nav-btn"
                    >
                      <span className="flex items-center gap-2.5">
                        <ShieldCheck size={15} className="shrink-0 opacity-85" />
                        <span>Garantia &amp; Termos OS</span>
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setMenuAtivo(false);
                        setAbaConfigInicial('equipe');
                        setModalConfigVisivel(true);
                      }}
                      className="nav-btn"
                    >
                      <span className="flex items-center gap-2.5">
                        <Users size={15} className="shrink-0 opacity-85" />
                        <span>Equipe &amp; Conta da Loja</span>
                      </span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        setMenuAtivo(false);
                        setAbaConfigInicial('seguranca');
                        setModalConfigVisivel(true);
                      }}
                      className="nav-btn"
                    >
                      <span className="flex items-center gap-2.5">
                        <Settings size={15} className="shrink-0 opacity-85" />
                        <span>Segurança &amp; Sessões</span>
                      </span>
                    </button>
                  </div>
                )}
              </div>
            )}
          </nav>

          {/* Rodapé Compacto do Menu Retrátil */}
          <div className="p-2.5 border-t border-white/10 space-y-2 shrink-0 bg-slate-950/40">
            <div className={`grid ${podeConfigurar ? 'grid-cols-2' : 'grid-cols-1'} gap-1.5`}>
              {podeConfigurar && (
                <button
                  type="button"
                  onClick={() => {
                    setMenuAtivo(false);
                    setModalConfigVisivel(true);
                  }}
                  className="py-1.5 px-1 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white text-[10.5px] font-semibold flex flex-col items-center gap-1 cursor-pointer transition-colors"
                  title="Configurações, Logo, Equipe & Segurança"
                >
                  <Settings size={13} />
                  <span>Config.</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  setMenuAtivo(false);
                  setModalManualVisivel(true);
                }}
                className="py-1.5 px-1 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 hover:text-white text-[10.5px] font-semibold flex flex-col items-center gap-1 cursor-pointer transition-colors"
                title="Manual Rápido"
              >
                <BookOpen size={13} />
                <span>Manual</span>
              </button>
            </div>

            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => {
                  setMenuAtivo(false);
                  setModalLoginVisivel(true);
                }}
                className="flex-1 min-w-0 px-2.5 py-2 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 flex items-center justify-between gap-2 text-left cursor-pointer transition-colors"
                title="Detalhes da conta / trocar acesso"
              >
                <div className="min-w-0">
                  <div className="text-xs font-bold text-white truncate flex items-center gap-1">
                    {ehAdminAtivo ? (
                      <Crown size={12} className="text-amber-400 shrink-0" />
                    ) : (
                      <Store size={12} className="text-emerald-400 shrink-0" />
                    )}
                    <span className="truncate">{membroAtivo.nome}</span>
                  </div>
                  <div className="text-[10px] text-slate-400 truncate">{membroAtivo.cargo}</div>
                </div>
                <span className="px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300 text-[10px] font-bold shrink-0">
                  Trocar
                </span>
              </button>

              <button
                type="button"
                onClick={() => void handleSairSessao()}
                className="h-11 px-2.5 rounded-xl bg-rose-500/15 hover:bg-rose-500/30 border border-rose-400/20 text-rose-200 flex items-center justify-center cursor-pointer transition-colors shrink-0"
                title="Sair / Bloquear sistema"
              >
                <LogOut size={15} />
              </button>
            </div>
          </div>
        </aside>

        {/* COLUNA PRINCIPAL (100% LARGURA QUANDO MENU RECUADO) */}
        <div className="app-main-col">
          {/* TOPBAR ÚNICA E LIMPA */}
          <header className="topbar-clean">
            <div className="flex items-center gap-2.5 shrink-0 min-w-0">
              <button
                type="button"
                onClick={() => setMenuAtivo((v) => !v)}
                className="w-9 h-9 rounded-xl border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 flex items-center justify-center cursor-pointer shrink-0 transition-colors"
                title="Abrir ou recuar menu lateral"
              >
                <Menu size={18} />
              </button>

              <button
                type="button"
                onClick={() => setAbaPrincipal('dashboard')}
                className="flex items-center gap-2 min-w-0 text-left bg-transparent border-none cursor-pointer p-0"
                title="Ir para o Início"
              >
                {config.logoBase64 && (
                  <img
                    src={config.logoBase64}
                    alt=""
                    className="hidden sm:block w-7 h-7 rounded-lg object-contain border border-slate-200 bg-white p-0.5 shrink-0"
                  />
                )}
                <span className="hidden md:inline text-sm font-black text-slate-900 truncate max-w-[200px]">
                  {config.nome}
                </span>
                <span className="md:hidden text-sm font-black text-slate-900 truncate">
                  {metaTopo.titulo}
                </span>
              </button>
            </div>

            <form
              role="search"
              onSubmit={(e) => e.preventDefault()}
              className="relative flex-1 max-w-md min-w-0"
            >
              <Search
                size={15}
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
              />
              <input
                type="search"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder={metaTopo.buscaPlaceholder}
                className="w-full h-9 pl-9 pr-8 rounded-xl border border-slate-200 bg-slate-50 focus:bg-white focus:border-sky-500 focus:ring-2 focus:ring-sky-500/15 text-xs sm:text-[13px] text-slate-900 outline-none transition-all"
              />
              {busca && (
                <button
                  type="button"
                  onClick={() => setBusca('')}
                  className="absolute right-2 top-1/2 -translate-y-1/2 w-5 h-5 rounded-full bg-slate-200 hover:bg-slate-300 text-slate-600 flex items-center justify-center cursor-pointer"
                  title="Limpar busca"
                >
                  <X size={11} />
                </button>
              )}
            </form>

            <div className="flex items-center gap-2 shrink-0">
              {ehSessaoMasterAtiva && (
                <button
                  type="button"
                  onClick={() => setMostrarPainelProgramador(true)}
                  className="inline-flex items-center gap-1 h-8 px-2.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-400/60 text-amber-800 text-[11px] font-extrabold cursor-pointer"
                  title="Voltar ao Painel do Programador"
                >
                  <Crown size={13} className="text-amber-600" />
                  <span className="hidden sm:inline">Programador</span>
                </button>
              )}
              {podeGestaoCaixa && (
                <button
                  type="button"
                  onClick={() => setModalCaixaVisivel(true)}
                  className={`hidden sm:inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg text-[11px] font-extrabold border cursor-pointer ${
                    sessaoCaixaAtiva
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      : 'bg-rose-50 border-rose-200 text-rose-700'
                  }`}
                  title="Gerenciar turno de caixa"
                >
                  <span
                    className={`w-1.5 h-1.5 rounded-full ${
                      sessaoCaixaAtiva ? 'bg-emerald-500' : 'bg-rose-500'
                    }`}
                  />
                  <span>{sessaoCaixaAtiva ? 'Caixa Aberto' : 'Caixa Fechado'}</span>
                </button>
              )}

              <button
                type="button"
                onClick={() => setModalNotificacoesVisivel(true)}
                title={`Alertas (${totalNotificacoes})`}
                className="relative w-9 h-9 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-600 flex items-center justify-center cursor-pointer transition-colors"
              >
                <Bell size={17} />
                {totalNotificacoes > 0 && (
                  <span className="absolute top-1.5 right-1.5 w-2 h-2 rounded-full bg-rose-600 ring-2 ring-white" />
                )}
              </button>

              {abaPrincipal === 'pdv' && (
                <button
                  type="button"
                  onClick={() => setModalCarrinhoMobile(true)}
                  className="lg:hidden inline-flex items-center gap-1.5 h-9 px-3 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer shadow-xs"
                >
                  <ShoppingCart size={15} />
                  <span>Balcão</span>
                  {totalItensCarrinho > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-white text-emerald-700 text-[10px] font-black">
                      {totalItensCarrinho}
                    </span>
                  )}
                </button>
              )}

              {(abaPrincipal === 'os' || abaPrincipal === 'dashboard') && podeAbrirOs && (
                <button
                  type="button"
                  onClick={() => abrirModalOs(null, 'atendimento')}
                  className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-extrabold cursor-pointer shadow-xs"
                  title="Abrir Nova Ordem de Serviço (F2)"
                >
                  <Plus size={15} strokeWidth={2.5} />
                  <span className="hidden sm:inline">Nova OS</span>
                </button>
              )}

              {abaPrincipal === 'estoque' && (podeReporEstoque || podeGerenciarEstoque) && (
                <>
                  {podeReporEstoque && (
                    <button
                      type="button"
                      onClick={() => setModalReposicaoVisivel(true)}
                      className="hidden sm:inline-flex items-center gap-1.5 h-9 px-3 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-bold cursor-pointer"
                    >
                      <PackagePlus size={15} className="text-sky-600" />
                      <span>Reposição</span>
                    </button>
                  )}
                  {podeGerenciarEstoque && (
                    <button
                      type="button"
                      onClick={() => {
                        setCodigoInicialCadastro('');
                        setItemEstoqueEdicao(null);
                        setModoCadastroModal('estoque_fisico');
                        setModalCadastroItem(true);
                      }}
                      className="inline-flex items-center gap-1.5 h-9 px-3.5 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-extrabold cursor-pointer shadow-xs"
                    >
                      <Plus size={15} strokeWidth={2.5} />
                      <span className="hidden sm:inline">Novo Item</span>
                    </button>
                  )}
                </>
              )}
            </div>
          </header>

          {/* BARRA DE NAVEGAÇÃO RÁPIDA NO TOPO */}
          <nav className="topbar-nav-strip" aria-label="Navegação principal">
            <div className="topbar-nav-scroll">
              <button
                type="button"
                onClick={() => setAbaPrincipal('dashboard')}
                className={`topbar-tab ${abaPrincipal === 'dashboard' ? 'ativo' : ''}`}
              >
                <LayoutDashboard size={14} />
                <span>Início</span>
              </button>

              <button
                type="button"
                onClick={() => setAbaPrincipal('os')}
                className={`topbar-tab ${abaPrincipal === 'os' ? 'ativo' : ''}`}
              >
                <Wrench size={14} />
                <span>Ordens de Serviço</span>
                {osAbertasCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-sky-100 text-sky-700 text-[10px] font-black leading-none">
                    {osAbertasCount}
                  </span>
                )}
              </button>

              {podeGerenciarOrcamentos && (
                <button
                  type="button"
                  onClick={() => setAbaPrincipal('orcamentos')}
                  className={`topbar-tab ${abaPrincipal === 'orcamentos' ? 'ativo' : ''}`}
                >
                  <ClipboardList size={14} />
                  <span>Orçamentos</span>
                  {orcamentosAbertosCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-black leading-none">
                      {orcamentosAbertosCount}
                    </span>
                  )}
                </button>
              )}

              {podeVenderBalcao && (
                <button
                  type="button"
                  onClick={() => setAbaPrincipal('pdv')}
                  className={`topbar-tab ${abaPrincipal === 'pdv' ? 'ativo' : ''}`}
                >
                  <ShoppingCart size={14} />
                  <span>PDV Balcão</span>
                  {totalItensCarrinho > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-emerald-100 text-emerald-700 text-[10px] font-black leading-none">
                      {totalItensCarrinho}
                    </span>
                  )}
                </button>
              )}

              <button
                type="button"
                onClick={() => setAbaPrincipal('estoque')}
                className={`topbar-tab ${abaPrincipal === 'estoque' ? 'ativo' : ''}`}
              >
                <Package size={14} />
                <span>Estoque & Peças</span>
                {pecasBaixasCount > 0 && (
                  <span className="px-1.5 py-0.5 rounded-full bg-amber-100 text-amber-800 text-[10px] font-black leading-none">
                    {pecasBaixasCount}
                  </span>
                )}
              </button>

              {podeGerenciarGarantias && (
                <button
                  type="button"
                  onClick={() => setAbaPrincipal('garantias')}
                  className={`topbar-tab ${abaPrincipal === 'garantias' ? 'ativo' : ''}`}
                >
                  <ShieldCheck size={14} />
                  <span>Garantias</span>
                </button>
              )}

              {podeGerenciarClientes && (
                <button
                  type="button"
                  onClick={() => setAbaPrincipal('clientes')}
                  className={`topbar-tab ${abaPrincipal === 'clientes' ? 'ativo' : ''}`}
                >
                  <Users size={14} />
                  <span>Clientes</span>
                </button>
              )}
            </div>

            {abaPrincipal !== 'pdv' && (
              <div className="hidden md:flex items-center gap-2 shrink-0">
                {podeVerCustoLucro && (
                  <button
                    type="button"
                    onClick={() => setModalCalculadoraPrecoVisivel(true)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-indigo-50 hover:bg-indigo-100 border border-indigo-200 text-indigo-800 text-[11px] font-extrabold cursor-pointer"
                    title="Calculadora Inteligente de Precificação & Risco de Bancada"
                  >
                    <Calculator size={13} />
                    <span>Calc. Preço</span>
                  </button>
                )}
                {podeGerenciarClientes && (
                  <button
                    type="button"
                    onClick={() => setModalAntiAbandonoVisivel(true)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-200 text-amber-900 text-[11px] font-extrabold cursor-pointer"
                    title="Central Anti-Abandono de Aparelhos Esquecidos (15/30/90+ dias)"
                  >
                    <Scale size={13} />
                    <span>Anti-Abandono</span>
                    {aparelhosRetidos15dCount > 0 && (
                      <span className="px-1.5 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-black leading-none">
                        {aparelhosRetidos15dCount}
                      </span>
                    )}
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setModalAgendaVisivel(true)}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-200 text-slate-700 text-[11px] font-bold cursor-pointer"
                  title="Abrir Agenda da Bancada, Peças Encomendadas & Retiradas"
                >
                  <CalendarClock size={13} className="text-sky-600" />
                  <span>Agenda & Peças</span>
                  {agendaPendenciasCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded-full bg-orange-600 text-white text-[10px] font-black leading-none">
                      {agendaPendenciasCount}
                    </span>
                  )}
                </button>
              </div>
            )}
          </nav>

          {/* ÁREA DE TRABALHO */}
          <main className={`app-workspace ${abaPrincipal === 'pdv' ? 'modo-pdv' : ''}`}>
            {abaPrincipal === 'dashboard' && (
              <DashboardView
                ordens={ordens}
                estoque={estoque}
                vendas={vendas}
                despesas={despesas}
                sessaoCaixaAtiva={sessaoCaixaAtiva}
                podeVerFinanceiro={podeVerFinanceiro}
                podeGerenciarEstoque={podeGerenciarEstoque}
                onNovaOs={() => abrirModalOs(null, 'atendimento')}
                onAbrirOs={(os) => abrirModalOs(os, 'atendimento')}
                onIrParaAba={(aba) => setAbaPrincipal(aba)}
                onAbrirReposicao={() => setModalReposicaoVisivel(true)}
                onAbrirAgenda={() => setModalAgendaVisivel(true)}
                onAbrirCaixa={() => setModalCaixaVisivel(true)}
                onAbrirDespesas={() => {
                  if (podeVerFinanceiro) setModalDespesasVisivel(true);
                }}
                onAbrirRelatorios={
                  podeVerFinanceiro ? () => abrirCentralRelatorios('faturamento') : undefined
                }
                onAbrirGraficosBI={
                  podeVerFinanceiro ? () => setModalGraficosVisivel(true) : undefined
                }
              />
            )}

            {abaPrincipal === 'os' && (
              <OrdemServicoBoard
                ordens={ordens}
                config={config}
                busca={busca}
                podeEditarOs={membroAtivo.permissoes.editar_os}
                podeFinalizarOs={membroAtivo.permissoes.finalizar_os}
                onNovaOs={() => abrirModalOs(null, 'atendimento')}
                onEditarOs={(os) => abrirModalOs(os, 'atendimento')}
                onAbrirFotosOs={(os) => abrirModalOs(os, 'checklist')}
                onMudarStatus={handleMudarStatusOs}
                onAbrirImprimir={(os) => setOsParaImprimir(os)}
                onAbrirFinalizar={(os) => setOsParaFinalizar(os)}
                onAbrirRetornoGarantia={handleAbrirRetornoGarantia}
              />
            )}

            {abaPrincipal === 'orcamentos' && (
              <OrcamentosView
                orcamentos={orcamentos}
                clientes={clientes}
                estoque={estoque}
                config={config}
                buscaExterna={busca}
                onSalvarOrcamento={handleSalvarOrcamento}
                onExcluirOrcamento={handleExcluirOrcamento}
                onConverterEmOs={handleConverterOrcamentoEmOs}
              />
            )}

            {abaPrincipal === 'pdv' && (
              <div className="pdv-split-layout">
                {/* Coluna Catálogo Minimalista */}
                <div className="pdv-catalogo-col">
                  <div className="flex items-center justify-between gap-2 bg-white border border-slate-200 rounded-xl px-3 py-2 shrink-0">
                    <div className="flex items-center gap-1.5 overflow-x-auto">
                      {(
                        [
                          { id: 'todos', label: 'Todos' },
                          { id: 'acessorio', label: 'Acessórios' },
                          { id: 'peca', label: 'Peças' },
                        ] as const
                      ).map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          onClick={() => setFiltroTipoEstoque(t.id)}
                          className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer whitespace-nowrap transition-colors ${
                            filtroTipoEstoque === t.id
                              ? 'bg-sky-600 text-white'
                              : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                          }`}
                        >
                          {t.label} ({contagemTiposEstoque[t.id]})
                        </button>
                      ))}
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      <span className="hidden sm:inline text-[11px] font-semibold text-slate-400">
                        {estoquePdvFiltrado.length} itens
                      </span>
                      <button
                        type="button"
                        onClick={() =>
                          setCameraConfig({
                            visivel: true,
                            onDetectado: (cod) => {
                              const item = estoque.find(
                                (e) =>
                                  e.codigo.toLowerCase() === cod.toLowerCase() &&
                                  e.ativo !== false &&
                                  e.tipo !== 'servico'
                              );
                              if (item) {
                                adicionarAoCarrinho(item, 1);
                                mostrarToast(`Adicionado ao balcão: ${item.nome}`);
                              } else {
                                setBusca(cod);
                                mostrarToast(`Código lido: ${cod}`);
                              }
                            },
                          })
                        }
                        className="w-8 h-8 rounded-lg border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-600 flex items-center justify-center cursor-pointer"
                        title="Ler código pela câmera"
                      >
                        <Camera size={16} />
                      </button>
                    </div>
                  </div>

                  <div className="pdv-grid-scroll">
                    <div className="pdv-grid">
                      {estoquePdvFiltrado.length === 0 ? (
                        <div className="vazio">
                          Nenhum item encontrado para lançar no balcão.
                        </div>
                      ) : (
                        estoquePdvFiltrado.map((item) => {
                          const fotoSrc = item.foto ? obterFotoCache(item.foto) || item.foto : '';
                          const temFotoReal =
                            Boolean(fotoSrc) &&
                            (fotoSrc.startsWith('data:image/') ||
                              fotoSrc.startsWith('http') ||
                              fotoSrc.startsWith('/'));
                          const baixo =
                            !item.estoqueIlimitado && item.quantidade <= item.estoqueMinimo;
                          const qtdNoCarrinho =
                            carrinho.find((c) => c.estoqueItemId === item.id)?.quantidade || 0;

                          return (
                            <div
                              key={item.id}
                              onClick={() => adicionarAoCarrinho(item, 1)}
                              className={`pdv-card group ${qtdNoCarrinho > 0 ? 'no-carrinho' : ''}`}
                              title="Clique para adicionar 1 unidade ao PDV Balcão"
                            >
                              <div className="relative w-full h-32 sm:h-36 rounded-lg bg-slate-50/70 border border-slate-100 flex items-center justify-center overflow-hidden p-1.5">
                                {temFotoReal ? (
                                  <img
                                    src={fotoSrc}
                                    alt={item.nome}
                                    loading="lazy"
                                    className="w-full h-full object-contain transition-transform duration-200 group-hover:scale-105"
                                  />
                                ) : item.tipo === 'servico' ? (
                                  <Wrench size={30} strokeWidth={1.6} className="text-slate-300" />
                                ) : (
                                  <Package size={30} strokeWidth={1.6} className="text-slate-300" />
                                )}

                                {qtdNoCarrinho > 0 && (
                                  <span className="absolute top-1.5 right-1.5 px-2 py-0.5 rounded-full bg-sky-600 text-white text-[10px] font-black shadow-2xs">
                                    ×{qtdNoCarrinho}
                                  </span>
                                )}
                              </div>

                              <div className="text-[13px] font-bold text-slate-900 leading-snug line-clamp-2 min-h-[2.25rem]">
                                {item.nome}
                              </div>

                              <div className="pt-1.5 border-t border-slate-100 flex items-center justify-between gap-1.5">
                                <span
                                  className={`text-[11px] font-semibold truncate ${
                                    baixo ? 'text-rose-600 font-bold' : 'text-slate-500'
                                  }`}
                                >
                                  {item.estoqueIlimitado ? 'Serviço' : `${item.quantidade} un`}
                                </span>
                                <span className="text-sm font-black text-slate-900 shrink-0">
                                  {formatarMoeda(item.precoVenda)}
                                </span>
                              </div>
                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                </div>

                {/* Painel Lateral Fixo do PDV no Desktop */}
                <div className="pdv-painel-col">
                  <CaixaPdvLateralPanel
                    carrinho={carrinho}
                    config={config}
                    clientes={clientes}
                    sessaoCaixaAberta={Boolean(sessaoCaixaAtiva)}
                    podeDarDesconto={membroAtivo.permissoes.dar_desconto}
                    lojaId={sessaoNuvem?.lojaId || obterLojaIdAtual()}
                    nfceHabilitada={configFiscal.habilitado}
                    configPixOnline={configPixOnline}
                    configMaquininha={configMaquininha}
                    configDisplayPix={configDisplayPix}
                    onAbrirConfigPixOnline={
                      podeConfigurar ? () => setModalConfigPixOnlineAberto(true) : undefined
                    }
                    onAbrirConfigMaquininha={
                      podeConfigurar ? () => setModalConfigMaquininhaAberto(true) : undefined
                    }
                    obterFotoProduto={(estoqueItemId, codigo) => {
                      const prod = estoque.find(
                        (e) =>
                          (estoqueItemId && e.id === estoqueItemId) ||
                          (codigo && e.codigo === codigo)
                      );
                      return (prod && obterFotoCache(prod.id)) || prod?.foto || undefined;
                    }}
                    onAlterarQuantidade={(id, novaQtd) => {
                      if (novaQtd <= 0) {
                        setCarrinho((prev) => prev.filter((c) => c.id !== id));
                      } else {
                        setCarrinho((prev) =>
                          prev.map((c) =>
                            c.id === id
                              ? {
                                  ...c,
                                  quantidade: novaQtd,
                                  subtotal: Number((novaQtd * c.preco_unitario).toFixed(2)),
                                }
                              : c
                          )
                        );
                      }
                    }}
                    onRemoverItem={(id) => setCarrinho((prev) => prev.filter((c) => c.id !== id))}
                    onLimparCarrinho={() => setCarrinho([])}
                    onAbrirCaixa={() => setModalCaixaVisivel(true)}
                    onAbrirCadastroCliente={() => setAbaPrincipal('clientes')}
                    onAbrirConfigPix={
                      podeConfigurar
                        ? () => {
                            setAbaConfigInicial('fiscal');
                            setModalConfigVisivel(true);
                          }
                        : undefined
                    }
                    onFinalizarVenda={handleFinalizarVendaBalcao}
                  />
                </div>
              </div>
            )}

            {abaPrincipal === 'estoque' && (
              <div className="space-y-4">
                {/* Indicadores do Estoque (Custos visíveis conforme permissão ver_custo_lucro) */}
                <div
                  className={`grid grid-cols-2 ${
                    podeVerCustoLucro ? 'lg:grid-cols-4' : ''
                  } gap-2.5`}
                >
                  <div className="card-kpi-item">
                    <div className="card-kpi-titulo">Itens Ativos</div>
                    <div className="card-kpi-valor text-slate-900">{resumoEstoque.totalItens}</div>
                    <div className="text-[11px] text-slate-500 mt-0.5">Peças e acessórios</div>
                  </div>
                  <div className="card-kpi-item">
                    <div className="card-kpi-titulo">Estoque Crítico</div>
                    <div
                      className={`card-kpi-valor ${
                        resumoEstoque.criticos > 0 ? 'text-rose-600' : 'text-emerald-600'
                      }`}
                    >
                      {resumoEstoque.criticos}
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">Abaixo ou igual ao mínimo</div>
                  </div>
                  {podeVerCustoLucro && (
                    <>
                      <div className="card-kpi-item">
                        <div className="card-kpi-titulo">Custo em Estoque</div>
                        <div className="card-kpi-valor text-slate-900">
                          {formatarMoeda(resumoEstoque.custoTotal)}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">Capital investido</div>
                      </div>
                      <div className="card-kpi-item">
                        <div className="card-kpi-titulo">Potencial de Venda</div>
                        <div className="card-kpi-valor text-emerald-700">
                          {formatarMoeda(resumoEstoque.vendaTotal)}
                        </div>
                        <div className="text-[11px] text-slate-500 mt-0.5">Valor bruto em prateleira</div>
                      </div>
                    </>
                  )}
                </div>

                {/* Filtros de Gestão */}
                <div className="bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2.5 shadow-2xs">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        { id: 'todos', label: 'Todos' },
                        { id: 'peca', label: 'Peças' },
                        { id: 'acessorio', label: 'Acessórios' },
                      ] as const
                    ).map((t) => (
                      <button
                        key={t.id}
                        type="button"
                        onClick={() => setFiltroTipoEstoque(t.id)}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                          filtroTipoEstoque === t.id
                            ? 'bg-sky-600 text-white'
                            : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                        }`}
                      >
                        {t.label} ({contagemTiposEstoque[t.id]})
                      </button>
                    ))}

                    {pecasBaixasCount > 0 && (
                      <button
                        type="button"
                        onClick={() => setApenasEstoqueBaixo((v) => !v)}
                        className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer border transition-colors ${
                          apenasEstoqueBaixo
                            ? 'bg-amber-600 text-white border-amber-600'
                            : 'bg-amber-50 text-amber-900 border-amber-200'
                        }`}
                      >
                        <AlertTriangle size={13} />
                        <span>Baixos ({pecasBaixasCount})</span>
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    <select
                      value={filtroCategoriaEstoque}
                      onChange={(e) => setFiltroCategoriaEstoque(e.target.value)}
                      className="px-2.5 py-1.5 rounded-lg border border-slate-200 text-xs font-bold bg-slate-50 text-slate-800 outline-none"
                    >
                      <option value="todas">Todas Categorias</option>
                      {CATEGORIAS_ASSISTENCIA.filter((cat) => cat !== 'Serviços / Mão de Obra').map(
                        (cat) => (
                          <option key={cat} value={cat}>
                            {cat}
                          </option>
                        )
                      )}
                    </select>

                    {podeGerenciarEstoque && (
                      <button
                        type="button"
                        onClick={() => setModalReposicaoVisivel(true)}
                        className="sm:hidden inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-slate-200 bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer"
                      >
                        <PackagePlus size={14} className="text-sky-600" />
                        <span>Repor</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Tabela Limpa de Estoque */}
                {estoqueFiltrado.length === 0 ? (
                  <div className="vazio">
                    Nenhum item encontrado com os filtros atuais. Clique em <b>Novo Item</b> para cadastrar peças ou acessórios.
                  </div>
                ) : (
                  <div className="bg-white border border-slate-200 rounded-2xl overflow-x-auto shadow-2xs">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-50 text-slate-600 border-b border-slate-200">
                          <th className="py-2.5 px-3.5 font-extrabold">Item / Código</th>
                          <th className="py-2.5 px-3 font-extrabold">Categoria</th>
                          <th className="py-2.5 px-3 font-extrabold">Estoque</th>
                          {podeVerCustoLucro && (
                            <th className="py-2.5 px-3 font-extrabold text-right">Custo</th>
                          )}
                          <th className="py-2.5 px-3 font-extrabold text-right">
                            {podeVerCustoLucro ? 'Venda / Margem' : 'Preço de Venda'}
                          </th>
                          <th className="py-2.5 px-3.5 font-extrabold text-right">Ações</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-200">
                        {estoqueFiltrado.map((item) => {
                          const fotoSrc = item.foto ? obterFotoCache(item.foto) || item.foto : '';
                          const temFotoReal =
                            Boolean(fotoSrc) &&
                            (fotoSrc.startsWith('data:image/') ||
                              fotoSrc.startsWith('http') ||
                              fotoSrc.startsWith('/'));
                          const baixo =
                            !item.estoqueIlimitado && item.quantidade <= item.estoqueMinimo;
                          const zerado = !item.estoqueIlimitado && item.quantidade <= 0;
                          const margem =
                            item.precoCusto > 0
                              ? Math.round(
                                  ((item.precoVenda - item.precoCusto) / item.precoCusto) * 100
                                )
                              : null;

                          return (
                            <tr key={item.id} className="hover:bg-sky-50/40">
                              <td className="py-2.5 px-3.5">
                                <div className="flex items-center gap-2.5 min-w-[200px]">
                                  {temFotoReal ? (
                                    <img
                                      src={fotoSrc}
                                      alt={item.nome}
                                      className="w-12 h-12 rounded-lg object-contain border border-slate-200 bg-white p-0.5 shrink-0"
                                    />
                                  ) : (
                                    <div className="w-12 h-12 rounded-lg bg-slate-100 text-slate-400 flex items-center justify-center shrink-0">
                                      {item.tipo === 'servico' ? (
                                        <Wrench size={18} />
                                      ) : (
                                        <Package size={18} />
                                      )}
                                    </div>
                                  )}
                                  <div className="min-w-0">
                                    <div className="font-bold text-slate-900 truncate max-w-[260px]">
                                      {item.nome}
                                    </div>
                                    <div className="text-[11px] text-slate-500 font-mono truncate">
                                      {item.codigo}
                                      {item.modeloCompativel ? ` • ${item.modeloCompativel}` : ''}
                                      {item.localizacao ? ` • ${item.localizacao}` : ''}
                                    </div>
                                  </div>
                                </div>
                              </td>
                              <td className="py-2.5 px-3 text-slate-600 whitespace-nowrap">
                                <div className="font-semibold text-slate-700">{item.categoria}</div>
                                <div className="text-[10px] uppercase font-bold text-slate-400">
                                  {item.tipo === 'servico'
                                    ? 'Serviço'
                                    : item.tipo === 'acessorio'
                                      ? 'Acessório'
                                      : 'Peça'}
                                </div>
                              </td>
                              <td className="py-2.5 px-3 whitespace-nowrap">
                                {item.estoqueIlimitado ? (
                                  <span className="px-2 py-0.5 rounded-full bg-sky-50 text-sky-700 border border-sky-200 text-[11px] font-bold">
                                    Ilimitado
                                  </span>
                                ) : (
                                  <span
                                    className={`px-2 py-0.5 rounded-full text-[11px] font-bold ${
                                      zerado
                                        ? 'bg-rose-100 text-rose-700'
                                        : baixo
                                          ? 'bg-amber-100 text-amber-800'
                                          : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                    }`}
                                  >
                                    {item.quantidade} un (Mín: {item.estoqueMinimo})
                                  </span>
                                )}
                              </td>
                              {podeVerCustoLucro && (
                                <td className="py-2.5 px-3 text-right font-semibold text-slate-600 whitespace-nowrap">
                                  {formatarMoeda(item.precoCusto)}
                                </td>
                              )}
                              <td className="py-2.5 px-3 text-right whitespace-nowrap">
                                <div className="font-black text-slate-900">
                                  {formatarMoeda(item.precoVenda)}
                                </div>
                                {podeVerCustoLucro && margem !== null && (
                                  <div className="text-[10px] font-bold text-emerald-700">
                                    +{margem}% margem
                                  </div>
                                )}
                              </td>
                              <td className="py-2.5 px-3.5 text-right whitespace-nowrap">
                                <div className="inline-flex items-center gap-1.5">
                                  {podeGerenciarEstoque && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setItemEstoqueEdicao(item);
                                        setModoCadastroModal('estoque_fisico');
                                        setModalCadastroItem(true);
                                      }}
                                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold cursor-pointer"
                                    >
                                      <Pencil size={12} />
                                      <span>Editar</span>
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      adicionarAoCarrinho(item, 1);
                                      setAbaPrincipal('pdv');
                                      mostrarToast(`Lançado no PDV: ${item.nome}`);
                                    }}
                                    className="px-2.5 py-1 rounded-lg bg-sky-50 hover:bg-sky-100 text-sky-700 border border-sky-200 font-bold cursor-pointer"
                                    title="Adicionar ao PDV Balcão"
                                  >
                                    + PDV
                                  </button>
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {abaPrincipal === 'garantias' && (
              <GarantiasView
                ordens={ordens}
                estoque={estoque}
                buscaExterna={busca}
                podeImprimir={podeReimprimir}
                podeAbrirRetorno={podeAbrirOs}
                onAbrirOs={(os) => abrirModalOs(os, 'atendimento')}
                onImprimirOs={(os) => setOsParaImprimir(os)}
                onAbrirRetornoGarantia={handleAbrirRetornoGarantia}
              />
            )}

            {abaPrincipal === 'clientes' && (
              <ClientesView
                clientes={clientes}
                ordens={ordens}
                buscaExterna={busca}
                onSalvarCliente={handleSalvarCliente}
                onReceberPagamentoFiado={handleReceberPagamentoFiado}
                onAbrirOs={(os) => abrirModalOs(os, 'atendimento')}
              />
            )}
          </main>
        </div>
      </div>

      {/* MODAL CARRINHO BALCÃO (MOBILE / QUANDO PAINEL OCULTO) */}
      {modalCarrinhoMobile && (
        <div className="carrinho-modal-overlay" onClick={() => setModalCarrinhoMobile(false)}>
          <div className="carrinho-modal-container h-[85vh]" onClick={(e) => e.stopPropagation()}>
            <div className="carrinho-header">
              <span className="font-extrabold text-sm flex items-center gap-2">
                <ShoppingCart size={17} />
                <span>Venda Balcão</span>
              </span>
              <button
                type="button"
                onClick={() => setModalCarrinhoMobile(false)}
                className="text-white cursor-pointer"
              >
                <X size={18} />
              </button>
            </div>
            <div className="flex-1 min-h-0 p-2 overflow-y-auto">
              <CaixaPdvLateralPanel
                carrinho={carrinho}
                config={config}
                clientes={clientes}
                sessaoCaixaAberta={Boolean(sessaoCaixaAtiva)}
                podeDarDesconto={membroAtivo.permissoes.dar_desconto}
                lojaId={sessaoNuvem?.lojaId || obterLojaIdAtual()}
                nfceHabilitada={configFiscal.habilitado}
                configPixOnline={configPixOnline}
                configMaquininha={configMaquininha}
                configDisplayPix={configDisplayPix}
                onAbrirConfigPixOnline={
                  podeConfigurar ? () => setModalConfigPixOnlineAberto(true) : undefined
                }
                onAbrirConfigMaquininha={
                  podeConfigurar ? () => setModalConfigMaquininhaAberto(true) : undefined
                }
                obterFotoProduto={(estoqueItemId, codigo) => {
                  const prod = estoque.find(
                    (e) =>
                      (estoqueItemId && e.id === estoqueItemId) ||
                      (codigo && e.codigo === codigo)
                  );
                  return (prod && obterFotoCache(prod.id)) || prod?.foto || undefined;
                }}
                onAlterarQuantidade={(id, novaQtd) => {
                  if (novaQtd <= 0) setCarrinho((prev) => prev.filter((c) => c.id !== id));
                  else
                    setCarrinho((prev) =>
                      prev.map((c) =>
                        c.id === id
                          ? {
                              ...c,
                              quantidade: novaQtd,
                              subtotal: Number((novaQtd * c.preco_unitario).toFixed(2)),
                            }
                          : c
                      )
                    );
                }}
                onRemoverItem={(id) => setCarrinho((prev) => prev.filter((c) => c.id !== id))}
                onLimparCarrinho={() => setCarrinho([])}
                onAbrirCaixa={() => setModalCaixaVisivel(true)}
                onAbrirCadastroCliente={() => {
                  setModalCarrinhoMobile(false);
                  setAbaPrincipal('clientes');
                }}
                onAbrirConfigPix={
                  podeConfigurar
                    ? () => {
                        setModalCarrinhoMobile(false);
                        setAbaConfigInicial('fiscal');
                        setModalConfigVisivel(true);
                      }
                    : undefined
                }
                onFinalizarVenda={handleFinalizarVendaBalcao}
              />
            </div>
          </div>
        </div>
      )}

      {/* MODAIS DO SISTEMA */}
      <OrdemServicoModal
        visivel={modalOsAberto}
        osEdicao={osEdicao}
        abaInicial={abaOsModalInicial}
        ordensExistentes={ordens}
        proximoNumeroOs={config.proximoNumeroOs}
        config={config}
        clientes={clientes}
        estoque={estoque}
        equipe={equipe}
        operadorAtual={membroAtivo}
        onFechar={() => {
          setModalOsAberto(false);
          setOsEdicao(null);
        }}
        onSalvarClienteRapido={handleSalvarClienteRapido}
        onSalvarOs={handleSalvarOs}
        onAbrirImprimir={(os) => setOsParaImprimir(os)}
        podeGerenciarServicos={podeGerenciarEstoque}
        onNovoServicoCatalogo={() => {
          setCodigoInicialCadastro('');
          setItemEstoqueEdicao(null);
          setModoCadastroModal('servico');
          setModalCadastroItem(true);
        }}
        onEditarServicoCatalogo={(srv) => {
          setItemEstoqueEdicao(srv);
          setModoCadastroModal('servico');
          setModalCadastroItem(true);
        }}
      />

      <ImprimirOsModal
        visivel={Boolean(osParaImprimir)}
        os={osParaImprimir}
        config={config}
        onFechar={() => setOsParaImprimir(null)}
      />

      <FinalizarOsModal
        visivel={Boolean(osParaFinalizar)}
        os={osParaFinalizar}
        config={config}
        cliente={
          osParaFinalizar ? clientes.find((c) => c.id === osParaFinalizar.clienteId) : null
        }
        sessaoCaixaAberta={Boolean(sessaoCaixaAtiva)}
        lojaId={sessaoNuvem?.lojaId || obterLojaIdAtual()}
        configPixOnline={configPixOnline}
        configMaquininha={configMaquininha}
        configDisplayPix={configDisplayPix}
        onAbrirCaixa={() => setModalCaixaVisivel(true)}
        onFechar={() => setOsParaFinalizar(null)}
        onConfirmarFinalizacao={handleConfirmarFinalizacaoOs}
      />

      <CadastroItemModal
        visivel={podeGerenciarEstoque && modalCadastroItem}
        itemEdicao={itemEstoqueEdicao}
        codigoInicial={codigoInicialCadastro}
        modoCatalogo={modoCadastroModal}
        onFechar={() => {
          setModalCadastroItem(false);
          setItemEstoqueEdicao(null);
        }}
        onAbrirCameraCodigo={(cb) => setCameraConfig({ visivel: true, onDetectado: cb })}
        onSalvar={handleSalvarItemEstoque}
        onExcluir={podeExcluirEstoque ? handleExcluirItemEstoque : undefined}
      />

      <ReposicaoEstoqueModal
        visivel={podeReporEstoque && modalReposicaoVisivel}
        estoque={estoque}
        onFechar={() => setModalReposicaoVisivel(false)}
        onConfirmarReposicao={handleConfirmarReposicaoLote}
      />

      <DespesasModal
        visivel={podeGerenciarDespesas && modalDespesasVisivel}
        despesas={despesas}
        onFechar={() => setModalDespesasVisivel(false)}
        onSalvarDespesa={(d) => {
          setDespesas((prev) => [d, ...prev]);
          mostrarToast(`Despesa "${d.descricao}" lançada.`);
        }}
        onAlternarPago={(id) =>
          setDespesas((prev) => prev.map((d) => (d.id === id ? { ...d, pago: !d.pago } : d)))
        }
        onExcluirDespesa={(id) => {
          if (!ehAdminAtivo) {
            mostrarToast('Apenas o Administrador pode excluir despesas.');
            return;
          }
          setDespesas((prev) => prev.filter((d) => d.id !== id));
        }}
      />

      <GestaoCaixaModal
        visivel={podeGestaoCaixa && modalCaixaVisivel}
        sessaoAtiva={sessaoCaixaAtiva}
        sessoesHistorico={sessoesCaixa.filter((s) => s.status === 'fechado')}
        vendas={vendas}
        movimentacoes={movimentacoesCaixa}
        operadorAtivo={membroAtivo}
        onFechar={() => setModalCaixaVisivel(false)}
        onAbrirCaixa={handleAbrirCaixa}
        onRegistrarMovimentacao={handleRegistrarMovimentacaoCaixa}
        onFecharCaixa={handleFecharCaixa}
      />

      <CupomVendaModal
        visivel={Boolean(cupomVendaAtual)}
        venda={cupomVendaAtual?.venda || null}
        config={config}
        configFiscal={configFiscal}
        estoque={estoque}
        lojaId={sessaoNuvem?.lojaId || obterLojaIdAtual()}
        telefoneCliente={cupomVendaAtual?.telefone}
        onFechar={() => setCupomVendaAtual(null)}
        onAtualizarVendaNfce={(vendaId, nfce, proximoNum) => {
          setVendas((prev) =>
            prev.map((v) => (v.id === vendaId ? { ...v, nfce } : v))
          );
          setCupomVendaAtual((prev) =>
            prev && prev.venda.id === vendaId
              ? { ...prev, venda: { ...prev.venda, nfce } }
              : prev
          );
          if (typeof proximoNum === 'number' && proximoNum > 0) {
            setConfigFiscal((prev) => ({ ...prev, proximoNumeroNfce: proximoNum }));
          }
        }}
        onAbrirConfigPix={
          podeConfigurar
            ? () => {
                setCupomVendaAtual(null);
                setAbaConfigInicial('fiscal');
                setModalConfigVisivel(true);
              }
            : undefined
        }
        onAbrirConfigFiscal={
          podeConfigurar
            ? () => {
                setCupomVendaAtual(null);
                setAbaConfigInicial('fiscal');
                setModalConfigVisivel(true);
              }
            : undefined
        }
      />

      <CentralRelatoriosModal
        visivel={podeVerFinanceiro && modalRelatoriosVisivel}
        nomeLoja={config.nome}
        vendas={vendas}
        ordens={ordens}
        estoque={estoque}
        despesas={despesas}
        equipe={equipe}
        logsAuditoria={logsAuditoria}
        podeEstornar={membroAtivo.permissoes.estornar_venda}
        abaInicial={abaRelatoriosInicial}
        onFechar={() => setModalRelatoriosVisivel(false)}
        onEstornarVenda={handleEstornarVenda}
        onVerCupom={(v) => setCupomVendaAtual({ venda: v })}
        onAbrirOs={(os) => {
          setModalRelatoriosVisivel(false);
          abrirModalOs(os, 'atendimento');
        }}
        onAbrirGraficosBI={() => {
          setModalRelatoriosVisivel(false);
          if (podeVerFinanceiro) setModalGraficosVisivel(true);
        }}
      />

      <GraficosAnaliseModal
        visivel={podeVerFinanceiro && modalGraficosVisivel}
        nomeLoja={config.nome}
        vendas={vendas}
        ordens={ordens}
        estoque={estoque}
        despesas={despesas}
        equipe={equipe}
        onFechar={() => setModalGraficosVisivel(false)}
        onAbrirReposicao={() => {
          setModalGraficosVisivel(false);
          if (podeGerenciarEstoque) setModalReposicaoVisivel(true);
        }}
        onAbrirOs={(os) => {
          setModalGraficosVisivel(false);
          abrirModalOs(os, 'atendimento');
        }}
      />

      <EtiquetasModal
        visivel={podeImprimirEtiquetas && modalEtiquetasVisivel}
        estoque={estoque}
        ordens={ordens}
        config={config}
        onFechar={() => setModalEtiquetasVisivel(false)}
      />

      <CentralAntiAbandonoModal
        visivel={modalAntiAbandonoVisivel}
        ordens={ordens}
        config={config}
        onFechar={() => setModalAntiAbandonoVisivel(false)}
        onAbrirOs={(os) => abrirModalOs(os, 'atendimento')}
      />

      <CalculadoraPrecoReparoModal
        visivel={modalCalculadoraPrecoVisivel}
        onFechar={() => setModalCalculadoraPrecoVisivel(false)}
      />

      <CentroNotificacoesModal
        visivel={modalNotificacoesVisivel}
        ordens={ordens}
        estoque={estoque}
        onFechar={() => setModalNotificacoesVisivel(false)}
        onAbrirOs={(os) => abrirModalOs(os, 'atendimento')}
        onAbrirItemEstoque={(it) => {
          if (!podeGerenciarEstoque) return;
          setItemEstoqueEdicao(it);
          setModoCadastroModal(it.tipo === 'servico' ? 'servico' : 'estoque_fisico');
          setModalCadastroItem(true);
        }}
      />

      <AgendaBancadaModal
        visivel={modalAgendaVisivel}
        ordens={ordens}
        config={config}
        onFechar={() => setModalAgendaVisivel(false)}
        onAbrirOs={(os) => abrirModalOs(os, 'atendimento')}
        onPecaChegou={handlePecaChegou}
        onAbrirFinalizar={(os) => setOsParaFinalizar(os)}
      />

      <ConfiguracoesModal
        visivel={podeConfigurar && modalConfigVisivel}
        abaInicial={abaConfigInicial}
        config={config}
        configFiscal={configFiscal}
        equipe={equipe}
        sessaoNuvem={sessaoNuvem}
        onFechar={() => {
          setModalConfigVisivel(false);
          setAbaConfigInicial('loja');
        }}
        onSalvarConfig={(nova) => {
          setConfig(nova);
          mostrarToast('Configurações atualizadas.');
        }}
        onSalvarConfigFiscal={(novaFiscal) => {
          setConfigFiscal(novaFiscal);
          mostrarToast('Configurações de Pagamentos & Fiscal salvas.');
        }}
        onSalvarEquipe={(nova) => {
          setEquipe(nova);
          mostrarToast('Equipe atualizada.');
        }}
        onSessaoNuvemAtualizada={(nova) => setSessaoNuvem(nova)}
        onLimparParaUsoLimpo={handleLimparParaUsoLimpo}
        onAbrirConfigPixOnline={() => setModalConfigPixOnlineAberto(true)}
        onAbrirConfigMaquininha={() => setModalConfigMaquininhaAberto(true)}
        onAbrirConfigDisplayPix={() => setModalConfigDisplayPixAberto(true)}
      />

      <ConfigPixOnlineModal
        visivel={podeConfigurar && modalConfigPixOnlineAberto}
        onFechar={() => setModalConfigPixOnlineAberto(false)}
        loja={{
          id: sessaoNuvem?.lojaId || obterLojaIdAtual(),
          nome: config.nome,
          cnpj: config.cnpjOuCpf,
          chavePix: config.chavePix,
          cidade: config.cidade,
        }}
        onConfigAtualizada={(cfg) => {
          setConfigPixOnline(cfg);
          mostrarToast('PIX Automático atualizado!');
        }}
      />

      <ConfigMaquininhaModal
        visivel={podeConfigurar && modalConfigMaquininhaAberto}
        onFechar={() => setModalConfigMaquininhaAberto(false)}
        loja={{
          id: sessaoNuvem?.lojaId || obterLojaIdAtual(),
          nome: config.nome,
          cnpj: config.cnpjOuCpf,
          chavePix: config.chavePix,
          cidade: config.cidade,
        }}
        onConfigAtualizada={(cfg) => {
          setConfigMaquininha(cfg);
          mostrarToast('Maquininha em Nuvem atualizada!');
        }}
      />

      <ConfigDisplayPixModal
        visivel={podeConfigurar && modalConfigDisplayPixAberto}
        onFechar={() => setModalConfigDisplayPixAberto(false)}
        loja={{
          id: sessaoNuvem?.lojaId || obterLojaIdAtual(),
          nome: config.nome,
          cnpj: config.cnpjOuCpf,
          chavePix: config.chavePix,
          cidade: config.cidade,
        }}
        onConfigAtualizada={(cfg) => {
          setConfigDisplayPix(cfg);
          mostrarToast('Display PIX de Balcão atualizado!');
        }}
      />

      <CentralPagamentosFiscalModal
        visivel={podeConfigurar && modalCentralPagamentosVisivel}
        onFechar={() => setModalCentralPagamentosVisivel(false)}
        config={config}
        configFiscal={configFiscal}
        configPixOnline={configPixOnline}
        configDisplayPix={configDisplayPix}
        configMaquininha={configMaquininha}
        onAbrirFiscal={() => {
          setModalCentralPagamentosVisivel(false);
          setAbaConfigInicial('fiscal');
          setModalConfigVisivel(true);
        }}
        onAbrirChavePix={() => {
          setModalCentralPagamentosVisivel(false);
          setAbaConfigInicial('fiscal');
          setModalConfigVisivel(true);
        }}
        onAbrirPixOnline={() => {
          setModalCentralPagamentosVisivel(false);
          setModalConfigPixOnlineAberto(true);
        }}
        onAbrirDisplayPix={() => {
          setModalCentralPagamentosVisivel(false);
          setModalConfigDisplayPixAberto(true);
        }}
        onAbrirMaquininha={() => {
          setModalCentralPagamentosVisivel(false);
          setModalConfigMaquininhaAberto(true);
        }}
      />

      <TelaLoginModal
        visivel={modalLoginVisivel}
        equipe={equipe}
        membroAtual={membroAtivo}
        nomeLoja={config.nome}
        sessaoNuvem={sessaoNuvem}
        servidorConfigurado={servidorAuthConfigurado}
        onFechar={() => setModalLoginVisivel(false)}
        onTrocarMembro={(m) => {
          if (sessaoNuvem && !ehAdminAtivo) {
            mostrarToast('Use "Sair" no menu para entrar com outra conta.');
            return;
          }
          setMembroAtivoId(m.id);
          mostrarToast(`Sessão alterada para ${m.nome}.`);
        }}
        onSessaoNuvemAlterada={(novaSessao) => {
          setSessaoNuvem(novaSessao);
          if (novaSessao) {
            const perms = obterPermissoesPorRole(novaSessao.role).permissoes;
            setAbaPrincipal(perms.ver_relatorios ? 'dashboard' : 'pdv');
            void carregarOuSubirLojaNuvem(novaSessao);
            mostrarToast(`Conectado ao Firebase (${novaSessao.lojaId}).`);
          } else {
            setStatusNuvem('offline');
            setSessaoLocalAutorizada(false);
            mostrarToast('Sessão encerrada.');
          }
        }}
        onSincronizarAgora={() => sincronizarEstadoAtualNuvem()}
      />

      <ManualUsuarioModal
        visivel={modalManualVisivel}
        onFechar={() => setModalManualVisivel(false)}
        ehAdmin={ehAdminAtivo}
        nomeLoja={config.nome}
        nomeOperador={membroAtivo.nome}
        permissoes={membroAtivo.permissoes}
      />

      <LeitorCameraModal
        visivel={cameraConfig.visivel}
        onFechar={() => setCameraConfig((c) => ({ ...c, visivel: false }))}
        onCodigoDetectado={cameraConfig.onDetectado}
      />

      {toastMsg && (
        <div
          style={{
            position: 'fixed',
            bottom: '18px',
            right: '18px',
            zIndex: 10099,
            background: '#0f172a',
            color: '#ffffff',
            padding: '10px 16px',
            borderRadius: '10px',
            fontSize: '0.82rem',
            fontWeight: 700,
            boxShadow: '0 10px 25px rgba(0,0,0,0.25)',
          }}
        >
          {toastMsg}
        </div>
      )}
    </>
  );
}
