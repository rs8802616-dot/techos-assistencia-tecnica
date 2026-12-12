import React, { useMemo, useState } from 'react';
import { Check, Copy, ExternalLink, FileText, Loader2, MessageCircle, Printer, QrCode, RefreshCw, X, XCircle } from 'lucide-react';
import { ConfigAssistencia, ConfigFiscalAssistencia, ItemEstoque, NfceRegistro, Venda } from '../types';
import {
  formatarMoeda,
  formatarNumeroOs,
  formatarNumeroVenda,
  gerarLinkWhatsApp,
} from '../utils/formatters';
import { formatarDataIsoParaBr } from '../lib/dateUtils';
import { imprimirCupomTermico } from '../utils/impressaoTermica';
import { gerarPayloadPix, gerarQrCodeSvgDataUrl } from '../utils/pixUtils';
import { PixQrCodeBox } from './PixQrCodeBox';
import { useVoltarHierarquico } from '../hooks/useVoltarHierarquico';
import {
  cancelarNfceVenda,
  consultarNfceVenda,
  emitirNfceVenda,
  validarProntidaoFiscal,
} from '../lib/focusNfeService';

interface CupomVendaModalProps {
  visivel: boolean;
  venda: Venda | null;
  config: ConfigAssistencia;
  configFiscal?: ConfigFiscalAssistencia;
  estoque?: ItemEstoque[];
  lojaId?: string;
  telefoneCliente?: string;
  onFechar: () => void;
  onAbrirConfigPix?: () => void;
  onAbrirConfigFiscal?: () => void;
  onAtualizarVendaNfce?: (vendaId: string, nfce: NfceRegistro, proximoNumeroFiscal?: number) => void;
}

export const CupomVendaModal: React.FC<CupomVendaModalProps> = ({
  visivel,
  venda,
  config,
  configFiscal,
  estoque = [],
  lojaId = 'loja-matriz',
  telefoneCliente,
  onFechar,
  onAbrirConfigPix,
  onAbrirConfigFiscal,
  onAtualizarVendaNfce,
}) => {
  const [larguraBobina, setLarguraBobina] = useState<'80mm' | '58mm'>('80mm');
  const [copiadoTexto, setCopiadoTexto] = useState(false);
  const [emitindoNfce, setEmitindoNfce] = useState(false);
  const [consultandoNfce, setConsultandoNfce] = useState(false);
  const [cancelandoNfce, setCancelandoNfce] = useState(false);
  const [justificativaCancelamento, setJustificativaCancelamento] = useState('');
  const [mostrarFormCancelamento, setMostrarFormCancelamento] = useState(false);
  const [feedbackNfce, setFeedbackNfce] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null);

  useVoltarHierarquico(visivel && Boolean(venda), onFechar);

  const qrTermicoUrl = useMemo(() => {
    if (!venda || venda.formaPagamento !== 'pix' || !config.chavePix?.trim()) return '';
    try {
      const payload = gerarPayloadPix({
        chavePix: config.chavePix,
        nomeRecebedor: config.nome || 'ASSISTENCIA',
        cidadeRecebedor: config.cidade || 'BRASIL',
        valor: venda.valorTotal,
        txid: venda.osNumero ? `OS${venda.osNumero}` : `V${venda.numeroVenda}`,
      });
      return gerarQrCodeSvgDataUrl(payload, 128);
    } catch {
      return '';
    }
  }, [venda, config.chavePix, config.nome, config.cidade]);

  if (!visivel || !venda) return null;

  const numVenda = formatarNumeroVenda(venda.numeroVenda);
  const textoWhats = [
    `🧾 *COMPROVANTE DE ATENDIMENTO ${numVenda}*`,
    `*${config.nome}*`,
    config.cnpjOuCpf ? `CNPJ/CPF: ${config.cnpjOuCpf}` : '',
    venda.osNumero ? `🔧 Referente à *${formatarNumeroOs(venda.osNumero)}*` : '',
    `📅 Data: ${formatarDataIsoParaBr(venda.data)} às ${venda.hora}`,
    venda.cpfNaNota ? `🪪 CPF/CNPJ na Nota: ${venda.cpfNaNota}` : '',
    '',
    ...venda.itens.map((i) => `• ${i.quantidade}x ${i.nome} — ${formatarMoeda(i.subtotal)}`),
    '',
    venda.desconto > 0 ? `🏷️ Desconto: -${formatarMoeda(venda.desconto)}` : '',
    `💰 *Total Pago: ${formatarMoeda(venda.valorTotal)}*`,
    `💳 Forma: ${venda.formaPagamento.toUpperCase()}`,
    venda.formaPagamento === 'pix' && config.chavePix
      ? `💠 Chave PIX: ${config.chavePix}`
      : '',
  ]
    .filter(Boolean)
    .join('\n');

  const urlWhats = telefoneCliente?.trim()
    ? gerarLinkWhatsApp(telefoneCliente, textoWhats)
    : `https://wa.me/?text=${encodeURIComponent(textoWhats)}`;

  return (
    <div className="modal-overlay" onClick={onFechar}>
      <div
        className="modal-container max-w-lg max-h-[92vh] overflow-y-auto space-y-3"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 pb-2">
          <h3 className="font-black text-base text-slate-900">Comprovante {numVenda}</h3>
          <button type="button" onClick={onFechar} className="btn-fechar-modal">
            <X size={16} />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex gap-1.5">
            {(['80mm', '58mm'] as const).map((b) => (
              <button
                key={b}
                type="button"
                onClick={() => setLarguraBobina(b)}
                className={`px-2.5 py-1 rounded-lg text-xs font-bold cursor-pointer ${
                  larguraBobina === b
                    ? 'bg-sky-600 text-white'
                    : 'bg-slate-100 text-slate-700 border border-slate-300'
                }`}
              >
                Bobina {b}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() =>
              imprimirCupomTermico('area-cupom-venda', larguraBobina, `Comprovante_${numVenda}`)
            }
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer"
          >
            <Printer size={14} />
            <span>Imprimir</span>
          </button>
        </div>

        <div className="flex justify-center">
          <div
            id="area-cupom-venda"
            className="cupom-termico-box"
            style={{ width: larguraBobina === '58mm' ? '265px' : '336px' }}
          >
            <div className="text-center">
              <h4 className="font-black text-sm uppercase">{config.nome}</h4>
              {config.cnpjOuCpf && <p>CNPJ/CPF: {config.cnpjOuCpf}</p>}
              {config.telefone && <p>Tel: {config.telefone}</p>}
              <div className="cupom-divisor" />
              <p className="font-black">
                COMPROVANTE {numVenda}{' '}
                {venda.osNumero ? `(${formatarNumeroOs(venda.osNumero)})` : ''}
              </p>
              <p>
                {formatarDataIsoParaBr(venda.data)} - {venda.hora}
              </p>
              {venda.clienteNome && <p>Cliente: {venda.clienteNome}</p>}
              {venda.cpfNaNota && <p>CPF/CNPJ Nota: {venda.cpfNaNota}</p>}
              <div className="cupom-divisor" />
            </div>

            {venda.itens.map((it, idx) => (
              <div key={idx} className="flex justify-between gap-2">
                <span>
                  {it.quantidade}x {it.nome}
                </span>
                <span className="whitespace-nowrap">{formatarMoeda(it.subtotal)}</span>
              </div>
            ))}

            <div className="cupom-divisor" />
            <div className="flex justify-between">
              <span>Subtotal:</span>
              <span>{formatarMoeda(venda.subtotal)}</span>
            </div>
            {venda.desconto > 0 && (
              <div className="flex justify-between">
                <span>Desconto:</span>
                <span>-{formatarMoeda(venda.desconto)}</span>
              </div>
            )}
            <div className="flex justify-between font-black text-sm pt-1">
              <span>TOTAL:</span>
              <span>{formatarMoeda(venda.valorTotal)}</span>
            </div>
            <p className="mt-1">
              <b>Pagamento:</b> {venda.formaPagamento.toUpperCase()}
            </p>
            {venda.troco && venda.troco > 0 ? (
              <p>
                <b>Troco:</b> {formatarMoeda(venda.troco)}
              </p>
            ) : null}

            {qrTermicoUrl && (
              <div className="mt-2 pt-2 border-t border-dashed border-slate-400 text-center">
                <p className="text-[10px] font-bold mb-1">PAGUE COM PIX QR CODE:</p>
                <img
                  src={qrTermicoUrl}
                  alt="QR Code PIX"
                  className="mx-auto"
                  style={{ width: '112px', height: '112px' }}
                />
                <p className="text-[9px] mt-0.5 break-all">Chave: {config.chavePix}</p>
              </div>
            )}

            <div className="cupom-divisor" />
            <p className="text-center text-[10px]">Obrigado pela preferência!</p>
          </div>
        </div>

        {/* Bloco PIX QR Code + Copia e Cola sempre visível quando pagamento for PIX */}
        {venda.formaPagamento === 'pix' && (
          <div className="space-y-1.5">
            <div className="flex items-center gap-1.5 text-xs font-extrabold text-teal-900">
              <QrCode size={14} />
              <span>Pagamento PIX — QR Code &amp; Copia e Cola</span>
            </div>
            <PixQrCodeBox
              chavePix={config.chavePix}
              nomeRecebedor={config.nome}
              cidadeRecebedor={config.cidade}
              valor={venda.valorTotal}
              txid={venda.osNumero ? `OS${venda.osNumero}` : `V${venda.numeroVenda}`}
              compacto
              onAbrirConfigPix={onAbrirConfigPix}
            />
          </div>
        )}

        {/* Bloco NFC-e / Fiscal */}
        <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5 text-xs">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <FileText size={15} className="text-sky-600 shrink-0" />
              <div>
                <div className="font-extrabold text-slate-900">
                  NFC-e / Nota Fiscal{' '}
                  {configFiscal?.habilitado ? (
                    <span className="text-emerald-700">
                      ({configFiscal.provedorFiscal === 'nuvem_fiscal' ? 'Nuvem Fiscal' : 'Focus NFe'} •{' '}
                      {configFiscal.ambiente === 'producao' ? 'Produção' : 'Homologação'})
                    </span>
                  ) : (
                    <span className="text-slate-500">(Não configurada)</span>
                  )}
                </div>
                <div className="text-[11px] text-slate-500">
                  {venda.nfce?.status === 'autorizado'
                    ? `Autorizada${venda.nfce.numero ? ` • Nº ${venda.nfce.numero}` : ''}${venda.nfce.serie ? ` Série ${venda.nfce.serie}` : ''}`
                    : venda.nfce?.status === 'processando_autorizacao'
                      ? `Processando na SEFAZ${venda.nfce.ref ? ` (${venda.nfce.ref})` : ''}`
                      : venda.nfce?.status === 'cancelado'
                        ? 'NFC-e Cancelada na SEFAZ'
                        : venda.nfce?.status === 'erro_autorizacao'
                          ? `Rejeitada: ${venda.nfce.mensagemSefaz || 'Verifique os dados fiscais'}`
                          : configFiscal?.habilitado
                            ? `Série ${configFiscal.serieNfce || 1} • Próx. Nº ${configFiscal.proximoNumeroNfce || 1}${
                                venda.cpfNaNota ? ` • Doc: ${venda.cpfNaNota}` : ''
                              }`
                            : 'Configure CNPJ, IE, Token/Credenciais e CSC em Configurações → Pagamentos & Fiscal.'}
                </div>
              </div>
            </div>
            {onAbrirConfigFiscal && (
              <button
                type="button"
                onClick={onAbrirConfigFiscal}
                className="px-2.5 py-1 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 text-[11px] font-bold cursor-pointer"
              >
                {configFiscal?.habilitado ? 'Config. Fiscal' : 'Configurar NFC-e'}
              </button>
            )}
          </div>

          {configFiscal?.habilitado && (
            <div className="flex flex-wrap items-center gap-2">
              {(!venda.nfce || venda.nfce.status === 'erro_autorizacao') && (
                <button
                  type="button"
                  disabled={emitindoNfce}
                  onClick={async () => {
                    const prontidao = validarProntidaoFiscal(config, configFiscal);
                    if (!prontidao.pronto) {
                      setFeedbackNfce({
                        tipo: 'erro',
                        texto: `Pendências fiscais: ${prontidao.pendencias.join(', ')}`,
                      });
                      return;
                    }
                    setEmitindoNfce(true);
                    setFeedbackNfce(null);
                    try {
                      const resp = await emitirNfceVenda(
                        venda,
                        config,
                        configFiscal,
                        estoque,
                        lojaId,
                        venda.cpfNaNota
                      );
                      if (resp.sucesso && resp.ref) {
                        const registro: NfceRegistro = {
                          ref: resp.ref,
                          ambiente: resp.ambiente || configFiscal.ambiente || 'homologacao',
                          status: resp.status || 'processando_autorizacao',
                          numero: resp.numero,
                          serie: resp.serie,
                          chave: resp.chave,
                          danfeUrl: resp.danfeUrl,
                          xmlUrl: resp.xmlUrl,
                          qrcodeUrl: resp.qrcodeUrl,
                          mensagemSefaz: resp.mensagemSefaz || resp.mensagem,
                          emitidoEm: new Date().toISOString(),
                        };
                        onAtualizarVendaNfce?.(
                          venda.id,
                          registro,
                          resp.status === 'autorizado' ? (configFiscal.proximoNumeroNfce || 1) + 1 : undefined
                        );
                        setFeedbackNfce({
                          tipo: 'ok',
                          texto:
                            resp.status === 'autorizado'
                              ? 'NFC-e autorizada pela SEFAZ!'
                              : resp.mensagemSefaz || 'NFC-e enviada para processamento na SEFAZ.',
                        });
                      } else {
                        setFeedbackNfce({
                          tipo: 'erro',
                          texto: resp.erro || resp.mensagemSefaz || 'Falha ao emitir NFC-e.',
                        });
                      }
                    } finally {
                      setEmitindoNfce(false);
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white font-extrabold text-[11px] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {emitindoNfce ? <Loader2 size={13} className="animate-spin" /> : <FileText size={13} />}
                  <span>{emitindoNfce ? 'Emitindo...' : venda.nfce?.status === 'erro_autorizacao' ? 'Reenviar NFC-e' : 'Emitir NFC-e'}</span>
                </button>
              )}

              {venda.nfce?.ref && (venda.nfce.status === 'processando_autorizacao' || venda.nfce.status === 'autorizado') && (
                <button
                  type="button"
                  disabled={consultandoNfce}
                  onClick={async () => {
                    if (!venda.nfce?.ref) return;
                    setConsultandoNfce(true);
                    setFeedbackNfce(null);
                    try {
                      const resp = await consultarNfceVenda(venda.nfce.ref, configFiscal, lojaId);
                      if (resp.sucesso) {
                        const atualizado: NfceRegistro = {
                          ...venda.nfce,
                          status: resp.status || venda.nfce.status,
                          numero: resp.numero || venda.nfce.numero,
                          serie: resp.serie || venda.nfce.serie,
                          chave: resp.chave || venda.nfce.chave,
                          danfeUrl: resp.danfeUrl || venda.nfce.danfeUrl,
                          xmlUrl: resp.xmlUrl || venda.nfce.xmlUrl,
                          qrcodeUrl: resp.qrcodeUrl || venda.nfce.qrcodeUrl,
                          mensagemSefaz: resp.mensagemSefaz || resp.mensagem || venda.nfce.mensagemSefaz,
                        };
                        onAtualizarVendaNfce?.(venda.id, atualizado);
                        setFeedbackNfce({
                          tipo: 'ok',
                          texto: `Status atualizado: ${atualizado.status}${atualizado.mensagemSefaz ? ` — ${atualizado.mensagemSefaz}` : ''}`,
                        });
                      } else {
                        setFeedbackNfce({
                          tipo: 'erro',
                          texto: resp.erro || 'Não foi possível consultar a NFC-e.',
                        });
                      }
                    } finally {
                      setConsultandoNfce(false);
                    }
                  }}
                  className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-slate-800 font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                >
                  <RefreshCw size={12} className={consultandoNfce ? 'animate-spin' : ''} />
                  <span>Atualizar Status</span>
                </button>
              )}

              {venda.nfce?.danfeUrl && (
                <a
                  href={venda.nfce.danfeUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-[11px] inline-flex items-center gap-1 no-underline"
                >
                  <ExternalLink size={12} />
                  <span>Abrir DANFE</span>
                </a>
              )}

              {venda.nfce?.status === 'autorizado' && venda.nfce?.ref && (
                <button
                  type="button"
                  onClick={() => setMostrarFormCancelamento((v) => !v)}
                  className="px-2.5 py-1.5 rounded-lg bg-rose-50 border border-rose-200 hover:bg-rose-100 text-rose-700 font-bold text-[11px] inline-flex items-center gap-1 cursor-pointer"
                >
                  <XCircle size={12} />
                  <span>Cancelar NFC-e</span>
                </button>
              )}
            </div>
          )}

          {mostrarFormCancelamento && venda.nfce?.ref && configFiscal && (
            <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 space-y-2">
              <label className="block text-[11px] font-bold text-rose-800">
                Justificativa do cancelamento (mínimo 15 caracteres):
              </label>
              <input
                type="text"
                value={justificativaCancelamento}
                onChange={(e) => setJustificativaCancelamento(e.target.value)}
                placeholder="Ex.: Erro de digitação no valor ou desistência do cliente"
                className="w-full px-2.5 py-1.5 rounded-lg border border-rose-300 bg-white text-slate-900 text-xs"
              />
              <div className="flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setMostrarFormCancelamento(false)}
                  className="px-2.5 py-1 rounded-lg bg-white border border-slate-300 text-slate-700 text-[11px] font-bold cursor-pointer"
                >
                  Voltar
                </button>
                <button
                  type="button"
                  disabled={cancelandoNfce || justificativaCancelamento.trim().length < 15}
                  onClick={async () => {
                    if (!venda.nfce?.ref) return;
                    setCancelandoNfce(true);
                    setFeedbackNfce(null);
                    try {
                      const resp = await cancelarNfceVenda(
                        venda.nfce.ref,
                        justificativaCancelamento.trim(),
                        configFiscal,
                        lojaId
                      );
                      if (resp.sucesso) {
                        onAtualizarVendaNfce?.(venda.id, {
                          ...venda.nfce,
                          status: 'cancelado',
                          mensagemSefaz: resp.mensagemSefaz || 'Cancelada',
                        });
                        setMostrarFormCancelamento(false);
                        setJustificativaCancelamento('');
                        setFeedbackNfce({ tipo: 'ok', texto: 'NFC-e cancelada com sucesso!' });
                      } else {
                        setFeedbackNfce({
                          tipo: 'erro',
                          texto: resp.erro || 'Não foi possível cancelar a NFC-e.',
                        });
                      }
                    } finally {
                      setCancelandoNfce(false);
                    }
                  }}
                  className="px-3 py-1 rounded-lg bg-rose-600 hover:bg-rose-700 disabled:opacity-50 text-white text-[11px] font-extrabold cursor-pointer"
                >
                  {cancelandoNfce ? 'Cancelando...' : 'Confirmar Cancelamento'}
                </button>
              </div>
            </div>
          )}

          {feedbackNfce && (
            <div
              className={`p-2 rounded-lg text-[11px] font-bold ${
                feedbackNfce.tipo === 'ok'
                  ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                  : 'bg-rose-50 border border-rose-200 text-rose-800'
              }`}
            >
              {feedbackNfce.texto}
            </div>
          )}
        </div>

        {/* Ações WhatsApp + Copiar Texto */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <a
            href={urlWhats}
            target="_blank"
            rel="noopener noreferrer"
            className="py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs inline-flex items-center justify-center gap-1.5 no-underline"
          >
            <MessageCircle size={15} />
            <span>Enviar no WhatsApp</span>
          </a>

          <button
            type="button"
            onClick={() => {
              navigator.clipboard?.writeText(textoWhats).catch(() => {});
              setCopiadoTexto(true);
              setTimeout(() => setCopiadoTexto(false), 2000);
            }}
            className="py-2 rounded-xl bg-slate-100 hover:bg-slate-200 border border-slate-300 text-slate-800 font-extrabold text-xs inline-flex items-center justify-center gap-1.5 cursor-pointer"
          >
            {copiadoTexto ? <Check size={14} className="text-emerald-700" /> : <Copy size={14} />}
            <span>{copiadoTexto ? 'Comprovante Copiado!' : 'Copiar Comprovante'}</span>
          </button>
        </div>
      </div>
    </div>
  );
};
