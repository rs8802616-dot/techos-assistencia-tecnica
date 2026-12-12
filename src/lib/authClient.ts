import { signInWithCustomToken, signOut } from 'firebase/auth';
import {
  CargoEquipe,
  MembroEquipe,
  PERMISSOES_ATENDENTE_PADRAO,
  PERMISSOES_DONO_PADRAO,
  PERMISSOES_LOJA_FUNCIONARIO_PADRAO,
  PERMISSOES_TECNICO_PADRAO,
  PermissoesMembro,
  normalizarPermissoesMembro,
} from '../types';
import { auth, firebaseConfigurado } from './firebase';
import { obterDescricaoDispositivo } from '../utils/security';

export interface SessaoServidor {
  uid: string;
  role: string;
  is_master?: boolean;
  lojaId: string;
  lojaNome: string;
  nome: string;
  usuario: string;
  operadorId: string;
  sessaoId?: string;
  permissoes?: Record<string, boolean> | null;
}

export interface SessaoAtivaServidor {
  sessaoId: string;
  operadorId: string;
  usuario: string;
  nome: string;
  role: string;
  dispositivoInfo: string;
  ipMascarado: string;
  dataLogin: string;
  atual: boolean;
}

export interface EventoAuditoriaServidor {
  id: string;
  timestamp: number;
  dataHora: string;
  usuario: string;
  nome?: string;
  role?: string;
  acao: string;
  sucesso: boolean;
  motivo: string;
  dispositivoInfo?: string;
  ipMascarado?: string;
}

export interface RespostaAuthServidor {
  ok: boolean;
  servidorConfigurado?: boolean;
  configurado?: boolean;
  validado?: boolean;
  erroConexao?: boolean;
  autenticado?: boolean;
  precisaSetup?: boolean;
  temLoginLoja?: boolean;
  lojaSenhaRevogada?: boolean;
  lojaUsuarioRevogado?: string | null;
  senhaRevogada?: boolean;
  usuarioRevogado?: string | null;
  sessaoEncerrada?: boolean;
  motivoEncerramento?: string;
  modulosLiberados?: Record<string, boolean> | null;
  limiteUsuarios?: number;
  adminUsuario?: string | null;
  lojaUsuario?: string | null;
  lojaNome?: string | null;
  lojaPermissoes?: Partial<PermissoesMembro> | null;
  permissoesEquipe?: Record<string, Partial<PermissoesMembro>> | null;
  operadorId?: string;
  permissoes?: Partial<PermissoesMembro> | null;
  uid?: string;
  usuario?: string;
  role?: string;
  databaseId?: string;
  customToken?: string;
  sessao?: SessaoServidor | null;
  error?: string;
  bloqueado?: boolean;
  segundosRestantes?: number;
  tentativas?: number;
  tentativasRestantes?: number;
  revogado?: boolean;
  revogadoEm?: number;
  revogada?: boolean;
  sessoesAtivas?: SessaoAtivaServidor[];
  eventosAuditoria?: EventoAuditoriaServidor[];
  lojaNaoEncontrada?: boolean;
  lojaBloqueada?: boolean;
  lojas?: LojaRegistryItem[];
  loja?: LojaRegistryItem;
}

export interface LojaRegistryItem {
  lojaId: string;
  nome: string;
  slug: string;
  cnpj?: string;
  telefone?: string;
  cidade?: string;
  limiteUsuarios?: number;
  modulosLiberados?: Record<string, boolean>;
  ativa: boolean;
  padrao?: boolean;
  criadoEm?: number;
  adminUsuario?: string;
}

const LOJA_ATUAL_KEY = 'assistencia_tec_v1_loja_id';

export function normalizarSlugLoja(texto: string): string {
  return String(texto || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9_-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
}

export function extrairLojaDaUrl(): string {
  if (typeof window === 'undefined' || !window.location) return '';
  try {
    const params = new URLSearchParams(window.location.search || '');
    const bruto = params.get('loja') || '';
    if (!bruto.trim()) return '';
    return normalizarSlugLoja(bruto);
  } catch {
    return '';
  }
}

export function isAmbienteProducaoWeb(): boolean {
  if (typeof window === 'undefined' || !window.location) return false;
  const host = String(window.location.hostname || '').toLowerCase();
  return Boolean(host && host !== 'localhost' && host !== '127.0.0.1');
}

export function obterLojaIdAtual(): string {
  if (typeof window === 'undefined') return 'loja-matriz';
  try {
    const lojaUrl = extrairLojaDaUrl();
    if (lojaUrl) return lojaUrl;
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
 * Monta o operador ativo estritamente a partir da claim assinada pelo servidor (`sessao.role` e
 * `sessao.permissoes`), impedindo que alterações em localStorage ou lista de equipe elevem privilégios.
 */
export function montarMembroDaSessao(
  sessao: SessaoServidor,
  equipeLocal: MembroEquipe[]
): MembroEquipe {
  const { cargo, permissoes: permissoesBase } = obterPermissoesPorRole(sessao.role);
  const roleNorm = String(sessao.role || '').toLowerCase();
  const ehAdmin = ['master', 'dono', 'admin', 'admin_loja'].includes(roleNorm);
  const permissoes = ehAdmin
    ? permissoesBase
    : normalizarPermissoesMembro(sessao.permissoes, permissoesBase, true);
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
      credentials: 'same-origin',
      cache: 'no-store',
      headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload),
    });
    const contentType = resp.headers.get('content-type') || '';
    const dados = contentType.includes('application/json')
      ? ((await resp.json().catch(() => null)) as RespostaAuthServidor | null)
      : null;

    if (!dados || typeof dados !== 'object') {
      if (!isAmbienteProducaoWeb()) {
        return {
          ok: false,
          servidorConfigurado: false,
          erroConexao: true,
          error:
            'Ambiente local sem servidor /api/auth. Acesse https://techos-assistencia-tecnica-rouge.vercel.app para entrar na nuvem.',
        };
      }
      if (resp.status === 401) {
        return {
          ok: false,
          servidorConfigurado: true,
          erroConexao: true,
          error:
            'Este link de preview exige acesso na Vercel. Abra o endereço oficial: https://techos-assistencia-tecnica-rouge.vercel.app',
        };
      }
      return {
        ok: false,
        servidorConfigurado: isAmbienteProducaoWeb(),
        erroConexao: resp.status >= 500 || !resp.ok,
        error: `Servidor retornou resposta inesperada (HTTP ${resp.status}). Tente novamente.`,
      };
    }

    if (!resp.ok && dados.ok !== false) {
      return {
        ok: false,
        servidorConfigurado: isAmbienteProducaoWeb(),
        erroConexao: resp.status >= 500,
        error: dados.error || `Erro de autenticação (HTTP ${resp.status}).`,
      };
    }
    return dados;
  } catch {
    return {
      ok: false,
      servidorConfigurado: isAmbienteProducaoWeb(),
      erroConexao: true,
      error:
        'Sem conexão com o servidor de autenticação no momento. Verifique sua internet e tente novamente.',
    };
  }
}

export async function consultarStatusAuth(
  lojaId = obterLojaIdAtual()
): Promise<RespostaAuthServidor> {
  const atrasosMs = [0, 350, 800];
  for (let i = 0; i < atrasosMs.length; i++) {
    if (atrasosMs[i] > 0) {
      await new Promise((resolve) => setTimeout(resolve, atrasosMs[i]));
    }
    try {
      const usarGetFallback = i === atrasosMs.length - 1;
      const resp = usarGetFallback
        ? await fetch(`/api/auth?acao=status_auth&lojaId=${encodeURIComponent(lojaId)}`, {
            method: 'GET',
            credentials: 'same-origin',
            cache: 'no-store',
            headers: { Accept: 'application/json' },
          })
        : await fetch('/api/auth', {
            method: 'POST',
            credentials: 'same-origin',
            cache: 'no-store',
            headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
            body: JSON.stringify({ acao: 'status_auth', lojaId }),
          });
      if (resp.status >= 500) {
        continue;
      }
      const dados = (await resp.json().catch(() => null)) as RespostaAuthServidor | null;
      if (
        dados &&
        typeof dados === 'object' &&
        (typeof dados.ok === 'boolean' || typeof dados.servidorConfigurado === 'boolean')
      ) {
        return dados;
      }
    } catch {
      // tenta novamente
    }
  }
  return {
    ok: false,
    servidorConfigurado: isAmbienteProducaoWeb(),
    erroConexao: true,
    autenticado: false,
    precisaSetup: false,
    temLoginLoja: false,
  };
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
  const res = await requisitarAuth({
    acao: 'inicializar_admin',
    ...params,
    lojaId,
    dispositivoInfo: obterDescricaoDispositivo(),
  });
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
  const res = await requisitarAuth({
    acao: 'login',
    ...params,
    lojaId,
    dispositivoInfo: obterDescricaoDispositivo(),
  });
  if (res.ok && res.customToken) {
    salvarLojaIdAtual(lojaId);
    await autenticarFirebaseComCustomToken(res.customToken);
  }
  return res;
}

export async function redefinirSenhaRevogadaServidor(params: {
  usuario?: string;
  novaSenha: string;
  lojaId?: string;
}): Promise<RespostaAuthServidor> {
  const lojaId = params.lojaId || obterLojaIdAtual();
  const res = await requisitarAuth({
    acao: 'redefinir_senha_revogada',
    ...params,
    lojaId,
    dispositivoInfo: obterDescricaoDispositivo(),
  });
  if (res.ok && res.customToken) {
    salvarLojaIdAtual(lojaId);
    await autenticarFirebaseComCustomToken(res.customToken);
  }
  return res;
}

export async function validarMasterTokenServidor(
  token: string
): Promise<RespostaAuthServidor> {
  return requisitarAuth({ acao: 'validar_master_token', token });
}

export async function checarSessaoMasterServidor(): Promise<RespostaAuthServidor> {
  return requisitarAuth({ acao: 'checar_sessao_master' });
}

export async function autenticarMasterServidor(params: {
  usuario: string;
  senha: string;
  lojaId?: string;
}): Promise<RespostaAuthServidor> {
  const lojaId = params.lojaId || obterLojaIdAtual();
  const res = await requisitarAuth({
    acao: 'autenticar_master',
    ...params,
    lojaId,
    dispositivoInfo: obterDescricaoDispositivo(),
  });
  if (res.ok && res.customToken) {
    salvarLojaIdAtual(lojaId);
    await autenticarFirebaseComCustomToken(res.customToken);
  }
  return res;
}

export async function masterConfigurarAcessosServidor(params: {
  lojaId?: string;
  lojaNome?: string;
  adminNome?: string;
  adminUsuario?: string;
  adminSenha?: string;
  lojaUsuario?: string;
  lojaSenha?: string;
}): Promise<RespostaAuthServidor> {
  return requisitarAuth({
    acao: 'master_configurar_acessos',
    ...params,
    lojaId: params.lojaId || obterLojaIdAtual(),
    dispositivoInfo: obterDescricaoDispositivo(),
  });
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
  senhaAtual?: string;
  nome: string;
  cargo: string;
  operadorId: string;
  lojaId?: string;
  ativo?: boolean;
  permissoes?: Partial<PermissoesMembro>;
}): Promise<RespostaAuthServidor> {
  return requisitarAuth({
    acao: 'cadastrar_ou_atualizar_credencial',
    ...params,
    lojaId: params.lojaId || obterLojaIdAtual(),
    dispositivoInfo: obterDescricaoDispositivo(),
  });
}

export async function salvarPermissoesOperadorServidor(params: {
  operadorId: string;
  usuario?: string;
  cargo?: string;
  permissoes: PermissoesMembro;
  lojaId?: string;
}): Promise<RespostaAuthServidor> {
  return requisitarAuth({
    acao: 'salvar_permissoes_operador',
    ...params,
    lojaId: params.lojaId || obterLojaIdAtual(),
    dispositivoInfo: obterDescricaoDispositivo(),
  });
}

export async function verificarSessaoAtivaServidor(
  lojaId = obterLojaIdAtual()
): Promise<RespostaAuthServidor> {
  return requisitarAuth({ acao: 'verificar_sessao', lojaId });
}

export async function checarStatusLockoutServidor(params: {
  usuario?: string;
  lojaId?: string;
}): Promise<RespostaAuthServidor> {
  return requisitarAuth({
    acao: 'checar_status_lockout',
    usuario: params.usuario || '',
    lojaId: params.lojaId || obterLojaIdAtual(),
  });
}

export async function revogarLockoutServidor(
  lojaId = obterLojaIdAtual()
): Promise<RespostaAuthServidor> {
  return requisitarAuth({
    acao: 'revogar_lockout',
    lojaId,
    dispositivoInfo: obterDescricaoDispositivo(),
  });
}

export async function revogarSenhaLojaServidor(
  lojaId = obterLojaIdAtual()
): Promise<RespostaAuthServidor> {
  return requisitarAuth({
    acao: 'revogar_senha_loja',
    lojaId,
    dispositivoInfo: obterDescricaoDispositivo(),
  });
}

export async function encerrarSessaoRemotaServidor(params: {
  operadorId: string;
  motivo?: string;
  lojaId?: string;
}): Promise<RespostaAuthServidor> {
  return requisitarAuth({
    acao: 'encerrar_sessao_remota',
    operadorId: params.operadorId,
    motivo: params.motivo,
    lojaId: params.lojaId || obterLojaIdAtual(),
    dispositivoInfo: obterDescricaoDispositivo(),
  });
}

export async function listarSegurancaServidor(
  lojaId = obterLojaIdAtual()
): Promise<RespostaAuthServidor> {
  return requisitarAuth({ acao: 'listar_seguranca', lojaId });
}

export async function deslogarCloudSeguro(motivo?: string): Promise<void> {
  await requisitarAuth({
    acao: 'logout',
    motivo: motivo || 'Logout voluntário',
    dispositivoInfo: obterDescricaoDispositivo(),
  });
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
  erroConexao: boolean;
  autenticado: boolean;
  precisaSetup: boolean;
  temLoginLoja: boolean;
  lojaSenhaRevogada: boolean;
  lojaUsuarioRevogado: string | null;
  sessaoEncerrada: boolean;
  motivoEncerramento?: string;
  lojaNaoEncontrada?: boolean;
  lojaBloqueada?: boolean;
  modulosLiberados?: Record<string, boolean> | null;
  sessao: SessaoServidor | null;
}> {
  const st = await consultarStatusAuth(lojaId);
  if (!st.servidorConfigurado) {
    return {
      servidorConfigurado: false,
      erroConexao: Boolean(st.erroConexao),
      autenticado: false,
      precisaSetup: false,
      temLoginLoja: false,
      lojaSenhaRevogada: false,
      lojaUsuarioRevogado: null,
      sessaoEncerrada: false,
      sessao: null,
    };
  }
  if (st.autenticado) {
    const ren = await renovarTokenServidor(lojaId);
    if (ren.ok && ren.sessao) {
      return {
        servidorConfigurado: true,
        erroConexao: false,
        autenticado: true,
        precisaSetup: false,
        temLoginLoja: Boolean(st.temLoginLoja),
        lojaSenhaRevogada: Boolean(st.lojaSenhaRevogada),
        lojaUsuarioRevogado: st.lojaUsuarioRevogado || null,
        sessaoEncerrada: false,
        modulosLiberados: st.modulosLiberados || null,
        sessao: ren.sessao,
      };
    }
    if (ren.sessaoEncerrada) {
      return {
        servidorConfigurado: true,
        erroConexao: false,
        autenticado: false,
        precisaSetup: Boolean(st.precisaSetup),
        temLoginLoja: Boolean(st.temLoginLoja),
        lojaSenhaRevogada: Boolean(st.lojaSenhaRevogada),
        lojaUsuarioRevogado: st.lojaUsuarioRevogado || null,
        sessaoEncerrada: true,
        motivoEncerramento: ren.error,
        sessao: null,
      };
    }
  }
  return {
    servidorConfigurado: true,
    erroConexao: Boolean(st.erroConexao),
    autenticado: false,
    precisaSetup: Boolean(st.precisaSetup),
    temLoginLoja: Boolean(st.temLoginLoja),
    lojaSenhaRevogada: Boolean(st.lojaSenhaRevogada),
    lojaUsuarioRevogado: st.lojaUsuarioRevogado || null,
    sessaoEncerrada: Boolean(st.sessaoEncerrada),
    motivoEncerramento: st.motivoEncerramento,
    lojaNaoEncontrada: Boolean(st.lojaNaoEncontrada),
    lojaBloqueada: Boolean(st.lojaBloqueada),
    modulosLiberados: st.modulosLiberados || null,
    sessao: null,
  };
}

export async function listarLojasMasterServidor(): Promise<RespostaAuthServidor> {
  return requisitarAuth({ acao: 'listar_lojas_master' });
}

export async function criarLojaMasterServidor(params: {
  nome: string;
  slug?: string;
  cnpj?: string;
  telefone?: string;
  cidade?: string;
  limiteUsuarios?: number;
  modulosLiberados?: Record<string, boolean>;
  adminNome?: string;
  adminUsuario: string;
  adminSenha: string;
  lojaUsuario?: string;
  lojaSenha?: string;
}): Promise<RespostaAuthServidor> {
  return requisitarAuth({
    acao: 'criar_loja_master',
    nome: params.nome,
    slug: params.slug,
    cnpj: params.cnpj,
    telefone: params.telefone,
    cidade: params.cidade,
    limiteUsuarios: params.limiteUsuarios,
    modulosLiberados: params.modulosLiberados,
    adminNome: params.adminNome,
    adminUsuario: params.adminUsuario,
    adminSenha: params.adminSenha,
    lojaUsuario: params.lojaUsuario,
    lojaSenha: params.lojaSenha,
  });
}

export async function atualizarLojaMasterServidor(params: {
  lojaId: string;
  nome: string;
  cnpj?: string;
  telefone?: string;
  cidade?: string;
  limiteUsuarios?: number;
  modulosLiberados?: Record<string, boolean>;
}): Promise<RespostaAuthServidor> {
  return requisitarAuth({
    acao: 'atualizar_loja_master',
    lojaId: params.lojaId,
    nome: params.nome,
    cnpj: params.cnpj,
    telefone: params.telefone,
    cidade: params.cidade,
    limiteUsuarios: params.limiteUsuarios,
    modulosLiberados: params.modulosLiberados,
  });
}

export async function excluirLojaMasterServidor(
  lojaId: string
): Promise<RespostaAuthServidor> {
  return requisitarAuth({
    acao: 'excluir_loja_master',
    lojaId,
  });
}

export async function alternarLojaMasterServidor(
  lojaId: string,
  ativa: boolean
): Promise<RespostaAuthServidor> {
  return requisitarAuth({
    acao: 'alternar_loja_master',
    lojaId,
    ativa,
  });
}

export type EventoSessaoLocal =
  | { type: 'NEW_LOGIN'; operadorId: string; sessaoId?: string; dispositivo?: string }
  | { type: 'LOGOUT'; motivo?: string };

const CANAL_SESSAO_LOCAL = 'techos_session_channel';

export function notificarEventoSessaoLocal(evento: EventoSessaoLocal): void {
  if (typeof window === 'undefined' || !('BroadcastChannel' in window)) return;
  try {
    const ch = new BroadcastChannel(CANAL_SESSAO_LOCAL);
    ch.postMessage(evento);
    ch.close();
  } catch {
    // ignora
  }
}

export function escutarEventosSessaoLocal(
  callback: (evento: EventoSessaoLocal) => void
): () => void {
  if (typeof window === 'undefined' || !('BroadcastChannel' in window)) {
    return () => {};
  }
  try {
    const ch = new BroadcastChannel(CANAL_SESSAO_LOCAL);
    const handler = (ev: MessageEvent) => {
      if (ev.data && typeof ev.data === 'object' && ev.data.type) {
        callback(ev.data as EventoSessaoLocal);
      }
    };
    ch.addEventListener('message', handler);
    return () => {
      ch.removeEventListener('message', handler);
      ch.close();
    };
  } catch {
    return () => {};
  }
}
