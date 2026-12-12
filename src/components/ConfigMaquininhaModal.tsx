import React, { useEffect, useState } from 'react';
import {
  Check,
  Copy,
  CreditCard,
  KeyRound,
  RefreshCw,
  Search,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Trash2,
  Wifi,
  X,
  Zap,
} from 'lucide-react';
type Supermercado = { id: string; nome: string; marca?: string; cnpj?: string; chavePix?: string; cidade?: string };
import { useVoltarHierarquico } from '../hooks/useVoltarHierarquico';
import {
  ConfigMaquininha,
  ProvedorMaquininha,
  QuemPagaJurosParcela,
  TerminalMercadoPagoInfo,
  configurarModoTerminalMercadoPagoServidor,
  descreverProvedorMaquininha,
  isMaquininhaPronta,
  listarTerminaisMercadoPagoServidor,
  obterConfigMaquininhaServidor,
  salvarConfigMaquininhaServidor,
  testarConexaoMaquininhaServidor,
} from '../lib/maquininhaClient';

interface ConfigMaquininhaModalProps {
  visivel: boolean;
  onFechar: () => void;
  loja: Supermercado | null;
  onConfigAtualizada?: (novaConfig: ConfigMaquininha) => void;
}

export const ConfigMaquininhaModal: React.FC<ConfigMaquininhaModalProps> = ({
  visivel,
  onFechar,
  loja,
  onConfigAtualizada,
}) => {
  const lojaId = String(loja?.id || '').trim();
  const [carregando, setCarregando] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [config, setConfig] = useState<ConfigMaquininha | null>(null);

  const [ativo, setAtivo] = useState(false);
  const [provedor, setProvedor] = useState<ProvedorMaquininha>('mercadopago_point');
  const [finalizarAutoAoAprovar, setFinalizarAutoAoAprovar] = useState(true);
  const [enviarPixParaMaquininha, setEnviarPixParaMaquininha] = useState(true);
  const [imprimirComprovante, setImprimirComprovante] = useState(false);
  const [quemPagaJuros, setQuemPagaJuros] = useState<QuemPagaJurosParcela>('seller');

  // Mercado Pago Point
  const [mpTokenInput, setMpTokenInput] = useState('');
  const [mpTerminalId, setMpTerminalId] = useState('');
  const [mpTerminalNome, setMpTerminalNome] = useState('');
  const [terminaisMp, setTerminaisMp] = useState<TerminalMercadoPagoInfo[]>([]);
  const [buscandoTerminais, setBuscandoTerminais] = useState(false);
  const [alterandoModoTerminalId, setAlterandoModoTerminalId] = useState<string | null>(null);

  // Stone Connect (Pagar.me)
  const [stoneKeyInput, setStoneKeyInput] = useState('');
  const [stoneSerialDispositivo, setStoneSerialDispositivo] = useState('');
  const [stoneServiceRefererName, setStoneServiceRefererName] = useState('');

  // Webhook & feedback
  const [webhookAberto, setWebhookAberto] = useState(false);
  const [copiadoWebhook, setCopiadoWebhook] = useState(false);
  const [testando, setTestando] = useState(false);
  const [mensagemFeedback, setMensagemFeedback] = useState<{
    tipo: 'ok' | 'erro' | 'aviso';
    texto: string;
  } | null>(null);

  useVoltarHierarquico(visivel, onFechar);

  const preencherEstadosComConfig = (cfg: ConfigMaquininha) => {
    setConfig(cfg);
    setAtivo(Boolean(cfg.ativo));
    setProvedor(cfg.provedor === 'stone_connect' ? 'stone_connect' : 'mercadopago_point');
    setFinalizarAutoAoAprovar(cfg.finalizarAutoAoAprovar !== false);
    setEnviarPixParaMaquininha(cfg.enviarPixParaMaquininha !== false);
    setImprimirComprovante(Boolean(cfg.imprimirComprovante));
    setQuemPagaJuros(cfg.quemPagaJuros === 'buyer' ? 'buyer' : 'seller');
    setMpTerminalId(String(cfg.mpTerminalId || ''));
    setMpTerminalNome(String(cfg.mpTerminalNome || ''));
    setStoneSerialDispositivo(String(cfg.stoneSerialDispositivo || ''));
    setStoneServiceRefererName(String(cfg.stoneServiceRefererName || ''));
  };

  useEffect(() => {
    if (!visivel || !lojaId) return;
    let ativoEffect = true;
    setCarregando(true);
    setMensagemFeedback(null);
    setMpTokenInput('');
    setStoneKeyInput('');
    setTerminaisMp([]);

    void obterConfigMaquininhaServidor(lojaId).then((res) => {
      if (!ativoEffect) return;
      setCarregando(false);
      if (res.sucesso && res.config) {
        preencherEstadosComConfig(res.config);
        onConfigAtualizada?.(res.config);
      } else if (res.erro) {
        setMensagemFeedback({ tipo: 'erro', texto: res.erro });
      }
    });

    return () => {
      ativoEffect = false;
    };
  }, [visivel, lojaId]);

  if (!visivel) return null;

  const urlWebhookAtual =
    provedor === 'stone_connect' ? config?.webhookStoneUrl : config?.webhookMercadoPagoUrl;

  const copiarWebhook = () => {
    if (!urlWebhookAtual) return;
    navigator.clipboard?.writeText(urlWebhookAtual).catch(() => {});
    setCopiadoWebhook(true);
    setTimeout(() => setCopiadoWebhook(false), 2200);
  };

  const handleSalvar = async (opcoesExtras?: {
    limparMpToken?: boolean;
    limparStoneKey?: boolean;
    regenerarWebhookToken?: boolean;
  }) => {
    if (!lojaId) return;
    setSalvando(true);
    setMensagemFeedback(null);
    try {
      const res = await salvarConfigMaquininhaServidor(lojaId, {
        ativo,
        provedor,
        finalizarAutoAoAprovar,
        enviarPixParaMaquininha,
        imprimirComprovante,
        quemPagaJuros,
        ...(mpTokenInput.trim() ? { mpAccessToken: mpTokenInput.trim() } : {}),
        ...(opcoesExtras?.limparMpToken ? { limparMpToken: true } : {}),
        mpTerminalId: mpTerminalId.trim(),
        mpTerminalNome: mpTerminalNome.trim(),
        ...(stoneKeyInput.trim() ? { stoneSecretKey: stoneKeyInput.trim() } : {}),
        ...(opcoesExtras?.limparStoneKey ? { limparStoneKey: true } : {}),
        stoneSerialDispositivo: stoneSerialDispositivo.trim(),
        stoneServiceRefererName: stoneServiceRefererName.trim(),
        ...(opcoesExtras?.regenerarWebhookToken ? { regenerarWebhookToken: true } : {}),
      });
      if (res.sucesso && res.config) {
        preencherEstadosComConfig(res.config);
        setMpTokenInput('');
        setStoneKeyInput('');
        onConfigAtualizada?.(res.config);
        setMensagemFeedback({
          tipo: 'ok',
          texto: opcoesExtras?.limparMpToken
            ? 'Token próprio do Mercado Pago removido e configuração salva.'
            : opcoesExtras?.limparStoneKey
            ? 'Chave Stone / Pagar.me removida e configuração salva.'
            : opcoesExtras?.regenerarWebhookToken
            ? 'Nova URL de Webhook gerada e configuração salva!'
            : 'Configurações da Maquininha salvas com sucesso!',
        });
      } else {
        setMensagemFeedback({
          tipo: 'erro',
          texto: res.erro || 'Não foi possível salvar a configuração da maquininha.',
        });
      }
    } finally {
      setSalvando(false);
    }
  };

  const handleTestarConexao = async () => {
    if (!lojaId) return;
    setTestando(true);
    setMensagemFeedback(null);
    try {
      const res = await testarConexaoMaquininhaServidor(lojaId, {
        provedor,
        ...(mpTokenInput.trim() ? { mpAccessToken: mpTokenInput.trim() } : {}),
        ...(stoneKeyInput.trim() ? { stoneSecretKey: stoneKeyInput.trim() } : {}),
        ...(stoneServiceRefererName.trim()
          ? { stoneServiceRefererName: stoneServiceRefererName.trim() }
          : {}),
      });
      if (!res.sucesso) {
        setMensagemFeedback({
          tipo: 'erro',
          texto: res.erro || 'Não foi possível conectar ao provedor selecionado.',
        });
        return;
      }

      if (provedor === 'stone_connect') {
        setMensagemFeedback({
          tipo: 'ok',
          texto: 'Stone Connect / Pagar.me autenticado com sucesso! Agora salve e teste uma cobrança no caixa.',
        });
        return;
      }

      const lista = res.terminais || [];
      setTerminaisMp(lista);
      if (lista.length > 0 && !mpTerminalId.trim()) {
        setMpTerminalId(lista[0].id);
      }
      const nomeConta = res.conta?.nickname || res.conta?.email || res.conta?.id || 'Conectada';
      if (lista.length > 0) {
        setMensagemFeedback({
          tipo: 'ok',
          texto: `Mercado Pago conectado (${nomeConta})! ${lista.length} ${
            lista.length === 1 ? 'maquininha encontrada' : 'maquininhas encontradas'
          }. Selecione abaixo e confira se está em Modo PDV.`,
        });
      } else {
        setMensagemFeedback({
          tipo: 'aviso',
          texto: `Conta Mercado Pago conectada (${nomeConta}), mas nenhuma maquininha Point foi retornada ainda. ${
            res.avisoTerminais ||
            'Confira se sua Point Smart/Pro está ligada na internet com a mesma conta Mercado Pago.'
          }`,
        });
      }
    } finally {
      setTestando(false);
    }
  };

  const handleAtualizarListaTerminais = async () => {
    if (!lojaId) return;
    setBuscandoTerminais(true);
    setMensagemFeedback(null);
    try {
      const res = await listarTerminaisMercadoPagoServidor(
        lojaId,
        mpTokenInput.trim() || undefined
      );
      if (!res.sucesso) {
        setMensagemFeedback({
          tipo: 'erro',
          texto: res.erro || 'Falha ao buscar maquininhas Point.',
        });
        return;
      }
      const lista = res.terminais || [];
      setTerminaisMp(lista);
      if (lista.length > 0 && !mpTerminalId.trim()) {
        setMpTerminalId(lista[0].id);
      }
      setMensagemFeedback({
        tipo: lista.length > 0 ? 'ok' : 'aviso',
        texto:
          lista.length > 0
            ? `${lista.length} ${lista.length === 1 ? 'maquininha listada' : 'maquininhas listadas'} da sua conta Mercado Pago.`
            : 'Nenhuma maquininha Point compatível encontrada nesta conta.',
      });
    } finally {
      setBuscandoTerminais(false);
    }
  };

  const handleMudarModoTerminal = async (terminalId: string, modo: 'PDV' | 'STANDALONE') => {
    if (!lojaId || !terminalId) return;
    setAlterandoModoTerminalId(terminalId);
    setMensagemFeedback(null);
    try {
      const res = await configurarModoTerminalMercadoPagoServidor(lojaId, {
        terminalId,
        modo,
        ...(mpTokenInput.trim() ? { mpAccessToken: mpTokenInput.trim() } : {}),
      });
      if (!res.sucesso) {
        setMensagemFeedback({
          tipo: 'erro',
          texto: res.erro || `Não foi possível alterar para o modo ${modo}.`,
        });
        return;
      }
      setTerminaisMp((prev) =>
        prev.map((t) => (t.id === terminalId ? { ...t, operating_mode: modo } : t))
      );
      setMpTerminalId(terminalId);
      setMensagemFeedback({
        tipo: 'ok',
        texto:
          modo === 'PDV'
            ? `Maquininha ${terminalId} colocada em Modo PDV! Se a tela dela não atualizar na hora, reinicie a Point ou toque em "Atualizar" no menu dela.`
            : `Maquininha ${terminalId} voltou ao modo Avulso (STANDALONE).`,
      });
    } finally {
      setAlterandoModoTerminalId(null);
    }
  };

  const previewConfigAtual: ConfigMaquininha = {
    lojaId,
    ativo,
    provedor,
    finalizarAutoAoAprovar,
    enviarPixParaMaquininha,
    imprimirComprovante,
    quemPagaJuros,
    mercadopagoConfigurado: Boolean(config?.mercadopagoConfigurado || mpTokenInput.trim()),
    mercadopagoTokenMascarado: config?.mercadopagoTokenMascarado || '',
    usaTokenDisplayPix: Boolean(config?.usaTokenDisplayPix && !mpTokenInput.trim()),
    mpTerminalId: mpTerminalId.trim(),
    mpTerminalNome: mpTerminalNome.trim(),
    stoneConfigurado: Boolean(config?.stoneConfigurado || stoneKeyInput.trim()),
    stoneKeyMascarada: config?.stoneKeyMascarada || '',
    stoneSerialDispositivo: stoneSerialDispositivo.trim(),
    stoneServiceRefererName: stoneServiceRefererName.trim(),
  };
  const prontaAgora = isMaquininhaPronta(previewConfigAtual);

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
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 bg-gradient-to-r from-sky-50 via-white to-emerald-50 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-sky-600 text-white flex items-center justify-center shadow-xs shrink-0">
              <CreditCard className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm sm:text-base font-black text-slate-900 truncate">
                  Maquininha de Cartão (Modo PDV)
                </h3>
                {ativo && (
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold border inline-flex items-center gap-1 ${
                      prontaAgora
                        ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                        : 'bg-amber-100 text-amber-800 border-amber-200'
                    }`}
                  >
                    <Wifi className="w-3 h-3" />
                    {prontaAgora
                      ? `${descreverProvedorMaquininha(provedor)} Pronto`
                      : 'Falta Terminal/Chave'}
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-600 truncate">
                Envia Crédito, Débito e QR PIX do tablet/PC direto para a maquininha via nuvem (sem cabos)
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
              <RefreshCw className="w-4 h-4 animate-spin text-sky-600" />
              <span>Carregando configurações da maquininha...</span>
            </div>
          )}

          {mensagemFeedback && (
            <div
              className={`p-3 rounded-xl border text-xs font-bold leading-relaxed ${
                mensagemFeedback.tipo === 'ok'
                  ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                  : mensagemFeedback.tipo === 'aviso'
                  ? 'bg-amber-50 border-amber-200 text-amber-900'
                  : 'bg-red-50 border-red-200 text-red-800'
              }`}
            >
              {mensagemFeedback.texto}
            </div>
          )}

          {/* 1. Ativação geral */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5">
            <label className="flex items-start justify-between gap-3 cursor-pointer">
              <div>
                <div className="text-xs sm:text-sm font-black text-slate-900">
                  Ativar Integração com Maquininha de Cartão
                </div>
                <div className="text-[11px] text-slate-600 leading-snug mt-0.5">
                  Habilita o botão <b>Enviar para Maquininha</b> no Caixa, Carrinho e Comandas para{' '}
                  <b>Crédito (1x a 12x)</b>, <b>Débito</b> e <b>QR Code PIX</b> direto no visor da máquina.
                </div>
              </div>
              <input
                type="checkbox"
                checked={ativo}
                onChange={(e) => setAtivo(e.target.checked)}
                className="w-5 h-5 accent-sky-600 mt-0.5 cursor-pointer shrink-0"
              />
            </label>
          </div>

          {/* 2. Seletor de provedor */}
          <div className="space-y-2">
            <div className="text-xs font-black text-slate-800 flex items-center gap-1.5">
              <Smartphone className="w-4 h-4 text-sky-600" />
              <span>Escolha a maquininha compatível:</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => setProvedor('mercadopago_point')}
                className={`text-left p-3 rounded-xl border-2 transition cursor-pointer ${
                  provedor === 'mercadopago_point'
                    ? 'border-sky-500 bg-sky-50/70'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <div className="flex items-center justify-between gap-1">
                  <span className="text-xs font-black text-slate-900 flex items-center gap-1.5">
                    <Zap className="w-3.5 h-3.5 text-sky-600" />
                    <span>Mercado Pago Point (Modo PDV)</span>
                  </span>
                  <span className="px-1.5 py-0.5 rounded bg-sky-100 text-sky-800 text-[9px] font-black">
                    Recomendada
                  </span>
                </div>
                <p className="text-[11px] text-slate-600 mt-1 leading-snug">
                  <b>Point Smart, Smart 2, Pro 2 e Pro 3</b>. Usa o mesmo Access Token do Display PIX, sem
                  mensalidade TEF.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setProvedor('stone_connect')}
                className={`text-left p-3 rounded-xl border-2 transition cursor-pointer ${
                  provedor === 'stone_connect'
                    ? 'border-emerald-500 bg-emerald-50/70'
                    : 'border-slate-200 bg-white hover:bg-slate-50'
                }`}
              >
                <div className="text-xs font-black text-slate-900 flex items-center gap-1.5">
                  <CreditCard className="w-3.5 h-3.5 text-emerald-700" />
                  <span>Stone Connect (Pagar.me)</span>
                </div>
                <p className="text-[11px] text-slate-600 mt-1 leading-snug">
                  <b>Stone POS / Smart POS</b> com API Connect habilitada pelo seu consultor Stone/Pagar.me.
                </p>
              </button>
            </div>
          </div>

          {/* 3A. Configuração Mercado Pago Point */}
          {provedor === 'mercadopago_point' && (
            <div className="rounded-xl border border-sky-200 bg-sky-50/50 p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h4 className="text-xs sm:text-sm font-black text-slate-900 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-sky-700" />
                  <span>Credenciais e Terminal Mercado Pago Point</span>
                </h4>
                <button
                  type="button"
                  disabled={testando}
                  onClick={() => void handleTestarConexao()}
                  className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <Search className="w-3.5 h-3.5" />
                  <span>{testando ? 'Consultando...' : 'Testar Conexão e Buscar Maquininhas'}</span>
                </button>
              </div>

              {config?.usaTokenDisplayPix && !mpTokenInput.trim() && (
                <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-[11px] text-emerald-900 font-semibold">
                  ✅ Reaproveitando automaticamente o Access Token já salvo no <b>Display PIX</b> (
                  <code>{config.mercadopagoTokenMascarado || 'APP_USR-****'}</code>). Só preencha abaixo se
                  quiser usar outra conta.
                </div>
              )}

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Access Token de Produção (Mercado Pago):
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="password"
                    value={mpTokenInput}
                    onChange={(e) => setMpTokenInput(e.target.value)}
                    placeholder={
                      config?.mercadopagoConfigurado
                        ? `Salvo: ${config.mercadopagoTokenMascarado || 'APP_USR-****'} (digite só para trocar)`
                        : 'APP_USR-...'
                    }
                    className="flex-1 min-w-0 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                  />
                  {config?.mercadopagoConfigurado && !config?.usaTokenDisplayPix && (
                    <button
                      type="button"
                      disabled={salvando}
                      onClick={() => {
                        if (window.confirm('Remover o token próprio salvo nesta tela?')) {
                          void handleSalvar({ limparMpToken: true });
                        }
                      }}
                      className="p-1.5 rounded-lg bg-white border border-red-200 hover:bg-red-50 text-red-600 cursor-pointer shrink-0"
                      title="Remover token próprio"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              {/* Lista de terminais retornados da API */}
              {terminaisMp.length > 0 && (
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-black text-slate-800">
                      Maquininhas encontradas na sua conta:
                    </span>
                    <button
                      type="button"
                      disabled={buscandoTerminais}
                      onClick={() => void handleAtualizarListaTerminais()}
                      className="text-[11px] font-bold text-sky-700 hover:underline inline-flex items-center gap-1 cursor-pointer"
                    >
                      <RefreshCw className={`w-3 h-3 ${buscandoTerminais ? 'animate-spin' : ''}`} />
                      <span>Atualizar lista</span>
                    </button>
                  </div>
                  <div className="space-y-1.5">
                    {terminaisMp.map((term) => {
                      const selecionado = mpTerminalId.trim() === term.id;
                      const isPdv = String(term.operating_mode || '').toUpperCase() === 'PDV';
                      const alterandoEste = alterandoModoTerminalId === term.id;
                      return (
                        <div
                          key={term.id}
                          onClick={() => setMpTerminalId(term.id)}
                          className={`p-2.5 rounded-xl border transition cursor-pointer flex items-center justify-between gap-2 flex-wrap ${
                            selecionado
                              ? 'border-sky-500 bg-white shadow-xs'
                              : 'border-slate-200 bg-white/80 hover:bg-white'
                          }`}
                        >
                          <div className="min-w-0">
                            <div className="flex items-center gap-1.5 flex-wrap">
                              <span className="text-xs font-black text-slate-900 font-mono break-all">
                                {term.id}
                              </span>
                              <span
                                className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                                  isPdv
                                    ? 'bg-emerald-100 text-emerald-800'
                                    : 'bg-amber-100 text-amber-800'
                                }`}
                              >
                                {isPdv ? 'Modo PDV ✓' : 'STANDALONE (Avulsa)'}
                              </span>
                              {selecionado && (
                                <span className="px-1.5 py-0.5 rounded bg-sky-100 text-sky-800 text-[10px] font-black">
                                  Selecionada
                                </span>
                              )}
                            </div>
                            {(term.store_id || term.pos_id) && (
                              <div className="text-[10px] text-slate-500 mt-0.5">
                                {term.store_id ? `Loja: ${term.store_id}` : ''}{' '}
                                {term.pos_id ? `• Caixa: ${term.pos_id}` : ''}
                              </div>
                            )}
                          </div>

                          <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                            {!isPdv ? (
                              <button
                                type="button"
                                disabled={alterandoEste}
                                onClick={() => void handleMudarModoTerminal(term.id, 'PDV')}
                                className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-extrabold cursor-pointer disabled:opacity-50"
                              >
                                {alterandoEste ? 'Ativando...' : 'Ativar Modo PDV'}
                              </button>
                            ) : (
                              <button
                                type="button"
                                disabled={alterandoEste}
                                onClick={() => void handleMudarModoTerminal(term.id, 'STANDALONE')}
                                className="px-2 py-1 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-slate-700 text-[10px] font-bold cursor-pointer disabled:opacity-50"
                              >
                                {alterandoEste ? 'Alterando...' : 'Voltar Avulsa'}
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    ID do Terminal Point (<code>terminal_id</code>):
                  </label>
                  <input
                    type="text"
                    value={mpTerminalId}
                    onChange={(e) => setMpTerminalId(e.target.value)}
                    placeholder="Ex: NEWLAND_N950__N950NCB..."
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Apelido da Maquininha (opcional):
                  </label>
                  <input
                    type="text"
                    maxLength={60}
                    value={mpTerminalNome}
                    onChange={(e) => setMpTerminalNome(e.target.value)}
                    placeholder="Ex: Point Balcão 01"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                  />
                </div>
              </div>
            </div>
          )}

          {/* 3B. Configuração Stone Connect */}
          {provedor === 'stone_connect' && (
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/50 p-3.5 space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h4 className="text-xs sm:text-sm font-black text-slate-900 flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4 text-emerald-700" />
                  <span>Credenciais Stone Connect (Pagar.me API v5)</span>
                </h4>
                <button
                  type="button"
                  disabled={testando}
                  onClick={() => void handleTestarConexao()}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-60"
                >
                  <Zap className="w-3.5 h-3.5" />
                  <span>{testando ? 'Testando...' : 'Testar Conexão Stone'}</span>
                </button>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Chave Secreta Pagar.me / Stone (<code>sk_...</code>):
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="password"
                    value={stoneKeyInput}
                    onChange={(e) => setStoneKeyInput(e.target.value)}
                    placeholder={
                      config?.stoneConfigurado
                        ? `Salva: ${config.stoneKeyMascarada || 'sk_****'} (digite só para trocar)`
                        : 'sk_...'
                    }
                    className="flex-1 min-w-0 px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                  />
                  {config?.stoneConfigurado && (
                    <button
                      type="button"
                      disabled={salvando}
                      onClick={() => {
                        if (window.confirm('Remover a chave Stone / Pagar.me salva?')) {
                          void handleSalvar({ limparStoneKey: true });
                        }
                      }}
                      className="p-1.5 rounded-lg bg-white border border-red-200 hover:bg-red-50 text-red-600 cursor-pointer shrink-0"
                      title="Remover chave Stone salva"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    Nº de Série da Maquininha (opcional):
                  </label>
                  <input
                    type="text"
                    maxLength={80}
                    value={stoneSerialDispositivo}
                    onChange={(e) => setStoneSerialDispositivo(e.target.value)}
                    placeholder="Vazio envia para todas da loja"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-700 mb-1">
                    ServiceRefererName (opcional — Partner Hub):
                  </label>
                  <input
                    type="text"
                    maxLength={120}
                    value={stoneServiceRefererName}
                    onChange={(e) => setStoneServiceRefererName(e.target.value)}
                    placeholder="Identificador de parceiro Stone"
                    className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-xs"
                  />
                </div>
              </div>
            </div>
          )}

          {/* 4. Preferências operacionais */}
          <div className="rounded-xl border border-slate-200 p-3.5 space-y-2.5">
            <h4 className="text-xs sm:text-sm font-black text-slate-900">
              Comportamento no Caixa
            </h4>

            <label className="flex items-start gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={finalizarAutoAoAprovar}
                onChange={(e) => setFinalizarAutoAoAprovar(e.target.checked)}
                className="w-4 h-4 accent-emerald-600 mt-0.5 cursor-pointer shrink-0"
              />
              <span>Finalizar a venda automaticamente no PDV assim que a maquininha aprovar</span>
            </label>

            <label className="flex items-start gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={enviarPixParaMaquininha}
                onChange={(e) => setEnviarPixParaMaquininha(e.target.checked)}
                className="w-4 h-4 accent-emerald-600 mt-0.5 cursor-pointer shrink-0"
              />
              <span>Permitir enviar QR Code PIX para a tela da maquininha (além do Crédito e Débito)</span>
            </label>

            <label className="flex items-start gap-2 text-xs font-semibold text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={imprimirComprovante}
                onChange={(e) => setImprimirComprovante(e.target.checked)}
                className="w-4 h-4 accent-emerald-600 mt-0.5 cursor-pointer shrink-0"
              />
              <span>Imprimir via/comprovante na bobina da própria maquininha (nos modelos com impressora)</span>
            </label>

            <div className="pt-1">
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Taxa/juros quando parcelar no Crédito (2x a 12x):
              </label>
              <select
                value={quemPagaJuros}
                onChange={(e) =>
                  setQuemPagaJuros(e.target.value === 'buyer' ? 'buyer' : 'seller')
                }
                className="w-full sm:w-auto px-3 py-1.5 rounded-lg border border-slate-300 bg-white text-xs font-bold text-slate-800"
              >
                <option value="seller">Sem juros para o cliente (lojista absorve)</option>
                <option value="buyer">Com juros para o cliente (comprador/emissor)</option>
              </select>
            </div>
          </div>

          {/* 5. Webhook opcional */}
          {urlWebhookAtual && (
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <button
                  type="button"
                  onClick={() => setWebhookAberto((v) => !v)}
                  className="text-[11px] font-black text-slate-700 hover:underline cursor-pointer"
                >
                  {webhookAberto
                    ? '▼ Ocultar URL de Webhook (notificação instantânea opcional)'
                    : '▶ Ver URL de Webhook (notificação instantânea opcional)'}
                </button>
                {webhookAberto && (
                  <button
                    type="button"
                    disabled={salvando}
                    onClick={() => {
                      if (
                        window.confirm(
                          'Gerar nova assinatura de Webhook? Você precisará atualizar a URL cadastrada no portal do provedor.'
                        )
                      ) {
                        void handleSalvar({ regenerarWebhookToken: true });
                      }
                    }}
                    className="px-2 py-1 rounded-lg bg-white border border-slate-300 text-[10px] font-bold text-slate-700 inline-flex items-center gap-1 cursor-pointer"
                  >
                    <KeyRound className="w-3 h-3" />
                    <span>Regenerar segredo</span>
                  </button>
                )}
              </div>

              {webhookAberto && (
                <div className="mt-2 space-y-1.5">
                  <p className="text-[10.5px] text-slate-600 leading-snug">
                    O PDV já consulta a aprovação em tempo real automaticamente. Se desejar aceleração extra
                    via Webhook no painel de desenvolvedor do provedor, cole esta URL:
                  </p>
                  <div className="flex items-center gap-1.5">
                    <input
                      type="text"
                      readOnly
                      value={urlWebhookAtual}
                      className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-[10px] font-mono text-slate-600"
                    />
                    <button
                      type="button"
                      onClick={copiarWebhook}
                      className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-[11px] font-bold text-slate-700 cursor-pointer shrink-0 inline-flex items-center gap-1"
                    >
                      {copiadoWebhook ? (
                        <Check className="w-3.5 h-3.5 text-emerald-600" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>{copiadoWebhook ? 'Copiado' : 'Copiar'}</span>
                    </button>
                  </div>
                </div>
              )}
            </div>
          )}

          {/* 6. Dica rápida de compatibilidade */}
          <div className="rounded-xl border border-amber-200 bg-amber-50/50 p-3 text-[11px] text-amber-950 space-y-1">
            <div className="font-black flex items-center gap-1.5">
              <Sparkles className="w-3.5 h-3.5 text-amber-600" />
              <span>Como usar no dia a dia</span>
            </div>
            <p className="leading-snug text-amber-900">
              Conecte sua maquininha no Wi-Fi ou 4G, deixe esta opção ativada e, ao vender no{' '}
              <b>Crédito</b>, <b>Débito</b> ou <b>PIX</b>, clique em <b>Enviar para Maquininha</b>. O valor
              aparece na hora na tela da máquina e o sistema fecha a venda sozinho após a aprovação.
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
            Cancelar
          </button>
          <button
            type="button"
            disabled={salvando}
            onClick={() => void handleSalvar()}
            className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-black cursor-pointer disabled:opacity-60"
          >
            {salvando ? 'Salvando...' : 'Salvar Configuração'}
          </button>
        </div>
      </div>
    </div>
  );
};
