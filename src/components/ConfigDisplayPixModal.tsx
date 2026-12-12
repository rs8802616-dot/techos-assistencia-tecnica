import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  KeyRound,
  Monitor,
  QrCode,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Usb,
  Wifi,
  X,
  Zap,
} from 'lucide-react';
type Supermercado = { id: string; nome: string; marca?: string; cnpj?: string; chavePix?: string; cidade?: string };
import { gerarPayloadPix } from '../utils/pixUtils';
import { useVoltarHierarquico } from '../hooks/useVoltarHierarquico';
import {
  ConfigDisplayPix,
  ModoConfirmacaoDisplayPix,
  assinarEstadoDisplayUsb,
  conectarDisplayUsb,
  configurarWifiDisplayUsb,
  desconectarDisplayUsb,
  isDisplayUsbConectado,
  limparDisplayPix,
  obterConfigDisplayPixServidor,
  publicarPagoNoDisplay,
  publicarPixNoDisplay,
  salvarConfigDisplayPixServidor,
  suportaWebSerial,
  testarConexaoMercadoPagoServidor,
} from '../lib/displayPixClient';

interface ConfigDisplayPixModalProps {
  visivel: boolean;
  onFechar: () => void;
  loja: Supermercado | null;
  chavePixLoja?: string;
  onAbrirConfigChavePix?: () => void;
  onConfigAtualizada?: (novaConfig: ConfigDisplayPix) => void;
}

export const ConfigDisplayPixModal: React.FC<ConfigDisplayPixModalProps> = ({
  visivel,
  onFechar,
  loja,
  chavePixLoja,
  onAbrirConfigChavePix,
  onConfigAtualizada,
}) => {
  const lojaId = String(loja?.id || '').trim();
  const [carregando, setCarregando] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [config, setConfig] = useState<ConfigDisplayPix | null>(null);

  const [ativo, setAtivo] = useState(false);
  const [nomeExibicao, setNomeExibicao] = useState('');
  const [modoConfirmacao, setModoConfirmacao] = useState<ModoConfirmacaoDisplayPix>('manual');
  const [finalizarAutoMp, setFinalizarAutoMp] = useState(true);
  const [mpTokenInput, setMpTokenInput] = useState('');

  const [usbConectado, setUsbConectado] = useState(() => isDisplayUsbConectado());
  const [secUsbWifiAberta, setSecUsbWifiAberta] = useState(false);
  const [wifiSsid, setWifiSsid] = useState('');
  const [wifiSenha, setWifiSenha] = useState('');

  const [mensagemFeedback, setMensagemFeedback] = useState<{ tipo: 'ok' | 'erro'; texto: string } | null>(null);
  const [copiadoCampo, setCopiadoCampo] = useState<'api' | 'token' | 'webhook' | null>(null);
  const [testandoMp, setTestandoMp] = useState(false);
  const [enviandoTesteDisplay, setEnviandoTesteDisplay] = useState(false);

  const apiUrlDisplay =
    typeof window !== 'undefined' ? `${window.location.origin}/api/display-pix` : '/api/display-pix';

  useVoltarHierarquico(visivel, onFechar);

  useEffect(() => {
    return assinarEstadoDisplayUsb((conectado) => {
      setUsbConectado(conectado);
    });
  }, []);

  useEffect(() => {
    if (!visivel || !lojaId) return;
    let ativoEffect = true;
    setCarregando(true);
    setMensagemFeedback(null);
    setMpTokenInput('');
    void obterConfigDisplayPixServidor(lojaId).then((res) => {
      if (!ativoEffect) return;
      setCarregando(false);
      if (res.sucesso && res.config) {
        setConfig(res.config);
        setAtivo(res.config.ativo);
        setNomeExibicao(res.config.nomeExibicao || loja?.marca || loja?.nome || '');
        setModoConfirmacao(res.config.modoConfirmacao);
        setFinalizarAutoMp(res.config.finalizarAutoMercadoPago !== false);
        onConfigAtualizada?.(res.config);
      } else {
        setNomeExibicao(loja?.marca || loja?.nome || '');
        if (res.erro) {
          setMensagemFeedback({ tipo: 'erro', texto: res.erro });
        }
      }
    });
    return () => {
      ativoEffect = false;
    };
  }, [visivel, lojaId]);

  if (!visivel) return null;

  const copiarTexto = (campo: 'api' | 'token' | 'webhook', valor: string) => {
    if (!valor) return;
    navigator.clipboard?.writeText(valor).catch(() => {});
    setCopiadoCampo(campo);
    setTimeout(() => setCopiadoCampo(null), 2200);
  };

  const handleSalvar = async (opcoesExtras?: {
    regenerarToken?: boolean;
    limparMpToken?: boolean;
  }) => {
    if (!lojaId) return;
    setSalvando(true);
    setMensagemFeedback(null);
    try {
      const res = await salvarConfigDisplayPixServidor(lojaId, {
        ativo,
        nomeExibicao: nomeExibicao.trim() || loja?.marca || loja?.nome || 'Loja',
        modoConfirmacao,
        finalizarAutoMercadoPago: finalizarAutoMp,
        ...(mpTokenInput.trim() ? { mpAccessToken: mpTokenInput.trim() } : {}),
        ...(opcoesExtras?.limparMpToken ? { limparMpToken: true } : {}),
        ...(opcoesExtras?.regenerarToken ? { regenerarToken: true } : {}),
      });
      if (res.sucesso && res.config) {
        setConfig(res.config);
        setMpTokenInput('');
        onConfigAtualizada?.(res.config);
        setMensagemFeedback({
          tipo: 'ok',
          texto: opcoesExtras?.regenerarToken
            ? 'Novo token do Display gerado! Atualize no seu ESP32 CYD.'
            : opcoesExtras?.limparMpToken
            ? 'Token do Mercado Pago removido e configuração salva.'
            : 'Configurações do Display PIX salvas com sucesso!',
        });
      } else {
        setMensagemFeedback({
          tipo: 'erro',
          texto: res.erro || 'Não foi possível salvar.',
        });
      }
    } finally {
      setSalvando(false);
    }
  };

  const handleConectarUsb = async () => {
    setMensagemFeedback(null);
    const res = await conectarDisplayUsb();
    if (res.ok) {
      setMensagemFeedback({ tipo: 'ok', texto: 'CYD conectado via USB (115200 baud)!' });
    } else if (res.erro) {
      setMensagemFeedback({ tipo: 'erro', texto: res.erro });
    }
  };

  const handleGravarWifiNoCydUsb = async () => {
    setMensagemFeedback(null);
    const res = await configurarWifiDisplayUsb({
      ssid: wifiSsid,
      senha: wifiSenha,
      apiUrl: apiUrlDisplay,
      displayToken: config?.displayToken || '',
      nomeLoja: nomeExibicao.trim() || loja?.marca || loja?.nome || 'Loja',
    });
    if (res.ok) {
      setMensagemFeedback({
        tipo: 'ok',
        texto: 'Wi-Fi e Token enviados pelo cabo USB e gravados na memória do ESP32 CYD!',
      });
    } else {
      setMensagemFeedback({ tipo: 'erro', texto: res.erro || 'Falha ao enviar via USB.' });
    }
  };

  const handleTestarQrDisplay = async () => {
    if (!lojaId) return;
    const chave = String(chavePixLoja || '').trim() || 'teste@pix.local';
    const payload = gerarPayloadPix({
      chavePix: chave,
      nomeRecebedor: nomeExibicao.trim() || loja?.marca || loja?.nome || 'LOJA',
      cidadeRecebedor: loja?.cidade || 'SAO PAULO',
      valor: 1.0,
      txid: 'TESTECYD1',
    });
    setEnviandoTesteDisplay(true);
    try {
      await publicarPixNoDisplay({
        lojaId,
        valor: 1.0,
        payloadPix: payload,
        nomeLoja: nomeExibicao.trim() || loja?.marca || loja?.nome || 'Loja',
        txid: 'TESTECYD1',
        usarNuvem: true,
        forcar: true,
      });
      setMensagemFeedback({
        tipo: 'ok',
        texto: String(chavePixLoja || '').trim()
          ? 'QR Code de teste (R$ 1,00) enviado ao Display CYD!'
          : 'QR Code de exemplo enviado (cadastre a Chave PIX da Loja para cobranças reais).',
      });
    } finally {
      setEnviandoTesteDisplay(false);
    }
  };

  const handleTestarPagoDisplay = async () => {
    if (!lojaId) return;
    setEnviandoTesteDisplay(true);
    try {
      await publicarPagoNoDisplay({
        lojaId,
        valor: 1.0,
        nomeLoja: nomeExibicao.trim() || loja?.marca || loja?.nome || 'Loja',
        usarNuvem: true,
      });
      setMensagemFeedback({
        tipo: 'ok',
        texto: 'Tela verde "Pagamento Confirmado ✓" enviada para o Display CYD!',
      });
    } finally {
      setEnviandoTesteDisplay(false);
    }
  };

  const handleLimparTelaDisplay = async () => {
    if (!lojaId) return;
    setEnviandoTesteDisplay(true);
    try {
      await limparDisplayPix({
        lojaId,
        nomeLoja: nomeExibicao.trim() || loja?.marca || loja?.nome || 'Loja',
        usarNuvem: true,
        forcar: true,
      });
      setMensagemFeedback({ tipo: 'ok', texto: 'Display CYD retornou para a tela inicial.' });
    } finally {
      setEnviandoTesteDisplay(false);
    }
  };

  const handleTestarMercadoPago = async () => {
    if (!lojaId) return;
    setTestandoMp(true);
    setMensagemFeedback(null);
    try {
      const res = await testarConexaoMercadoPagoServidor(lojaId, mpTokenInput.trim() || undefined);
      if (res.sucesso && res.conta) {
        setMensagemFeedback({
          tipo: 'ok',
          texto: `Mercado Pago conectado com sucesso! Conta: ${res.conta.nickname || res.conta.email || res.conta.id}`,
        });
      } else {
        setMensagemFeedback({
          tipo: 'erro',
          texto: res.erro || 'Token Mercado Pago inválido.',
        });
      }
    } finally {
      setTestandoMp(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[10000] bg-slate-900/65 backdrop-blur-xs flex items-center justify-center p-2 sm:p-4"
      onClick={() => !salvando && onFechar()}
    >
      <div
        className="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-2xl max-h-[94vh] flex flex-col overflow-hidden text-slate-900"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cabeçalho */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 bg-gradient-to-r from-amber-50 via-white to-emerald-50 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-amber-500 text-white flex items-center justify-center shadow-xs shrink-0">
              <Monitor className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm sm:text-base font-black text-slate-900 truncate">
                  Display PIX de Balcão (ESP32 CYD)
                </h3>
                {ativo && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-200 inline-flex items-center gap-1">
                    <Wifi className="w-3 h-3" /> Wi-Fi Ativo
                  </span>
                )}
                {usbConectado && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-sky-100 text-sky-800 border border-sky-200 inline-flex items-center gap-1">
                    <Usb className="w-3 h-3" /> USB Conectado
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-600 truncate">
                Mostra o QR Code PIX automaticamente no Cheap Yellow Display (2.8&quot; e 3.5&quot;) ao cobrar no caixa
              </p>
            </div>
          </div>
          <button
            type="button"
            disabled={salvando}
            onClick={onFechar}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-200/70 cursor-pointer shrink-0"
            aria-label="Fechar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Corpo rolável */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {carregando && (
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs text-slate-600 font-semibold flex items-center gap-2">
              <RefreshCw className="w-4 h-4 animate-spin text-amber-600" />
              <span>Carregando configurações do Display PIX...</span>
            </div>
          )}

          {mensagemFeedback && (
            <div
              className={`p-3 rounded-xl border text-xs font-bold leading-relaxed ${
                mensagemFeedback.tipo === 'ok'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : 'bg-red-50 border-red-200 text-red-800'
              }`}
            >
              {mensagemFeedback.texto}
            </div>
          )}

          {/* 1. Ativação e Nome na Telinha */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
            <label className="flex items-start justify-between gap-3 cursor-pointer">
              <div>
                <div className="text-xs sm:text-sm font-black text-slate-900">
                  Exibir QR Code PIX automaticamente no Display CYD
                </div>
                <div className="text-[11px] text-slate-600 leading-snug mt-0.5">
                  Quando ativado, selecionar <b>PIX</b> com itens no Caixa, Carrinho ou Comandas envia o QR Code
                  para o display; ao finalizar, mostra <b>Pagamento Confirmado ✓</b>.
                </div>
              </div>
              <input
                type="checkbox"
                checked={ativo}
                onChange={(e) => setAtivo(e.target.checked)}
                className="w-5 h-5 accent-emerald-600 mt-0.5 cursor-pointer shrink-0"
              />
            </label>

            <div>
              <label className="block text-xs font-bold text-slate-700 mb-1">
                Nome da loja exibido no topo da telinha:
              </label>
              <input
                type="text"
                maxLength={60}
                value={nomeExibicao}
                onChange={(e) => setNomeExibicao(e.target.value)}
                placeholder={loja?.marca || loja?.nome || 'Minha Loja'}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white text-xs sm:text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>
          </div>

          {/* 2. Conexão Wi-Fi (Tablet, Celular e PC) */}
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <Wifi className="w-4 h-4 text-emerald-700" />
                <h4 className="text-xs sm:text-sm font-black text-slate-900">
                  Conexão 1: Wi-Fi pelo Sistema (Tablet, Celular e PC)
                </h4>
              </div>
              <button
                type="button"
                disabled={salvando}
                onClick={() => {
                  if (
                    window.confirm(
                      'Gerar um novo token desconectará displays antigos até atualizar o token neles. Deseja continuar?'
                    )
                  ) {
                    void handleSalvar({ regenerarToken: true });
                  }
                }}
                className="px-2.5 py-1 rounded-lg bg-white border border-slate-200 hover:bg-slate-50 text-[11px] font-bold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
              >
                <KeyRound className="w-3 h-3" />
                <span>Gerar Novo Token</span>
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">URL da API (CYD):</label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    readOnly
                    value={apiUrlDisplay}
                    className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-[11px] font-mono text-slate-700"
                  />
                  <button
                    type="button"
                    onClick={() => copiarTexto('api', apiUrlDisplay)}
                    className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-[11px] font-bold text-slate-700 cursor-pointer shrink-0 inline-flex items-center gap-1"
                  >
                    {copiadoCampo === 'api' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiadoCampo === 'api' ? 'Copiado' : 'Copiar'}</span>
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">Token Exclusivo desta Loja:</label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="text"
                    readOnly
                    value={config?.displayToken || 'Gerando...'}
                    className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-[11px] font-mono text-slate-700"
                  />
                  <button
                    type="button"
                    disabled={!config?.displayToken}
                    onClick={() => copiarTexto('token', config?.displayToken || '')}
                    className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-[11px] font-bold text-slate-700 cursor-pointer shrink-0 inline-flex items-center gap-1 disabled:opacity-50"
                  >
                    {copiadoCampo === 'token' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiadoCampo === 'token' ? 'Copiado' : 'Copiar'}</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Botões de teste ao vivo */}
            <div className="flex items-center gap-2 flex-wrap pt-1">
              <button
                type="button"
                disabled={enviandoTesteDisplay}
                onClick={handleTestarQrDisplay}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <QrCode className="w-3.5 h-3.5" />
                <span>Testar QR Code (R$ 1,00)</span>
              </button>
              <button
                type="button"
                disabled={enviandoTesteDisplay}
                onClick={handleTestarPagoDisplay}
                className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
              >
                <Check className="w-3.5 h-3.5" />
                <span>Testar Tela &quot;Pago ✓&quot;</span>
              </button>
              <button
                type="button"
                disabled={enviandoTesteDisplay}
                onClick={handleLimparTelaDisplay}
                className="px-3 py-1.5 rounded-lg bg-white hover:bg-slate-100 border border-slate-300 text-slate-700 text-[11px] font-bold cursor-pointer disabled:opacity-60"
              >
                Voltar p/ Tela Inicial
              </button>
            </div>
          </div>

          {/* 3. Conexão Cabo USB (PC via WebSerial) */}
          <div className="rounded-xl border border-sky-200 bg-sky-50/40 p-3.5 space-y-2.5">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <Usb className="w-4 h-4 text-sky-700" />
                <h4 className="text-xs sm:text-sm font-black text-slate-900">
                  Conexão 2: Cabo USB Direto no Computador (WebSerial)
                </h4>
              </div>
              {suportaWebSerial() && (
                usbConectado ? (
                  <button
                    type="button"
                    onClick={() => void desconectarDisplayUsb()}
                    className="px-3 py-1.5 rounded-lg bg-red-50 hover:bg-red-100 border border-red-200 text-red-700 text-[11px] font-extrabold cursor-pointer"
                  >
                    Desconectar USB
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => void handleConectarUsb()}
                    className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Usb className="w-3.5 h-3.5" />
                    <span>Conectar CYD via USB</span>
                  </button>
                )
              )}
            </div>

            {suportaWebSerial() ? (
              <>
                <p className="text-[11px] text-slate-600 leading-snug">
                  Conecte o ESP32 CYD na porta USB do computador para exibir o QR Code mesmo sem internet, ou
                  para gravar o Wi-Fi e o Token diretamente no aparelho sem precisar mexer no código.
                </p>
                <div>
                  <button
                    type="button"
                    onClick={() => setSecUsbWifiAberta((prev) => !prev)}
                    className="text-[11px] font-extrabold text-sky-700 hover:underline cursor-pointer"
                  >
                    {secUsbWifiAberta
                      ? '▼ Ocultar gravação de Wi-Fi no CYD pelo cabo USB'
                      : '▶ Gravar Wi-Fi e Token no CYD pelo cabo USB'}
                  </button>
                  {secUsbWifiAberta && (
                    <div className="mt-2 p-3 rounded-xl bg-white border border-sky-200 space-y-2.5">
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <div>
                          <label className="block text-[11px] font-bold text-slate-700 mb-1">
                            Nome do Wi-Fi (2.4 GHz):
                          </label>
                          <input
                            type="text"
                            value={wifiSsid}
                            onChange={(e) => setWifiSsid(e.target.value)}
                            placeholder="Ex: Loja_WiFi"
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                          />
                        </div>
                        <div>
                          <label className="block text-[11px] font-bold text-slate-700 mb-1">
                            Senha do Wi-Fi:
                          </label>
                          <input
                            type="password"
                            value={wifiSenha}
                            onChange={(e) => setWifiSenha(e.target.value)}
                            placeholder="Senha da rede Wi-Fi"
                            className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs"
                          />
                        </div>
                      </div>
                      <button
                        type="button"
                        disabled={!usbConectado || !config?.displayToken}
                        onClick={() => void handleGravarWifiNoCydUsb()}
                        className="px-3 py-1.5 rounded-lg bg-sky-700 hover:bg-sky-800 text-white text-xs font-extrabold disabled:opacity-50 cursor-pointer"
                      >
                        Enviar Wi-Fi + Token para o ESP32 CYD
                      </button>
                    </div>
                  )}
                </div>
              </>
            ) : (
              <p className="text-[11px] text-slate-600 leading-snug">
                No tablet/celular o controle via cabo USB do navegador não é suportado, mas a conexão por{' '}
                <b>Wi-Fi</b> funciona 100% em tempo real apenas ligando o CYD em um carregador USB no balcão.
              </p>
            )}
          </div>

          {/* 4. Confirmação de Pagamento: Chave PIX da Loja ou Mercado Pago Automático */}
          <div className="rounded-xl border border-slate-200 p-3.5 space-y-3">
            <div className="flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-700" />
              <h4 className="text-xs sm:text-sm font-black text-slate-900">
                Confirmação de Pagamento na Telinha
              </h4>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setModoConfirmacao('manual')}
                className={`text-left p-3 rounded-xl border-2 transition cursor-pointer ${
                  modoConfirmacao === 'manual'
                    ? 'border-emerald-500 bg-emerald-50/70'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <div className="text-xs font-black text-slate-900 flex items-center gap-1.5">
                  <QrCode className="w-3.5 h-3.5 text-emerald-700" />
                  <span>Chave PIX da Loja (Zero Taxa)</span>
                </div>
                <p className="text-[11px] text-slate-600 mt-1 leading-snug">
                  Usa a Chave PIX já cadastrada. O caixa confere o recebimento e finaliza a venda — o CYD
                  exibe <b>Pago ✓</b> na hora.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setModoConfirmacao('mercadopago')}
                className={`text-left p-3 rounded-xl border-2 transition cursor-pointer ${
                  modoConfirmacao === 'mercadopago'
                    ? 'border-sky-500 bg-sky-50/70'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <div className="text-xs font-black text-slate-900 flex items-center gap-1.5">
                  <Zap className="w-3.5 h-3.5 text-sky-600" />
                  <span>Mercado Pago Automático</span>
                </div>
                <p className="text-[11px] text-slate-600 mt-1 leading-snug">
                  Gera PIX dinâmico e confirma <b>Pago ✓</b> sozinho assim que o banco aprovar o pagamento.
                </p>
              </button>
            </div>

            {modoConfirmacao === 'manual' && !String(chavePixLoja || '').trim() && (
              <div className="p-2.5 rounded-xl bg-amber-50 border border-amber-200 text-[11px] text-amber-900 flex items-center justify-between gap-2 flex-wrap">
                <span>
                  ⚠️ Nenhuma <b>Chave PIX da Loja</b> cadastrada ainda.
                </span>
                {onAbrirConfigChavePix && (
                  <button
                    type="button"
                    onClick={() => {
                      onFechar();
                      onAbrirConfigChavePix();
                    }}
                    className="px-2.5 py-1 rounded-lg bg-amber-600 hover:bg-amber-700 text-white font-bold cursor-pointer"
                  >
                    Cadastrar Chave PIX
                  </button>
                )}
              </div>
            )}

            {modoConfirmacao === 'mercadopago' && (
              <div className="p-3 rounded-xl bg-sky-50/60 border border-sky-200 space-y-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Access Token de Produção (Mercado Pago):
                  </label>
                  <div className="flex items-center gap-1.5 flex-wrap sm:flex-nowrap">
                    <input
                      type="password"
                      value={mpTokenInput}
                      onChange={(e) => setMpTokenInput(e.target.value)}
                      placeholder={
                        config?.mercadopagoConfigurado
                          ? `Salvo: ${config.mercadopagoTokenMascarado || 'APP_USR-****'} (digite só para trocar)`
                          : 'APP_USR-...'
                      }
                      className="flex-1 min-w-[200px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                    />
                    <button
                      type="button"
                      disabled={testandoMp}
                      onClick={() => void handleTestarMercadoPago()}
                      className="px-2.5 py-1.5 rounded-lg bg-white border border-sky-300 hover:bg-sky-50 text-sky-800 text-[11px] font-extrabold cursor-pointer disabled:opacity-50"
                    >
                      {testandoMp ? 'Testando...' : 'Testar Token'}
                    </button>
                    {config?.mercadopagoConfigurado && (
                      <button
                        type="button"
                        disabled={salvando}
                        onClick={() => {
                          if (window.confirm('Remover o token salvo do Mercado Pago desta loja?')) {
                            void handleSalvar({ limparMpToken: true });
                          }
                        }}
                        className="p-1.5 rounded-lg bg-white border border-red-200 hover:bg-red-50 text-red-600 cursor-pointer"
                        title="Remover token salvo"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                </div>

                {config?.webhookUrl && (
                  <div>
                    <label className="block text-[11px] font-bold text-slate-700 mb-1">
                      URL de Webhook (configurada automaticamente nas cobranças):
                    </label>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        readOnly
                        value={config.webhookUrl}
                        className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-[10px] font-mono text-slate-600"
                      />
                      <button
                        type="button"
                        onClick={() => copiarTexto('webhook', config.webhookUrl || '')}
                        className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-[11px] font-bold text-slate-700 cursor-pointer shrink-0 inline-flex items-center gap-1"
                      >
                        {copiadoCampo === 'webhook' ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                        <span>{copiadoCampo === 'webhook' ? 'Copiado' : 'Copiar'}</span>
                      </button>
                    </div>
                  </div>
                )}

                <label className="flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={finalizarAutoMp}
                    onChange={(e) => setFinalizarAutoMp(e.target.checked)}
                    className="w-4 h-4 accent-sky-600 cursor-pointer"
                  />
                  <span>Finalizar venda automaticamente no PDV assim que o PIX cair no Mercado Pago</span>
                </label>
              </div>
            )}
          </div>

          {/* 5. Guia rápido do Hardware CYD */}
          <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3 text-[11px] text-amber-950 space-y-1">
            <div className="font-black flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-amber-600" />
              <span>Firmware pronto incluso para sua placa ESP32 CYD (3.5&quot; e 2.8&quot;)</span>
            </div>
            <p className="leading-snug text-amber-900">
              Para placas <b>ESP32 3.5&quot;</b> como a da foto (placa marcada <code>ESP32-035</code> /{' '}
              <code>ESP32-3248S035</code>, driver <b>ST7796 320×480</b> — mesmo quando o anúncio escreve
              &quot;240*320&quot; por engano) e também para <b>2.8&quot; ESP32-2432S028</b>, o código-fonte pronto está
              na pasta <code>firmware/cyd-pix-display/</code> do projeto.
            </p>
          </div>
        </div>

        {/* Rodapé */}
        <div className="px-4 sm:px-5 py-3 border-t border-slate-200 bg-slate-50 flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            disabled={salvando}
            onClick={onFechar}
            className="px-4 py-2 rounded-xl border border-slate-300 bg-white hover:bg-slate-100 text-xs font-bold text-slate-700 cursor-pointer"
          >
            Fechar
          </button>
          <button
            type="button"
            disabled={salvando}
            onClick={() => void handleSalvar()}
            className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-black cursor-pointer disabled:opacity-60"
          >
            {salvando ? 'Salvando...' : 'Salvar Configurações'}
          </button>
        </div>
      </div>
    </div>
  );
};
