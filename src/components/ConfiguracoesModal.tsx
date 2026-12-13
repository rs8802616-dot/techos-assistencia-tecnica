import React, { useMemo, useState } from 'react';
import {
  Activity,
  CreditCard,
  Crown,
  Eye,
  EyeOff,
  ImagePlus,
  KeyRound,
  Lock,
  LogOut,
  Monitor,
  Plus,
  RefreshCw,
  RotateCcw,
  Settings,
  ShieldAlert,
  ShieldCheck,
  Store,
  Trash2,
  Unlock,
  Users,
  Zap,
} from 'lucide-react';
import {
  CATALOGO_PERMISSOES_ASSISTENCIA,
  CONFIG_FISCAL_PADRAO,
  CargoEquipe,
  ChavePermissaoConfiguravelLoja,
  ConfigAssistencia,
  ConfigFiscalAssistencia,
  MembroEquipe,
  PERMISSOES_ATENDENTE_PADRAO,
  PERMISSOES_DONO_PADRAO,
  PERMISSOES_LOJA_FUNCIONARIO_PADRAO,
  PERMISSOES_TECNICO_PADRAO,
  PermissoesMembro,
  normalizarPermissoesMembro,
} from '../types';
import {
  avaliarForcaSenha,
  criarHashComSalt,
  gerarIdLocal,
  validarPoliticaSenha,
} from '../utils/security';
import {
  EventoAuditoriaServidor,
  SessaoAtivaServidor,
  SessaoServidor,
  cadastrarOuAtualizarCredencialServidor,
  consultarStatusAuth,
  encerrarSessaoRemotaServidor,
  listarSegurancaServidor,
  revogarLockoutServidor,
  revogarSenhaLojaServidor,
  salvarPermissoesOperadorServidor,
} from '../lib/authClient';
import { obterDataLocalISO } from '../lib/dateUtils';
import { comprimirImagemLocal, PERFIL_LOGO_LOJA } from '../lib/imageCompressor';
import { obterEstatisticasImagensCache } from '../lib/imageIndexedDB';
import { mascaraCep, mascaraCpfCnpj, mascaraTelefone } from '../lib/mascaras';
import { useVoltarHierarquico } from '../hooks/useVoltarHierarquico';
import { PixQrCodeBox } from './PixQrCodeBox';
import { testarConexaoFiscal, validarProntidaoFiscal } from '../lib/focusNfeService';
import { ConfigPixOnline, descreverProvedorPixOnline, isPixOnlinePronto } from '../lib/pixOnlineClient';
import { ConfigMaquininha, descreverProvedorMaquininha, isMaquininhaPronta } from '../lib/maquininhaClient';
import { ConfigDisplayPix } from '../lib/displayPixClient';

export type AbaConfigModal = 'loja' | 'fiscal' | 'termos' | 'equipe' | 'seguranca';

interface ConfiguracoesModalProps {
  visivel: boolean;
  abaInicial?: AbaConfigModal;
  config: ConfigAssistencia;
  configFiscal?: ConfigFiscalAssistencia;
  configPixOnline?: ConfigPixOnline | null;
  configMaquininha?: ConfigMaquininha | null;
  configDisplayPix?: ConfigDisplayPix | null;
  equipe: MembroEquipe[];
  sessaoNuvem?: SessaoServidor | null;
  onFechar: () => void;
  onSalvarConfig: (nova: ConfigAssistencia) => void;
  onSalvarConfigFiscal?: (nova: ConfigFiscalAssistencia) => void;
  onAbrirConfigPixOnline?: () => void;
  onAbrirConfigMaquininha?: () => void;
  onAbrirConfigDisplayPix?: () => void;
  onSalvarEquipe: (novaEquipe: MembroEquipe[]) => void;
  onSessaoNuvemAtualizada?: (nova: SessaoServidor) => void;
  onLimparParaUsoLimpo: () => Promise<void>;
}

function IndicadorForca({ senha }: { senha: string }) {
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

export const ConfiguracoesModal: React.FC<ConfiguracoesModalProps> = ({
  visivel,
  abaInicial = 'loja',
  config,
  configFiscal = CONFIG_FISCAL_PADRAO,
  configPixOnline = null,
  configMaquininha = null,
  configDisplayPix = null,
  equipe,
  sessaoNuvem = null,
  onFechar,
  onSalvarConfig,
  onSalvarConfigFiscal,
  onAbrirConfigPixOnline,
  onAbrirConfigMaquininha,
  onAbrirConfigDisplayPix,
  onSalvarEquipe,
  onSessaoNuvemAtualizada,
  onLimparParaUsoLimpo,
}) => {
  const [aba, setAba] = useState<AbaConfigModal>(abaInicial);
  const [formConfig, setFormConfig] = useState<ConfigAssistencia>(config);
  const [formFiscal, setFormFiscal] = useState<ConfigFiscalAssistencia>(configFiscal);
  const [avisoSalvo, setAvisoSalvo] = useState('');
  const [testandoFiscal, setTestandoFiscal] = useState(false);
  const [resTesteFiscal, setResTesteFiscal] = useState<{ tipo: 'ok' | 'aviso' | 'erro'; texto: string } | null>(null);

  // Form Equipe
  const [novoNome, setNovoNome] = useState('');
  const [novoUsuario, setNovoUsuario] = useState('');
  const [novaSenha, setNovaSenha] = useState('');
  const [novaComissao, setNovaComissao] = useState('15');
  const [novoCargo, setNovoCargo] = useState<CargoEquipe>('Técnico');

  // Form Credenciais Nuvem (Admin e Login da Loja / Funcionário)
  const [lojaCredUsuario, setLojaCredUsuario] = useState('loja');
  const [lojaCredSenha, setLojaCredSenha] = useState('');
  const [lojaCredConfirmarSenha, setLojaCredConfirmarSenha] = useState('');
  const [mostrarLojaCredSenha, setMostrarLojaCredSenha] = useState(false);

  const [adminCredUsuario, setAdminCredUsuario] = useState(sessaoNuvem?.usuario || 'admin');
  const [adminCredSenhaAtual, setAdminCredSenhaAtual] = useState('');
  const [adminCredSenha, setAdminCredSenha] = useState('');
  const [adminCredConfirmarSenha, setAdminCredConfirmarSenha] = useState('');
  const [mostrarAdminCredSenha, setMostrarAdminCredSenha] = useState(false);

  const [salvandoCredNuvem, setSalvandoCredNuvem] = useState(false);
  const [erroCredNuvem, setErroCredNuvem] = useState('');
  const [sucessoCredNuvem, setSucessoCredNuvem] = useState('');

  // Seletor granular de permissões (Conta da Loja / Funcionário e Membros da Equipe)
  const [operadorPermissaoAlvoId, setOperadorPermissaoAlvoId] = useState<string>('membro_loja');
  const [mapaPermissoesEditadas, setMapaPermissoesEditadas] = useState<
    Record<string, PermissoesMembro>
  >(() => {
    const inicial: Record<string, PermissoesMembro> = {
      membro_loja: { ...PERMISSOES_LOJA_FUNCIONARIO_PADRAO },
    };
    for (const m of equipe) {
      if (m.id !== 'membro_dono') {
        const base =
          m.cargo === 'Loja / Funcionário'
            ? PERMISSOES_LOJA_FUNCIONARIO_PADRAO
            : m.cargo === 'Atendente / Caixa'
              ? PERMISSOES_ATENDENTE_PADRAO
              : PERMISSOES_TECNICO_PADRAO;
        inicial[m.id] = normalizarPermissoesMembro(m.permissoes, base, true);
      }
    }
    return inicial;
  });
  const [salvandoPermissoes, setSalvandoPermissoes] = useState(false);
  const [msgPermissoes, setMsgPermissoes] = useState('');
  const [erroPermissoes, setErroPermissoes] = useState('');

  // Estado Aba Segurança & Sessões
  const [carregandoSeguranca, setCarregandoSeguranca] = useState(false);
  const [sessoesAtivas, setSessoesAtivas] = useState<SessaoAtivaServidor[]>([]);
  const [eventosAuditoria, setEventosAuditoria] = useState<EventoAuditoriaServidor[]>([]);
  const [lojaSenhaRevogadaStatus, setLojaSenhaRevogadaStatus] = useState(false);
  const [filtroAuditoria, setFiltroAuditoria] = useState<'todos' | 'sucesso' | 'falha'>('todos');
  const [buscaAuditoria, setBuscaAuditoria] = useState('');
  const [msgSeguranca, setMsgSeguranca] = useState('');
  const [erroSeguranca, setErroSeguranca] = useState('');
  const [executandoAcaoSeg, setExecutandoAcaoSeg] = useState(false);

  useVoltarHierarquico(visivel, onFechar);

  const carregarPainelSeguranca = React.useCallback(async () => {
    if (!sessaoNuvem?.lojaId) return;
    setCarregandoSeguranca(true);
    setErroSeguranca('');
    try {
      const res = await listarSegurancaServidor(sessaoNuvem.lojaId);
      if (!res.ok) {
        setErroSeguranca(res.error || 'Não foi possível carregar os dados de segurança.');
        return;
      }
      setSessoesAtivas(res.sessoesAtivas || []);
      setEventosAuditoria(res.eventosAuditoria || []);
      setLojaSenhaRevogadaStatus(Boolean(res.lojaSenhaRevogada));
      if (res.adminUsuario) setAdminCredUsuario(res.adminUsuario);
      if (res.lojaUsuario) setLojaCredUsuario(res.lojaUsuario);
    } finally {
      setCarregandoSeguranca(false);
    }
  }, [sessaoNuvem?.lojaId]);

  React.useEffect(() => {
    if (!visivel) return;
    setAba(abaInicial || 'loja');
    setFormConfig(config);
    setFormFiscal({ ...CONFIG_FISCAL_PADRAO, ...configFiscal });
    setAvisoSalvo('');
    setErroCredNuvem('');
    setSucessoCredNuvem('');
    setLojaCredSenha('');
    setLojaCredConfirmarSenha('');
    setAdminCredSenhaAtual('');
    setAdminCredSenha('');
    setAdminCredConfirmarSenha('');
    setMsgSeguranca('');
    setErroSeguranca('');
    setMsgPermissoes('');
    setErroPermissoes('');

    setMapaPermissoesEditadas((prev) => {
      const novo: Record<string, PermissoesMembro> = {
        ...prev,
        membro_loja: normalizarPermissoesMembro(
          equipe.find((m) => m.id === 'membro_loja')?.permissoes || prev.membro_loja,
          PERMISSOES_LOJA_FUNCIONARIO_PADRAO,
          true
        ),
      };
      for (const m of equipe) {
        if (m.id !== 'membro_dono') {
          const base =
            m.cargo === 'Loja / Funcionário'
              ? PERMISSOES_LOJA_FUNCIONARIO_PADRAO
              : m.cargo === 'Atendente / Caixa'
                ? PERMISSOES_ATENDENTE_PADRAO
                : PERMISSOES_TECNICO_PADRAO;
          novo[m.id] = normalizarPermissoesMembro(m.permissoes, base, true);
        }
      }
      return novo;
    });

    if (sessaoNuvem?.lojaId) {
      let ativo = true;
      consultarStatusAuth(sessaoNuvem.lojaId)
        .then((res) => {
          if (!ativo) return;
          if (res.adminUsuario) setAdminCredUsuario(res.adminUsuario);
          if (res.lojaUsuario) setLojaCredUsuario(res.lojaUsuario);
          setLojaSenhaRevogadaStatus(Boolean(res.lojaSenhaRevogada));
          if (res.lojaPermissoes || res.permissoesEquipe) {
            setMapaPermissoesEditadas((prev) => {
              const atualizado = { ...prev };
              if (res.lojaPermissoes) {
                atualizado.membro_loja = normalizarPermissoesMembro(
                  res.lojaPermissoes,
                  PERMISSOES_LOJA_FUNCIONARIO_PADRAO,
                  true
                );
              }
              if (res.permissoesEquipe && typeof res.permissoesEquipe === 'object') {
                for (const [opId, perms] of Object.entries(res.permissoesEquipe)) {
                  if (opId !== 'membro_dono' && perms) {
                    atualizado[opId] = normalizarPermissoesMembro(
                      perms,
                      atualizado[opId] || PERMISSOES_LOJA_FUNCIONARIO_PADRAO,
                      true
                    );
                  }
                }
              }
              return atualizado;
            });
          }
        })
        .catch(() => {});
      return () => {
        ativo = false;
      };
    }
  }, [visivel, abaInicial, config, configFiscal, equipe, sessaoNuvem?.lojaId]);

  React.useEffect(() => {
    if (!visivel || aba !== 'seguranca' || !sessaoNuvem?.lojaId) return;
    void carregarPainelSeguranca();
  }, [visivel, aba, sessaoNuvem?.lojaId, carregarPainelSeguranca]);

  const auditoriaFiltrada = useMemo(() => {
    let base = eventosAuditoria;
    if (filtroAuditoria === 'sucesso') base = base.filter((e) => e.sucesso);
    if (filtroAuditoria === 'falha') base = base.filter((e) => !e.sucesso);
    const q = buscaAuditoria.trim().toLowerCase();
    if (q) {
      base = base.filter(
        (e) =>
          String(e.usuario || '').toLowerCase().includes(q) ||
          String(e.acao || '').toLowerCase().includes(q) ||
          String(e.motivo || '').toLowerCase().includes(q) ||
          String(e.dispositivoInfo || '').toLowerCase().includes(q)
      );
    }
    return base;
  }, [eventosAuditoria, filtroAuditoria, buscaAuditoria]);

  if (!visivel) return null;

  const handleSalvarDados = (e: React.FormEvent) => {
    e.preventDefault();
    onSalvarConfig(formConfig);
    setAvisoSalvo('Configurações salvas com sucesso!');
    setTimeout(() => setAvisoSalvo(''), 2500);
  };

  const handleUploadLogo = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const comprimida = await comprimirImagemLocal(
        file,
        PERFIL_LOGO_LOJA.maxDimensao,
        PERFIL_LOGO_LOJA.qualidade,
        PERFIL_LOGO_LOJA.maxTamanhoKB
      );
      setFormConfig((prev) => ({ ...prev, logoBase64: comprimida }));
    } catch {
      // ignora
    }
    e.target.value = '';
  };

  const handleAdicionarMembro = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!novoNome.trim() || !novoUsuario.trim()) return;
    let senhaHash: string | undefined;
    let senhaSalt: string | undefined;
    if (novaSenha.trim().length > 0) {
      const pol = validarPoliticaSenha(novaSenha.trim(), novoUsuario.trim());
      if (!pol.valido) {
        window.alert(pol.erro || 'Senha fora da política de segurança.');
        return;
      }
      const hash = await criarHashComSalt(novaSenha.trim());
      senhaHash = hash.senhaHash;
      senhaSalt = hash.senhaSalt;
    }

    const perms: PermissoesMembro =
      novoCargo === 'Dono / Administrador'
        ? { ...PERMISSOES_DONO_PADRAO }
        : novoCargo === 'Loja / Funcionário'
          ? { ...PERMISSOES_LOJA_FUNCIONARIO_PADRAO }
          : novoCargo === 'Técnico'
            ? { ...PERMISSOES_TECNICO_PADRAO }
            : { ...PERMISSOES_ATENDENTE_PADRAO };

    const membro: MembroEquipe = {
      id: gerarIdLocal('membro'),
      nome: novoNome.trim(),
      cargo: novoCargo,
      usuario: novoUsuario.trim().toLowerCase(),
      senhaHash,
      senhaSalt,
      comissaoPercentual: Math.max(0, Math.min(100, parseFloat(novaComissao) || 0)),
      ativo: true,
      permissoes: perms,
      dataCadastro: obterDataLocalISO(),
    };

    if (sessaoNuvem && novaSenha.trim().length > 0) {
      const respCloud = await cadastrarOuAtualizarCredencialServidor({
        usuario: membro.usuario,
        senha: novaSenha.trim(),
        nome: membro.nome,
        cargo: membro.cargo,
        operadorId: membro.id,
        lojaId: sessaoNuvem.lojaId,
        ativo: true,
      });
      if (!respCloud.ok) {
        window.alert(respCloud.error || 'Falha ao salvar credencial na nuvem.');
        return;
      }
    }

    onSalvarEquipe([...equipe, membro]);
    setNovoNome('');
    setNovoUsuario('');
    setNovaSenha('');
  };

  const handleDefinirSenhaMembro = async (membroId: string) => {
    const alvo = equipe.find((m) => m.id === membroId);
    const senha = window.prompt(
      'Digite a nova senha (mín. 8 caracteres com letras e números, ou deixe vazio para limpar local):'
    );
    if (senha === null) return;
    if (!senha.trim()) {
      onSalvarEquipe(
        equipe.map((m) =>
          m.id === membroId ? { ...m, senhaHash: undefined, senhaSalt: undefined } : m
        )
      );
      return;
    }
    const pol = validarPoliticaSenha(senha.trim(), alvo?.usuario);
    if (!pol.valido) {
      window.alert(pol.erro || 'Senha fora da política de segurança.');
      return;
    }
    if (sessaoNuvem && alvo) {
      const respCloud = await cadastrarOuAtualizarCredencialServidor({
        usuario: alvo.usuario,
        senha: senha.trim(),
        nome: alvo.nome,
        cargo: alvo.cargo,
        operadorId: alvo.id,
        lojaId: sessaoNuvem.lojaId,
        ativo: alvo.ativo,
      });
      if (!respCloud.ok) {
        window.alert(respCloud.error || 'Falha ao atualizar senha na nuvem.');
        return;
      }
    }
    const { senhaHash, senhaSalt } = await criarHashComSalt(senha.trim());
    onSalvarEquipe(
      equipe.map((m) => (m.id === membroId ? { ...m, senhaHash, senhaSalt } : m))
    );
  };

  const handleDesbloquearLockout = async () => {
    if (!sessaoNuvem?.lojaId || executandoAcaoSeg) return;
    setExecutandoAcaoSeg(true);
    setMsgSeguranca('');
    setErroSeguranca('');
    try {
      const res = await revogarLockoutServidor(sessaoNuvem.lojaId);
      if (!res.ok && !res.revogado) {
        setErroSeguranca(res.error || 'Não foi possível liberar o bloqueio agora.');
        return;
      }
      setMsgSeguranca(
        '🔓 Bloqueio de 15 minutos e contador de tentativas incorretas foram zerados no servidor!'
      );
      await carregarPainelSeguranca();
    } finally {
      setExecutandoAcaoSeg(false);
    }
  };

  const handleRevogarSenhaLoja = async () => {
    if (!sessaoNuvem?.lojaId || executandoAcaoSeg) return;
    if (
      !window.confirm(
        'Deseja revogar a senha atual da Loja / Funcionário?\n\nA sessão ativa da loja será desconectada e o próximo acesso exigirá o cadastro de uma nova senha na tela de login.'
      )
    ) {
      return;
    }
    setExecutandoAcaoSeg(true);
    setMsgSeguranca('');
    setErroSeguranca('');
    try {
      const res = await revogarSenhaLojaServidor(sessaoNuvem.lojaId);
      if (!res.ok) {
        setErroSeguranca(res.error || 'Não foi possível revogar a senha da loja.');
        return;
      }
      setLojaSenhaRevogadaStatus(true);
      setMsgSeguranca(
        `🔑 Senha da Loja (@${res.lojaUsuario || lojaCredUsuario}) revogada! No próximo acesso, será exibida a tela "Cadastrar Nova Senha".`
      );
      await carregarPainelSeguranca();
    } finally {
      setExecutandoAcaoSeg(false);
    }
  };

  const handleDesconectarSessao = async (sessaoAlvo: SessaoAtivaServidor) => {
    if (!sessaoNuvem?.lojaId || executandoAcaoSeg) return;
    setExecutandoAcaoSeg(true);
    setMsgSeguranca('');
    setErroSeguranca('');
    try {
      const res = await encerrarSessaoRemotaServidor({
        operadorId: sessaoAlvo.operadorId,
        lojaId: sessaoNuvem.lojaId,
        motivo: `Sessão desconectada pelo Administrador (${sessaoNuvem.nome}).`,
      });
      if (!res.ok) {
        setErroSeguranca(res.error || 'Falha ao desconectar sessão.');
        return;
      }
      setMsgSeguranca(
        `🚪 Sessão de @${sessaoAlvo.usuario} (${sessaoAlvo.dispositivoInfo}) encerrada no servidor.`
      );
      await carregarPainelSeguranca();
    } finally {
      setExecutandoAcaoSeg(false);
    }
  };

  return (
    <div className="tela-relatorio-cheia">
      <div className="cabecalho-relatorio">
        <div className="flex items-center gap-2">
          <Settings size={18} />
          <h2>Configurações da Assistência, Logo, Equipe &amp; Segurança</h2>
        </div>
        <button type="button" onClick={onFechar} className="btn-voltar-rel">
          ← Voltar
        </button>
      </div>

      <div className="corpo-relatorio-cheio space-y-4">
        <div className="flex flex-wrap gap-2 bg-white border border-slate-200 rounded-xl p-2.5">
          {[
            { id: 'loja' as const, label: '🏪 Dados, Logo & PIX' },
            { id: 'fiscal' as const, label: '💳 Pagamentos & Fiscal (NFC-e)' },
            { id: 'termos' as const, label: '🛡️ Garantia & Termos da OS' },
            { id: 'equipe' as const, label: `👥 Equipe & Comissão (${equipe.length})` },
            { id: 'seguranca' as const, label: '🛡️ Segurança & Sessões' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setAba(t.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                aba === t.id ? 'bg-sky-600 text-white' : 'bg-slate-100 text-slate-700'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        {avisoSalvo && (
          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-900 text-xs font-extrabold">
            ✅ {avisoSalvo}
          </div>
        )}

        {aba === 'loja' && (
          <form
            onSubmit={handleSalvarDados}
            className="bg-white border border-slate-200 rounded-xl p-4 space-y-4"
          >
            {/* Logo da Assistência */}
            <div className="flex flex-wrap items-center gap-4 p-3 rounded-xl bg-slate-50 border border-slate-200">
              <div className="w-16 h-16 rounded-xl bg-white border border-slate-300 flex items-center justify-center overflow-hidden shrink-0">
                {formConfig.logoBase64 ? (
                  <img
                    src={formConfig.logoBase64}
                    alt="Logo da Assistência"
                    className="w-full h-full object-contain"
                  />
                ) : (
                  <span className="text-[10px] text-slate-400 font-bold text-center px-1">
                    Sem Logo
                  </span>
                )}
              </div>
              <div className="space-y-1.5">
                <div className="text-xs font-extrabold text-slate-800">
                  Logo da Assistência (aparece no menu e nas impressões da OS A4/Térmica)
                </div>
                <div className="flex flex-wrap gap-2">
                  <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-bold cursor-pointer">
                    <ImagePlus size={14} />
                    <span>Enviar Imagem da Logo</span>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleUploadLogo}
                      className="hidden"
                    />
                  </label>
                  {formConfig.logoBase64 && (
                    <button
                      type="button"
                      onClick={() => setFormConfig((prev) => ({ ...prev, logoBase64: undefined }))}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs font-bold cursor-pointer"
                    >
                      <Trash2 size={13} />
                      <span>Remover</span>
                    </button>
                  )}
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div>
                <label className="rotulo-campo">Nome da Assistência Técnica</label>
                <input
                  className="input-modal font-bold"
                  value={formConfig.nome}
                  onChange={(e) => setFormConfig({ ...formConfig, nome: e.target.value })}
                />
              </div>
              <div>
                <label className="rotulo-campo">Subtítulo / Especialidade</label>
                <input
                  className="input-modal"
                  value={formConfig.subtitulo}
                  onChange={(e) => setFormConfig({ ...formConfig, subtitulo: e.target.value })}
                />
              </div>
              <div>
                <label className="rotulo-campo">CNPJ ou CPF</label>
                <input
                  className="input-modal"
                  value={formConfig.cnpjOuCpf}
                  onChange={(e) =>
                    setFormConfig({ ...formConfig, cnpjOuCpf: mascaraCpfCnpj(e.target.value) })
                  }
                />
              </div>
              <div>
                <label className="rotulo-campo">Telefone / WhatsApp da Loja</label>
                <input
                  className="input-modal"
                  value={formConfig.telefone}
                  onChange={(e) =>
                    setFormConfig({
                      ...formConfig,
                      telefone: mascaraTelefone(e.target.value),
                      whatsapp: mascaraTelefone(e.target.value),
                    })
                  }
                />
              </div>
              <div>
                <label className="rotulo-campo">Endereço</label>
                <input
                  className="input-modal"
                  value={formConfig.endereco}
                  onChange={(e) => setFormConfig({ ...formConfig, endereco: e.target.value })}
                />
              </div>
              <div>
                <label className="rotulo-campo">Cidade / UF</label>
                <input
                  className="input-modal"
                  value={formConfig.cidade}
                  onChange={(e) => setFormConfig({ ...formConfig, cidade: e.target.value })}
                />
              </div>
              <div>
                <label className="rotulo-campo">Chave PIX (QR Code 100% Offline na OS e Balcão)</label>
                <input
                  className="input-modal font-mono"
                  value={formConfig.chavePix}
                  onChange={(e) => setFormConfig({ ...formConfig, chavePix: e.target.value })}
                  placeholder="CPF, CNPJ, E-mail, Telefone ou Chave Aleatória"
                />
              </div>
              <div className="flex flex-col justify-end gap-2">
                <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formConfig.permitirVendaSemEstoque}
                    onChange={(e) =>
                      setFormConfig({ ...formConfig, permitirVendaSemEstoque: e.target.checked })
                    }
                  />
                  <span>Permitir usar/vender peça mesmo se estoque estiver 0</span>
                </label>
                <label className="inline-flex items-center gap-2 text-xs font-bold text-slate-800 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formConfig.somAtivo}
                    onChange={(e) => setFormConfig({ ...formConfig, somAtivo: e.target.checked })}
                  />
                  <span>Ativar sons de confirmação e bipagem</span>
                </label>
              </div>
            </div>
            <button type="submit" className="btn-salvar px-6">
              Salvar Configurações
            </button>
          </form>
        )}

        {aba === 'fiscal' && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onSalvarConfig(formConfig);
              onSalvarConfigFiscal?.(formFiscal);
              setAvisoSalvo('Configurações de PIX, Maquininha e NFC-e salvas!');
              setTimeout(() => setAvisoSalvo(''), 2500);
            }}
            className="space-y-4"
          >
            {/* Card 1: Chave PIX da Loja & Teste ao Vivo */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-black text-slate-900">
                    1. Chave PIX da Loja (QR Code Automático no PDV, OS e Comprovante)
                  </h3>
                  <p className="text-xs text-slate-500">
                    Gera o QR Code padrão Banco Central 100% offline na hora da cobrança.
                  </p>
                </div>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold ${
                    formConfig.chavePix.trim()
                      ? 'bg-emerald-100 text-emerald-800'
                      : 'bg-amber-100 text-amber-900'
                  }`}
                >
                  {formConfig.chavePix.trim() ? '✓ Chave Ativa' : 'Não Configurada'}
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-start">
                <div className="md:col-span-7 space-y-2">
                  <div>
                    <label className="rotulo-campo">Chave PIX (CPF, CNPJ, Celular, E-mail ou Aleatória)</label>
                    <input
                      className="input-modal font-mono font-bold"
                      value={formConfig.chavePix}
                      onChange={(e) => setFormConfig({ ...formConfig, chavePix: e.target.value })}
                      placeholder="Ex.: 11999990000 ou seuemail@loja.com"
                    />
                  </div>
                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="rotulo-campo">Nome Recebedor</label>
                      <input
                        className="input-modal"
                        value={formConfig.nome}
                        onChange={(e) => setFormConfig({ ...formConfig, nome: e.target.value })}
                      />
                    </div>
                    <div>
                      <label className="rotulo-campo">Cidade</label>
                      <input
                        className="input-modal"
                        value={formConfig.cidade}
                        onChange={(e) => setFormConfig({ ...formConfig, cidade: e.target.value })}
                      />
                    </div>
                  </div>
                </div>

                <div className="md:col-span-5">
                  <PixQrCodeBox
                    chavePix={formConfig.chavePix}
                    nomeRecebedor={formConfig.nome}
                    cidadeRecebedor={formConfig.cidade}
                    valor={10}
                    tamanhoQr={110}
                    compacto
                  />
                </div>
              </div>

              <div className="flex justify-end pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => {
                    onSalvarConfig(formConfig);
                    setAvisoSalvo('Chave PIX da loja salva!');
                    setTimeout(() => setAvisoSalvo(''), 2500);
                  }}
                  className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer"
                >
                  💾 Salvar Chave PIX
                </button>
              </div>
            </div>

            {/* Card 2: Configuração Fiscal (NFC-e — Focus NFe & Nuvem Fiscal) */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-black text-slate-900">
                    2. Configuração Fiscal (NFC-e — Focus NFe &amp; Nuvem Fiscal)
                  </h3>
                  <p className="text-xs text-slate-500">
                    Emita NFC-e usando Focus NFe ou Nuvem Fiscal com certificado digital A1, CSC e
                    endereço fiscal completo.
                  </p>
                </div>
                <label className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg bg-sky-50 border border-sky-200 text-xs font-extrabold text-sky-900 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={formFiscal.habilitado}
                    onChange={(e) =>
                      setFormFiscal({ ...formFiscal, habilitado: e.target.checked })
                    }
                    className="accent-sky-600"
                  />
                  <span>Habilitar Módulo Fiscal NFC-e</span>
                </label>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="rotulo-campo">Provedor Fiscal</label>
                  <select
                    className="input-modal font-bold"
                    value={formFiscal.provedorFiscal || 'focus_nfe'}
                    onChange={(e) =>
                      setFormFiscal({
                        ...formFiscal,
                        provedorFiscal: e.target.value as 'focus_nfe' | 'nuvem_fiscal',
                      })
                    }
                  >
                    <option value="focus_nfe">Focus NFe (API v2)</option>
                    <option value="nuvem_fiscal">Nuvem Fiscal (OAuth2)</option>
                  </select>
                </div>
                <div>
                  <label className="rotulo-campo">Ambiente SEFAZ</label>
                  <select
                    className="input-modal font-bold"
                    value={formFiscal.ambiente}
                    onChange={(e) =>
                      setFormFiscal({
                        ...formFiscal,
                        ambiente: e.target.value as 'homologacao' | 'producao',
                      })
                    }
                  >
                    <option value="homologacao">Homologação (Testes)</option>
                    <option value="producao">Produção (Validade Jurídica)</option>
                  </select>
                </div>
                <div>
                  <label className="rotulo-campo">Regime Tributário</label>
                  <select
                    className="input-modal"
                    value={formFiscal.regimeTributario}
                    onChange={(e) =>
                      setFormFiscal({
                        ...formFiscal,
                        regimeTributario: e.target.value as '1' | '2' | '3' | '4',
                      })
                    }
                  >
                    <option value="1">1 - Simples Nacional</option>
                    <option value="4">4 - MEI</option>
                    <option value="2">2 - Simples Nacional (Excesso)</option>
                    <option value="3">3 - Regime Normal</option>
                  </select>
                </div>

                {(formFiscal.provedorFiscal || 'focus_nfe') === 'nuvem_fiscal' ? (
                  <>
                    <div>
                      <label className="rotulo-campo">Client ID (Nuvem Fiscal)</label>
                      <input
                        className="input-modal font-mono"
                        value={formFiscal.nuvemFiscalClientId || ''}
                        onChange={(e) =>
                          setFormFiscal({ ...formFiscal, nuvemFiscalClientId: e.target.value })
                        }
                        placeholder="Client ID OAuth2"
                      />
                    </div>
                    <div className="sm:col-span-2">
                      <label className="rotulo-campo">Client Secret (Nuvem Fiscal)</label>
                      <input
                        type="password"
                        className="input-modal font-mono"
                        value={formFiscal.nuvemFiscalClientSecret || ''}
                        onChange={(e) =>
                          setFormFiscal({ ...formFiscal, nuvemFiscalClientSecret: e.target.value })
                        }
                        placeholder="Client Secret OAuth2"
                      />
                    </div>
                  </>
                ) : (
                  <div className="sm:col-span-3">
                    <label className="rotulo-campo">Token da API Focus NFe</label>
                    <input
                      type="password"
                      className="input-modal font-mono"
                      value={formFiscal.tokenFocusNfe || ''}
                      onChange={(e) =>
                        setFormFiscal({ ...formFiscal, tokenFocusNfe: e.target.value })
                      }
                      placeholder="Cole aqui o Token da Focus NFe (Homologação ou Produção)"
                    />
                  </div>
                )}

                <div>
                  <label className="rotulo-campo">Inscrição Estadual (IE)</label>
                  <input
                    className="input-modal"
                    value={formFiscal.inscricaoEstadual}
                    onChange={(e) =>
                      setFormFiscal({ ...formFiscal, inscricaoEstadual: e.target.value })
                    }
                    placeholder="Isento ou número IE"
                  />
                </div>
                <div>
                  <label className="rotulo-campo">Razão Social</label>
                  <input
                    className="input-modal"
                    value={formFiscal.razaoSocial || formConfig.nome}
                    onChange={(e) => setFormFiscal({ ...formFiscal, razaoSocial: e.target.value })}
                  />
                </div>
                <div>
                  <label className="rotulo-campo">CEP</label>
                  <input
                    className="input-modal"
                    value={formFiscal.cep || ''}
                    onChange={(e) =>
                      setFormFiscal({ ...formFiscal, cep: mascaraCep(e.target.value) })
                    }
                    placeholder="00000-000"
                  />
                </div>
                <div>
                  <label className="rotulo-campo">Logradouro / Rua</label>
                  <input
                    className="input-modal"
                    value={formFiscal.logradouro || formConfig.endereco}
                    onChange={(e) => setFormFiscal({ ...formFiscal, logradouro: e.target.value })}
                  />
                </div>
                <div>
                  <label className="rotulo-campo">Número</label>
                  <input
                    className="input-modal"
                    value={formFiscal.numero || ''}
                    onChange={(e) => setFormFiscal({ ...formFiscal, numero: e.target.value })}
                    placeholder="100 ou S/N"
                  />
                </div>
                <div>
                  <label className="rotulo-campo">Bairro</label>
                  <input
                    className="input-modal"
                    value={formFiscal.bairro || ''}
                    onChange={(e) => setFormFiscal({ ...formFiscal, bairro: e.target.value })}
                    placeholder="Centro"
                  />
                </div>
                <div>
                  <label className="rotulo-campo">Município</label>
                  <input
                    className="input-modal"
                    value={formFiscal.municipio || formConfig.cidade}
                    onChange={(e) => setFormFiscal({ ...formFiscal, municipio: e.target.value })}
                  />
                </div>
                <div>
                  <label className="rotulo-campo">UF / Estado</label>
                  <input
                    className="input-modal uppercase"
                    maxLength={2}
                    value={formFiscal.uf}
                    onChange={(e) =>
                      setFormFiscal({ ...formFiscal, uf: e.target.value.toUpperCase() })
                    }
                    placeholder="SP"
                  />
                </div>
                <div>
                  <label className="rotulo-campo">Código Município IBGE</label>
                  <input
                    className="input-modal font-mono"
                    value={formFiscal.codigoMunicipioIbge}
                    onChange={(e) =>
                      setFormFiscal({ ...formFiscal, codigoMunicipioIbge: e.target.value })
                    }
                    placeholder="Ex.: 3550308"
                  />
                </div>
                <div>
                  <label className="rotulo-campo">Série NFC-e</label>
                  <input
                    type="number"
                    min={1}
                    className="input-modal font-bold"
                    value={formFiscal.serieNfce}
                    onChange={(e) =>
                      setFormFiscal({
                        ...formFiscal,
                        serieNfce: Math.max(1, Number(e.target.value) || 1),
                      })
                    }
                  />
                </div>
                <div>
                  <label className="rotulo-campo">Próximo Nº NFC-e</label>
                  <input
                    type="number"
                    min={1}
                    className="input-modal font-bold"
                    value={formFiscal.proximoNumeroNfce}
                    onChange={(e) =>
                      setFormFiscal({
                        ...formFiscal,
                        proximoNumeroNfce: Math.max(1, Number(e.target.value) || 1),
                      })
                    }
                  />
                </div>
                <div>
                  <label className="rotulo-campo">ID Token CSC</label>
                  <input
                    className="input-modal font-mono"
                    value={formFiscal.idCsc}
                    onChange={(e) => setFormFiscal({ ...formFiscal, idCsc: e.target.value })}
                    placeholder="000001"
                  />
                </div>
                <div className="sm:col-span-3">
                  <label className="rotulo-campo">Código CSC (Token SEFAZ)</label>
                  <input
                    type="password"
                    className="input-modal font-mono"
                    value={formFiscal.codigoCsc}
                    onChange={(e) => setFormFiscal({ ...formFiscal, codigoCsc: e.target.value })}
                    placeholder="Cole aqui o código CSC gerado na SEFAZ do seu estado"
                  />
                </div>
                <div>
                  <label className="rotulo-campo">NCM Padrão (Peças/Acess.)</label>
                  <input
                    className="input-modal font-mono"
                    value={formFiscal.ncmPadrao}
                    onChange={(e) => setFormFiscal({ ...formFiscal, ncmPadrao: e.target.value })}
                    placeholder="85177900"
                  />
                </div>
                <div>
                  <label className="rotulo-campo">CFOP Padrão</label>
                  <input
                    className="input-modal font-mono"
                    value={formFiscal.cfopPadrao}
                    onChange={(e) => setFormFiscal({ ...formFiscal, cfopPadrao: e.target.value })}
                    placeholder="5102"
                  />
                </div>
                <div>
                  <label className="rotulo-campo">CSOSN Padrão</label>
                  <input
                    className="input-modal font-mono"
                    value={formFiscal.csosnPadrao}
                    onChange={(e) => setFormFiscal({ ...formFiscal, csosnPadrao: e.target.value })}
                    placeholder="102"
                  />
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                <div className="text-[11px] text-slate-600">
                  {(() => {
                    const pr = validarProntidaoFiscal(formConfig, formFiscal);
                    return pr.pronto
                      ? '✅ Tudo pronto para emitir NFC-e na SEFAZ!'
                      : `Pendências: ${pr.pendencias.join(' • ')}`;
                  })()}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={testandoFiscal}
                    onClick={async () => {
                      setTestandoFiscal(true);
                      setResTesteFiscal(null);
                      try {
                        const res = await testarConexaoFiscal(
                          formConfig.cnpjOuCpf,
                          formFiscal,
                          sessaoNuvem?.lojaId
                        );
                        if (res.sucesso && res.aviso) {
                          setResTesteFiscal({ tipo: 'aviso', texto: res.aviso });
                        } else if (res.sucesso) {
                          setResTesteFiscal({
                            tipo: 'ok',
                            texto: res.mensagem || 'Conexão validada com sucesso na API Fiscal!',
                          });
                        } else {
                          setResTesteFiscal({
                            tipo: 'erro',
                            texto: res.erro || 'Não foi possível validar as credenciais fiscais.',
                          });
                        }
                      } finally {
                        setTestandoFiscal(false);
                      }
                    }}
                    className="px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-extrabold cursor-pointer disabled:opacity-50"
                  >
                    {testandoFiscal ? 'Testando...' : '🔍 Testar Conexão Focus / Nuvem Fiscal'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onSalvarConfigFiscal?.(formFiscal);
                      setAvisoSalvo('Configuração Fiscal NFC-e salva!');
                      setTimeout(() => setAvisoSalvo(''), 2500);
                    }}
                    className="px-4 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer"
                  >
                    💾 Salvar Config. Fiscal
                  </button>
                </div>
              </div>

              {resTesteFiscal && (
                <div
                  className={`p-2.5 rounded-xl text-xs font-bold border ${
                    resTesteFiscal.tipo === 'ok'
                      ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      : resTesteFiscal.tipo === 'aviso'
                        ? 'bg-amber-50 border-amber-200 text-amber-900'
                        : 'bg-rose-50 border-rose-200 text-rose-800'
                  }`}
                >
                  {resTesteFiscal.texto}
                </div>
              )}
            </div>

            {/* Card 3: Integrações em Tempo Real (PIX Automático, Maquininha Point/Stone & Display ESP32) */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5">
              <div className="text-sm font-black text-slate-900">
                3. Integrações em Tempo Real (PIX Automático, Maquininha &amp; Display CYD)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <button
                  type="button"
                  onClick={() => onAbrirConfigPixOnline?.()}
                  className="p-3 rounded-xl border border-teal-200 bg-teal-50/70 hover:bg-teal-100/70 text-left cursor-pointer space-y-1"
                >
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-xs font-black text-teal-950">
                      <Zap size={14} className="text-teal-700" />
                      <span>PIX Automático (Banco)</span>
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-white text-teal-900 border border-teal-200">
                      {isPixOnlinePronto(configPixOnline)
                        ? descreverProvedorPixOnline(configPixOnline?.provedor)
                        : 'Configurar'}
                    </span>
                  </div>
                  <div className="text-[11px] text-teal-900/80">
                    Mercado Pago, Woovi, Asaas ou PagBank com QR Code dinâmico e baixa automática.
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => onAbrirConfigMaquininha?.()}
                  className="p-3 rounded-xl border border-indigo-200 bg-indigo-50/70 hover:bg-indigo-100/70 text-left cursor-pointer space-y-1"
                >
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-xs font-black text-indigo-950">
                      <CreditCard size={14} className="text-indigo-700" />
                      <span>Maquininha (Point/Stone)</span>
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-white text-indigo-900 border border-indigo-200">
                      {isMaquininhaPronta(configMaquininha)
                        ? descreverProvedorMaquininha(configMaquininha?.provedor || 'mercadopago_point')
                        : 'Configurar'}
                    </span>
                  </div>
                  <div className="text-[11px] text-indigo-900/80">
                    Envia Crédito, Débito e QR PIX direto para Mercado Pago Point ou Stone Connect.
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => onAbrirConfigDisplayPix?.()}
                  className="p-3 rounded-xl border border-amber-200 bg-amber-50/70 hover:bg-amber-100/70 text-left cursor-pointer space-y-1"
                >
                  <div className="flex items-center justify-between">
                    <span className="inline-flex items-center gap-1.5 text-xs font-black text-amber-950">
                      <Monitor size={14} className="text-amber-700" />
                      <span>Display PIX (ESP32 CYD)</span>
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-extrabold bg-white text-amber-900 border border-amber-200">
                      {configDisplayPix?.ativo ? 'Ativo' : 'Configurar'}
                    </span>
                  </div>
                  <div className="text-[11px] text-amber-900/80">
                    Tela externa Wi-Fi ou USB no balcão exibindo o QR Code PIX ao cliente.
                  </div>
                </button>
              </div>
            </div>

            {/* Card 3: Taxas de Maquininha de Cartão */}
            <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5">
              <div className="text-sm font-black text-slate-900">
                3. Taxas Padrão da Maquininha de Cartão (%)
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                <div>
                  <label className="rotulo-campo">Crédito à Vista (%)</label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    className="input-modal"
                    value={formFiscal.taxaCreditoPct}
                    onChange={(e) =>
                      setFormFiscal({
                        ...formFiscal,
                        taxaCreditoPct: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                  />
                </div>
                <div>
                  <label className="rotulo-campo">Débito (%)</label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    className="input-modal"
                    value={formFiscal.taxaDebitoPct}
                    onChange={(e) =>
                      setFormFiscal({
                        ...formFiscal,
                        taxaDebitoPct: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                  />
                </div>
                <div>
                  <label className="rotulo-campo">PIX Maquininha (%)</label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    className="input-modal"
                    value={formFiscal.taxaPixOnlinePct}
                    onChange={(e) =>
                      setFormFiscal({
                        ...formFiscal,
                        taxaPixOnlinePct: Math.max(0, Number(e.target.value) || 0),
                      })
                    }
                  />
                </div>
              </div>
            </div>

            <button type="submit" className="btn-salvar px-6">
              Salvar Pagamentos &amp; Fiscal
            </button>
          </form>
        )}

        {aba === 'termos' && (
          <form
            onSubmit={handleSalvarDados}
            className="bg-white border border-slate-200 rounded-xl p-4 space-y-3"
          >
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="rotulo-campo">Garantia Padrão (Dias)</label>
                <input
                  type="number"
                  min={0}
                  className="input-modal font-bold"
                  value={formConfig.garantiaPadraoDias}
                  onChange={(e) =>
                    setFormConfig({
                      ...formConfig,
                      garantiaPadraoDias: Math.max(0, Number(e.target.value) || 0),
                    })
                  }
                />
              </div>
              <div>
                <label className="rotulo-campo">Próximo Nº de OS</label>
                <input
                  type="number"
                  min={1}
                  className="input-modal font-bold"
                  value={formConfig.proximoNumeroOs}
                  onChange={(e) =>
                    setFormConfig({
                      ...formConfig,
                      proximoNumeroOs: Math.max(1, Number(e.target.value) || 1),
                    })
                  }
                />
              </div>
            </div>
            <div>
              <label className="rotulo-campo">Termo de Entrada / Recebimento do Aparelho (impresso na OS)</label>
              <textarea
                rows={3}
                className="input-modal"
                value={formConfig.termoEntrada}
                onChange={(e) => setFormConfig({ ...formConfig, termoEntrada: e.target.value })}
              />
            </div>
            <div>
              <label className="rotulo-campo">Termo de Garantia na Entrega</label>
              <textarea
                rows={3}
                className="input-modal"
                value={formConfig.termoGarantia}
                onChange={(e) => setFormConfig({ ...formConfig, termoGarantia: e.target.value })}
              />
            </div>
            <button type="submit" className="btn-salvar px-6">
              Salvar Termos &amp; Garantia
            </button>
          </form>
        )}

        {aba === 'equipe' && (
          <div className="space-y-4">
            {sessaoNuvem && ['master', 'dono', 'admin', 'admin_loja'].includes(String(sessaoNuvem.role || '').toLowerCase()) && (
              <div className="bg-slate-900 text-white rounded-2xl p-4 space-y-4 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="text-sm font-black flex items-center gap-2">
                      <KeyRound size={16} className="text-sky-400" />
                      <span>Login da Loja (Funcionário) &amp; Senha do Administrador na Nuvem</span>
                    </div>
                    <p className="text-xs text-slate-300 mt-0.5">
                      O login da <b>Loja</b> libera apenas OS, PDV, Orçamentos, Clientes e Caixa —
                      sem ver lucro, custos, despesas, relatórios ou configurações.
                    </p>
                  </div>
                </div>

                {erroCredNuvem && (
                  <div className="p-2.5 rounded-xl bg-rose-500/20 border border-rose-400/40 text-rose-200 text-xs font-bold">
                    ⚠️ {erroCredNuvem}
                  </div>
                )}
                {sucessoCredNuvem && (
                  <div className="p-2.5 rounded-xl bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-xs font-bold">
                    ✅ {sucessoCredNuvem}
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {/* Acesso da Loja / Funcionário */}
                  <div className="bg-white/5 border border-emerald-400/30 rounded-xl p-3.5 space-y-2.5">
                    <div className="text-xs font-extrabold text-emerald-300 flex items-center gap-1.5">
                      <Store size={14} />
                      <span>Acesso da Loja / Funcionário</span>
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-300 mb-1">
                        Usuário da Loja
                      </label>
                      <input
                        className="w-full px-3 py-2 rounded-lg bg-slate-800 border border-slate-700 text-white text-xs font-mono outline-none focus:border-emerald-400"
                        value={lojaCredUsuario}
                        onChange={(e) => setLojaCredUsuario(e.target.value)}
                        placeholder="loja"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-300 mb-1">
                        Nova Senha da Loja (mín. 8 chars, letras + números)
                      </label>
                      <div className="relative">
                        <input
                          type={mostrarLojaCredSenha ? 'text' : 'password'}
                          className="w-full px-3 py-2 pr-9 rounded-lg bg-slate-800 border border-slate-700 text-white text-xs outline-none focus:border-emerald-400"
                          value={lojaCredSenha}
                          onChange={(e) => setLojaCredSenha(e.target.value)}
                          placeholder="Ex.: Loja2026"
                        />
                        <button
                          type="button"
                          onClick={() => setMostrarLojaCredSenha((v) => !v)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                        >
                          {mostrarLojaCredSenha ? <EyeOff size={14} /> : <Eye size={14} />}
                        </button>
                      </div>
                      <IndicadorForca senha={lojaCredSenha} />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-300 mb-1">
                        Confirmar Nova Senha da Loja
                      </label>
                      <input
                        type={mostrarLojaCredSenha ? 'text' : 'password'}
                        className="w-full px-3 py-2 rounded-lg bg-slate-800 border border-slate-700 text-white text-xs outline-none focus:border-emerald-400"
                        value={lojaCredConfirmarSenha}
                        onChange={(e) => setLojaCredConfirmarSenha(e.target.value)}
                        placeholder="Repita exatamente a nova senha"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={salvandoCredNuvem}
                      onClick={async () => {
                        setErroCredNuvem('');
                        setSucessoCredNuvem('');
                        const pol = validarPoliticaSenha(lojaCredSenha, lojaCredUsuario);
                        if (!pol.valido) {
                          setErroCredNuvem(`Loja: ${pol.erro}`);
                          return;
                        }
                        if (lojaCredSenha.trim() !== lojaCredConfirmarSenha.trim()) {
                          setErroCredNuvem('Loja: A confirmação de senha não confere.');
                          return;
                        }
                        setSalvandoCredNuvem(true);
                        try {
                          const permissoesAtuaisLoja = normalizarPermissoesMembro(
                            mapaPermissoesEditadas.membro_loja,
                            PERMISSOES_LOJA_FUNCIONARIO_PADRAO,
                            true
                          );
                          const res = await cadastrarOuAtualizarCredencialServidor({
                            usuario: lojaCredUsuario,
                            senha: lojaCredSenha,
                            nome: 'Loja / Funcionário',
                            cargo: 'Loja / Funcionário',
                            operadorId: 'membro_loja',
                            lojaId: sessaoNuvem.lojaId,
                            ativo: true,
                            permissoes: permissoesAtuaisLoja,
                          });
                          if (!res.ok) {
                            setErroCredNuvem(res.error || 'Erro ao salvar login da Loja.');
                            return;
                          }
                          const userLimpo = res.usuario || lojaCredUsuario.trim().toLowerCase();
                          const existeLoja = equipe.some((m) => m.id === 'membro_loja');
                          const membroLojaAtualizado: MembroEquipe = {
                            id: 'membro_loja',
                            nome: 'Loja / Funcionário',
                            cargo: 'Loja / Funcionário',
                            usuario: userLimpo,
                            ativo: true,
                            comissaoPercentual: 0,
                            permissoes: permissoesAtuaisLoja,
                            dataCadastro: obterDataLocalISO(),
                          };
                          onSalvarEquipe(
                            existeLoja
                              ? equipe.map((m) => (m.id === 'membro_loja' ? membroLojaAtualizado : m))
                              : [...equipe, membroLojaAtualizado]
                          );
                          setLojaCredUsuario(userLimpo);
                          setLojaCredSenha('');
                          setLojaCredConfirmarSenha('');
                          setLojaSenhaRevogadaStatus(false);
                          setSucessoCredNuvem(
                            `Login da Loja "@${userLimpo}" atualizado e sessões anteriores encerradas por segurança!`
                          );
                        } finally {
                          setSalvandoCredNuvem(false);
                        }
                      }}
                      className="w-full py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-extrabold cursor-pointer disabled:opacity-50"
                    >
                      Salvar Login da Loja
                    </button>
                  </div>

                  {/* Acesso do Administrador */}
                  <div className="bg-white/5 border border-sky-400/30 rounded-xl p-3.5 space-y-2.5">
                    <div className="text-xs font-extrabold text-sky-300 flex items-center gap-1.5">
                      <Crown size={14} />
                      <span>Trocar Acesso do Administrador</span>
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-300 mb-1">
                        Usuário Admin
                      </label>
                      <input
                        className="w-full px-3 py-2 rounded-lg bg-slate-800 border border-slate-700 text-white text-xs font-mono outline-none focus:border-sky-400"
                        value={adminCredUsuario}
                        onChange={(e) => setAdminCredUsuario(e.target.value)}
                        placeholder="admin"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-amber-300 mb-1">
                        Senha Atual do Administrador (obrigatória)
                      </label>
                      <input
                        type={mostrarAdminCredSenha ? 'text' : 'password'}
                        className="w-full px-3 py-2 rounded-lg bg-slate-800 border border-amber-500/50 text-white text-xs outline-none focus:border-amber-400"
                        value={adminCredSenhaAtual}
                        onChange={(e) => setAdminCredSenhaAtual(e.target.value)}
                        placeholder="Digite sua senha atual para autorizar"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-300 mb-1">
                        Nova Senha Admin (mín. 8 chars, letras + números)
                      </label>
                      <div className="relative">
                        <input
                          type={mostrarAdminCredSenha ? 'text' : 'password'}
                          className="w-full px-3 py-2 pr-9 rounded-lg bg-slate-800 border border-slate-700 text-white text-xs outline-none focus:border-sky-400"
                          value={adminCredSenha}
                          onChange={(e) => setAdminCredSenha(e.target.value)}
                          placeholder="Ex.: Admin2026"
                        />
                        <button
                          type="button"
                          onClick={() => setMostrarAdminCredSenha((v) => !v)}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 text-slate-400 hover:text-white cursor-pointer"
                        >
                          {mostrarAdminCredSenha ? <EyeOff size={14} /> : <Eye size={14} />}
                        </button>
                      </div>
                      <IndicadorForca senha={adminCredSenha} />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-slate-300 mb-1">
                        Confirmar Nova Senha Admin
                      </label>
                      <input
                        type={mostrarAdminCredSenha ? 'text' : 'password'}
                        className="w-full px-3 py-2 rounded-lg bg-slate-800 border border-slate-700 text-white text-xs outline-none focus:border-sky-400"
                        value={adminCredConfirmarSenha}
                        onChange={(e) => setAdminCredConfirmarSenha(e.target.value)}
                        placeholder="Repita exatamente a nova senha"
                      />
                    </div>
                    <button
                      type="button"
                      disabled={salvandoCredNuvem}
                      onClick={async () => {
                        setErroCredNuvem('');
                        setSucessoCredNuvem('');
                        if (!adminCredSenhaAtual.trim()) {
                          setErroCredNuvem(
                            'Admin: Informe sua Senha Atual para confirmar a alteração.'
                          );
                          return;
                        }
                        const pol = validarPoliticaSenha(adminCredSenha, adminCredUsuario);
                        if (!pol.valido) {
                          setErroCredNuvem(`Admin: ${pol.erro}`);
                          return;
                        }
                        if (adminCredSenha.trim() !== adminCredConfirmarSenha.trim()) {
                          setErroCredNuvem('Admin: A confirmação de senha não confere.');
                          return;
                        }
                        setSalvandoCredNuvem(true);
                        try {
                          const res = await cadastrarOuAtualizarCredencialServidor({
                            usuario: adminCredUsuario,
                            senha: adminCredSenha,
                            senhaAtual: adminCredSenhaAtual,
                            nome: sessaoNuvem.nome || 'Administrador',
                            cargo: 'Dono / Administrador',
                            operadorId: 'membro_dono',
                            lojaId: sessaoNuvem.lojaId,
                            ativo: true,
                          });
                          if (!res.ok) {
                            setErroCredNuvem(res.error || 'Erro ao atualizar Admin.');
                            return;
                          }
                          if (res.sessao) {
                            onSessaoNuvemAtualizada?.(res.sessao);
                          }
                          setAdminCredUsuario(res.usuario || adminCredUsuario.trim().toLowerCase());
                          setAdminCredSenhaAtual('');
                          setAdminCredSenha('');
                          setAdminCredConfirmarSenha('');
                          setSucessoCredNuvem(
                            'Credencial do Administrador atualizada com sucesso (demais aparelhos desconectados)!'
                          );
                        } finally {
                          setSalvandoCredNuvem(false);
                        }
                      }}
                      className="w-full py-2 rounded-lg bg-sky-600 hover:bg-sky-500 text-white text-xs font-extrabold cursor-pointer disabled:opacity-50"
                    >
                      Atualizar Senha Admin
                    </button>
                  </div>
                </div>
              </div>
            )}

            {/* SELETOR GRANULAR DE PERMISSÕES & FUNÇÕES LIBERADAS (CONTA DA LOJA E EQUIPE) */}
            {(() => {
              const alvosPermissao: Array<{
                id: string;
                nome: string;
                usuario: string;
                cargo: CargoEquipe;
              }> = [
                {
                  id: 'membro_loja',
                  nome: 'Conta da Loja / Funcionário',
                  usuario:
                    lojaCredUsuario ||
                    equipe.find((m) => m.id === 'membro_loja')?.usuario ||
                    'loja',
                  cargo: 'Loja / Funcionário',
                },
                ...equipe
                  .filter((m) => m.id !== 'membro_dono' && m.id !== 'membro_loja')
                  .map((m) => ({
                    id: m.id,
                    nome: m.nome,
                    usuario: m.usuario,
                    cargo: m.cargo,
                  })),
              ];

              const alvoAtual =
                alvosPermissao.find((a) => a.id === operadorPermissaoAlvoId) || alvosPermissao[0];
              const baseCargoAlvo =
                alvoAtual.cargo === 'Loja / Funcionário'
                  ? PERMISSOES_LOJA_FUNCIONARIO_PADRAO
                  : alvoAtual.cargo === 'Atendente / Caixa'
                    ? PERMISSOES_ATENDENTE_PADRAO
                    : PERMISSOES_TECNICO_PADRAO;

              const permissoesAtuais = normalizarPermissoesMembro(
                mapaPermissoesEditadas[alvoAtual.id],
                baseCargoAlvo,
                true
              );

              const totalConfiguravel = CATALOGO_PERMISSOES_ASSISTENCIA.reduce(
                (acc, c) => acc + c.itens.length,
                0
              );
              const totalAtivas = CATALOGO_PERMISSOES_ASSISTENCIA.reduce(
                (acc, c) => acc + c.itens.filter((it) => Boolean(permissoesAtuais[it.key])).length,
                0
              );

              const alternarPermissaoAlvo = (chave: ChavePermissaoConfiguravelLoja) => {
                setMsgPermissoes('');
                setErroPermissoes('');
                setMapaPermissoesEditadas((prev) => {
                  const base = normalizarPermissoesMembro(prev[alvoAtual.id], baseCargoAlvo, true);
                  return {
                    ...prev,
                    [alvoAtual.id]: {
                      ...base,
                      [chave]: !base[chave],
                      configuracoes: false,
                    },
                  };
                });
              };

              const aplicarPresetAlvo = (preset: PermissoesMembro) => {
                setMsgPermissoes('');
                setErroPermissoes('');
                setMapaPermissoesEditadas((prev) => ({
                  ...prev,
                  [alvoAtual.id]: { ...preset, configuracoes: false },
                }));
              };

              const marcarTodasAlvo = (status: boolean) => {
                setMsgPermissoes('');
                setErroPermissoes('');
                const novo: PermissoesMembro = {
                  abrir_os: status,
                  editar_os: status,
                  finalizar_os: status,
                  gerenciar_orcamentos: status,
                  gerenciar_garantias: status,
                  vender_balcao: status,
                  gestao_caixa: status,
                  dar_desconto: status,
                  alterar_preco: status,
                  estornar_venda: status,
                  reimprimir_comprovante: status,
                  gerenciar_estoque: status,
                  repor_estoque: status,
                  excluir_estoque: status,
                  imprimir_etiquetas: status,
                  gerenciar_clientes: status,
                  ver_custo_lucro: status,
                  gerenciar_despesas: status,
                  ver_relatorios: status,
                  configuracoes: false,
                };
                setMapaPermissoesEditadas((prev) => ({ ...prev, [alvoAtual.id]: novo }));
              };

              const salvarPermissoesAlvo = async () => {
                setSalvandoPermissoes(true);
                setMsgPermissoes('');
                setErroPermissoes('');
                try {
                  if (sessaoNuvem) {
                    const resCloud = await salvarPermissoesOperadorServidor({
                      operadorId: alvoAtual.id,
                      usuario: alvoAtual.usuario,
                      cargo: alvoAtual.cargo,
                      permissoes: permissoesAtuais,
                      lojaId: sessaoNuvem.lojaId,
                    });
                    if (!resCloud.ok) {
                      setErroPermissoes(
                        resCloud.error || 'Não foi possível salvar as permissões na nuvem.'
                      );
                      return;
                    }
                  }

                  const existeNaEquipe = equipe.some((m) => m.id === alvoAtual.id);
                  const novaEquipe = existeNaEquipe
                    ? equipe.map((m) =>
                        m.id === alvoAtual.id
                          ? { ...m, permissoes: { ...permissoesAtuais, configuracoes: false } }
                          : m
                      )
                    : [
                        ...equipe,
                        {
                          id: 'membro_loja',
                          nome: 'Loja / Funcionário',
                          cargo: 'Loja / Funcionário' as CargoEquipe,
                          usuario: alvoAtual.usuario || 'loja',
                          ativo: true,
                          comissaoPercentual: 0,
                          permissoes: { ...permissoesAtuais, configuracoes: false },
                          dataCadastro: obterDataLocalISO(),
                        },
                      ];
                  onSalvarEquipe(novaEquipe);
                  setMsgPermissoes(
                    `✅ Permissões de "${alvoAtual.nome} (@${alvoAtual.usuario})" salvas com sucesso (${totalAtivas}/${totalConfiguravel} funções liberadas)!`
                  );
                } finally {
                  setSalvandoPermissoes(false);
                }
              };

              return (
                <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3.5 shadow-2xs">
                  <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-slate-100 pb-3">
                    <div className="flex items-center gap-2.5">
                      <div className="w-9 h-9 rounded-xl bg-sky-100 text-sky-700 flex items-center justify-center shrink-0">
                        <ShieldCheck size={18} />
                      </div>
                      <div>
                        <h3 className="text-sm font-black text-slate-900">
                          Permissões &amp; Funções Liberadas da Conta da Loja / Equipe
                        </h3>
                        <p className="text-xs text-slate-500">
                          Escolha exatamente o que a conta da Loja ou cada funcionário pode acessar
                          no sistema
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="px-2.5 py-1 rounded-full bg-sky-100 border border-sky-200 text-sky-800 text-xs font-extrabold">
                        {totalAtivas}/{totalConfiguravel} ativas
                      </span>
                      <button
                        type="button"
                        onClick={() => aplicarPresetAlvo(PERMISSOES_LOJA_FUNCIONARIO_PADRAO)}
                        className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold cursor-pointer hover:bg-emerald-100"
                      >
                        Padrão Loja
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          aplicarPresetAlvo({
                            ...PERMISSOES_LOJA_FUNCIONARIO_PADRAO,
                            dar_desconto: true,
                            gerenciar_estoque: true,
                            repor_estoque: true,
                          })
                        }
                        className="px-2.5 py-1 rounded-lg bg-sky-50 border border-sky-200 text-sky-800 text-xs font-bold cursor-pointer hover:bg-sky-100"
                      >
                        Loja + Estoque
                      </button>
                      <button
                        type="button"
                        onClick={() => marcarTodasAlvo(true)}
                        className="px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-300 text-slate-700 text-xs font-bold cursor-pointer hover:bg-slate-100"
                      >
                        Marcar todas
                      </button>
                      <button
                        type="button"
                        onClick={() => marcarTodasAlvo(false)}
                        className="px-2.5 py-1 rounded-lg bg-slate-50 border border-slate-300 text-slate-600 text-xs font-bold cursor-pointer hover:bg-slate-100"
                      >
                        Limpar
                      </button>
                    </div>
                  </div>

                  {/* Abas de escolha de qual conta está configurando */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-extrabold uppercase text-slate-500 mr-1">
                      Configurando acesso de:
                    </span>
                    {alvosPermissao.map((alvo) => {
                      const selecionado = alvo.id === alvoAtual.id;
                      return (
                        <button
                          key={alvo.id}
                          type="button"
                          onClick={() => {
                            setOperadorPermissaoAlvoId(alvo.id);
                            setMsgPermissoes('');
                            setErroPermissoes('');
                          }}
                          className={`px-3 py-1.5 rounded-xl text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                            selecionado
                              ? 'bg-slate-900 text-white shadow-2xs'
                              : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                          }`}
                        >
                          <Store size={13} />
                          <span>
                            {alvo.nome} (@{alvo.usuario})
                          </span>
                        </button>
                      );
                    })}
                  </div>

                  {msgPermissoes && (
                    <div className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-900 text-xs font-extrabold">
                      {msgPermissoes}
                    </div>
                  )}
                  {erroPermissoes && (
                    <div className="p-2.5 rounded-xl bg-rose-50 border border-rose-300 text-rose-800 text-xs font-extrabold">
                      ⚠️ {erroPermissoes}
                    </div>
                  )}

                  {/* 4 Colunas/Cards Categorizados igual ao App de Estoque */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
                    {CATALOGO_PERMISSOES_ASSISTENCIA.map((cat) => {
                      const qtdCat = cat.itens.filter((it) =>
                        Boolean(permissoesAtuais[it.key])
                      ).length;

                      return (
                        <div
                          key={cat.id}
                          className="bg-slate-50 border border-slate-200 rounded-xl p-2.5 flex flex-col gap-1.5"
                        >
                          <div className="flex items-center justify-between gap-1.5 pb-1.5 border-b border-slate-200">
                            <span className="text-xs font-extrabold text-slate-900">
                              {cat.titulo}
                            </span>
                            <span className="px-2 py-0.5 rounded-full bg-sky-100 text-sky-800 text-[10px] font-black shrink-0">
                              {qtdCat}/{cat.itens.length}
                            </span>
                          </div>

                          <div className="flex flex-col gap-1.5">
                            {cat.itens.map((item) => {
                              const marcado = Boolean(permissoesAtuais[item.key]);
                              return (
                                <div
                                  key={item.key}
                                  onClick={() => alternarPermissaoAlvo(item.key)}
                                  className={`flex items-start gap-2 p-2 rounded-lg border cursor-pointer transition-colors ${
                                    marcado
                                      ? 'bg-sky-50/90 border-sky-300'
                                      : 'bg-white border-slate-200 hover:border-slate-300'
                                  }`}
                                >
                                  <input
                                    type="checkbox"
                                    checked={marcado}
                                    onChange={() => {}}
                                    className="mt-0.5 w-3.5 h-3.5 accent-sky-600 cursor-pointer shrink-0"
                                  />
                                  <div className="min-w-0 flex-1">
                                    <div className="flex items-center gap-1 flex-wrap">
                                      <span className="text-xs font-bold text-slate-900 leading-tight">
                                        {item.titulo}
                                      </span>
                                      {item.sensivel && (
                                        <span className="px-1.5 py-0.2 rounded-full bg-amber-100 text-amber-900 text-[9px] font-extrabold">
                                          Sensível
                                        </span>
                                      )}
                                    </div>
                                    <div className="text-[11px] text-slate-500 leading-snug mt-0.5">
                                      {item.descricao}
                                    </div>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
                    <span className="text-[11px] text-slate-500">
                      🔒 A aba <b>Configurações &amp; Senhas do Admin</b> permanece sempre exclusiva
                      do Administrador.
                    </span>
                    <button
                      type="button"
                      disabled={salvandoPermissoes}
                      onClick={() => void salvarPermissoesAlvo()}
                      className="px-4 py-2 rounded-xl bg-sky-600 hover:bg-sky-700 text-white text-xs font-extrabold cursor-pointer disabled:opacity-50"
                    >
                      {salvandoPermissoes
                        ? 'Salvando permissões...'
                        : `💾 Salvar Permissões de ${alvoAtual.nome}`}
                    </button>
                  </div>
                </div>
              );
            })()}

            <form
              onSubmit={handleAdicionarMembro}
              className="bg-white border border-slate-200 rounded-xl p-4 space-y-3"
            >
              <div className="text-xs font-extrabold uppercase text-slate-700 flex items-center gap-1.5">
                <Users size={14} />
                <span>Cadastrar Técnico, Atendente ou Conta da Loja</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
                <input
                  className="input-modal"
                  value={novoNome}
                  onChange={(e) => setNovoNome(e.target.value)}
                  placeholder="Nome"
                />
                <input
                  className="input-modal"
                  value={novoUsuario}
                  onChange={(e) => setNovoUsuario(e.target.value)}
                  placeholder="Usuário"
                />
                <select
                  className="input-modal"
                  value={novoCargo}
                  onChange={(e) => setNovoCargo(e.target.value as CargoEquipe)}
                >
                  <option value="Loja / Funcionário">Loja / Funcionário</option>
                  <option value="Técnico">Técnico</option>
                  <option value="Atendente / Caixa">Atendente / Caixa</option>
                  <option value="Dono / Administrador">Dono / Administrador</option>
                </select>
                <input
                  type="number"
                  min={0}
                  max={100}
                  className="input-modal"
                  value={novaComissao}
                  onChange={(e) => setNovaComissao(e.target.value)}
                  placeholder="Comissão %"
                  title="Comissão % sobre Mão de Obra"
                />
                <div className="flex gap-1.5">
                  <input
                    type="password"
                    className="input-modal"
                    value={novaSenha}
                    onChange={(e) => setNovaSenha(e.target.value)}
                    placeholder="Senha"
                  />
                  <button
                    type="submit"
                    className="px-3 rounded-lg bg-sky-600 text-white font-bold cursor-pointer shrink-0"
                  >
                    <Plus size={16} />
                  </button>
                </div>
              </div>
            </form>

            <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
              {equipe.map((m) => (
                <div key={m.id} className="p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                  <div>
                    <div className="font-extrabold text-slate-900">
                      {m.nome} <span className="text-slate-500">(@{m.usuario})</span>
                    </div>
                    <div className="text-slate-600">
                      {m.cargo} • Comissão: <b>{m.comissaoPercentual || 0}%</b> •{' '}
                      {m.senhaHash ? '🔒 Protegido com senha' : '🔓 Sem senha'}
                    </div>
                  </div>
                  <div className="flex items-center gap-2 flex-wrap">
                    {m.id !== 'membro_dono' && (
                      <button
                        type="button"
                        onClick={() => {
                          setOperadorPermissaoAlvoId(m.id);
                          setMsgPermissoes('');
                          setErroPermissoes('');
                        }}
                        className="px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold cursor-pointer"
                      >
                        🛡️ Permissões
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        const novo = window.prompt(
                          `Comissão (%) sobre Mão de Obra para ${m.nome}:`,
                          String(m.comissaoPercentual || 0)
                        );
                        if (novo !== null) {
                          const num = Math.max(0, Math.min(100, parseFloat(novo) || 0));
                          onSalvarEquipe(
                            equipe.map((x) =>
                              x.id === m.id ? { ...x, comissaoPercentual: num } : x
                            )
                          );
                        }
                      }}
                      className="px-2.5 py-1 rounded-lg bg-sky-50 border border-sky-200 text-sky-800 font-bold cursor-pointer"
                    >
                      Ajustar Comissão
                    </button>
                    <button
                      type="button"
                      onClick={() => handleDefinirSenhaMembro(m.id)}
                      className="px-2.5 py-1 rounded-lg bg-slate-100 border border-slate-300 font-bold cursor-pointer"
                    >
                      Definir / Trocar Senha
                    </button>
                    {m.id !== 'membro_dono' && (
                      <button
                        type="button"
                        onClick={() => onSalvarEquipe(equipe.filter((x) => x.id !== m.id))}
                        className="p-1.5 rounded-lg bg-red-50 text-red-600 cursor-pointer"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {aba === 'seguranca' && (() => {
          const statsMidia = obterEstatisticasImagensCache();
          return (
            <div className="space-y-4">
              {/* Resumo de Segurança Ativa */}
              <div className="bg-sky-50 border border-sky-200 rounded-xl p-4 space-y-2 text-xs text-sky-950">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-extrabold text-sm flex items-center gap-2">
                    <ShieldCheck size={17} className="text-sky-700" />
                    <span>Proteção Ativa na Nuvem (Firebase Enterprise + Cookie HttpOnly)</span>
                  </div>
                  {sessaoNuvem && (
                    <button
                      type="button"
                      onClick={() => void carregarPainelSeguranca()}
                      disabled={carregandoSeguranca}
                      className="inline-flex items-center gap-1.5 px-3 py-1 rounded-lg bg-white border border-sky-200 text-sky-800 font-bold cursor-pointer"
                    >
                      <RefreshCw size={12} className={carregandoSeguranca ? 'animate-spin' : ''} />
                      <span>Atualizar Painel</span>
                    </button>
                  )}
                </div>
                <p>
                  Credenciais criptografadas com <b>PBKDF2-SHA256 (210 mil iterações + Pepper)</b>,
                  cookie <code>HttpOnly</code> assinado por HMAC, controle de{' '}
                  <b>sessão única por conta</b>, bloqueio automático após 5 tentativas falhas (15
                  min) e logout automático por inatividade (30 min Admin / 60 min Loja).
                </p>
                <div className="pt-1.5 border-t border-sky-200 font-bold text-sky-900">
                  Mídias em cache local otimizado: <b>{statsMidia.totalFotos} foto(s)</b> •{' '}
                  <b>{statsMidia.totalKB} KB</b>
                </div>
              </div>

              {msgSeguranca && (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-900 text-xs font-extrabold">
                  {msgSeguranca}
                </div>
              )}
              {erroSeguranca && (
                <div className="p-3 rounded-xl bg-rose-50 border border-rose-300 text-rose-800 text-xs font-extrabold">
                  ⚠️ {erroSeguranca}
                </div>
              )}

              {sessaoNuvem ? (
                <>
                  {/* Ações de Controle e Emergência */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5">
                      <div className="font-extrabold text-sm text-slate-900 flex items-center gap-2">
                        <Unlock size={16} className="text-sky-600" />
                        <span>Desbloquear Tentativas de Login (15 min)</span>
                      </div>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        Se um funcionário ou operador excedeu 5 tentativas erradas e ficou bloqueado,
                        libere o acesso imediatamente sem aguardar 15 minutos.
                      </p>
                      <button
                        type="button"
                        onClick={() => void handleDesbloquearLockout()}
                        disabled={executandoAcaoSeg}
                        className="w-full py-2.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <Unlock size={14} />
                        <span>Desbloquear Tentativas Agora</span>
                      </button>
                    </div>

                    <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2.5">
                      <div className="flex items-center justify-between gap-2">
                        <div className="font-extrabold text-sm text-slate-900 flex items-center gap-2">
                          <RotateCcw size={16} className="text-violet-600" />
                          <span>Revogar Senha da Loja</span>
                        </div>
                        {lojaSenhaRevogadaStatus && (
                          <span className="px-2 py-0.5 rounded-full bg-violet-100 text-violet-800 text-[10px] font-black">
                            Aguardando Nova Senha
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-600 leading-relaxed">
                        Desconecta a Loja e obriga o cadastro de uma nova senha forte na própria
                        tela de login no próximo acesso.
                      </p>
                      <button
                        type="button"
                        onClick={() => void handleRevogarSenhaLoja()}
                        disabled={executandoAcaoSeg}
                        className="w-full py-2.5 rounded-lg bg-violet-600 hover:bg-violet-700 text-white text-xs font-extrabold flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <Lock size={14} />
                        <span>Forçar Troca de Senha da Loja</span>
                      </button>
                    </div>
                  </div>

                  {/* Sessões Ativas */}
                  <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                    <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                      <div className="font-extrabold text-xs uppercase text-slate-800 flex items-center gap-1.5">
                        <Activity size={14} className="text-emerald-600" />
                        <span>Sessões Ativas Agora ({sessoesAtivas.length})</span>
                      </div>
                    </div>
                    <div className="divide-y divide-slate-200">
                      {carregandoSeguranca && sessoesAtivas.length === 0 ? (
                        <div className="p-4 text-xs text-slate-500 text-center">
                          Consultando sessões na nuvem...
                        </div>
                      ) : sessoesAtivas.length === 0 ? (
                        <div className="p-4 text-xs text-slate-500 text-center">
                          Nenhuma outra sessão ativa registrada no momento.
                        </div>
                      ) : (
                        sessoesAtivas.map((s) => (
                          <div
                            key={`${s.operadorId}_${s.sessaoId}`}
                            className="p-3.5 flex flex-wrap items-center justify-between gap-2 text-xs"
                          >
                            <div className="space-y-0.5">
                              <div className="font-extrabold text-slate-900 flex items-center gap-1.5 flex-wrap">
                                <span>{s.nome || s.usuario}</span>
                                <span className="text-slate-500 font-mono">@{s.usuario}</span>
                                <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[10px] font-bold">
                                  {s.role}
                                </span>
                                {s.atual && (
                                  <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-black">
                                    Este aparelho
                                  </span>
                                )}
                              </div>
                              <div className="text-[11px] text-slate-600">
                                {s.dispositivoInfo} • IP {s.ipMascarado} • Login em {s.dataLogin}
                              </div>
                            </div>
                            {!s.atual && (
                              <button
                                type="button"
                                onClick={() => void handleDesconectarSessao(s)}
                                disabled={executandoAcaoSeg}
                                className="px-3 py-1.5 rounded-lg bg-rose-50 hover:bg-rose-100 border border-rose-200 text-rose-700 text-xs font-extrabold inline-flex items-center gap-1 cursor-pointer"
                              >
                                <LogOut size={13} />
                                <span>Desconectar</span>
                              </button>
                            )}
                          </div>
                        ))
                      )}
                    </div>
                  </div>

                  {/* Auditoria de Login e Segurança */}
                  <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                    <div className="px-4 py-3 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2">
                      <div className="font-extrabold text-xs uppercase text-slate-800 flex items-center gap-1.5">
                        <ShieldAlert size={14} className="text-amber-600" />
                        <span>Auditoria de Login &amp; Segurança ({auditoriaFiltrada.length})</span>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        {[
                          { id: 'todos' as const, label: 'Todos' },
                          { id: 'sucesso' as const, label: 'Sucesso' },
                          { id: 'falha' as const, label: 'Falhas & Alertas' },
                        ].map((f) => (
                          <button
                            key={f.id}
                            type="button"
                            onClick={() => setFiltroAuditoria(f.id)}
                            className={`px-2.5 py-1 rounded-lg text-[11px] font-bold cursor-pointer ${
                              filtroAuditoria === f.id
                                ? 'bg-slate-900 text-white'
                                : 'bg-white border border-slate-200 text-slate-700'
                            }`}
                          >
                            {f.label}
                          </button>
                        ))}
                        <input
                          value={buscaAuditoria}
                          onChange={(e) => setBuscaAuditoria(e.target.value)}
                          placeholder="Filtrar usuário ou ação..."
                          className="px-2.5 py-1 rounded-lg border border-slate-200 text-xs bg-white outline-none focus:border-sky-500"
                        />
                      </div>
                    </div>

                    <div className="divide-y divide-slate-200">
                      {auditoriaFiltrada.length === 0 ? (
                        <div className="p-4 text-xs text-slate-500 text-center">
                          Nenhum evento de auditoria encontrado para este filtro.
                        </div>
                      ) : (
                        auditoriaFiltrada.slice(0, 40).map((ev) => (
                          <div
                            key={ev.id}
                            className="p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                          >
                            <div className="space-y-0.5 min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span
                                  className={`px-2 py-0.5 rounded-full text-[10px] font-black ${
                                    ev.sucesso
                                      ? 'bg-emerald-100 text-emerald-800'
                                      : 'bg-rose-100 text-rose-800'
                                  }`}
                                >
                                  {ev.acao}
                                </span>
                                <span className="font-extrabold text-slate-900">
                                  @{ev.usuario || 'sistema'}
                                </span>
                                {ev.role && (
                                  <span className="text-[11px] text-slate-500">({ev.role})</span>
                                )}
                              </div>
                              <div className="text-slate-700">{ev.motivo}</div>
                              <div className="text-[11px] text-slate-500">
                                {ev.dispositivoInfo || 'Navegador Web'} • IP{' '}
                                {ev.ipMascarado || 'oculto'}
                              </div>
                            </div>
                            <div className="text-[11px] font-mono text-slate-500 shrink-0">
                              {ev.dataHora}
                            </div>
                          </div>
                        ))
                      )}
                    </div>
                  </div>
                </>
              ) : (
                <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 text-xs text-amber-900 font-bold">
                  Sessão em modo local offline. Conecte em modo nuvem para gerenciar sessões remotas
                  e desbloqueio centralizado.
                </div>
              )}

              <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <div className="font-extrabold text-sm text-rose-900">
                    Começar Sistema do Zero (Limpar Dados de Demonstração)
                  </div>
                  <div className="text-xs text-rose-700">
                    Remove os exemplos iniciais de OS, clientes, despesas e peças para você cadastrar
                    seus dados reais.
                  </div>
                </div>
                <button
                  type="button"
                  onClick={async () => {
                    if (
                      window.confirm(
                        'Deseja apagar todas as OS, vendas, despesas, clientes e itens atuais para começar limpo do zero?'
                      )
                    ) {
                      await onLimparParaUsoLimpo();
                    }
                  }}
                  className="px-4 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-extrabold cursor-pointer"
                >
                  Zerar Banco Local
                </button>
              </div>
            </div>
          );
        })()}
      </div>
    </div>
  );
};
