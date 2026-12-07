import React, { useEffect, useState } from 'react';
import {
  Cloud,
  CloudOff,
  KeyRound,
  Lock,
  LogOut,
  RefreshCw,
  ShieldCheck,
  UserCheck,
  Users,
} from 'lucide-react';
import { MembroEquipe } from '../types';
import { obterDescricaoDispositivo, validarPoliticaSenha, verificarSenhaComHash } from '../utils/security';
import {
  SessaoServidor,
  consultarStatusAuth,
  deslogarCloudSeguro,
  inicializarAdminNuvem,
  isAmbienteProducaoWeb,
  loginServidor,
  obterLojaIdAtual,
} from '../lib/authClient';
import { FIREBASE_DATABASE_ID, FIREBASE_PROJECT_ID } from '../lib/firebase';
import { useVoltarHierarquico } from '../hooks/useVoltarHierarquico';

interface TelaLoginModalProps {
  visivel: boolean;
  equipe: MembroEquipe[];
  membroAtual: MembroEquipe;
  nomeLoja?: string;
  sessaoNuvem?: SessaoServidor | null;
  servidorConfigurado?: boolean;
  onFechar: () => void;
  onTrocarMembro: (membro: MembroEquipe) => void;
  onSessaoNuvemAlterada?: (sessao: SessaoServidor | null) => void;
  onSincronizarAgora?: () => Promise<void>;
}

export const TelaLoginModal: React.FC<TelaLoginModalProps> = ({
  visivel,
  equipe,
  membroAtual,
  nomeLoja = 'Minha Assistência Técnica',
  sessaoNuvem = null,
  servidorConfigurado: servidorConfigProp,
  onFechar,
  onTrocarMembro,
  onSessaoNuvemAlterada,
  onSincronizarAgora,
}) => {
  const [abaModal, setAbaModal] = useState<'operadores' | 'nuvem'>(
    sessaoNuvem || servidorConfigProp ? 'nuvem' : 'operadores'
  );
  const [selecionadoId, setSelecionadoId] = useState<string>(membroAtual.id);
  const [senha, setSenha] = useState('');
  const [erro, setErro] = useState('');

  // Estado Nuvem (/api/auth + Firebase)
  const [lojaIdInput, setLojaIdInput] = useState<string>(() => obterLojaIdAtual());
  const [servidorConfigurado, setServidorConfigurado] = useState<boolean>(true);
  const [precisaSetup, setPrecisaSetup] = useState<boolean>(false);
  const [modoSetup, setModoSetup] = useState<boolean>(false);
  const [nomeAdminSetup, setNomeAdminSetup] = useState<string>(membroAtual.nome || 'Administrador');
  const [usuarioNuvem, setUsuarioNuvem] = useState<string>('');
  const [senhaNuvem, setSenhaNuvem] = useState<string>('');
  const [carregandoNuvem, setCarregandoNuvem] = useState<boolean>(false);
  const [erroNuvem, setErroNuvem] = useState<string>('');
  const [msgSucessoNuvem, setMsgSucessoNuvem] = useState<string>('');

  useVoltarHierarquico(visivel, onFechar);

  useEffect(() => {
    if (!visivel) return;
    let ativo = true;
    setErro('');
    setErroNuvem('');
    setMsgSucessoNuvem('');

    consultarStatusAuth(lojaIdInput)
      .then((res) => {
        if (!ativo) return;
        setServidorConfigurado(Boolean(res.servidorConfigurado));
        setPrecisaSetup(Boolean(res.precisaSetup));
        if (res.precisaSetup) setModoSetup(true);
      })
      .catch(() => {
        if (ativo) setServidorConfigurado(false);
      });

    return () => {
      ativo = false;
    };
  }, [visivel, lojaIdInput]);

  if (!visivel) return null;

  const membroEscolhido = equipe.find((m) => m.id === selecionadoId) || membroAtual;

  const handleConfirmarLocal = async (e: React.FormEvent) => {
    e.preventDefault();
    setErro('');
    if (membroEscolhido.senhaHash && membroEscolhido.senhaSalt) {
      const ok = await verificarSenhaComHash(
        senha,
        membroEscolhido.senhaHash,
        membroEscolhido.senhaSalt
      );
      if (!ok) {
        setErro('Senha incorreta para este operador.');
        return;
      }
    }
    onTrocarMembro(membroEscolhido);
    setSenha('');
    onFechar();
  };

  const handleLoginNuvem = async (e: React.FormEvent) => {
    e.preventDefault();
    setErroNuvem('');
    setMsgSucessoNuvem('');
    setCarregandoNuvem(true);

    try {
      if (modoSetup) {
        const pol = validarPoliticaSenha(senhaNuvem, usuarioNuvem);
        if (!pol.valido) {
          setErroNuvem(pol.erro || 'Senha inválida.');
          return;
        }
        const res = await inicializarAdminNuvem({
          nome: nomeAdminSetup.trim() || 'Administrador',
          usuario: usuarioNuvem,
          senha: senhaNuvem,
          lojaId: lojaIdInput,
          lojaNome: nomeLoja,
        });
        if (!res.ok || !res.sessao) {
          setErroNuvem(res.error || 'Não foi possível criar o administrador na nuvem.');
          return;
        }
        onSessaoNuvemAlterada?.(res.sessao);
        setMsgSucessoNuvem('Administrador inicializado e conectado ao Firestore!');
        setSenhaNuvem('');
        setModoSetup(false);
        setPrecisaSetup(false);
      } else {
        const res = await loginServidor({
          usuario: usuarioNuvem,
          senha: senhaNuvem,
          lojaId: lojaIdInput,
        });
        if (!res.ok || !res.sessao) {
          setErroNuvem(res.error || 'Falha na autenticação com o servidor.');
          return;
        }
        onSessaoNuvemAlterada?.(res.sessao);
        setMsgSucessoNuvem('Sessão segura conectada ao Firebase Cloud Firestore!');
        setSenhaNuvem('');
      }
    } finally {
      setCarregandoNuvem(false);
    }
  };

  const handleLogoutNuvem = async () => {
    setCarregandoNuvem(true);
    try {
      await deslogarCloudSeguro('Sessão encerrada pelo menu da conta.');
      onSessaoNuvemAlterada?.(null);
      onFechar();
    } finally {
      setCarregandoNuvem(false);
    }
  };

  const modoNuvemObrigatorio = Boolean(
    servidorConfigProp || servidorConfigurado || sessaoNuvem || isAmbienteProducaoWeb()
  );
  const abaEfetiva = modoNuvemObrigatorio ? 'nuvem' : abaModal;

  return (
    <div className="modal-overlay">
      <div className="modal-card modal-compacto space-y-4">
        <div className="cabecalho-modal">
          <div className="flex items-center gap-2">
            <Users size={18} className="text-sky-600" />
            <h3>{modoNuvemObrigatorio ? 'Sessão & Conta Conectada' : 'Operadores & Autenticação Segura'}</h3>
          </div>
          <button type="button" onClick={onFechar} className="btn-fechar-modal">
            ✕
          </button>
        </div>

        {/* Alternador entre Operador Local e Sessão Cloud apenas quando não há servidor ativo */}
        {!modoNuvemObrigatorio && (
          <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-xl border border-slate-200">
            <button
              type="button"
              onClick={() => setAbaModal('operadores')}
              className={`py-2 px-3 rounded-lg text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                abaEfetiva === 'operadores'
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Users size={14} />
              <span>Operadores Locais</span>
            </button>
            <button
              type="button"
              onClick={() => setAbaModal('nuvem')}
              className={`py-2 px-3 rounded-lg text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                abaEfetiva === 'nuvem'
                  ? 'bg-white text-sky-700 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              <Cloud size={14} />
              <span>Firebase Nuvem</span>
              {sessaoNuvem && <span className="w-2 h-2 rounded-full bg-emerald-500" />}
            </button>
          </div>
        )}

        {abaEfetiva === 'operadores' ? (
          <form onSubmit={handleConfirmarLocal} className="space-y-3">
            <div className="space-y-1.5 max-h-56 overflow-y-auto">
              {equipe
                .filter((m) => m.ativo)
                .map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => {
                      setSelecionadoId(m.id);
                      setSenha('');
                      setErro('');
                    }}
                    className={`w-full text-left p-3 rounded-xl border transition-all cursor-pointer flex items-center justify-between ${
                      selecionadoId === m.id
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

            {membroEscolhido.senhaHash && (
              <div>
                <label className="rotulo-campo flex items-center gap-1">
                  <Lock size={13} />
                  <span>Senha de {membroEscolhido.nome}</span>
                </label>
                <input
                  type="password"
                  autoFocus
                  className="input-modal"
                  value={senha}
                  onChange={(e) => setSenha(e.target.value)}
                  placeholder="Digite a senha do operador"
                />
              </div>
            )}

            {erro && (
              <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs font-bold">
                {erro}
              </div>
            )}

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-200">
              <button type="button" onClick={onFechar} className="btn-cancelar-modal">
                Cancelar
              </button>
              <button type="submit" className="btn-salvar flex items-center gap-1.5">
                <UserCheck size={16} />
                <span>Entrar como {membroEscolhido.nome}</span>
              </button>
            </div>
          </form>
        ) : (
          <div className="space-y-3">
            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
              <div className="font-extrabold text-slate-800 flex items-center gap-1.5">
                <ShieldCheck size={15} className="text-sky-600" />
                <span>
                  Projeto: <code>{FIREBASE_PROJECT_ID}</code>
                </span>
              </div>
              <div className="text-[11px] text-slate-600 break-all">
                Banco Firestore: <code>{FIREBASE_DATABASE_ID}</code>
              </div>
            </div>

            {!servidorConfigurado && (
              <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs space-y-1">
                <div className="font-extrabold flex items-center gap-1.5">
                  <CloudOff size={15} />
                  <span>Servidor de autenticação aguardando credencial Firebase Admin</span>
                </div>
                <p>
                  Configure <code>FIREBASE_SERVICE_ACCOUNT_JSON</code> na Vercel para habilitar login
                  com PBKDF2, bloqueio de tentativas e sincronização no Firestore. No navegador, o
                  banco local segue operando normalmente.
                </p>
              </div>
            )}

            {sessaoNuvem ? (
              <div className="space-y-3">
                <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-950 text-xs space-y-1">
                  <div className="font-extrabold text-sm flex items-center gap-1.5">
                    <ShieldCheck size={16} className="text-emerald-700" />
                    <span>Conectado com Token Firebase Assinado</span>
                  </div>
                  <div>
                    Usuário: <b>@{sessaoNuvem.usuario}</b> ({sessaoNuvem.role})
                  </div>
                  <div>
                    Dispositivo: <span>{obterDescricaoDispositivo()}</span>
                  </div>
                  <div>
                    Loja/Tenant: <code>{sessaoNuvem.lojaId}</code>
                  </div>
                </div>

                {msgSucessoNuvem && (
                  <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold">
                    ✅ {msgSucessoNuvem}
                  </div>
                )}

                <div className="flex flex-wrap justify-between gap-2 pt-2 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={handleLogoutNuvem}
                    disabled={carregandoNuvem}
                    className="px-3 py-2 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-extrabold flex items-center gap-1.5 cursor-pointer"
                  >
                    <LogOut size={14} />
                    <span>Trocar Conta / Sair</span>
                  </button>
                  <button
                    type="button"
                    onClick={async () => {
                      if (!onSincronizarAgora) return;
                      setCarregandoNuvem(true);
                      try {
                        await onSincronizarAgora();
                        setMsgSucessoNuvem('Dados sincronizados com o Cloud Firestore!');
                      } catch {
                        setErroNuvem('Falha ao sincronizar agora. Verifique sua conexão.');
                      } finally {
                        setCarregandoNuvem(false);
                      }
                    }}
                    disabled={carregandoNuvem}
                    className="btn-salvar flex items-center gap-1.5"
                  >
                    <RefreshCw size={14} className={carregandoNuvem ? 'animate-spin' : ''} />
                    <span>Sincronizar Agora</span>
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleLoginNuvem} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div>
                    <label className="rotulo-campo">ID da Loja (Tenant)</label>
                    <input
                      className="input-modal font-mono text-xs"
                      value={lojaIdInput}
                      onChange={(e) => setLojaIdInput(e.target.value)}
                      placeholder="loja-matriz"
                      required
                    />
                  </div>
                  <div>
                    <label className="rotulo-campo">Usuário</label>
                    <input
                      className="input-modal"
                      value={usuarioNuvem}
                      onChange={(e) => setUsuarioNuvem(e.target.value)}
                      placeholder="admin"
                      required
                    />
                  </div>
                </div>

                {modoSetup && (
                  <div>
                    <label className="rotulo-campo">Nome do Administrador Mestre</label>
                    <input
                      className="input-modal"
                      value={nomeAdminSetup}
                      onChange={(e) => setNomeAdminSetup(e.target.value)}
                      placeholder="Ex.: Paulo — Dono"
                      required
                    />
                  </div>
                )}

                <div>
                  <label className="rotulo-campo flex items-center gap-1">
                    <KeyRound size={13} />
                    <span>
                      Senha {modoSetup ? '(mín. 8 caracteres, letras + números)' : 'de acesso'}
                    </span>
                  </label>
                  <input
                    type="password"
                    className="input-modal"
                    value={senhaNuvem}
                    onChange={(e) => setSenhaNuvem(e.target.value)}
                    placeholder="Ex.: Oficina2026"
                    required
                  />
                </div>

                {erroNuvem && (
                  <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs font-bold">
                    {erroNuvem}
                  </div>
                )}

                {msgSucessoNuvem && (
                  <div className="p-2.5 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold">
                    ✅ {msgSucessoNuvem}
                  </div>
                )}

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
                  <button
                    type="button"
                    onClick={() => {
                      setModoSetup((v) => !v);
                      setErroNuvem('');
                    }}
                    className="text-xs font-bold text-sky-700 hover:underline cursor-pointer"
                  >
                    {modoSetup
                      ? 'Já tenho senha configurada → Login'
                      : precisaSetup
                        ? 'Criar primeiro acesso Admin'
                        : 'Primeiro acesso Admin'}
                  </button>

                  <button
                    type="submit"
                    disabled={carregandoNuvem || !servidorConfigurado}
                    className="btn-salvar flex items-center gap-1.5 disabled:opacity-50"
                  >
                    <Cloud size={15} />
                    <span>
                      {carregandoNuvem
                        ? 'Autenticando...'
                        : modoSetup
                          ? 'Criar Admin e Conectar'
                          : 'Entrar no Firebase'}
                    </span>
                  </button>
                </div>
              </form>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
