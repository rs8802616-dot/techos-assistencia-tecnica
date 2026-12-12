import React, { useEffect, useMemo, useState } from 'react';
import {
  ArrowRight,
  Check,
  CheckCircle2,
  ClipboardList,
  MessageCircle,
  Pencil,
  Plus,
  Search,
  Smartphone,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import {
  Cliente,
  ConfigAssistencia,
  DEFEITOS_RAPIDOS_OS,
  ItemEstoque,
  ItemOrdemServico,
  OrcamentoRapido,
  StatusOrcamentoRapido,
  TIPOS_APARELHO_PADRAO,
} from '../types';
import {
  calcularTotaisOs,
  formatarMoeda,
  formatarNumeroOrcamento,
  formatarNumeroOs,
  gerarLinkWhatsApp,
  montarMensagemOrcamentoRapidoWhatsApp,
} from '../utils/formatters';
import {
  adicionarDiasIso,
  formatarDataIsoParaBr,
  obterDataLocalISO,
  obterHoraLocalHHMM,
} from '../lib/dateUtils';
import { gerarIdLocal } from '../utils/security';
import { useVoltarHierarquico } from '../hooks/useVoltarHierarquico';

interface OrcamentosViewProps {
  orcamentos: OrcamentoRapido[];
  clientes: Cliente[];
  estoque: ItemEstoque[];
  config: ConfigAssistencia;
  buscaExterna: string;
  onSalvarOrcamento: (orc: OrcamentoRapido) => void;
  onExcluirOrcamento: (id: string) => void;
  onConverterEmOs: (orc: OrcamentoRapido) => void;
}

const STATUS_ORC_META: Record<
  StatusOrcamentoRapido,
  { label: string; bg: string; cor: string; borda: string }
> = {
  aberto: { label: 'Em Aberto', bg: '#fef3c7', cor: '#92400e', borda: '#fcd34d' },
  aprovado: { label: 'Aprovado', bg: '#dcfce7', cor: '#166534', borda: '#86efac' },
  convertido: { label: 'Virou OS', bg: '#e0f2fe', cor: '#0369a1', borda: '#7dd3fc' },
  recusado: { label: 'Recusado', bg: '#fee2e2', cor: '#991b1b', borda: '#fca5a5' },
};

export const OrcamentosView: React.FC<OrcamentosViewProps> = ({
  orcamentos,
  clientes,
  estoque,
  config,
  buscaExterna,
  onSalvarOrcamento,
  onExcluirOrcamento,
  onConverterEmOs,
}) => {
  const [filtroStatus, setFiltroStatus] = useState<'todos' | StatusOrcamentoRapido>('todos');
  const [modalAberto, setModalAberto] = useState(false);
  const [orcEdicao, setOrcEdicao] = useState<OrcamentoRapido | null>(null);
  const hoje = obterDataLocalISO();

  const resumo = useMemo(() => {
    const abertos = orcamentos.filter((o) => o.status === 'aberto');
    const aprovados = orcamentos.filter((o) => o.status === 'aprovado');
    const convertidos = orcamentos.filter((o) => o.status === 'convertido');
    const valorAberto = abertos.reduce((acc, o) => acc + o.valorTotal, 0);
    return {
      abertos: abertos.length,
      aprovados: aprovados.length,
      convertidos: convertidos.length,
      valorAberto,
    };
  }, [orcamentos]);

  const listaFiltrada = useMemo(() => {
    const t = buscaExterna.trim().toLowerCase();
    return [...orcamentos]
      .filter((o) => {
        if (filtroStatus !== 'todos' && o.status !== filtroStatus) return false;
        if (!t) return true;
        return [
          formatarNumeroOrcamento(o.numero),
          o.clienteNome,
          o.clienteTelefone,
          o.aparelho.marca,
          o.aparelho.modelo,
          o.defeitoRelatado,
        ]
          .join(' ')
          .toLowerCase()
          .includes(t);
      })
      .sort((a, b) => b.numero - a.numero);
  }, [orcamentos, filtroStatus, buscaExterna]);

  return (
    <div className="space-y-4">
      {/* KPIs */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-2.5">
        <div className="card-kpi-item">
          <div className="card-kpi-titulo">Em Aberto</div>
          <div className="card-kpi-valor text-amber-600">{resumo.abertos}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Aguardando aprovação</div>
        </div>
        <div className="card-kpi-item">
          <div className="card-kpi-titulo">Aprovados</div>
          <div className="card-kpi-valor text-emerald-700">{resumo.aprovados}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Prontos p/ virar OS</div>
        </div>
        <div className="card-kpi-item">
          <div className="card-kpi-titulo">Convertidos em OS</div>
          <div className="card-kpi-valor text-sky-700">{resumo.convertidos}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Enviados à bancada</div>
        </div>
        <div className="card-kpi-item">
          <div className="card-kpi-titulo">Valor em Negociação</div>
          <div className="card-kpi-valor text-slate-900">{formatarMoeda(resumo.valorAberto)}</div>
          <div className="text-[11px] text-slate-500 mt-0.5">Total dos abertos</div>
        </div>
      </div>

      {/* Filtros + Botão */}
      <div className="bg-white border border-slate-200 rounded-xl px-3.5 py-2.5 flex flex-wrap items-center justify-between gap-2 shadow-2xs">
        <div className="flex flex-wrap items-center gap-1.5">
          {(
            [
              { id: 'todos', label: `Todos (${orcamentos.length})` },
              { id: 'aberto', label: `Abertos (${resumo.abertos})` },
              { id: 'convertido', label: `Convertidos (${resumo.convertidos})` },
              {
                id: 'recusado',
                label: `Recusados (${orcamentos.filter((o) => o.status === 'recusado').length})`,
              },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setFiltroStatus(tab.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                filtroStatus === tab.id
                  ? 'bg-sky-600 text-white'
                  : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => {
            setOrcEdicao(null);
            setModalAberto(true);
          }}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-extrabold cursor-pointer shadow-xs"
        >
          <Plus size={14} strokeWidth={2.5} />
          <span>Novo Orçamento</span>
        </button>
      </div>

      {/* Lista de Orçamentos */}
      {listaFiltrada.length === 0 ? (
        <div className="vazio">
          Nenhum orçamento rápido encontrado. Clique em <b>Novo Orçamento</b> para passar valores sem abrir OS antes da aprovação.
        </div>
      ) : (
        <div className="grid grid-cols-1 xl:grid-cols-2 gap-3.5">
          {listaFiltrada.map((orc) => {
            const meta = STATUS_ORC_META[orc.status];
            const vencido = orc.status === 'aberto' && orc.validoAte < hoje;
            const linkWhats = gerarLinkWhatsApp(
              orc.clienteTelefone,
              montarMensagemOrcamentoRapidoWhatsApp(orc, config)
            );

            return (
              <div
                key={orc.id}
                className="os-card flex flex-col justify-between"
                style={{ borderTop: `3px solid ${meta.cor}` }}
              >
                <div>
                  <div className="px-3.5 py-2.5 bg-white border-b border-slate-100 flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="font-black text-sm text-slate-900">
                        {formatarNumeroOrcamento(orc.numero)}
                      </span>
                      <span
                        style={{
                          background: meta.bg,
                          color: meta.cor,
                          border: `1px solid ${meta.borda}`,
                        }}
                        className="os-status-pill"
                      >
                        {orc.status === 'convertido' && orc.osConvertidaNumero
                          ? `Virou ${formatarNumeroOs(orc.osConvertidaNumero)}`
                          : meta.label}
                      </span>
                      {vencido && (
                        <span className="px-2 py-0.5 rounded-full bg-rose-600 text-white text-[10px] font-extrabold">
                          Vencido
                        </span>
                      )}
                    </div>
                    <span className="text-[11px] font-semibold text-slate-500">
                      Validade: {formatarDataIsoParaBr(orc.validoAte)}
                    </span>
                  </div>

                  <div className="p-3.5 space-y-2.5">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-extrabold text-slate-900 text-sm truncate">
                          {orc.clienteNome}
                        </div>
                        <div className="text-xs text-slate-500">
                          {orc.clienteTelefone || 'Sem telefone'}
                        </div>
                      </div>
                      <div className="text-right shrink-0">
                        <div className="text-base font-black text-slate-900">
                          {formatarMoeda(orc.valorTotal)}
                        </div>
                        <div className="text-[10.5px] font-semibold text-slate-500">
                          Garantia: {orc.garantiaDias}d
                        </div>
                      </div>
                    </div>

                    <div className="bg-slate-50/90 border border-slate-200/70 rounded-xl p-2.5 space-y-1 text-xs">
                      <div className="font-bold text-slate-800 inline-flex items-center gap-1.5">
                        <Smartphone size={13} className="text-slate-500" />
                        <span>
                          {orc.aparelho.tipo} — {orc.aparelho.marca} {orc.aparelho.modelo}
                        </span>
                      </div>
                      {orc.defeitoRelatado && (
                        <div className="text-slate-600">
                          <b>Relato:</b> {orc.defeitoRelatado}
                        </div>
                      )}
                      {orc.itens.length > 0 && (
                        <div className="text-[11px] text-slate-500 pt-1">
                          {orc.itens.map((i) => `${i.quantidade}x ${i.nome}`).join(' • ')}
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                <div className="px-3.5 py-2 bg-slate-50/70 border-t border-slate-100 flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => {
                        setOrcEdicao(orc);
                        setModalAberto(true);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-bold cursor-pointer"
                    >
                      <Pencil size={12} />
                      <span>Editar</span>
                    </button>

                    {linkWhats && (
                      <a
                        href={linkWhats}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 border border-emerald-200 hover:bg-emerald-100 text-emerald-700 text-xs font-bold no-underline"
                      >
                        <MessageCircle size={13} />
                        <span>WhatsApp</span>
                      </a>
                    )}

                    {orc.status !== 'convertido' && (
                      <button
                        type="button"
                        onClick={() =>
                          onSalvarOrcamento({
                            ...orc,
                            status: orc.status === 'recusado' ? 'aberto' : 'recusado',
                          })
                        }
                        className="p-1.5 rounded-lg bg-white border border-slate-200 hover:bg-slate-100 text-slate-600 cursor-pointer"
                        title={
                          orc.status === 'recusado'
                            ? 'Reabrir orçamento'
                            : 'Marcar como recusado'
                        }
                      >
                        {orc.status === 'recusado' ? (
                          <CheckCircle2 size={14} className="text-sky-600" />
                        ) : (
                          <XCircle size={14} className="text-amber-600" />
                        )}
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() => {
                        if (
                          window.confirm(
                            `Excluir o orçamento ${formatarNumeroOrcamento(orc.numero)}?`
                          )
                        ) {
                          onExcluirOrcamento(orc.id);
                        }
                      }}
                      className="p-1.5 rounded-lg bg-rose-50 border border-rose-200 hover:bg-rose-100 text-rose-600 cursor-pointer"
                      title="Excluir orçamento"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>

                  {orc.status !== 'convertido' && (
                    <button
                      type="button"
                      onClick={() => onConverterEmOs(orc)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer shadow-xs"
                    >
                      <span>Aprovar & Virar OS</span>
                      <ArrowRight size={13} />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      <OrcamentoFormModal
        visivel={modalAberto}
        orcEdicao={orcEdicao}
        proximoNumero={config.proximoNumeroOrcamento || 1}
        clientes={clientes}
        estoque={estoque}
        config={config}
        onFechar={() => {
          setModalAberto(false);
          setOrcEdicao(null);
        }}
        onSalvar={(orc) => {
          onSalvarOrcamento(orc);
          setModalAberto(false);
          setOrcEdicao(null);
        }}
      />
    </div>
  );
};

interface OrcamentoFormModalProps {
  visivel: boolean;
  orcEdicao: OrcamentoRapido | null;
  proximoNumero: number;
  clientes: Cliente[];
  estoque: ItemEstoque[];
  config: ConfigAssistencia;
  onFechar: () => void;
  onSalvar: (orc: OrcamentoRapido) => void;
}

const OrcamentoFormModal: React.FC<OrcamentoFormModalProps> = ({
  visivel,
  orcEdicao,
  proximoNumero,
  clientes,
  estoque,
  config,
  onFechar,
  onSalvar,
}) => {
  const [clienteId, setClienteId] = useState('');
  const [clienteNome, setClienteNome] = useState('');
  const [clienteTelefone, setClienteTelefone] = useState('');
  const [tipoAparelho, setTipoAparelho] = useState('Celular / Smartphone');
  const [marca, setMarca] = useState('');
  const [modelo, setModelo] = useState('');
  const [defeitoRelatado, setDefeitoRelatado] = useState('');
  const [observacoes, setObservacoes] = useState('');
  const [itens, setItens] = useState<ItemOrdemServico[]>([]);
  const [descontoStr, setDescontoStr] = useState('0');
  const [garantiaDias, setGarantiaDias] = useState<number>(config.garantiaPadraoDias || 90);
  const [validadeDias, setValidadeDias] = useState<number>(7);
  const [buscaItem, setBuscaItem] = useState('');
  const [filtroTipoOrc, setFiltroTipoOrc] = useState<'servico' | 'peca' | 'acessorio'>('servico');
  const [avulsoTipo, setAvulsoTipo] = useState<'servico' | 'peca'>('servico');
  const [avulsoNome, setAvulsoNome] = useState('');
  const [avulsoQtd, setAvulsoQtd] = useState('1');
  const [avulsoPreco, setAvulsoPreco] = useState('');
  const [erro, setErro] = useState('');

  useVoltarHierarquico(visivel, onFechar);

  useEffect(() => {
    if (!visivel) return;
    setErro('');
    setBuscaItem('');
    setFiltroTipoOrc('servico');
    setAvulsoNome('');
    setAvulsoQtd('1');
    setAvulsoPreco('');

    if (orcEdicao) {
      setClienteId(orcEdicao.clienteId || '');
      setClienteNome(orcEdicao.clienteNome);
      setClienteTelefone(orcEdicao.clienteTelefone);
      setTipoAparelho(orcEdicao.aparelho.tipo);
      setMarca(orcEdicao.aparelho.marca);
      setModelo(orcEdicao.aparelho.modelo);
      setDefeitoRelatado(orcEdicao.defeitoRelatado);
      setObservacoes(orcEdicao.observacoes || '');
      setItens(orcEdicao.itens.map((i) => ({ ...i })));
      setDescontoStr(String(orcEdicao.desconto || 0));
      setGarantiaDias(orcEdicao.garantiaDias ?? config.garantiaPadraoDias ?? 90);
      setValidadeDias(orcEdicao.validadeDias ?? 7);
    } else {
      setClienteId('');
      setClienteNome('');
      setClienteTelefone('');
      setTipoAparelho('Celular / Smartphone');
      setMarca('');
      setModelo('');
      setDefeitoRelatado('');
      setObservacoes('');
      setItens([]);
      setDescontoStr('0');
      setGarantiaDias(config.garantiaPadraoDias || 90);
      setValidadeDias(7);
    }
  }, [visivel, orcEdicao, config.garantiaPadraoDias]);

  const contagemTiposOrc = useMemo(() => {
    const ativos = estoque.filter((e) => e.ativo !== false);
    return {
      servico: ativos.filter((e) => e.tipo === 'servico').length,
      peca: ativos.filter((e) => e.tipo === 'peca').length,
      acessorio: ativos.filter((e) => e.tipo === 'acessorio').length,
    };
  }, [estoque]);

  const estoqueFiltrado = useMemo(() => {
    const t = buscaItem.trim().toLowerCase();
    const base = estoque.filter((e) => e.ativo !== false && e.tipo === filtroTipoOrc);
    if (!t) return base.slice(0, 25);
    return base
      .filter((e) =>
        [e.codigo, e.nome, e.marca || '', e.modeloCompativel || '', e.categoria]
          .join(' ')
          .toLowerCase()
          .includes(t)
      )
      .slice(0, 30);
  }, [estoque, buscaItem, filtroTipoOrc]);

  const totais = useMemo(
    () => calcularTotaisOs(itens, parseFloat(descontoStr.replace(',', '.')) || 0, 0, 'valor'),
    [itens, descontoStr]
  );

  if (!visivel) return null;

  const numeroExibir = orcEdicao ? orcEdicao.numero : proximoNumero;

  const handleSelecionarCliente = (id: string) => {
    setClienteId(id);
    const achado = clientes.find((c) => c.id === id);
    if (achado) {
      setClienteNome(achado.nome);
      setClienteTelefone(achado.telefone || '');
    }
  };

  const handleAddEstoque = (prod: ItemEstoque) => {
    setItens((prev) => {
      const idx = prev.findIndex((i) => i.estoqueItemId === prod.id);
      if (idx >= 0) {
        const copia = [...prev];
        const q = copia[idx].quantidade + 1;
        copia[idx] = {
          ...copia[idx],
          quantidade: q,
          subtotal: Number((q * copia[idx].precoUnitario).toFixed(2)),
        };
        return copia;
      }
      return [
        ...prev,
        {
          id: gerarIdLocal('iorc'),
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

  const handleAddAvulso = () => {
    if (!avulsoNome.trim()) {
      setErro('Informe o nome do serviço ou peça avulsa.');
      return;
    }
    const q = Math.max(1, parseFloat(avulsoQtd.replace(',', '.')) || 1);
    const p = Math.max(0, parseFloat(avulsoPreco.replace(',', '.')) || 0);
    setItens((prev) => [
      ...prev,
      {
        id: gerarIdLocal('iorc'),
        tipo: avulsoTipo,
        nome: avulsoNome.trim(),
        quantidade: q,
        precoCusto: 0,
        precoUnitario: p,
        subtotal: Number((q * p).toFixed(2)),
        baixadoEstoque: false,
      },
    ]);
    setAvulsoNome('');
    setAvulsoQtd('1');
    setAvulsoPreco('');
    setErro('');
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!clienteNome.trim()) {
      setErro('Informe o nome do cliente para o orçamento.');
      return;
    }
    if (!marca.trim() && !modelo.trim()) {
      setErro('Informe a marca ou modelo do aparelho.');
      return;
    }
    if (itens.length === 0 && !defeitoRelatado.trim()) {
      setErro('Descreva o defeito ou adicione pelo menos um item ao orçamento.');
      return;
    }

    const hojeIso = obterDataLocalISO();
    const valDias = Math.max(1, Math.round(Number(validadeDias) || 7));
    const dataCriacao = orcEdicao?.dataCriacao || hojeIso;

    const orcFinal: OrcamentoRapido = {
      id: orcEdicao?.id || gerarIdLocal('orc'),
      numero: numeroExibir,
      status: orcEdicao?.status || 'aberto',
      clienteId: clienteId || undefined,
      clienteNome: clienteNome.trim(),
      clienteTelefone: clienteTelefone.trim(),
      aparelho: {
        tipo: tipoAparelho,
        marca: marca.trim(),
        modelo: modelo.trim(),
      },
      defeitoRelatado: defeitoRelatado.trim(),
      observacoes: observacoes.trim() || undefined,
      itens,
      desconto: totais.descontoAplicado,
      valorTotal: totais.valorTotal,
      garantiaDias: Math.max(0, Number(garantiaDias) || 0),
      validadeDias: valDias,
      validoAte: adicionarDiasIso(dataCriacao, valDias),
      dataCriacao,
      horaCriacao: orcEdicao?.horaCriacao || obterHoraLocalHHMM(),
      osConvertidaId: orcEdicao?.osConvertidaId,
      osConvertidaNumero: orcEdicao?.osConvertidaNumero,
    };

    onSalvar(orcFinal);
  };

  return (
    <div className="modal-overlay" onClick={onFechar}>
      <div
        className="bg-white rounded-2xl w-full max-w-3xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl border border-slate-300"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-slate-900 text-white px-4 py-3 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2">
            <ClipboardList size={18} className="text-sky-400" />
            <h3 className="font-black text-base m-0">
              {orcEdicao
                ? `Editar Orçamento ${formatarNumeroOrcamento(numeroExibir)}`
                : `Novo Orçamento Rápido ${formatarNumeroOrcamento(numeroExibir)}`}
            </h3>
          </div>
          <button
            type="button"
            onClick={onFechar}
            className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 flex items-center justify-center text-white cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex-1 overflow-y-auto p-4 space-y-3.5">
          {erro && (
            <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold">
              {erro}
            </div>
          )}

          {/* Cliente */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 bg-slate-50 border border-slate-200 rounded-xl p-3">
            <div>
              <label className="rotulo-campo">Cliente Cadastrado (Opcional)</label>
              <select
                className="input-modal"
                value={clienteId}
                onChange={(e) => handleSelecionarCliente(e.target.value)}
              >
                <option value="">-- Avulso / Digitar --</option>
                {clientes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.nome}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="rotulo-campo">Nome do Cliente *</label>
              <input
                className="input-modal font-bold"
                value={clienteNome}
                onChange={(e) => setClienteNome(e.target.value)}
                placeholder="Nome para orçamento"
              />
            </div>
            <div>
              <label className="rotulo-campo">WhatsApp / Telefone</label>
              <input
                className="input-modal"
                value={clienteTelefone}
                onChange={(e) => setClienteTelefone(e.target.value)}
                placeholder="(00) 90000-0000"
              />
            </div>
          </div>

          {/* Aparelho */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div>
              <label className="rotulo-campo">Tipo de Equipamento</label>
              <select
                className="input-modal"
                value={tipoAparelho}
                onChange={(e) => setTipoAparelho(e.target.value)}
              >
                {TIPOS_APARELHO_PADRAO.map((t) => (
                  <option key={t} value={t}>
                    {t}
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
          </div>

          {/* Defeito + Chips */}
          <div className="space-y-1.5">
            <label className="rotulo-campo">Defeito / Necessidade Relatada</label>
            <input
              className="input-modal"
              value={defeitoRelatado}
              onChange={(e) => setDefeitoRelatado(e.target.value)}
              placeholder="Ex: Tela quebrada, troca de bateria, limpeza..."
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

          {/* Busca separada por tipo */}
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2">
            <label className="rotulo-campo flex items-center gap-1.5">
              <Search size={13} />
              <span>Incluir Serviço ou Peça no Orçamento</span>
            </label>
            <div className="flex flex-wrap gap-1.5">
              {(
                [
                  { id: 'servico', label: '🛠️ Serviços' },
                  { id: 'peca', label: '🔧 Peças' },
                  { id: 'acessorio', label: '🔌 Acessórios' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setFiltroTipoOrc(t.id)}
                  className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer transition-colors ${
                    filtroTipoOrc === t.id
                      ? 'bg-sky-600 text-white'
                      : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-100'
                  }`}
                >
                  {t.label} ({contagemTiposOrc[t.id]})
                </button>
              ))}
            </div>
            <input
              className="input-modal"
              value={buscaItem}
              onChange={(e) => setBuscaItem(e.target.value)}
              placeholder={
                filtroTipoOrc === 'servico'
                  ? 'Buscar serviço ou mão de obra...'
                  : filtroTipoOrc === 'peca'
                    ? 'Buscar peça de reposição...'
                    : 'Buscar acessório...'
              }
            />
            <div className="max-h-32 overflow-y-auto divide-y divide-slate-200 bg-white rounded-lg border border-slate-200">
              {estoqueFiltrado.map((prod) => (
                <div
                  key={prod.id}
                  className="px-3 py-1.5 flex items-center justify-between gap-2 text-xs hover:bg-sky-50/50"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-slate-900 truncate">{prod.nome}</div>
                    <div className="text-[11px] text-slate-500">
                      {prod.estoqueIlimitado ? 'Serviço' : `${prod.quantidade} un`} • {prod.codigo}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-black text-slate-900">
                      {formatarMoeda(prod.precoVenda)}
                    </span>
                    <button
                      type="button"
                      onClick={() => handleAddEstoque(prod)}
                      className="px-2 py-1 rounded bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-bold cursor-pointer"
                    >
                      + Incluir
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Item Avulso */}
          <div className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center bg-white border border-slate-200 rounded-xl p-2.5">
            <select
              className="input-modal sm:col-span-3"
              value={avulsoTipo}
              onChange={(e) => setAvulsoTipo(e.target.value as 'servico' | 'peca')}
            >
              <option value="servico">Mão de Obra</option>
              <option value="peca">Peça Avulsa</option>
            </select>
            <input
              className="input-modal sm:col-span-5"
              value={avulsoNome}
              onChange={(e) => setAvulsoNome(e.target.value)}
              placeholder="Descrição item/serviço manual..."
            />
            <input
              type="number"
              min={1}
              className="input-modal sm:col-span-1 text-center"
              value={avulsoQtd}
              onChange={(e) => setAvulsoQtd(e.target.value)}
            />
            <input
              type="number"
              step="0.01"
              min={0}
              className="input-modal sm:col-span-2"
              value={avulsoPreco}
              onChange={(e) => setAvulsoPreco(e.target.value)}
              placeholder="R$ Unit"
            />
            <button
              type="button"
              onClick={handleAddAvulso}
              className="sm:col-span-1 h-9 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white flex items-center justify-center cursor-pointer"
              title="Adicionar item avulso"
            >
              <Plus size={16} />
            </button>
          </div>

          {/* Itens Adicionados */}
          {itens.length > 0 && (
            <div className="border border-slate-200 rounded-xl divide-y divide-slate-200 overflow-hidden">
              {itens.map((it) => (
                <div
                  key={it.id}
                  className="px-3 py-2 flex items-center justify-between gap-2 bg-white text-xs"
                >
                  <span className="font-bold text-slate-900 truncate flex-1">
                    {it.quantidade}x {it.nome}
                  </span>
                  <div className="flex items-center gap-2 shrink-0">
                    <span className="font-black text-slate-900">
                      {formatarMoeda(it.subtotal)}
                    </span>
                    <button
                      type="button"
                      onClick={() => setItens((prev) => prev.filter((x) => x.id !== it.id))}
                      className="p-1 rounded bg-rose-50 text-rose-600 cursor-pointer"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Desconto, Garantia, Validade e Obs */}
          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2.5 bg-slate-50 border border-slate-200 rounded-xl p-3">
            <div>
              <label className="rotulo-campo">Desconto (R$)</label>
              <input
                type="number"
                step="0.01"
                min={0}
                className="input-modal font-bold"
                value={descontoStr}
                onChange={(e) => setDescontoStr(e.target.value)}
              />
            </div>
            <div>
              <label className="rotulo-campo">Garantia (Dias)</label>
              <input
                type="number"
                min={0}
                className="input-modal font-bold"
                value={garantiaDias}
                onChange={(e) => setGarantiaDias(Math.max(0, Number(e.target.value) || 0))}
              />
            </div>
            <div>
              <label className="rotulo-campo">Validade (Dias)</label>
              <input
                type="number"
                min={1}
                className="input-modal font-bold"
                value={validadeDias}
                onChange={(e) => setValidadeDias(Math.max(1, Number(e.target.value) || 7))}
              />
            </div>
            <div className="flex flex-col justify-center items-end">
              <span className="text-[11px] font-bold text-slate-500">Total Orçado</span>
              <span className="text-lg font-black text-emerald-700">
                {formatarMoeda(totais.valorTotal)}
              </span>
            </div>
          </div>

          <div>
            <label className="rotulo-campo">Observações / Condições (Opcional)</label>
            <input
              className="input-modal"
              value={observacoes}
              onChange={(e) => setObservacoes(e.target.value)}
              placeholder="Prazo de entrega da peça, sinal necessário, observações..."
            />
          </div>
        </form>

        <div className="bg-slate-50 border-t border-slate-200 px-4 py-3 flex items-center justify-end gap-2 shrink-0">
          <button type="button" onClick={onFechar} className="btn-cancelar max-w-[140px]">
            Cancelar
          </button>
          <button
            type="button"
            onClick={handleSubmit}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer"
          >
            <Check size={15} />
            <span>Salvar Orçamento</span>
          </button>
        </div>
      </div>
    </div>
  );
};
