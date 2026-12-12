import React, { useMemo, useState } from 'react';
import { Check, Copy, FileText, MessageCircle, Printer, QrCode, X } from 'lucide-react';
import { ConfigAssistencia, ConfigFiscalAssistencia, Venda } from '../types';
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

interface CupomVendaModalProps {
  visivel: boolean;
  venda: Venda | null;
  config: ConfigAssistencia;
  configFiscal?: ConfigFiscalAssistencia;
  telefoneCliente?: string;
  onFechar: () => void;
  onAbrirConfigPix?: () => void;
  onAbrirConfigFiscal?: () => void;
}

export const CupomVendaModal: React.FC<CupomVendaModalProps> = ({
  visivel,
  venda,
  config,
  configFiscal,
  telefoneCliente,
  onFechar,
  onAbrirConfigPix,
  onAbrirConfigFiscal,
}) => {
  const [larguraBobina, setLarguraBobina] = useState<'80mm' | '58mm'>('80mm');
  const [copiadoTexto, setCopiadoTexto] = useState(false);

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
        <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-center gap-2">
            <FileText size={15} className="text-sky-600 shrink-0" />
            <div>
              <div className="font-extrabold text-slate-900">
                NFC-e / Nota Fiscal{' '}
                {configFiscal?.habilitado ? (
                  <span className="text-emerald-700">
                    ({configFiscal.ambiente === 'producao' ? 'Produção' : 'Homologação'})
                  </span>
                ) : (
                  <span className="text-slate-500">(Não configurada)</span>
                )}
              </div>
              <div className="text-[11px] text-slate-500">
                {configFiscal?.habilitado
                  ? `Série ${configFiscal.serieNfce || 1} • Próx. Nº ${configFiscal.proximoNumeroNfce || 1}${
                      venda.cpfNaNota ? ` • Doc: ${venda.cpfNaNota}` : ''
                    }`
                  : 'Configure CNPJ, IE e CSC em Configurações → Pagamentos & Fiscal.'}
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
