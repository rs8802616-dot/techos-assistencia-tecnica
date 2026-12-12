import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  ArrowRight,
  Check,
  Copy,
  Crown,
  ExternalLink,
  Eye,
  EyeOff,
  KeyRound,
  Link2,
  Lock,
  LogOut,
  Plus,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Store,
  Unlock,
} from 'lucide-react';
import {
  EventoAuditoriaServidor,
  LojaRegistryItem,
  SessaoAtivaServidor,
  SessaoServidor,
  alternarLojaMasterServidor,
  criarLojaMasterServidor,
  encerrarSessaoRemotaServidor,
  listarLojasMasterServidor,
  listarSegurancaServidor,
  masterConfigurarAcessosServidor,
  normalizarSlugLoja,
  revogarLockoutServidor,
  revogarSenhaLojaServidor,
} from '../lib/authClient';
import { avaliarForcaSenha, validarPoliticaSenha } from '../utils/security';

interface PainelProgramadorViewProps {
  sessaoNuvem: SessaoServidor;
  nomeLojaAtual: string;
  onAtualizarNomeLoja?: (novoNome: string) => void;
  onAbrirSistema: () => void;
  onSair: () => Promise<void>;
}

function BarraForca({ senha }: { senha: string }) {
  if (!senha) return null;
  const res = avaliarForcaSenha(senha);
  return (
    <div className="mt-1.5 space-y-1">
      <div className="flex gap-1">
        {[1, 2, 3, 4].map((step) => (
          <div
            key={step}
            className="h-1 flex-1 rounded-full transition-colors"
            style={{ background: res.pontos >= step ? res.cor : 'rgba(148,163,184,0.28)' }}
          />
        ))}
      </div>
      <div className="text-[11px] font-bold" style={{ color: res.cor }}>
        Força: {res.label}
      </div>
    </div>
  );
}

export const PainelProgramadorView: React.FC<PainelProgramadorViewProps> = ({
  sessaoNuvem,
  nomeLojaAtual,
  onAtualizarNomeLoja,
  onAbrirSistema,
  onSair,
}) => {
  const [lojaNome, setLojaNome] = useState(nomeLojaAtual || 'Minha Assistência Técnica');
  const [adminNome, setAdminNome] = useState('Administrador');
  const [adminUsuario, setAdminUsuario] = useState('admin');
  const [adminSenha, setAdminSenha] = useState('');
  const [adminConfirmarSenha, setAdminConfirmarSenha] = useState('');
  const [mostrarAdminSenha, setMostrarAdminSenha] = useState(false);

  const [lojaUsuario, setLojaUsuario] = useState('loja');
  const [lojaSenha, setLojaSenha] = useState('');
  const [lojaConfirmarSenha, setLojaConfirmarSenha] = useState('');
  const [mostrarLojaSenha, setMostrarLojaSenha] = useState(false);

  const [adminAtualServidor, setAdminAtualServidor] = useState<string | null>(null);
  const [lojaAtualServidor, setLojaAtualServidor] = useState<string | null>(null);
  const [lojaSenhaRevogadaStatus, setLojaSenhaRevogadaStatus] = useState(false);

  const [sessoesAtivas, setSessoesAtivas] = useState<SessaoAtivaServidor[]>([]);
  const [eventosAuditoria, setEventosAuditoria] = useState<EventoAuditoriaServidor[]>([]);
  const [filtroAuditoria, setFiltroAuditoria] = useState<'todos' | 'sucesso' | 'falha'>('todos');

  const [carregando, setCarregando] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [msgSucesso, setMsgSucesso] = useState('');
  const [msgErro, setMsgErro] = useState('');

  const [lojas, setLojas] = useState<LojaRegistryItem[]>([]);
  const [lojaSelecionadaId, setLojaSelecionadaId] = useState<string>(
    sessaoNuvem.lojaId || 'loja-matriz'
  );
  const [linkCopiadoId, setLinkCopiadoId] = useState<string>('');
  const [mostrarFormNovaLoja, setMostrarFormNovaLoja] = useState(false);
  const [novaLojaNome, setNovaLojaNome] = useState('');
  const [novaLojaSlug, setNovaLojaSlug] = useState('');
  const [novaLojaAdminUser, setNovaLojaAdminUser] = useState('admin');
  const [novaLojaAdminSenha, setNovaLojaAdminSenha] = useState('');
  const [novaLojaFuncUser, setNovaLojaFuncUser] = useState('loja');
  const [novaLojaFuncSenha, setNovaLojaFuncSenha] = useState('');

  const carregarLojas = useCallback(async () => {
    const res = await listarLojasMasterServidor().catch(() => null);
    if (res?.ok && Array.isArray(res.lojas)) {
      setLojas(res.lojas);
    }
  }, []);

  const carregarSeguranca = useCallback(async () => {
    setCarregando(true);
    try {
      const [res] = await Promise.all([
        listarSegurancaServidor(lojaSelecionadaId),
        carregarLojas(),
      ]);
      if (!res.ok) {
        setMsgErro(res.error || 'Não foi possível consultar o painel de segurança.');
        return;
      }
      setAdminAtualServidor(res.adminUsuario || null);
      setLojaAtualServidor(res.lojaUsuario || null);
      setLojaSenhaRevogadaStatus(Boolean(res.lojaSenhaRevogada));
      if (res.adminUsuario) setAdminUsuario(res.adminUsuario);
      else setAdminUsuario('admin');
      if (res.lojaUsuario) setLojaUsuario(res.lojaUsuario);
      else setLojaUsuario('loja');
      const lojaObj = lojas.find((l) => l.lojaId === lojaSelecionadaId);
      if (lojaObj?.nome) setLojaNome(lojaObj.nome);
      setSessoesAtivas(res.sessoesAtivas || []);
      setEventosAuditoria(res.eventosAuditoria || []);
    } finally {
      setCarregando(false);
    }
  }, [lojaSelecionadaId, carregarLojas]);

  useEffect(() => {
    void carregarSeguranca();
  }, [carregarSeguranca]);

  const auditoriaFiltrada = useMemo(() => {
    if (filtroAuditoria === 'sucesso') return eventosAuditoria.filter((e) => e.sucesso);
    if (filtroAuditoria === 'falha') return eventosAuditoria.filter((e) => !e.sucesso);
    return eventosAuditoria;
  }, [eventosAuditoria, filtroAuditoria]);

  const handleSalvarAdmin = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsgErro('');
    setMsgSucesso('');

    const pol = validarPoliticaSenha(adminSenha, adminUsuario);
    if (!pol.valido) {
      setMsgErro(`Administrador: ${pol.erro}`);
      return;
    }
    if (adminSenha.trim() !== adminConfirmarSenha.trim()) {
      setMsgErro('Administrador: a confirmação da senha não confere.');
      return;
    }

    setSalvando(true);
    try {
      const res = await masterConfigurarAcessosServidor({
        lojaId: lojaSelecionadaId,
        lojaNome: lojaNome.trim() || nomeLojaAtual,
        adminNome: adminNome.trim() || 'Administrador',
        adminUsuario,
        adminSenha,
      });
      if (!res.ok) {
        setMsgErro(res.error || 'Falha ao salvar credenciais do Administrador.');
        return;
      }
      if (res.lojaNome) {
        onAtualizarNomeLoja?.(res.lojaNome);
      }
      setAdminSenha('');
      setAdminConfirmarSenha('');
      setMsgSucesso(
        `✅ Acesso do Administrador (@${res.adminUsuario}) salvo com PBKDF2-SHA256! Depois que o Admin entrar, ele pode alterar a própria senha em Configurações.`
      );
      await carregarSeguranca();
    } finally {
      setSalvando(false);
    }
  };

  const handleSalvarLoja = async (e: React.FormEvent) => {
    e.preventDefault();
    setMsgErro('');
    setMsgSucesso('');

    const pol = validarPoliticaSenha(lojaSenha, lojaUsuario);
    if (!pol.valido) {
      setMsgErro(`Loja / Funcionário: ${pol.erro}`);
      return;
    }
    if (lojaSenha.trim() !== lojaConfirmarSenha.trim()) {
      setMsgErro('Loja / Funcionário: a confirmação da senha não confere.');
      return;
    }

    setSalvando(true);
    try {
      const res = await masterConfigurarAcessosServidor({
        lojaId: lojaSelecionadaId,
        lojaNome: lojaNome.trim() || nomeLojaAtual,
        lojaUsuario,
        lojaSenha,
      });
      if (!res.ok) {
        setMsgErro(res.error || 'Falha ao salvar login da Loja.');
        return;
      }
      setLojaSenha('');
      setLojaConfirmarSenha('');
      setMsgSucesso(
        `✅ Acesso da Loja / Funcionário (@${res.lojaUsuario}) configurado e liberado no servidor!`
      );
      await carregarSeguranca();
    } finally {
      setSalvando(false);
    }
  };

  const handleRevogarSenhaLoja = async () => {
    setMsgErro('');
    setMsgSucesso('');
    if (
      !window.confirm(
        'Revogar a senha atual da Loja?\n\nA equipe da loja será desconectada e a próxima pessoa que entrar deverá cadastrar uma nova senha na tela de login.'
      )
    ) {
      return;
    }
    setSalvando(true);
    try {
      const res = await revogarSenhaLojaServidor(lojaSelecionadaId);
      if (!res.ok) {
        setMsgErro(res.error || 'Falha ao revogar a senha da loja.');
        return;
      }
      setMsgSucesso(
        `🔑 Senha da Loja (@${res.lojaUsuario || lojaUsuario}) revogada! No próximo login será solicitada nova senha.`
      );
      await carregarSeguranca();
    } finally {
      setSalvando(false);
    }
  };

  const handleDesbloquearLockout = async () => {
    setMsgErro('');
    setMsgSucesso('');
    setSalvando(true);
    try {
      const res = await revogarLockoutServidor(lojaSelecionadaId);
      if (!res.ok && !res.revogado) {
        setMsgErro(res.error || 'Não foi possível desbloquear.');
        return;
      }
      setMsgSucesso('🔓 Bloqueios por tentativas incorretas (15 min) liberados com sucesso!');
      await carregarSeguranca();
    } finally {
      setSalvando(false);
    }
  };

  const handleDesconectarSessao = async (sessao: SessaoAtivaServidor) => {
    setMsgErro('');
    setMsgSucesso('');
    setSalvando(true);
    try {
      const res = await encerrarSessaoRemotaServidor({
        operadorId: sessao.operadorId,
        lojaId: lojaSelecionadaId,
        motivo: 'Sessão encerrada pelo Programador Master.',
      });
      if (!res.ok) {
        setMsgErro(res.error || 'Falha ao desconectar sessão.');
        return;
      }
      setMsgSucesso(`🚪 Sessão de @${sessao.usuario} desconectada.`);
      await carregarSeguranca();
    } finally {
      setSalvando(false);
    }
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col">
      {/* Cabeçalho Portal do Programador */}
      <header className="bg-slate-900 border-b border-amber-500/30 px-4 sm:px-6 py-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="w-11 h-11 rounded-2xl bg-gradient-to-br from-amber-500 to-amber-700 text-white flex items-center justify-center shadow-lg">
            <Crown size={22} />
          </div>
          <div>
            <h1 className="text-base sm:text-lg font-black text-white">
              Painel do Programador — TechOS
            </h1>
            <p className="text-xs text-amber-300 font-semibold">
              Logado como @{sessaoNuvem.usuario} • Banco Enterprise: {sessaoNuvem.lojaId}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void carregarSeguranca()}
            disabled={carregando}
            className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs font-bold text-slate-200 inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RefreshCw size={14} className={carregando ? 'animate-spin' : ''} />
            <span>Atualizar</span>
          </button>
          <button
            type="button"
            onClick={onAbrirSistema}
            className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <span>Abrir Sistema da Assistência</span>
            <ArrowRight size={14} />
          </button>
          <button
            type="button"
            onClick={() => void onSair()}
            className="px-3 py-2 rounded-xl bg-rose-600/20 hover:bg-rose-600/30 border border-rose-500/40 text-rose-200 text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <LogOut size={14} />
            <span>Sair</span>
          </button>
        </div>
      </header>

      <main className="max-w-6xl w-full mx-auto p-4 sm:p-6 space-y-5">
        {msgSucesso && (
          <div className="p-3.5 rounded-xl bg-emerald-950/80 border border-emerald-500/50 text-emerald-200 text-xs font-bold">
            {msgSucesso}
          </div>
        )}
        {msgErro && (
          <div className="p-3.5 rounded-xl bg-rose-950/80 border border-rose-500/50 text-rose-200 text-xs font-bold">
            ⚠️ {msgErro}
          </div>
        )}

        {/* Lojas & Links Exclusivos */}
        <div className="bg-slate-900 border border-sky-500/30 rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <div className="flex items-center gap-2 font-black text-sm text-sky-300">
                <Link2 size={17} />
                <span>Lojas Cadastradas &amp; Links Exclusivos (Multi-Loja)</span>
              </div>
              <p className="text-[11px] text-slate-400 mt-0.5">
                Cada loja tem seu próprio banco de dados isolado na nuvem e seu link exclusivo{' '}
                <code className="text-sky-300">/?loja=identificador</code>. Sem o link da loja, ninguém acessa os dados.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setMostrarFormNovaLoja((v) => !v)}
              className="px-3.5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Plus size={14} />
              <span>{mostrarFormNovaLoja ? 'Cancelar' : 'Nova Loja / Link'}</span>
            </button>
          </div>

          {mostrarFormNovaLoja && (
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setMsgErro('');
                setMsgSucesso('');
                const slugFinal = normalizarSlugLoja(novaLojaSlug || novaLojaNome);
                if (!novaLojaNome.trim() || slugFinal.length < 3) {
                  setMsgErro('Informe o nome da loja e um identificador com ao menos 3 caracteres.');
                  return;
                }
                const polAdmin = validarPoliticaSenha(novaLojaAdminSenha, novaLojaAdminUser);
                if (!polAdmin.valido) {
                  setMsgErro(`Admin da Nova Loja: ${polAdmin.erro}`);
                  return;
                }
                if (novaLojaFuncUser.trim() && novaLojaFuncSenha.trim()) {
                  const polFunc = validarPoliticaSenha(novaLojaFuncSenha, novaLojaFuncUser);
                  if (!polFunc.valido) {
                    setMsgErro(`Funcionário da Nova Loja: ${polFunc.erro}`);
                    return;
                  }
                }
                setSalvando(true);
                try {
                  const res = await criarLojaMasterServidor({
                    nome: novaLojaNome.trim(),
                    slug: slugFinal,
                    adminUsuario: novaLojaAdminUser.trim(),
                    adminSenha: novaLojaAdminSenha,
                    lojaUsuario: novaLojaFuncUser.trim() || undefined,
                    lojaSenha: novaLojaFuncSenha || undefined,
                  });
                  if (!res.ok || !res.loja) {
                    setMsgErro(res.error || 'Não foi possível criar a loja.');
                    return;
                  }
                  const linkGerado = `${window.location.origin}/?loja=${res.loja.lojaId}`;
                  setMostrarFormNovaLoja(false);
                  setNovaLojaNome('');
                  setNovaLojaSlug('');
                  setNovaLojaAdminSenha('');
                  setNovaLojaFuncSenha('');
                  setLojaSelecionadaId(res.loja.lojaId);
                  setMsgSucesso(`✅ Loja "${res.loja.nome}" criada! Link exclusivo: ${linkGerado}`);
                  await carregarLojas();
                } finally {
                  setSalvando(false);
                }
              }}
              className="p-4 rounded-xl bg-slate-950 border border-emerald-500/30 space-y-3"
            >
              <div className="text-xs font-black text-emerald-300">
                Cadastrar Nova Assistência Técnica Isolada
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-300 mb-1">
                    Nome da Loja / Assistência
                  </label>
                  <input
                    type="text"
                    required
                    value={novaLojaNome}
                    onChange={(e) => {
                      setNovaLojaNome(e.target.value);
                      if (!novaLojaSlug || novaLojaSlug === normalizarSlugLoja(novaLojaNome)) {
                        setNovaLojaSlug(normalizarSlugLoja(e.target.value));
                      }
                    }}
                    placeholder="Ex: TechCell Centro"
                    className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-300 mb-1">
                    Identificador do Link (?loja=...)
                  </label>
                  <input
                    type="text"
                    required
                    value={novaLojaSlug}
                    onChange={(e) => setNovaLojaSlug(normalizarSlugLoja(e.target.value))}
                    placeholder="techcell-centro"
                    className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-sky-300 font-mono"
                  />
                </div>
                <div className="flex flex-col justify-end text-[11px] text-slate-400">
                  <span>Link gerado:</span>
                  <code className="text-emerald-300 truncate">
                    {typeof window !== 'undefined' ? window.location.origin : ''}/?loja=
                    {novaLojaSlug || 'slug'}
                  </code>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                <div>
                  <label className="block text-[11px] font-bold text-slate-300 mb-1">
                    Usuário Admin
                  </label>
                  <input
                    type="text"
                    required
                    value={novaLojaAdminUser}
                    onChange={(e) => setNovaLojaAdminUser(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-300 mb-1">
                    Senha Admin (mín. 8 chars)
                  </label>
                  <input
                    type="password"
                    required
                    value={novaLojaAdminSenha}
                    onChange={(e) => setNovaLojaAdminSenha(e.target.value)}
                    placeholder="Ex: Admin2026"
                    className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-300 mb-1">
                    Usuário Funcionário (opcional)
                  </label>
                  <input
                    type="text"
                    value={novaLojaFuncUser}
                    onChange={(e) => setNovaLojaFuncUser(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                  />
                </div>
                <div>
                  <label className="block text-[11px] font-bold text-slate-300 mb-1">
                    Senha Funcionário (opcional)
                  </label>
                  <input
                    type="password"
                    value={novaLojaFuncSenha}
                    onChange={(e) => setNovaLojaFuncSenha(e.target.value)}
                    placeholder="Ex: Loja2026"
                    className="w-full px-3 py-2 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white"
                  />
                </div>
              </div>

              <div className="flex justify-end">
                <button
                  type="submit"
                  disabled={salvando}
                  className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold cursor-pointer disabled:opacity-60"
                >
                  {salvando ? 'Criando loja...' : 'Criar Loja & Gerar Link'}
                </button>
              </div>
            </form>
          )}

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {(lojas.length > 0
              ? lojas
              : [
                  {
                    lojaId: 'loja-matriz',
                    nome: nomeLojaAtual || 'Loja Matriz (Padrão)',
                    slug: 'loja-matriz',
                    ativa: true,
                    padrao: true,
                  },
                ]
            ).map((loja) => {
              const selecionada = lojaSelecionadaId === loja.lojaId;
              const linkCompleto =
                typeof window !== 'undefined'
                  ? `${window.location.origin}/?loja=${encodeURIComponent(loja.lojaId)}`
                  : `/?loja=${loja.lojaId}`;
              return (
                <div
                  key={loja.lojaId}
                  onClick={() => setLojaSelecionadaId(loja.lojaId)}
                  className={`p-3.5 rounded-xl border transition cursor-pointer space-y-2 ${
                    selecionada
                      ? 'bg-sky-950/50 border-sky-400/70'
                      : 'bg-slate-950/70 border-slate-800 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-black text-white truncate flex items-center gap-1.5">
                        <Store size={13} className="text-sky-400 shrink-0" />
                        <span>{loja.nome}</span>
                        {selecionada && (
                          <span className="px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-300 text-[9px] font-extrabold">
                            Gerenciando
                          </span>
                        )}
                      </div>
                      <div className="text-[11px] text-slate-400 font-mono truncate">
                        /?loja={loja.lojaId}
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                        loja.ativa !== false
                          ? 'bg-emerald-500/20 text-emerald-300'
                          : 'bg-rose-500/20 text-rose-300'
                      }`}
                    >
                      {loja.ativa !== false ? 'Ativa' : 'Suspensa'}
                    </span>
                  </div>

                  <div
                    className="flex flex-wrap items-center gap-2 pt-1"
                    onClick={(e) => e.stopPropagation()}
                  >
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(linkCompleto).catch(() => {});
                        setLinkCopiadoId(loja.lojaId);
                        setTimeout(() => setLinkCopiadoId(''), 2000);
                      }}
                      className="px-2.5 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      {linkCopiadoId === loja.lojaId ? (
                        <Check size={12} />
                      ) : (
                        <Copy size={12} />
                      )}
                      <span>
                        {linkCopiadoId === loja.lojaId ? 'Link Copiado!' : 'Copiar Link Exclusivo'}
                      </span>
                    </button>

                    <a
                      href={linkCompleto}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-bold inline-flex items-center gap-1 no-underline"
                    >
                      <ExternalLink size={12} />
                      <span>Abrir</span>
                    </a>

                    {!loja.padrao && (
                      <button
                        type="button"
                        onClick={async () => {
                          setSalvando(true);
                          try {
                            const r = await alternarLojaMasterServidor(
                              loja.lojaId,
                              loja.ativa === false
                            );
                            if (r.ok && r.lojas) setLojas(r.lojas);
                          } finally {
                            setSalvando(false);
                          }
                        }}
                        className="px-2.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-amber-300 text-[11px] font-bold cursor-pointer"
                      >
                        {loja.ativa !== false ? 'Suspender' : 'Reativar'}
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* Cards de Criação/Redefinição de Credenciais */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {/* Card 1: Admin Inicial */}
          <form
            onSubmit={handleSalvarAdmin}
            className="bg-slate-900 border border-amber-500/30 rounded-2xl p-5 space-y-4"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2 font-black text-sm text-amber-300">
                <Crown size={17} />
                <span>1. Login e Senha do Administrador (Inicial)</span>
              </div>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                  adminAtualServidor
                    ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                    : 'bg-amber-500/20 text-amber-300 border border-amber-500/30'
                }`}
              >
                {adminAtualServidor ? `Ativo: @${adminAtualServidor}` : 'Ainda não configurado'}
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">
                  Nome da Assistência
                </label>
                <input
                  className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-white text-xs outline-none focus:border-amber-400"
                  value={lojaNome}
                  onChange={(e) => setLojaNome(e.target.value)}
                  required
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">
                  Nome do Administrador
                </label>
                <input
                  className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-white text-xs outline-none focus:border-amber-400"
                  value={adminNome}
                  onChange={(e) => setAdminNome(e.target.value)}
                  required
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">
                  Usuário Admin (login)
                </label>
                <input
                  className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-white text-xs font-mono outline-none focus:border-amber-400"
                  value={adminUsuario}
                  onChange={(e) => setAdminUsuario(e.target.value)}
                  placeholder="admin"
                  required
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">
                  Senha Inicial Admin
                </label>
                <div className="relative">
                  <input
                    type={mostrarAdminSenha ? 'text' : 'password'}
                    className="w-full px-3 py-2 pr-9 rounded-xl bg-slate-800 border border-slate-700 text-white text-xs outline-none focus:border-amber-400"
                    value={adminSenha}
                    onChange={(e) => setAdminSenha(e.target.value)}
                    placeholder="Mín. 8 chars + letras e nº"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setMostrarAdminSenha((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                  >
                    {mostrarAdminSenha ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                </div>
                <BarraForca senha={adminSenha} />
              </div>
            </div>

            <div>
              <label className="block text-[11px] font-bold text-slate-300 mb-1">
                Confirmar Senha Admin
              </label>
              <input
                type={mostrarAdminSenha ? 'text' : 'password'}
                className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-white text-xs outline-none focus:border-amber-400"
                value={adminConfirmarSenha}
                onChange={(e) => setAdminConfirmarSenha(e.target.value)}
                placeholder="Repita exatamente a senha"
                required
              />
            </div>

            <p className="text-[11px] text-slate-400 leading-relaxed">
              Ao entrar com este login e senha, o Administrador poderá alterar a própria senha
              depois em <b>Configurações → Equipe</b>.
            </p>

            <button
              type="submit"
              disabled={salvando}
              className="w-full py-2.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white text-xs font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <KeyRound size={15} />
              <span>Salvar Acesso do Administrador</span>
            </button>
          </form>

          {/* Card 2: Loja / Funcionário */}
          <form
            onSubmit={handleSalvarLoja}
            className="bg-slate-900 border border-sky-500/30 rounded-2xl p-5 space-y-4 flex flex-col justify-between"
          >
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-black text-sm text-sky-300">
                  <Store size={17} />
                  <span>2. Login e Senha da Loja / Funcionário</span>
                </div>
                <div className="flex items-center gap-1.5">
                  {lojaSenhaRevogadaStatus && (
                    <span className="px-2 py-0.5 rounded-full bg-violet-500/20 text-violet-300 border border-violet-400/30 text-[10px] font-bold">
                      Aguardando Nova Senha
                    </span>
                  )}
                  <span
                    className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${
                      lojaAtualServidor
                        ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30'
                        : 'bg-slate-700 text-slate-300'
                    }`}
                  >
                    {lojaAtualServidor ? `Ativo: @${lojaAtualServidor}` : 'Não configurado'}
                  </span>
                </div>
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">
                  Usuário da Loja (Funcionário)
                </label>
                <input
                  className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-white text-xs font-mono outline-none focus:border-sky-400"
                  value={lojaUsuario}
                  onChange={(e) => setLojaUsuario(e.target.value)}
                  placeholder="loja"
                  required
                />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">
                  Senha da Loja
                </label>
                <div className="relative">
                  <input
                    type={mostrarLojaSenha ? 'text' : 'password'}
                    className="w-full px-3 py-2 pr-9 rounded-xl bg-slate-800 border border-slate-700 text-white text-xs outline-none focus:border-sky-400"
                    value={lojaSenha}
                    onChange={(e) => setLojaSenha(e.target.value)}
                    placeholder="Mín. 8 chars + letras e nº"
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setMostrarLojaSenha((v) => !v)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                  >
                    {mostrarLojaSenha ? <EyeOff size={14} /> : <Eye size={14} />}
                  </button>
                </div>
                <BarraForca senha={lojaSenha} />
              </div>

              <div>
                <label className="block text-[11px] font-bold text-slate-300 mb-1">
                  Confirmar Senha da Loja
                </label>
                <input
                  type={mostrarLojaSenha ? 'text' : 'password'}
                  className="w-full px-3 py-2 rounded-xl bg-slate-800 border border-slate-700 text-white text-xs outline-none focus:border-sky-400"
                  value={lojaConfirmarSenha}
                  onChange={(e) => setLojaConfirmarSenha(e.target.value)}
                  placeholder="Repita exatamente a senha"
                  required
                />
              </div>

              <p className="text-[11px] text-slate-400 leading-relaxed">
                O login da Loja faz vendas no PDV, OS, Orçamentos, Clientes e Caixa, sem acesso ao
                financeiro, despesas, relatórios ou configurações.
              </p>
            </div>

            <div className="space-y-2">
              <button
                type="submit"
                disabled={salvando}
                className="w-full py-2.5 rounded-xl bg-sky-600 hover:bg-sky-500 text-white text-xs font-extrabold inline-flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <Store size={15} />
                <span>Salvar Acesso da Loja</span>
              </button>
              <button
                type="button"
                disabled={salvando || !lojaAtualServidor}
                onClick={() => void handleRevogarSenhaLoja()}
                className="w-full py-2 rounded-xl bg-violet-600/20 hover:bg-violet-600/30 border border-violet-400/40 text-violet-200 text-xs font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-40"
              >
                <Lock size={13} />
                <span>🔑 Revogar Senha da Loja (Forçar Cadastro no Login)</span>
              </button>
            </div>
          </form>
        </div>

        {/* Card 3: Segurança Rápida, Sessões Ativas & Auditoria */}
        <div className="bg-slate-900 border border-slate-800 rounded-2xl p-5 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 font-black text-sm text-white">
              <ShieldCheck size={17} className="text-emerald-400" />
              <span>Segurança Rápida, Sessões Ativas &amp; Auditoria</span>
            </div>
            <button
              type="button"
              disabled={salvando}
              onClick={() => void handleDesbloquearLockout()}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Unlock size={14} />
              <span>🔓 Desbloquear Tentativas de Login (15 min)</span>
            </button>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {/* Sessões Ativas */}
            <div className="bg-slate-950/60 border border-slate-800 rounded-xl overflow-hidden">
              <div className="px-4 py-2.5 border-b border-slate-800 flex items-center gap-1.5 text-xs font-extrabold text-emerald-300">
                <Activity size={14} />
                <span>Sessões Ativas ({sessoesAtivas.length})</span>
              </div>
              <div className="divide-y divide-slate-800/80 max-h-72 overflow-y-auto">
                {sessoesAtivas.length === 0 ? (
                  <div className="p-4 text-xs text-slate-500 text-center">
                    Nenhuma sessão registrada ainda.
                  </div>
                ) : (
                  sessoesAtivas.map((s) => (
                    <div
                      key={`${s.operadorId}_${s.sessaoId}`}
                      className="p-3 flex items-center justify-between gap-2 text-xs"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-slate-100 flex items-center gap-1.5 flex-wrap">
                          <span>@{s.usuario}</span>
                          <span className="text-[10px] px-2 py-0.5 rounded-full bg-slate-800 text-slate-300">
                            {s.role}
                          </span>
                          {s.atual && (
                            <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300">
                              Este aparelho
                            </span>
                          )}
                        </div>
                        <div className="text-[11px] text-slate-400 truncate">
                          {s.dispositivoInfo} • IP {s.ipMascarado} • {s.dataLogin}
                        </div>
                      </div>
                      {!s.atual && (
                        <button
                          type="button"
                          onClick={() => void handleDesconectarSessao(s)}
                          className="px-2.5 py-1 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 border border-rose-500/30 text-rose-200 text-[11px] font-bold cursor-pointer shrink-0"
                        >
                          Desconectar
                        </button>
                      )}
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Auditoria */}
            <div className="bg-slate-950/60 border border-slate-800 rounded-xl overflow-hidden">
              <div className="px-4 py-2.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-extrabold text-amber-300">
                  <ShieldAlert size={14} />
                  <span>Auditoria de Login ({auditoriaFiltrada.length})</span>
                </div>
                <div className="flex gap-1">
                  {(
                    [
                      { id: 'todos', label: 'Todos' },
                      { id: 'sucesso', label: 'Sucesso' },
                      { id: 'falha', label: 'Falhas' },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      onClick={() => setFiltroAuditoria(f.id)}
                      className={`px-2 py-0.5 rounded text-[10px] font-bold cursor-pointer ${
                        filtroAuditoria === f.id
                          ? 'bg-amber-500 text-slate-950'
                          : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>
              <div className="divide-y divide-slate-800/80 max-h-72 overflow-y-auto">
                {auditoriaFiltrada.length === 0 ? (
                  <div className="p-4 text-xs text-slate-500 text-center">
                    Nenhum evento registrado.
                  </div>
                ) : (
                  auditoriaFiltrada.slice(0, 30).map((ev) => (
                    <div key={ev.id} className="p-3 text-xs space-y-0.5">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                            ev.sucesso
                              ? 'bg-emerald-500/20 text-emerald-300'
                              : 'bg-rose-500/20 text-rose-300'
                          }`}
                        >
                          {ev.acao}
                        </span>
                        <span className="text-[10px] font-mono text-slate-400">{ev.dataHora}</span>
                      </div>
                      <div className="text-slate-200 font-semibold">
                        @{ev.usuario} — {ev.motivo}
                      </div>
                      <div className="text-[10px] text-slate-500">
                        {ev.dispositivoInfo || 'Navegador'} • IP {ev.ipMascarado || 'oculto'}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
};
