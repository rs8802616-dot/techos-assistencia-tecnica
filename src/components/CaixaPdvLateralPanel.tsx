import React, { useEffect, useMemo, useState } from 'react';
import { Minus, Package, Plus, ShoppingCart, Trash2, Users } from 'lucide-react';
import { Cliente, ConfigAssistencia, FormaPagamento, ItemCarrinho } from '../types';
import { formatarMoeda } from '../utils/formatters';
import { mascaraCpfCnpj } from '../lib/mascaras';
import { PixQrCodeBox } from './PixQrCodeBox';
import { CobrancaPixOnlineBox } from './CobrancaPixOnlineBox';
import { CobrancaMaquininhaBox } from './CobrancaMaquininhaBox';
import { ConfigPixOnline, isPixOnlinePronto } from '../lib/pixOnlineClient';
import { ConfigMaquininha, isMaquininhaPronta, suportaFormaNaMaquininha } from '../lib/maquininhaClient';
import { ConfigDisplayPix, limparDisplayPix, publicarPixNoDisplay } from '../lib/displayPixClient';
import { gerarPayloadPix } from '../utils/pixUtils';

interface CaixaPdvLateralPanelProps {
  carrinho: ItemCarrinho[];
  config: ConfigAssistencia;
  clientes: Cliente[];
  sessaoCaixaAberta: boolean;
  podeDarDesconto: boolean;
  lojaId?: string;
  nfceHabilitada?: boolean;
  configPixOnline?: ConfigPixOnline | null;
  configMaquininha?: ConfigMaquininha | null;
  configDisplayPix?: ConfigDisplayPix | null;
  onAlterarQuantidade: (itemId: string, novaQtd: number) => void;
  onRemoverItem: (itemId: string) => void;
  onLimparCarrinho: () => void;
  onAbrirCaixa: () => void;
  onAbrirCadastroCliente: () => void;
  onAbrirConfigPix?: () => void;
  onAbrirConfigPixOnline?: () => void;
  onAbrirConfigMaquininha?: () => void;
  obterFotoProduto?: (estoqueItemId?: string, codigo?: string) => string | undefined;
  onFinalizarVenda: (dados: {
    formaPagamento: FormaPagamento;
    clienteId?: string;
    desconto: number;
    valorRecebido?: number;
    troco?: number;
    cpfNaNota?: string;
    emitirNfce?: boolean;
  }) => boolean;
}

const FORMAS: { id: FormaPagamento; label: string; icon: string }[] = [
  { id: 'pix', label: 'PIX', icon: '📱' },
  { id: 'dinheiro', label: 'Dinheiro', icon: '💵' },
  { id: 'cartao_credito', label: 'Crédito', icon: '💳' },
  { id: 'cartao_debito', label: 'Débito', icon: '🏧' },
  { id: 'fiado', label: 'Fiado', icon: '📒' },
];

export const CaixaPdvLateralPanel: React.FC<CaixaPdvLateralPanelProps> = ({
  carrinho,
  config,
  clientes,
  sessaoCaixaAberta,
  podeDarDesconto,
  lojaId,
  nfceHabilitada = false,
  configPixOnline,
  configMaquininha,
  configDisplayPix,
  onAlterarQuantidade,
  onRemoverItem,
  onLimparCarrinho,
  onAbrirCaixa,
  onAbrirCadastroCliente,
  onAbrirConfigPix,
  onAbrirConfigPixOnline,
  onAbrirConfigMaquininha,
  obterFotoProduto,
  onFinalizarVenda,
}) => {
  const [formaPagamento, setFormaPagamento] = useState<FormaPagamento>('pix');
  const [tipoDesconto, setTipoDesconto] = useState<'valor' | 'percentual'>('valor');
  const [descontoStr, setDescontoStr] = useState<string>('');
  const [mostrarDesconto, setMostrarDesconto] = useState<boolean>(false);
  const [valorRecebidoStr, setValorRecebidoStr] = useState<string>('');
  const [clienteId, setClienteId] = useState<string>('');
  const [buscaClienteFiado, setBuscaClienteFiado] = useState<string>('');
  const [mostrarQrPix, setMostrarQrPix] = useState<boolean>(false);
  const [dividirPessoas, setDividirPessoas] = useState<number>(1);
  const [cpfNaNota, setCpfNaNota] = useState<string>('');

  const subtotal = useMemo(
    () =>
      Number(
        carrinho
          .reduce((acc, it) => acc + (it.subtotal || it.preco_unitario * it.quantidade), 0)
          .toFixed(2)
      ),
    [carrinho]
  );

  const desconto = useMemo(() => {
    const val = Math.max(0, parseFloat(descontoStr.replace(',', '.')) || 0);
    const brutoDesc =
      tipoDesconto === 'percentual' ? (subtotal * Math.min(100, val)) / 100 : val;
    return Number(Math.min(subtotal, brutoDesc).toFixed(2));
  }, [descontoStr, tipoDesconto, subtotal]);

  const total = Number(Math.max(0, subtotal - desconto).toFixed(2));
  const recebido = parseFloat(valorRecebidoStr.replace(',', '.')) || 0;
  const troco =
    formaPagamento === 'dinheiro' && recebido > total
      ? Number((recebido - total).toFixed(2))
      : 0;

  const clientesFiadoFiltrados = useMemo(() => {
    const t = buscaClienteFiado.trim().toLowerCase();
    return clientes
      .filter((c) => !t || c.nome.toLowerCase().includes(t) || c.telefone.includes(t))
      .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
  }, [clientes, buscaClienteFiado]);

  const [emitirNfce, setEmitirNfce] = useState<boolean>(false);

  useEffect(() => {
    if (!configDisplayPix?.ativo || !lojaId) return;
    if (isPixOnlinePronto(configPixOnline)) return;

    if (formaPagamento === 'pix' && carrinho.length > 0 && total > 0 && config.chavePix?.trim()) {
      const valorPix = dividirPessoas > 1 ? Number((total / dividirPessoas).toFixed(2)) : total;
      const t = window.setTimeout(() => {
        const payload = gerarPayloadPix({
          chavePix: config.chavePix,
          nomeRecebedor: configDisplayPix.nomeExibicao || config.nome || 'Assistencia',
          cidadeRecebedor: config.cidade || 'BRASIL',
          valor: valorPix,
          txid: 'PDVBALCAO',
        });
        if (payload) {
          void publicarPixNoDisplay({
            lojaId,
            valor: valorPix,
            payloadPix: payload,
            nomeLoja: configDisplayPix.nomeExibicao || config.nome || 'Assistencia',
            txid: 'PDVBALCAO',
            usarNuvem: Boolean(configDisplayPix.displayToken),
          });
        }
      }, 350);
      return () => window.clearTimeout(t);
    }

    const tLimpar = window.setTimeout(() => {
      void limparDisplayPix({
        lojaId,
        nomeLoja: configDisplayPix.nomeExibicao || config.nome || 'Assistencia',
        usarNuvem: Boolean(configDisplayPix.displayToken),
      });
    }, 300);
    return () => window.clearTimeout(tLimpar);
  }, [
    configDisplayPix?.ativo,
    configDisplayPix?.nomeExibicao,
    configDisplayPix?.displayToken,
    configPixOnline,
    lojaId,
    formaPagamento,
    carrinho.length,
    total,
    dividirPessoas,
    config.chavePix,
    config.nome,
    config.cidade,
  ]);

  const handleFinalizar = () => {
    const ok = onFinalizarVenda({
      formaPagamento,
      clienteId: clienteId || undefined,
      desconto,
      valorRecebido: formaPagamento === 'dinheiro' ? recebido || total : undefined,
      troco: formaPagamento === 'dinheiro' ? troco : undefined,
      cpfNaNota: cpfNaNota.trim() || undefined,
      emitirNfce: nfceHabilitada ? emitirNfce : undefined,
    });
    if (ok) {
      setDescontoStr('');
      setMostrarDesconto(false);
      setValorRecebidoStr('');
      setDividirPessoas(1);
      setCpfNaNota('');
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-2xl shadow-[0_4px_16px_rgba(15,23,42,0.05)] flex flex-col h-full min-h-0 overflow-hidden">
      <div className="px-4 py-3 bg-white border-b border-slate-200 flex items-center justify-between gap-2 shrink-0">
        <div className="flex items-center gap-2">
          <div className="w-7 h-7 rounded-lg bg-sky-50 text-sky-600 flex items-center justify-center">
            <ShoppingCart size={15} />
          </div>
          <span className="font-extrabold text-sm text-slate-900">PDV Balcão</span>
          {carrinho.length > 0 && (
            <span className="px-2 py-0.5 rounded-full bg-sky-100 text-sky-800 text-[11px] font-extrabold">
              {carrinho.reduce((a, b) => a + b.quantidade, 0)}
            </span>
          )}
        </div>
        {carrinho.length > 0 && (
          <button
            type="button"
            onClick={onLimparCarrinho}
            className="text-[11px] font-bold text-rose-600 hover:underline cursor-pointer"
          >
            Limpar
          </button>
        )}
      </div>

      {!sessaoCaixaAberta && (
        <div className="mx-3 mt-2.5 p-2.5 rounded-xl bg-amber-50 border border-amber-200 flex items-center justify-between gap-2 text-[11px] text-amber-900 shrink-0">
          <span className="font-semibold">Caixa fechado neste turno</span>
          <button
            type="button"
            onClick={onAbrirCaixa}
            className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold cursor-pointer"
          >
            Abrir Turno
          </button>
        </div>
      )}

      {/* Itens */}
      <div className="flex-1 overflow-y-auto p-3 space-y-2 bg-slate-50/60">
        {carrinho.length === 0 ? (
          <div className="h-full flex flex-col items-center justify-center text-center py-10 px-4">
            <div className="w-12 h-12 rounded-full bg-sky-50 text-sky-600 flex items-center justify-center mb-2.5">
              <ShoppingCart size={20} />
            </div>
            <div className="text-xs font-bold text-slate-700">Balcão pronto para venda</div>
            <p className="text-[11px] text-slate-500 mt-1 leading-relaxed max-w-[230px]">
              Clique em qualquer peça, acessório ou serviço ao lado para lançar aqui.
            </p>
          </div>
        ) : (
          carrinho.map((it) => {
            const foto = obterFotoProduto?.(it.estoqueItemId, it.codigo);
            return (
              <div
                key={it.id}
                className="bg-white border border-slate-200 rounded-xl p-2.5 space-y-1.5"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    {foto ? (
                      <img
                        src={foto}
                        alt={it.nome}
                        className="w-10 h-10 rounded-lg object-cover border border-slate-200 bg-slate-50 shrink-0"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-lg bg-slate-100 border border-slate-200 text-slate-400 flex items-center justify-center shrink-0">
                        <Package size={16} />
                      </div>
                    )}
                    <div className="min-w-0">
                      <div className="text-xs font-bold text-slate-900 leading-snug line-clamp-2">
                        {it.nome}
                      </div>
                      <div className="text-[10.5px] text-slate-500 font-semibold">
                        {it.quantidade} × {formatarMoeda(it.preco_unitario)}
                      </div>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRemoverItem(it.id)}
                    className="text-slate-400 hover:text-red-600 cursor-pointer shrink-0"
                  >
                    <Trash2 size={13} />
                  </button>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <div className="inline-flex items-center gap-1 border border-slate-200 rounded-lg bg-slate-50 px-1 py-0.5">
                    <button
                      type="button"
                      onClick={() => onAlterarQuantidade(it.id, it.quantidade - 1)}
                      className="w-5 h-5 flex items-center justify-center text-slate-700 cursor-pointer"
                    >
                      <Minus size={12} />
                    </button>
                    <span className="px-2 text-xs font-extrabold">{it.quantidade}</span>
                    <button
                      type="button"
                      onClick={() => onAlterarQuantidade(it.id, it.quantidade + 1)}
                      className="w-5 h-5 flex items-center justify-center text-slate-700 cursor-pointer"
                    >
                      <Plus size={12} />
                    </button>
                  </div>
                  <div className="text-xs font-black text-slate-900">
                    {formatarMoeda(it.subtotal)}
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Pagamento & Totais */}
      {carrinho.length > 0 && (
        <div className="p-3 bg-white border-t border-slate-200 space-y-2.5 shrink-0">
          {podeDarDesconto && (
            <div>
              {!mostrarDesconto && desconto === 0 ? (
                <button
                  type="button"
                  onClick={() => setMostrarDesconto(true)}
                  className="text-[11px] font-bold text-sky-700 hover:underline cursor-pointer"
                >
                  + Desconto
                </button>
              ) : (
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setDescontoStr('');
                      setMostrarDesconto(false);
                    }}
                    className="text-xs font-bold text-slate-600 hover:text-rose-600 cursor-pointer"
                    title="Remover desconto"
                  >
                    Desconto ×
                  </button>
                  <div className="flex items-center gap-1">
                    <select
                      value={tipoDesconto}
                      onChange={(e) => setTipoDesconto(e.target.value as 'valor' | 'percentual')}
                      className="px-1.5 py-1 rounded-lg border border-slate-300 bg-slate-50 text-xs font-bold"
                    >
                      <option value="valor">R$</option>
                      <option value="percentual">%</option>
                    </select>
                    <input
                      type="number"
                      step="0.01"
                      min={0}
                      value={descontoStr}
                      onChange={(e) => setDescontoStr(e.target.value)}
                      placeholder="0,00"
                      className="w-20 px-2 py-1 rounded-lg border border-slate-300 text-xs text-right font-bold"
                    />
                  </div>
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-3 gap-1">
            {FORMAS.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFormaPagamento(f.id)}
                className={`py-1.5 px-1.5 rounded-lg text-[11px] font-bold border cursor-pointer inline-flex items-center justify-center gap-1 ${
                  formaPagamento === f.id
                    ? 'bg-sky-600 text-white border-sky-600'
                    : 'bg-slate-50 text-slate-700 border-slate-200'
                }`}
              >
                <span>{f.icon}</span>
                <span>{f.label}</span>
              </button>
            ))}
          </div>

          {formaPagamento === 'dinheiro' && (
            <div className="flex items-center justify-between gap-2 bg-emerald-50 p-2 rounded-lg border border-emerald-200 text-xs">
              <input
                type="number"
                step="0.01"
                value={valorRecebidoStr}
                onChange={(e) => setValorRecebidoStr(e.target.value)}
                placeholder="Recebido R$"
                className="w-28 px-2 py-1 rounded border border-emerald-300 bg-white font-bold"
              />
              <span className="font-bold text-emerald-900">Troco: {formatarMoeda(troco)}</span>
            </div>
          )}

          {formaPagamento === 'fiado' && (
            <div className="space-y-1.5 bg-slate-50 p-2 rounded-lg border border-slate-200">
              {clientes.length > 6 && (
                <input
                  type="text"
                  value={buscaClienteFiado}
                  onChange={(e) => setBuscaClienteFiado(e.target.value)}
                  placeholder="Filtrar cliente fiado..."
                  className="w-full px-2 py-1 rounded border border-slate-300 bg-white text-xs"
                />
              )}
              <div className="flex gap-1">
                <select
                  value={clienteId}
                  onChange={(e) => setClienteId(e.target.value)}
                  className="flex-1 px-2 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold"
                >
                  <option value="">-- Selecione cliente --</option>
                  {clientesFiadoFiltrados.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.nome} {c.saldoDevedorTotal > 0 ? `(Deve ${formatarMoeda(c.saldoDevedorTotal)})` : ''}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={onAbrirCadastroCliente}
                  className="px-2.5 rounded-lg bg-slate-200 hover:bg-slate-300 text-xs font-bold cursor-pointer"
                  title="Cadastrar novo cliente"
                >
                  +
                </button>
              </div>
            </div>
          )}

          {formaPagamento === 'pix' && (
            <div className="space-y-1.5">
              {isPixOnlinePronto(configPixOnline) && total > 0 ? (
                <CobrancaPixOnlineBox
                  lojaId={lojaId}
                  configPixOnline={configPixOnline}
                  valor={dividirPessoas > 1 ? Number((total / dividirPessoas).toFixed(2)) : total}
                  descricao={`Venda Balcão ${config.nome || 'Assistência'}`}
                  origem="pdv"
                  compacto
                  displayHabilitado={Boolean(configDisplayPix?.ativo)}
                  usarNuvemDisplay={Boolean(configDisplayPix?.ativo && configDisplayPix?.displayToken)}
                  nomeDisplay={configDisplayPix?.nomeExibicao || config.nome}
                  onAbrirConfigPixOnline={onAbrirConfigPixOnline}
                  onPagamentoAprovado={() => {
                    handleFinalizar();
                  }}
                />
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => setMostrarQrPix((v) => !v)}
                    className="w-full py-1 rounded-lg bg-teal-50 border border-teal-300 text-teal-800 text-[11px] font-bold cursor-pointer"
                  >
                    {mostrarQrPix ? 'Ocultar QR Code PIX' : 'Mostrar QR Code PIX na Tela'}
                  </button>
                  {mostrarQrPix && (
                    <PixQrCodeBox
                      chavePix={config.chavePix}
                      nomeRecebedor={config.nome}
                      cidadeRecebedor={config.cidade}
                      valor={dividirPessoas > 1 ? Number((total / dividirPessoas).toFixed(2)) : total}
                      tamanhoQr={118}
                      compacto
                      onAbrirConfigPix={onAbrirConfigPix}
                    />
                  )}
                </>
              )}
            </div>
          )}

          {isMaquininhaPronta(configMaquininha) &&
            suportaFormaNaMaquininha(configMaquininha, formaPagamento) &&
            total > 0 && (
              <CobrancaMaquininhaBox
                lojaId={lojaId}
                configMaquininha={configMaquininha}
                formaPagamento={formaPagamento}
                valor={dividirPessoas > 1 ? Number((total / dividirPessoas).toFixed(2)) : total}
                descricao={`Venda Balcão ${config.nome || 'Assistência'}`}
                compacto
                onAbrirConfigMaquininha={onAbrirConfigMaquininha}
                onPagamentoAprovado={() => {
                  handleFinalizar();
                }}
              />
            )}

          {/* Dividir Conta & CPF na Nota */}
          <div className="flex flex-wrap items-center justify-between gap-1.5 pt-1">
            {formaPagamento !== 'fiado' && (
              <div className="inline-flex items-center gap-1 bg-slate-100 border border-slate-200 rounded-lg px-2 py-1 text-[11px] font-bold text-slate-700">
                <Users size={12} className="text-sky-600" />
                <span>Dividir:</span>
                <select
                  value={dividirPessoas}
                  onChange={(e) => setDividirPessoas(Math.max(1, Number(e.target.value) || 1))}
                  className="bg-transparent font-extrabold text-slate-900 outline-none cursor-pointer"
                >
                  <option value={1}>1x (Integral)</option>
                  {[2, 3, 4, 5, 6, 8, 10].map((n) => (
                    <option key={n} value={n}>
                      {n} pessoas
                    </option>
                  ))}
                </select>
              </div>
            )}

            <input
              type="text"
              value={cpfNaNota}
              onChange={(e) => setCpfNaNota(mascaraCpfCnpj(e.target.value))}
              placeholder="CPF/CNPJ na nota (opc.)"
              className="flex-1 min-w-[135px] px-2 py-1 rounded-lg border border-slate-200 bg-slate-50 text-[11px] font-semibold outline-none focus:border-sky-500"
            />
          </div>

          {dividirPessoas > 1 && formaPagamento !== 'fiado' && (
            <div className="px-2.5 py-1.5 rounded-lg bg-sky-50 border border-sky-200 text-xs font-extrabold text-sky-900 flex items-center justify-between">
              <span>Valor por pessoa ({dividirPessoas}x):</span>
              <span>{formatarMoeda(total / dividirPessoas)}</span>
            </div>
          )}

          {nfceHabilitada && (
            <label className="flex items-center gap-2 px-2.5 py-1.5 rounded-lg bg-sky-50/70 border border-sky-200 text-[11px] font-bold text-sky-900 cursor-pointer">
              <input
                type="checkbox"
                checked={emitirNfce}
                onChange={(e) => setEmitirNfce(e.target.checked)}
                className="accent-sky-600"
              />
              <span>Emitir NFC-e automaticamente ao finalizar</span>
            </label>
          )}

          <div className="pt-1 border-t border-slate-200 space-y-0.5">
            {desconto > 0 && (
              <div className="flex items-center justify-between text-[11px] text-slate-500">
                <span>Subtotal {formatarMoeda(subtotal)}</span>
                <span className="text-rose-600 font-bold">Desc: -{formatarMoeda(desconto)}</span>
              </div>
            )}
            <div className="flex items-center justify-between text-base font-black text-slate-900">
              <span>Total</span>
              <span className="text-emerald-700">{formatarMoeda(total)}</span>
            </div>
          </div>

          <button
            type="button"
            onClick={handleFinalizar}
            className="w-full py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-sm cursor-pointer shadow-xs"
          >
            Finalizar Venda Balcão
          </button>
        </div>
      )}
    </div>
  );
};
