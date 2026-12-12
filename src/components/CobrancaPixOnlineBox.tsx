import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  CobrancaPixOnlineAtiva,
  ConfigPixOnline,
  cancelarCobrancaPixOnlineServidor,
  consultarCobrancaPixOnlineServidor,
  criarCobrancaPixOnlineServidor,
  descreverProvedorPixOnline,
  isPixOnlinePronto,
} from '../lib/pixOnlineClient';
import { publicarPagoNoDisplay, publicarPixNoDisplay } from '../lib/displayPixClient';
import { gerarQrCodeSvgDataUrl } from '../utils/pixUtils';
import { tocarSomSucesso } from '../lib/soundUtils';

interface CobrancaPixOnlineBoxProps {
  lojaId?: string;
  configPixOnline?: ConfigPixOnline | null;
  valor: number;
  descricao?: string;
  origem?: 'pdv' | 'comanda';
  bloqueado?: boolean;
  compacto?: boolean;
  displayHabilitado?: boolean;
  usarNuvemDisplay?: boolean;
  nomeDisplay?: string;
  onAbrirConfigPixOnline?: () => void;
  onPagamentoAprovado: () => void | Promise<void>;
}

function formatarReais(valor: number): string {
  return Number(valor || 0).toFixed(2).replace('.', ',');
}

function formatarContagem(seg: number): string {
  const s = Math.max(0, Math.floor(seg));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, '0')}:${String(r).padStart(2, '0')}`;
}

export const CobrancaPixOnlineBox: React.FC<CobrancaPixOnlineBoxProps> = ({
  lojaId,
  configPixOnline,
  valor,
  descricao,
  origem = 'pdv',
  bloqueado = false,
  compacto = false,
  displayHabilitado = false,
  usarNuvemDisplay = false,
  nomeDisplay = 'Loja',
  onAbrirConfigPixOnline,
  onPagamentoAprovado,
}) => {
  const [cobranca, setCobranca] = useState<CobrancaPixOnlineAtiva | null>(null);
  const [gerando, setGerando] = useState(false);
  const [consultando, setConsultando] = useState(false);
  const [cancelando, setCancelando] = useState(false);
  const [copiado, setCopiado] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [agoraMs, setAgoraMs] = useState(() => Date.now());

  const onPagamentoAprovadoRef = useRef(onPagamentoAprovado);
  onPagamentoAprovadoRef.current = onPagamentoAprovado;
  const cobrancaFinalizadaRef = useRef<string>('');

  const pronta = isPixOnlinePronto(configPixOnline);
  const provedorNome = descreverProvedorPixOnline(configPixOnline?.provedor);

  // Limpa cobrança se o carrinho zerar ou valor mudar
  useEffect(() => {
    if (valor <= 0) {
      setCobranca(null);
      setErro(null);
      cobrancaFinalizadaRef.current = '';
      return;
    }
    if (cobranca && Math.abs(cobranca.valor - valor) > 0.009) {
      setCobranca(null);
      setErro(null);
      cobrancaFinalizadaRef.current = '';
    }
  }, [valor, cobranca]);

  // Limpa se trocar de loja
  useEffect(() => {
    setCobranca(null);
    setErro(null);
    cobrancaFinalizadaRef.current = '';
  }, [lojaId]);

  const processarRetorno = (nova: CobrancaPixOnlineAtiva) => {
    setCobranca(nova);
    if (nova.status === 'pago') {
      tocarSomSucesso();
      if (displayHabilitado && lojaId) {
        void publicarPagoNoDisplay({
          lojaId,
          valor: nova.valor,
          nomeLoja: nomeDisplay,
          usarNuvem: usarNuvemDisplay,
        });
      }
      if (
        configPixOnline?.finalizarAutoAoAprovar !== false &&
        cobrancaFinalizadaRef.current !== nova.cobrancaId
      ) {
        cobrancaFinalizadaRef.current = nova.cobrancaId;
        window.setTimeout(() => {
          void onPagamentoAprovadoRef.current();
        }, 150);
      }
    }
  };
  const processarRetornoRef = useRef(processarRetorno);
  processarRetornoRef.current = processarRetorno;

  // Polling automático enquanto houver cobrança pendente
  useEffect(() => {
    if (!cobranca || cobranca.status !== 'pendente' || !lojaId) return;
    const cobrancaAlvoId = cobranca.cobrancaId;
    const poll = window.setInterval(() => {
      void consultarCobrancaPixOnlineServidor(lojaId, cobrancaAlvoId).then((res) => {
        if (res.sucesso && res.cobranca) {
          processarRetornoRef.current(res.cobranca);
        }
      });
    }, 2200);
    const tick = window.setInterval(() => {
      setAgoraMs(Date.now());
    }, 1000);
    return () => {
      window.clearInterval(poll);
      window.clearInterval(tick);
    };
  }, [cobranca?.cobrancaId, cobranca?.status, lojaId]);

  const qrSvgUrl = useMemo(() => {
    if (!cobranca?.qrCode) return '';
    return gerarQrCodeSvgDataUrl(cobranca.qrCode, compacto ? 116 : 156);
  }, [cobranca?.qrCode, compacto]);

  if (!configPixOnline?.ativo) return null;

  if (!pronta) {
    return (
      <div
        style={{
          marginTop: '6px',
          background: '#fffbeb',
          border: '1px solid #fcd34d',
          borderRadius: '8px',
          padding: compacto ? '6px 8px' : '8px 10px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '8px',
        }}
      >
        <span style={{ fontSize: compacto ? '11px' : '12px', fontWeight: 700, color: '#92400e' }}>
          ⚡ PIX Automático ativo, mas faltam credenciais do banco ({provedorNome}).
        </span>
        {onAbrirConfigPixOnline && (
          <button
            type="button"
            onClick={onAbrirConfigPixOnline}
            style={{
              padding: '3px 8px',
              borderRadius: '6px',
              border: '1px solid #f59e0b',
              background: '#ffffff',
              color: '#b45309',
              fontSize: '10.5px',
              fontWeight: 800,
              cursor: 'pointer',
              flexShrink: 0,
            }}
          >
            Configurar
          </button>
        )}
      </div>
    );
  }

  const handleGerarCobranca = async () => {
    if (!lojaId || valor <= 0 || gerando || bloqueado) return;
    setGerando(true);
    setErro(null);
    cobrancaFinalizadaRef.current = '';
    try {
      const res = await criarCobrancaPixOnlineServidor(lojaId, {
        valor,
        descricao: descricao || `Venda PIX - ${nomeDisplay}`,
        origem,
        nomeLoja: nomeDisplay,
      });
      if (!res.sucesso || !res.cobranca) {
        setErro(res.erro || 'Não foi possível gerar cobrança PIX.');
        return;
      }
      setCobranca(res.cobranca);
      setAgoraMs(Date.now());
      // Envia também via cabo USB se conectado localmente (nuvem já foi atualizada pelo backend)
      if (displayHabilitado && res.cobranca.qrCode) {
        void publicarPixNoDisplay({
          lojaId,
          valor: res.cobranca.valor,
          payloadPix: res.cobranca.qrCode,
          nomeLoja: nomeDisplay,
          txid: res.cobranca.externalRef.slice(0, 25),
          usarNuvem: false,
          forcar: true,
        });
      }
    } finally {
      setGerando(false);
    }
  };

  const handleVerificarAgora = async () => {
    if (!lojaId || !cobranca || consultando) return;
    setConsultando(true);
    setErro(null);
    try {
      const res = await consultarCobrancaPixOnlineServidor(lojaId, cobranca.cobrancaId);
      if (res.sucesso && res.cobranca) {
        processarRetorno(res.cobranca);
        if (res.aviso && !res.cobranca.pago) {
          setErro(res.aviso);
        }
      } else if (res.erro) {
        setErro(res.erro);
      }
    } finally {
      setConsultando(false);
    }
  };

  const handleCancelar = async () => {
    if (!lojaId || !cobranca || cancelando) return;
    setCancelando(true);
    setErro(null);
    try {
      const res = await cancelarCobrancaPixOnlineServidor(lojaId, cobranca.cobrancaId);
      if (res.sucesso) {
        setCobranca(null);
      } else if (res.erro) {
        setErro(res.erro);
      }
    } finally {
      setCancelando(false);
    }
  };

  const handleCopiar = () => {
    if (!cobranca?.qrCode) return;
    navigator.clipboard?.writeText(cobranca.qrCode).catch(() => {});
    setCopiado(true);
    setTimeout(() => setCopiado(false), 2200);
  };

  const segundosRestantes = cobranca?.expiraEm ? Math.max(0, Math.floor((cobranca.expiraEm - agoraMs) / 1000)) : 0;

  return (
    <div
      style={{
        marginTop: '6px',
        background: cobranca?.status === 'pago' ? '#ecfdf5' : '#f0fdf4',
        border: `1.5px solid ${cobranca?.status === 'pago' ? '#16a34a' : '#86efac'}`,
        borderRadius: '11px',
        padding: compacto ? '8px 10px' : '11px 12px',
        display: 'flex',
        flexDirection: 'column',
        gap: '7px',
      }}
    >
      {!cobranca ? (
        <button
          type="button"
          disabled={gerando || bloqueado || valor <= 0}
          onClick={() => void handleGerarCobranca()}
          style={{
            width: '100%',
            padding: compacto ? '8px 10px' : '10px 12px',
            borderRadius: '8px',
            border: 'none',
            background: bloqueado ? '#cbd5e1' : '#059669',
            color: bloqueado ? '#64748b' : '#ffffff',
            fontSize: compacto ? '11.5px' : '12.5px',
            fontWeight: 800,
            cursor: gerando ? 'wait' : bloqueado ? 'not-allowed' : 'pointer',
            boxShadow: bloqueado ? 'none' : '0 2px 8px rgba(5, 150, 105, 0.25)',
          }}
        >
          {gerando
            ? `Gerando PIX no ${provedorNome}...`
            : `⚡ Gerar QR PIX Automático (${provedorNome}) • R$ ${formatarReais(valor)}`}
        </button>
      ) : cobranca.status === 'pago' ? (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', flexWrap: 'wrap' }}>
          <span style={{ fontSize: compacto ? '12px' : '13px', fontWeight: 900, color: '#15803d' }}>
            ✅ PIX Pago e Confirmado ({provedorNome})!
          </span>
          <span style={{ fontSize: '11px', fontWeight: 800, color: '#166534' }}>
            R$ {formatarReais(cobranca.valor)}
          </span>
        </div>
      ) : cobranca.status !== 'pendente' ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
          <div style={{ fontSize: '11.5px', fontWeight: 800, color: '#b45309' }}>
            ⚠️ Cobrança PIX ({cobranca.status}) — gere um novo QR Code para cobrar.
          </div>
          <button
            type="button"
            disabled={gerando || bloqueado}
            onClick={() => void handleGerarCobranca()}
            style={{
              width: '100%',
              padding: '7px 10px',
              borderRadius: '8px',
              border: 'none',
              background: '#059669',
              color: '#ffffff',
              fontSize: '11.5px',
              fontWeight: 800,
              cursor: 'pointer',
            }}
          >
            {gerando ? 'Gerando novo PIX...' : `🔄 Gerar Novo QR PIX (${provedorNome})`}
          </button>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: compacto ? 'row' : 'column', alignItems: 'center', gap: '10px' }}>
          {qrSvgUrl && (
            <img
              src={qrSvgUrl}
              alt="QR Code PIX Dinâmico"
              style={{
                width: compacto ? '106px' : '148px',
                height: compacto ? '106px' : '148px',
                borderRadius: '8px',
                border: '1px solid #cbd5e1',
                background: '#ffffff',
                padding: '4px',
                flexShrink: 0,
              }}
            />
          )}
          <div style={{ flex: 1, minWidth: 0, width: '100%', textAlign: compacto ? 'left' : 'center' }}>
            <div style={{ fontSize: '11.5px', fontWeight: 900, color: '#0369a1' }}>
              ⏳ Aguardando PIX ({provedorNome})
            </div>
            <div style={{ fontSize: '11px', fontWeight: 700, color: '#0f172a', marginTop: '2px' }}>
              R$ {formatarReais(cobranca.valor)} • Expira em{' '}
              <span style={{ fontFamily: 'monospace' }}>{formatarContagem(segundosRestantes)}</span>
            </div>
            {displayHabilitado && (
              <div style={{ fontSize: '10px', fontWeight: 700, color: '#047857', marginTop: '2px' }}>
                📟 QR enviado ao Display CYD
              </div>
            )}
            <div
              style={{
                display: 'flex',
                flexWrap: 'wrap',
                gap: '5px',
                marginTop: '6px',
                justifyContent: compacto ? 'flex-start' : 'center',
              }}
            >
              <button
                type="button"
                onClick={handleCopiar}
                style={{
                  padding: '4px 8px',
                  borderRadius: '6px',
                  border: '1px solid #16a34a',
                  background: copiado ? '#16a34a' : '#ffffff',
                  color: copiado ? '#ffffff' : '#15803d',
                  fontSize: '10.5px',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                {copiado ? '✅ Copiado' : '📋 Copiar Código'}
              </button>
              <button
                type="button"
                disabled={consultando}
                onClick={() => void handleVerificarAgora()}
                style={{
                  padding: '4px 8px',
                  borderRadius: '6px',
                  border: '1px solid #0284c7',
                  background: '#ffffff',
                  color: '#0369a1',
                  fontSize: '10.5px',
                  fontWeight: 800,
                  cursor: consultando ? 'wait' : 'pointer',
                }}
              >
                {consultando ? 'Consultando...' : 'Verificar Agora'}
              </button>
              <button
                type="button"
                disabled={cancelando}
                onClick={() => void handleCancelar()}
                style={{
                  padding: '4px 8px',
                  borderRadius: '6px',
                  border: '1px solid #fca5a5',
                  background: '#ffffff',
                  color: '#dc2626',
                  fontSize: '10.5px',
                  fontWeight: 800,
                  cursor: cancelando ? 'wait' : 'pointer',
                }}
              >
                Cancelar
              </button>
            </div>
          </div>
        </div>
      )}

      {erro && (
        <div style={{ fontSize: '10.5px', fontWeight: 700, color: '#dc2626' }}>
          ⚠️ {erro}
        </div>
      )}
    </div>
  );
};
