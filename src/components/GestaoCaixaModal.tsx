import React, { useMemo, useState } from 'react';
import { DollarSign, Lock, Unlock, X } from 'lucide-react';
import { MembroEquipe, MovimentacaoCaixa, SessaoCaixaTurno, Venda } from '../types';
import { formatarMoeda } from '../utils/formatters';
import { formatarDataIsoParaBr } from '../lib/dateUtils';
import { useVoltarHierarquico } from '../hooks/useVoltarHierarquico';

interface GestaoCaixaModalProps {
  visivel: boolean;
  sessaoAtiva: SessaoCaixaTurno | null;
  sessoesHistorico: SessaoCaixaTurno[];
  vendas: Venda[];
  movimentacoes: MovimentacaoCaixa[];
  operadorAtivo: MembroEquipe;
  onFechar: () => void;
  onAbrirCaixa: (valorInicial: number) => void;
  onRegistrarMovimentacao: (tipo: 'sangria' | 'suprimento', valor: number, descricao: string) => void;
  onFecharCaixa: (dados: {
    dinheiroInformado: number;
    cartaoInformado: number;
    pixInformado: number;
    observacoes: string;
  }) => void;
}

export const GestaoCaixaModal: React.FC<GestaoCaixaModalProps> = ({
  visivel,
  sessaoAtiva,
  sessoesHistorico,
  vendas,
  movimentacoes,
  operadorAtivo,
  onFechar,
  onAbrirCaixa,
  onRegistrarMovimentacao,
  onFecharCaixa,
}) => {
  const [aba, setAba] = useState<'resumo' | 'movimentar' | 'fechar' | 'historico'>('resumo');
  const [valorInicialStr, setValorInicialStr] = useState('100.00');
  const [tipoMov, setTipoMov] = useState<'sangria' | 'suprimento'>('sangria');
  const [valorMovStr, setValorMovStr] = useState('');
  const [descMov, setDescMov] = useState('');
  const [dinheiroInfStr, setDinheiroInfStr] = useState('');
  const [cartaoInfStr, setCartaoInfStr] = useState('');
  const [pixInfStr, setPixInfStr] = useState('');
  const [obsFechamento, setObsFechamento] = useState('');

  useVoltarHierarquico(visivel, onFechar);

  const resumoTurno = useMemo(() => {
    if (!sessaoAtiva) return null;
    const vendasTurno = vendas.filter(
      (v) => v.status === 'concluida' && v.timestamp >= sessaoAtiva.timestampAbertura
    );
    const movsTurno = movimentacoes.filter((m) => m.sessaoId === sessaoAtiva.id);

    const dinheiroVendas = vendasTurno
      .filter((v) => v.formaPagamento === 'dinheiro')
      .reduce((a, b) => a + b.valorTotal, 0);
    const pixVendas = vendasTurno
      .filter((v) => v.formaPagamento === 'pix')
      .reduce((a, b) => a + b.valorTotal, 0);
    const cartaoVendas = vendasTurno
      .filter((v) => v.formaPagamento === 'cartao_credito' || v.formaPagamento === 'cartao_debito')
      .reduce((a, b) => a + b.valorTotal, 0);
    const fiadoVendas = vendasTurno
      .filter((v) => v.formaPagamento === 'fiado')
      .reduce((a, b) => a + b.valorTotal, 0);

    const suprimentos = movsTurno
      .filter((m) => m.tipo === 'suprimento')
      .reduce((a, b) => a + b.valor, 0);
    const sangrias = movsTurno
      .filter((m) => m.tipo === 'sangria')
      .reduce((a, b) => a + b.valor, 0);

    const totalOs = vendasTurno
      .filter((v) => v.origem === 'os')
      .reduce((a, b) => a + b.valorTotal, 0);
    const totalBalcao = vendasTurno
      .filter((v) => v.origem === 'balcao')
      .reduce((a, b) => a + b.valorTotal, 0);

    const dinheiroEsperadoGaveta =
      sessaoAtiva.valorInicialSuprimento + dinheiroVendas + suprimentos - sangrias;

    return {
      qtdVendas: vendasTurno.length,
      dinheiroVendas,
      pixVendas,
      cartaoVendas,
      fiadoVendas,
      suprimentos,
      sangrias,
      totalOs,
      totalBalcao,
      dinheiroEsperadoGaveta,
      movsTurno,
    };
  }, [sessaoAtiva, vendas, movimentacoes]);

  if (!visivel) return null;

  return (
    <div className="modal-overlay" onClick={onFechar}>
      <div className="modal-container max-w-2xl space-y-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
          <div className="flex items-center gap-2">
            <DollarSign className="text-sky-600" size={20} />
            <h3 className="font-black text-base text-slate-900">Gestão de Caixa & Turno</h3>
            <span
              className={`px-2 py-0.5 rounded-full text-[11px] font-extrabold ${
                sessaoAtiva ? 'bg-emerald-100 text-emerald-800' : 'bg-rose-100 text-rose-800'
              }`}
            >
              {sessaoAtiva ? 'ABERTO' : 'FECHADO'}
            </span>
          </div>
          <button type="button" onClick={onFechar} className="btn-fechar-modal">
            <X size={16} />
          </button>
        </div>

        {!sessaoAtiva ? (
          <div className="space-y-4">
            <div className="bg-sky-50 border border-sky-200 rounded-xl p-4 space-y-3">
              <div className="flex items-center gap-2 font-extrabold text-sky-900 text-sm">
                <Unlock size={16} />
                <span>Abrir Novo Turno de Caixa ({operadorAtivo.nome})</span>
              </div>
              <div>
                <label className="rotulo-campo">Fundo de Troco Inicial na Gaveta (R$)</label>
                <input
                  type="number"
                  step="0.01"
                  min={0}
                  className="input-modal font-bold"
                  value={valorInicialStr}
                  onChange={(e) => setValorInicialStr(e.target.value)}
                />
              </div>
              <button
                type="button"
                onClick={() => {
                  const v = Math.max(0, parseFloat(valorInicialStr.replace(',', '.')) || 0);
                  onAbrirCaixa(v);
                }}
                className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-sm cursor-pointer"
              >
                Abrir Caixa Agora
              </button>
            </div>

            {sessoesHistorico.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-extrabold text-slate-700 uppercase">
                  Últimos Turnos Fechados
                </div>
                <div className="space-y-1.5 max-h-56 overflow-y-auto">
                  {sessoesHistorico.slice(0, 10).map((s) => (
                    <div
                      key={s.id}
                      className="p-2.5 rounded-xl border border-slate-200 bg-slate-50 flex items-center justify-between text-xs"
                    >
                      <div>
                        <div className="font-bold text-slate-900">
                          {formatarDataIsoParaBr(s.dataAbertura)} ({s.horaAbertura} → {s.horaFechamento})
                        </div>
                        <div className="text-slate-600">Operador: {s.operadorNome}</div>
                      </div>
                      <div className="text-right">
                        <div className="font-black text-slate-900">
                          {formatarMoeda(s.valorTotalVendasTurno || 0)} em vendas
                        </div>
                        <div
                          className={`font-bold ${
                            (s.diferencaTotalGeral || 0) < 0 ? 'text-red-600' : 'text-emerald-700'
                          }`}
                        >
                          Diferença: {formatarMoeda(s.diferencaTotalGeral || 0)}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="space-y-3">
            <div className="flex gap-1.5 border-b border-slate-200 pb-2">
              {[
                { id: 'resumo' as const, label: 'Resumo do Turno' },
                { id: 'movimentar' as const, label: 'Sangria / Suprimento' },
                { id: 'fechar' as const, label: 'Fechar Caixa' },
                { id: 'historico' as const, label: `Turnos (${sessoesHistorico.length})` },
              ].map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setAba(t.id)}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                    aba === t.id
                      ? 'bg-sky-600 text-white'
                      : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>

            {aba === 'resumo' && resumoTurno && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                    <div className="text-[11px] font-bold text-slate-500">Fundo Inicial</div>
                    <div className="text-sm font-black text-slate-900">
                      {formatarMoeda(sessaoAtiva.valorInicialSuprimento)}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200">
                    <div className="text-[11px] font-bold text-emerald-700">Dinheiro Gaveta</div>
                    <div className="text-sm font-black text-emerald-900">
                      {formatarMoeda(resumoTurno.dinheiroEsperadoGaveta)}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-sky-50 border border-sky-200">
                    <div className="text-[11px] font-bold text-sky-700">Receita OS</div>
                    <div className="text-sm font-black text-sky-900">
                      {formatarMoeda(resumoTurno.totalOs)}
                    </div>
                  </div>
                  <div className="p-2.5 rounded-xl bg-indigo-50 border border-indigo-200">
                    <div className="text-[11px] font-bold text-indigo-700">Venda Balcão</div>
                    <div className="text-sm font-black text-indigo-900">
                      {formatarMoeda(resumoTurno.totalBalcao)}
                    </div>
                  </div>
                </div>

                <div className="bg-white border border-slate-200 rounded-xl p-3 space-y-1.5 text-xs">
                  <div className="flex justify-between">
                    <span>PIX Recebido:</span>
                    <b>{formatarMoeda(resumoTurno.pixVendas)}</b>
                  </div>
                  <div className="flex justify-between">
                    <span>Cartões (Crédito + Débito):</span>
                    <b>{formatarMoeda(resumoTurno.cartaoVendas)}</b>
                  </div>
                  <div className="flex justify-between">
                    <span>Dinheiro (Vendas):</span>
                    <b>{formatarMoeda(resumoTurno.dinheiroVendas)}</b>
                  </div>
                  <div className="flex justify-between">
                    <span>Fiado Lançado:</span>
                    <b>{formatarMoeda(resumoTurno.fiadoVendas)}</b>
                  </div>
                  <div className="flex justify-between text-emerald-700">
                    <span>Suprimentos (+):</span>
                    <b>{formatarMoeda(resumoTurno.suprimentos)}</b>
                  </div>
                  <div className="flex justify-between text-rose-700">
                    <span>Sangrias / Retiradas (-):</span>
                    <b>-{formatarMoeda(resumoTurno.sangrias)}</b>
                  </div>
                </div>
              </div>
            )}

            {aba === 'movimentar' && (
              <div className="space-y-3">
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setTipoMov('sangria')}
                    className={`py-2 rounded-lg text-xs font-bold border cursor-pointer ${
                      tipoMov === 'sangria'
                        ? 'bg-rose-600 text-white border-rose-600'
                        : 'bg-white border-slate-300 text-slate-700'
                    }`}
                  >
                    📤 Sangria (Retirada)
                  </button>
                  <button
                    type="button"
                    onClick={() => setTipoMov('suprimento')}
                    className={`py-2 rounded-lg text-xs font-bold border cursor-pointer ${
                      tipoMov === 'suprimento'
                        ? 'bg-emerald-600 text-white border-emerald-600'
                        : 'bg-white border-slate-300 text-slate-700'
                    }`}
                  >
                    📥 Suprimento (Entrada)
                  </button>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label className="rotulo-campo">Valor (R$)</label>
                    <input
                      type="number"
                      step="0.01"
                      className="input-modal"
                      value={valorMovStr}
                      onChange={(e) => setValorMovStr(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="rotulo-campo">Motivo / Descrição</label>
                    <input
                      className="input-modal"
                      value={descMov}
                      onChange={(e) => setDescMov(e.target.value)}
                      placeholder="Ex: Compra de peça motoboy / Reforço troco"
                    />
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    const v = parseFloat(valorMovStr.replace(',', '.')) || 0;
                    if (v <= 0) return;
                    onRegistrarMovimentacao(tipoMov, v, descMov.trim() || tipoMov);
                    setValorMovStr('');
                    setDescMov('');
                    setAba('resumo');
                  }}
                  className="btn-salvar w-full"
                >
                  Registrar Movimentação
                </button>
              </div>
            )}

            {aba === 'fechar' && (
              <div className="space-y-3">
                <p className="text-xs text-slate-600">
                  Informe os valores apurados na conferência do turno para fechar o caixa:
                </p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <div>
                    <label className="rotulo-campo">Dinheiro na Gaveta (R$)</label>
                    <input
                      type="number"
                      step="0.01"
                      className="input-modal font-bold"
                      value={dinheiroInfStr}
                      onChange={(e) => setDinheiroInfStr(e.target.value)}
                      placeholder="0,00"
                    />
                  </div>
                  <div>
                    <label className="rotulo-campo">Total Cartões (R$)</label>
                    <input
                      type="number"
                      step="0.01"
                      className="input-modal font-bold"
                      value={cartaoInfStr}
                      onChange={(e) => setCartaoInfStr(e.target.value)}
                      placeholder="0,00"
                    />
                  </div>
                  <div>
                    <label className="rotulo-campo">Total PIX (R$)</label>
                    <input
                      type="number"
                      step="0.01"
                      className="input-modal font-bold"
                      value={pixInfStr}
                      onChange={(e) => setPixInfStr(e.target.value)}
                      placeholder="0,00"
                    />
                  </div>
                </div>
                <div>
                  <label className="rotulo-campo">Observações do Fechamento</label>
                  <input
                    className="input-modal"
                    value={obsFechamento}
                    onChange={(e) => setObsFechamento(e.target.value)}
                  />
                </div>
                <button
                  type="button"
                  onClick={() => {
                    onFecharCaixa({
                      dinheiroInformado: parseFloat(dinheiroInfStr.replace(',', '.')) || 0,
                      cartaoInformado: parseFloat(cartaoInfStr.replace(',', '.')) || 0,
                      pixInformado: parseFloat(pixInfStr.replace(',', '.')) || 0,
                      observacoes: obsFechamento,
                    });
                    setDinheiroInfStr('');
                    setCartaoInfStr('');
                    setPixInfStr('');
                    setObsFechamento('');
                  }}
                  className="w-full py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-extrabold text-sm inline-flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Lock size={15} />
                  <span>Encerrar Turno de Caixa</span>
                </button>
              </div>
            )}

            {aba === 'historico' && (
              <div className="space-y-1.5 max-h-60 overflow-y-auto">
                {sessoesHistorico.length === 0 ? (
                  <p className="text-xs text-slate-500 text-center py-6">
                    Nenhum turno anterior fechado ainda.
                  </p>
                ) : (
                  sessoesHistorico.map((s) => (
                    <div
                      key={s.id}
                      className="p-2.5 rounded-xl border border-slate-200 bg-slate-50 flex justify-between text-xs"
                    >
                      <div>
                        <div className="font-bold">
                          {formatarDataIsoParaBr(s.dataAbertura)} • {s.operadorNome}
                        </div>
                        <div className="text-slate-500">
                          {s.horaAbertura} às {s.horaFechamento}
                        </div>
                      </div>
                      <div className="text-right font-bold">
                        <div>Vendas: {formatarMoeda(s.valorTotalVendasTurno || 0)}</div>
                        <div className="text-slate-600">
                          Dif: {formatarMoeda(s.diferencaTotalGeral || 0)}
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
