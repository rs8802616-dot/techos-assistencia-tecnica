import React from 'react';
import {
  Building2,
  ChevronRight,
  CreditCard,
  Monitor,
  QrCode,
  Receipt,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import { ConfigAssistencia, ConfigFiscalAssistencia } from '../types';
import { ConfigDisplayPix } from '../lib/displayPixClient';
import {
  ConfigMaquininha,
  descreverProvedorMaquininha,
  isMaquininhaPronta,
} from '../lib/maquininhaClient';
import {
  ConfigPixOnline,
  descreverProvedorPixOnline,
  isPixOnlinePronto,
} from '../lib/pixOnlineClient';
import { useVoltarHierarquico } from '../hooks/useVoltarHierarquico';

interface CentralPagamentosFiscalModalProps {
  visivel: boolean;
  onFechar: () => void;
  config: ConfigAssistencia;
  configFiscal?: ConfigFiscalAssistencia | null;
  configPixOnline?: ConfigPixOnline | null;
  configDisplayPix?: ConfigDisplayPix | null;
  displayUsbConectado?: boolean;
  configMaquininha?: ConfigMaquininha | null;
  onAbrirFiscal: () => void;
  onAbrirChavePix: () => void;
  onAbrirPixOnline: () => void;
  onAbrirDisplayPix: () => void;
  onAbrirMaquininha: () => void;
}

interface ItemCentralConfig {
  id: string;
  titulo: string;
  descricao: string;
  ativo: boolean;
  statusTexto: string;
  iconBg: string;
  icon: React.ReactNode;
  onClick: () => void;
}

export const CentralPagamentosFiscalModal: React.FC<CentralPagamentosFiscalModalProps> = ({
  visivel,
  onFechar,
  config,
  configFiscal,
  configPixOnline,
  configDisplayPix,
  displayUsbConectado = false,
  configMaquininha,
  onAbrirFiscal,
  onAbrirChavePix,
  onAbrirPixOnline,
  onAbrirDisplayPix,
  onAbrirMaquininha,
}) => {
  useVoltarHierarquico(visivel, onFechar);

  if (!visivel) return null;

  const fiscalAtivo = Boolean(configFiscal?.habilitado);
  const provedorLabel = configFiscal?.provedorFiscal === 'nuvem_fiscal' ? 'Nuvem Fiscal' : 'Focus NFe';
  const fiscalAmbiente = configFiscal?.ambiente === 'producao' ? 'PROD' : 'HOMOLOG';
  const chavePixLimpa = String(config.chavePix || '').trim();
  const pixOnlineAtivo = isPixOnlinePronto(configPixOnline);
  const displayAtivo = Boolean(configDisplayPix?.ativo || displayUsbConectado);
  const maquininhaAtiva = isMaquininhaPronta(configMaquininha);

  const itens: ItemCentralConfig[] = [
    {
      id: 'fiscal',
      titulo: 'Configuração Fiscal (NFC-e • Focus / Nuvem Fiscal)',
      descricao: 'Emissão de cupom fiscal NFC-e, certificado digital A1, CSC e ambiente SEFAZ.',
      ativo: fiscalAtivo,
      statusTexto: fiscalAtivo ? `Ativo • ${provedorLabel} (${fiscalAmbiente})` : 'Não configurado',
      iconBg: 'bg-sky-50 text-sky-600 border-sky-200',
      icon: <Receipt className="w-5 h-5" />,
      onClick: onAbrirFiscal,
    },
    {
      id: 'chave_pix',
      titulo: 'Chave PIX da Assistência (QR Code Estático)',
      descricao: 'Chave estática gratuita exibida nos cupons térmicos, PDV e entrega de OS.',
      ativo: Boolean(chavePixLimpa),
      statusTexto: chavePixLimpa ? `Configurada • ${chavePixLimpa.slice(0, 18)}` : 'Não configurada',
      iconBg: 'bg-emerald-50 text-emerald-600 border-emerald-200',
      icon: <QrCode className="w-5 h-5" />,
      onClick: onAbrirChavePix,
    },
    {
      id: 'pix_online',
      titulo: 'PIX Automático (Banco + Webhook)',
      descricao:
        'Confirmação automática em tempo real via Mercado Pago, Woovi, Asaas ou PagBank com baixa no estoque e caixa.',
      ativo: pixOnlineAtivo,
      statusTexto: pixOnlineAtivo
        ? `Ativo • ${descreverProvedorPixOnline(configPixOnline?.provedor)}`
        : 'Não configurado',
      iconBg: 'bg-teal-50 text-teal-600 border-teal-200',
      icon: <Zap className="w-5 h-5" />,
      onClick: onAbrirPixOnline,
    },
    {
      id: 'display_pix',
      titulo: 'Display PIX de Balcão (ESP32 CYD)',
      descricao: 'Tela externa Wi-Fi ou USB para mostrar o QR Code ao cliente e confirmar Pago ✓.',
      ativo: displayAtivo,
      statusTexto: displayUsbConectado
        ? 'USB Conectado'
        : configDisplayPix?.ativo
          ? 'Wi-Fi Ativo'
          : 'Desativado',
      iconBg: 'bg-amber-50 text-amber-600 border-amber-200',
      icon: <Monitor className="w-5 h-5" />,
      onClick: onAbrirDisplayPix,
    },
    {
      id: 'maquininha',
      titulo: 'Maquininha de Cartão (Point / Stone)',
      descricao: 'Envia débito, crédito e PIX direto para maquininhas Mercado Pago Point ou Stone Connect.',
      ativo: maquininhaAtiva,
      statusTexto: maquininhaAtiva
        ? `Conectada • ${descreverProvedorMaquininha(configMaquininha?.provedor || 'mercadopago_point')}`
        : 'Não configurada',
      iconBg: 'bg-indigo-50 text-indigo-600 border-indigo-200',
      icon: <CreditCard className="w-5 h-5" />,
      onClick: onAbrirMaquininha,
    },
  ];

  const totalAtivos = itens.filter((item) => item.ativo).length;

  return (
    <div
      className="fixed inset-0 z-[9990] bg-slate-900/65 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4"
      onClick={onFechar}
    >
      <div
        className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden text-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cabeçalho */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 bg-gradient-to-r from-emerald-50 via-white to-sky-50 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-xs shrink-0">
              <Wallet className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm sm:text-base font-black text-slate-900 truncate">
                  Pagamentos &amp; Fiscal
                </h3>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-200">
                  {totalAtivos} de {itens.length} ativos
                </span>
              </div>
              <p className="text-[11px] text-slate-600 truncate flex items-center gap-1">
                <Building2 className="w-3 h-3 text-emerald-700 shrink-0" />
                <span>
                  Assistência: <b>{config.nome || 'Minha Assistência'}</b> — clique em qualquer módulo para configurar
                </span>
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onFechar}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/70 cursor-pointer shrink-0"
            aria-label="Fechar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Lista de módulos */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-2.5 bg-slate-50/60">
          {itens.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={item.onClick}
              className="w-full text-left rounded-2xl border border-slate-200 bg-white hover:border-emerald-300 hover:shadow-sm p-3.5 sm:p-4 transition flex items-center gap-3.5 cursor-pointer group"
            >
              <div
                className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 ${item.iconBg}`}
              >
                {item.icon}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="text-xs sm:text-sm font-black text-slate-900 group-hover:text-emerald-800 transition truncate">
                    {item.titulo}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border shrink-0 ${
                      item.ativo
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        : 'bg-slate-100 text-slate-600 border-slate-200'
                    }`}
                  >
                    {item.statusTexto}
                  </span>
                </div>
                <p className="text-[11.5px] text-slate-600 leading-snug mt-1">
                  {item.descricao}
                </p>
              </div>
              <ChevronRight className="w-4 h-4 text-slate-400 group-hover:text-emerald-700 shrink-0 transition" />
            </button>
          ))}
        </div>

        {/* Rodapé */}
        <div className="px-4 sm:px-5 py-3 border-t border-slate-200 bg-white flex items-center justify-end shrink-0">
          <button
            type="button"
            onClick={onFechar}
            className="px-4 py-2 rounded-xl border border-slate-300 bg-slate-50 hover:bg-slate-100 text-xs font-bold text-slate-700 cursor-pointer"
          >
            Fechar
          </button>
        </div>
      </div>
    </div>
  );
};
