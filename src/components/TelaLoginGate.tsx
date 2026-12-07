import React, { useEffect, useState } from 'react';
import {
  Crown,
  Eye,
  EyeOff,
  RefreshCw,
  ShieldCheck,
  Store,
  Wrench,
} from 'lucide-react';
import { MembroEquipe } from '../types';
import {
  MAX_TENTATIVAS_LOGIN,
  avaliarForcaSenha,
  validarPoliticaSenha,
  verificarSenhaComHash,
} from '../utils/security';
import {
  SessaoServidor,
  checarStatusLockoutServidor,
  consultarStatusAuth,
  inicializarAdminNuvem,
  loginServidor,
  obterLojaIdAtual,
  redefinirSenhaRevogadaServidor,
  salvarLojaIdAtual,
} from '../lib/authClient';
import { FIREBASE_DATABASE_ID, FIREBASE_PROJECT_ID } from '../lib/firebase';

interface TelaLoginGateProps {
  equipe: MembroEquipe[];
  nomeLoja: string;
  logoBase64?: string;
  servidorConfigurado: boolean;
  precisaSetupInicial: boolean;
  erroConexaoServidor?: boolean;
  onRevalidarServidor?: () => Promise<void>;
  lojaSenhaRevogadaInicial?: boolean;
  lojaUsuarioRevogadoInicial?: string | null;
  avisoSessaoEncerrada?: string;
  onLimparAvisoSessaoEncerrada?: () => void;
  onLoginServidorSucesso: (sessao: SessaoServidor) => void;
  onLoginLocalSucesso: (membro: MembroEquipe) => void;
  onSetupConcluido?: () => void;
}

function BarraForcaSenha({ senha, temaEscuro }: { senha: string; temaEscuro?: boolean }) {
  if (!senha) return null;
  const res = avaliarForcaSenha(senha);
  return (
    <div style={{ marginTop: '6px' }}>
      <div style={{ display: 'flex', gap: '4px', marginBottom: '4px' }}>
        {[1, 2, 3, 4].map((step) => (
          <div
            key={step}
            style={{
              flex: 1,
              height: '4px',
              borderRadius: '999px',
              background:
                res.pontos >= step
                  ? res.cor
                  : temaEscuro
                    ? 'rgba(255,255,255,0.12)'
                    : '#e2e8f0',
              transition: 'background 0.2s ease',
            }}
          />
        ))}
      </div>
      <div
        style={{
          fontSize: '0.72rem',
          fontWeight: 700,
          color: res.cor,
        }}
      >
        Força da senha: {res.label}
      </div>
    </div>
  );
}

export const TelaLoginGate: React.FC<TelaLoginGateProps> = ({
  equipe,
  nomeLoja,
  logoBase64,
  servidorConfigurado,
  precisaSetupInicial,
  erroConexaoServidor = false,
  onRevalidarServidor,
  lojaSenhaRevogadaInicial = false,
  lojaUsuarioRevogadoInicial = null,
  avisoSessaoEncerrada = '',
  onLimparAvisoSessaoEncerrada,
  onLoginServidorSucesso,
  onLoginLocalSucesso,
  onSetupConcluido,
}) => {
  const [lojaIdInput, setLojaIdInput] = useState<string>(() => obterLojaIdAtual());
  const [mostrarTenant, setMostrarTenant] = useState(false);
  const [precisaSetup, setPrecisaSetup] = useState(precisaSetupInicial);
  const [verLoginDireto, setVerLoginDireto] = useState(false);
  const [perfilVisual, setPerfilVisual] = useState<'loja' | 'admin'>('loja');
  const [erroConexaoLocal, setErroConexaoLocal] = useState(erroConexaoServidor);

  // Redefinição de senha revogada da loja
  const [lojaSenhaRevogada, setLojaSenhaRevogada] = useState<boolean>(lojaSenhaRevogadaInicial);
  const [lojaUsuarioRevogado, setLojaUsuarioRevogado] = useState<string>(
    lojaUsuarioRevogadoInicial || ''
  );
  const [modoRedefinirRevogada, setModoRedefinirRevogada] = useState<boolean>(false);
  const [novaSenhaRevogada, setNovaSenhaRevogada] = useState('');
  const [confirmarSenhaRevogada, setConfirmarSenhaRevogada] = useState('');

  // Login diário na nuvem
  const [usuarioLogin, setUsuarioLogin] = useState('');
  const [senhaLogin, setSenhaLogin] = useState('');
  const [mostrarSenhaLogin, setMostrarSenhaLogin] = useState(false);

  // Primeiro acesso (Wizard Admin + Login da Loja opcional)
  const [setupNomeLoja, setSetupNomeLoja] = useState(nomeLoja || 'Minha Assistência Técnica');
  const [setupAdminNome, setSetupAdminNome] = useState('Administrador');
  const [setupAdminUsuario, setSetupAdminUsuario] = useState('admin');
  const [setupAdminSenha, setSetupAdminSenha] = useState('');
  const [setupAdminConfirmar, setSetupAdminConfirmar] = useState('');
  const [mostrarSetupAdminSenha, setMostrarSetupAdminSenha] = useState(false);

  const [criarLojaNoSetup, setCriarLojaNoSetup] = useState(true);
  const [setupLojaUsuario, setSetupLojaUsuario] = useState('loja');
  const [setupLojaSenha, setSetupLojaSenha] = useState('');
  const [setupLojaConfirmar, setSetupLojaConfirmar] = useState('');
  const [mostrarSetupLojaSenha, setMostrarSetupLojaSenha] = useState(false);

  // Lockout, reconexão e feedback
  const [carregando, setCarregando] = useState(false);
  const [reconectando, setReconectando] = useState(false);
  const [verificandoDesbloqueio, setVerificandoDesbloqueio] = useState(false);
  const [erro, setErro] = useState('');
  const [avisoDesbloqueio, setAvisoDesbloqueio] = useState('');
  const [segundosLockout, setSegundosLockout] = useState(0);
  const [tentativasFalhas, setTentativasFalhas] = useState(0);

  useEffect(() => {
    setPrecisaSetup(precisaSetupInicial);
  }, [precisaSetupInicial]);

  useEffect(() => {
    setErroConexaoLocal(erroConexaoServidor);
  }, [erroConexaoServidor]);

  useEffect(() => {
    setLojaSenhaRevogada(lojaSenhaRevogadaInicial);
    if (lojaUsuarioRevogadoInicial) {
      setLojaUsuarioRevogado(lojaUsuarioRevogadoInicial);
    }
  }, [lojaSenhaRevogadaInicial, lojaUsuarioRevogadoInicial]);

  useEffect(() => {
    if (segundosLockout <= 0) return;
    const t = window.setInterval(() => {
      setSegundosLockout((s) => {
        if (s <= 1) {
          setTentativasFalhas(0);
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => window.clearInterval(t);
  }, [segundosLockout]);

  useEffect(() => {
    let ativo = true;
    consultarStatusAuth(lojaIdInput)
      .then((res) => {
        if (!ativo) return;
        setErroConexaoLocal(Boolean(res.erroConexao));
        if (res.ok) {
          setPrecisaSetup(Boolean(res.precisaSetup));
          setLojaSenhaRevogada(Boolean(res.lojaSenhaRevogada));
          if (res.lojaUsuarioRevogado) {
            setLojaUsuarioRevogado(res.lojaUsuarioRevogado);
          }
        }
      })
      .catch(() => {});
    return () => {
      ativo = false;
    };
  }, [lojaIdInput]);

  const formatarCronometro = (segs: number) => {
    const min = Math.floor(segs / 60);
    const rem = segs % 60;
    return `${String(min).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  };

  const handleTentarReconectar = async () => {
    if (reconectando) return;
    setReconectando(true);
    setErro('');
    try {
      if (onRevalidarServidor) {
        await onRevalidarServidor();
      }
      const res = await consultarStatusAuth(lojaIdInput);
      setErroConexaoLocal(Boolean(res.erroConexao));
      if (res.ok && res.servidorConfigurado) {
        setPrecisaSetup(Boolean(res.precisaSetup));
        setLojaSenhaRevogada(Boolean(res.lojaSenhaRevogada));
        if (res.lojaUsuarioRevogado) {
          setLojaUsuarioRevogado(res.lojaUsuarioRevogado);
        }
        setAvisoDesbloqueio('✅ Conexão com o servidor em nuvem restabelecida!');
      } else {
        setErro('Ainda sem resposta do servidor em nuvem. Tente novamente em instantes.');
      }
    } finally {
      setReconectando(false);
    }
  };

  const handleVerificarDesbloqueio = async () => {
    if (verificandoDesbloqueio) return;
    setVerificandoDesbloqueio(true);
    setErro('');
    try {
      const res = await checarStatusLockoutServidor({
        usuario: usuarioLogin.trim(),
        lojaId: lojaIdInput,
      });
      if (res.ok && !res.bloqueado && Number(res.segundosRestantes || 0) <= 0) {
        setSegundosLockout(0);
        setTentativasFalhas(0);
        setAvisoDesbloqueio(
          '✅ Bloqueio liberado pelo Administrador! Você já pode digitar sua senha e entrar.'
        );
      } else if (res.segundosRestantes && res.segundosRestantes > 0) {
        setSegundosLockout(res.segundosRestantes);
        setErro(
          `Ainda bloqueado por segurança. Restam ${formatarCronometro(res.segundosRestantes)}.`
        );
      } else {
        setErro('Não foi possível confirmar a liberação agora. Tente novamente.');
      }
    } finally {
      setVerificandoDesbloqueio(false);
    }
  };

  const handleSubmitSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    setErro('');

    const polAdmin = validarPoliticaSenha(setupAdminSenha, setupAdminUsuario);
    if (!polAdmin.valido) {
      setErro(`Administrador: ${polAdmin.erro}`);
      return;
    }
    if (setupAdminSenha.trim() !== setupAdminConfirmar.trim()) {
      setErro('Administrador: a confirmação da senha não confere.');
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
      if (setupLojaSenha.trim() !== setupLojaConfirmar.trim()) {
        setErro('Login da Loja: a confirmação da senha não confere.');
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
      onLimparAvisoSessaoEncerrada?.();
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
    setAvisoDesbloqueio('');
    setCarregando(true);

    try {
      salvarLojaIdAtual(lojaIdInput);
      const res = await loginServidor({
        usuario: usuarioLogin,
        senha: senhaLogin,
        lojaId: lojaIdInput,
      });

      if (res.senhaRevogada) {
        setLojaSenhaRevogada(true);
        if (res.usuarioRevogado) {
          setLojaUsuarioRevogado(res.usuarioRevogado);
        }
        setModoRedefinirRevogada(true);
        setSenhaLogin('');
        setErro('');
        return;
      }

      if (res.ok && res.sessao) {
        setSenhaLogin('');
        setTentativasFalhas(0);
        setSegundosLockout(0);
        setErroConexaoLocal(false);
        onLimparAvisoSessaoEncerrada?.();
        onLoginServidorSucesso(res.sessao);
        return;
      }

      // Somente se o servidor estiver genuinamente indisponível (offline/dev sem env), valida senha criptografada local
      if (res.servidorConfigurado === false) {
        setErroConexaoLocal(true);
        const userNorm = usuarioLogin.trim().toLowerCase();
        const alvo = equipe.find(
          (m) =>
            m.ativo &&
            m.usuario.toLowerCase() === userNorm &&
            Boolean(m.senhaHash && m.senhaSalt)
        );
        if (alvo && alvo.senhaHash && alvo.senhaSalt) {
          const okLocal = await verificarSenhaComHash(senhaLogin, alvo.senhaHash, alvo.senhaSalt);
          if (okLocal) {
            setSenhaLogin('');
            setTentativasFalhas(0);
            onLimparAvisoSessaoEncerrada?.();
            onLoginLocalSucesso(alvo);
            return;
          }
        }
        setErro(
          '⚠️ Não foi possível validar no servidor em nuvem. Clique em "Tentar Reconectar" ou acesse pelo link oficial online.'
        );
        return;
      }

      if (typeof res.tentativas === 'number' && res.tentativas > 0) {
        setTentativasFalhas(res.tentativas);
      } else if (!res.erroConexao) {
        setTentativasFalhas((prev) => prev + 1);
      }
      if (res.bloqueado && res.segundosRestantes) {
        setSegundosLockout(res.segundosRestantes);
      }
      setErro(res.error || 'Usuário ou senha incorretos.');
    } finally {
      setCarregando(false);
    }
  };

  const handleSubmitRedefinirRevogada = async (e: React.FormEvent) => {
    e.preventDefault();
    setErro('');
    const alvoUser = lojaUsuarioRevogado || usuarioLogin.trim() || 'loja';
    const pol = validarPoliticaSenha(novaSenhaRevogada, alvoUser);
    if (!pol.valido) {
      setErro(pol.erro || 'Senha fora da política de segurança.');
      return;
    }
    if (novaSenhaRevogada.trim() !== confirmarSenhaRevogada.trim()) {
      setErro('A confirmação de senha não confere! Digite exatamente a mesma senha nos dois campos.');
      return;
    }

    setCarregando(true);
    try {
      salvarLojaIdAtual(lojaIdInput);
      const res = await redefinirSenhaRevogadaServidor({
        usuario: alvoUser,
        novaSenha: novaSenhaRevogada,
        lojaId: lojaIdInput,
      });
      if (!res.ok || !res.sessao) {
        setErro(res.error || 'Não foi possível cadastrar a nova senha da loja.');
        return;
      }
      setNovaSenhaRevogada('');
      setConfirmarSenhaRevogada('');
      setModoRedefinirRevogada(false);
      setLojaSenhaRevogada(false);
      onLimparAvisoSessaoEncerrada?.();
      onLoginServidorSucesso(res.sessao);
    } finally {
      setCarregando(false);
    }
  };

  const mostrarSetupWizard = precisaSetup && !verLoginDireto && !modoRedefinirRevogada;
  const isRevokedTheme = !mostrarSetupWizard && modoRedefinirRevogada;
  const isAdminTheme = !mostrarSetupWizard && !isRevokedTheme && perfilVisual === 'admin';
  const exibirAvisoConexao = erroConexaoLocal || !servidorConfigurado;

  const tituloCabecalho = mostrarSetupWizard
    ? 'Primeiro Acesso — Criar Login e Senha'
    : isRevokedTheme
      ? 'Cadastrar Nova Senha'
      : isAdminTheme
        ? 'Portal Admin — Gestão Total'
        : nomeLoja || 'TechOS — Assistência Técnica';

  const subtituloCabecalho = mostrarSetupWizard
    ? 'Cadastre a senha do Administrador e da Loja / Funcionário'
    : isRevokedTheme
      ? `${nomeLoja || 'Assistência'} • Redefinição liberada pelo Administrador`
      : isAdminTheme
        ? 'Acesso completo • Financeiro, Estoque & Segurança'
        : 'Acesso da Loja (Vendas & OS) • Identifique-se para continuar';

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        width: '100vw',
        height: '100vh',
        minHeight: '100dvh',
        background: isAdminTheme ? '#030508' : '#090d16',
        zIndex: 999999,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '20px',
        boxSizing: 'border-box',
        overflowY: 'auto',
      }}
    >
      {/* Background decorativo interno 100% opaco (formato original TelaLogin.tsx) */}
      <div
        style={{
          position: 'absolute',
          inset: 0,
          background: isAdminTheme
            ? 'radial-gradient(circle at 50% 20%, rgba(217, 119, 6, 0.18) 0%, #030508 75%)'
            : 'radial-gradient(circle at 50% 20%, #1e293b 0%, #090d16 80%)',
          pointerEvents: 'none',
        }}
      />

      <div
        style={{
          position: 'relative',
          background: isAdminTheme ? '#0b0f19' : '#ffffff',
          width: '100%',
          maxWidth: mostrarSetupWizard ? '520px' : '460px',
          borderRadius: '24px',
          boxShadow: isAdminTheme
            ? '0 25px 80px rgba(0, 0, 0, 0.9), 0 0 35px rgba(245, 158, 11, 0.18)'
            : '0 25px 70px rgba(0, 0, 0, 0.7)',
          border: isAdminTheme ? '2px solid #d97706' : '1px solid #334155',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          margin: 'auto',
        }}
      >
        {/* CABEÇALHO GRADIENTE CENTRALIZADO */}
        <div
          style={{
            background: isAdminTheme
              ? 'linear-gradient(135deg, #b45309 0%, #f59e0b 50%, #92400e 100%)'
              : isRevokedTheme
                ? 'linear-gradient(135deg, #7c3aed 0%, #5b21b6 100%)'
                : 'linear-gradient(135deg, #0284c7 0%, #0369a1 100%)',
            padding: mostrarSetupWizard ? '24px 26px 20px 26px' : '30px 26px 22px 26px',
            color: '#ffffff',
            textAlign: 'center',
          }}
        >
          <div
            style={{
              width: '72px',
              height: '72px',
              margin: '0 auto 12px auto',
              background: isAdminTheme
                ? 'rgba(0, 0, 0, 0.32)'
                : isRevokedTheme
                  ? 'rgba(255, 255, 255, 0.2)'
                  : '#ffffff',
              borderRadius: '20px',
              border: isAdminTheme
                ? '1.5px solid rgba(254, 243, 199, 0.5)'
                : '2px solid rgba(255, 255, 255, 0.55)',
              padding: isAdminTheme || isRevokedTheme || !logoBase64 ? 0 : '6px',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              fontSize: '2.1rem',
              overflow: 'hidden',
              boxShadow: '0 10px 24px rgba(0,0,0,0.22)',
              color: isAdminTheme || isRevokedTheme ? '#ffffff' : '#0284c7',
            }}
          >
            {isAdminTheme ? (
              '👑'
            ) : isRevokedTheme ? (
              '🔑'
            ) : logoBase64 ? (
              <img
                src={logoBase64}
                alt={nomeLoja}
                style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }}
              />
            ) : (
              <Wrench size={32} strokeWidth={2.2} />
            )}
          </div>
          <h1
            style={{
              fontSize: '1.42rem',
              fontWeight: 900,
              margin: 0,
              letterSpacing: '-0.02em',
              lineHeight: 1.2,
            }}
          >
            {tituloCabecalho}
          </h1>
          <p
            style={{
              fontSize: '0.84rem',
              margin: '6px 0 0 0',
              opacity: 0.94,
              fontWeight: 600,
            }}
          >
            {subtituloCabecalho}
          </p>
        </div>

        {/* CORPO */}
        <div style={{ padding: mostrarSetupWizard ? '22px 24px' : '26px 24px' }}>
          {mostrarSetupWizard ? (
            <form onSubmit={handleSubmitSetup} className="space-y-4">
              {/* Bloco 1: Dono / Administrador */}
              <div className="p-4 rounded-2xl border border-slate-200 bg-slate-50/80 space-y-3">
                <div className="flex items-center gap-2 font-extrabold text-sm text-slate-900">
                  <Crown size={16} className="text-amber-500" />
                  <span>1. Dono / Administrador (Acesso Total)</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  <div>
                    <label className="rotulo-campo">Nome da Assistência</label>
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
                      autoCapitalize="none"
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

                <div>
                  <label className="rotulo-campo">Confirmar Senha Admin</label>
                  <input
                    type={mostrarSetupAdminSenha ? 'text' : 'password'}
                    className="input-modal"
                    value={setupAdminConfirmar}
                    onChange={(e) => setSetupAdminConfirmar(e.target.value)}
                    placeholder="Repita exatamente a senha do Administrador"
                    required
                  />
                  <BarraForcaSenha senha={setupAdminSenha} />
                </div>
              </div>

              {/* Bloco 2: Login da Loja / Funcionário */}
              <div className="p-4 rounded-2xl border border-sky-200 bg-sky-50/50 space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 font-extrabold text-sm text-sky-950">
                    <Store size={16} className="text-sky-600" />
                    <span>2. Login da Loja / Funcionário</span>
                  </div>
                  <label className="inline-flex items-center gap-1.5 text-xs font-bold text-sky-900 cursor-pointer">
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
                          autoCapitalize="none"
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
                    <div>
                      <label className="rotulo-campo">Confirmar Senha da Loja</label>
                      <input
                        type={mostrarSetupLojaSenha ? 'text' : 'password'}
                        className="input-modal"
                        value={setupLojaConfirmar}
                        onChange={(e) => setSetupLojaConfirmar(e.target.value)}
                        placeholder="Repita a senha da Loja"
                        required
                      />
                      <BarraForcaSenha senha={setupLojaSenha} />
                    </div>
                    <p className="text-[11px] text-sky-950 leading-relaxed">
                      <b>Funcionário faz vendas e serviços:</b> PDV Balcão, OS, Orçamentos, Clientes
                      e Caixa. <b>Sem acesso a:</b> lucro, custos, despesas, relatórios e
                      configurações.
                    </p>
                  </>
                )}
              </div>

              {erro && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-bold">
                  ⚠️ {erro}
                </div>
              )}

              <button
                type="submit"
                disabled={carregando}
                style={{
                  background: 'linear-gradient(135deg, #0284c7 0%, #0369a1 100%)',
                  color: '#ffffff',
                  border: 'none',
                  padding: '14px',
                  borderRadius: '12px',
                  fontWeight: 800,
                  fontSize: '0.96rem',
                  cursor: carregando ? 'wait' : 'pointer',
                  boxShadow: '0 6px 18px rgba(2, 132, 199, 0.35)',
                  width: '100%',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                }}
              >
                <ShieldCheck size={18} />
                <span>{carregando ? 'Salvando com PBKDF2...' : 'Criar Acessos e Entrar'}</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setErro('');
                  setVerLoginDireto(true);
                }}
                style={{
                  width: '100%',
                  background: 'transparent',
                  border: 'none',
                  color: '#0369a1',
                  fontSize: '0.82rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  textAlign: 'center',
                  paddingTop: '2px',
                }}
              >
                Já cadastrei meu login e senha → Ir para o Login
              </button>
            </form>
          ) : modoRedefinirRevogada ? (
            <form
              onSubmit={handleSubmitRedefinirRevogada}
              style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}
            >
              <div
                style={{
                  background: '#f5f3ff',
                  border: '1px solid #ddd6fe',
                  borderRadius: '12px',
                  padding: '12px 14px',
                  fontSize: '0.82rem',
                  color: '#4c1d95',
                  lineHeight: 1.45,
                  fontWeight: 600,
                }}
              >
                🔐 A senha da conta{' '}
                <b>@{lojaUsuarioRevogado || usuarioLogin.trim() || 'loja'}</b> foi revogada pelo
                Administrador para recuperação de acesso. Cadastre abaixo sua <b>Nova Senha</b>{' '}
                (mínimo 8 caracteres com letras e números).
              </div>

              <div>
                <label
                  style={{
                    display: 'block',
                    fontSize: '0.85rem',
                    fontWeight: 700,
                    color: '#1e293b',
                    marginBottom: '6px',
                  }}
                >
                  🔑 Nova Senha (mínimo 8 caracteres)
                </label>
                <input
                  type={mostrarSenhaLogin ? 'text' : 'password'}
                  autoComplete="new-password"
                  placeholder="Digite a nova senha da loja (ex.: Loja2026)"
                  value={novaSenhaRevogada}
                  onChange={(e) => setNovaSenhaRevogada(e.target.value)}
                  minLength={8}
                  required
                  style={{
                    width: '100%',
                    padding: '13px 15px',
                    borderRadius: '12px',
                    border: '1.5px solid #cbd5e1',
                    fontSize: '0.96rem',
                    boxSizing: 'border-box',
                    background: '#f8fafc',
                    color: '#0f172a',
                  }}
                />
                <BarraForcaSenha senha={novaSenhaRevogada} />
              </div>

              <div>
                <label
                  style={{
                    display: 'block',
                    fontSize: '0.85rem',
                    fontWeight: 700,
                    color: '#1e293b',
                    marginBottom: '6px',
                  }}
                >
                  ✅ Confirmar Nova Senha
                </label>
                <input
                  type={mostrarSenhaLogin ? 'text' : 'password'}
                  autoComplete="new-password"
                  placeholder="Repita exatamente a nova senha"
                  value={confirmarSenhaRevogada}
                  onChange={(e) => setConfirmarSenhaRevogada(e.target.value)}
                  minLength={8}
                  required
                  style={{
                    width: '100%',
                    padding: '13px 15px',
                    borderRadius: '12px',
                    border: '1.5px solid #cbd5e1',
                    fontSize: '0.96rem',
                    boxSizing: 'border-box',
                    background: '#f8fafc',
                    color: '#0f172a',
                  }}
                />
              </div>

              <label
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  fontSize: '0.8rem',
                  color: '#475569',
                  cursor: 'pointer',
                }}
              >
                <input
                  type="checkbox"
                  checked={mostrarSenhaLogin}
                  onChange={(e) => setMostrarSenhaLogin(e.target.checked)}
                />
                Mostrar senhas digitadas
              </label>

              {erro && (
                <div
                  style={{
                    background: '#fef2f2',
                    border: '1px solid #fecaca',
                    color: '#dc2626',
                    padding: '11px 14px',
                    borderRadius: '10px',
                    fontSize: '0.85rem',
                    fontWeight: 700,
                  }}
                >
                  ⚠️ {erro}
                </div>
              )}

              <button
                type="submit"
                disabled={carregando}
                style={{
                  background: 'linear-gradient(135deg, #7c3aed 0%, #5b21b6 100%)',
                  color: '#ffffff',
                  border: 'none',
                  padding: '14px',
                  borderRadius: '12px',
                  fontWeight: 800,
                  fontSize: '1rem',
                  cursor: carregando ? 'wait' : 'pointer',
                  boxShadow: '0 6px 18px rgba(124, 58, 237, 0.35)',
                }}
              >
                {carregando ? 'Salvando com PBKDF2...' : '💾 Salvar Nova Senha e Entrar'}
              </button>

              <button
                type="button"
                onClick={() => {
                  setModoRedefinirRevogada(false);
                  setErro('');
                }}
                style={{
                  background: 'transparent',
                  border: 'none',
                  color: '#475569',
                  fontSize: '0.8rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                }}
              >
                ← Voltar para a tela de login
              </button>
            </form>
          ) : (
            <form
              onSubmit={handleSubmitLoginNuvem}
              style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}
            >
              {/* Seletor discreto Loja vs Portal Administrador */}
              <div
                style={{
                  display: 'grid',
                  gridTemplateColumns: '1fr 1fr',
                  gap: '6px',
                  padding: '4px',
                  borderRadius: '12px',
                  background: isAdminTheme ? '#161f30' : '#f1f5f9',
                  border: isAdminTheme ? '1px solid #475569' : '1px solid #e2e8f0',
                }}
              >
                <button
                  type="button"
                  onClick={() => {
                    setPerfilVisual('loja');
                    setErro('');
                  }}
                  style={{
                    padding: '9px 10px',
                    borderRadius: '9px',
                    border: 'none',
                    fontSize: '0.78rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '6px',
                    background: !isAdminTheme ? '#ffffff' : 'transparent',
                    color: !isAdminTheme ? '#0369a1' : '#94a3b8',
                    boxShadow: !isAdminTheme ? '0 1px 4px rgba(0,0,0,0.08)' : 'none',
                  }}
                >
                  <Store size={14} />
                  <span>Loja / Funcionário</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setPerfilVisual('admin');
                    setErro('');
                  }}
                  style={{
                    padding: '9px 10px',
                    borderRadius: '9px',
                    border: 'none',
                    fontSize: '0.78rem',
                    fontWeight: 800,
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '6px',
                    background: isAdminTheme ? '#b45309' : 'transparent',
                    color: isAdminTheme ? '#ffffff' : '#64748b',
                    boxShadow: isAdminTheme ? '0 1px 6px rgba(217,119,6,0.35)' : 'none',
                  }}
                >
                  <Crown size={14} />
                  <span>Portal Admin</span>
                </button>
              </div>

              {/* Aviso de conexão quando servidor em nuvem oscilar (sem nunca remover login/senha) */}
              {exibirAvisoConexao && (
                <div
                  style={{
                    background: '#fffbeb',
                    border: '1px solid #fcd34d',
                    borderRadius: '12px',
                    padding: '11px 13px',
                    color: '#92400e',
                    fontSize: '0.8rem',
                    fontWeight: 700,
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '8px',
                  }}
                >
                  <span>⚠️ Sem resposta do servidor em nuvem no momento.</span>
                  <button
                    type="button"
                    onClick={() => void handleTentarReconectar()}
                    disabled={reconectando}
                    style={{
                      background: '#ffffff',
                      border: '1px solid #f59e0b',
                      color: '#92400e',
                      borderRadius: '8px',
                      padding: '5px 10px',
                      fontSize: '0.75rem',
                      fontWeight: 800,
                      cursor: reconectando ? 'wait' : 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '5px',
                    }}
                  >
                    <RefreshCw size={12} className={reconectando ? 'animate-spin' : ''} />
                    <span>{reconectando ? 'Reconectando...' : '🔄 Tentar Reconectar'}</span>
                  </button>
                </div>
              )}

              {/* Atalho para primeiro acesso quando ainda não há admin criado na nuvem */}
              {precisaSetup && (
                <div
                  style={{
                    background: '#f0f9ff',
                    border: '1px solid #bae6fd',
                    borderRadius: '12px',
                    padding: '11px 13px',
                    color: '#0c4a6e',
                    fontSize: '0.8rem',
                    fontWeight: 700,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '6px',
                  }}
                >
                  <span>🆕 Primeiro acesso: nenhuma senha cadastrada ainda na nuvem.</span>
                  <button
                    type="button"
                    onClick={() => {
                      setErro('');
                      setVerLoginDireto(false);
                    }}
                    style={{
                      background: 'linear-gradient(135deg, #0284c7 0%, #0369a1 100%)',
                      color: '#ffffff',
                      border: 'none',
                      borderRadius: '8px',
                      padding: '8px 12px',
                      fontSize: '0.78rem',
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    Criar Login e Senha (Admin &amp; Loja) Agora
                  </button>
                </div>
              )}

              {/* Aviso quando senha da loja estiver revogada pelo Admin */}
              {lojaSenhaRevogada && !isAdminTheme && (
                <div
                  style={{
                    background: '#f5f3ff',
                    border: '1.5px solid #c4b5fd',
                    borderRadius: '12px',
                    padding: '12px 14px',
                    color: '#4c1d95',
                    fontSize: '0.82rem',
                    fontWeight: 700,
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '8px',
                  }}
                >
                  <span>
                    🔑 A senha da Loja (<b>@{lojaUsuarioRevogado || 'loja'}</b>) foi liberada pelo
                    Administrador para cadastrar uma nova senha.
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      setErro('');
                      setModoRedefinirRevogada(true);
                    }}
                    style={{
                      background: 'linear-gradient(135deg, #7c3aed 0%, #5b21b6 100%)',
                      color: '#ffffff',
                      border: 'none',
                      borderRadius: '9px',
                      padding: '8px 12px',
                      fontSize: '0.8rem',
                      fontWeight: 800,
                      cursor: 'pointer',
                    }}
                  >
                    Cadastrar Nova Senha Agora →
                  </button>
                </div>
              )}

              {/* Banner de Lockout (5 tentativas / 15 min) + Botão Verificar Liberação */}
              {segundosLockout > 0 && (
                <div
                  style={{
                    background: '#fef2f2',
                    border: '1.5px solid #ef4444',
                    borderRadius: '14px',
                    padding: '16px',
                    textAlign: 'center',
                    color: '#991b1b',
                    display: 'flex',
                    flexDirection: 'column',
                    alignItems: 'center',
                    gap: '8px',
                  }}
                >
                  <div style={{ fontSize: '1.7rem' }}>🔒</div>
                  <div
                    style={{
                      fontWeight: 800,
                      fontSize: '0.88rem',
                      color: '#b91c1c',
                      lineHeight: 1.45,
                    }}
                  >
                    ⚠️ Acesso bloqueado por segurança! Limite de {MAX_TENTATIVAS_LOGIN} tentativas
                    excedido. Aguarde 15 min ou peça ao Administrador para desbloquear em
                    Configurações → Segurança.
                  </div>
                  <div
                    style={{
                      fontSize: '1.3rem',
                      fontWeight: 900,
                      color: '#dc2626',
                      fontFamily: 'monospace',
                      background: '#ffffff',
                      padding: '6px 16px',
                      borderRadius: '8px',
                      border: '1px solid #fca5a5',
                      letterSpacing: '2px',
                    }}
                  >
                    ⏱️ {formatarCronometro(segundosLockout)}
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleVerificarDesbloqueio()}
                    disabled={verificandoDesbloqueio}
                    style={{
                      marginTop: '4px',
                      background: '#ffffff',
                      color: '#0369a1',
                      border: '1px solid #bae6fd',
                      borderRadius: '8px',
                      padding: '7px 14px',
                      fontSize: '0.78rem',
                      fontWeight: 800,
                      cursor: verificandoDesbloqueio ? 'wait' : 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '6px',
                    }}
                  >
                    <RefreshCw
                      size={13}
                      className={verificandoDesbloqueio ? 'animate-spin' : ''}
                    />
                    <span>
                      {verificandoDesbloqueio
                        ? 'Verificando...'
                        : '🔄 Verificar se já foi liberado'}
                    </span>
                  </button>
                </div>
              )}

              {avisoDesbloqueio && segundosLockout <= 0 && (
                <div
                  style={{
                    background: '#f0fdf4',
                    border: '1px solid #86efac',
                    color: '#166534',
                    padding: '10px 12px',
                    borderRadius: '10px',
                    fontSize: '0.84rem',
                    fontWeight: 700,
                    lineHeight: 1.4,
                  }}
                >
                  {avisoDesbloqueio}
                </div>
              )}

              {avisoSessaoEncerrada && segundosLockout <= 0 && (
                <div
                  style={{
                    background: '#fffbeb',
                    border: '1px solid #fcd34d',
                    color: '#92400e',
                    padding: '11px 13px',
                    borderRadius: '10px',
                    fontSize: '0.84rem',
                    fontWeight: 700,
                    lineHeight: 1.45,
                  }}
                >
                  ⚠️ {avisoSessaoEncerrada}
                </div>
              )}

              {/* CAMPO: LOGIN / USUÁRIO */}
              <div>
                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    marginBottom: '8px',
                  }}
                >
                  <label
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '6px',
                      fontSize: '0.88rem',
                      fontWeight: 700,
                      color: isAdminTheme ? '#fef3c7' : '#1e293b',
                      margin: 0,
                    }}
                  >
                    <span>👤</span>
                    <span>
                      {isAdminTheme ? 'Login do Administrador' : 'Usuário ou Login da Loja'}
                    </span>
                  </label>
                  {tentativasFalhas > 0 && segundosLockout <= 0 && (
                    <span
                      style={{
                        fontSize: '0.78rem',
                        color: isAdminTheme ? '#fca5a5' : '#dc2626',
                        fontWeight: 700,
                      }}
                    >
                      Tentativa {Math.min(tentativasFalhas, MAX_TENTATIVAS_LOGIN)} de{' '}
                      {MAX_TENTATIVAS_LOGIN}
                    </span>
                  )}
                </div>
                <input
                  type="text"
                  name="username_login_input"
                  autoComplete="off"
                  autoCapitalize="none"
                  autoFocus
                  placeholder={isAdminTheme ? 'Ex.: admin' : 'Ex.: loja'}
                  value={usuarioLogin}
                  onChange={(e) => {
                    setUsuarioLogin(e.target.value);
                    if (avisoDesbloqueio) setAvisoDesbloqueio('');
                    onLimparAvisoSessaoEncerrada?.();
                  }}
                  style={{
                    width: '100%',
                    padding: '14px 16px',
                    borderRadius: '12px',
                    border: isAdminTheme ? '1.5px solid #b45309' : '1.5px solid #cbd5e1',
                    fontSize: '1rem',
                    boxSizing: 'border-box',
                    outline: 'none',
                    color: isAdminTheme ? '#ffffff' : '#0f172a',
                    background: isAdminTheme ? '#161f30' : '#f8fafc',
                  }}
                  required
                />
              </div>

              {/* CAMPO: SENHA */}
              <div>
                <label
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    fontSize: '0.88rem',
                    fontWeight: 700,
                    color: isAdminTheme ? '#fef3c7' : '#1e293b',
                    marginBottom: '8px',
                  }}
                >
                  <span>🔑</span>
                  <span>{isAdminTheme ? 'Senha do Administrador' : 'Senha de Acesso'}</span>
                </label>
                <div style={{ position: 'relative' }}>
                  <input
                    type={mostrarSenhaLogin ? 'text' : 'password'}
                    name="password_login_input"
                    autoComplete="new-password"
                    placeholder="Digite sua senha"
                    value={senhaLogin}
                    onChange={(e) => {
                      setSenhaLogin(e.target.value);
                      if (avisoDesbloqueio) setAvisoDesbloqueio('');
                      onLimparAvisoSessaoEncerrada?.();
                    }}
                    style={{
                      width: '100%',
                      padding: '14px 48px 14px 16px',
                      borderRadius: '12px',
                      border: isAdminTheme ? '1.5px solid #b45309' : '1.5px solid #cbd5e1',
                      fontSize: '1rem',
                      boxSizing: 'border-box',
                      outline: 'none',
                      color: isAdminTheme ? '#ffffff' : '#0f172a',
                      background: isAdminTheme ? '#161f30' : '#f8fafc',
                    }}
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setMostrarSenhaLogin((v) => !v)}
                    disabled={segundosLockout > 0}
                    style={{
                      position: 'absolute',
                      right: '12px',
                      top: '50%',
                      transform: 'translateY(-50%)',
                      background: 'transparent',
                      border: 'none',
                      cursor: segundosLockout > 0 ? 'not-allowed' : 'pointer',
                      color: isAdminTheme ? '#fbbf24' : '#64748b',
                      padding: '6px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                    title={mostrarSenhaLogin ? 'Ocultar senha' : 'Ver senha'}
                  >
                    {mostrarSenhaLogin ? <EyeOff size={18} /> : <Eye size={18} />}
                  </button>
                </div>
              </div>

              {/* ERRO */}
              {erro && segundosLockout <= 0 && (
                <div
                  style={{
                    background: '#fef2f2',
                    border: '1px solid #fecaca',
                    color: '#dc2626',
                    padding: '12px 14px',
                    borderRadius: '10px',
                    fontSize: '0.86rem',
                    lineHeight: 1.45,
                    fontWeight: 700,
                  }}
                >
                  {erro.startsWith('⚠️') ? erro : `⚠️ ${erro}`}
                </div>
              )}

              {/* BOTÃO DE ENTRADA */}
              <button
                type="submit"
                disabled={carregando || segundosLockout > 0}
                style={{
                  background:
                    segundosLockout > 0
                      ? '#94a3b8'
                      : isAdminTheme
                        ? 'linear-gradient(135deg, #d97706 0%, #b45309 100%)'
                        : 'linear-gradient(135deg, #0284c7 0%, #0369a1 100%)',
                  color: '#ffffff',
                  border: isAdminTheme ? '1px solid #fbbf24' : 'none',
                  padding: '15px',
                  borderRadius: '12px',
                  fontWeight: 800,
                  fontSize: '1.02rem',
                  cursor:
                    segundosLockout > 0
                      ? 'not-allowed'
                      : carregando
                        ? 'wait'
                        : 'pointer',
                  boxShadow:
                    segundosLockout > 0
                      ? 'none'
                      : isAdminTheme
                        ? '0 6px 20px rgba(217, 119, 6, 0.45)'
                        : '0 6px 18px rgba(2, 132, 199, 0.4)',
                  marginTop: '4px',
                }}
              >
                {segundosLockout > 0
                  ? `🔒 Bloqueado (${formatarCronometro(segundosLockout)})`
                  : carregando
                    ? 'Validando Segurança...'
                    : isAdminTheme
                      ? '👑 Entrar como Administrador'
                      : 'Entrar no Sistema'}
              </button>

              {/* Rodapé discreto para alternar ID da Loja se necessário */}
              <div
                style={{
                  paddingTop: '4px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  fontSize: '11px',
                  color: isAdminTheme ? '#94a3b8' : '#64748b',
                }}
              >
                <button
                  type="button"
                  onClick={() => setMostrarTenant((v) => !v)}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    color: 'inherit',
                    cursor: 'pointer',
                    padding: 0,
                    textDecoration: 'underline',
                  }}
                >
                  {mostrarTenant ? 'Ocultar ID da Loja' : `⚙️ ID da Loja: ${lojaIdInput}`}
                </button>
                <span title={FIREBASE_DATABASE_ID}>🔒 Nuvem {FIREBASE_PROJECT_ID.slice(0, 14)}</span>
              </div>

              {mostrarTenant && (
                <div>
                  <label
                    style={{
                      display: 'block',
                      fontSize: '0.75rem',
                      fontWeight: 700,
                      color: isAdminTheme ? '#fef3c7' : '#334155',
                      marginBottom: '4px',
                    }}
                  >
                    ID da Loja (Tenant)
                  </label>
                  <input
                    value={lojaIdInput}
                    onChange={(e) => setLojaIdInput(e.target.value)}
                    placeholder="loja-matriz"
                    style={{
                      width: '100%',
                      padding: '10px 12px',
                      borderRadius: '10px',
                      border: isAdminTheme ? '1px solid #b45309' : '1px solid #cbd5e1',
                      fontSize: '0.82rem',
                      fontFamily: 'monospace',
                      boxSizing: 'border-box',
                      background: isAdminTheme ? '#161f30' : '#f8fafc',
                      color: isAdminTheme ? '#ffffff' : '#0f172a',
                    }}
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
