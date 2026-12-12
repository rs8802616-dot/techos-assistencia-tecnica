import { auth } from './firebase';
import { safeLocalStorageSet } from './safeStorage';
import {
  AmbientePixOnline,
  CATALOGO_PROVEDORES_PIX,
  ChavePixAsaasInfo,
  CobrancaPixOnlineAtiva,
  ConfigPixOnline,
  InfoCatalogoProvedorPix,
  ProvedorPixOnline,
  StatusCobrancaPixOnline,
  descreverProvedorPixOnline,
  isPixOnlinePronto,
} from '../utils/pixOnlineProtocol';

export type {
  AmbientePixOnline,
  ChavePixAsaasInfo,
  CobrancaPixOnlineAtiva,
  ConfigPixOnline,
  InfoCatalogoProvedorPix,
  ProvedorPixOnline,
  StatusCobrancaPixOnline,
};

export { CATALOGO_PROVEDORES_PIX, descreverProvedorPixOnline, isPixOnlinePronto };

const CHAVE_CACHE_PREFIXO = 'config_pix_online_loja_';

export function carregarConfigPixOnlineLocal(lojaId: string): ConfigPixOnline | null {
  if (typeof window === 'undefined' || !lojaId) return null;
  try {
    const raw = localStorage.getItem(`${CHAVE_CACHE_PREFIXO}${lojaId}`);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as ConfigPixOnline;
    return parsed && typeof parsed === 'object' ? parsed : null;
  } catch {
    return null;
  }
}

export function salvarConfigPixOnlineLocal(lojaId: string, config: ConfigPixOnline | null) {
  if (typeof window === 'undefined' || !lojaId) return;
  try {
    if (!config) {
      localStorage.removeItem(`${CHAVE_CACHE_PREFIXO}${lojaId}`);
    } else {
      safeLocalStorageSet(`${CHAVE_CACHE_PREFIXO}${lojaId}`, JSON.stringify(config));
    }
  } catch {}
}

async function chamarApiPixOnline(payload: Record<string, unknown>, autenticado = true) {
  if (typeof window === 'undefined') {
    return { ok: false, status: 0, data: { sucesso: false, erro: 'Ambiente sem janela.' } };
  }
  const idToken =
    autenticado && auth?.currentUser ? await auth?.currentUser.getIdToken().catch(() => '') : '';
  const resp = await fetch('/api/pix-online', {
    method: 'POST',
    credentials: autenticado ? 'same-origin' : 'omit',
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

export async function obterConfigPixOnlineServidor(lojaId: string): Promise<{
  sucesso: boolean;
  config?: ConfigPixOnline;
  erro?: string;
}> {
  if (!lojaId) return { sucesso: false, erro: 'lojaId inválido.' };
  try {
    const { ok, data } = await chamarApiPixOnline({ acao: 'obter_config', lojaId });
    if (!ok || !data?.sucesso || !data?.config) {
      return {
        sucesso: false,
        erro: data?.erro || 'Não foi possível carregar configuração do PIX Automático.',
      };
    }
    salvarConfigPixOnlineLocal(lojaId, data.config as ConfigPixOnline);
    return { sucesso: true, config: data.config as ConfigPixOnline };
  } catch (err: any) {
    return {
      sucesso: false,
      erro: err?.message || 'Erro de rede ao carregar configuração do PIX Automático.',
    };
  }
}

export async function salvarConfigPixOnlineServidor(
  lojaId: string,
  dados: {
    ativo: boolean;
    ativoNoDelivery: boolean;
    provedor: ProvedorPixOnline;
    ambiente: AmbientePixOnline;
    finalizarAutoAoAprovar: boolean;
    expiracaoSegundos?: number;
    apiToken?: string;
    limparToken?: boolean;
    asaasChavePix?: string;
    pagbankDocumentoPadrao?: string;
    regenerarWebhookSecret?: boolean;
  }
): Promise<{ sucesso: boolean; config?: ConfigPixOnline; erro?: string }> {
  try {
    const { ok, data } = await chamarApiPixOnline({
      acao: 'salvar_config',
      lojaId,
      ...dados,
    });
    if (!ok || !data?.sucesso || !data?.config) {
      return {
        sucesso: false,
        erro: data?.erro || 'Não foi possível salvar configuração do PIX Automático.',
      };
    }
    salvarConfigPixOnlineLocal(lojaId, data.config as ConfigPixOnline);
    return { sucesso: true, config: data.config as ConfigPixOnline };
  } catch (err: any) {
    return {
      sucesso: false,
      erro: err?.message || 'Erro de rede ao salvar configuração do PIX Automático.',
    };
  }
}

export async function testarConexaoPixOnlineServidor(
  lojaId: string,
  params: {
    provedor: ProvedorPixOnline;
    ambiente: AmbientePixOnline;
    apiToken?: string;
  }
): Promise<{
  sucesso: boolean;
  mensagem?: string;
  chavesPixAsaas?: ChavePixAsaasInfo[];
  erro?: string;
}> {
  try {
    const { ok, data } = await chamarApiPixOnline({
      acao: 'testar_conexao',
      lojaId,
      ...params,
    });
    if (!ok || !data?.sucesso) {
      return {
        sucesso: false,
        erro: data?.erro || 'Falha ao validar credenciais do banco PIX.',
      };
    }
    return {
      sucesso: true,
      mensagem: String(data.mensagem || 'Conexão validada com sucesso!'),
      chavesPixAsaas: Array.isArray(data.chavesPixAsaas)
        ? (data.chavesPixAsaas as ChavePixAsaasInfo[])
        : undefined,
    };
  } catch (err: any) {
    return {
      sucesso: false,
      erro: err?.message || 'Erro de rede ao testar conexão com o provedor PIX.',
    };
  }
}

export async function criarCobrancaPixOnlineServidor(
  lojaId: string,
  dados: {
    valor: number;
    descricao?: string;
    origem?: 'pdv' | 'comanda';
    nomeLoja?: string;
    externalRef?: string;
  }
): Promise<{
  sucesso: boolean;
  cobranca?: CobrancaPixOnlineAtiva;
  erro?: string;
}> {
  try {
    const { ok, data } = await chamarApiPixOnline({
      acao: 'criar_cobranca',
      lojaId,
      ...dados,
    });
    if (!ok || !data?.sucesso || !data?.cobranca) {
      return {
        sucesso: false,
        erro: data?.erro || 'Não foi possível gerar o QR Code PIX no banco.',
      };
    }
    return { sucesso: true, cobranca: data.cobranca as CobrancaPixOnlineAtiva };
  } catch (err: any) {
    return {
      sucesso: false,
      erro: err?.message || 'Erro de rede ao gerar cobrança PIX.',
    };
  }
}

export async function consultarCobrancaPixOnlineServidor(
  lojaId: string,
  cobrancaId: string
): Promise<{
  sucesso: boolean;
  cobranca?: CobrancaPixOnlineAtiva;
  aviso?: string;
  erro?: string;
}> {
  try {
    const { ok, data } = await chamarApiPixOnline({
      acao: 'consultar_cobranca',
      lojaId,
      cobrancaId,
    });
    if (!ok || !data?.sucesso || !data?.cobranca) {
      return {
        sucesso: false,
        erro: data?.erro || 'Não foi possível consultar pagamento PIX.',
      };
    }
    return {
      sucesso: true,
      cobranca: data.cobranca as CobrancaPixOnlineAtiva,
      aviso: data.aviso ? String(data.aviso) : undefined,
    };
  } catch (err: any) {
    return {
      sucesso: false,
      erro: err?.message || 'Erro de rede ao consultar pagamento PIX.',
    };
  }
}

export async function cancelarCobrancaPixOnlineServidor(
  lojaId: string,
  cobrancaId: string
): Promise<{
  sucesso: boolean;
  cobranca?: CobrancaPixOnlineAtiva;
  erro?: string;
}> {
  try {
    const { ok, data } = await chamarApiPixOnline({
      acao: 'cancelar_cobranca',
      lojaId,
      cobrancaId,
    });
    if (!ok || !data?.sucesso) {
      return {
        sucesso: false,
        erro: data?.erro || 'Não foi possível cancelar a cobrança PIX.',
      };
    }
    return {
      sucesso: true,
      cobranca: data.cobranca as CobrancaPixOnlineAtiva | undefined,
    };
  } catch (err: any) {
    return {
      sucesso: false,
      erro: err?.message || 'Erro de rede ao cancelar cobrança PIX.',
    };
  }
}

export async function obterStatusPixOnlineDeliveryPublico(lojaId: string): Promise<{
  sucesso: boolean;
  ativoNoDelivery: boolean;
  provedor: string;
  provedorNome: string;
}> {
  if (!lojaId) {
    return { sucesso: false, ativoNoDelivery: false, provedor: '', provedorNome: '' };
  }
  try {
    const { ok, data } = await chamarApiPixOnline(
      { acao: 'status_publico_delivery', lojaId },
      false
    );
    if (!ok || !data?.sucesso) {
      return { sucesso: false, ativoNoDelivery: false, provedor: '', provedorNome: '' };
    }
    return {
      sucesso: true,
      ativoNoDelivery: Boolean(data.ativoNoDelivery),
      provedor: String(data.provedor || ''),
      provedorNome: String(data.provedorNome || ''),
    };
  } catch {
    return { sucesso: false, ativoNoDelivery: false, provedor: '', provedorNome: '' };
  }
}

export async function criarCobrancaPixDeliveryServidor(params: {
  lojaId: string;
  pedidoId: string;
  codigoEntregaPin: string;
}): Promise<{
  sucesso: boolean;
  pago?: boolean;
  cobranca?: CobrancaPixOnlineAtiva | null;
  erro?: string;
}> {
  try {
    const { ok, data } = await chamarApiPixOnline(
      {
        acao: 'criar_cobranca_delivery',
        ...params,
      },
      false
    );
    if (!ok || !data?.sucesso) {
      return {
        sucesso: false,
        erro: data?.erro || 'Não foi possível gerar o PIX Automático do pedido.',
      };
    }
    return {
      sucesso: true,
      pago: Boolean(data.pago),
      cobranca: (data.cobranca as CobrancaPixOnlineAtiva) || null,
    };
  } catch (err: any) {
    return {
      sucesso: false,
      erro: err?.message || 'Erro de rede ao gerar PIX do pedido.',
    };
  }
}

export async function consultarCobrancaPixDeliveryServidor(params: {
  lojaId: string;
  pedidoId: string;
  codigoEntregaPin: string;
  cobrancaId?: string;
}): Promise<{
  sucesso: boolean;
  cobranca?: CobrancaPixOnlineAtiva;
  erro?: string;
}> {
  try {
    const { ok, data } = await chamarApiPixOnline(
      {
        acao: 'consultar_cobranca_delivery',
        ...params,
      },
      false
    );
    if (!ok || !data?.sucesso || !data?.cobranca) {
      return {
        sucesso: false,
        erro: data?.erro || 'Não foi possível verificar pagamento do pedido.',
      };
    }
    return {
      sucesso: true,
      cobranca: data.cobranca as CobrancaPixOnlineAtiva,
    };
  } catch (err: any) {
    return {
      sucesso: false,
      erro: err?.message || 'Erro de rede ao verificar pagamento do pedido.',
    };
  }
}
