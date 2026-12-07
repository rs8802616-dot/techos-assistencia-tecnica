import React, { useMemo, useState } from 'react';
import { CheckCircle2, Plus, Receipt, Trash2, X } from 'lucide-react';
import { CategoriaDespesa, DespesaOperacional } from '../types';
import { formatarMoeda } from '../utils/formatters';
import { formatarDataIsoParaBr, obterDataLocalISO } from '../lib/dateUtils';
import { gerarIdLocal } from '../utils/security';
import { useVoltarHierarquico } from '../hooks/useVoltarHierarquico';

interface DespesasModalProps {
  visivel: boolean;
  despesas: DespesaOperacional[];
  onFechar: () => void;
  onSalvarDespesa: (d: DespesaOperacional) => void;
  onAlternarPago: (id: string) => void;
  onExcluirDespesa: (id: string) => void;
}

const CATEGORIAS_DESPESA: CategoriaDespesa[] = [
  'Compra de Peça Avulsa',
  'Aluguel',
  'Energia / Água / Internet',
  'Ferramentas & Insumos',
  'Frete / Motoboy',
  'Marketing',
  'Outros',
];

export const DespesasModal: React.FC<DespesasModalProps> = ({
  visivel,
  despesas,
  onFechar,
  onSalvarDespesa,
  onAlternarPago,
  onExcluirDespesa,
}) => {
  const [data, setData] = useState(obterDataLocalISO());
  const [categoria, setCategoria] = useState<string>(CATEGORIAS_DESPESA[0]);
  const [descricao, setDescricao] = useState('');
  const [valorStr, setValorStr] = useState('');
  const [formaPagamento, setFormaPagamento] = useState<DespesaOperacional['formaPagamento']>('pix');
  const [pago, setPago] = useState(true);
  const [fornecedor, setFornecedor] = useState('');

  useVoltarHierarquico(visivel, onFechar);

  const resumo = useMemo(() => {
    const total = despesas.reduce((a, d) => a + d.valor, 0);
    const totalPago = despesas.filter((d) => d.pago).reduce((a, d) => a + d.valor, 0);
    const totalPendente = despesas.filter((d) => !d.pago).reduce((a, d) => a + d.valor, 0);
    return { total, totalPago, totalPendente };
  }, [despesas]);

  if (!visivel) return null;

  const handleAdicionar = (e: React.FormEvent) => {
    e.preventDefault();
    const valor = parseFloat(valorStr.replace(',', '.')) || 0;
    if (!descricao.trim() || valor <= 0) return;

    onSalvarDespesa({
      id: gerarIdLocal('desp'),
      data: data || obterDataLocalISO(),
      categoria,
      descricao: descricao.trim(),
      valor,
      formaPagamento,
      pago,
      fornecedor: fornecedor.trim() || undefined,
    });
    setDescricao('');
    setValorStr('');
    setFornecedor('');
  };

  return (
    <div className="modal-overlay" onClick={onFechar}>
      <div className="modal-container max-w-3xl space-y-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
          <div className="flex items-center gap-2">
            <Receipt className="text-rose-600" size={20} />
            <h3 className="font-black text-base text-slate-900">
              Despesas Operacionais & Contas da Assistência
            </h3>
          </div>
          <button type="button" onClick={onFechar} className="btn-fechar-modal">
            <X size={16} />
          </button>
        </div>

        {/* KPIs */}
        <div className="grid grid-cols-3 gap-2">
          <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
            <div className="text-[11px] font-bold text-slate-500">Total Lançado</div>
            <div className="text-sm font-black text-slate-900">{formatarMoeda(resumo.total)}</div>
          </div>
          <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200">
            <div className="text-[11px] font-bold text-emerald-700">Já Pago</div>
            <div className="text-sm font-black text-emerald-900">
              {formatarMoeda(resumo.totalPago)}
            </div>
          </div>
          <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-200">
            <div className="text-[11px] font-bold text-rose-700">A Pagar (Pendente)</div>
            <div className="text-sm font-black text-rose-900">
              {formatarMoeda(resumo.totalPendente)}
            </div>
          </div>
        </div>

        {/* Formulário */}
        <form
          onSubmit={handleAdicionar}
          className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-2"
        >
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            <div>
              <label className="rotulo-campo">Data</label>
              <input
                type="date"
                className="input-modal"
                value={data}
                onChange={(e) => setData(e.target.value)}
              />
            </div>
            <div>
              <label className="rotulo-campo">Categoria</label>
              <select
                className="input-modal"
                value={categoria}
                onChange={(e) => setCategoria(e.target.value)}
              >
                {CATEGORIAS_DESPESA.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="rotulo-campo">Valor (R$)</label>
              <input
                type="number"
                step="0.01"
                min={0.01}
                className="input-modal font-bold"
                value={valorStr}
                onChange={(e) => setValorStr(e.target.value)}
                placeholder="0,00"
                required
              />
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-4 gap-2 items-end">
            <div className="sm:col-span-2">
              <label className="rotulo-campo">Descrição *</label>
              <input
                className="input-modal"
                value={descricao}
                onChange={(e) => setDescricao(e.target.value)}
                placeholder="Ex: Compra de tela urgente / Energia elétrica..."
                required
              />
            </div>
            <div>
              <label className="rotulo-campo">Forma</label>
              <select
                className="input-modal"
                value={formaPagamento}
                onChange={(e) =>
                  setFormaPagamento(e.target.value as DespesaOperacional['formaPagamento'])
                }
              >
                <option value="pix">PIX</option>
                <option value="dinheiro">Dinheiro</option>
                <option value="cartao_debito">Débito</option>
                <option value="cartao_credito">Crédito</option>
                <option value="boleto">Boleto</option>
              </select>
            </div>
            <div className="flex items-center gap-2">
              <label className="inline-flex items-center gap-1 text-xs font-bold cursor-pointer">
                <input type="checkbox" checked={pago} onChange={(e) => setPago(e.target.checked)} />
                <span>Pago</span>
              </label>
              <button
                type="submit"
                className="flex-1 inline-flex items-center justify-center gap-1 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold cursor-pointer"
              >
                <Plus size={14} />
                <span>Lançar</span>
              </button>
            </div>
          </div>
        </form>

        {/* Lista */}
        <div className="border border-slate-200 rounded-xl divide-y divide-slate-200 max-h-64 overflow-y-auto">
          {despesas.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              Nenhuma despesa lançada até o momento.
            </div>
          ) : (
            despesas
              .slice()
              .sort((a, b) => b.data.localeCompare(a.data))
              .map((d) => (
                <div
                  key={d.id}
                  className="p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs bg-white"
                >
                  <div>
                    <div className="font-bold text-slate-900">
                      {d.descricao}{' '}
                      <span className="text-[11px] font-semibold text-slate-500">
                        ({d.categoria})
                      </span>
                    </div>
                    <div className="text-[11px] text-slate-600">
                      {formatarDataIsoParaBr(d.data)} • {d.formaPagamento.toUpperCase()}
                      {d.fornecedor ? ` • ${d.fornecedor}` : ''}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-black text-sm text-rose-700">
                      -{formatarMoeda(d.valor)}
                    </span>
                    <button
                      type="button"
                      onClick={() => onAlternarPago(d.id)}
                      className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                        d.pago
                          ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                          : 'bg-amber-100 text-amber-900 border border-amber-300'
                      }`}
                    >
                      <CheckCircle2 size={12} />
                      <span>{d.pago ? 'Pago' : 'Pendente'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => onExcluirDespesa(d.id)}
                      className="p-1.5 rounded-lg bg-red-50 text-red-600 cursor-pointer"
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              ))
          )}
        </div>
      </div>
    </div>
  );
};
