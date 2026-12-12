import React, { useEffect, useState } from 'react';
import { CheckCircle2, ShieldCheck, Wallet, X } from 'lucide-react';
import { Cliente, ConfigAssistencia, FormaPagamento, OrdemServico } from '../types';
import { formatarMoeda, formatarNumeroOs } from '../utils/formatters';
import { adicionarDiasIso, formatarDataIsoParaBr, obterDataLocalISO } from '../lib/dateUtils';
import { PixQrCodeBox } from './PixQrCodeBox';
import { CobrancaPixOnlineBox } from './CobrancaPixOnlineBox';
import { CobrancaMaquininhaBox } from './CobrancaMaquininhaBox';
import { ConfigPixOnline, isPixOnlinePronto } from '../lib/pixOnlineClient';
import { ConfigMaquininha, isMaquininhaPronta, suportaFormaNaMaquininha } from '../lib/maquininhaClient';
import { ConfigDisplayPix } from '../lib/displayPixClient';
import { AssinaturaCanvas } from './AssinaturaCanvas';
import { useVoltarHierarquico } from '../hooks/useVoltarHierarquico';

interface FinalizarOsModalProps {
  visivel: boolean;
  os: OrdemServico | null;
  config: ConfigAssistencia;
  cliente?: Cliente | null;
  sessaoCaixaAberta: boolean;
  lojaId?: string;
  configPixOnline?: ConfigPixOnline | null;
  configMaquininha?: ConfigMaquininha | null;
  configDisplayPix?: ConfigDisplayPix | null;
  onAbrirCaixa: () => void;
  onFechar: () => void;
  onConfirmarFinalizacao: (dados: {
    os: OrdemServico;
    formaPagamento: FormaPagamento;
    valorRecebido?: number;
    troco?: number;
    garantiaDias: number;
    cpfNaNota?: string;
    assinaturaEntregaBase64?: string;
    imprimirDepois: boolean;
  }) => void;
}

export const FinalizarOsModal: React.FC<FinalizarOsModalProps> = ({
  visivel,
  os,
  config,
  cliente,
  sessaoCaixaAberta,
  lojaId,
  configPixOnline,
  configMaquininha,
  configDisplayPix,
  onAbrirCaixa,
  onFechar,
  onConfirmarFinalizacao,
}) => {
  const [formaPagamento, setFormaPagamento] = useState<FormaPagamento>('pix');
  const [valorRecebidoStr, setValorRecebidoStr] = useState<string>('');
  const [garantiaDias, setGarantiaDias] = useState<number>(90);
  const [cpfNaNota, setCpfNaNota] = useState<string>('');
  const [assinaturaEntregaBase64, setAssinaturaEntregaBase64] = useState<string>('');
  const [erro, setErro] = useState<string>('');

  useVoltarHierarquico(visivel && Boolean(os), onFechar);

  useEffect(() => {
    if (!visivel || !os) return;
    setFormaPagamento('pix');
    setValorRecebidoStr(os.valorRestante > 0 ? os.valorRestante.toFixed(2) : '0');
    setGarantiaDias(os.garantiaDias ?? config.garantiaPadraoDias ?? 90);
    setCpfNaNota(os.clienteCpf || '');
    setAssinaturaEntregaBase64(os.assinaturaEntregaBase64 || '');
    setErro('');
  }, [visivel, os, config.garantiaPadraoDias]);

  if (!visivel || !os) return null;

  const valorCobrar = os.valorRestante;
  const valorRecebidoNum = parseFloat(valorRecebidoStr.replace(',', '.')) || 0;
  const troco =
    formaPagamento === 'dinheiro' && valorRecebidoNum > valorCobrar
      ? Number((valorRecebidoNum - valorCobrar).toFixed(2))
      : 0;
  const dataGarantiaAte = adicionarDiasIso(obterDataLocalISO(), Math.max(0, garantiaDias));

  const handleConfirmar = (imprimirDepois: boolean) => {
    if (formaPagamento === 'dinheiro' && valorCobrar > 0 && valorRecebidoNum < valorCobrar) {
      setErro('O valor recebido em dinheiro não pode ser menor que o saldo restante.');
      return;
    }
    if (formaPagamento === 'fiado' && cliente?.limiteFiado && cliente.limiteFiado > 0) {
      if (cliente.saldoDevedorTotal + valorCobrar > cliente.limiteFiado) {
        setErro(
          `Limite de fiado excedido para ${cliente.nome} (Limite: ${formatarMoeda(cliente.limiteFiado)}).`
        );
        return;
      }
    }
    onConfirmarFinalizacao({
      os,
      formaPagamento,
      valorRecebido: formaPagamento === 'dinheiro' ? valorRecebidoNum : undefined,
      troco: formaPagamento === 'dinheiro' ? troco : undefined,
      garantiaDias,
      cpfNaNota: cpfNaNota.trim() || undefined,
      assinaturaEntregaBase64: assinaturaEntregaBase64 || undefined,
      imprimirDepois,
    });
  };

  return (
    <div className="modal-overlay" onClick={onFechar}>
      <div className="modal-container max-w-lg max-h-[92vh] overflow-y-auto space-y-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
          <div className="flex items-center gap-2">
            <Wallet className="text-emerald-600" size={20} />
            <h3 className="font-black text-base text-slate-900">
              Finalizar & Entregar {formatarNumeroOs(os.numero)}
            </h3>
          </div>
          <button type="button" onClick={onFechar} className="btn-fechar-modal">
            <X size={16} />
          </button>
        </div>

        {!sessaoCaixaAberta && (
          <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 flex items-center justify-between gap-2 text-xs text-amber-900">
            <span>
              <b>Aviso:</b> O turno de caixa está fechado. Você pode abrir o caixa antes ou finalizar assim mesmo.
            </span>
            <button
              type="button"
              onClick={onAbrirCaixa}
              className="px-2.5 py-1.5 rounded-lg bg-amber-600 text-white font-bold cursor-pointer shrink-0"
            >
              Abrir Caixa
            </button>
          </div>
        )}

        <div className="bg-slate-50 border border-slate-200 rounded-xl p-3 space-y-1 text-xs">
          <div className="flex justify-between">
            <span className="text-slate-600">Cliente:</span>
            <b className="text-slate-900">{os.clienteNome}</b>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-600">Aparelho:</span>
            <b className="text-slate-900">
              {os.aparelho.marca} {os.aparelho.modelo}
            </b>
          </div>
          <div className="flex justify-between">
            <span className="text-slate-600">Valor Total da OS:</span>
            <b className="text-slate-900">{formatarMoeda(os.valorTotal)}</b>
          </div>
          {os.sinalPago > 0 && (
            <div className="flex justify-between text-amber-800">
              <span>Sinal já abatido:</span>
              <b>-{formatarMoeda(os.sinalPago)}</b>
            </div>
          )}
          <div className="flex justify-between pt-1.5 border-t border-slate-200 text-base font-black text-emerald-700">
            <span>Saldo a Receber:</span>
            <span>{formatarMoeda(valorCobrar)}</span>
          </div>
        </div>

        {/* Forma de Pagamento */}
        <div>
          <label className="rotulo-campo">Forma de Pagamento</label>
          <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
            {(
              [
                { id: 'pix', label: '📱 PIX' },
                { id: 'dinheiro', label: '💵 Dinheiro' },
                { id: 'cartao_credito', label: '💳 Crédito' },
                { id: 'cartao_debito', label: '🏧 Débito' },
                { id: 'fiado', label: '📒 Fiado' },
              ] as const
            ).map((fp) => (
              <button
                key={fp.id}
                type="button"
                onClick={() => {
                  setFormaPagamento(fp.id);
                  setErro('');
                }}
                className={`py-2 px-2 rounded-lg text-xs font-bold border cursor-pointer ${
                  formaPagamento === fp.id
                    ? 'bg-sky-600 text-white border-sky-600'
                    : 'bg-white text-slate-700 border-slate-300'
                }`}
              >
                {fp.label}
              </button>
            ))}
          </div>
        </div>

        {formaPagamento === 'pix' && valorCobrar > 0 && (
          isPixOnlinePronto(configPixOnline) ? (
            <CobrancaPixOnlineBox
              lojaId={lojaId}
              configPixOnline={configPixOnline}
              valor={valorCobrar}
              descricao={`OS #${os.numero} - ${os.clienteNome}`}
              origem="comanda"
              compacto
              displayHabilitado={Boolean(configDisplayPix?.ativo)}
              usarNuvemDisplay={Boolean(configDisplayPix?.ativo && configDisplayPix?.displayToken)}
              nomeDisplay={configDisplayPix?.nomeExibicao || config.nome}
              onPagamentoAprovado={() => {
                handleConfirmar(true);
              }}
            />
          ) : (
            <PixQrCodeBox
              chavePix={config.chavePix}
              nomeRecebedor={config.nome}
              cidadeRecebedor={config.cidade}
              valor={valorCobrar}
              txid={`OS${os.numero}`}
              compacto
            />
          )
        )}

        {isMaquininhaPronta(configMaquininha) &&
          suportaFormaNaMaquininha(configMaquininha, formaPagamento) &&
          valorCobrar > 0 && (
            <CobrancaMaquininhaBox
              lojaId={lojaId}
              configMaquininha={configMaquininha}
              formaPagamento={formaPagamento}
              valor={valorCobrar}
              descricao={`OS #${os.numero} - ${os.clienteNome}`}
              referenciaExterna={`OS${os.numero}`}
              compacto
              onPagamentoAprovado={() => {
                handleConfirmar(true);
              }}
            />
          )}

        {formaPagamento === 'dinheiro' && (
          <div className="grid grid-cols-2 gap-3 bg-emerald-50 border border-emerald-200 rounded-xl p-3">
            <div>
              <label className="rotulo-campo">Valor Recebido (R$)</label>
              <input
                type="number"
                step="0.01"
                className="input-modal font-bold"
                value={valorRecebidoStr}
                onChange={(e) => setValorRecebidoStr(e.target.value)}
              />
            </div>
            <div className="flex flex-col justify-center items-end">
              <span className="text-xs text-emerald-800 font-bold">Troco</span>
              <span className="text-lg font-black text-emerald-900">{formatarMoeda(troco)}</span>
            </div>
          </div>
        )}

        {/* Garantia */}
        <div className="grid grid-cols-2 gap-3 items-end">
          <div>
            <label className="rotulo-campo flex items-center gap-1">
              <ShieldCheck size={13} className="text-sky-600" />
              <span>Garantia (Dias)</span>
            </label>
            <input
              type="number"
              min={0}
              className="input-modal font-bold"
              value={garantiaDias}
              onChange={(e) => setGarantiaDias(Math.max(0, Number(e.target.value) || 0))}
            />
          </div>
          <div className="text-xs bg-sky-50 border border-sky-200 rounded-lg p-2.5 text-sky-900 font-semibold">
            Válida até: <b>{formatarDataIsoParaBr(dataGarantiaAte)}</b>
          </div>
        </div>

        <AssinaturaCanvas
          valor={assinaturaEntregaBase64}
          onChange={setAssinaturaEntregaBase64}
          titulo="Assinatura na Retirada (Opcional)"
          altura={95}
        />

        {erro && (
          <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs font-bold">
            {erro}
          </div>
        )}

        <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-slate-200">
          <button type="button" onClick={onFechar} className="btn-cancelar">
            Voltar
          </button>
          <button
            type="button"
            onClick={() => handleConfirmar(false)}
            className="px-4 py-2.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold cursor-pointer"
          >
            Concluir Sem Imprimir
          </button>
          <button
            type="button"
            onClick={() => handleConfirmar(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer"
          >
            <CheckCircle2 size={15} />
            <span>Receber & Imprimir Recibo</span>
          </button>
        </div>
      </div>
    </div>
  );
};
