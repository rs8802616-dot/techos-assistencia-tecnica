// Utilitários puros para PIX Automático Multi-Banco por Loja (/api/pix-online)
// Suporta: Mercado Pago, Woovi (OpenPix), Asaas e PagBank (PagSeguro)
import crypto from 'node:crypto';

export const PROVEDORES_PIX_ONLINE = Object.freeze({
  MERCADOPAGO: 'mercadopago',
  WOOVI: 'woovi',
  ASAAS: 'asaas',
  PAGBANK: 'pagbank',
});

export const AMBIENTES_PIX_ONLINE = Object.freeze({
  PRODUCAO: 'producao',
  HOMOLOGACAO: 'homologacao',
});

export const STATUS_PIX_ONLINE = Object.freeze({
  PENDENTE: 'pendente',
  PAGO: 'pago',
  EXPIRADO: 'expirado',
  CANCELADO: 'cancelado',
  RECUSADO: 'recusado',
});

const MAPA_NOMES_PROVEDOR = {
  mercadopago: 'Mercado Pago',
  woovi: 'Woovi / OpenPix',
  asaas: 'Asaas',
  pagbank: 'PagBank (PagSeguro)',
};

export function descreverProvedorPixOnlineServer(provedor) {
  const norm = normalizarProvedorPixOnline(provedor);
  return MAPA_NOMES_PROVEDOR[norm] || 'Mercado Pago';
}

export function normalizarProvedorPixOnline(valor) {
  const limpo = String(valor || '').trim().toLowerCase();
  if (limpo === 'woovi' || limpo === 'openpix') return PROVEDORES_PIX_ONLINE.WOOVI;
  if (limpo === 'asaas') return PROVEDORES_PIX_ONLINE.ASAAS;
  if (limpo === 'pagbank' || limpo === 'pagseguro') return PROVEDORES_PIX_ONLINE.PAGBANK;
  return PROVEDORES_PIX_ONLINE.MERCADOPAGO;
}

export function normalizarAmbientePixOnline(valor) {
  const limpo = String(valor || '').trim().toLowerCase();
  return limpo === 'homologacao' || limpo === 'sandbox'
    ? AMBIENTES_PIX_ONLINE.HOMOLOGACAO
    : AMBIENTES_PIX_ONLINE.PRODUCAO;
}

export function obterBaseUrlProvedorPix(provedor, ambiente = 'producao') {
  const prov = normalizarProvedorPixOnline(provedor);
  const amb = normalizarAmbientePixOnline(ambiente);
  switch (prov) {
    case PROVEDORES_PIX_ONLINE.WOOVI:
      return amb === AMBIENTES_PIX_ONLINE.HOMOLOGACAO
        ? 'https://api.woovi-sandbox.com'
        : 'https://api.woovi.com';
    case PROVEDORES_PIX_ONLINE.ASAAS:
      return amb === AMBIENTES_PIX_ONLINE.HOMOLOGACAO
        ? 'https://sandbox.asaas.com'
        : 'https://api.asaas.com';
    case PROVEDORES_PIX_ONLINE.PAGBANK:
      return amb === AMBIENTES_PIX_ONLINE.HOMOLOGACAO
        ? 'https://sandbox.api.pagseguro.com'
        : 'https://api.pagseguro.com';
    case PROVEDORES_PIX_ONLINE.MERCADOPAGO:
    default:
      return 'https://api.mercadopago.com';
  }
}

export function mascararSegredoPix(valor) {
  const texto = String(valor || '').trim();
  if (!texto) return '';
  if (texto.length <= 8) return '****';
  const idxTraco = texto.indexOf('-');
  const idxUnderline = texto.indexOf('_');
  const sep = idxTraco >= 0 ? idxTraco : idxUnderline;
  const prefixo = texto.slice(0, Math.min(8, Math.max(4, sep >= 0 ? sep + 1 : 4)));
  const sufixo = texto.slice(-4);
  return `${prefixo}****${sufixo}`;
}

export function compararTempoConstantePix(a, b) {
  const strA = String(a || '');
  const strB = String(b || '');
  const bufA = Buffer.from(strA, 'utf8');
  const bufB = Buffer.from(strB, 'utf8');
  if (bufA.length !== bufB.length || bufA.length === 0) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function montarWebhookUrlPixOnline({ origin, provedor, lojaId, webhookSecret }) {
  const baseOrigin = String(origin || '').trim().replace(/\/+$/, '');
  const loja = String(lojaId || '').trim();
  const secret = String(webhookSecret || '').trim();
  if (!baseOrigin || !loja || !secret) return '';
  const prov = normalizarProvedorPixOnline(provedor);
  return `${baseOrigin}/api/pix-online?webhook=${encodeURIComponent(prov)}&loja=${encodeURIComponent(
    loja
  )}&segredo=${encodeURIComponent(secret)}`;
}

export function limparDigitosDocumento(valor) {
  return String(valor || '').replace(/\D/g, '');
}

export function formatarDataIsoOffsetBr(timestampMs) {
  const ms = Number(timestampMs || Date.now());
  // Deslocamento fixo BRT (-03:00) aceito por Mercado Pago e PagBank
  const deslocado = new Date(ms - 3 * 60 * 60 * 1000);
  const pad = (n, len = 2) => String(n).padStart(len, '0');
  return (
    `${deslocado.getUTCFullYear()}-${pad(deslocado.getUTCMonth() + 1)}-${pad(deslocado.getUTCDate())}` +
    `T${pad(deslocado.getUTCHours())}:${pad(deslocado.getUTCMinutes())}:${pad(deslocado.getUTCSeconds())}.000-03:00`
  );
}

export function validarConfigPixOnlineParaCobranca(cfg) {
  if (!cfg || !cfg.ativo) {
    return { valido: false, erro: 'O PIX Automático ainda não está ativado nesta loja.' };
  }
  const prov = normalizarProvedorPixOnline(cfg.provedor);
  const token = String(cfg.apiToken || '').trim();
  if (!token) {
    return {
      valido: false,
      erro: `Configure o Token/Chave API do ${descreverProvedorPixOnlineServer(prov)} para esta loja.`,
    };
  }
  if (prov === PROVEDORES_PIX_ONLINE.ASAAS && !String(cfg.asaasChavePix || '').trim()) {
    return {
      valido: false,
      erro: 'Para gerar PIX automático no Asaas, informe a Chave PIX cadastrada na sua conta Asaas.',
    };
  }
  if (prov === PROVEDORES_PIX_ONLINE.PAGBANK) {
    const doc = limparDigitosDocumento(cfg.pagbankDocumentoPadrao);
    if (doc.length !== 11 && doc.length !== 14) {
      return {
        valido: false,
        erro: 'Para gerar PIX no PagBank, informe um CPF (11 dígitos) ou CNPJ (14 dígitos) padrão válido.',
      };
    }
  }
  return { valido: true, provedor: prov };
}

export function montarPayloadCobrancaPixOnline({
  provedor,
  valor,
  descricao,
  externalRef,
  expiracaoSegundos = 600,
  webhookUrl = '',
  asaasChavePix = '',
  pagbankDocumentoPadrao = '',
  emailPagador = 'cliente@pdv.local',
}) {
  const prov = normalizarProvedorPixOnline(provedor);
  const valorReais = Number(Number(valor || 0).toFixed(2));
  const valorCentavos = Math.max(1, Math.round(valorReais * 100));
  const expSeg = Math.max(60, Math.min(86400, Number(expiracaoSegundos || 600) || 600));
  const descLimpa = String(descricao || 'Pagamento PIX').trim().slice(0, 120) || 'Pagamento PIX';
  const refLimpa = String(externalRef || `pix_${Date.now()}`).trim().slice(0, 64);
  const webhookHttps = String(webhookUrl || '').trim().startsWith('https://') ? String(webhookUrl).trim() : '';
  const expiracaoIsoBr = formatarDataIsoOffsetBr(Date.now() + expSeg * 1000);
  const emailValido = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(emailPagador || '').trim())
    ? String(emailPagador).trim()
    : 'cliente@pdv.local';

  if (prov === PROVEDORES_PIX_ONLINE.WOOVI) {
    return {
      correlationID: refLimpa,
      value: valorCentavos,
      comment: descLimpa.slice(0, 140),
      expiresIn: expSeg,
    };
  }

  if (prov === PROVEDORES_PIX_ONLINE.ASAAS) {
    return {
      addressKey: String(asaasChavePix || '').trim(),
      description: descLimpa.slice(0, 100),
      value: valorReais,
      format: 'ALL',
      allowsMultiplePayments: false,
      externalReference: refLimpa,
      expirationSeconds: expSeg,
    };
  }

  if (prov === PROVEDORES_PIX_ONLINE.PAGBANK) {
    const taxId = limparDigitosDocumento(pagbankDocumentoPadrao);
    return {
      reference_id: refLimpa,
      customer: {
        name: 'Cliente PDV',
        email: emailValido,
        tax_id: taxId,
      },
      items: [
        {
          reference_id: refLimpa,
          name: descLimpa.slice(0, 64),
          quantity: 1,
          unit_amount: valorCentavos,
        },
      ],
      qr_codes: [
        {
          amount: {
            value: valorCentavos,
          },
          expiration_date: expiracaoIsoBr,
        },
      ],
      ...(webhookHttps ? { notification_urls: [webhookHttps] } : {}),
    };
  }

  // Mercado Pago (padrão)
  return {
    transaction_amount: valorReais,
    payment_method_id: 'pix',
    description: descLimpa,
    external_reference: refLimpa,
    date_of_expiration: expiracaoIsoBr,
    payer: {
      email: emailValido,
    },
    ...(webhookHttps ? { notification_url: webhookHttps } : {}),
  };
}

export function extrairErroApiProvedor(respJson, fallback = 'Falha na comunicação com o provedor PIX.') {
  if (!respJson || typeof respJson !== 'object') return fallback;
  if (Array.isArray(respJson.errors) && respJson.errors.length > 0) {
    const primeiro = respJson.errors[0];
    const msg =
      primeiro?.description ||
      primeiro?.message ||
      primeiro?.error ||
      (typeof primeiro === 'string' ? primeiro : '');
    if (msg) return String(msg).slice(0, 220);
  }
  if (Array.isArray(respJson.error_messages) && respJson.error_messages.length > 0) {
    const primeiro = respJson.error_messages[0];
    const msg = primeiro?.description || primeiro?.message || primeiro?.code || '';
    if (msg) return String(msg).slice(0, 220);
  }
  const msg = respJson.message || respJson.error || respJson.detail || respJson.title || '';
  return msg ? String(msg).slice(0, 220) : fallback;
}

export function extrairDadosCobrancaCriadaPixOnline(provedor, respJson, externalRef = '') {
  const prov = normalizarProvedorPixOnline(provedor);
  if (!respJson || typeof respJson !== 'object') {
    return { ok: false, provedorId: '', qrCode: '', qrCodeBase64: '', linkPagamento: '', erro: 'Resposta vazia.' };
  }

  if (prov === PROVEDORES_PIX_ONLINE.WOOVI) {
    const charge = respJson.charge || respJson;
    const qrCode = String(charge?.brCode || respJson?.brCode || '').trim();
    const provedorId = String(charge?.correlationID || charge?.identifier || externalRef || '').trim();
    const linkPagamento = String(charge?.paymentLinkUrl || '').trim();
    const qrCodeBase64 = String(charge?.qrCodeImage || '').trim();
    if (!qrCode || !provedorId) {
      return {
        ok: false,
        provedorId,
        qrCode,
        qrCodeBase64,
        linkPagamento,
        erro: extrairErroApiProvedor(respJson, 'Woovi não retornou o código PIX Copia e Cola.'),
      };
    }
    return { ok: true, provedorId, qrCode, qrCodeBase64, linkPagamento, erro: '' };
  }

  if (prov === PROVEDORES_PIX_ONLINE.ASAAS) {
    const qrCode = String(respJson?.payload || '').trim();
    const provedorId = String(respJson?.id || '').trim();
    const encodedImage = String(respJson?.encodedImage || '').trim();
    const qrCodeBase64 = encodedImage
      ? encodedImage.startsWith('data:')
        ? encodedImage
        : `data:image/png;base64,${encodedImage}`
      : '';
    if (!qrCode || !provedorId) {
      return {
        ok: false,
        provedorId,
        qrCode,
        qrCodeBase64,
        linkPagamento: '',
        erro: extrairErroApiProvedor(respJson, 'Asaas não retornou o QR Code PIX.'),
      };
    }
    return { ok: true, provedorId, qrCode, qrCodeBase64, linkPagamento: '', erro: '' };
  }

  if (prov === PROVEDORES_PIX_ONLINE.PAGBANK) {
    const qrObj = Array.isArray(respJson?.qr_codes) ? respJson.qr_codes[0] : null;
    const qrCode = String(qrObj?.text || '').trim();
    const provedorId = String(respJson?.id || '').trim();
    const linkQrPng = Array.isArray(qrObj?.links)
      ? String(qrObj.links.find((l) => String(l?.rel || '').toUpperCase().includes('QRCODE'))?.href || '')
      : '';
    if (!qrCode || !provedorId) {
      return {
        ok: false,
        provedorId,
        qrCode,
        qrCodeBase64: '',
        linkPagamento: linkQrPng,
        erro: extrairErroApiProvedor(respJson, 'PagBank não retornou o QR Code PIX.'),
      };
    }
    return { ok: true, provedorId, qrCode, qrCodeBase64: '', linkPagamento: linkQrPng, erro: '' };
  }

  // Mercado Pago
  const txData = respJson?.point_of_interaction?.transaction_data || {};
  const qrCode = String(txData.qr_code || '').trim();
  const rawBase64 = String(txData.qr_code_base64 || '').trim();
  const qrCodeBase64 = rawBase64
    ? rawBase64.startsWith('data:')
      ? rawBase64
      : `data:image/png;base64,${rawBase64}`
    : '';
  const linkPagamento = String(txData.ticket_url || '').trim();
  const provedorId = String(respJson?.id || '').trim();
  if (!qrCode || !provedorId) {
    return {
      ok: false,
      provedorId,
      qrCode,
      qrCodeBase64,
      linkPagamento,
      erro: extrairErroApiProvedor(respJson, 'Mercado Pago não retornou o código PIX.'),
    };
  }
  return { ok: true, provedorId, qrCode, qrCodeBase64, linkPagamento, erro: '' };
}

export function normalizarStatusPixOnline(provedor, respJson, opcoes = {}) {
  const prov = normalizarProvedorPixOnline(provedor);
  if (!respJson || typeof respJson !== 'object') {
    return { status: STATUS_PIX_ONLINE.PENDENTE, statusBruto: '', valorPagoConfirmado: 0 };
  }

  if (prov === PROVEDORES_PIX_ONLINE.WOOVI) {
    const charge = respJson.charge || respJson;
    const bruto = String(charge?.status || '').trim().toUpperCase();
    const valorCentavos = Number(charge?.value || 0);
    const valorReais = Number.isFinite(valorCentavos) && valorCentavos > 0 ? Number((valorCentavos / 100).toFixed(2)) : 0;
    if (bruto === 'COMPLETED' || bruto === 'PAID') {
      return { status: STATUS_PIX_ONLINE.PAGO, statusBruto: bruto, valorPagoConfirmado: valorReais };
    }
    if (bruto === 'EXPIRED') {
      return { status: STATUS_PIX_ONLINE.EXPIRADO, statusBruto: bruto, valorPagoConfirmado: 0 };
    }
    if (bruto === 'CANCELED' || bruto === 'CANCELLED') {
      return { status: STATUS_PIX_ONLINE.CANCELADO, statusBruto: bruto, valorPagoConfirmado: 0 };
    }
    return { status: STATUS_PIX_ONLINE.PENDENTE, statusBruto: bruto, valorPagoConfirmado: 0 };
  }

  if (prov === PROVEDORES_PIX_ONLINE.ASAAS) {
    // Pode receber um único payment ({ id, status, value }) ou lista ({ data: [...] })
    let payment = respJson;
    if (Array.isArray(respJson.data)) {
      const alvoId = String(opcoes.provedorId || '').trim();
      const alvoRef = String(opcoes.externalRef || '').trim();
      const listaFiltrada = respJson.data.filter((item) => {
        if (!item || typeof item !== 'object') return false;
        if (alvoId && String(item.pixQrCodeId || '').trim() === alvoId) return true;
        if (alvoRef && String(item.externalReference || '').trim() === alvoRef) return true;
        return !alvoId && !alvoRef;
      });
      // Prioriza pagamento já recebido caso exista mais de um registro
      payment =
        listaFiltrada.find((it) =>
          ['RECEIVED', 'CONFIRMED', 'RECEIVED_IN_CASH'].includes(String(it?.status || '').toUpperCase())
        ) ||
        listaFiltrada[0] ||
        null;
    }
    if (!payment) {
      return { status: STATUS_PIX_ONLINE.PENDENTE, statusBruto: 'WAITING', valorPagoConfirmado: 0 };
    }
    const bruto = String(payment.status || '').trim().toUpperCase();
    const valorReais = Number(payment.value || 0);
    if (bruto === 'RECEIVED' || bruto === 'CONFIRMED' || bruto === 'RECEIVED_IN_CASH') {
      return {
        status: STATUS_PIX_ONLINE.PAGO,
        statusBruto: bruto,
        valorPagoConfirmado: Number.isFinite(valorReais) ? Number(valorReais.toFixed(2)) : 0,
      };
    }
    if (bruto === 'OVERDUE') {
      return { status: STATUS_PIX_ONLINE.EXPIRADO, statusBruto: bruto, valorPagoConfirmado: 0 };
    }
    if (bruto === 'REFUNDED' || bruto === 'REFUND_REQUESTED' || bruto === 'CHARGEBACK_REQUESTED') {
      return { status: STATUS_PIX_ONLINE.RECUSADO, statusBruto: bruto, valorPagoConfirmado: 0 };
    }
    if (bruto === 'DELETED' || bruto === 'CANCELED') {
      return { status: STATUS_PIX_ONLINE.CANCELADO, statusBruto: bruto, valorPagoConfirmado: 0 };
    }
    return { status: STATUS_PIX_ONLINE.PENDENTE, statusBruto: bruto, valorPagoConfirmado: 0 };
  }

  if (prov === PROVEDORES_PIX_ONLINE.PAGBANK) {
    const charges = Array.isArray(respJson.charges) ? respJson.charges : [];
    const chargePaga = charges.find((c) => String(c?.status || '').toUpperCase() === 'PAID');
    if (chargePaga) {
      const centavos = Number(chargePaga?.amount?.value || 0);
      const valorReais = Number.isFinite(centavos) && centavos > 0 ? Number((centavos / 100).toFixed(2)) : 0;
      return { status: STATUS_PIX_ONLINE.PAGO, statusBruto: 'PAID', valorPagoConfirmado: valorReais };
    }
    const primeira = charges[0] || {};
    const bruto = String(primeira.status || respJson.status || 'WAITING').trim().toUpperCase();
    if (bruto === 'DECLINED') {
      return { status: STATUS_PIX_ONLINE.RECUSADO, statusBruto: bruto, valorPagoConfirmado: 0 };
    }
    if (bruto === 'CANCELED' || bruto === 'CANCELLED') {
      return { status: STATUS_PIX_ONLINE.CANCELADO, statusBruto: bruto, valorPagoConfirmado: 0 };
    }
    return { status: STATUS_PIX_ONLINE.PENDENTE, statusBruto: bruto, valorPagoConfirmado: 0 };
  }

  // Mercado Pago
  const bruto = String(respJson.status || '').trim().toLowerCase();
  const valorReais = Number(respJson.transaction_amount || 0);
  if (bruto === 'approved') {
    return {
      status: STATUS_PIX_ONLINE.PAGO,
      statusBruto: bruto,
      valorPagoConfirmado: Number.isFinite(valorReais) ? Number(valorReais.toFixed(2)) : 0,
    };
  }
  if (bruto === 'cancelled' || bruto === 'canceled') {
    return { status: STATUS_PIX_ONLINE.CANCELADO, statusBruto: bruto, valorPagoConfirmado: 0 };
  }
  if (bruto === 'expired') {
    return { status: STATUS_PIX_ONLINE.EXPIRADO, statusBruto: bruto, valorPagoConfirmado: 0 };
  }
  if (bruto === 'rejected' || bruto === 'refunded' || bruto === 'charged_back') {
    return { status: STATUS_PIX_ONLINE.RECUSADO, statusBruto: bruto, valorPagoConfirmado: 0 };
  }
  return { status: STATUS_PIX_ONLINE.PENDENTE, statusBruto: bruto, valorPagoConfirmado: 0 };
}

export function extrairReferenciaWebhookPix(provedor, body = {}, query = {}) {
  const prov = normalizarProvedorPixOnline(provedor);
  const b = body && typeof body === 'object' ? body : {};
  const q = query && typeof query === 'object' ? query : {};

  if (prov === PROVEDORES_PIX_ONLINE.WOOVI) {
    const charge = b.charge || b.pix?.charge || {};
    const correlation = String(
      charge.correlationID || b.correlationID || charge.identifier || ''
    ).trim();
    return {
      provedorId: correlation,
      externalRef: correlation,
      paymentId: String(b.pix?.transactionID || '').trim(),
      evento: String(b.event || '').trim(),
    };
  }

  if (prov === PROVEDORES_PIX_ONLINE.ASAAS) {
    const payment = b.payment && typeof b.payment === 'object' ? b.payment : b;
    return {
      provedorId: String(payment.pixQrCodeId || '').trim(),
      externalRef: String(payment.externalReference || '').trim(),
      paymentId: String(payment.id || '').trim(),
      evento: String(b.event || '').trim(),
    };
  }

  if (prov === PROVEDORES_PIX_ONLINE.PAGBANK) {
    const orderId = String(b.id || '').trim();
    const refId = String(b.reference_id || '').trim();
    const chargeStatus = Array.isArray(b.charges) ? String(b.charges[0]?.status || '') : '';
    return {
      provedorId: orderId,
      externalRef: refId,
      paymentId: '',
      evento: chargeStatus || 'PAGBANK_WEBHOOK',
    };
  }

  // Mercado Pago
  const paymentId = String(b?.data?.id || b?.id || q['data.id'] || q.id || '').trim();
  return {
    provedorId: paymentId,
    externalRef: String(b?.external_reference || '').trim(),
    paymentId,
    evento: String(b?.action || b?.type || q.topic || '').trim(),
  };
}

export function validarValorPagoConfirmado(valorEsperado, valorPagoConfirmado) {
  const esperado = Number(valorEsperado || 0);
  const pago = Number(valorPagoConfirmado || 0);
  if (!Number.isFinite(esperado) || esperado <= 0) return false;
  if (!Number.isFinite(pago) || pago <= 0) {
    // Alguns retornos resumidos podem omitir o valor na consulta; nesse caso permite apenas se não houver valor inválido
    return true;
  }
  return pago + 0.01 >= esperado;
}
