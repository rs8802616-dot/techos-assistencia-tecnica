import { auth } from './firebase';
import { safeLocalStorageSet } from './safeStorage';
import {
  CobrancaMaquininhaAtiva,
  ConfigMaquininha,
  FormaPagamentoMaquininha,
  ProvedorMaquininha,
  QuemPagaJurosParcela,
  StatusCobrancaMaquininha,
  TerminalMercadoPagoInfo,
  descreverFormaMaquininha,
  descreverProvedorMaquininha,
  isMaquininhaPronta,
  suportaFormaNaMaquininha,
} from '../utils/maquininhaProtocol';

export type {
  CobrancaMaquininhaAtiva,
  ConfigMaquininha,
  FormaPagamentoMaquininha,
  ProvedorMaquininha,
  QuemPagaJurosParcela,
  StatusCobrancaMaquininha,
  TerminalMercadoPagoInfo,
};

export {
  descreverFormaMaquininha,
  descreverProvedorMaquininha,
  isMaquininhaPronta,
  suportaFormaNaMaquininha,
};

const CHAVE_CACHE_PREFIXO = 'maquininha_config_';

export function carregarConfigMaquininhaLocal(lojaId: string): ConfigMaquininha | null {
  if (typeof window === 'undefined' || !lojaId) return null;
  try {
    const raw = localStorage.getItem(`${CHAVE_CACHE_PREFIXO}${lojaId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ConfigMaquininha;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export function salvarConfigMaquininhaLocal(lojaId: string, config: ConfigMaquininha | null) {
  if (typeof window === 'undefined' || !lojaId) return;
  try {
    if (!config) {
      localStorage.removeItem(`${CHAVE_CACHE_PREFIXO}${lojaId}`);
    } else {
      safeLocalStorageSet(`${CHAVE_CACHE_PREFIXO}${lojaId}`, JSON.stringify(config));
    }
  } catch {}
}

async function chamarApiMaquininha(payload: Record<string, unknown>) {
  if (typeof window === 'undefined') {
    return { ok: false, status: 0, data: { sucesso: false, erro: 'Ambiente sem janela.' } };
  }
  const idToken = auth?.currentUser ? await auth?.currentUser.getIdToken().catch(() => '') : '';
  const resp = await fetch('/api/maquininha', {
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

export async function obterConfigMaquininhaServidor(lojaId: string): Promise<{
  sucesso: boolean;
  config?: ConfigMaquininha;
  erro?: string;
}> {
  if (!lojaId) return { sucesso: false, erro: 'lojaId inválido.' };
  try {
    const { ok, data } = await chamarApiMaquininha({ acao: 'obter_config', lojaId });
    if (!ok || !data?.sucesso || !data?.config) {
      return {
        sucesso: false,
        erro: data?.erro || 'Não foi possível carregar configurações da maquininha.',
      };
    }
    salvarConfigMaquininhaLocal(lojaId, data.config as ConfigMaquininha);
    return { sucesso: true, config: data.config as ConfigMaquininha };
  } catch (err: any) {
    return {
      sucesso: false,
      erro: err?.message || 'Erro de rede ao carregar configurações da maquininha.',
    };
  }
}

export async function salvarConfigMaquininhaServidor(
  lojaId: string,
  dados: {
    ativo: boolean;
    provedor: ProvedorMaquininha;
    finalizarAutoAoAprovar: boolean;
    enviarPixParaMaquininha: boolean;
    imprimirComprovante: boolean;
    quemPagaJuros: QuemPagaJurosParcela;
    mpAccessToken?: string;
    limparMpToken?: boolean;
    mpTerminalId?: string;
    mpTerminalNome?: string;
    stoneSecretKey?: string;
    limparStoneKey?: boolean;
    stoneSerialDispositivo?: string;
    stoneServiceRefererName?: string;
    regenerarWebhookToken?: boolean;
  }
): Promise<{ sucesso: boolean; config?: ConfigMaquininha; erro?: string }> {
  try {
    const { ok, data } = await chamarApiMaquininha({
      acao: 'salvar_config',
      lojaId,
      ...dados,
    });
    if (!ok || !data?.sucesso || !data?.config) {
      return {
        sucesso: false,
        erro: data?.erro || 'Não foi possível salvar configurações da maquininha.',
      };
    }
    salvarConfigMaquininhaLocal(lojaId, data.config as ConfigMaquininha);
    return { sucesso: true, config: data.config as ConfigMaquininha };
  } catch (err: any) {
    return {
      sucesso: false,
      erro: err?.message || 'Erro de rede ao salvar configurações da maquininha.',
    };
  }
}

export async function testarConexaoMaquininhaServidor(
  lojaId: string,
  params: {
    provedor: ProvedorMaquininha;
    mpAccessToken?: string;
    stoneSecretKey?: string;
    stoneServiceRefererName?: string;
  }
): Promise<{
  sucesso: boolean;
  conta?: { id: number | string; nickname?: string; email?: string };
  terminais?: TerminalMercadoPagoInfo[];
  avisoTerminais?: string;
  stoneOk?: boolean;
  erro?: string;
}> {
  try {
    const { ok, data } = await chamarApiMaquininha({
      acao: 'testar_conexao',
      lojaId,
      ...params,
    });
    if (!ok || !data?.sucesso) {
      return {
        sucesso: false,
        erro: data?.erro || 'Falha ao testar conexão com a maquininha.',
      };
    }
    return {
      sucesso: true,
      conta: data.conta,
      terminais: Array.isArray(data.terminais)
        ? (data.terminais as TerminalMercadoPagoInfo[])
        : undefined,
      avisoTerminais: data.avisoTerminais ? String(data.avisoTerminais) : undefined,
      stoneOk: Boolean(data.stoneOk),
    };
  } catch (err: any) {
    return {
      sucesso: false,
      erro: err?.message || 'Erro de rede ao testar conexão com a maquininha.',
    };
  }
}

export async function listarTerminaisMercadoPagoServidor(
  lojaId: string,
  mpAccessToken?: string
): Promise<{
  sucesso: boolean;
  terminais?: TerminalMercadoPagoInfo[];
  erro?: string;
}> {
  try {
    const { ok, data } = await chamarApiMaquininha({
      acao: 'listar_terminais_mp',
      lojaId,
      ...(mpAccessToken ? { mpAccessToken } : {}),
    });
    if (!ok || !data?.sucesso) {
      return {
        sucesso: false,
        erro: data?.erro || 'Não foi possível listar terminais Mercado Pago Point.',
      };
    }
    return {
      sucesso: true,
      terminais: Array.isArray(data.terminais) ? (data.terminais as TerminalMercadoPagoInfo[]) : [],
    };
  } catch (err: any) {
    return {
      sucesso: false,
      erro: err?.message || 'Erro de rede ao listar terminais Point.',
    };
  }
}

export async function configurarModoTerminalMercadoPagoServidor(
  lojaId: string,
  params: {
    terminalId: string;
    modo: 'PDV' | 'STANDALONE';
    mpAccessToken?: string;
  }
): Promise<{ sucesso: boolean; terminalId?: string; modo?: string; erro?: string }> {
  try {
    const { ok, data } = await chamarApiMaquininha({
      acao: 'configurar_modo_terminal_mp',
      lojaId,
      ...params,
    });
    if (!ok || !data?.sucesso) {
      return {
        sucesso: false,
        erro: data?.erro || 'Não foi possível alterar o modo do terminal Point.',
      };
    }
    return {
      sucesso: true,
      terminalId: String(data.terminalId || params.terminalId),
      modo: String(data.modo || params.modo),
    };
  } catch (err: any) {
    return {
      sucesso: false,
      erro: err?.message || 'Erro de rede ao configurar modo do terminal Point.',
    };
  }
}

export async function criarCobrancaMaquininhaServidor(
  lojaId: string,
  dados: {
    valor: number;
    formaPagamento: FormaPagamentoMaquininha;
    parcelas?: number;
    descricao?: string;
    referenciaExterna?: string;
    nomeExibicao?: string;
    terminalId?: string;
  }
): Promise<{
  sucesso: boolean;
  cobranca?: CobrancaMaquininhaAtiva;
  erro?: string;
}> {
  try {
    const { ok, data } = await chamarApiMaquininha({
      acao: 'criar_cobranca',
      lojaId,
      ...dados,
    });
    if (!ok || !data?.sucesso || !data?.cobranca) {
      return {
        sucesso: false,
        erro: data?.erro || 'Não foi possível enviar a cobrança para a maquininha.',
      };
    }
    return {
      sucesso: true,
      cobranca: data.cobranca as CobrancaMaquininhaAtiva,
    };
  } catch (err: any) {
    return {
      sucesso: false,
      erro: err?.message || 'Erro de rede ao enviar cobrança para a maquininha.',
    };
  }
}

export async function consultarCobrancaMaquininhaServidor(
  lojaId: string,
  cobrancaId: string
): Promise<{
  sucesso: boolean;
  cobranca?: CobrancaMaquininhaAtiva;
  erro?: string;
}> {
  try {
    const { ok, data } = await chamarApiMaquininha({
      acao: 'consultar_cobranca',
      lojaId,
      cobrancaId,
    });
    if (!ok || !data?.sucesso || !data?.cobranca) {
      return {
        sucesso: false,
        erro: data?.erro || 'Não foi possível consultar status na maquininha.',
      };
    }
    return {
      sucesso: true,
      cobranca: data.cobranca as CobrancaMaquininhaAtiva,
    };
  } catch (err: any) {
    return {
      sucesso: false,
      erro: err?.message || 'Erro de rede ao consultar status na maquininha.',
    };
  }
}

export async function cancelarCobrancaMaquininhaServidor(
  lojaId: string,
  cobrancaId: string
): Promise<{
  sucesso: boolean;
  cobranca?: CobrancaMaquininhaAtiva;
  erro?: string;
}> {
  try {
    const { ok, data } = await chamarApiMaquininha({
      acao: 'cancelar_cobranca',
      lojaId,
      cobrancaId,
    });
    if (!ok || !data?.sucesso) {
      return {
        sucesso: false,
        erro: data?.erro || 'Não foi possível cancelar a cobrança na maquininha.',
      };
    }
    return {
      sucesso: true,
      cobranca: data.cobranca as CobrancaMaquininhaAtiva | undefined,
    };
  } catch (err: any) {
    return {
      sucesso: false,
      erro: err?.message || 'Erro de rede ao cancelar cobrança na maquininha.',
    };
  }
}
