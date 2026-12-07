import React, { useEffect, useState } from 'react';
import {
  Crown,
  Eye,
  EyeOff,
  KeyRound,
  Lock,
  ShieldCheck,
  Store,
  UserCheck,
  Wrench,
} from 'lucide-react';
import { MembroEquipe } from '../types';
import { validarPoliticaSenha, verificarSenhaComHash } from '../utils/security';
import {
  SessaoServidor,
  consultarStatusAuth,
  inicializarAdminNuvem,
  loginServidor,
  obterLojaIdAtual,
  salvarLojaIdAtual,
} from '../lib/authClient';
import { FIREBASE_DATABASE_ID, FIREBASE_PROJECT_ID } from '../lib/firebase';

interface TelaLoginGateProps {
  equipe: MembroEquipe[];
  nomeLoja: string;
  logoBase64?: string;
  servidorConfigurado: boolean;
  precisaSetupInicial: boolean;
  onLoginServidorSucesso: (sessao: SessaoServidor) => void;
  onLoginLocalSucesso: (membro: MembroEquipe) => void;
  onSetupConcluido?: () => void;
}

export const TelaLoginGate: React.FC<TelaLoginGateProps> = ({
  equipe,
  nomeLoja,
  logoBase64,
  servidorConfigurado,
  precisaSetupInicial,
  onLoginServidorSucesso,
  onLoginLocalSucesso,
  onSetupConcluido,
}) => {
  const [lojaIdInput, setLojaIdInput] = useState<string>(() => obterLojaIdAtual());
  const [mostrarTenant, setMostrarTenant] = useState(false);
  const [precisaSetup, setPrecisaSetup] = useState(precisaSetupInicial);
  const [perfilVisual, setPerfilVisual] = useState<'loja' | 'admin'>('loja');

  // Login diário na nuvem
  const [usuarioLogin, setUsuarioLogin] = useState('');
  const [senhaLogin, setSenhaLogin] = useState('');
  const [mostrarSenhaLogin, setMostrarSenhaLogin] = useState(false);

  // Primeiro acesso (Wizard Admin + Login da Loja opcional)
  const [setupNomeLoja, setSetupNomeLoja] = useState(nomeLoja || 'Minha Assistência Técnica');
  const [setupAdminNome, setSetupAdminNome] = useState('Administrador');
  const [setupAdminUsuario, setSetupAdminUsuario] = useState('admin');
  const [setupAdminSenha, setSetupAdminSenha] = useState('');
  const [mostrarSetupAdminSenha, setMostrarSetupAdminSenha] = useState(false);

  const [criarLojaNoSetup, setCriarLojaNoSetup] = useState(true);
  const [setupLojaUsuario, setSetupLojaUsuario] = useState('loja');
  const [setupLojaSenha, setSetupLojaSenha] = useState('');
  const [mostrarSetupLojaSenha, setMostrarSetupLojaSenha] = useState(false);

  // Lockout e feedback
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState('');
  const [segundosLockout, setSegundosLockout] = useState(0);

  // Modo Local Offline fallback (apenas quando servidorConfigurado === false)
  const [operadorLocalId, setOperadorLocalId] = useState<string>(
    () => equipe.find((m) => m.ativo)?.id || 'membro_dono'
  );
  const [senhaLocal, setSenhaLocal] = useState('');

  useEffect(() => {
    setPrecisaSetup(precisaSetupInicial);
  }, [precisaSetupInicial]);

  useEffect(() => {
    if (segundosLockout <= 0) return;
    const t = window.setInterval(() => {
      setSegundosLockout((s) => (s > 1 ? s - 1 : 0));
    }, 1000);
    return () => window.clearInterval(t);
  }, [segundosLockout]);

  useEffect(() => {
    if (!servidorConfigurado) return;
    let ativo = true;
    consultarStatusAuth(lojaIdInput)
      .then((res) => {
        if (!ativo) return;
        setPrecisaSetup(Boolean(res.precisaSetup));
      })
      .catch(() => {});
    return () => {
      ativo = false;
    };
  }, [servidorConfigurado, lojaIdInput]);

  const formatarCronometro = (segs: number) => {
    const min = Math.floor(segs / 60);
    const rem = segs % 60;
    return `${String(min).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  };

  const handleSubmitSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setErro('');

    const polAdmin = validarPoliticaSenha(setupAdminSenha, setupAdminUsuario);
    if (!polAdmin.valido) {
      setErro(`Administrador: ${polAdmin.erro}`);
      return;
    }

    if (criarLojaNoSetup) {
      if (!setupLojaUsuario.trim() || setupLojaUsuario.trim().length < 3) {
        setErro('Informe um usuário válido (mín. 3 caracteres) para o Login da Loja.');
        return;
      }
      if (setupLojaUsuario.trim().toLowerCase() === setupAdminUsuario.trim().toLowerCase()) {
        setErro('O usuário da Loja/Funcionário deve ser diferente do usuário do Administrador.');
        return;
      }
      const polLoja = validarPoliticaSenha(setupLojaSenha, setupLojaUsuario);
      if (!polLoja.valido) {
        setErro(`Login da Loja: ${polLoja.erro}`);
        return;
      }
    }

    setCarregando(true);
    try {
      salvarLojaIdAtual(lojaIdInput);
      const res = await inicializarAdminNuvem({
        nome: setupAdminNome.trim() || 'Administrador',
        usuario: setupAdminUsuario,
        senha: setupAdminSenha,
        lojaId: lojaIdInput,
        lojaNome: setupNomeLoja.trim() || nomeLoja,
        ...(criarLojaNoSetup
          ? { lojaUsuario: setupLojaUsuario, lojaSenha: setupLojaSenha }
          : {}),
      });
      if (!res.ok || !res.sessao) {
        setErro(res.error || 'Não foi possível concluir a configuração inicial.');
        return;
      }
      onSetupConcluido?.();
      onLoginServidorSucesso(res.sessao);
    } finally {
      setCarregando(false);
    }
  };

  const handleSubmitLoginNuvem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (segundosLockout > 0) return;
    setErro('');
    setCarregando(true);

    try {
      salvarLojaIdAtual(lojaIdInput);
      const res = await loginServidor({
        usuario: usuarioLogin,
        senha: senhaLogin,
        lojaId: lojaIdInput,
      });
      if (!res.ok || !res.sessao) {
        if (res.bloqueado && res.segundosRestantes) {
          setSegundosLockout(res.segundosRestantes);
        }
        setErro(res.error || 'Usuário ou senha incorretos.');
        return;
      }
      setSenhaLogin('');
      onLoginServidorSucesso(res.sessao);
    } finally {
      setCarregando(false);
    }
  };

  const handleSubmitLocal = async (e: React.FormEvent) => {
    e.preventDefault();
    setErro('');
    const escolhido = equipe.find((m) => m.id === operadorLocalId && m.ativo) || equipe[0];
    if (!escolhido) {
      setErro('Nenhum operador ativo encontrado.');
      return;
    }
    if (escolhido.senhaHash && escolhido.senhaSalt) {
      const ok = await verificarSenhaComHash(
        senhaLocal,
        escolhido.senhaHash,
        escolhido.senhaSalt
      );
      if (!ok) {
        setErro('Senha incorreta para este operador.');
        return;
      }
    }
    setSenhaLocal('');
    onLoginLocalSucesso(escolhido);
  };

  const operadorLocalSelecionado =
    equipe.find((m) => m.id === operadorLocalId && m.ativo) || equipe[0];

  return (
    <div className="min-h-screen bg-gradient-to-br from-slate-950 via-slate-900 to-sky-950 flex items-center justify-center p-4">
      <div className="w-full max-w-xl bg-white rounded-3xl shadow-2xl border border-slate-200 overflow-hidden">
        {/* Cabeçalho da Tela de Acesso */}
        <div className="bg-slate-900 px-6 py-5 text-white flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={`w-11 h-11 rounded-2xl flex items-center justify-center shrink-0 overflow-hidden ${
                logoBase64
                  ? 'bg-white p-1'
                  : 'bg-sky-500/20 border border-sky-400/30 text-sky-300'
              }`}
            >
              {logoBase64 ? (
                <img src={logoBase64} alt={nomeLoja} className="w-full h-full object-contain" />
              ) : (
                <Wrench size={20} />
              )}
            </div>
            <div className="min-w-0">
              <h1 className="font-black text-base sm:text-lg leading-tight truncate">
                {nomeLoja || 'TechOS — Assistência Técnica'}
              </h1>
              <p className="text-xs text-slate-300 flex items-center gap-1.5 mt-0.5">
                <ShieldCheck size={13} className="text-emerald-400 shrink-0" />
                <span>Acesso Protegido • Admin & Loja / Funcionário</span>
              </p>
            </div>
          </div>
        </div>

        <div className="p-6 space-y-5">
          {!servidorConfigurado ? (
            <form onSubmit={handleSubmitLocal} className="space-y-4">
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs">
                <b>Modo Local no PC:</b> servidor em nuvem não configurado neste ambiente. Escolha o
                operador para liberar o sistema:
              </div>

              <div className="space-y-2 max-h-60 overflow-y-auto">
                {equipe
                  .filter((m) => m.ativo)
                  .map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        setOperadorLocalId(m.id);
                        setSenhaLocal('');
                        setErro('');
                      }}
                      className={`w-full text-left p-3 rounded-xl border transition-all cursor-pointer flex items-center justify-between ${
                        operadorLocalSelecionado?.id === m.id
                          ? 'bg-sky-50 border-sky-500'
                          : 'bg-white border-slate-200 hover:bg-slate-50'
                      }`}
                    >
                      <div>
                        <div className="font-extrabold text-sm text-slate-900">{m.nome}</div>
                        <div className="text-xs text-slate-500">
                          {m.cargo} • @{m.usuario}
                        </div>
                      </div>
                      <span className="text-xs font-bold text-slate-500">
                        {m.senhaHash ? '🔒 Com senha' : '🔓 Acesso direto'}
                      </span>
                    </button>
                  ))}
              </div>

              {operadorLocalSelecionado?.senhaHash && (
                <div>
                  <label className="rotulo-campo">Senha do Operador</label>
                  <input
                    type="password"
                    className="input-modal"
                    value={senhaLocal}
                    onChange={(e) => setSenhaLocal(e.target.value)}
                    placeholder="Digite a senha"
                    required
                  />
                </div>
              )}

              {erro && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold">
                  {erro}
                </div>
              )}

              <button type="submit" className="btn-salvar w-full py-3 flex items-center justify-center gap-2">
                <UserCheck size={17} />
                <span>Entrar como {operadorLocalSelecionado?.nome || 'Operador'}</span>
              </button>
            </form>
          ) : precisaSetup ? (
            <form onSubmit={handleSubmitSetup} className="space-y-4">
              <div className="p-3.5 rounded-2xl bg-sky-50 border border-sky-200 text-sky-950 text-xs space-y-1">
                <div className="font-extrabold text-sm">
                  Primeiro Acesso — Crie os Acessos da Assistência
                </div>
                <p>
                  Configure o login do <b>Administrador (acesso total)</b> e já deixe pronto o{' '}
                  <b>Login da Loja / Funcionário</b> com acesso restrito apenas às vendas e serviços.
                </p>
              </div>

              {/* Bloco 1: Dono / Administrador */}
              <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50/70 space-y-3">
                <div className="flex items-center gap-2 font-extrabold text-sm text-slate-900">
                  <Crown size={16} className="text-amber-500" />
                  <span>1. Dono / Administrador (Acesso Total)</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="rotulo-campo">Nome da Loja / Assistência</label>
                    <input
                      className="input-modal"
                      value={setupNomeLoja}
                      onChange={(e) => setSetupNomeLoja(e.target.value)}
                      required
                    />
                  </div>
                  <div>
                    <label className="rotulo-campo">Nome do Administrador</label>
                    <input
                      className="input-modal"
                      value={setupAdminNome}
                      onChange={(e) => setSetupAdminNome(e.target.value)}
                      required
                    />
                  </div>
                  <div>
                    <label className="rotulo-campo">Usuário Admin (login)</label>
                    <input
                      className="input-modal font-mono text-xs"
                      value={setupAdminUsuario}
                      onChange={(e) => setSetupAdminUsuario(e.target.value)}
                      placeholder="admin"
                      required
                    />
                  </div>
                  <div>
                    <label className="rotulo-campo">Senha Admin (mín. 8 + letras e nº)</label>
                    <div className="relative">
                      <input
                        type={mostrarSetupAdminSenha ? 'text' : 'password'}
                        className="input-modal pr-9"
                        value={setupAdminSenha}
                        onChange={(e) => setSetupAdminSenha(e.target.value)}
                        placeholder="Ex.: Admin2026"
                        required
                      />
                      <button
                        type="button"
                        onClick={() => setMostrarSetupAdminSenha((v) => !v)}
                        className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                      >
                        {mostrarSetupAdminSenha ? <EyeOff size={15} /> : <Eye size={15} />}
                      </button>
                    </div>
                  </div>
                </div>
              </div>

              {/* Bloco 2: Login da Loja / Funcionário */}
              <div className="p-4 rounded-2xl border border-emerald-200 bg-emerald-50/50 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-extrabold text-sm text-emerald-950">
                    <Store size={16} className="text-emerald-600" />
                    <span>2. Login da Loja / Funcionário (Vendas & Serviços)</span>
                  </div>
                  <label className="inline-flex items-center gap-1.5 text-xs font-bold text-emerald-900 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={criarLojaNoSetup}
                      onChange={(e) => setCriarLojaNoSetup(e.target.checked)}
                    />
                    <span>Criar agora</span>
                  </label>
                </div>

                {criarLojaNoSetup && (
                  <>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <div>
                        <label className="rotulo-campo">Usuário da Loja (login)</label>
                        <input
                          className="input-modal font-mono text-xs"
                          value={setupLojaUsuario}
                          onChange={(e) => setSetupLojaUsuario(e.target.value)}
                          placeholder="loja"
                          required
                        />
                      </div>
                      <div>
                        <label className="rotulo-campo">Senha da Loja (mín. 8 + letras e nº)</label>
                        <div className="relative">
                          <input
                            type={mostrarSetupLojaSenha ? 'text' : 'password'}
                            className="input-modal pr-9"
                            value={setupLojaSenha}
                            onChange={(e) => setSetupLojaSenha(e.target.value)}
                            placeholder="Ex.: Loja2026"
                            required
                          />
                          <button
                            type="button"
                            onClick={() => setMostrarSetupLojaSenha((v) => !v)}
                            className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                          >
                            {mostrarSetupLojaSenha ? <EyeOff size={15} /> : <Eye size={15} />}
                          </button>
                        </div>
                      </div>
                    </div>
                    <p className="text-[11px] text-emerald-900 leading-relaxed">
                      <b>Liberado na Loja:</b> PDV Balcão, Ordens de Serviço, Orçamentos, Clientes e
                      Caixa/Turno. <b>Bloqueado:</b> faturamento/lucro, custos/margem, despesas,
                      relatórios, estorno, edição/exclusão de estoque, configurações e backup.
                    </p>
                  </>
                )}
              </div>

              {erro && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold">
                  {erro}
                </div>
              )}

              <button
                type="submit"
                disabled={carregando}
                className="btn-salvar w-full py-3 flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <ShieldCheck size={17} />
                <span>{carregando ? 'Salvando com PBKDF2...' : 'Criar Acessos e Entrar como Admin'}</span>
              </button>
            </form>
          ) : (
            <form onSubmit={handleSubmitLoginNuvem} className="space-y-4">
              {/* Seletor visual de perfil */}
              <div className="grid grid-cols-2 gap-2 p-1.5 rounded-2xl bg-slate-100 border border-slate-200">
                <button
                  type="button"
                  onClick={() => setPerfilVisual('loja')}
                  className={`py-2.5 px-3 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                    perfilVisual === 'loja'
                      ? 'bg-white text-emerald-700 shadow-sm border border-emerald-200'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Store size={15} />
                  <span>Loja / Funcionário</span>
                </button>
                <button
                  type="button"
                  onClick={() => setPerfilVisual('admin')}
                  className={`py-2.5 px-3 rounded-xl text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                    perfilVisual === 'admin'
                      ? 'bg-white text-sky-700 shadow-sm border border-sky-200'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  <Crown size={15} />
                  <span>Administrador</span>
                </button>
              </div>

              <div
                className={`p-3 rounded-xl border text-xs ${
                  perfilVisual === 'loja'
                    ? 'bg-emerald-50/70 border-emerald-200 text-emerald-950'
                    : 'bg-sky-50/70 border-sky-200 text-sky-950'
                }`}
              >
                {perfilVisual === 'loja' ? (
                  <span>
                    <b>Acesso da Loja:</b> vendas no PDV, ordens de serviço, orçamentos, clientes e
                    caixa. Custos, lucro, despesas, relatórios e configurações ficam ocultos.
                  </span>
                ) : (
                  <span>
                    <b>Acesso do Administrador:</b> controle completo do painel, relatórios, lucro,
                    despesas, estoque, senhas e configurações da assistência.
                  </span>
                )}
              </div>

              <div className="space-y-3">
                <div>
                  <label className="rotulo-campo flex items-center gap-1">
                    <KeyRound size={13} />
                    <span>Usuário ({perfilVisual === 'loja' ? 'ex.: loja' : 'ex.: admin'})</span>
                  </label>
                  <input
                    autoFocus
                    className="input-modal"
                    value={usuarioLogin}
                    onChange={(e) => setUsuarioLogin(e.target.value)}
                    placeholder={perfilVisual === 'loja' ? 'Usuário da Loja' : 'Usuário Admin'}
                    required
                  />
                </div>

                <div>
                  <label className="rotulo-campo flex items-center gap-1">
                    <Lock size={13} />
                    <span>Senha</span>
                  </label>
                  <div className="relative">
                    <input
                      type={mostrarSenhaLogin ? 'text' : 'password'}
                      className="input-modal pr-10"
                      value={senhaLogin}
                      onChange={(e) => setSenhaLogin(e.target.value)}
                      placeholder="Digite sua senha"
                      required
                    />
                    <button
                      type="button"
                      onClick={() => setMostrarSenhaLogin((v) => !v)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 cursor-pointer"
                    >
                      {mostrarSenhaLogin ? <EyeOff size={16} /> : <Eye size={16} />}
                    </button>
                  </div>
                </div>
              </div>

              {segundosLockout > 0 && (
                <div className="p-3 rounded-xl bg-amber-50 border border-amber-300 text-amber-900 text-xs font-extrabold">
                  ⏳ Acesso temporariamente bloqueado por segurança. Tente novamente em{' '}
                  {formatarCronometro(segundosLockout)}.
                </div>
              )}

              {erro && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold">
                  {erro}
                </div>
              )}

              <button
                type="submit"
                disabled={carregando || segundosLockout > 0}
                className="btn-salvar w-full py-3 flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <ShieldCheck size={17} />
                <span>{carregando ? 'Verificando credenciais...' : 'Entrar no Sistema'}</span>
              </button>

              <div className="pt-1 flex items-center justify-between text-[11px] text-slate-500">
                <button
                  type="button"
                  onClick={() => setMostrarTenant((v) => !v)}
                  className="hover:underline cursor-pointer"
                >
                  {mostrarTenant ? 'Ocultar ID da Loja' : `Loja: ${lojaIdInput} (alterar)`}
                </button>
                <span className="truncate max-w-[200px]" title={FIREBASE_DATABASE_ID}>
                  {FIREBASE_PROJECT_ID}
                </span>
              </div>

              {mostrarTenant && (
                <div>
                  <label className="rotulo-campo">ID da Loja (Tenant)</label>
                  <input
                    className="input-modal font-mono text-xs"
                    value={lojaIdInput}
                    onChange={(e) => setLojaIdInput(e.target.value)}
                    placeholder="loja-matriz"
                  />
                </div>
              )}
            </form>
          )}
        </div>
      </div>
    </div>
  );
};
