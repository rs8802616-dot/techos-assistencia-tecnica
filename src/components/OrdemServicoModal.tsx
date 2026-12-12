import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Calculator,
  Camera,
  Check,
  Clock,
  Copy,
  Eye,
  EyeOff,
  History,
  ImagePlus,
  MapPin,
  Package,
  Pencil,
  Plus,
  Search,
  Smartphone,
  Trash2,
  Truck,
  UserPlus,
  Wrench,
  X,
  ZoomIn,
} from 'lucide-react';
import {
  ACESSORIOS_COMUNS_OS,
  CHECKLIST_ITENS_PADRAO,
  Cliente,
  ConfigAssistencia,
  DEFEITOS_RAPIDOS_OS,
  ItemEstoque,
  ItemOrdemServico,
  LAUDOS_RAPIDOS_OS,
  MembroEquipe,
  OrdemServico,
  PrioridadeOS,
  StatusChecklist,
  StatusOrdemServico,
  TIPOS_APARELHO_PADRAO,
  TipoFotoOS,
} from '../types';
import {
  calcularDiasRestantesGarantia,
  calcularTotaisOs,
  formatarMoeda,
  formatarNumeroOs,
  ORDEM_STATUS_OS,
  STATUS_OS_META,
} from '../utils/formatters';
import {
  formatarDataIsoParaBr,
  obterDataHoraBr,
  obterDataLocalISO,
  obterHoraLocalHHMM,
} from '../lib/dateUtils';
import { mascaraCpfCnpj, mascaraTelefone } from '../lib/mascaras';
import { gerarIdLocal } from '../utils/security';
import {
  calcularTamanhoImagemKB,
  comprimirImagemLocal,
  LIMITE_FOTOS_POR_OS,
  PERFIL_FOTO_OS,
} from '../lib/imageCompressor';
import {
  obterFotoCache,
  removerImagemIndexedDB,
  salvarImagemIndexedDB,
} from '../lib/imageIndexedDB';
import { useVoltarHierarquico } from '../hooks/useVoltarHierarquico';
import { PadraoDesbloqueioGrid } from './PadraoDesbloqueioGrid';
import { AssinaturaCanvas } from './AssinaturaCanvas';
import { CalculadoraPrecoReparoModal } from './CalculadoraPrecoReparoModal';

interface OrdemServicoModalProps {
  visivel: boolean;
  osEdicao: OrdemServico | null;
  abaInicial?: AbaOsModal;
  ordensExistentes?: OrdemServico[];
  proximoNumeroOs: number;
  config: ConfigAssistencia;
  clientes: Cliente[];
  estoque: ItemEstoque[];
  equipe: MembroEquipe[];
  operadorAtual: MembroEquipe;
  onFechar: () => void;
  onSalvarClienteRapido: (dados: {
    nome: string;
    telefone: string;
    cpfOuCnpj?: string;
  }) => Cliente;
  onSalvarOs: (osFinal: OrdemServico, deveBaixarPecas: boolean) => void;
  onAbrirImprimir?: (os: OrdemServico) => void;
  podeGerenciarServicos?: boolean;
  onNovoServicoCatalogo?: () => void;
  onEditarServicoCatalogo?: (servico: ItemEstoque) => void;
}

export type AbaOsModal = 'atendimento' | 'checklist' | 'orcamento' | 'historico';

function criarChecklistInicial(): Record<string, StatusChecklist> {
  const mapa: Record<string, StatusChecklist> = {};
  for (const item of CHECKLIST_ITENS_PADRAO) {
    mapa[item.chave] = 'nao_testado';
  }
  return mapa;
}

export const OrdemServicoModal: React.FC<OrdemServicoModalProps> = ({
  visivel,
  osEdicao,
  abaInicial = 'atendimento',
  ordensExistentes = [],
  proximoNumeroOs,
  config,
  clientes,
  estoque,
  equipe,
  operadorAtual,
  onFechar,
  onSalvarClienteRapido,
  onSalvarOs,
  onAbrirImprimir,
  podeGerenciarServicos = false,
  onNovoServicoCatalogo,
  onEditarServicoCatalogo,
}) => {
  const [aba, setAba] = useState<AbaOsModal>('atendimento');

  // Aba 1: Atendimento Rápido (Cliente + Aparelho + Senha/Padrão + Defeito + Previsão)
  const [clienteId, setClienteId] = useState<string>('');
  const [buscaCliente, setBuscaCliente] = useState<string>('');
  const [novoClienteAberto, setNovoClienteAberto] = useState<boolean>(false);
  const [novoNome, setNovoNome] = useState<string>('');
  const [novoTel, setNovoTel] = useState<string>('');
  const [novoCpf, setNovoCpf] = useState<string>('');

  const [tipoAparelho, setTipoAparelho] = useState<string>('Celular / Smartphone');
  const [marca, setMarca] = useState<string>('');
  const [modelo, setModelo] = useState<string>('');
  const [cor, setCor] = useState<string>('');
  const [imeiOuSerie, setImeiOuSerie] = useState<string>('');
  const [senhaDesbloqueio, setSenhaDesbloqueio] = useState<string>('');
  const [padraoDesbloqueio, setPadraoDesbloqueio] = useState<number[]>([]);
  const [mostrarSenha, setMostrarSenha] = useState<boolean>(false);
  const [acessoriosEntregues, setAcessoriosEntregues] = useState<string[]>([]);
  const [observacoesAparelho, setObservacoesAparelho] = useState<string>('');
  const [localizacaoBancada, setLocalizacaoBancada] = useState<string>('');
  const [defeitoRelatado, setDefeitoRelatado] = useState<string>('');
  const [prioridade, setPrioridade] = useState<PrioridadeOS>('normal');
  const [tecnicoId, setTecnicoId] = useState<string>('');
  const [previsaoEntrega, setPrevisaoEntrega] = useState<string>('');
  const [sinalStr, setSinalStr] = useState<string>('0');

  // Aba 2: Checklist, Assinatura & Fotos
  const [checklistEntrada, setChecklistEntrada] = useState<Record<string, StatusChecklist>>(
    criarChecklistInicial
  );
  const [checklistSaida, setChecklistSaida] = useState<Record<string, StatusChecklist>>(
    criarChecklistInicial
  );
  const [abaChecklist, setAbaChecklist] = useState<'entrada' | 'saida'>('entrada');
  const [assinaturaEntradaBase64, setAssinaturaEntradaBase64] = useState<string>('');
  const [fotosIds, setFotosIds] = useState<string[]>([]);
  const [fotosMeta, setFotosMeta] = useState<Record<string, TipoFotoOS>>({});
  const [tipoFotoUpload, setTipoFotoUpload] = useState<TipoFotoOS>('entrada');
  const [fotoZoomSrc, setFotoZoomSrc] = useState<string | null>(null);
  const [avisoFoto, setAvisoFoto] = useState<string>('');
  const fotosNovasSessaoRef = useRef<string[]>([]);
  const fotosRemovidasExistentesRef = useRef<string[]>([]);

  // Aba 3: Diagnóstico, Encomenda & Orçamento
  const [status, setStatus] = useState<StatusOrdemServico>('aguardando_analise');
  const [laudoTecnico, setLaudoTecnico] = useState<string>('');
  const [servicoExecutado, setServicoExecutado] = useState<string>('');
  const [garantiaDias, setGarantiaDias] = useState<number>(config.garantiaPadraoDias || 90);
  const [pecaEncDescricao, setPecaEncDescricao] = useState<string>('');
  const [pecaEncFornecedor, setPecaEncFornecedor] = useState<string>('');
  const [pecaEncPrevisao, setPecaEncPrevisao] = useState<string>('');

  const [itens, setItens] = useState<ItemOrdemServico[]>([]);
  const [buscaItemEstoque, setBuscaItemEstoque] = useState<string>('');
  const [filtroCatalogoOs, setFiltroCatalogoOs] = useState<'servico' | 'peca' | 'acessorio'>('servico');
  const [itemAvulsoTipo, setItemAvulsoTipo] = useState<'servico' | 'peca'>('servico');
  const [itemAvulsoNome, setItemAvulsoNome] = useState<string>('');
  const [itemAvulsoQtd, setItemAvulsoQtd] = useState<string>('1');
  const [itemAvulsoPreco, setItemAvulsoPreco] = useState<string>('');
  const [tipoDesconto, setTipoDesconto] = useState<'valor' | 'percentual'>('valor');
  const [descontoStr, setDescontoStr] = useState<string>('0');
  const [baixarPecasDoEstoque, setBaixarPecasDoEstoque] = useState<boolean>(true);
  const [calculadoraRiscoAberta, setCalculadoraRiscoAberta] = useState<boolean>(false);

  // Aba 4: Histórico
  const [notaHistorico, setNotaHistorico] = useState<string>('');
  const [notasExtras, setNotasExtras] = useState<OrdemServico['historico']>([]);
  const [erroForm, setErroForm] = useState<string>('');

  const handleFecharSeguro = () => {
    const naoSalvas = [...fotosNovasSessaoRef.current];
    fotosNovasSessaoRef.current = [];
    fotosRemovidasExistentesRef.current = [];
    for (const fid of naoSalvas) {
      removerImagemIndexedDB(fid).catch(() => {});
    }
    onFechar();
  };

  useVoltarHierarquico(visivel, () => {
    if (fotoZoomSrc) {
      setFotoZoomSrc(null);
      return;
    }
    handleFecharSeguro();
  });

  useEffect(() => {
    if (!visivel) return;
    setAba(abaInicial || 'atendimento');
    setFiltroCatalogoOs('servico');
    setErroForm('');
    setAvisoFoto('');
    setNovoClienteAberto(false);
    setBuscaCliente('');
    setBuscaItemEstoque('');
    setNotaHistorico('');
    setFotoZoomSrc(null);
    fotosNovasSessaoRef.current = [];
    fotosRemovidasExistentesRef.current = [];

    if (osEdicao) {
      setClienteId(osEdicao.clienteId);
      setTipoAparelho(osEdicao.aparelho.tipo);
      setMarca(osEdicao.aparelho.marca);
      setModelo(osEdicao.aparelho.modelo);
      setCor(osEdicao.aparelho.cor || '');
      setImeiOuSerie(osEdicao.aparelho.imeiOuSerie || '');
      setSenhaDesbloqueio(osEdicao.aparelho.senhaDesbloqueio || '');
      setPadraoDesbloqueio(osEdicao.aparelho.padraoDesbloqueio || []);
      setAcessoriosEntregues(osEdicao.aparelho.acessoriosEntregues || []);
      setObservacoesAparelho(osEdicao.aparelho.observacoesAparelho || '');
      setLocalizacaoBancada(osEdicao.aparelho.localizacaoBancada || '');
      setChecklistEntrada({ ...criarChecklistInicial(), ...osEdicao.checklistEntrada });
      setChecklistSaida(
        osEdicao.checklistSaida
          ? { ...criarChecklistInicial(), ...osEdicao.checklistSaida }
          : criarChecklistInicial()
      );
      setAbaChecklist('entrada');
      setAssinaturaEntradaBase64(osEdicao.assinaturaEntradaBase64 || '');
      setFotosIds(osEdicao.fotosIds || []);
      setFotosMeta(osEdicao.fotosMeta || {});
      setStatus(osEdicao.status);
      setPrioridade(osEdicao.prioridade);
      setDefeitoRelatado(osEdicao.defeitoRelatado);
      setLaudoTecnico(osEdicao.laudoTecnico || '');
      setServicoExecutado(osEdicao.servicoExecutado || '');
      setTecnicoId(osEdicao.tecnicoId || '');
      setPrevisaoEntrega(osEdicao.previsaoEntrega || '');
      setGarantiaDias(osEdicao.garantiaDias ?? config.garantiaPadraoDias);
      setPecaEncDescricao(osEdicao.pecaEncomendada?.descricao || '');
      setPecaEncFornecedor(osEdicao.pecaEncomendada?.fornecedor || '');
      setPecaEncPrevisao(osEdicao.pecaEncomendada?.previsaoChegada || '');
      setItens(osEdicao.itens.map((i) => ({ ...i })));
      setTipoDesconto('valor');
      setDescontoStr(String(osEdicao.desconto || 0));
      setSinalStr(String(osEdicao.sinalPago || 0));
      setBaixarPecasDoEstoque(
        osEdicao.status === 'aprovado' ||
          osEdicao.status === 'em_reparo' ||
          osEdicao.status === 'pronto' ||
          osEdicao.status === 'entregue' ||
          osEdicao.itens.some((i) => i.baixadoEstoque)
      );
      setNotasExtras([]);
    } else {
      setClienteId(clientes[0]?.id || '');
      setTipoAparelho('Celular / Smartphone');
      setMarca('');
      setModelo('');
      setCor('');
      setImeiOuSerie('');
      setSenhaDesbloqueio('');
      setPadraoDesbloqueio([]);
      setAcessoriosEntregues([]);
      setObservacoesAparelho('');
      setLocalizacaoBancada('');
      setChecklistEntrada(criarChecklistInicial());
      setChecklistSaida(criarChecklistInicial());
      setAbaChecklist('entrada');
      setAssinaturaEntradaBase64('');
      setFotosIds([]);
      setFotosMeta({});
      setStatus('aguardando_analise');
      setPrioridade('normal');
      setDefeitoRelatado('');
      setLaudoTecnico('');
      setServicoExecutado('');
      const tecnicoPadrao =
        equipe.find((m) => m.ativo && m.cargo === 'Técnico')?.id || operadorAtual.id;
      setTecnicoId(tecnicoPadrao);
      setPrevisaoEntrega(obterDataLocalISO());
      setGarantiaDias(config.garantiaPadraoDias || 90);
      setPecaEncDescricao('');
      setPecaEncFornecedor('');
      setPecaEncPrevisao('');
      setItens([]);
      setTipoDesconto('valor');
      setDescontoStr('0');
      setSinalStr('0');
      setBaixarPecasDoEstoque(true);
      setNotasExtras([]);
    }
  }, [visivel, osEdicao, abaInicial]);

  const clienteSelecionado = useMemo(
    () => clientes.find((c) => c.id === clienteId) || null,
    [clientes, clienteId]
  );

  const clientesFiltrados = useMemo(() => {
    const t = buscaCliente.trim().toLowerCase();
    if (!t) return clientes.slice(0, 30);
    return clientes.filter(
      (c) =>
        c.nome.toLowerCase().includes(t) ||
        (c.telefone || '').includes(t) ||
        (c.cpfOuCnpj || '').includes(t)
    );
  }, [clientes, buscaCliente]);

  const contagemCatalogoOs = useMemo(() => {
    const ativos = estoque.filter((e) => e.ativo !== false);
    return {
      servico: ativos.filter((e) => e.tipo === 'servico').length,
      peca: ativos.filter((e) => e.tipo === 'peca').length,
      acessorio: ativos.filter((e) => e.tipo === 'acessorio').length,
    };
  }, [estoque]);

  const estoqueFiltrado = useMemo(() => {
    const t = buscaItemEstoque.trim().toLowerCase();
    const base = estoque.filter((e) => e.ativo !== false && e.tipo === filtroCatalogoOs);
    if (!t) return base.slice(0, 30);
    return base
      .filter((e) =>
        [e.codigo, e.nome, e.marca || '', e.modeloCompativel || '', e.categoria]
          .join(' ')
          .toLowerCase()
          .includes(t)
      )
      .slice(0, 35);
  }, [estoque, buscaItemEstoque, filtroCatalogoOs]);

  const totais = useMemo(
    () =>
      calcularTotaisOs(
        itens,
        parseFloat(descontoStr.replace(',', '.')) || 0,
        parseFloat(sinalStr.replace(',', '.')) || 0,
        tipoDesconto
      ),
    [itens, descontoStr, sinalStr, tipoDesconto]
  );

  const totalFotosOsKB = useMemo(() => {
    const soma = fotosIds.reduce((acc, fid) => {
      const src = obterFotoCache(fid);
      return acc + (src ? calcularTamanhoImagemKB(src) : 0);
    }, 0);
    return Math.round(soma * 10) / 10;
  }, [fotosIds]);

  const historicoImei = useMemo(() => {
    const buscaImei = imeiOuSerie.trim().toLowerCase();
    if (buscaImei.length < 5) return [];
    return ordensExistentes
      .filter(
        (o) =>
          o.id !== osEdicao?.id &&
          (o.aparelho.imeiOuSerie || '').trim().toLowerCase() === buscaImei
      )
      .sort((a, b) => b.numero - a.numero);
  }, [imeiOuSerie, ordensExistentes, osEdicao?.id]);

  if (!visivel) return null;

  const numeroExibir = osEdicao ? osEdicao.numero : proximoNumeroOs;

  const handleCriarClienteRapido = () => {
    if (!novoNome.trim()) {
      setErroForm('Informe o nome do cliente para cadastrar.');
      return;
    }
    const criado = onSalvarClienteRapido({
      nome: novoNome.trim(),
      telefone: novoTel.trim(),
      cpfOuCnpj: novoCpf.trim(),
    });
    setClienteId(criado.id);
    setNovoClienteAberto(false);
    setNovoNome('');
    setNovoTel('');
    setNovoCpf('');
    setErroForm('');
  };

  const handleAdicionarItemDoEstoque = (prod: ItemEstoque) => {
    if (!prod.estoqueIlimitado && prod.quantidade <= 0 && !config.permitirVendaSemEstoque) {
      setErroForm(`"${prod.nome}" está com estoque zerado!`);
      return;
    }
    setErroForm('');
    setItens((prev) => {
      const idx = prev.findIndex((i) => i.estoqueItemId === prod.id);
      if (idx >= 0) {
        const copia = [...prev];
        const novaQtd = copia[idx].quantidade + 1;
        copia[idx] = {
          ...copia[idx],
          quantidade: novaQtd,
          subtotal: Number((novaQtd * copia[idx].precoUnitario).toFixed(2)),
        };
        return copia;
      }
      return [
        ...prev,
        {
          id: gerarIdLocal('ios'),
          tipo: prod.tipo === 'servico' ? 'servico' : 'peca',
          estoqueItemId: prod.id,
          codigo: prod.codigo,
          nome: prod.nome,
          quantidade: 1,
          precoCusto: prod.precoCusto || 0,
          precoUnitario: prod.precoVenda || 0,
          subtotal: prod.precoVenda || 0,
          baixadoEstoque: false,
        },
      ];
    });
  };

  const handleAdicionarItemAvulso = () => {
    const nome = itemAvulsoNome.trim();
    const qtd = Math.max(1, parseFloat(itemAvulsoQtd.replace(',', '.')) || 1);
    const preco = Math.max(0, parseFloat(itemAvulsoPreco.replace(',', '.')) || 0);
    if (!nome) {
      setErroForm('Informe a descrição do serviço ou peça avulsa.');
      return;
    }
    setItens((prev) => [
      ...prev,
      {
        id: gerarIdLocal('ios'),
        tipo: itemAvulsoTipo,
        nome,
        quantidade: qtd,
        precoCusto: 0,
        precoUnitario: preco,
        subtotal: Number((qtd * preco).toFixed(2)),
        baixadoEstoque: false,
      },
    ]);
    setItemAvulsoNome('');
    setItemAvulsoQtd('1');
    setItemAvulsoPreco('');
    setErroForm('');
  };

  const handleUploadFotos = async (
    e: React.ChangeEvent<HTMLInputElement>,
    etapaForcada?: TipoFotoOS
  ) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;
    setAvisoFoto('');

    const vagasRestantes = LIMITE_FOTOS_POR_OS - fotosIds.length;
    if (vagasRestantes <= 0) {
      setAvisoFoto(
        `Limite de ${LIMITE_FOTOS_POR_OS} fotos por OS atingido para manter o banco local leve.`
      );
      e.target.value = '';
      return;
    }

    const selecionados = Array.from(files).slice(0, vagasRestantes);
    if (files.length > vagasRestantes) {
      setAvisoFoto(
        `Apenas ${vagasRestantes} foto(s) adicionada(s): limite de ${LIMITE_FOTOS_POR_OS} fotos por OS.`
      );
    }

    const etapaAplicar = etapaForcada || tipoFotoUpload;
    const novas: string[] = [];
    const novasMetas: Record<string, TipoFotoOS> = {};
    for (const file of selecionados) {
      try {
        const comprimida = await comprimirImagemLocal(
          file,
          PERFIL_FOTO_OS.maxDimensao,
          PERFIL_FOTO_OS.qualidade,
          PERFIL_FOTO_OS.maxTamanhoKB
        );
        const fotoId = gerarIdLocal('foto_os');
        await salvarImagemIndexedDB(fotoId, comprimida);
        fotosNovasSessaoRef.current.push(fotoId);
        novas.push(fotoId);
        novasMetas[fotoId] = etapaAplicar;
      } catch {
        // ignora arquivo inválido
      }
    }
    if (novas.length > 0) {
      setFotosIds((prev) => [...prev, ...novas]);
      setFotosMeta((prev) => ({ ...prev, ...novasMetas }));
    }
    e.target.value = '';
  };

  const handleRemoverFoto = (fid: string) => {
    setAvisoFoto('');
    setFotosIds((prev) => prev.filter((x) => x !== fid));
    setFotosMeta((prev) => {
      const next = { ...prev };
      delete next[fid];
      return next;
    });
    if (fotosNovasSessaoRef.current.includes(fid)) {
      fotosNovasSessaoRef.current = fotosNovasSessaoRef.current.filter((x) => x !== fid);
      removerImagemIndexedDB(fid).catch(() => {});
    } else if (!fotosRemovidasExistentesRef.current.includes(fid)) {
      fotosRemovidasExistentesRef.current.push(fid);
    }
  };

  const handleSalvar = (e?: React.FormEvent, imprimirDepois = false) => {
    if (e) e.preventDefault();
    if (!clienteSelecionado) {
      setAba('atendimento');
      setErroForm('Selecione ou cadastre o cliente desta Ordem de Serviço.');
      return;
    }
    if (!modelo.trim() && !marca.trim()) {
      setAba('atendimento');
      setErroForm('Informe ao menos a marca ou modelo do aparelho.');
      return;
    }
    if (!defeitoRelatado.trim()) {
      setAba('atendimento');
      setErroForm('Descreva o defeito relatado pelo cliente.');
      return;
    }

    const tecSelecionado = equipe.find((m) => m.id === tecnicoId);
    const agoraBr = obterDataHoraBr();
    const historicoBase = [...(osEdicao?.historico || []), ...notasExtras];

    if (!osEdicao) {
      historicoBase.push({
        id: gerarIdLocal('ev'),
        dataHora: agoraBr,
        usuario: operadorAtual.nome,
        statusNovo: status,
        descricao: `OS ${formatarNumeroOs(numeroExibir)} aberta (${marca} ${modelo})`,
      });
    } else if (osEdicao.status !== status) {
      historicoBase.push({
        id: gerarIdLocal('ev'),
        dataHora: agoraBr,
        usuario: operadorAtual.nome,
        statusAnterior: osEdicao.status,
        statusNovo: status,
        descricao: `Status alterado de "${STATUS_OS_META[osEdicao.status].label}" para "${STATUS_OS_META[status].label}"`,
      });
    } else {
      historicoBase.push({
        id: gerarIdLocal('ev'),
        dataHora: agoraBr,
        usuario: operadorAtual.nome,
        descricao: 'Dados / orçamento da OS atualizados',
      });
    }

    const statusBaixa =
      baixarPecasDoEstoque &&
      status !== 'sem_conserto' &&
      (status === 'aprovado' ||
        status === 'em_reparo' ||
        status === 'pronto' ||
        status === 'entregue');

    const osFinal: OrdemServico = {
      id: osEdicao?.id || gerarIdLocal('os'),
      numero: numeroExibir,
      status,
      prioridade,
      clienteId: clienteSelecionado.id,
      clienteNome: clienteSelecionado.nome,
      clienteTelefone: clienteSelecionado.telefone,
      clienteCpf: clienteSelecionado.cpfOuCnpj,
      aparelho: {
        tipo: tipoAparelho,
        marca: marca.trim(),
        modelo: modelo.trim(),
        cor: cor.trim(),
        imeiOuSerie: imeiOuSerie.trim(),
        senhaDesbloqueio: senhaDesbloqueio.trim(),
        padraoDesbloqueio: padraoDesbloqueio.length > 0 ? padraoDesbloqueio : undefined,
        acessoriosEntregues,
        observacoesAparelho: observacoesAparelho.trim(),
        localizacaoBancada: localizacaoBancada.trim() || undefined,
      },
      checklistEntrada,
      checklistSaida,
      assinaturaEntradaBase64: assinaturaEntradaBase64 || undefined,
      assinaturaEntregaBase64: osEdicao?.assinaturaEntregaBase64,
      defeitoRelatado: defeitoRelatado.trim(),
      laudoTecnico: laudoTecnico.trim(),
      servicoExecutado: servicoExecutado.trim(),
      tecnicoId: tecSelecionado?.id,
      tecnicoNome: tecSelecionado?.nome,
      pecaEncomendada:
        pecaEncDescricao.trim() || status === 'aguardando_peca'
          ? {
              descricao: pecaEncDescricao.trim() || 'Peça pendente de pedido',
              fornecedor: pecaEncFornecedor.trim() || undefined,
              previsaoChegada: pecaEncPrevisao || undefined,
            }
          : undefined,
      itens,
      desconto: totais.descontoAplicado,
      sinalPago: totais.sinalAplicado,
      valorPecas: totais.valorPecas,
      valorServicos: totais.valorServicos,
      valorTotal: totais.valorTotal,
      valorRestante: totais.valorRestante,
      garantiaDias: Math.max(0, Number(garantiaDias) || 0),
      garantiaAte: osEdicao?.garantiaAte,
      previsaoEntrega: previsaoEntrega || undefined,
      dataAbertura: osEdicao?.dataAbertura || obterDataLocalISO(),
      horaAbertura: osEdicao?.horaAbertura || obterHoraLocalHHMM(),
      timestampAbertura: osEdicao?.timestampAbertura || Date.now(),
      dataConclusao:
        status === 'pronto' && !osEdicao?.dataConclusao
          ? obterDataLocalISO()
          : osEdicao?.dataConclusao,
      dataEntrega: osEdicao?.dataEntrega,
      horaEntrega: osEdicao?.horaEntrega,
      formaPagamento: osEdicao?.formaPagamento,
      vendaIdGerada: osEdicao?.vendaIdGerada,
      pago: osEdicao?.pago || false,
      fotosIds,
      fotosMeta,
      ehRetornoGarantia: osEdicao?.ehRetornoGarantia,
      osOrigemId: osEdicao?.osOrigemId,
      osOrigemNumero: osEdicao?.osOrigemNumero,
      historico: historicoBase,
    };

    fotosNovasSessaoRef.current = [];
    const paraExcluir = [...fotosRemovidasExistentesRef.current];
    fotosRemovidasExistentesRef.current = [];
    for (const fid of paraExcluir) {
      removerImagemIndexedDB(fid).catch(() => {});
    }

    onSalvarOs(osFinal, statusBaixa);
    if (imprimirDepois && onAbrirImprimir) {
      onAbrirImprimir(osFinal);
    }
  };

  const abas: { id: AbaOsModal; label: string; icon: React.ReactNode }[] = [
    { id: 'atendimento', label: '1. Atendimento Rápido', icon: <Smartphone size={14} /> },
    { id: 'checklist', label: `2. Checklist & Fotos (${fotosIds.length})`, icon: <Camera size={14} /> },
    { id: 'orcamento', label: `3. Técnico & Orçamento (${itens.length})`, icon: <Wrench size={14} /> },
    { id: 'historico', label: '4. Histórico', icon: <History size={14} /> },
  ];

  return (
    <div className="modal-overlay" onClick={handleFecharSeguro}>
      <div
        className="bg-white rounded-2xl w-full max-w-4xl max-h-[93vh] flex flex-col overflow-hidden shadow-2xl border border-slate-300"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cabeçalho */}
        <div className="bg-gradient-to-r from-sky-600 to-sky-700 text-white px-4 py-3 flex items-center justify-between gap-3 shrink-0">
          <div className="flex items-center gap-2 flex-wrap">
            <Wrench size={18} />
            <h3 className="font-black text-base m-0">
              {osEdicao
                ? `Ordem de Serviço ${formatarNumeroOs(numeroExibir)}`
                : `Nova Ordem de Serviço ${formatarNumeroOs(numeroExibir)}`}
            </h3>
            <span className="px-2.5 py-0.5 rounded-full bg-white/20 text-xs font-extrabold">
              {STATUS_OS_META[status].label}
            </span>
            {osEdicao?.ehRetornoGarantia && (
              <span className="px-2.5 py-0.5 rounded-full bg-purple-600 text-white text-xs font-extrabold">
                🛡️ Retorno Garantia
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={handleFecharSeguro}
            className="w-8 h-8 rounded-full bg-white/20 hover:bg-white/30 flex items-center justify-center text-white cursor-pointer"
          >
            <X size={17} />
          </button>
        </div>

        {/* Navegação de Abas */}
        <div className="bg-slate-100 border-b border-slate-200 px-3 py-2 flex gap-1.5 overflow-x-auto shrink-0">
          {abas.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setAba(t.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold whitespace-nowrap cursor-pointer transition-colors ${
                aba === t.id
                  ? 'bg-sky-600 text-white shadow-xs'
                  : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-50'
              }`}
            >
              {t.icon}
              <span>{t.label}</span>
            </button>
          ))}
        </div>

        {/* Corpo */}
        <form onSubmit={(e) => handleSalvar(e, false)} className="flex-1 overflow-y-auto p-4 space-y-4">
          {erroForm && (
            <div className="p-2.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-bold">
              {erroForm}
            </div>
          )}

          {aba === 'atendimento' && (
            <div className="space-y-4">
              {/* Bloco Cliente */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2.5">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-xs font-extrabold uppercase tracking-wide text-slate-700">
                    Cliente
                  </span>
                  <button
                    type="button"
                    onClick={() => setNovoClienteAberto((v) => !v)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold cursor-pointer"
                  >
                    <UserPlus size={13} />
                    <span>{novoClienteAberto ? 'Cancelar Novo' : 'Cadastrar Cliente Rápido'}</span>
                  </button>
                </div>

                {novoClienteAberto ? (
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 bg-white p-3 rounded-xl border border-sky-200">
                    <div>
                      <label className="rotulo-campo">Nome Completo *</label>
                      <input
                        className="input-modal"
                        value={novoNome}
                        onChange={(e) => setNovoNome(e.target.value)}
                        placeholder="Ex: Maria da Silva"
                      />
                    </div>
                    <div>
                      <label className="rotulo-campo">WhatsApp / Telefone</label>
                      <input
                        className="input-modal"
                        value={novoTel}
                        onChange={(e) => setNovoTel(mascaraTelefone(e.target.value))}
                        placeholder="(00) 90000-0000"
                      />
                    </div>
                    <div>
                      <label className="rotulo-campo">CPF / CNPJ (opcional)</label>
                      <div className="flex gap-1.5">
                        <input
                          className="input-modal"
                          value={novoCpf}
                          onChange={(e) => setNovoCpf(mascaraCpfCnpj(e.target.value))}
                          placeholder="000.000.000-00"
                        />
                        <button
                          type="button"
                          onClick={handleCriarClienteRapido}
                          className="px-3 rounded-lg bg-emerald-600 text-white text-xs font-bold cursor-pointer shrink-0"
                        >
                          Salvar
                        </button>
                      </div>
                    </div>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    <div>
                      <label className="rotulo-campo">Filtrar Cliente</label>
                      <input
                        className="input-modal"
                        value={buscaCliente}
                        onChange={(e) => setBuscaCliente(e.target.value)}
                        placeholder="Digite nome ou telefone..."
                      />
                    </div>
                    <div>
                      <label className="rotulo-campo">Cliente Selecionado *</label>
                      <select
                        className="input-modal font-bold"
                        value={clienteId}
                        onChange={(e) => setClienteId(e.target.value)}
                      >
                        <option value="">-- Selecione um cliente --</option>
                        {clientesFiltrados.map((c) => (
                          <option key={c.id} value={c.id}>
                            {c.nome} {c.telefone ? `(${c.telefone})` : ''}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                )}
              </div>

              {/* Aparelho + Padrão de Desbloqueio lado a lado */}
              <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
                <div className="md:col-span-8 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="rotulo-campo">Tipo de Equipamento</label>
                    <select
                      className="input-modal"
                      value={tipoAparelho}
                      onChange={(e) => setTipoAparelho(e.target.value)}
                    >
                      {TIPOS_APARELHO_PADRAO.map((tp) => (
                        <option key={tp} value={tp}>
                          {tp}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="rotulo-campo">Marca *</label>
                    <input
                      className="input-modal"
                      value={marca}
                      onChange={(e) => setMarca(e.target.value)}
                      placeholder="Apple, Samsung, Dell..."
                    />
                  </div>
                  <div>
                    <label className="rotulo-campo">Modelo *</label>
                    <input
                      className="input-modal"
                      value={modelo}
                      onChange={(e) => setModelo(e.target.value)}
                      placeholder="iPhone 13, Galaxy A54..."
                    />
                  </div>
                  <div>
                    <label className="rotulo-campo">Cor</label>
                    <input
                      className="input-modal"
                      value={cor}
                      onChange={(e) => setCor(e.target.value)}
                      placeholder="Preto, Prata..."
                    />
                  </div>
                  <div>
                    <label className="rotulo-campo">IMEI / Nº de Série</label>
                    <input
                      className="input-modal font-mono"
                      value={imeiOuSerie}
                      onChange={(e) => setImeiOuSerie(e.target.value)}
                      placeholder="Opcional / Bipar"
                    />
                  </div>
                  <div>
                    <label className="rotulo-campo">Senha Texto / PIN</label>
                    <div className="flex gap-1">
                      <input
                        type={mostrarSenha ? 'text' : 'password'}
                        className="input-modal"
                        value={senhaDesbloqueio}
                        onChange={(e) => setSenhaDesbloqueio(e.target.value)}
                        placeholder="PIN / Senha"
                      />
                      <button
                        type="button"
                        onClick={() => setMostrarSenha((v) => !v)}
                        className="px-2.5 rounded-lg border border-slate-300 bg-slate-50 text-slate-600 cursor-pointer"
                      >
                        {mostrarSenha ? <EyeOff size={15} /> : <Eye size={15} />}
                      </button>
                    </div>
                  </div>
                  <div className="sm:col-span-3">
                    <label className="rotulo-campo flex items-center gap-1">
                      <MapPin size={12} className="text-sky-600" />
                      <span>Gaveta / Bandeja / Localização Física</span>
                    </label>
                    <input
                      className="input-modal"
                      value={localizacaoBancada}
                      onChange={(e) => setLocalizacaoBancada(e.target.value)}
                      placeholder="Ex: Gaveta A2, Bandeja 04, Bancada 1..."
                    />
                  </div>
                  {historicoImei.length > 0 && (() => {
                    const ultimaOs = historicoImei[0];
                    const diasGarantiaRest = calcularDiasRestantesGarantia(
                      ultimaOs.garantiaAte,
                      obterDataLocalISO()
                    );
                    const defeitosPrevios = CHECKLIST_ITENS_PADRAO.filter(
                      (it) => ultimaOs.checklistEntrada?.[it.chave] === 'defeito'
                    ).map((it) => it.label);

                    return (
                      <div className="sm:col-span-3 p-3 rounded-xl bg-indigo-50 border border-indigo-200 text-xs text-indigo-950 space-y-1">
                        <div className="flex flex-wrap items-center justify-between gap-1.5">
                          <div className="font-extrabold flex items-center gap-1.5">
                            <History size={13} className="text-indigo-600" />
                            <span>
                              Passaporte do Aparelho: {historicoImei.length}{' '}
                              {historicoImei.length === 1
                                ? 'passagem anterior'
                                : 'passagens anteriores'}{' '}
                              por este IMEI/Série
                            </span>
                          </div>
                          {diasGarantiaRest !== null && (
                            <span
                              className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                                diasGarantiaRest >= 0
                                  ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                                  : 'bg-slate-200 text-slate-700'
                              }`}
                            >
                              {diasGarantiaRest >= 0
                                ? `🛡️ Garantia Vigente (${diasGarantiaRest}d)`
                                : `Garantia Expirada há ${Math.abs(diasGarantiaRest)}d`}
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-indigo-900">
                          Última OS: <b>{formatarNumeroOs(ultimaOs.numero)}</b> (
                          {formatarDataIsoParaBr(ultimaOs.dataAbertura)}) —{' '}
                          {ultimaOs.servicoExecutado || ultimaOs.defeitoRelatado}
                        </div>
                        {defeitosPrevios.length > 0 && (
                          <div className="text-[11px] font-bold text-amber-900 bg-amber-100/80 border border-amber-300 rounded-lg px-2 py-1">
                            ⚠️ Defeitos já apontados no check-in anterior:{' '}
                            {defeitosPrevios.join(', ')}
                          </div>
                        )}
                      </div>
                    );
                  })()}
                  <div className="sm:col-span-3 space-y-1.5">
                    <label className="rotulo-campo">Defeito Relatado pelo Cliente *</label>
                    <textarea
                      rows={2}
                      className="input-modal"
                      value={defeitoRelatado}
                      onChange={(e) => setDefeitoRelatado(e.target.value)}
                      placeholder="Ex: Tela trincada, não carrega, bateria viciada, não liga..."
                    />
                    <div className="flex flex-wrap gap-1">
                      {DEFEITOS_RAPIDOS_OS.map((df) => (
                        <button
                          key={df}
                          type="button"
                          onClick={() =>
                            setDefeitoRelatado((prev) =>
                              prev.trim() ? `${prev.trim()}; ${df}` : df
                            )
                          }
                          className="px-2 py-0.5 rounded-full bg-slate-100 hover:bg-sky-50 border border-slate-200 hover:border-sky-300 text-[10.5px] font-semibold text-slate-700 cursor-pointer"
                        >
                          + {df}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* Padrão 9 Pontinhos Android */}
                <div className="md:col-span-4 bg-slate-50 border border-slate-200 rounded-xl p-3 flex flex-col items-center">
                  <label className="rotulo-campo text-center mb-1.5">
                    Desenho Padrão (9 Pontos)
                  </label>
                  <PadraoDesbloqueioGrid
                    valor={padraoDesbloqueio}
                    onChange={setPadraoDesbloqueio}
                    tamanho={124}
                  />
                </div>
              </div>

              {/* Fotos do Aparelho em destaque logo após Aparelho/Defeito */}
              <div className="bg-sky-50/40 border border-dashed border-sky-300 rounded-xl p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-extrabold uppercase text-slate-800 inline-flex items-center gap-1.5">
                      <Camera size={14} className="text-sky-600" />
                      <span>Fotos do Aparelho</span>
                    </span>
                    <span className="text-[11px] font-bold text-slate-600">
                      {fotosIds.length}/{LIMITE_FOTOS_POR_OS} • {totalFotosOsKB.toFixed(1)} KB
                    </span>
                    <span className="px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10px] font-bold">
                      ≤ {PERFIL_FOTO_OS.maxTamanhoKB} KB/foto • IndexedDB
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    <select
                      className="px-2 py-1.5 rounded-lg border border-slate-200 text-[11px] font-bold bg-white text-slate-700 outline-none"
                      value={tipoFotoUpload}
                      onChange={(e) => setTipoFotoUpload(e.target.value as TipoFotoOS)}
                    >
                      <option value="entrada">Etapa: Entrada</option>
                      <option value="bancada">Etapa: Bancada</option>
                      <option value="saida">Etapa: Saída</option>
                    </select>
                    <label
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 text-slate-800 text-xs font-bold ${
                        fotosIds.length >= LIMITE_FOTOS_POR_OS
                          ? 'opacity-50 cursor-not-allowed'
                          : 'hover:bg-slate-100 cursor-pointer'
                      }`}
                    >
                      <ImagePlus size={13} className="text-sky-700" />
                      <span>Anexar</span>
                      <input
                        type="file"
                        accept="image/*"
                        multiple
                        disabled={fotosIds.length >= LIMITE_FOTOS_POR_OS}
                        onChange={(e) => handleUploadFotos(e)}
                        className="hidden"
                      />
                    </label>
                    <label
                      className={`inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-white text-xs font-bold ${
                        fotosIds.length >= LIMITE_FOTOS_POR_OS
                          ? 'bg-slate-400 cursor-not-allowed'
                          : 'bg-sky-600 hover:bg-sky-700 cursor-pointer'
                      }`}
                    >
                      <Camera size={13} />
                      <span>Câmera</span>
                      <input
                        type="file"
                        accept="image/*"
                        capture="environment"
                        disabled={fotosIds.length >= LIMITE_FOTOS_POR_OS}
                        onChange={(e) => handleUploadFotos(e)}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>

                <div className="w-full h-1.5 bg-slate-200/80 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-sky-600 transition-all"
                    style={{
                      width: `${Math.min(100, (fotosIds.length / LIMITE_FOTOS_POR_OS) * 100)}%`,
                    }}
                  />
                </div>

                {avisoFoto && (
                  <div className="p-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[11px] font-bold">
                    {avisoFoto}
                  </div>
                )}

                {fotosIds.length === 0 ? (
                  <div className="text-[11px] text-slate-500">
                    Anexe fotos da frente/traseira do aparelho para registrar riscos, tela trincada ou estado físico sem pesar o banco local.
                  </div>
                ) : (
                  <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                    {fotosIds.map((fid) => {
                      const src = obterFotoCache(fid);
                      const etapa = fotosMeta[fid] || 'entrada';
                      const kb = src ? calcularTamanhoImagemKB(src) : 0;
                      return (
                        <div
                          key={fid}
                          className="relative rounded-xl border border-slate-200 bg-white overflow-hidden h-24 flex items-center justify-center group shadow-2xs"
                        >
                          {src ? (
                            <img
                              src={src}
                              alt="Foto aparelho"
                              className="w-full h-full object-cover cursor-pointer"
                              onClick={() => setFotoZoomSrc(src)}
                            />
                          ) : (
                            <span className="text-[10px] text-slate-400">...</span>
                          )}
                          <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-slate-900/75 text-white text-[9px] font-bold uppercase">
                            {etapa}
                          </span>
                          {src && (
                            <span className="absolute bottom-1 left-1 px-1 py-0.5 rounded bg-black/70 text-white text-[9px] font-bold">
                              {kb.toFixed(0)} KB
                            </span>
                          )}
                          {src && (
                            <button
                              type="button"
                              onClick={() => setFotoZoomSrc(src)}
                              className="absolute bottom-1 right-1 w-5 h-5 rounded-full bg-white/90 text-slate-700 flex items-center justify-center cursor-pointer shadow"
                              title="Ampliar foto"
                            >
                              <ZoomIn size={10} />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleRemoverFoto(fid)}
                            className="absolute top-1 right-1 w-5 h-5 rounded-full bg-red-600 text-white flex items-center justify-center cursor-pointer shadow"
                            title="Remover foto"
                          >
                            <Trash2 size={10} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>

              {/* Prioridade, Técnico, Previsão e Sinal em 1 linha */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 bg-slate-50 border border-slate-200 rounded-xl p-3">
                <div>
                  <label className="rotulo-campo">Prioridade</label>
                  <select
                    className="input-modal"
                    value={prioridade}
                    onChange={(e) => setPrioridade(e.target.value as PrioridadeOS)}
                  >
                    <option value="normal">Normal</option>
                    <option value="alta">Alta</option>
                    <option value="urgente">Urgente</option>
                  </select>
                </div>
                <div>
                  <label className="rotulo-campo">Técnico</label>
                  <select
                    className="input-modal"
                    value={tecnicoId}
                    onChange={(e) => setTecnicoId(e.target.value)}
                  >
                    <option value="">-- Sem técnico --</option>
                    {equipe
                      .filter((m) => m.ativo)
                      .map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.nome}
                        </option>
                      ))}
                  </select>
                </div>
                <div>
                  <label className="rotulo-campo">Previsão Entrega</label>
                  <input
                    type="date"
                    className="input-modal"
                    value={previsaoEntrega}
                    onChange={(e) => setPrevisaoEntrega(e.target.value)}
                  />
                </div>
                <div>
                  <label className="rotulo-campo">Sinal Recebido (R$)</label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    className="input-modal font-bold"
                    value={sinalStr}
                    onChange={(e) => setSinalStr(e.target.value)}
                  />
                </div>
              </div>

              <div>
                <label className="rotulo-campo">Acessórios Entregues & Estado Estético</label>
                <div className="flex flex-wrap gap-1.5 mb-2">
                  {ACESSORIOS_COMUNS_OS.map((ac) => {
                    const marcado = acessoriosEntregues.includes(ac);
                    return (
                      <button
                        key={ac}
                        type="button"
                        onClick={() =>
                          setAcessoriosEntregues((prev) =>
                            marcado ? prev.filter((x) => x !== ac) : [...prev, ac]
                          )
                        }
                        className={`px-2.5 py-1 rounded-full text-xs font-bold border cursor-pointer ${
                          marcado
                            ? 'bg-sky-600 text-white border-sky-600'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        {marcado ? '✓ ' : '+ '}
                        {ac}
                      </button>
                    );
                  })}
                </div>
                <input
                  className="input-modal"
                  value={observacoesAparelho}
                  onChange={(e) => setObservacoesAparelho(e.target.value)}
                  placeholder="Obs. físicas: riscos na lateral, tampa traseira descolando, sem gaveta SIM..."
                />
              </div>
            </div>
          )}

          {aba === 'checklist' && (
            <div className="space-y-4">
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2.5">
                  <div className="inline-flex bg-slate-100 p-0.5 rounded-lg border border-slate-200">
                    <button
                      type="button"
                      onClick={() => setAbaChecklist('entrada')}
                      className={`px-3 py-1 rounded-md text-xs font-bold cursor-pointer ${
                        abaChecklist === 'entrada'
                          ? 'bg-white text-sky-700 shadow-2xs'
                          : 'text-slate-600'
                      }`}
                    >
                      Checklist de Entrada
                    </button>
                    <button
                      type="button"
                      onClick={() => setAbaChecklist('saida')}
                      className={`px-3 py-1 rounded-md text-xs font-bold cursor-pointer ${
                        abaChecklist === 'saida'
                          ? 'bg-white text-emerald-700 shadow-2xs'
                          : 'text-slate-600'
                      }`}
                    >
                      Checklist de Saída (Testes Finais)
                    </button>
                  </div>

                  <div className="flex items-center gap-1.5">
                    {abaChecklist === 'saida' && (
                      <button
                        type="button"
                        onClick={() => setChecklistSaida({ ...checklistEntrada })}
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-700 text-xs font-bold cursor-pointer"
                      >
                        <Copy size={12} />
                        <span>Copiar da Entrada</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        const todosOk: Record<string, StatusChecklist> = {};
                        CHECKLIST_ITENS_PADRAO.forEach((it) => {
                          todosOk[it.chave] = 'ok';
                        });
                        if (abaChecklist === 'entrada') {
                          setChecklistEntrada(todosOk);
                        } else {
                          setChecklistSaida(todosOk);
                        }
                      }}
                      className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-300 text-emerald-800 text-xs font-bold cursor-pointer"
                    >
                      Marcar Todos OK
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {CHECKLIST_ITENS_PADRAO.map((item) => {
                    const mapaAtivo = abaChecklist === 'entrada' ? checklistEntrada : checklistSaida;
                    const val = mapaAtivo[item.chave] || 'nao_testado';
                    return (
                      <div
                        key={item.chave}
                        className="flex items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-xl px-3 py-2"
                      >
                        <span className="text-xs font-bold text-slate-800">{item.label}</span>
                        <div className="flex items-center gap-1">
                          {(
                            [
                              { id: 'ok', label: 'OK', cls: 'bg-emerald-600 text-white' },
                              { id: 'defeito', label: 'Defeito', cls: 'bg-red-600 text-white' },
                              { id: 'nao_testado', label: 'N/T', cls: 'bg-slate-600 text-white' },
                            ] as const
                          ).map((op) => (
                            <button
                              key={op.id}
                              type="button"
                              onClick={() => {
                                if (abaChecklist === 'entrada') {
                                  setChecklistEntrada((prev) => ({
                                    ...prev,
                                    [item.chave]: op.id,
                                  }));
                                } else {
                                  setChecklistSaida((prev) => ({
                                    ...prev,
                                    [item.chave]: op.id,
                                  }));
                                }
                              }}
                              className={`px-2 py-1 rounded text-[11px] font-bold cursor-pointer ${
                                val === op.id
                                  ? op.cls
                                  : 'bg-white text-slate-600 border border-slate-300'
                              }`}
                            >
                              {op.label}
                            </button>
                          ))}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Assinatura Digital do Cliente na Entrada */}
              <AssinaturaCanvas
                valor={assinaturaEntradaBase64}
                onChange={setAssinaturaEntradaBase64}
                titulo="Assinatura Digital do Cliente (Entrada / Ciência)"
                altura={110}
              />

              {/* Fotos locais do aparelho com etiqueta Entrada / Bancada / Saída */}
              <div className="border-t border-slate-200 pt-3">
                <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                  <div>
                    <span className="text-xs font-extrabold uppercase text-slate-700">
                      Fotos do Aparelho (Antes / Durante / Depois)
                    </span>
                    <div className="text-[11px] text-slate-500 font-semibold">
                      {fotosIds.length}/{LIMITE_FOTOS_POR_OS} fotos • {totalFotosOsKB.toFixed(1)} KB
                      total (máx. {PERFIL_FOTO_OS.maxTamanhoKB} KB por foto)
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <select
                      className="px-2 py-1.5 rounded-lg border border-slate-300 text-xs font-bold bg-white"
                      value={tipoFotoUpload}
                      onChange={(e) => setTipoFotoUpload(e.target.value as TipoFotoOS)}
                    >
                      <option value="entrada">Etapa: Entrada</option>
                      <option value="bancada">Etapa: Bancada</option>
                      <option value="saida">Etapa: Saída / Pronto</option>
                    </select>
                    <label
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-white text-xs font-bold ${
                        fotosIds.length >= LIMITE_FOTOS_POR_OS
                          ? 'bg-slate-400 cursor-not-allowed'
                          : 'bg-sky-600 hover:bg-sky-700 cursor-pointer'
                      }`}
                    >
                      <ImagePlus size={14} />
                      <span>Adicionar Fotos</span>
                      <input
                        type="file"
                        accept="image/*"
                        multiple
                        disabled={fotosIds.length >= LIMITE_FOTOS_POR_OS}
                        onChange={(e) => handleUploadFotos(e)}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>

                {avisoFoto && (
                  <div className="p-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs font-bold mb-2">
                    {avisoFoto}
                  </div>
                )}

                {fotosIds.length === 0 ? (
                  <div className="p-4 rounded-xl border border-dashed border-slate-300 text-center text-xs text-slate-500">
                    Nenhuma foto anexada nesta OS. Anexe fotos da entrada, placa ou aparelho pronto.
                  </div>
                ) : (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                    {fotosIds.map((fid) => {
                      const src = obterFotoCache(fid);
                      const etapa = fotosMeta[fid] || 'entrada';
                      const kb = src ? calcularTamanhoImagemKB(src) : 0;
                      return (
                        <div
                          key={fid}
                          className="relative rounded-xl border border-slate-200 bg-slate-50 overflow-hidden h-32 flex items-center justify-center group"
                        >
                          {src ? (
                            <img
                              src={src}
                              alt="Foto OS"
                              className="w-full h-full object-cover cursor-pointer"
                              onClick={() => setFotoZoomSrc(src)}
                            />
                          ) : (
                            <span className="text-[11px] text-slate-400">Carregando...</span>
                          )}
                          <span className="absolute top-1 left-1 px-1.5 py-0.5 rounded bg-slate-900/80 text-white text-[10px] font-bold uppercase">
                            {etapa}
                          </span>
                          {src && (
                            <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded bg-black/75 text-white text-[10px] font-bold">
                              {kb.toFixed(1)} KB
                            </span>
                          )}
                          {src && (
                            <button
                              type="button"
                              onClick={() => setFotoZoomSrc(src)}
                              className="absolute bottom-1 left-1 w-6 h-6 rounded-full bg-white/90 text-slate-800 flex items-center justify-center cursor-pointer shadow"
                              title="Ampliar"
                            >
                              <ZoomIn size={12} />
                            </button>
                          )}
                          <button
                            type="button"
                            onClick={() => handleRemoverFoto(fid)}
                            className="absolute top-1 right-1 w-6 h-6 rounded-full bg-red-600 text-white flex items-center justify-center cursor-pointer shadow"
                            title="Remover foto"
                          >
                            <Trash2 size={12} />
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}

          {aba === 'orcamento' && (
            <div className="space-y-4">
              {/* Status, Laudo, Solução, Garantia */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="rotulo-campo">Status da OS</label>
                  <select
                    className="input-modal font-bold"
                    value={status}
                    onChange={(e) => setStatus(e.target.value as StatusOrdemServico)}
                  >
                    {ORDEM_STATUS_OS.map((st) => (
                      <option key={st} value={st}>
                        {STATUS_OS_META[st].label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="rotulo-campo">Garantia do Serviço (Dias)</label>
                  <input
                    type="number"
                    min={0}
                    className="input-modal font-bold"
                    value={garantiaDias}
                    onChange={(e) => setGarantiaDias(Math.max(0, Number(e.target.value) || 0))}
                  />
                </div>
                <div className="flex items-end gap-2">
                  {operadorAtual.permissoes.ver_custo_lucro !== false ? (
                    <div className="w-full p-2 rounded-lg bg-emerald-50 border border-emerald-200 text-xs flex justify-between items-center gap-2">
                      <div>
                        <span className="font-bold text-emerald-800">Lucro Estimado: </span>
                        <b className="text-emerald-900">{formatarMoeda(totais.lucroEstimadoOs)}</b>
                      </div>
                      <button
                        type="button"
                        onClick={() => setCalculadoraRiscoAberta(true)}
                        className="inline-flex items-center gap-1 px-2 py-1 rounded-md bg-indigo-600 hover:bg-indigo-700 text-white text-[11px] font-extrabold cursor-pointer shrink-0"
                        title="Calcular preço seguro somando peça, frete, maquininha, comissão e risco de quebra"
                      >
                        <Calculator size={12} />
                        <span>Calc. Preço</span>
                      </button>
                    </div>
                  ) : (
                    <div className="w-full p-2 rounded-lg bg-slate-100 border border-slate-200 text-xs flex justify-between items-center">
                      <span className="font-bold text-slate-600">Total Orçado:</span>
                      <b className="text-slate-900">{formatarMoeda(totais.valorTotal)}</b>
                    </div>
                  )}
                </div>
              </div>

              {status === 'aguardando_peca' && (
                <div className="bg-orange-50 border border-orange-200 rounded-xl p-3 space-y-2">
                  <div className="text-xs font-extrabold text-orange-900 flex items-center gap-1.5">
                    <Truck size={14} />
                    <span>Rastreio de Peça Encomendada</span>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                    <input
                      className="input-modal"
                      value={pecaEncDescricao}
                      onChange={(e) => setPecaEncDescricao(e.target.value)}
                      placeholder="Qual peça foi pedida? Ex: Tela S23 Ultra"
                    />
                    <input
                      className="input-modal"
                      value={pecaEncFornecedor}
                      onChange={(e) => setPecaEncFornecedor(e.target.value)}
                      placeholder="Fornecedor (Opcional)"
                    />
                    <input
                      type="date"
                      className="input-modal"
                      value={pecaEncPrevisao}
                      onChange={(e) => setPecaEncPrevisao(e.target.value)}
                    />
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <label className="rotulo-campo">Laudo Técnico / Diagnóstico</label>
                  <textarea
                    rows={2}
                    className="input-modal"
                    value={laudoTecnico}
                    onChange={(e) => setLaudoTecnico(e.target.value)}
                    placeholder="O que foi identificado nos testes da bancada..."
                  />
                  <div className="flex flex-wrap gap-1">
                    {LAUDOS_RAPIDOS_OS.map((ld) => (
                      <button
                        key={ld}
                        type="button"
                        onClick={() =>
                          setLaudoTecnico((prev) => (prev.trim() ? `${prev.trim()}. ${ld}` : ld))
                        }
                        className="px-2 py-0.5 rounded-full bg-slate-100 hover:bg-sky-50 border border-slate-200 hover:border-sky-300 text-[10px] font-semibold text-slate-700 cursor-pointer"
                      >
                        + {ld}
                      </button>
                    ))}
                  </div>
                </div>
                <div>
                  <label className="rotulo-campo">Serviço Executado / Solução</label>
                  <textarea
                    rows={2}
                    className="input-modal"
                    value={servicoExecutado}
                    onChange={(e) => setServicoExecutado(e.target.value)}
                    placeholder="Procedimento realizado no reparo..."
                  />
                </div>
              </div>

              {/* Busca separada: Serviços exclusivos da OS vs Peças / Acessórios */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="rotulo-campo flex items-center gap-1.5 mb-0">
                    <Search size={13} />
                    <span>Catálogo da OS (Serviços separados de Peças &amp; Acessórios)</span>
                  </label>
                  {podeGerenciarServicos && filtroCatalogoOs === 'servico' && onNovoServicoCatalogo && (
                    <button
                      type="button"
                      onClick={onNovoServicoCatalogo}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-bold cursor-pointer"
                    >
                      <Plus size={12} />
                      <span>Novo Serviço</span>
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap gap-1.5">
                  {(
                    [
                      { id: 'servico', label: '🛠️ Serviços / Mão de Obra' },
                      { id: 'peca', label: '🔧 Peças de Reposição' },
                      { id: 'acessorio', label: '🔌 Acessórios' },
                    ] as const
                  ).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => setFiltroCatalogoOs(t.id)}
                      className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                        filtroCatalogoOs === t.id
                          ? 'bg-sky-600 text-white'
                          : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                      }`}
                    >
                      {t.label} ({contagemCatalogoOs[t.id]})
                    </button>
                  ))}
                </div>

                <input
                  className="input-modal"
                  value={buscaItemEstoque}
                  onChange={(e) => setBuscaItemEstoque(e.target.value)}
                  placeholder={
                    filtroCatalogoOs === 'servico'
                      ? 'Buscar serviço ou mão de obra...'
                      : filtroCatalogoOs === 'peca'
                        ? 'Buscar peça por nome, código ou modelo compatível...'
                        : 'Buscar acessório por nome ou código...'
                  }
                />
                <div className="max-h-40 overflow-y-auto divide-y divide-slate-200 bg-white rounded-lg border border-slate-200">
                  {estoqueFiltrado.length === 0 ? (
                    <div className="p-3 text-center text-xs text-slate-500">
                      Nenhum item encontrado nesta categoria.
                    </div>
                  ) : (
                    estoqueFiltrado.map((prod) => (
                      <div
                        key={prod.id}
                        className="px-3 py-2 flex items-center justify-between gap-2 hover:bg-sky-50/60"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-900 truncate">
                            {prod.tipo === 'servico' ? '🛠️ ' : prod.tipo === 'peca' ? '🔧 ' : '🔌 '}
                            {prod.nome}{' '}
                            <span className="text-[10px] font-mono text-slate-500">[{prod.codigo}]</span>
                          </div>
                          <div className="text-[11px] text-slate-600">
                            {prod.tipo === 'servico'
                              ? 'Serviço / Mão de Obra'
                              : `Disp.: ${prod.quantidade} un`}
                            {prod.modeloCompativel ? ` • ${prod.modeloCompativel}` : ''}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          <span className="text-xs font-black text-slate-900 mr-1">
                            {formatarMoeda(prod.precoVenda)}
                          </span>
                          {podeGerenciarServicos &&
                            prod.tipo === 'servico' &&
                            onEditarServicoCatalogo && (
                              <button
                                type="button"
                                onClick={() => onEditarServicoCatalogo(prod)}
                                className="p-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-600 cursor-pointer"
                                title="Editar serviço"
                              >
                                <Pencil size={12} />
                              </button>
                            )}
                          <button
                            type="button"
                            onClick={() => handleAdicionarItemDoEstoque(prod)}
                            className="px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold cursor-pointer"
                          >
                            + Incluir
                          </button>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Item Avulso (apenas se autorizado a alterar preço / lançar item avulso) */}
              {operadorAtual.permissoes.alterar_preco !== false && (
                <div className="bg-white border border-slate-200 rounded-xl p-3 space-y-2">
                  <span className="rotulo-campo">Ou Lançar Serviço / Peça Avulsa Manual</span>
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                    <select
                      className="input-modal sm:col-span-3"
                      value={itemAvulsoTipo}
                      onChange={(e) => setItemAvulsoTipo(e.target.value as 'servico' | 'peca')}
                    >
                      <option value="servico">Mão de Obra</option>
                      <option value="peca">Peça Avulsa</option>
                    </select>
                    <input
                      className="input-modal sm:col-span-4"
                      value={itemAvulsoNome}
                      onChange={(e) => setItemAvulsoNome(e.target.value)}
                      placeholder="Ex: Reparo em placa / Limpeza"
                    />
                    <input
                      type="number"
                      min={1}
                      className="input-modal sm:col-span-2"
                      value={itemAvulsoQtd}
                      onChange={(e) => setItemAvulsoQtd(e.target.value)}
                    />
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      className="input-modal sm:col-span-2"
                      value={itemAvulsoPreco}
                      onChange={(e) => setItemAvulsoPreco(e.target.value)}
                      placeholder="R$ Unit"
                    />
                    <button
                      type="button"
                      onClick={handleAdicionarItemAvulso}
                      className="sm:col-span-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold flex items-center justify-center py-2 cursor-pointer"
                    >
                      <Plus size={16} />
                    </button>
                  </div>
                </div>
              )}

              {/* Itens do Orçamento */}
              <div className="border border-slate-200 rounded-xl overflow-hidden">
                <div className="bg-slate-100 px-3 py-2 text-xs font-extrabold text-slate-700 flex flex-wrap items-center justify-between gap-2">
                  <span>Itens do Orçamento / OS</span>
                  <label className="inline-flex items-center gap-1.5 text-[11px] font-bold text-sky-900 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={baixarPecasDoEstoque}
                      onChange={(e) => setBaixarPecasDoEstoque(e.target.checked)}
                    />
                    <span>Reservar/baixar peças do estoque quando aprovada/em bancada</span>
                  </label>
                </div>
                {itens.length === 0 ? (
                  <div className="p-4 text-center text-xs text-slate-500">
                    Nenhuma peça ou serviço adicionado ainda.
                  </div>
                ) : (
                  <div className="divide-y divide-slate-200">
                    {itens.map((it) => (
                      <div
                        key={it.id}
                        className="px-3 py-2 flex flex-wrap items-center justify-between gap-2 bg-white"
                      >
                        <div className="min-w-0 flex-1">
                          <div className="text-xs font-bold text-slate-900">
                            {it.tipo === 'servico' ? '🛠️' : '📦'} {it.nome}
                          </div>
                          {it.baixadoEstoque && (
                            <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 font-bold">
                              ✓ Baixado do estoque
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-2">
                          <input
                            type="number"
                            min={1}
                            className="w-16 px-2 py-1 rounded border border-slate-300 text-xs text-center font-bold"
                            value={it.quantidade}
                            onChange={(e) => {
                              const q = Math.max(1, Number(e.target.value) || 1);
                              setItens((prev) =>
                                prev.map((x) =>
                                  x.id === it.id
                                    ? {
                                        ...x,
                                        quantidade: q,
                                        subtotal: Number((q * x.precoUnitario).toFixed(2)),
                                      }
                                    : x
                                )
                              );
                            }}
                          />
                          <input
                            type="number"
                            step="0.01"
                            min={0}
                            disabled={operadorAtual.permissoes.alterar_preco === false}
                            title={
                              operadorAtual.permissoes.alterar_preco === false
                                ? 'Permissão de alterar preço bloqueada pelo Administrador'
                                : 'Preço unitário'
                            }
                            className="w-24 px-2 py-1 rounded border border-slate-300 text-xs text-right font-bold disabled:bg-slate-100 disabled:text-slate-500"
                            value={it.precoUnitario}
                            onChange={(e) => {
                              const p = Math.max(0, Number(e.target.value) || 0);
                              setItens((prev) =>
                                prev.map((x) =>
                                  x.id === it.id
                                    ? {
                                        ...x,
                                        precoUnitario: p,
                                        subtotal: Number((x.quantidade * p).toFixed(2)),
                                      }
                                    : x
                                )
                              );
                            }}
                          />
                          <span className="w-22 text-right text-xs font-black text-slate-900">
                            {formatarMoeda(it.subtotal)}
                          </span>
                          <button
                            type="button"
                            onClick={() => setItens((prev) => prev.filter((x) => x.id !== it.id))}
                            className="p-1.5 rounded-lg bg-red-50 text-red-600 hover:bg-red-100 cursor-pointer"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Desconto R$ / % e Resumo */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 bg-slate-50 border border-slate-200 rounded-xl p-3">
                <div>
                  <label className="rotulo-campo">Desconto</label>
                  <div className="flex gap-1">
                    <select
                      value={tipoDesconto}
                      disabled={operadorAtual.permissoes.dar_desconto === false}
                      onChange={(e) => setTipoDesconto(e.target.value as 'valor' | 'percentual')}
                      className="px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold disabled:bg-slate-100"
                    >
                      <option value="valor">R$</option>
                      <option value="percentual">%</option>
                    </select>
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      disabled={operadorAtual.permissoes.dar_desconto === false}
                      title={
                        operadorAtual.permissoes.dar_desconto === false
                          ? 'Concessão de desconto bloqueada pelo Administrador'
                          : 'Valor do desconto'
                      }
                      className="input-modal font-bold disabled:bg-slate-100"
                      value={descontoStr}
                      onChange={(e) => setDescontoStr(e.target.value)}
                    />
                  </div>
                </div>
                <div>
                  <label className="rotulo-campo">Sinal / Adiantamento (R$)</label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    className="input-modal font-bold"
                    value={sinalStr}
                    onChange={(e) => setSinalStr(e.target.value)}
                  />
                </div>
                <div className="flex flex-col justify-center items-end text-right">
                  <div className="text-[11px] text-slate-600">
                    Peças: <b>{formatarMoeda(totais.valorPecas)}</b> • Serviços:{' '}
                    <b>{formatarMoeda(totais.valorServicos)}</b>
                  </div>
                  <div className="text-base font-black text-slate-900">
                    Total: {formatarMoeda(totais.valorTotal)}
                  </div>
                  <div className="text-xs font-extrabold text-emerald-700">
                    Restante a Receber: {formatarMoeda(totais.valorRestante)}
                  </div>
                </div>
              </div>
            </div>
          )}

          {aba === 'historico' && (
            <div className="space-y-3">
              <div className="flex gap-2">
                <input
                  className="input-modal"
                  value={notaHistorico}
                  onChange={(e) => setNotaHistorico(e.target.value)}
                  placeholder="Adicionar anotação de bancada ou contato com cliente..."
                />
                <button
                  type="button"
                  onClick={() => {
                    if (!notaHistorico.trim()) return;
                    setNotasExtras((prev) => [
                      ...prev,
                      {
                        id: gerarIdLocal('ev'),
                        dataHora: obterDataHoraBr(),
                        usuario: operadorAtual.nome,
                        descricao: notaHistorico.trim(),
                      },
                    ]);
                    setNotaHistorico('');
                  }}
                  className="px-3.5 py-2 rounded-lg bg-sky-600 text-white text-xs font-bold cursor-pointer shrink-0"
                >
                  Adicionar Nota
                </button>
              </div>

              <div className="os-timeline mt-2">
                {[...(osEdicao?.historico || []), ...notasExtras].length === 0 ? (
                  <p className="text-xs text-slate-500">
                    Os eventos serão registrados automaticamente ao salvar esta OS.
                  </p>
                ) : (
                  [...(osEdicao?.historico || []), ...notasExtras]
                    .slice()
                    .reverse()
                    .map((ev) => (
                      <div key={ev.id} className="bg-slate-50 border border-slate-200 rounded-xl p-2.5">
                        <div className="flex items-center justify-between text-[11px] text-slate-500 font-semibold">
                          <span>{ev.usuario}</span>
                          <span className="inline-flex items-center gap-1">
                            <Clock size={11} />
                            {ev.dataHora}
                          </span>
                        </div>
                        <div className="text-xs font-bold text-slate-800 mt-1">{ev.descricao}</div>
                      </div>
                    ))
                )}
              </div>
            </div>
          )}
        </form>

        {/* Rodapé */}
        <div className="bg-slate-50 border-t border-slate-200 px-4 py-3 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="text-xs font-bold text-slate-700">
            Total OS: <span className="text-slate-900 font-black">{formatarMoeda(totais.valorTotal)}</span>
            {totais.sinalAplicado > 0 && (
              <span className="ml-2 text-amber-700">
                (Restante: {formatarMoeda(totais.valorRestante)})
              </span>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" onClick={handleFecharSeguro} className="btn-cancelar px-4">
              Cancelar
            </button>
            {onAbrirImprimir && (
              <button
                type="button"
                onClick={() => handleSalvar(undefined, true)}
                className="px-3.5 py-2.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold cursor-pointer"
              >
                Salvar e Imprimir
              </button>
            )}
            <button
              type="button"
              onClick={() => handleSalvar(undefined, false)}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer shadow-xs"
            >
              <Check size={15} />
              <span>Salvar Ordem de Serviço</span>
            </button>
          </div>
        </div>
      </div>

      {/* Calculadora Inteligente de Precificação com Risco de Bancada */}
      <CalculadoraPrecoReparoModal
        visivel={calculadoraRiscoAberta}
        custoInicial={
          itens
            .filter((i) => i.tipo === 'peca')
            .reduce((acc, i) => acc + (i.precoCusto || 0) * i.quantidade, 0) || 120
        }
        nomeSugeridoInicial={`Mão de Obra — ${marca} ${modelo}`.trim()}
        comissaoPadraoTecnico={
          equipe.find((m) => m.id === tecnicoId)?.comissaoPercentual ?? 15
        }
        onFechar={() => setCalculadoraRiscoAberta(false)}
        onAplicarNaOs={({ nomeServico, maoDeObraSugerida }) => {
          setItens((prev) => [
            ...prev,
            {
              id: gerarIdLocal('ios'),
              tipo: 'servico',
              nome: nomeServico,
              quantidade: 1,
              precoCusto: 0,
              precoUnitario: maoDeObraSugerida,
              subtotal: maoDeObraSugerida,
              baixadoEstoque: false,
            },
          ]);
        }}
      />

      {/* Lightbox Zoom Foto */}
      {fotoZoomSrc && (
        <div
          className="fixed inset-0 z-[10050] bg-black/85 flex items-center justify-center p-4"
          onClick={() => setFotoZoomSrc(null)}
        >
          <img
            src={fotoZoomSrc}
            alt="Foto ampliada"
            className="max-w-full max-h-[90vh] rounded-xl shadow-2xl"
          />
        </div>
      )}
    </div>
  );
};
