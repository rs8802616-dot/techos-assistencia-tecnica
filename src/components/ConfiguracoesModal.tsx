import React, { useState } from 'react';
import {
  Crown,
  Database,
  Download,
  Eye,
  EyeOff,
  ImagePlus,
  KeyRound,
  Plus,
  Settings,
  ShieldCheck,
  Store,
  Trash2,
  Upload,
  Users,
} from 'lucide-react';
import {
  CargoEquipe,
  ConfigAssistencia,
  MembroEquipe,
  PERMISSOES_ATENDENTE_PADRAO,
  PERMISSOES_DONO_PADRAO,
  PERMISSOES_LOJA_FUNCIONARIO_PADRAO,
  PERMISSOES_TECNICO_PADRAO,
  PermissoesMembro,
} from '../types';
import {
  criarHashComSalt,
  gerarIdLocal,
  validarPoliticaSenha,
} from '../utils/security';
import {
  SessaoServidor,
  cadastrarOuAtualizarCredencialServidor,
  consultarStatusAuth,
} from '../lib/authClient';
import { obterDataLocalISO } from '../lib/dateUtils';
import { comprimirImagemLocal, PERFIL_LOGO_LOJA } from '../lib/imageCompressor';
import { obterEstatisticasImagensCache } from '../lib/imageIndexedDB';
import { mascaraCpfCnpj, mascaraTelefone } from '../lib/mascaras';
import { useVoltarHierarquico } from '../hooks/useVoltarHierarquico';

interface ConfiguracoesModalProps {
  visivel: boolean;
  config: ConfigAssistencia;
  equipe: MembroEquipe[];
  sessaoNuvem?: SessaoServidor | null;
  onFechar: () => void;
  onSalvarConfig: (nova: ConfigAssistencia) => void;
  onSalvarEquipe: (novaEquipe: MembroEquipe[]) => void;
  onExportarBackup: () => Promise<void>;
  onImportarBackup: (file: File) => Promise<void>;
  onLimparParaUsoLimpo: () => Promise<void>;
}

export const ConfiguracoesModal: React.FC<ConfiguracoesModalProps> = ({
  visivel,
  config,
  equipe,
  sessaoNuvem = null,
  onFechar,
  onSalvarConfig,
  onSalvarEquipe,
  onExportarBackup,
  onImportarBackup,
  onLimparParaUsoLimpo,
}) => {
  const [aba, setAba] = useState<'loja' | 'termos' | 'equipe' | 'backup'>('loja');
  const [formConfig, setFormConfig] = useState<ConfigAssistencia>(config);
  const [avisoSalvo, setAvisoSalvo] = useState('');

  // Form Equipe
  const [novoNome, setNovoNome] = useState('');
  const [novoUsuario, setNovoUsuario] = useState('');
  const [novaSenha, setNovaSenha] = useState('');
  const [novaComissao, setNovaComissao] = useState('15');
  const [novoCargo, setNovoCargo] = useState<CargoEquipe>('Técnico');

  // Form Credenciais Nuvem (Admin e Login da Loja / Funcionário)
  const [lojaCredUsuario, setLojaCredUsuario] = useState('loja');
  const [lojaCredSenha, setLojaCredSenha] = useState('');
  const [mostrarLojaCredSenha, setMostrarLojaCredSenha] = useState(false);
  const [adminCredUsuario, setAdminCredUsuario] = useState(sessaoNuvem?.usuario || 'admin');
  const [adminCredSenha, setAdminCredSenha] = useState('');
  const [mostrarAdminCredSenha, setMostrarAdminCredSenha] = useState(false);
  const [salvandoCredNuvem, setSalvandoCredNuvem] = useState(false);
  const [erroCredNuvem, setErroCredNuvem] = useState('');
  const [sucessoCredNuvem, setSucessoCredNuvem] = useState('');

  useVoltarHierarquico(visivel, onFechar);

  React.useEffect(() => {
    if (!visivel) return;
    setFormConfig(config);
    setAvisoSalvo('');
    setErroCredNuvem('');
    setSucessoCredNuvem('');
    setLojaCredSenha('');
    setAdminCredSenha('');

    if (sessaoNuvem?.lojaId) {
      let ativo = true;
      consultarStatusAuth(sessaoNuvem.lojaId)
        .then((res) => {
          if (!ativo) return;
          if (res.adminUsuario) setAdminCredUsuario(res.adminUsuario);
          if (res.lojaUsuario) setLojaCredUsuario(res.lojaUsuario);
        })
        .catch(() => {});
      return () => {
        ativo = false;
      };
    }
  }, [visivel, config, sessaoNuvem?.lojaId]);

  if (!visivel) return null;

  const handleSalvarDados = (e: React.FormEvent) => {
    e.preventDefault();
    onSalvarConfig(formConfig);
    setAvisoSalvo('Configurações salvas localmente com sucesso!');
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
      'Digite a nova senha (mín. 8 caracteres com letras e números, ou deixe vazio para remover do login local):'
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

  return (
    <div className="tela-relatorio-cheia">
      <div className="cabecalho-relatorio">
        <div className="flex items-center gap-2">
          <Settings size={18} />
          <h2>Configurações da Assistência, Logo, Equipe & Backup Local</h2>
        </div>
        <button type="button" onClick={onFechar} className="btn-voltar-rel">
          ← Voltar
        </button>
      </div>

      <div className="corpo-relatorio-cheio space-y-4">
        <div className="flex flex-wrap gap-2 bg-white border border-slate-200 rounded-xl p-2.5">
          {[
            { id: 'loja' as const, label: '🏪 Dados, Logo & PIX' },
            { id: 'termos' as const, label: '🛡️ Garantia & Termos da OS' },
            { id: 'equipe' as const, label: `👥 Equipe & Comissão (${equipe.length})` },
            { id: 'backup' as const, label: '💾 Banco Local & Backup' },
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
              Salvar Termos & Garantia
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
                      <span>Login da Loja (Funcionário) & Senha do Administrador na Nuvem</span>
                    </div>
                    <p className="text-xs text-slate-300 mt-0.5">
                      O login da <b>Loja</b> libera apenas OS, PDV, Orçamentos, Clientes e Caixa —
                      sem ver lucro, custos, despesas, relatórios ou configurações.
                    </p>
                  </div>
                </div>

                {erroCredNuvem && (
                  <div className="p-2.5 rounded-xl bg-rose-500/20 border border-rose-400/40 text-rose-200 text-xs font-bold">
                    {erroCredNuvem}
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
                        setSalvandoCredNuvem(true);
                        try {
                          const res = await cadastrarOuAtualizarCredencialServidor({
                            usuario: lojaCredUsuario,
                            senha: lojaCredSenha,
                            nome: 'Loja / Funcionário',
                            cargo: 'Loja / Funcionário',
                            operadorId: 'membro_loja',
                            lojaId: sessaoNuvem.lojaId,
                            ativo: true,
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
                            permissoes: { ...PERMISSOES_LOJA_FUNCIONARIO_PADRAO },
                            dataCadastro: obterDataLocalISO(),
                          };
                          onSalvarEquipe(
                            existeLoja
                              ? equipe.map((m) => (m.id === 'membro_loja' ? membroLojaAtualizado : m))
                              : [...equipe, membroLojaAtualizado]
                          );
                          setLojaCredUsuario(userLimpo);
                          setLojaCredSenha('');
                          setSucessoCredNuvem(`Login da Loja "@${userLimpo}" atualizado na nuvem!`);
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
                    </div>
                    <button
                      type="button"
                      disabled={salvandoCredNuvem}
                      onClick={async () => {
                        setErroCredNuvem('');
                        setSucessoCredNuvem('');
                        const pol = validarPoliticaSenha(adminCredSenha, adminCredUsuario);
                        if (!pol.valido) {
                          setErroCredNuvem(`Admin: ${pol.erro}`);
                          return;
                        }
                        setSalvandoCredNuvem(true);
                        try {
                          const res = await cadastrarOuAtualizarCredencialServidor({
                            usuario: adminCredUsuario,
                            senha: adminCredSenha,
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
                          setAdminCredUsuario(res.usuario || adminCredUsuario.trim().toLowerCase());
                          setAdminCredSenha('');
                          setSucessoCredNuvem('Credencial do Administrador atualizada com sucesso!');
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
                  <div className="flex items-center gap-2">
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

        {aba === 'backup' && (() => {
          const statsMidia = obterEstatisticasImagensCache();
          return (
          <div className="space-y-4">
            <div className="bg-sky-50 border border-sky-200 rounded-xl p-4 space-y-2 text-xs text-sky-950">
              <div className="font-extrabold text-sm flex items-center gap-2">
                <ShieldCheck size={17} className="text-sky-700" />
                <span>Arquitetura Híbrida (Local PC + Cloud Firestore Seguro)</span>
              </div>
              <p>
                Seus dados ficam salvos instantaneamente no navegador (<b>localStorage + IndexedDB</b>{' '}
                com prefixo <code>assistencia_tec_v1_</code>) e, quando autenticado em{' '}
                <b>Operadores / Trocar → Firebase Nuvem</b>, sincronizam com segurança em{' '}
                <code>gen-lang-client-0672680374</code> com regras zero-leitura-pública, senhas
                PBKDF2-SHA256 no servidor e bloqueio automático contra força bruta.
              </p>
              <div className="pt-1.5 border-t border-sky-200 font-bold text-sky-900">
                Fotos otimizadas no banco local: <b>{statsMidia.totalFotos} foto(s)</b> •{' '}
                <b>{statsMidia.totalKB} KB</b> (máx. ~55 KB/foto de OS)
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
                <div className="font-extrabold text-sm text-slate-900 flex items-center gap-2">
                  <Download size={16} className="text-emerald-600" />
                  <span>Exportar Backup Completo (JSON)</span>
                </div>
                <p className="text-xs text-slate-600">
                  Baixa um arquivo único contendo todas as OS, clientes, estoque, vendas, despesas, caixa e fotos.
                </p>
                <button type="button" onClick={onExportarBackup} className="btn-salvar w-full">
                  Baixar Backup Agora
                </button>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-4 space-y-2">
                <div className="font-extrabold text-sm text-slate-900 flex items-center gap-2">
                  <Upload size={16} className="text-sky-600" />
                  <span>Restaurar Backup (JSON)</span>
                </div>
                <p className="text-xs text-slate-600">
                  Importa um backup exportado anteriormente para este computador ou outro PC.
                </p>
                <label className="w-full py-2.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-extrabold flex items-center justify-center gap-2 cursor-pointer">
                  <Database size={15} />
                  <span>Selecionar Arquivo .json</span>
                  <input
                    type="file"
                    accept="application/json,.json"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) onImportarBackup(f);
                      e.target.value = '';
                    }}
                  />
                </label>
              </div>
            </div>

            <div className="bg-rose-50 border border-rose-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
              <div>
                <div className="font-extrabold text-sm text-rose-900">
                  Começar Sistema do Zero (Limpar Dados de Demonstração)
                </div>
                <div className="text-xs text-rose-700">
                  Remove os exemplos iniciais de OS, clientes, despesas e peças para você cadastrar seus dados reais.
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
