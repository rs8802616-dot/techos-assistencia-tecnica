import React, { useMemo, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import { gerarPayloadPix, gerarQrCodeSvgDataUrl } from '../utils/pixUtils';
import { formatarMoeda } from '../utils/formatters';

interface PixQrCodeBoxProps {
  chavePix?: string;
  nomeRecebedor?: string;
  cidadeRecebedor?: string;
  valor?: number;
  txid?: string;
  tamanhoQr?: number;
  compacto?: boolean;
  onAbrirConfigPix?: () => void;
}

export const PixQrCodeBox: React.FC<PixQrCodeBoxProps> = ({
  chavePix,
  nomeRecebedor,
  cidadeRecebedor,
  valor = 0,
  txid = '***',
  tamanhoQr = 148,
  compacto = false,
  onAbrirConfigPix,
}) => {
  const [copiado, setCopiado] = useState(false);

  const payload = useMemo(() => {
    if (!chavePix?.trim()) return '';
    return gerarPayloadPix({
      chavePix,
      nomeRecebedor: nomeRecebedor || 'ASSISTENCIA',
      cidadeRecebedor: cidadeRecebedor || 'BRASIL',
      valor,
      txid,
    });
  }, [chavePix, nomeRecebedor, cidadeRecebedor, valor, txid]);

  const qrDataUrl = useMemo(() => {
    if (!payload) return '';
    try {
      return gerarQrCodeSvgDataUrl(payload, tamanhoQr);
    } catch {
      return '';
    }
  }, [payload, tamanhoQr]);

  if (!chavePix?.trim()) {
    return (
      <div className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-xs font-medium space-y-2">
        <div>
          Configure sua <b>Chave PIX</b> em <b>Configurações → Dados, Logo &amp; PIX</b> para
          gerar o QR Code automático aqui.
        </div>
        {onAbrirConfigPix && (
          <button
            type="button"
            onClick={onAbrirConfigPix}
            className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-[11px] font-extrabold cursor-pointer"
          >
            ⚙️ Configurar Chave PIX Agora
          </button>
        )}
      </div>
    );
  }

  return (
    <div
      className={`flex flex-col items-center gap-2 rounded-xl border border-teal-200 bg-teal-50/60 ${
        compacto ? 'p-2.5' : 'p-3.5'
      }`}
    >
      {qrDataUrl && (
        <div className="bg-white p-2 rounded-lg border border-slate-200 shadow-xs">
          <img src={qrDataUrl} alt="QR Code PIX" width={tamanhoQr} height={tamanhoQr} />
        </div>
      )}
      <div className="text-center">
        <div className="text-xs font-extrabold text-teal-900">
          PIX Instantâneo {valor > 0 ? `• ${formatarMoeda(valor)}` : ''}
        </div>
        <div className="text-[11px] text-slate-600 break-all">Chave: {chavePix}</div>
      </div>
      {payload && (
        <button
          type="button"
          onClick={() => {
            navigator.clipboard.writeText(payload).catch(() => {});
            setCopiado(true);
            setTimeout(() => setCopiado(false), 2000);
          }}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 text-white text-xs font-bold cursor-pointer"
        >
          {copiado ? <Check size={13} /> : <Copy size={13} />}
          <span>{copiado ? 'PIX Copia e Cola Copiado!' : 'Copiar PIX Copia e Cola'}</span>
        </button>
      )}
    </div>
  );
};
