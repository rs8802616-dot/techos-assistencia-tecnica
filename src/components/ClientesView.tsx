import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  CreditCard,
  MessageCircle,
  Pencil,
  Plus,
  Search,
  UserCheck,
  Wrench,
  X,
} from 'lucide-react';
import { Cliente, OrdemServico } from '../types';
import { formatarMoeda, formatarNumeroOs, gerarLinkWhatsApp, STATUS_OS_META } from '../utils/formatters';
import { formatarDataIsoParaBr, obterDataLocalISO } from '../lib/dateUtils';
import { mascaraCpfCnpj, mascaraTelefone } from '../lib/mascaras';
import { gerarIdLocal } from '../utils/security';

interface ClientesViewProps {
  clientes: Cliente[];
  ordens: OrdemServico[];
  buscaExterna?: string;
  onSalvarCliente: (cli: Cliente) => void;
  onReceberPagamentoFiado: (
    clienteId: string,
    valor: number,
    formaPagamento: 'dinheiro' | 'pix' | 'cartao_debito' | 'cartao_credito',
    observacao?: string
  ) => void;
  onAbrirOs: (os: OrdemServico) => void;
}

export const ClientesView: React.FC<ClientesViewProps> = ({
  clientes,
  ordens,
  buscaExterna = '',
  onSalvarCliente,
  onReceberPagamentoFiado,
  onAbrirOs,
}) => {
  const [buscaLocal, setBuscaLocal] = useState('');
  const [apenasDevedores, setApenasDevedores] = useState(false);
  const [modalCliente, setModalCliente] = useState<Cliente | null>(null);
  const [modalNovoAberto, setModalNovoAberto] = useState(false);
  const [clienteDetalheId, setClienteDetalheId] = useState<string | null>(null);

  // Form Cliente
  const [nome, setNome] = useState('');
  const [telefone, setTelefone] = useState('');
  const [cpfOuCnpj, setCpfOuCnpj] = useState('');
  const [endereco, setEndereco] = useState('');
  const [observacoes, setObservacoes] = useState('');
  const [limiteFiado, setLimiteFiado] = useState('0');

  // Form Receber Fiado
  const [valorAbaterStr, setValorAbaterStr] = useState('');
  const [formaAbater, setFormaAbater] = useState<
    'dinheiro' | 'pix' | 'cartao_debito' | 'cartao_credito'
  >('pix');
  const [obsAbater, setObsAbater] = useState('');

  const clientesFiltrados = useMemo(() => {
    const t = `${buscaExterna} ${buscaLocal}`.trim().toLowerCase();
    return clientes
      .filter((c) => {
        if (apenasDevedores && c.saldoDevedorTotal <= 0) return false;
        if (!t) return true;
        return [c.nome, c.telefone, c.cpfOuCnpj || '', c.endereco || '']
          .join(' ')
          .toLowerCase()
          .includes(t);
      })
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  }, [clientes, buscaExterna, buscaLocal, apenasDevedores]);

  const clienteDetalhe = useMemo(
    () => clientes.find((c) => c.id === clienteDetalheId) || null,
    [clientes, clienteDetalheId]
  );

  const ordensDoCliente = useMemo(() => {
    if (!clienteDetalhe) return [];
    return ordens
      .filter((o) => o.clienteId === clienteDetalhe.id)
      .sort((a, b) => b.numero - a.numero);
  }, [ordens, clienteDetalhe]);

  const abrirEdicao = (cli?: Cliente) => {
    if (cli) {
      setModalCliente(cli);
      setNome(cli.nome);
      setTelefone(cli.telefone);
      setCpfOuCnpj(cli.cpfOuCnpj || '');
      setEndereco(cli.endereco || '');
      setObservacoes(cli.observacoes || '');
      setLimiteFiado(String(cli.limiteFiado || 0));
    } else {
      setModalCliente(null);
      setNome('');
      setTelefone('');
      setCpfOuCnpj('');
      setEndereco('');
      setObservacoes('');
      setLimiteFiado('0');
    }
    setModalNovoAberto(true);
  };

  const handleSalvarForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!nome.trim()) return;
    const novo: Cliente = modalCliente
      ? {
          ...modalCliente,
          nome: nome.trim(),
          telefone: telefone.trim(),
          cpfOuCnpj: cpfOuCnpj.trim() || undefined,
          endereco: endereco.trim() || undefined,
          observacoes: observacoes.trim() || undefined,
          limiteFiado: Math.max(0, parseFloat(limiteFiado.replace(',', '.')) || 0),
        }
      : {
          id: gerarIdLocal('cli'),
          nome: nome.trim(),
          telefone: telefone.trim(),
          cpfOuCnpj: cpfOuCnpj.trim() || undefined,
          endereco: endereco.trim() || undefined,
          observacoes: observacoes.trim() || undefined,
          limiteFiado: Math.max(0, parseFloat(limiteFiado.replace(',', '.')) || 0),
          saldoDevedorTotal: 0,
          compras: [],
          pagamentos: [],
          dataCadastro: obterDataLocalISO(),
          ativo: true,
        };
    onSalvarCliente(novo);
    setModalNovoAberto(false);
  };

  return (
    <div className="space-y-3">
      <div className="bg-white border border-slate-300 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-[220px]">
          <div className="relative flex-1 min-w-[180px] max-w-md">
            <Search size={15} className="absolute left-3 top-2.5 text-slate-400" />
            <input
              className="input-modal pl-8"
              value={buscaLocal}
              onChange={(e) => setBuscaLocal(e.target.value)}
              placeholder="Buscar cliente por nome, telefone ou CPF..."
            />
          </div>
          <button
            type="button"
            onClick={() => setApenasDevedores((v) => !v)}
            className={`px-3 py-2 rounded-lg text-xs font-bold border cursor-pointer ${
              apenasDevedores
                ? 'bg-rose-600 text-white border-rose-600'
                : 'bg-slate-50 text-slate-700 border-slate-300'
            }`}
          >
            📒 Apenas Devedores ({clientes.filter((c) => c.saldoDevedorTotal > 0).length})
          </button>
        </div>

        <button
          type="button"
          onClick={() => abrirEdicao()}
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-extrabold cursor-pointer"
        >
          <Plus size={15} />
          <span>Novo Cliente</span>
        </button>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-3">
        {clientesFiltrados.map((cli) => {
          const qtdOs = ordens.filter((o) => o.clienteId === cli.id).length;
          return (
            <div
              key={cli.id}
              className="bg-white border border-slate-300 rounded-xl p-3.5 flex flex-col justify-between gap-2.5 shadow-2xs"
            >
              <div className="space-y-1">
                <div className="flex items-start justify-between gap-2">
                  <div className="font-extrabold text-sm text-slate-900 flex items-center gap-1.5">
                    <UserCheck size={15} className="text-sky-600 shrink-0" />
                    <span>{cli.nome}</span>
                  </div>
                  {cli.saldoDevedorTotal > 0 && (
                    <span className="px-2 py-0.5 rounded-full bg-rose-100 text-rose-800 text-[11px] font-black">
                      Deve {formatarMoeda(cli.saldoDevedorTotal)}
                    </span>
                  )}
                </div>
                <div className="text-xs text-slate-600">
                  {cli.telefone || 'Sem telefone'} {cli.cpfOuCnpj ? `• ${cli.cpfOuCnpj}` : ''}
                </div>
                {cli.endereco && <div className="text-[11px] text-slate-500">{cli.endereco}</div>}
                <div className="text-[11px] text-slate-600 font-semibold pt-1">
                  🔧 {qtdOs} {qtdOs === 1 ? 'Ordem de Serviço' : 'Ordens de Serviço'}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-1.5 pt-2 border-t border-slate-200">
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => abrirEdicao(cli)}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold cursor-pointer"
                  >
                    <Pencil size={12} />
                    <span>Editar</span>
                  </button>
                  {cli.telefone && (
                    <a
                      href={gerarLinkWhatsApp(cli.telefone, `Olá ${cli.nome}!`)}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-300 text-emerald-800 text-xs font-bold no-underline"
                    >
                      <MessageCircle size={12} />
                      <span>WhatsApp</span>
                    </a>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => {
                    setClienteDetalheId(cli.id);
                    setValorAbaterStr(cli.saldoDevedorTotal > 0 ? cli.saldoDevedorTotal.toFixed(2) : '');
                  }}
                  className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold cursor-pointer"
                >
                  <CreditCard size={12} />
                  <span>Histórico / Fiado</span>
                </button>
              </div>
            </div>
          );
        })}
      </div>

      {/* Modal Cadastro / Edição Cliente */}
      {modalNovoAberto && (
        <div className="modal-overlay" onClick={() => setModalNovoAberto(false)}>
          <form
            className="modal-container max-w-md space-y-3"
            onClick={(e) => e.stopPropagation()}
            onSubmit={handleSalvarForm}
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <h3 className="font-black text-base text-slate-900">
                {modalCliente ? 'Editar Cliente' : 'Novo Cliente'}
              </h3>
              <button type="button" onClick={() => setModalNovoAberto(false)} className="btn-fechar-modal">
                <X size={16} />
              </button>
            </div>
            <div>
              <label className="rotulo-campo">Nome Completo *</label>
              <input className="input-modal" value={nome} onChange={(e) => setNome(e.target.value)} required />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="rotulo-campo">WhatsApp / Telefone</label>
                <input
                  className="input-modal"
                  value={telefone}
                  onChange={(e) => setTelefone(mascaraTelefone(e.target.value))}
                />
              </div>
              <div>
                <label className="rotulo-campo">CPF / CNPJ</label>
                <input
                  className="input-modal"
                  value={cpfOuCnpj}
                  onChange={(e) => setCpfOuCnpj(mascaraCpfCnpj(e.target.value))}
                />
              </div>
            </div>
            <div>
              <label className="rotulo-campo">Endereço</label>
              <input className="input-modal" value={endereco} onChange={(e) => setEndereco(e.target.value)} />
            </div>
            <div>
              <label className="rotulo-campo">Limite de Fiado / Crediário (0 = sem limite)</label>
              <input
                type="number"
                step="0.01"
                min={0}
                className="input-modal"
                value={limiteFiado}
                onChange={(e) => setLimiteFiado(e.target.value)}
              />
            </div>
            <div>
              <label className="rotulo-campo">Observações</label>
              <input className="input-modal" value={observacoes} onChange={(e) => setObservacoes(e.target.value)} />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button type="button" onClick={() => setModalNovoAberto(false)} className="btn-cancelar">
                Cancelar
              </button>
              <button type="submit" className="btn-salvar">
                Salvar Cliente
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Modal Detalhes / OS do Cliente / Quitação Fiado */}
      {clienteDetalhe && (
        <div className="modal-overlay" onClick={() => setClienteDetalheId(null)}>
          <div
            className="modal-container max-w-2xl space-y-4"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between border-b border-slate-200 pb-2">
              <div>
                <h3 className="font-black text-base text-slate-900">{clienteDetalhe.nome}</h3>
                <p className="text-xs text-slate-600">{clienteDetalhe.telefone}</p>
              </div>
              <button type="button" onClick={() => setClienteDetalheId(null)} className="btn-fechar-modal">
                <X size={16} />
              </button>
            </div>

            {clienteDetalhe.saldoDevedorTotal > 0 && (
              <div className="bg-rose-50 border border-rose-200 rounded-xl p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-extrabold text-rose-900">
                    Saldo Devedor na Caderneta (Fiado)
                  </span>
                  <span className="text-lg font-black text-rose-700">
                    {formatarMoeda(clienteDetalhe.saldoDevedorTotal)}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input
                    type="number"
                    step="0.01"
                    className="input-modal"
                    value={valorAbaterStr}
                    onChange={(e) => setValorAbaterStr(e.target.value)}
                    placeholder="Valor R$"
                  />
                  <select
                    className="input-modal"
                    value={formaAbater}
                    onChange={(e) =>
                      setFormaAbater(
                        e.target.value as 'dinheiro' | 'pix' | 'cartao_debito' | 'cartao_credito'
                      )
                    }
                  >
                    <option value="pix">PIX</option>
                    <option value="dinheiro">Dinheiro (entra no Caixa)</option>
                    <option value="cartao_debito">Débito</option>
                    <option value="cartao_credito">Crédito</option>
                  </select>
                  <button
                    type="button"
                    onClick={() => {
                      const v = parseFloat(valorAbaterStr.replace(',', '.')) || 0;
                      if (v <= 0) return;
                      onReceberPagamentoFiado(clienteDetalhe.id, v, formaAbater, obsAbater);
                      setObsAbater('');
                      setValorAbaterStr('');
                    }}
                    className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer"
                  >
                    <CheckCircle2 size={14} />
                    <span>Receber Pagamento</span>
                  </button>
                </div>
              </div>
            )}

            <div className="space-y-2">
              <div className="text-xs font-extrabold uppercase text-slate-700 flex items-center gap-1.5">
                <Wrench size={14} />
                <span>Ordens de Serviço do Cliente ({ordensDoCliente.length})</span>
              </div>
              {ordensDoCliente.length === 0 ? (
                <div className="text-xs text-slate-500 p-3 bg-slate-50 rounded-lg">
                  Nenhuma OS registrada para este cliente.
                </div>
              ) : (
                <div className="space-y-1.5 max-h-64 overflow-y-auto">
                  {ordensDoCliente.map((o) => (
                    <div
                      key={o.id}
                      onClick={() => {
                        setClienteDetalheId(null);
                        onAbrirOs(o);
                      }}
                      className="p-2.5 rounded-xl border border-slate-200 hover:border-sky-400 bg-slate-50 flex items-center justify-between gap-2 cursor-pointer"
                    >
                      <div>
                        <div className="text-xs font-black text-slate-900">
                          {formatarNumeroOs(o.numero)} — {o.aparelho.marca} {o.aparelho.modelo}
                        </div>
                        <div className="text-[11px] text-slate-600">
                          {formatarDataIsoParaBr(o.dataAbertura)} • {STATUS_OS_META[o.status].label}
                        </div>
                      </div>
                      <span className="text-xs font-black text-slate-900">
                        {formatarMoeda(o.valorTotal)}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
