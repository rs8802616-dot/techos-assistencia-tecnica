import { signInWithCustomToken, signOut } from 'firebase/auth';
import {
  CargoEquipe,
  MembroEquipe,
  PERMISSOES_ATENDENTE_PADRAO,
  PERMISSOES_DONO_PADRAO,
  PERMISSOES_LOJA_FUNCIONARIO_PADRAO,
  PERMISSOES_TECNICO_PADRAO,
  PermissoesMembro,
} from '../types';
import { auth, firebaseConfigurado } from './firebase';

export interface SessaoServidor {
  uid: string;
  role: string;
  lojaId: string;
  lojaNome: string;
  nome: string;
  usuario: string;
  operadorId: string;
  permissoes?: Record<string, boolean> | null;
}

export interface RespostaAuthServidor {
  ok: boolean;
  servidorConfigurado?: boolean;
  autenticado?: boolean;
  precisaSetup?: boolean;
  temLoginLoja?: boolean;
  adminUsuario?: string | null;
  lojaUsuario?: string | null;
  uid?: string;
  usuario?: string;
  role?: string;
  databaseId?: string;
  customToken?: string;
  sessao?: SessaoServidor | null;
  error?: string;
  bloqueado?: boolean;
  segundosRestantes?: number;
  tentativasRestantes?: number;
}

const LOJA_ATUAL_KEY = 'assistencia_tec_v1_loja_id';

export function obterLojaIdAtual(): string {
  if (typeof window === 'undefined') return 'loja-matriz';
  try {
    const salvo = window.localStorage.getItem(LOJA_ATUAL_KEY);
    return (salvo || 'loja-matriz').replace(/[^a-zA-Z0-9._-]/g, '_') || 'loja-matriz';
  } catch {
    return 'loja-matriz';
  }
}

export function salvarLojaIdAtual(lojaId: string): void {
  if (typeof window === 'undefined') return;
  try {
    const limpo = String(lojaId || 'loja-matriz').replace(/[^a-zA-Z0-9._-]/g, '_');
    window.localStorage.setItem(LOJA_ATUAL_KEY, limpo || 'loja-matriz');
  } catch {
    // ignora
  }
}

export function obterPermissoesPorRole(role: string): {
  cargo: CargoEquipe;
  permissoes: PermissoesMembro;
} {
  const norm = String(role || '').toLowerCase();
  if (norm === 'master' || norm === 'dono' || norm === 'admin' || norm === 'admin_loja') {
    return {
      cargo: 'Dono / Administrador',
      permissoes: { ...PERMISSOES_DONO_PADRAO },
    };
  }
  if (norm === 'loja') {
    return {
      cargo: 'Loja / Funcionário',
      permissoes: { ...PERMISSOES_LOJA_FUNCIONARIO_PADRAO },
    };
  }
  if (norm === 'atendente') {
    return {
      cargo: 'Atendente / Caixa',
      permissoes: { ...PERMISSOES_ATENDENTE_PADRAO },
    };
  }
  return {
    cargo: 'Técnico',
    permissoes: { ...PERMISSOES_TECNICO_PADRAO },
  };
}

/**
 * Monta o operador ativo estritamente a partir da claim assinada pelo servidor (`sessao.role`),
 * impedindo que alterações em localStorage ou lista de equipe elevem privilégios no frontend.
 */
export function montarMembroDaSessao(
  sessao: SessaoServidor,
  equipeLocal: MembroEquipe[]
): MembroEquipe {
  const { cargo, permissoes } = obterPermissoesPorRole(sessao.role);
  const existente = equipeLocal.find(
    (m) => m.id === sessao.operadorId || m.usuario === sessao.usuario
  );
  return {
    id: sessao.operadorId || existente?.id || 'membro_sessao',
    nome: sessao.nome || existente?.nome || 'Operador',
    cargo,
    usuario: sessao.usuario || existente?.usuario || 'operador',
    ativo: true,
    comissaoPercentual: existente?.comissaoPercentual || 0,
    permissoes,
    dataCadastro: existente?.dataCadastro || new Date().toISOString().slice(0, 10),
  };
}

async function requisitarAuth(payload: Record<string, unknown>): Promise<RespostaAuthServidor> {
  try {
    const resp = await fetch('/api/auth', {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const dados = (await resp.json().catch(() => ({}))) as RespostaAuthServidor;
    if (!resp.ok && dados.ok !== false) {
      return {
        ok: false,
        error: dados.error || `Erro de autenticação (${resp.status}).`,
      };
    }
    return dados;
  } catch {
    return {
      ok: false,
      servidorConfigurado: false,
      error: 'Servidor de autenticação indisponível no momento (modo local ativo).',
    };
  }
}

export async function consultarStatusAuth(
  lojaId = obterLojaIdAtual()
): Promise<RespostaAuthServidor> {
  try {
    const resp = await fetch(`/api/auth?acao=status_auth&lojaId=${encodeURIComponent(lojaId)}`, {
      method: 'GET',
      credentials: 'include',
    });
    const dados = (await resp.json().catch(() => ({}))) as RespostaAuthServidor;
    return dados;
  } catch {
    return {
      ok: false,
      servidorConfigurado: false,
      autenticado: false,
      precisaSetup: false,
      temLoginLoja: false,
    };
  }
}

export async function autenticarFirebaseComCustomToken(customToken?: string): Promise<boolean> {
  if (!customToken || !auth || !firebaseConfigurado) return false;
  try {
    await signInWithCustomToken(auth, customToken);
    return true;
  } catch {
    return false;
  }
}

export async function inicializarAdminNuvem(params: {
  nome: string;
  usuario: string;
  senha: string;
  lojaId?: string;
  lojaNome?: string;
  lojaUsuario?: string;
  lojaSenha?: string;
}): Promise<RespostaAuthServidor> {
  const lojaId = params.lojaId || obterLojaIdAtual();
  const res = await requisitarAuth({ acao: 'inicializar_admin', ...params, lojaId });
  if (res.ok && res.customToken) {
    salvarLojaIdAtual(lojaId);
    await autenticarFirebaseComCustomToken(res.customToken);
  }
  return res;
}

export async function loginServidor(params: {
  usuario: string;
  senha: string;
  lojaId?: string;
}): Promise<RespostaAuthServidor> {
  const lojaId = params.lojaId || obterLojaIdAtual();
  const res = await requisitarAuth({ acao: 'login', ...params, lojaId });
  if (res.ok && res.customToken) {
    salvarLojaIdAtual(lojaId);
    await autenticarFirebaseComCustomToken(res.customToken);
  }
  return res;
}

export async function renovarTokenServidor(
  lojaId = obterLojaIdAtual()
): Promise<RespostaAuthServidor> {
  const res = await requisitarAuth({ acao: 'renovar_token', lojaId });
  if (res.ok && res.customToken) {
    await autenticarFirebaseComCustomToken(res.customToken);
  }
  return res;
}

export async function cadastrarOuAtualizarCredencialServidor(params: {
  usuario: string;
  senha: string;
  nome: string;
  cargo: string;
  operadorId: string;
  lojaId?: string;
  ativo?: boolean;
}): Promise<RespostaAuthServidor> {
  return requisitarAuth({
    acao: 'cadastrar_ou_atualizar_credencial',
    ...params,
    lojaId: params.lojaId || obterLojaIdAtual(),
  });
}

export async function deslogarCloudSeguro(): Promise<void> {
  await requisitarAuth({ acao: 'logout' });
  if (auth) {
    try {
      await signOut(auth);
    } catch {
      // ignora
    }
  }
}

export async function sincronizarSessaoFirebase(
  lojaId = obterLojaIdAtual()
): Promise<{
  servidorConfigurado: boolean;
  autenticado: boolean;
  precisaSetup: boolean;
  temLoginLoja: boolean;
  sessao: SessaoServidor | null;
}> {
  const st = await consultarStatusAuth(lojaId);
  if (!st.servidorConfigurado) {
    return {
      servidorConfigurado: false,
      autenticado: false,
      precisaSetup: false,
      temLoginLoja: false,
      sessao: null,
    };
  }
  if (st.autenticado) {
    const ren = await renovarTokenServidor(lojaId);
    if (ren.ok && ren.sessao) {
      return {
        servidorConfigurado: true,
        autenticado: true,
        precisaSetup: false,
        temLoginLoja: Boolean(st.temLoginLoja),
        sessao: ren.sessao,
      };
    }
  }
  return {
    servidorConfigurado: true,
    autenticado: false,
    precisaSetup: Boolean(st.precisaSetup),
    temLoginLoja: Boolean(st.temLoginLoja),
    sessao: null,
  };
}
