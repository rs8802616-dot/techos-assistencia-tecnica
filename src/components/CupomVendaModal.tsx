import React, { useState } from 'react';
import { MessageCircle, Printer, X } from 'lucide-react';
import { ConfigAssistencia, Venda } from '../types';
import { formatarMoeda, formatarNumeroOs, formatarNumeroVenda, gerarLinkWhatsApp } from '../utils/formatters';
import { formatarDataIsoParaBr } from '../lib/dateUtils';
import { imprimirCupomTermico } from '../utils/impressaoTermica';
import { PixQrCodeBox } from './PixQrCodeBox';
import { useVoltarHierarquico } from '../hooks/useVoltarHierarquico';

interface CupomVendaModalProps {
  visivel: boolean;
  venda: Venda | null;
  config: ConfigAssistencia;
  telefoneCliente?: string;
  onFechar: () => void;
}

export const CupomVendaModal: React.FC<CupomVendaModalProps> = ({
  visivel,
  venda,
  config,
  telefoneCliente,
  onFechar,
}) => {
  const [larguraBobina, setLarguraBobina] = useState<'80mm' | '58mm'>('80mm');

  useVoltarHierarquico(visivel && Boolean(venda), onFechar);

  if (!visivel || !venda) return null;

  const numVenda = formatarNumeroVenda(venda.numeroVenda);
  const textoWhats = [
    `🧾 *COMPROVANTE DE ATENDIMENTO ${numVenda}*`,
    `*${config.nome}*`,
    venda.osNumero ? `🔧 Referente à *${formatarNumeroOs(venda.osNumero)}*` : '',
    `📅 Data: ${formatarDataIsoParaBr(venda.data)} às ${venda.hora}`,
    '',
    ...venda.itens.map((i) => `• ${i.quantidade}x ${i.nome} — ${formatarMoeda(i.subtotal)}`),
    '',
    venda.desconto > 0 ? `🏷️ Desconto: -${formatarMoeda(venda.desconto)}` : '',
    `💰 *Total Pago: ${formatarMoeda(venda.valorTotal)}*`,
    `💳 Forma: ${venda.formaPagamento.toUpperCase()}`,
  ]
    .filter(Boolean)
    .join('\n');

  return (
    <div className="modal-overlay" onClick={onFechar}>
      <div className="modal-container max-w-md space-y-3" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-slate-200 pb-2">
          <h3 className="font-black text-base text-slate-900">Comprovante {numVenda}</h3>
          <button type="button" onClick={onFechar} className="btn-fechar-modal">
            <X size={16} />
          </button>
        </div>

        <div className="flex items-center justify-between gap-2">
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
            <div className="cupom-divisor" />
            <p className="text-center text-[10px]">Obrigado pela preferência!</p>
          </div>
        </div>

        {venda.formaPagamento === 'pix' && config.chavePix && (
          <PixQrCodeBox
            chavePix={config.chavePix}
            nomeRecebedor={config.nome}
            cidadeRecebedor={config.cidade}
            valor={venda.valorTotal}
            compacto
          />
        )}

        {telefoneCliente && (
          <a
            href={gerarLinkWhatsApp(telefoneCliente, textoWhats)}
            target="_blank"
            rel="noopener noreferrer"
            className="w-full py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white font-extrabold text-xs inline-flex items-center justify-center gap-1.5 no-underline"
          >
            <MessageCircle size={15} />
            <span>Enviar Comprovante no WhatsApp</span>
          </a>
        )}
      </div>
    </div>
  );
};
