import { signOut } from 'firebase/auth';
import {
  ConfigAssistencia,
  ConfigFiscalAssistencia,
  ItemEstoque,
  NfceRegistro,
  Venda,
} from '../types';
import { renovarTokenServidor } from './authClient';
import { auth } from './firebase';

async function headersNfceComAuth(forcarRefresh = false): Promise<Record<string, string>> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  try {
    if (auth?.currentUser?.isAnonymous) {
      await signOut(auth).catch(() => {});
      await renovarTokenServidor();
    } else if (!auth?.currentUser) {
      await renovarTokenServidor();
    }
    if (auth?.currentUser && !auth.currentUser.isAnonymous) {
      const token = await auth.currentUser.getIdToken(forcarRefresh);
      if (token) {
        headers['Authorization'] = `Bearer ${token}`;
      }
    }
  } catch {
    // fallback cookie HttpOnly
  }
  return headers;
}

export interface ProntidaoFiscal {
  pronto: boolean;
  habilitado: boolean;
  pendencias: string[];
}

export interface RespostaNfceApi {
  sucesso: boolean;
  ref?: string;
  ambiente?: 'homologacao' | 'producao';
  status?: NfceRegistro['status'];
  numero?: string;
  serie?: string;
  chave?: string;
  danfeUrl?: string;
  xmlUrl?: string;
  qrcodeUrl?: string;
  mensagemSefaz?: string;
  mensagem?: string;
  aviso?: string;
  erro?: string;
}

async function parseRespostaNfce(resp: Response): Promise<RespostaNfceApi> {
  const texto = await resp.text();
  try {
    const parsed = JSON.parse(texto);
    if (!resp.ok && parsed && !parsed.erro) {
      return { sucesso: false, erro: `Erro HTTP ${resp.status} no serviço fiscal.` };
    }
    return parsed;
  } catch {
    return {
      sucesso: false,
      erro: resp.ok
        ? 'Resposta inválida do servidor fiscal.'
        : `Serviço fiscal indisponível (HTTP ${resp.status}).`,
    };
  }
}

async function postNfceApi(payload: Record<string, unknown>): Promise<RespostaNfceApi> {
  const bodyStr = JSON.stringify(payload);
  let resp = await fetch('/api/nfce', {
    method: 'POST',
    credentials: 'same-origin',
    headers: await headersNfceComAuth(false),
    body: bodyStr,
  });

  if (resp.status === 401) {
    const renovado = await renovarTokenServidor().catch(() => ({ ok: false }));
    if (renovado.ok) {
      resp = await fetch('/api/nfce', {
        method: 'POST',
        credentials: 'same-origin',
        headers: await headersNfceComAuth(true),
        body: bodyStr,
      });
    }
  }

  return parseRespostaNfce(resp);
}

export function validarProntidaoFiscal(
  config: ConfigAssistencia,
  cfg?: ConfigFiscalAssistencia | null
): ProntidaoFiscal {
  const habilitado = Boolean(cfg?.habilitado);
  const pendencias: string[] = [];

  const cnpjLimpo = String(config.cnpjOuCpf || '').replace(/\D/g, '');
  if (cnpjLimpo.length !== 14) pendencias.push('CNPJ da assistência (14 dígitos)');
  if (!(cfg?.razaoSocial || config.nome || '').trim()) pendencias.push('Razão Social');
  if (!cfg?.inscricaoEstadual?.trim()) pendencias.push('Inscrição Estadual (IE)');
  if (!(cfg?.logradouro || config.endereco || '').trim() || !(cfg?.municipio || config.cidade || '').trim() || !cfg?.uf?.trim()) {
    pendencias.push('Endereço fiscal (Logradouro, Município e UF)');
  }
  const provedor = cfg?.provedorFiscal || 'focus_nfe';
  if (provedor === 'nuvem_fiscal') {
    const temCredsNuvem = Boolean(
      (cfg?.nuvemFiscalClientId?.trim() && cfg?.nuvemFiscalClientSecret?.trim()) ||
        cfg?.tokenFocusNfe?.trim()
    );
    if (!temCredsNuvem) {
      pendencias.push('Credenciais da Nuvem Fiscal (Client ID + Client Secret)');
    }
  } else {
    if (!cfg?.tokenFocusNfe?.trim()) pendencias.push('Token da API Focus NFe');
  }
  if (!cfg?.idCsc?.trim() || !cfg?.codigoCsc?.trim()) pendencias.push('ID CSC e Código CSC (SEFAZ)');

  return {
    pronto: habilitado && pendencias.length === 0,
    habilitado,
    pendencias,
  };
}

export async function testarConexaoFiscal(
  cnpj: string,
  configFiscal: Partial<ConfigFiscalAssistencia>,
  lojaId?: string
): Promise<RespostaNfceApi> {
  return postNfceApi({
    acao: 'testar_conexao',
    lojaId: lojaId || 'loja-matriz',
    provedorFiscal: configFiscal.provedorFiscal || 'focus_nfe',
    ambiente: configFiscal.ambiente || 'homologacao',
    tokenFocusNfe: configFiscal.tokenFocusNfe || '',
    nuvemFiscalClientId: configFiscal.nuvemFiscalClientId || '',
    nuvemFiscalClientSecret: configFiscal.nuvemFiscalClientSecret || '',
    cnpj,
  });
}

export async function emitirNfceVenda(
  venda: Venda,
  config: ConfigAssistencia,
  cfg: ConfigFiscalAssistencia,
  estoqueLoja: ItemEstoque[],
  lojaId = 'loja-matriz',
  cpfNaNota?: string
): Promise<RespostaNfceApi> {
  if (!cfg?.habilitado) {
    return {
      sucesso: false,
      erro: 'Emissão fiscal (NFC-e) não está ativada em Configurações → Pagamentos & Fiscal.',
    };
  }

  const itensEnriquecidos = venda.itens.map((item) => {
    const prodEstoque = estoqueLoja.find(
      (p) => p.id === item.estoqueItemId || p.codigo === item.codigo
    );
    return {
      ...item,
      ncm: cfg.ncmPadrao || '85177900',
      cfop: cfg.cfopPadrao || '5102',
      csosn: cfg.csosnPadrao || '102',
      unidade_medida: cfg.unidadePadrao || 'UN',
      origem_fiscal: '0',
      codigo: item.codigo || prodEstoque?.codigo || 'ITEM',
    };
  });

  const ref = venda.nfce?.ref || `techos_${lojaId}_${venda.id}`;

  return postNfceApi({
    acao: 'emitir',
    lojaId,
    ref,
    provedorFiscal: cfg.provedorFiscal || 'focus_nfe',
    ambiente: cfg.ambiente || 'homologacao',
    tokenFocusNfe: cfg.tokenFocusNfe || '',
    nuvemFiscalClientId: cfg.nuvemFiscalClientId || '',
    nuvemFiscalClientSecret: cfg.nuvemFiscalClientSecret || '',
    cpfNaNota: cpfNaNota ?? venda.cpfNaNota ?? '',
    emitente: {
      cnpj: config.cnpjOuCpf,
      razaoSocial: cfg.razaoSocial || config.nome,
      nomeFantasia: cfg.nomeFantasia || config.nome,
      inscricaoEstadual: cfg.inscricaoEstadual || '',
      regimeTributario: cfg.regimeTributario || '1',
      cep: cfg.cep || '',
      logradouro: cfg.logradouro || config.endereco || '',
      numero: cfg.numero || 'S/N',
      bairro: cfg.bairro || 'Centro',
      municipio: cfg.municipio || config.cidade || '',
      uf: cfg.uf || 'SP',
      codigoMunicipioIbge: cfg.codigoMunicipioIbge || '',
      serieNfce: cfg.serieNfce || 1,
      idCsc: cfg.idCsc || '000001',
    },
    padroes: {
      ncmPadrao: cfg.ncmPadrao || '85177900',
      cfopPadrao: cfg.cfopPadrao || '5102',
      csosnPadrao: cfg.csosnPadrao || '102',
      unidadePadrao: cfg.unidadePadrao || 'UN',
    },
    venda: {
      ...venda,
      itens: itensEnriquecidos,
    },
  });
}

export async function consultarNfceVenda(
  ref: string,
  cfg: ConfigFiscalAssistencia,
  lojaId = 'loja-matriz'
): Promise<RespostaNfceApi> {
  return postNfceApi({
    acao: 'consultar',
    lojaId,
    ref,
    provedorFiscal: cfg.provedorFiscal || 'focus_nfe',
    ambiente: cfg.ambiente || 'homologacao',
    tokenFocusNfe: cfg.tokenFocusNfe || '',
    nuvemFiscalClientId: cfg.nuvemFiscalClientId || '',
    nuvemFiscalClientSecret: cfg.nuvemFiscalClientSecret || '',
  });
}

export async function cancelarNfceVenda(
  ref: string,
  justificativa: string,
  cfg: ConfigFiscalAssistencia,
  lojaId = 'loja-matriz'
): Promise<RespostaNfceApi> {
  return postNfceApi({
    acao: 'cancelar',
    lojaId,
    ref,
    justificativa,
    provedorFiscal: cfg.provedorFiscal || 'focus_nfe',
    ambiente: cfg.ambiente || 'homologacao',
    tokenFocusNfe: cfg.tokenFocusNfe || '',
    nuvemFiscalClientId: cfg.nuvemFiscalClientId || '',
    nuvemFiscalClientSecret: cfg.nuvemFiscalClientSecret || '',
  });
}
