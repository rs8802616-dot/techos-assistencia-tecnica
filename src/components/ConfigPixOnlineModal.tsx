import React, { useEffect, useState } from 'react';
import {
  Building2,
  Check,
  Copy,
  KeyRound,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  Trash2,
  Webhook,
  X,
  Zap,
} from 'lucide-react';
type Supermercado = { id: string; nome: string; marca?: string; cnpj?: string; chavePix?: string; cidade?: string };
import { useVoltarHierarquico } from '../hooks/useVoltarHierarquico';
import {
  AmbientePixOnline,
  CATALOGO_PROVEDORES_PIX,
  ChavePixAsaasInfo,
  ConfigPixOnline,
  ProvedorPixOnline,
  isPixOnlinePronto,
  obterConfigPixOnlineServidor,
  salvarConfigPixOnlineServidor,
  testarConexaoPixOnlineServidor,
} from '../lib/pixOnlineClient';

interface ConfigPixOnlineModalProps {
  visivel: boolean;
  onFechar: () => void;
  loja: Supermercado | null;
  onConfigAtualizada?: (novaConfig: ConfigPixOnline) => void;
}

export const ConfigPixOnlineModal: React.FC<ConfigPixOnlineModalProps> = ({
  visivel,
  onFechar,
  loja,
  onConfigAtualizada,
}) => {
  const lojaId = String(loja?.id || '').trim();
  const [carregando, setCarregando] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [testando, setTestando] = useState(false);
  const [config, setConfig] = useState<ConfigPixOnline | null>(null);

  const [ativo, setAtivo] = useState(false);
  const [ativoNoDelivery, setAtivoNoDelivery] = useState(true);
  const [provedor, setProvedor] = useState<ProvedorPixOnline>('mercadopago');
  const [ambiente, setAmbiente] = useState<AmbientePixOnline>('producao');
  const [finalizarAutoAoAprovar, setFinalizarAutoAoAprovar] = useState(true);
  const [expiracaoSegundos, setExpiracaoSegundos] = useState(600);
  const [apiTokenInput, setApiTokenInput] = useState('');
  const [asaasChavePix, setAsaasChavePix] = useState('');
  const [pagbankDocumentoPadrao, setPagbankDocumentoPadrao] = useState('');
  const [chavesPixAsaas, setChavesPixAsaas] = useState<ChavePixAsaasInfo[]>([]);

  const [copiadoWebhook, setCopiadoWebhook] = useState(false);
  const [mensagemFeedback, setMensagemFeedback] = useState<{
    tipo: 'ok' | 'erro' | 'aviso';
    texto: string;
  } | null>(null);

  useVoltarHierarquico(visivel, onFechar);

  const preencherEstados = (cfg: ConfigPixOnline) => {
    setConfig(cfg);
    setAtivo(Boolean(cfg.ativo));
    setAtivoNoDelivery(cfg.ativoNoDelivery !== false);
    setProvedor(cfg.provedor || 'mercadopago');
    setAmbiente(cfg.ambiente === 'homologacao' ? 'homologacao' : 'producao');
    setFinalizarAutoAoAprovar(cfg.finalizarAutoAoAprovar !== false);
    setExpiracaoSegundos(Number(cfg.expiracaoSegundos || 600) || 600);
    setAsaasChavePix(String(cfg.asaasChavePix || ''));
    const docSalvo = String(cfg.pagbankDocumentoPadrao || '');
    setPagbankDocumentoPadrao(docSalvo || String(loja?.cnpj || '').replace(/\D/g, ''));
  };

  useEffect(() => {
    if (!visivel || !lojaId) return;
    let ativoEffect = true;
    setCarregando(true);
    setMensagemFeedback(null);
    setApiTokenInput('');
    setChavesPixAsaas([]);

    void obterConfigPixOnlineServidor(lojaId).then((res) => {
      if (!ativoEffect) return;
      setCarregando(false);
      if (res.sucesso && res.config) {
        preencherEstados(res.config);
        onConfigAtualizada?.(res.config);
      } else {
        setPagbankDocumentoPadrao(String(loja?.cnpj || '').replace(/\D/g, ''));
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

  const infoProvedorAtual =
    CATALOGO_PROVEDORES_PIX.find((p) => p.id === provedor) || CATALOGO_PROVEDORES_PIX[0];
  const pronta = isPixOnlinePronto(config);

  const copiarWebhook = () => {
    if (!config?.webhookUrl) return;
    navigator.clipboard?.writeText(config.webhookUrl).catch(() => {});
    setCopiadoWebhook(true);
    setTimeout(() => setCopiadoWebhook(false), 2200);
  };

  const handleSalvar = async (opcoesExtras?: {
    limparToken?: boolean;
    regenerarWebhookSecret?: boolean;
  }) => {
    if (!lojaId) return;
    setSalvando(true);
    setMensagemFeedback(null);
    try {
      const res = await salvarConfigPixOnlineServidor(lojaId, {
        ativo,
        ativoNoDelivery,
        provedor,
        ambiente,
        finalizarAutoAoAprovar,
        expiracaoSegundos,
        asaasChavePix: asaasChavePix.trim(),
        pagbankDocumentoPadrao: pagbankDocumentoPadrao.replace(/\D/g, ''),
        ...(apiTokenInput.trim() ? { apiToken: apiTokenInput.trim() } : {}),
        ...(opcoesExtras?.limparToken ? { limparToken: true } : {}),
        ...(opcoesExtras?.regenerarWebhookSecret ? { regenerarWebhookSecret: true } : {}),
      });
      if (res.sucesso && res.config) {
        preencherEstados(res.config);
        setApiTokenInput('');
        onConfigAtualizada?.(res.config);
        setMensagemFeedback({
          tipo: 'ok',
          texto: opcoesExtras?.limparToken
            ? 'Token removido desta loja.'
            : opcoesExtras?.regenerarWebhookSecret
            ? 'Novo segredo de Webhook gerado exclusivamente para esta loja!'
            : `PIX Automático (${infoProvedorAtual.nome}) salvo para esta loja com sucesso!`,
        });
      } else {
        setMensagemFeedback({
          tipo: 'erro',
          texto: res.erro || 'Não foi possível salvar as configurações.',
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
      const res = await testarConexaoPixOnlineServidor(lojaId, {
        provedor,
        ambiente,
        apiToken: apiTokenInput.trim() || undefined,
      });
      if (res.sucesso) {
        if (res.chavesPixAsaas && res.chavesPixAsaas.length > 0) {
          setChavesPixAsaas(res.chavesPixAsaas);
          if (!asaasChavePix.trim()) {
            setAsaasChavePix(res.chavesPixAsaas[0].chave);
          }
        }
        setMensagemFeedback({
          tipo: 'ok',
          texto: res.mensagem || 'Credenciais válidas e conta conectada!',
        });
      } else {
        setMensagemFeedback({
          tipo: 'erro',
          texto: res.erro || 'Não foi possível validar as credenciais no banco selecionado.',
        });
      }
    } finally {
      setTestando(false);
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
        <div className="px-4 sm:px-5 py-3.5 border-b border-slate-200 bg-gradient-to-r from-emerald-50 via-white to-sky-50 flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-600 text-white flex items-center justify-center shadow-xs shrink-0">
              <Zap className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="text-sm sm:text-base font-black text-slate-900 truncate">
                  PIX Automático + Confirmação via Webhook
                </h3>
                {pronta && (
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-emerald-100 text-emerald-800 border border-emerald-200">
                    {infoProvedorAtual.nome} Ativo
                  </span>
                )}
              </div>
              <p className="text-[11px] text-slate-600 truncate flex items-center gap-1">
                <Building2 className="w-3 h-3 text-emerald-700 shrink-0" />
                <span>
                  Loja: <b>{loja?.marca || loja?.nome || lojaId}</b> — cada loja usa sua própria conta bancária
                </span>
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
              <RefreshCw className="w-4 h-4 animate-spin text-emerald-600" />
              <span>Carregando configuração bancária desta loja...</span>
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

          {/* 1. Ativação geral para esta loja */}
          <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3.5 space-y-3">
            <label className="flex items-start justify-between gap-3 cursor-pointer">
              <div>
                <div className="text-xs sm:text-sm font-black text-slate-900">
                  Ativar PIX Automático com baixa instantânea nesta loja
                </div>
                <div className="text-[11px] text-slate-600 leading-snug mt-0.5">
                  Ao pagar no caixa, comanda ou delivery, o Webhook revalida no banco e finaliza automaticamente
                  (baixa de estoque, caixa e histórico financeiro). Lojas sem ativação continuam usando a Chave PIX
                  estática normalmente.
                </div>
              </div>
              <input
                type="checkbox"
                checked={ativo}
                onChange={(e) => setAtivo(e.target.checked)}
                className="w-5 h-5 accent-emerald-600 mt-0.5 cursor-pointer shrink-0"
              />
            </label>
          </div>

          {/* 2. Escolha do Banco / Provedor exclusivo desta loja */}
          <div className="rounded-xl border border-slate-200 p-3.5 space-y-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-700" />
                <h4 className="text-xs sm:text-sm font-black text-slate-900">
                  Banco / Provedor PIX desta Loja
                </h4>
              </div>
              <div className="inline-flex rounded-lg border border-slate-200 bg-slate-50 p-0.5 text-[11px] font-bold">
                <button
                  type="button"
                  onClick={() => setAmbiente('producao')}
                  className={`px-2.5 py-1 rounded-md cursor-pointer transition ${
                    ambiente === 'producao'
                      ? 'bg-emerald-600 text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Produção (Real)
                </button>
                <button
                  type="button"
                  onClick={() => setAmbiente('homologacao')}
                  className={`px-2.5 py-1 rounded-md cursor-pointer transition ${
                    ambiente === 'homologacao'
                      ? 'bg-amber-500 text-white shadow-2xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Homologação (Teste)
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {CATALOGO_PROVEDORES_PIX.map((item) => {
                const selecionado = provedor === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setProvedor(item.id)}
                    className={`text-left p-3 rounded-xl border-2 transition cursor-pointer ${
                      selecionado
                        ? 'border-emerald-500 bg-emerald-50/70 shadow-2xs'
                        : 'border-slate-200 bg-white hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-1.5">
                      <span className="text-xs font-black text-slate-900">{item.nome}</span>
                      <span className="px-1.5 py-0.5 rounded bg-slate-100 text-[9.5px] font-bold text-slate-700">
                        {item.tiposConta}
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-600 mt-1 leading-snug">{item.subtitulo}</p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* 3. Credenciais da Loja no Banco Selecionado */}
          <div className="rounded-xl border border-sky-200 bg-sky-50/50 p-3.5 space-y-3">
            <div className="flex items-center gap-2">
              <KeyRound className="w-4 h-4 text-sky-700" />
              <h4 className="text-xs sm:text-sm font-black text-slate-900">
                Credenciais — {infoProvedorAtual.nome}
              </h4>
            </div>
            <p className="text-[11px] text-slate-600 leading-snug">
              Onde encontrar: <b>{infoProvedorAtual.ondeObterToken}</b>. O token fica salvo com segurança apenas no
              servidor e nunca aparece inteiro no navegador.
            </p>

            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Token / Chave de API ({infoProvedorAtual.nome}):
              </label>
              <div className="flex items-center gap-1.5 flex-wrap sm:flex-nowrap">
                <input
                  type="password"
                  value={apiTokenInput}
                  onChange={(e) => setApiTokenInput(e.target.value)}
                  placeholder={
                    config?.tokenConfigurado
                      ? `Salvo: ${config.tokenMascarado || '****'} (digite só para trocar)`
                      : infoProvedorAtual.placeholderToken
                  }
                  className="flex-1 min-w-[200px] px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs"
                />
                <button
                  type="button"
                  disabled={testando}
                  onClick={() => void handleTestarConexao()}
                  className="px-3 py-2 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-[11px] font-extrabold cursor-pointer disabled:opacity-50 shrink-0"
                >
                  {testando ? 'Testando...' : 'Testar Conexão'}
                </button>
                {config?.tokenConfigurado && (
                  <button
                    type="button"
                    disabled={salvando}
                    onClick={() => {
                      if (window.confirm('Remover o token salvo desta loja?')) {
                        void handleSalvar({ limparToken: true });
                      }
                    }}
                    className="p-2 rounded-lg bg-white border border-red-200 hover:bg-red-50 text-red-600 cursor-pointer shrink-0"
                    title="Remover token salvo"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>
            </div>

            {provedor === 'asaas' && (
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Chave PIX cadastrada na sua conta Asaas (obrigatória para gerar o QR):
                </label>
                <input
                  type="text"
                  value={asaasChavePix}
                  onChange={(e) => setAsaasChavePix(e.target.value)}
                  placeholder="Ex: CNPJ, e-mail ou chave aleatória do Asaas"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs"
                />
                {chavesPixAsaas.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-2">
                    {chavesPixAsaas.map((item) => (
                      <button
                        key={item.chave}
                        type="button"
                        onClick={() => setAsaasChavePix(item.chave)}
                        className={`px-2 py-1 rounded-md border text-[10.5px] font-bold cursor-pointer ${
                          asaasChavePix === item.chave
                            ? 'bg-emerald-600 text-white border-emerald-600'
                            : 'bg-white text-slate-700 border-slate-300 hover:bg-slate-50'
                        }`}
                      >
                        Usar {item.tipo || 'Chave'}: {item.chave}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}

            {provedor === 'pagbank' && (
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  CPF ou CNPJ padrão exigido pelo PagBank nos pedidos PIX de balcão:
                </label>
                <input
                  type="text"
                  inputMode="numeric"
                  maxLength={18}
                  value={pagbankDocumentoPadrao}
                  onChange={(e) => setPagbankDocumentoPadrao(e.target.value.replace(/\D/g, ''))}
                  placeholder="Somente números (11 dígitos CPF ou 14 dígitos CNPJ)"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-mono"
                />
              </div>
            )}
          </div>

          {/* 4. Comportamento Automático (Baixa + Delivery) */}
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-3.5 space-y-2.5">
            <div className="flex items-center gap-2">
              <Sparkles className="w-4 h-4 text-emerald-700" />
              <h4 className="text-xs sm:text-sm font-black text-slate-900">
                Automação após Confirmação do Pagamento
              </h4>
            </div>

            <label className="flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={finalizarAutoAoAprovar}
                onChange={(e) => setFinalizarAutoAoAprovar(e.target.checked)}
                className="w-4 h-4 accent-emerald-600 cursor-pointer shrink-0"
              />
              <span>
                Finalizar venda automaticamente no PDV / Comandas ao receber PIX (baixa de estoque, caixa e histórico)
              </span>
            </label>

            <label className="flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
              <input
                type="checkbox"
                checked={ativoNoDelivery}
                onChange={(e) => setAtivoNoDelivery(e.target.checked)}
                className="w-4 h-4 accent-emerald-600 cursor-pointer shrink-0"
              />
              <span>
                Ativar QR Code PIX Automático no Cardápio Delivery (marca pedido como pago automaticamente)
              </span>
            </label>

            <div className="pt-1 flex items-center gap-2 flex-wrap">
              <label className="text-[11px] font-bold text-slate-700">Validade de cada QR Code:</label>
              <select
                value={expiracaoSegundos}
                onChange={(e) => setExpiracaoSegundos(Number(e.target.value) || 600)}
                className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-xs font-bold text-slate-800"
              >
                <option value={300}>5 minutos</option>
                <option value={600}>10 minutos (Recomendado)</option>
                <option value={900}>15 minutos</option>
                <option value={1800}>30 minutos</option>
              </select>
            </div>
          </div>

          {/* 5. URL de Webhook exclusiva desta loja */}
          {config?.webhookUrl && (
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <div className="flex items-center gap-2">
                  <Webhook className="w-4 h-4 text-slate-700" />
                  <h4 className="text-xs font-black text-slate-900">
                    URL de Webhook Exclusiva desta Loja ({infoProvedorAtual.nome})
                  </h4>
                </div>
                <button
                  type="button"
                  disabled={salvando}
                  onClick={() => {
                    if (window.confirm('Gerar um novo segredo de Webhook invalidará a URL antiga no painel do banco. Deseja continuar?')) {
                      void handleSalvar({ regenerarWebhookSecret: true });
                    }
                  }}
                  className="px-2 py-1 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-[10.5px] font-bold text-slate-700 cursor-pointer"
                >
                  Trocar Segredo
                </button>
              </div>
              <p className="text-[11px] text-slate-600 leading-snug">
                {infoProvedorAtual.webhookAutomaticoPorCobranca
                  ? '✅ Enviada automaticamente pelo sistema dentro de cada cobrança criada — não exige cadastro manual no painel (opcionalmente você também pode colar abaixo).'
                  : '🔗 Cole esta URL 1 única vez no painel de Webhooks da sua conta para receber confirmação instantânea:'}
              </p>
              <div className="flex items-center gap-1.5">
                <input
                  type="text"
                  readOnly
                  value={config.webhookUrl}
                  className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white text-[10.5px] font-mono text-slate-600"
                />
                <button
                  type="button"
                  onClick={copiarWebhook}
                  className="px-3 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-100 text-[11px] font-bold text-slate-700 cursor-pointer shrink-0 inline-flex items-center gap-1"
                >
                  {copiadoWebhook ? (
                    <Check className="w-3.5 h-3.5 text-emerald-600" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiadoWebhook ? 'Copiado!' : 'Copiar'}</span>
                </button>
              </div>
            </div>
          )}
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
            {salvando ? 'Salvando...' : 'Salvar Banco PIX da Loja'}
          </button>
        </div>
      </div>
    </div>
  );
};
