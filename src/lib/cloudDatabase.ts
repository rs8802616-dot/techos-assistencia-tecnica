import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  setDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  Cliente,
  ConfigAssistencia,
  DespesaOperacional,
  ItemEstoque,
  LogAuditoria,
  MembroEquipe,
  MovimentacaoCaixa,
  OrcamentoRapido,
  OrdemServico,
  SessaoCaixaTurno,
  Venda,
} from '../types';
import { sanitizeUserForSession } from '../utils/security';
import { auth, db, FIREBASE_DATABASE_ID, firebaseConfigurado } from './firebase';

export type StatusSyncNuvem = 'offline' | 'conectado' | 'sincronizando' | 'erro';

const MAX_OPS_POR_LOTE = 400;

const CHAVES_ASSISTENCIA = [
  'lojaId',
  'nome',
  'subtitulo',
  'cnpjOuCpf',
  'telefone',
  'whatsapp',
  'endereco',
  'cidade',
  'chavePix',
  'logoBase64',
  'garantiaPadraoDias',
  'termoEntrada',
  'termoGarantia',
  'permitirVendaSemEstoque',
  'somAtivo',
  'proximoNumeroOs',
  'proximoNumeroVenda',
  'proximoNumeroOrcamento',
  'atualizadoEm',
];

const CHAVES_POR_COLECAO: Record<string, string[]> = {
  equipe: [
    'lojaId',
    'id',
    'nome',
    'cargo',
    'usuario',
    'ativo',
    'comissaoPercentual',
    'permissoes',
    'dataCadastro',
    'atualizadoEm',
  ],
  clientes: [
    'lojaId',
    'id',
    'nome',
    'telefone',
    'cpfOuCnpj',
    'email',
    'endereco',
    'observacoes',
    'limiteFiado',
    'saldoDevedorTotal',
    'compras',
    'pagamentos',
    'dataCadastro',
    'ativo',
    'atualizadoEm',
  ],
  estoque: [
    'lojaId',
    'id',
    'codigo',
    'nome',
    'categoria',
    'tipo',
    'marca',
    'modeloCompativel',
    'localizacao',
    'quantidade',
    'estoqueMinimo',
    'estoqueIlimitado',
    'precoCusto',
    'precoVenda',
    'fornecedor',
    'garantiaDias',
    'foto',
    'descricao',
    'ativo',
    'criadoEm',
    'atualizadoEm',
  ],
  ordens_servico: [
    'lojaId',
    'id',
    'numero',
    'status',
    'prioridade',
    'clienteId',
    'clienteNome',
    'clienteTelefone',
    'clienteCpf',
    'aparelho',
    'checklistEntrada',
    'checklistSaida',
    'assinaturaEntradaBase64',
    'assinaturaEntregaBase64',
    'defeitoRelatado',
    'laudoTecnico',
    'servicoExecutado',
    'tecnicoId',
    'tecnicoNome',
    'itens',
    'desconto',
    'sinalPago',
    'valorPecas',
    'valorServicos',
    'valorTotal',
    'valorRestante',
    'garantiaDias',
    'garantiaAte',
    'previsaoEntrega',
    'dataAbertura',
    'horaAbertura',
    'timestampAbertura',
    'dataConclusao',
    'dataEntrega',
    'horaEntrega',
    'formaPagamento',
    'vendaIdGerada',
    'pago',
    'fotosIds',
    'fotosMeta',
    'pecaEncomendada',
    'ehRetornoGarantia',
    'osOrigemId',
    'osOrigemNumero',
    'historico',
    'atualizadoEm',
  ],
  orcamentos: [
    'lojaId',
    'id',
    'numero',
    'status',
    'clienteId',
    'clienteNome',
    'clienteTelefone',
    'aparelho',
    'defeitoRelatado',
    'observacoes',
    'itens',
    'desconto',
    'valorTotal',
    'garantiaDias',
    'validadeDias',
    'validoAte',
    'dataCriacao',
    'horaCriacao',
    'osConvertidaId',
    'osConvertidaNumero',
    'atualizadoEm',
  ],
  vendas: [
    'lojaId',
    'id',
    'numeroVenda',
    'origem',
    'osId',
    'osNumero',
    'data',
    'hora',
    'timestamp',
    'operadorId',
    'operadorNome',
    'clienteId',
    'clienteNome',
    'itens',
    'subtotal',
    'desconto',
    'valorTotal',
    'formaPagamento',
    'valorRecebido',
    'troco',
    'cpfNaNota',
    'status',
    'dataEstorno',
    'operadorEstornoNome',
    'motivoEstorno',
    'atualizadoEm',
  ],
  sessoes_caixa: [
    'lojaId',
    'id',
    'operadorId',
    'operadorNome',
    'dataAbertura',
    'horaAbertura',
    'timestampAbertura',
    'status',
    'valorInicialSuprimento',
    'dataFechamento',
    'horaFechamento',
    'timestampFechamento',
    'valorDinheiroInformado',
    'valorCartaoInformado',
    'valorPixInformado',
    'valorTotalInformado',
    'valorDinheiroEsperado',
    'valorCartaoEsperado',
    'valorPixEsperado',
    'valorFiadoEsperado',
    'valorTotalVendasTurno',
    'valorTotalEsperadoGeral',
    'diferencaDinheiro',
    'diferencaCartao',
    'diferencaPix',
    'diferencaTotalGeral',
    'observacoesFechamento',
    'atualizadoEm',
  ],
  movimentacoes_caixa: [
    'lojaId',
    'id',
    'sessaoId',
    'tipo',
    'valor',
    'descricao',
    'operadorId',
    'operadorNome',
    'dataHora',
    'atualizadoEm',
  ],
  despesas: [
    'lojaId',
    'id',
    'data',
    'categoria',
    'descricao',
    'valor',
    'formaPagamento',
    'pago',
    'fornecedor',
    'observacao',
    'atualizadoEm',
  ],
  logs_auditoria: [
    'lojaId',
    'id',
    'operadorId',
    'operadorNome',
    'acao',
    'detalhes',
    'dataHora',
    'atualizadoEm',
  ],
};

const CHAVES_APARELHO_OS = [
  'tipo',
  'marca',
  'modelo',
  'cor',
  'imeiOuSerie',
  'senhaDesbloqueio',
  'padraoDesbloqueio',
  'acessoriosEntregues',
  'observacoesAparelho',
  'localizacaoBancada',
];

const CHAVES_APARELHO_ORCAMENTO = ['tipo', 'marca', 'modelo'];
const CHAVES_PECA_ENCOMENDADA = ['descricao', 'fornecedor', 'previsaoChegada', 'valorPrevisto'];

function escolherCamposMapa(
  obj: unknown,
  permitidos: string[]
): Record<string, unknown> | undefined {
  if (!obj || typeof obj !== 'object' || Array.isArray(obj)) return undefined;
  const out: Record<string, unknown> = {};
  for (const k of permitidos) {
    if (k in (obj as Record<string, unknown>)) {
      const v = (obj as Record<string, unknown>)[k];
      if (v !== undefined) out[k] = v;
    }
  }
  return out;
}

function limparUndefinedProfundo(valor: unknown): unknown {
  if (valor === undefined) return undefined;
  if (valor === null || typeof valor !== 'object') return valor;
  if (Array.isArray(valor)) {
    return valor
      .map((item) => limparUndefinedProfundo(item))
      .filter((item) => item !== undefined);
  }
  const limpo: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(valor as Record<string, unknown>)) {
    const valLimpo = limparUndefinedProfundo(v);
    if (valLimpo !== undefined) {
      limpo[k] = valLimpo;
    }
  }
  return limpo;
}

function sanitizarDocPorWhitelist(
  docOriginal: Record<string, unknown>,
  chavesPermitidas: string[],
  lojaId: string,
  carimboSync: string,
  nomeColecao?: string
): Record<string, unknown> {
  const baseLimpa = (limparUndefinedProfundo(docOriginal) || {}) as Record<string, unknown>;
  const out: Record<string, unknown> = {
    lojaId,
    atualizadoEm: carimboSync,
  };
  for (const chave of chavesPermitidas) {
    if (chave in baseLimpa && baseLimpa[chave] !== undefined) {
      out[chave] = baseLimpa[chave];
    }
  }
  if (nomeColecao === 'ordens_servico') {
    if (out.aparelho) {
      out.aparelho = escolherCamposMapa(out.aparelho, CHAVES_APARELHO_OS);
    }
    if (out.pecaEncomendada) {
      out.pecaEncomendada = escolherCamposMapa(out.pecaEncomendada, CHAVES_PECA_ENCOMENDADA);
    }
  }
  if (nomeColecao === 'orcamentos' && out.aparelho) {
    out.aparelho = escolherCamposMapa(out.aparelho, CHAVES_APARELHO_ORCAMENTO);
  }
  if (typeof out.logoBase64 === 'string' && out.logoBase64.length > 119000) {
    delete out.logoBase64;
  }
  if (typeof out.foto === 'string' && out.foto.length > 119000) {
    delete out.foto;
  }
  if (
    typeof out.assinaturaEntradaBase64 === 'string' &&
    out.assinaturaEntradaBase64.length > 119000
  ) {
    delete out.assinaturaEntradaBase64;
  }
  if (
    typeof out.assinaturaEntregaBase64 === 'string' &&
    out.assinaturaEntregaBase64.length > 119000
  ) {
    delete out.assinaturaEntregaBase64;
  }
  return out;
}

export function cloudSyncAtivo(): boolean {
  return Boolean(firebaseConfigurado && db && auth?.currentUser);
}

export function obterInfoBancoNuvem(): { databaseId: string; conectado: boolean } {
  return {
    databaseId: FIREBASE_DATABASE_ID,
    conectado: cloudSyncAtivo(),
  };
}

export async function salvarConfigAssistenciaNuvem(
  lojaId: string,
  config: ConfigAssistencia
): Promise<boolean> {
  if (!db || !auth?.currentUser || !lojaId) return false;
  const payload = sanitizarDocPorWhitelist(
    config as unknown as Record<string, unknown>,
    CHAVES_ASSISTENCIA,
    lojaId,
    new Date().toISOString()
  );
  await setDoc(doc(db, 'assistencias', lojaId), payload, { merge: true });
  return true;
}

const cacheSnapshots = new Map<string, Map<string, string>>();

export async function sincronizarColecaoNuvem<T extends { id: string }>(
  lojaId: string,
  nomeColecao: keyof typeof CHAVES_POR_COLECAO,
  itens: T[],
  opcoes: { permitirRemocao?: boolean; apenasCriacao?: boolean } = {}
): Promise<void> {
  if (!db || !auth?.currentUser || !lojaId) return;

  const chaves = CHAVES_POR_COLECAO[nomeColecao];
  if (!chaves) return;

  const chaveCache = `${lojaId}:${nomeColecao}`;
  const mapaAnterior = cacheSnapshots.get(chaveCache) || new Map<string, string>();
  const mapaAtual = new Map<string, string>();
  const carimbo = new Date().toISOString();

  const pendentesUpsert: Array<{ docId: string; dados: Record<string, unknown> }> = [];

  for (const item of itens) {
    if (!item?.id) continue;
    const itemSeguro =
      nomeColecao === 'equipe'
        ? (sanitizeUserForSession(item as unknown as MembroEquipe) as unknown as Record<string, unknown>)
        : (item as unknown as Record<string, unknown>);

    const dadosSnapshot = sanitizarDocPorWhitelist(itemSeguro, chaves, lojaId, '', nomeColecao);
    const assinaturaJson = JSON.stringify(dadosSnapshot);
    const docId = `${lojaId}__${item.id}`;
    mapaAtual.set(docId, assinaturaJson);

    const jaExiste = mapaAnterior.has(docId);
    if (opcoes.apenasCriacao ? !jaExiste : mapaAnterior.get(docId) !== assinaturaJson) {
      pendentesUpsert.push({
        docId,
        dados: { ...dadosSnapshot, atualizadoEm: carimbo },
      });
    }
  }

  const pendentesRemocao: string[] = [];
  if (opcoes.permitirRemocao && !opcoes.apenasCriacao) {
    for (const docIdAntigo of mapaAnterior.keys()) {
      if (!mapaAtual.has(docIdAntigo)) {
        pendentesRemocao.push(docIdAntigo);
      }
    }
  }

  if (pendentesUpsert.length === 0 && pendentesRemocao.length === 0) {
    return;
  }

  let lote = writeBatch(db);
  let opsNoLote = 0;

  for (const up of pendentesUpsert) {
    lote.set(doc(db, nomeColecao, up.docId), up.dados, { merge: true });
    opsNoLote += 1;
    if (opsNoLote >= MAX_OPS_POR_LOTE) {
      await lote.commit();
      lote = writeBatch(db);
      opsNoLote = 0;
    }
  }

  for (const remId of pendentesRemocao) {
    lote.delete(doc(db, nomeColecao, remId));
    opsNoLote += 1;
    if (opsNoLote >= MAX_OPS_POR_LOTE) {
      await lote.commit();
      lote = writeBatch(db);
      opsNoLote = 0;
    }
  }

  if (opsNoLote > 0) {
    await lote.commit();
  }

  cacheSnapshots.set(chaveCache, mapaAtual);
}

export async function sincronizarLogsNovosNuvem(
  lojaId: string,
  logs: LogAuditoria[]
): Promise<void> {
  if (!db || !auth?.currentUser || !lojaId || logs.length === 0) return;
  const chaveCache = `${lojaId}:logs_auditoria`;
  const mapaConhecidos = cacheSnapshots.get(chaveCache) || new Map<string, string>();
  const carimbo = new Date().toISOString();

  for (const log of logs) {
    if (!log?.id) continue;
    const docId = `${lojaId}__${log.id}`;
    if (mapaConhecidos.has(docId)) continue;

    const payload = sanitizarDocPorWhitelist(
      log as unknown as Record<string, unknown>,
      CHAVES_POR_COLECAO.logs_auditoria,
      lojaId,
      carimbo,
      'logs_auditoria'
    );
    try {
      await setDoc(doc(db, 'logs_auditoria', docId), payload);
    } catch {
      // logs_auditoria é append-only; ignora se já existir no servidor
    }
    mapaConhecidos.set(docId, 'synced');
  }

  cacheSnapshots.set(chaveCache, mapaConhecidos);
}

export async function adicionarLogAuditoriaNuvem(
  lojaId: string,
  log: LogAuditoria
): Promise<void> {
  if (!db || !auth?.currentUser || !lojaId || !log?.id) return;
  const payload = sanitizarDocPorWhitelist(
    log as unknown as Record<string, unknown>,
    CHAVES_POR_COLECAO.logs_auditoria,
    lojaId,
    new Date().toISOString()
  );
  await setDoc(doc(db, 'logs_auditoria', `${lojaId}__${log.id}`), payload);
}

export async function salvarFotoMidiaNuvem(
  lojaId: string,
  fotoId: string,
  dataUrl: string,
  meta?: { osId?: string; tipo?: string }
): Promise<void> {
  if (!db || !auth?.currentUser || !lojaId || !fotoId || !dataUrl) return;
  if (!dataUrl.startsWith('data:image/') || dataUrl.length > 119000) return;

  const payload: Record<string, unknown> = {
    lojaId,
    id: fotoId,
    dataUrl,
    atualizadoEm: new Date().toISOString(),
  };
  if (meta?.osId) payload.osId = meta.osId;
  if (meta?.tipo) payload.tipo = meta.tipo;

  await setDoc(doc(db, 'fotos_midia', `${lojaId}__${fotoId}`), payload, { merge: true });
}

export async function removerFotoMidiaNuvem(lojaId: string, fotoId: string): Promise<void> {
  if (!db || !auth?.currentUser || !lojaId || !fotoId) return;
  try {
    await deleteDoc(doc(db, 'fotos_midia', `${lojaId}__${fotoId}`));
  } catch {
    // ignora
  }
}

async function lerColecaoPorLoja<T>(nomeColecao: string, lojaId: string): Promise<T[]> {
  if (!db) return [];
  const snap = await getDocs(
    query(collection(db, nomeColecao), where('lojaId', '==', lojaId))
  );
  const lista: T[] = [];
  const mapaCache = new Map<string, string>();
  const chaves = CHAVES_POR_COLECAO[nomeColecao];

  snap.forEach((docSnap) => {
    const raw = docSnap.data() as Record<string, unknown>;
    const { lojaId: _l, ...resto } = raw;
    if (chaves) {
      const snapLimpo = sanitizarDocPorWhitelist(raw, chaves, lojaId, '');
      mapaCache.set(docSnap.id, JSON.stringify(snapLimpo));
    }
    lista.push(resto as T);
  });

  cacheSnapshots.set(`${lojaId}:${nomeColecao}`, mapaCache);
  return lista;
}

export interface EstadoNuvemCarregado {
  possuiDados: boolean;
  config?: Partial<ConfigAssistencia>;
  equipe: MembroEquipe[];
  clientes: Cliente[];
  estoque: ItemEstoque[];
  ordens: OrdemServico[];
  orcamentos: OrcamentoRapido[];
  vendas: Venda[];
  sessoesCaixa: SessaoCaixaTurno[];
  movimentacoesCaixa: MovimentacaoCaixa[];
  despesas: DespesaOperacional[];
  logsAuditoria: LogAuditoria[];
  fotosMidia: Record<string, string>;
}

export async function carregarEstadoNuvemLoja(
  lojaId: string
): Promise<EstadoNuvemCarregado | null> {
  if (!db || !auth?.currentUser || !lojaId) return null;

  const [
    configSnap,
    equipe,
    clientes,
    estoque,
    ordens,
    orcamentos,
    vendas,
    sessoesCaixa,
    movimentacoesCaixa,
    despesas,
    logsAuditoria,
    fotosSnap,
  ] = await Promise.all([
    getDoc(doc(db, 'assistencias', lojaId)),
    lerColecaoPorLoja<MembroEquipe>('equipe', lojaId),
    lerColecaoPorLoja<Cliente>('clientes', lojaId),
    lerColecaoPorLoja<ItemEstoque>('estoque', lojaId),
    lerColecaoPorLoja<OrdemServico>('ordens_servico', lojaId),
    lerColecaoPorLoja<OrcamentoRapido>('orcamentos', lojaId),
    lerColecaoPorLoja<Venda>('vendas', lojaId),
    lerColecaoPorLoja<SessaoCaixaTurno>('sessoes_caixa', lojaId),
    lerColecaoPorLoja<MovimentacaoCaixa>('movimentacoes_caixa', lojaId),
    lerColecaoPorLoja<DespesaOperacional>('despesas', lojaId),
    lerColecaoPorLoja<LogAuditoria>('logs_auditoria', lojaId),
    getDocs(query(collection(db, 'fotos_midia'), where('lojaId', '==', lojaId))),
  ]);

  const fotosMidia: Record<string, string> = {};
  fotosSnap.forEach((fDoc) => {
    const f = fDoc.data() as { id?: string; dataUrl?: string };
    if (f?.id && f?.dataUrl) {
      fotosMidia[f.id] = f.dataUrl;
    }
  });

  const configData = configSnap.exists()
    ? (configSnap.data() as Partial<ConfigAssistencia>)
    : undefined;

  const possuiDados = Boolean(
    configData ||
      equipe.length > 0 ||
      clientes.length > 0 ||
      estoque.length > 0 ||
      ordens.length > 0 ||
      vendas.length > 0
  );

  return {
    possuiDados,
    config: configData,
    equipe,
    clientes,
    estoque,
    ordens,
    orcamentos,
    vendas,
    sessoesCaixa,
    movimentacoesCaixa,
    despesas,
    logsAuditoria,
    fotosMidia,
  };
}
