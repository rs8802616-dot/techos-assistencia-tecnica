import { auth } from './firebase';
import { safeLocalStorageSet } from './safeStorage';
import {
  ComandoDisplayUsb,
  ConfigDisplayPix,
  EstadoDisplayPix,
  ModoConfirmacaoDisplayPix,
  StatusDisplayPix,
  serializarComandoDisplayUsb,
} from '../utils/displayPixProtocol';

export type {
  ComandoDisplayUsb,
  ConfigDisplayPix,
  EstadoDisplayPix,
  ModoConfirmacaoDisplayPix,
  StatusDisplayPix,
};
export { serializarComandoDisplayUsb };

const CHAVE_CACHE_PREFIXO = 'display_pix_config_';

let portaUsbAtiva: any = null;
let usbConectado = false;
let serialWriteChain: Promise<void> = Promise.resolve();
const listenersUsb = new Set<(conectado: boolean) => void>();
const ultimoEstadoEnviadoPorLoja = new Map<string, { assinatura: string; ts: number }>();

function notificarEstadoUsb() {
  listenersUsb.forEach((cb) => {
    try {
      cb(usbConectado);
    } catch {}
  });
}

function handleUsbDesconectada(ev: any) {
  if (!portaUsbAtiva || !ev?.target || ev.target === portaUsbAtiva) {
    portaUsbAtiva = null;
    usbConectado = false;
    notificarEstadoUsb();
  }
}

export function suportaWebSerial(): boolean {
  return typeof navigator !== 'undefined' && 'serial' in navigator;
}

export function isDisplayUsbConectado(): boolean {
  return usbConectado && Boolean(portaUsbAtiva?.writable);
}

export function assinarEstadoDisplayUsb(callback: (conectado: boolean) => void): () => void {
  listenersUsb.add(callback);
  try {
    callback(isDisplayUsbConectado());
  } catch {}
  return () => {
    listenersUsb.delete(callback);
  };
}

export async function conectarDisplayUsb(): Promise<{ ok: boolean; erro?: string }> {
  if (!suportaWebSerial()) {
    return {
      ok: false,
      erro: 'Este navegador/aparelho não suporta conexão via cabo USB (WebSerial). Use Google Chrome ou Edge no computador, ou conecte o CYD via Wi-Fi.',
    };
  }
  try {
    const serialApi = (navigator as any).serial;
    const porta = await serialApi.requestPort();
    if (portaUsbAtiva && portaUsbAtiva !== porta) {
      await desconectarDisplayUsb();
    }
    if (!porta.writable) {
      await porta.open({ baudRate: 115200 });
    }
    porta.addEventListener?.('disconnect', handleUsbDesconectada);
    portaUsbAtiva = porta;
    usbConectado = true;
    notificarEstadoUsb();
    void enviarComandoDisplayUsb({ cmd: 'ping' });
    return { ok: true };
  } catch (err: any) {
    if (err?.name === 'NotFoundError') {
      return { ok: false, erro: 'Nenhuma porta USB selecionada.' };
    }
    return { ok: false, erro: err?.message || 'Não foi possível abrir a porta USB do ESP32.' };
  }
}

export async function desconectarDisplayUsb(): Promise<void> {
  const porta = portaUsbAtiva;
  portaUsbAtiva = null;
  usbConectado = false;
  notificarEstadoUsb();
  if (!porta) return;
  try {
    porta.removeEventListener?.('disconnect', handleUsbDesconectada);
  } catch {}
  try {
    await porta.close();
  } catch {}
}

export async function enviarComandoDisplayUsb(comando: ComandoDisplayUsb): Promise<boolean> {
  if (!portaUsbAtiva || !usbConectado || !portaUsbAtiva.writable) return false;
  const linha = serializarComandoDisplayUsb(comando);
  const encoded = new TextEncoder().encode(linha);

  const exec = serialWriteChain.then(async () => {
    if (!portaUsbAtiva || !usbConectado || !portaUsbAtiva.writable) return false;
    let writer: any = null;
    try {
      writer = portaUsbAtiva.writable.getWriter();
      await writer.write(encoded);
      return true;
    } catch {
      usbConectado = false;
      portaUsbAtiva = null;
      notificarEstadoUsb();
      return false;
    } finally {
      try {
        writer?.releaseLock();
      } catch {}
    }
  });

  serialWriteChain = exec.then(
    () => undefined,
    () => undefined
  );
  return exec;
}

export async function configurarWifiDisplayUsb(params: {
  ssid: string;
  senha: string;
  apiUrl: string;
  displayToken: string;
  nomeLoja?: string;
}): Promise<{ ok: boolean; erro?: string }> {
  if (!isDisplayUsbConectado()) {
    return { ok: false, erro: 'Conecte primeiro o Display CYD via cabo USB.' };
  }
  const ssidLimpo = params.ssid.trim();
  if (!ssidLimpo) {
    return { ok: false, erro: 'Informe o nome da rede Wi-Fi (SSID).' };
  }
  const enviado = await enviarComandoDisplayUsb({
    cmd: 'config',
    ssid: ssidLimpo,
    senha: params.senha,
    api: params.apiUrl.trim(),
    token: params.displayToken.trim(),
    loja: params.nomeLoja || '',
  });
  return enviado
    ? { ok: true }
    : { ok: false, erro: 'Falha ao enviar configurações pelo cabo USB.' };
}

export function carregarConfigDisplayPixLocal(lojaId: string): ConfigDisplayPix | null {
  if (typeof window === 'undefined' || !lojaId) return null;
  try {
    const raw = localStorage.getItem(`${CHAVE_CACHE_PREFIXO}${lojaId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ConfigDisplayPix;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export function salvarConfigDisplayPixLocal(lojaId: string, config: ConfigDisplayPix | null) {
  if (typeof window === 'undefined' || !lojaId) return;
  try {
    if (!config) {
      localStorage.removeItem(`${CHAVE_CACHE_PREFIXO}${lojaId}`);
    } else {
      safeLocalStorageSet(`${CHAVE_CACHE_PREFIXO}${lojaId}`, JSON.stringify(config));
    }
  } catch {}
}

async function chamarApiDisplayPix(payload: Record<string, unknown>) {
  if (typeof window === 'undefined') {
    return { ok: false, status: 0, data: { sucesso: false, erro: 'Ambiente sem janela.' } };
  }
  const idToken = auth?.currentUser ? await auth?.currentUser.getIdToken().catch(() => '') : '';
  const resp = await fetch('/api/display-pix', {
    method: 'POST',
    credentials: 'same-origin',
    cache: 'no-store',
    headers: {
      'Content-Type': 'application/json',
      ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
    },
    body: JSON.stringify(payload),
  });
  const data = await resp.json().catch(() => ({}));
  return { ok: resp.ok, status: resp.status, data };
}

export async function obterConfigDisplayPixServidor(lojaId: string): Promise<{
  sucesso: boolean;
  config?: ConfigDisplayPix;
  estado?: EstadoDisplayPix;
  erro?: string;
}> {
  if (!lojaId) return { sucesso: false, erro: 'lojaId inválido.' };
  try {
    const { ok, data } = await chamarApiDisplayPix({ acao: 'obter_config', lojaId });
    if (!ok || !data?.sucesso || !data?.config) {
      return { sucesso: false, erro: data?.erro || 'Não foi possível carregar configuração do Display PIX.' };
    }
    salvarConfigDisplayPixLocal(lojaId, data.config as ConfigDisplayPix);
    return {
      sucesso: true,
      config: data.config as ConfigDisplayPix,
      estado: data.estado as EstadoDisplayPix | undefined,
    };
  } catch (err: any) {
    return { sucesso: false, erro: err?.message || 'Erro de rede ao carregar Display PIX.' };
  }
}

export async function salvarConfigDisplayPixServidor(
  lojaId: string,
  dados: {
    ativo: boolean;
    nomeExibicao: string;
    modoConfirmacao: ModoConfirmacaoDisplayPix;
    finalizarAutoMercadoPago: boolean;
    mpAccessToken?: string;
    limparMpToken?: boolean;
    regenerarToken?: boolean;
  }
): Promise<{ sucesso: boolean; config?: ConfigDisplayPix; erro?: string }> {
  try {
    const { ok, data } = await chamarApiDisplayPix({
      acao: 'salvar_config',
      lojaId,
      ...dados,
    });
    if (!ok || !data?.sucesso || !data?.config) {
      return { sucesso: false, erro: data?.erro || 'Não foi possível salvar configuração do Display PIX.' };
    }
    salvarConfigDisplayPixLocal(lojaId, data.config as ConfigDisplayPix);
    return { sucesso: true, config: data.config as ConfigDisplayPix };
  } catch (err: any) {
    return { sucesso: false, erro: err?.message || 'Erro de rede ao salvar Display PIX.' };
  }
}

export async function atualizarDisplayPixServidor(
  lojaId: string,
  dados: {
    status: StatusDisplayPix;
    valor?: number;
    payloadPix?: string;
    nomeLoja?: string;
    txid?: string;
  }
): Promise<{ sucesso: boolean; estado?: EstadoDisplayPix; erro?: string }> {
  try {
    const { ok, data } = await chamarApiDisplayPix({
      acao: 'atualizar_display',
      lojaId,
      ...dados,
    });
    if (!ok || !data?.sucesso) {
      return { sucesso: false, erro: data?.erro || 'Falha ao atualizar Display PIX.' };
    }
    return { sucesso: true, estado: data.estado as EstadoDisplayPix | undefined };
  } catch (err: any) {
    return { sucesso: false, erro: err?.message || 'Erro de rede ao atualizar Display PIX.' };
  }
}

export async function criarCobrancaPixMercadoPagoServidor(
  lojaId: string,
  dados: {
    valor: number;
    nomeLoja?: string;
    descricao?: string;
    txid?: string;
  }
): Promise<{
  sucesso: boolean;
  cobrancaId?: string;
  payloadPix?: string;
  valor?: number;
  erro?: string;
}> {
  try {
    const { ok, data } = await chamarApiDisplayPix({
      acao: 'criar_cobranca_mp',
      lojaId,
      ...dados,
    });
    if (!ok || !data?.sucesso) {
      return { sucesso: false, erro: data?.erro || 'Erro ao gerar PIX no Mercado Pago.' };
    }
    return {
      sucesso: true,
      cobrancaId: String(data.cobrancaId || ''),
      payloadPix: String(data.payloadPix || ''),
      valor: Number(data.valor || dados.valor),
    };
  } catch (err: any) {
    return { sucesso: false, erro: err?.message || 'Falha de rede ao gerar PIX no Mercado Pago.' };
  }
}

export async function consultarCobrancaPixMercadoPagoServidor(
  lojaId: string,
  cobrancaId: string
): Promise<{
  sucesso: boolean;
  pago?: boolean;
  status?: string;
  erro?: string;
}> {
  try {
    const { ok, data } = await chamarApiDisplayPix({
      acao: 'consultar_cobranca_mp',
      lojaId,
      cobrancaId,
    });
    if (!ok || !data?.sucesso) {
      return { sucesso: false, erro: data?.erro || 'Erro ao consultar pagamento.' };
    }
    return {
      sucesso: true,
      pago: Boolean(data.pago),
      status: String(data.status || ''),
    };
  } catch (err: any) {
    return { sucesso: false, erro: err?.message || 'Falha de rede ao consultar pagamento.' };
  }
}

export async function testarConexaoMercadoPagoServidor(
  lojaId: string,
  mpAccessToken?: string
): Promise<{
  sucesso: boolean;
  conta?: { id: number | string; nickname?: string; email?: string };
  erro?: string;
}> {
  try {
    const { ok, data } = await chamarApiDisplayPix({
      acao: 'testar_mercadopago',
      lojaId,
      mpAccessToken,
    });
    if (!ok || !data?.sucesso) {
      return { sucesso: false, erro: data?.erro || 'Falha ao validar token Mercado Pago.' };
    }
    return { sucesso: true, conta: data.conta };
  } catch (err: any) {
    return { sucesso: false, erro: err?.message || 'Falha de rede ao testar token.' };
  }
}

function deveIgnorarPorDuplicidade(lojaId: string, assinatura: string, ttlMs = 15_000): boolean {
  const anterior = ultimoEstadoEnviadoPorLoja.get(lojaId);
  const agora = Date.now();
  if (anterior && anterior.assinatura === assinatura && agora - anterior.ts < ttlMs) {
    return true;
  }
  ultimoEstadoEnviadoPorLoja.set(lojaId, { assinatura, ts: agora });
  return false;
}

export async function publicarPixNoDisplay(params: {
  lojaId: string;
  valor: number;
  payloadPix: string;
  nomeLoja?: string;
  txid?: string;
  usarNuvem?: boolean;
  forcar?: boolean;
}): Promise<void> {
  const { lojaId, valor, payloadPix, nomeLoja, txid, usarNuvem = true, forcar = false } = params;
  if (!payloadPix || valor <= 0) return;

  const assinatura = `aguardando_pix|${Number(valor).toFixed(2)}|${payloadPix}|${nomeLoja || ''}`;
  if (!forcar && deveIgnorarPorDuplicidade(lojaId, assinatura, 15_000)) {
    return;
  }

  if (isDisplayUsbConectado()) {
    void enviarComandoDisplayUsb({
      cmd: 'pix',
      valor,
      payload: payloadPix,
      loja: nomeLoja,
      txid,
    });
  }
  if (usarNuvem && lojaId) {
    void atualizarDisplayPixServidor(lojaId, {
      status: 'aguardando_pix',
      valor,
      payloadPix,
      nomeLoja,
      txid,
    });
  }
}

export async function publicarPagoNoDisplay(params: {
  lojaId: string;
  valor: number;
  nomeLoja?: string;
  usarNuvem?: boolean;
}): Promise<void> {
  const { lojaId, valor, nomeLoja, usarNuvem = true } = params;
  ultimoEstadoEnviadoPorLoja.set(lojaId, {
    assinatura: `pago|${Number(valor).toFixed(2)}`,
    ts: Date.now(),
  });

  if (isDisplayUsbConectado()) {
    void enviarComandoDisplayUsb({
      cmd: 'pago',
      valor,
      loja: nomeLoja,
    });
  }
  if (usarNuvem && lojaId) {
    void atualizarDisplayPixServidor(lojaId, {
      status: 'pago',
      valor,
      nomeLoja,
    });
  }
}

export async function limparDisplayPix(params: {
  lojaId: string;
  nomeLoja?: string;
  usarNuvem?: boolean;
  forcar?: boolean;
}): Promise<void> {
  const { lojaId, nomeLoja, usarNuvem = true, forcar = false } = params;
  const anterior = ultimoEstadoEnviadoPorLoja.get(lojaId);
  if (!forcar) {
    if (!anterior || anterior.assinatura.startsWith('livre|')) {
      return;
    }
    // Mantém a tela verde de "Pagamento Confirmado" visível após finalizar venda PIX e zerar o carrinho
    if (anterior.assinatura.startsWith('pago|') && Date.now() - anterior.ts < 8000) {
      return;
    }
  }
  ultimoEstadoEnviadoPorLoja.set(lojaId, {
    assinatura: `livre|${nomeLoja || ''}`,
    ts: Date.now(),
  });

  if (isDisplayUsbConectado()) {
    void enviarComandoDisplayUsb({ cmd: 'livre', loja: nomeLoja });
  }
  if (usarNuvem && lojaId) {
    void atualizarDisplayPixServidor(lojaId, { status: 'livre', nomeLoja });
  }
}
