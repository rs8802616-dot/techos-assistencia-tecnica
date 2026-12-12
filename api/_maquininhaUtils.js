// Utilitários puros compartilhados para payloads e normalização de status
// das maquininhas de cartão em nuvem (Mercado Pago Point Orders API v1 e Stone Connect / Pagar.me v5).

export const PROVEDORES_MAQUININHA = ['mercadopago_point', 'stone_connect'];
export const FORMAS_MAQUININHA = ['cartao_credito', 'cartao_debito', 'pix'];

function clampParcelas(parcelas, min = 1, max = 12) {
  const num = Number(parcelas);
  if (!Number.isFinite(num)) return min;
  return Math.max(min, Math.min(max, Math.round(num)));
}

function formatarValorRealBr(valor) {
  const num = Number(valor || 0);
  if (!Number.isFinite(num)) return '0,00';
  return num.toFixed(2).replace('.', ',');
}

/**
 * Monta o payload JSON oficial da Orders API v1 (/v1/orders) para terminais Mercado Pago Point em Modo PDV.
 */
export function montarPayloadMercadoPagoPoint({
  valor,
  formaPagamento,
  terminalId,
  parcelas = 1,
  quemPagaJuros = 'seller',
  imprimirComprovante = false,
  descricao = 'Venda PDV',
  externalReference = '',
}) {
  const valorNum = Number(valor);
  if (!Number.isFinite(valorNum) || valorNum <= 0) {
    throw new Error('Valor inválido para cobrança na maquininha Mercado Pago Point.');
  }
  const terminalLimpo = String(terminalId || '').trim();
  if (!terminalLimpo) {
    throw new Error('ID do terminal Mercado Pago Point não informado.');
  }

  let paymentMethodConfig;
  if (formaPagamento === 'cartao_credito') {
    const parcelasClamped = clampParcelas(parcelas, 1, 12);
    if (parcelasClamped <= 1) {
      // Para 1x no crédito, omitimos default_installments e installments_cost para evitar erros invalid_installments_cost_single
      paymentMethodConfig = {
        default_type: 'credit_card',
      };
    } else {
      paymentMethodConfig = {
        default_type: 'credit_card',
        default_installments: parcelasClamped,
        installments_cost: quemPagaJuros === 'buyer' ? 'buyer' : 'seller',
      };
    }
  } else if (formaPagamento === 'cartao_debito') {
    // Cartão de débito nunca pode enviar default_installments nem installments_cost
    paymentMethodConfig = {
      default_type: 'debit_card',
    };
  } else if (formaPagamento === 'pix') {
    // Na Orders API v1 da Point, QR Code / PIX na maquininha usa default_type: 'qr'
    paymentMethodConfig = {
      default_type: 'qr',
    };
  } else {
    throw new Error(`Forma de pagamento não suportada na maquininha: ${String(formaPagamento || '')}`);
  }

  const refLimpa = String(externalReference || `pdv_mp_${Date.now()}`).trim().slice(0, 64);
  const descLimpa = String(descricao || 'Venda PDV').trim().slice(0, 120) || 'Venda PDV';

  return {
    type: 'point',
    external_reference: refLimpa,
    expiration_time: 'PT5M',
    description: descLimpa,
    transactions: {
      payments: [
        {
          amount: valorNum.toFixed(2),
        },
      ],
    },
    config: {
      point: {
        terminal_id: terminalLimpo,
        print_on_terminal: imprimirComprovante ? 'seller_ticket' : 'no_ticket',
      },
      payment_method: paymentMethodConfig,
    },
  };
}

/**
 * Normaliza o estado de uma Order da API v1 do Mercado Pago Point.
 */
export function normalizarStatusMercadoPagoOrder(mpOrder) {
  const statusOrder = String(mpOrder?.status || '').trim().toLowerCase();
  const statusPagamento = String(mpOrder?.transactions?.payments?.[0]?.status || '').trim().toLowerCase();
  const statusEfetivo = statusOrder || statusPagamento;

  if (['processed', 'paid', 'approved'].includes(statusEfetivo)) {
    return { status: 'aprovado', detalheStatus: 'Pagamento aprovado na maquininha!' };
  }
  if (['canceled', 'cancelled', 'refunded'].includes(statusEfetivo)) {
    return { status: 'cancelado', detalheStatus: 'Pagamento cancelado na maquininha.' };
  }
  if (statusEfetivo === 'expired') {
    return { status: 'expirado', detalheStatus: 'Tempo limite da cobrança expirou na maquininha.' };
  }
  if (['failed', 'rejected'].includes(statusEfetivo)) {
    return { status: 'recusado', detalheStatus: 'Pagamento recusado na maquininha.' };
  }
  if (statusEfetivo === 'at_terminal') {
    return { status: 'pendente', detalheStatus: 'Aguardando cartão ou QR PIX na maquininha...' };
  }
  if (statusEfetivo === 'action_required') {
    return { status: 'pendente', detalheStatus: 'Aguardando confirmação na maquininha...' };
  }
  return { status: 'pendente', detalheStatus: 'Cobrança enviada para a maquininha...' };
}

/**
 * Monta o payload JSON oficial da API v5 Pagar.me (/core/v5/orders) para Stone Connect (POS integrado).
 */
export function montarPayloadStoneConnect({
  valor,
  formaPagamento,
  serialDispositivo = '',
  parcelas = 1,
  quemPagaJuros = 'seller',
  imprimirComprovante = false,
  descricao = 'Venda PDV',
  nomeExibicao = '',
  externalReference = '',
}) {
  const valorNum = Number(valor);
  if (!Number.isFinite(valorNum) || valorNum <= 0) {
    throw new Error('Valor inválido para cobrança na maquininha Stone Connect.');
  }

  const amountCentavos = Math.round(valorNum * 100);
  if (!Number.isInteger(amountCentavos) || amountCentavos <= 0) {
    throw new Error('Valor em centavos inválido para cobrança na Stone Connect.');
  }

  let paymentSetup;
  if (formaPagamento === 'cartao_credito') {
    const parcelasClamped = clampParcelas(parcelas, 1, 12);
    paymentSetup = {
      type: 'credit',
      installments: parcelasClamped,
      installment_type: quemPagaJuros === 'buyer' ? 'issuer' : 'merchant',
    };
  } else if (formaPagamento === 'cartao_debito') {
    paymentSetup = {
      type: 'debit',
    };
  } else if (formaPagamento === 'pix') {
    paymentSetup = {
      type: 'pix',
    };
  } else {
    throw new Error(`Forma de pagamento não suportada na maquininha Stone: ${String(formaPagamento || '')}`);
  }

  const serialLimpo = String(serialDispositivo || '').trim();
  const refLimpa = String(externalReference || `pdv_stone_${Date.now()}`).trim().slice(0, 64);
  const descLimpa = String(descricao || 'Venda PDV').trim().slice(0, 120) || 'Venda PDV';
  const nomeDisplayBase = String(nomeExibicao || '').trim();
  const displayName = (nomeDisplayBase || `Venda R$ ${formatarValorRealBr(valorNum)}`).slice(0, 40);

  return {
    closed: false,
    code: refLimpa,
    customer: {
      name: 'Cliente Balcao',
      email: 'cliente@pdv.local',
    },
    items: [
      {
        amount: amountCentavos,
        description: descLimpa,
        quantity: 1,
        code: 'PDV',
      },
    ],
    poi_payment_settings: {
      visible: true,
      display_name: displayName,
      print_order_receipt: Boolean(imprimirComprovante),
      devices_serial_number: serialLimpo ? [serialLimpo] : [],
      payment_setup: paymentSetup,
    },
  };
}

/**
 * Normaliza o estado de uma Order da API v5 Pagar.me / Stone Connect.
 */
export function normalizarStatusStoneOrder(stoneOrder) {
  const statusOrder = String(stoneOrder?.status || '').trim().toLowerCase();
  const charges = Array.isArray(stoneOrder?.charges) ? stoneOrder.charges : [];
  const statusCharge0 = String(charges[0]?.status || '').trim().toLowerCase();
  const algumaChargePaga = charges.some((ch) => String(ch?.status || '').trim().toLowerCase() === 'paid');

  if (statusOrder === 'paid' || statusCharge0 === 'paid' || algumaChargePaga) {
    return { status: 'aprovado', detalheStatus: 'Pagamento aprovado na maquininha Stone!' };
  }
  if (['canceled', 'cancelled'].includes(statusOrder) || ['canceled', 'cancelled'].includes(statusCharge0)) {
    return { status: 'cancelado', detalheStatus: 'Pedido cancelado na maquininha Stone.' };
  }
  if (statusOrder === 'failed' || statusCharge0 === 'failed') {
    return { status: 'recusado', detalheStatus: 'Pagamento recusado na maquininha Stone.' };
  }
  return { status: 'pendente', detalheStatus: 'Aguardando pagamento na maquininha Stone...' };
}
