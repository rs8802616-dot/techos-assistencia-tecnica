import React, { useEffect, useRef, useState } from 'react';
import {
  CobrancaMaquininhaAtiva,
  ConfigMaquininha,
  FormaPagamentoMaquininha,
  cancelarCobrancaMaquininhaServidor,
  consultarCobrancaMaquininhaServidor,
  criarCobrancaMaquininhaServidor,
  descreverFormaMaquininha,
  descreverProvedorMaquininha,
  isMaquininhaPronta,
  suportaFormaNaMaquininha,
} from '../lib/maquininhaClient';
import { tocarSomSucesso } from '../lib/soundUtils';

interface CobrancaMaquininhaBoxProps {
  lojaId?: string;
  configMaquininha?: ConfigMaquininha | null;
  formaPagamento: string;
  valor: number;
  descricao?: string;
  referenciaExterna?: string;
  nomeExibicao?: string;
  bloqueado?: boolean;
  compacto?: boolean;
  onPagamentoAprovado: () => void | Promise<void>;
  onAbrirConfigMaquininha?: () => void;
}

function formatarReais(valor: number): string {
  return Number(valor || 0).toFixed(2).replace('.', ',');
}

export const CobrancaMaquininhaBox: React.FC<CobrancaMaquininhaBoxProps> = ({
  lojaId,
  configMaquininha,
  formaPagamento,
  valor,
  descricao,
  referenciaExterna,
  nomeExibicao,
  bloqueado = false,
  compacto = false,
  onPagamentoAprovado,
  onAbrirConfigMaquininha,
}) => {
  const [parcelas, setParcelas] = useState<number>(1);
  const [cobranca, setCobranca] = useState<CobrancaMaquininhaAtiva | null>(null);
  const [enviando, setEnviando] = useState(false);
  const [consultando, setConsultando] = useState(false);
  const [cancelando, setCancelando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const onPagamentoAprovadoRef = useRef(onPagamentoAprovado);
  onPagamentoAprovadoRef.current = onPagamentoAprovado;
  const autoFinalizadaIdRef = useRef<string>('');

  const pronta = isMaquininhaPronta(configMaquininha);
  const suportaFormaAtual = suportaFormaNaMaquininha(configMaquininha, formaPagamento);
  const ehCartao = formaPagamento === 'cartao_credito' || formaPagamento === 'cartao_debito';

  // Reseta parcelas se sair de crédito
  useEffect(() => {
    if (formaPagamento !== 'cartao_credito' && parcelas !== 1) {
      setParcelas(1);
    }
  }, [formaPagamento, parcelas]);

  // Limpa cobrança antiga se carrinho zerar ou cobrança já encerrada tiver outro valor/forma
  useEffect(() => {
    if (valor <= 0) {
      setCobranca(null);
      setErro(null);
      autoFinalizadaIdRef.current = '';
      return;
    }
    if (!cobranca) return;
    if (
      cobranca.status !== 'pendente' &&
      (Math.abs(cobranca.valor - valor) > 0.009 || cobranca.formaPagamento !== formaPagamento)
    ) {
      setCobranca(null);
      setErro(null);
    }
  }, [valor, formaPagamento, cobranca]);

  const processarRetornoCobranca = (nova: CobrancaMaquininhaAtiva) => {
    setCobranca(nova);
    if (nova.status === 'aprovado') {
      tocarSomSucesso();
      if (
        configMaquininha?.finalizarAutoAoAprovar !== false &&
        autoFinalizadaIdRef.current !== nova.cobrancaId
      ) {
        autoFinalizadaIdRef.current = nova.cobrancaId;
        window.setTimeout(() => {
          void onPagamentoAprovadoRef.current();
        }, 120);
      }
    }
  };
  const processarRetornoRef = useRef(processarRetornoCobranca);
  processarRetornoRef.current = processarRetornoCobranca;

  // Polling automático a cada 2.2s enquanto houver cobrança pendente na maquininha
  useEffect(() => {
    if (!cobranca || cobranca.status !== 'pendente' || !lojaId) return;
    const cobrancaIdAlvo = cobranca.cobrancaId;
    const interval = window.setInterval(() => {
      void consultarCobrancaMaquininhaServidor(lojaId, cobrancaIdAlvo).then((res) => {
        if (res.sucesso && res.cobranca) {
          processarRetornoRef.current(res.cobranca);
        }
      });
    }, 2200);
    return () => {
      window.clearInterval(interval);
    };
  }, [cobranca?.cobrancaId, cobranca?.status, lojaId]);

  if (!configMaquininha?.ativo) return null;

  // Se ativou a maquininha mas ainda falta Terminal ID ou Chave Secreta, mostra atalho compacto no crédito/débito
  if (!pronta) {
    if (!ehCartao) return null;
    return (
      <div
        style={{
          background: '#fffbeb',
          border: '1px solid #fcd34d',
          borderRadius: '8px',
          padding: compacto ? '5px 8px' : '7px 10px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '6px',
        }}
      >
        <span style={{ fontSize: compacto ? '10.5px' : '11.5px', fontWeight: 700, color: '#92400e' }}>
          💳 Maquininha ativa, mas falta configurar terminal/chave.
        </span>
        {onAbrirConfigMaquininha && (
          <button
            type="button"
            onClick={onAbrirConfigMaquininha}
            style={{
              border: '1px solid #f59e0b',
              background: '#ffffff',
              color: '#b45309',
              borderRadius: '6px',
              padding: '2px 7px',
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

  // Se há uma cobrança pendente aberta na máquina mesmo após trocar de aba/valor, mantém visível para cancelar/acompanhar!
  const temPendenteAberta = cobranca?.status === 'pendente';
  if ((!suportaFormaAtual && !temPendenteAberta) || valor <= 0) {
    return null;
  }

  const cobrancaDesatualizadaNaMaquina = Boolean(
    temPendenteAberta &&
      cobranca &&
      (Math.abs(cobranca.valor - valor) > 0.009 || cobranca.formaPagamento !== formaPagamento)
  );

  const provedorLabel = descreverProvedorMaquininha(configMaquininha.provedor);

  const handleEnviar = async () => {
    if (!lojaId || !suportaFormaAtual || valor <= 0 || enviando || bloqueado || temPendenteAberta) {
      return;
    }
    setEnviando(true);
    setErro(null);
    try {
      const formaValida = formaPagamento as FormaPagamentoMaquininha;
      const res = await criarCobrancaMaquininhaServidor(lojaId, {
        valor,
        formaPagamento: formaValida,
        parcelas: formaValida === 'cartao_credito' ? parcelas : 1,
        descricao: descricao || 'Venda PDV',
        referenciaExterna,
        nomeExibicao,
      });
      if (!res.sucesso || !res.cobranca) {
        setErro(res.erro || 'Não foi possível enviar a cobrança para a maquininha.');
        return;
      }
      processarRetornoRef.current(res.cobranca);
    } finally {
      setEnviando(false);
    }
  };

  const handleConsultarAgora = async () => {
    if (!lojaId || !cobranca?.cobrancaId || consultando) return;
    setConsultando(true);
    setErro(null);
    try {
      const res = await consultarCobrancaMaquininhaServidor(lojaId, cobranca.cobrancaId);
      if (!res.sucesso || !res.cobranca) {
        setErro(res.erro || 'Erro ao consultar maquininha.');
        return;
      }
      processarRetornoRef.current(res.cobranca);
    } finally {
      setConsultando(false);
    }
  };

  const handleCancelarNaMaquina = async () => {
    if (!lojaId || !cobranca?.cobrancaId || cancelando) return;
    setCancelando(true);
    setErro(null);
    try {
      const res = await cancelarCobrancaMaquininhaServidor(lojaId, cobranca.cobrancaId);
      if (!res.sucesso) {
        setErro(res.erro || 'Não foi possível cancelar na maquininha.');
        return;
      }
      setCobranca(
        res.cobranca || {
          ...cobranca,
          status: 'cancelado',
          detalheStatus: 'Cobrança cancelada pelo caixa.',
        }
      );
    } finally {
      setCancelando(false);
    }
  };

  const textoBotaoEnviar = () => {
    if (enviando) return `Enviando p/ ${provedorLabel}...`;
    if (formaPagamento === 'cartao_credito') {
      return parcelas > 1
        ? `💳 Enviar Crédito ${parcelas}x p/ Maquininha`
        : '💳 Enviar Crédito à Vista p/ Maquininha';
    }
    if (formaPagamento === 'cartao_debito') {
      return '🏧 Enviar Débito p/ Maquininha';
    }
    return '📱 Enviar QR PIX p/ Maquininha';
  };

  return (
    <div
      style={{
        background: cobranca?.status === 'aprovado' ? '#ecfdf5' : '#eff6ff',
        border: `1px solid ${
          cobranca?.status === 'aprovado'
            ? '#6ee7b7'
            : cobrancaDesatualizadaNaMaquina
            ? '#f59e0b'
            : '#93c5fd'
        }`,
        borderRadius: '9px',
        padding: compacto ? '6px 8px' : '8px 10px',
        display: 'flex',
        flexDirection: 'column',
        gap: compacto ? '5px' : '6px',
      }}
    >
      {/* Estado 1: Sem cobrança ativa -> seletor de parcelas (se crédito) + botão enviar */}
      {!cobranca && (
        <>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px', flexWrap: 'wrap' }}>
            <span style={{ fontSize: compacto ? '10.5px' : '11.5px', fontWeight: 800, color: '#1e3a8a' }}>
              💳 {provedorLabel}
              {configMaquininha.mpTerminalNome ? ` • ${configMaquininha.mpTerminalNome}` : ''}
            </span>
            {formaPagamento === 'cartao_credito' && (
              <select
                aria-label="Parcelas no cartão de crédito"
                value={parcelas}
                onChange={(e) => setParcelas(Math.max(1, Math.min(12, Number(e.target.value) || 1)))}
                style={{
                  padding: compacto ? '2px 6px' : '3px 8px',
                  borderRadius: '6px',
                  border: '1px solid #93c5fd',
                  background: '#ffffff',
                  color: '#0f172a',
                  fontSize: compacto ? '11px' : '11.5px',
                  fontWeight: 800,
                }}
              >
                {Array.from({ length: 12 }, (_, idx) => idx + 1).map((p) => (
                  <option key={p} value={p}>
                    {p}x de R$ {formatarReais(valor / p)}
                  </option>
                ))}
              </select>
            )}
          </div>

          <button
            type="button"
            disabled={enviando || bloqueado || !lojaId}
            onClick={() => void handleEnviar()}
            style={{
              width: '100%',
              padding: compacto ? '7px 9px' : '9px 12px',
              borderRadius: '8px',
              border: 'none',
              background: enviando || bloqueado ? '#94a3b8' : '#0284c7',
              color: '#ffffff',
              fontSize: compacto ? '11.5px' : '12.5px',
              fontWeight: 800,
              cursor: enviando ? 'wait' : bloqueado ? 'not-allowed' : 'pointer',
            }}
          >
            {textoBotaoEnviar()}
          </button>
        </>
      )}

      {/* Estado 2: Cobrança pendente na maquininha */}
      {cobranca && cobranca.status === 'pendente' && (
        <>
          {cobrancaDesatualizadaNaMaquina && (
            <div
              style={{
                background: '#fef3c7',
                border: '1px solid #f59e0b',
                borderRadius: '6px',
                padding: '4px 7px',
                fontSize: compacto ? '10px' : '11px',
                fontWeight: 800,
                color: '#92400e',
              }}
            >
              ⚠️ Há uma cobrança aberta na máquina (
              {descreverFormaMaquininha(cobranca.formaPagamento, cobranca.parcelas)} • R${' '}
              {formatarReais(cobranca.valor)}). Cancele antes de enviar o novo valor!
            </div>
          )}
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px', flexWrap: 'wrap' }}>
            <div style={{ minWidth: 0 }}>
              <div style={{ fontSize: compacto ? '11px' : '12px', fontWeight: 800, color: '#0369a1' }}>
                ⏳ {cobranca.detalheStatus || 'Aguardando pagamento na maquininha...'}
              </div>
              <div style={{ fontSize: '10px', fontWeight: 700, color: '#475569' }}>
                {descreverFormaMaquininha(cobranca.formaPagamento, cobranca.parcelas)} • R${' '}
                {formatarReais(cobranca.valor)}
              </div>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
              <button
                type="button"
                disabled={consultando || cancelando}
                onClick={() => void handleConsultarAgora()}
                style={{
                  border: '1px solid #38bdf8',
                  background: '#ffffff',
                  color: '#0369a1',
                  borderRadius: '6px',
                  padding: '3px 8px',
                  fontSize: '10.5px',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                {consultando ? '...' : 'Verificar'}
              </button>
              <button
                type="button"
                disabled={cancelando}
                onClick={() => void handleCancelarNaMaquina()}
                style={{
                  border: '1px solid #fca5a5',
                  background: '#fef2f2',
                  color: '#b91c1c',
                  borderRadius: '6px',
                  padding: '3px 8px',
                  fontSize: '10.5px',
                  fontWeight: 800,
                  cursor: 'pointer',
                }}
              >
                {cancelando ? 'Cancelando...' : 'Cancelar na Máquina'}
              </button>
            </div>
          </div>
        </>
      )}

      {/* Estado 3: Aprovado */}
      {cobranca && cobranca.status === 'aprovado' && (
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px', flexWrap: 'wrap' }}>
          <span style={{ fontSize: compacto ? '11px' : '12px', fontWeight: 900, color: '#15803d' }}>
            ✅ Aprovado na maquininha! ({descreverFormaMaquininha(cobranca.formaPagamento, cobranca.parcelas)} • R${' '}
            {formatarReais(cobranca.valor)})
          </span>
        </div>
      )}

      {/* Estado 4: Cancelado / Recusado / Expirado */}
      {cobranca &&
        ['cancelado', 'recusado', 'expirado'].includes(cobranca.status) && (
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px', flexWrap: 'wrap' }}>
            <span style={{ fontSize: compacto ? '10.5px' : '11.5px', fontWeight: 800, color: '#b91c1c' }}>
              ⚠️ {cobranca.detalheStatus || `Cobrança ${cobranca.status} na maquininha.`}
            </span>
            <button
              type="button"
              onClick={() => {
                setCobranca(null);
                setErro(null);
              }}
              style={{
                border: '1px solid #93c5fd',
                background: '#ffffff',
                color: '#1d4ed8',
                borderRadius: '6px',
                padding: '3px 8px',
                fontSize: '10.5px',
                fontWeight: 800,
                cursor: 'pointer',
              }}
            >
              Tentar novamente
            </button>
          </div>
        )}

      {erro && (
        <div style={{ fontSize: compacto ? '10.5px' : '11px', fontWeight: 700, color: '#dc2626' }}>
          ⚠️ {erro}
        </div>
      )}
    </div>
  );
};
