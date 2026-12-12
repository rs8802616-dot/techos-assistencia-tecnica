import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  calcularDiasParadoPronto,
  calcularTotaisOs,
  formatarNumeroOrcamento,
  montarMensagemOrcamentoRapidoWhatsApp,
  montarMensagemOsWhatsApp,
} from '../src/utils/formatters.ts';
import {
  aplicarDeltaEstoqueOs,
  aplicarEntradaLoteEstoque,
  converterOrcamentoEmOs,
  criarConfigPadrao,
  criarItensCatalogoExpandidoV2,
  criarItensCatalogoExpandidoV3,
  criarOsRetornoGarantia,
  criarSeedDemonstracao,
  FOTOS_PADRAO_ESTOQUE,
  mesclarCatalogoPadraoSemDuplicar,
  preencherFotosPadraoEstoque,
  validarEstruturaBackup,
} from '../src/lib/localDatabase.ts';
import { calcularCrc16Pix, gerarPayloadPix } from '../src/utils/pixUtils.ts';
import { adicionarDiasIso } from '../src/lib/dateUtils.ts';
import {
  avaliarForcaSenha,
  MAX_TENTATIVAS_LOGIN,
  obterDescricaoDispositivo,
  sanitizeUserForSession,
  validarPoliticaSenha,
} from '../src/utils/security.ts';
import {
  validarDataUrlImagemSegura,
  validarImagemBinariaSegura,
} from '../src/lib/imageSecurity.ts';
import {
  escolherEstadoLockout,
  normalizarEstadoLockout,
} from '../api/_lockoutUtils.js';
import {
  criarHashSenhaPbkdf2,
  isRegistroDoProgramador,
  obterDatabaseId,
  resolverPermissoesSalvasBootstrap,
  resolverRolePorCargo,
  sanitizarPermissoesOperadorServidor,
  validarPoliticaSenhaServidor,
  verificarHashSenhaPbkdf2,
} from '../api/auth.js';
import {
  CATALOGO_PERMISSOES_ASSISTENCIA,
  PERMISSOES_DONO_PADRAO,
  PERMISSOES_LOJA_FUNCIONARIO_PADRAO,
  normalizarPermissoesMembro,
} from '../src/types.ts';
import { calcularPrecoSeguroReparo } from '../src/components/CalculadoraPrecoReparoModal.tsx';
import {
  calcularDiasRetencaoOs,
  classificarFaixaAbandono,
  montarMensagemAntiAbandonoWhatsApp,
} from '../src/components/CentralAntiAbandonoModal.tsx';
import { parseXmlNfeReposicao } from '../src/components/ReposicaoEstoqueModal.tsx';
import { montarMembroDaSessao } from '../src/lib/authClient.ts';
import {
  calcularTamanhoImagemKB,
  LIMITE_FOTOS_POR_OS,
  PERFIL_FOTO_ITEM,
  PERFIL_FOTO_OS,
  PERFIL_LOGO_LOJA,
} from '../src/lib/imageCompressor.ts';
import {
  calcularInteligenciaAssistencia,
  calcularMetricasOsBancada,
  calcularMetricasVenda,
  calcularPeriodoAnterior,
  construirMapaCustoPorCodigo,
  estaNoPeriodo,
  parseDataFlexivel,
  parseDataVenda,
} from '../src/utils/relatoriosFinanceiros.ts';
import {
  Cliente,
  ConfigAssistencia,
  ItemEstoque,
  ItemOrdemServico,
  MembroEquipe,
  OrcamentoRapido,
  OrdemServico,
  PERMISSOES_TECNICO_PADRAO,
  Venda,
} from '../src/types.ts';

test('calcularTotaisOs soma pecas e servicos, aplica desconto e abate sinal', () => {
  const itens: ItemOrdemServico[] = [
    {
      id: '1',
      tipo: 'peca',
      nome: 'Tela iPhone 11',
      quantidade: 1,
      precoCusto: 110,
      precoUnitario: 240,
      subtotal: 240,
      baixadoEstoque: false,
    },
    {
      id: '2',
      tipo: 'servico',
      nome: 'Troca de tela',
      quantidade: 1,
      precoCusto: 0,
      precoUnitario: 120,
      subtotal: 120,
      baixadoEstoque: false,
    },
  ];

  const tot = calcularTotaisOs(itens, 20, 100);
  assert.equal(tot.valorPecas, 240);
  assert.equal(tot.valorServicos, 120);
  assert.equal(tot.valorBruto, 360);
  assert.equal(tot.custoPecas, 110);
  assert.equal(tot.descontoAplicado, 20);
  assert.equal(tot.valorTotal, 340);
  assert.equal(tot.lucroEstimadoOs, 230);
  assert.equal(tot.sinalAplicado, 100);
  assert.equal(tot.valorRestante, 240);
});

test('calcularTotaisOs aplica desconto percentual e calcula custoPecas e lucroEstimadoOs', () => {
  const itens: ItemOrdemServico[] = [
    {
      id: '1',
      tipo: 'peca',
      nome: 'Bateria Moto G84',
      quantidade: 2,
      precoCusto: 60,
      precoUnitario: 150,
      subtotal: 300,
      baixadoEstoque: false,
    },
    {
      id: '2',
      tipo: 'servico',
      nome: 'Mão de obra troca de bateria',
      quantidade: 1,
      precoCusto: 0,
      precoUnitario: 100,
      subtotal: 100,
      baixadoEstoque: false,
    },
  ];

  // Bruto = 400; desconto 10% = 40; total = 360; custoPecas = 120; lucro = 240
  const tot = calcularTotaisOs(itens, 10, 50, 'percentual');
  assert.equal(tot.valorPecas, 300);
  assert.equal(tot.valorServicos, 100);
  assert.equal(tot.valorBruto, 400);
  assert.equal(tot.custoPecas, 120);
  assert.equal(tot.descontoAplicado, 40);
  assert.equal(tot.valorTotal, 360);
  assert.equal(tot.lucroEstimadoOs, 240);
  assert.equal(tot.sinalAplicado, 50);
  assert.equal(tot.valorRestante, 310);

  // Limite máximo de 100% no desconto percentual
  const totZero = calcularTotaisOs(itens, 150, 0, 'percentual');
  assert.equal(totZero.descontoAplicado, 400);
  assert.equal(totZero.valorTotal, 0);
});

test('aplicarDeltaEstoqueOs baixa peca uma unica vez e estorna quando removida ou cancelada', () => {
  const estoqueInicial: ItemEstoque[] = [
    {
      id: 'est_1',
      codigo: 'TEL-01',
      nome: 'Tela A54',
      categoria: 'Telas & Displays',
      tipo: 'peca',
      quantidade: 5,
      estoqueMinimo: 2,
      precoCusto: 200,
      precoVenda: 400,
      ativo: true,
      criadoEm: '2026-12-05',
      atualizadoEm: '2026-12-05',
    },
  ];

  const itensOs: ItemOrdemServico[] = [
    {
      id: 'ios_1',
      tipo: 'peca',
      estoqueItemId: 'est_1',
      codigo: 'TEL-01',
      nome: 'Tela A54',
      quantidade: 2,
      precoCusto: 200,
      precoUnitario: 400,
      subtotal: 800,
      baixadoEstoque: false,
    },
  ];

  // 1. Primeira baixa (OS aprovada / em reparo)
  const res1 = aplicarDeltaEstoqueOs(estoqueInicial, [], itensOs, true);
  assert.equal(res1.estoqueAtualizado[0].quantidade, 3);
  assert.equal(res1.itensAtualizados[0].baixadoEstoque, true);

  // 2. Editar OS novamente nao deve baixar duplicado
  const res2 = aplicarDeltaEstoqueOs(
    res1.estoqueAtualizado,
    res1.itensAtualizados,
    res1.itensAtualizados,
    true
  );
  assert.equal(res2.estoqueAtualizado[0].quantidade, 3);

  // 3. Cancelar / sem conserto (deveBaixar = false e remover flag) estorna de volta para 5
  const itensEstorno = res2.itensAtualizados.map((i) => ({ ...i, baixadoEstoque: false }));
  const res3 = aplicarDeltaEstoqueOs(res2.estoqueAtualizado, res2.itensAtualizados, itensEstorno, false);
  assert.equal(res3.estoqueAtualizado[0].quantidade, 5);
  assert.equal(res3.itensAtualizados[0].baixadoEstoque, false);
});

test('aplicarEntradaLoteEstoque soma quantidades, atualiza precos/fornecedor e ignora estoqueIlimitado', () => {
  const estoqueInicial: ItemEstoque[] = [
    {
      id: 'peca_1',
      codigo: 'BAT-01',
      nome: 'Bateria iPhone 12',
      categoria: 'Baterias',
      tipo: 'peca',
      quantidade: 2,
      estoqueMinimo: 3,
      precoCusto: 80,
      precoVenda: 220,
      fornecedor: 'Fornecedor A',
      ativo: true,
      criadoEm: '2026-12-01',
      atualizadoEm: '2026-12-01',
    },
    {
      id: 'srv_1',
      codigo: 'SRV-01',
      nome: 'Formatação Completa',
      categoria: 'Serviços',
      tipo: 'servico',
      quantidade: 0,
      estoqueMinimo: 0,
      estoqueIlimitado: true,
      precoCusto: 0,
      precoVenda: 120,
      ativo: true,
      criadoEm: '2026-12-01',
      atualizadoEm: '2026-12-01',
    },
  ];

  const atualizado = aplicarEntradaLoteEstoque(estoqueInicial, [
    {
      estoqueItemId: 'peca_1',
      quantidadeAdicionar: 5,
      novoPrecoCusto: 75,
      novoPrecoVenda: 230,
      fornecedor: 'Distribuidora Sul',
    },
    {
      estoqueItemId: 'srv_1',
      quantidadeAdicionar: 10,
      novoPrecoVenda: 150,
    },
  ]);

  assert.equal(atualizado[0].quantidade, 7);
  assert.equal(atualizado[0].precoCusto, 75);
  assert.equal(atualizado[0].precoVenda, 230);
  assert.equal(atualizado[0].fornecedor, 'Distribuidora Sul');
  // Item com estoqueIlimitado não é alterado
  assert.equal(atualizado[1].quantidade, 0);
  assert.equal(atualizado[1].precoVenda, 120);
});

test('criarOsRetornoGarantia vincula OS original e zera valores de cobranca', () => {
  const osOrigem: OrdemServico = {
    id: 'os_origem_1',
    numero: 105,
    status: 'entregue',
    prioridade: 'normal',
    clienteId: 'cli_1',
    clienteNome: 'Maria Souza',
    clienteTelefone: '11988887777',
    aparelho: {
      tipo: 'Celular / Smartphone',
      marca: 'Samsung',
      modelo: 'Galaxy S23',
      padraoDesbloqueio: [1, 4, 7, 8, 9],
      acessoriosEntregues: ['Capa'],
    },
    checklistEntrada: { liga: 'ok', tela: 'ok' },
    defeitoRelatado: 'Tela quebrada',
    laudoTecnico: 'Display substituído',
    servicoExecutado: 'Troca de display original',
    tecnicoId: 'tec_1',
    tecnicoNome: 'Carlos',
    itens: [],
    desconto: 0,
    sinalPago: 0,
    valorPecas: 500,
    valorServicos: 200,
    valorTotal: 700,
    valorRestante: 0,
    garantiaDias: 90,
    garantiaAte: '2027-03-01',
    dataAbertura: '2026-12-01',
    horaAbertura: '10:00',
    timestampAbertura: 1700000000000,
    pago: true,
    fotosIds: [],
    historico: [],
  };

  const retorno = criarOsRetornoGarantia(osOrigem, 120, 'Balcão');
  assert.equal(retorno.numero, 120);
  assert.equal(retorno.ehRetornoGarantia, true);
  assert.equal(retorno.osOrigemId, 'os_origem_1');
  assert.equal(retorno.osOrigemNumero, 105);
  assert.equal(retorno.status, 'aguardando_analise');
  assert.equal(retorno.prioridade, 'alta');
  assert.equal(retorno.valorTotal, 0);
  assert.equal(retorno.pago, false);
  assert.deepEqual(retorno.aparelho.padraoDesbloqueio, [1, 4, 7, 8, 9]);
  assert.deepEqual(retorno.aparelho.acessoriosEntregues, []);
  assert.ok(retorno.defeitoRelatado.includes('#OS-0105'));
});

test('gerarPayloadPix gera BR Code valido com CRC16-CCITT offline', () => {
  const payload = gerarPayloadPix({
    chavePix: '11999990000',
    nomeRecebedor: 'Minha Assistencia',
    cidadeRecebedor: 'Sao Paulo',
    valor: 150.5,
    txid: 'OS0001',
  });
  assert.ok(payload.startsWith('000201'));
  assert.ok(payload.includes('5406150.50'));
  const semCrc = payload.slice(0, -4);
  const crc = payload.slice(-4);
  assert.equal(crc, calcularCrc16Pix(semCrc));
});

test('validarEstruturaBackup aceita estrutura valida e rejeita lixo', () => {
  assert.equal(validarEstruturaBackup(null), false);
  assert.equal(validarEstruturaBackup({ app: 'outro-app' }), false);
  assert.equal(
    validarEstruturaBackup({
      versao: 1,
      app: 'assistencia-tecnica-local',
      exportadoEm: '2026-12-05T00:00:00Z',
      dados: {
        config: { nome: 'Teste' },
        equipe: [],
        clientes: [],
        estoque: [],
        ordens: [],
        vendas: [],
        sessoesCaixa: [],
        movimentacoesCaixa: [],
        logsAuditoria: [],
      },
    }),
    true
  );
});

test('adicionarDiasIso suporta dias positivos, negativos e virada de mes', () => {
  assert.equal(adicionarDiasIso('2026-12-01', 10), '2026-12-11');
  assert.equal(adicionarDiasIso('2026-12-01', -1), '2026-11-30');
  assert.equal(adicionarDiasIso('2026-12-06', -6), '2026-11-30');
  assert.equal(adicionarDiasIso('2026-12-06', -29), '2026-11-07');
});

test('parseDataFlexivel, parseDataVenda e estaNoPeriodo validam periodos locais corretamente', () => {
  assert.equal(parseDataFlexivel(''), null);
  assert.equal(parseDataFlexivel('2026-02-31'), null);

  const dtMadrugada = parseDataVenda({ data: '2026-12-06', hora: '00:15' });
  assert.ok(dtMadrugada);
  assert.equal(dtMadrugada.getHours(), 0);
  assert.equal(dtMadrugada.getMinutes(), 15);

  const ref = new Date(2026, 11, 6, 14, 0, 0);
  assert.equal(estaNoPeriodo(new Date(2026, 11, 6, 9, 0, 0), 'hoje', ref), true);
  assert.equal(estaNoPeriodo(new Date(2026, 10, 30, 10, 0, 0), '7dias', ref), true);
  assert.equal(estaNoPeriodo(new Date(2026, 10, 29, 23, 59, 0), '7dias', ref), false);
  assert.equal(estaNoPeriodo(new Date(2026, 11, 1, 12, 0, 0), 'mes', ref), true);
  assert.equal(estaNoPeriodo(new Date(2026, 10, 15, 12, 0, 0), 'mes_anterior', ref), true);
  assert.equal(
    estaNoPeriodo(new Date(2026, 10, 20, 12, 0, 0), 'personalizado', ref, '2026-11-18', '2026-11-25'),
    true
  );
  assert.deepEqual(calcularPeriodoAnterior('2026-12-01', '2026-12-07'), {
    inicioAnteriorIso: '2026-11-24',
    fimAnteriorIso: '2026-11-30',
  });
});

test('calcularMetricasVenda aplica fallback de custo do estoque, isenta servicos e zera estornos', () => {
  const estoque: ItemEstoque[] = [
    {
      id: 'est_tela',
      codigo: 'TEL-G84',
      nome: 'Tela Moto G84',
      categoria: 'Telas & Displays',
      tipo: 'peca',
      quantidade: 4,
      estoqueMinimo: 2,
      precoCusto: 180,
      precoVenda: 390,
      ativo: true,
      criadoEm: '2026-12-01',
      atualizadoEm: '2026-12-01',
    },
  ];
  const mapaCusto = construirMapaCustoPorCodigo(estoque);

  const vendaConcluida: Venda = {
    id: 'v_1',
    numeroVenda: 10,
    origem: 'os',
    osId: 'os_10',
    osNumero: 10,
    data: '2026-12-06',
    hora: '10:30',
    timestamp: Date.now(),
    operadorId: 'op_1',
    operadorNome: 'Carlos',
    itens: [
      {
        codigo: 'TEL-G84',
        nome: 'Tela Moto G84',
        tipo: 'peca',
        quantidade: 1,
        preco_unitario: 390,
        preco_custo: 0, // deve buscar 180 no mapaCusto
        subtotal: 390,
      },
      {
        codigo: 'SRV-MO',
        nome: 'Mão de obra troca',
        tipo: 'servico',
        quantidade: 1,
        preco_unitario: 110,
        preco_custo: 0,
        subtotal: 110,
      },
    ],
    subtotal: 500,
    desconto: 0,
    valorTotal: 500,
    formaPagamento: 'pix',
    status: 'concluida',
  };

  const m = calcularMetricasVenda(vendaConcluida, mapaCusto);
  assert.equal(m.valorTotal, 500);
  assert.equal(m.custoTotal, 180);
  assert.equal(m.lucroReal, 320);
  assert.equal(m.itensSemCusto, 0);
  assert.equal(m.estornada, false);

  const estornada: Venda = { ...vendaConcluida, status: 'estornada' };
  const mEst = calcularMetricasVenda(estornada, mapaCusto);
  assert.equal(mEst.custoTotal, 0);
  assert.equal(mEst.lucroReal, 0);
  assert.equal(mEst.margemPercentual, 0);
  assert.equal(mEst.estornada, true);
});

test('calcularMetricasOsBancada e calcularInteligenciaAssistencia consolidam bancada, comissoes e estoque', () => {
  const equipe: MembroEquipe[] = [
    {
      id: 'tec_1',
      nome: 'Marcos Técnico',
      cargo: 'Técnico',
      usuario: 'marcos',
      comissaoPercentual: 30,
      ativo: true,
      permissoes: PERMISSOES_TECNICO_PADRAO,
      dataCadastro: '2026-12-01',
    },
  ];

  const ordens: OrdemServico[] = [
    {
      id: 'os_a',
      numero: 1,
      status: 'entregue',
      prioridade: 'normal',
      clienteId: 'c1',
      clienteNome: 'João',
      clienteTelefone: '11999991111',
      aparelho: { tipo: 'Celular / Smartphone', marca: 'Apple', modelo: 'iPhone 12', acessoriosEntregues: [] },
      checklistEntrada: {},
      defeitoRelatado: 'Tela',
      laudoTecnico: 'Troca display',
      servicoExecutado: 'Troca display',
      tecnicoId: 'tec_1',
      tecnicoNome: 'Marcos Técnico',
      itens: [
        {
          id: 'i1',
          tipo: 'servico',
          nome: 'Troca de Tela iPhone',
          quantidade: 1,
          precoCusto: 0,
          precoUnitario: 200,
          subtotal: 200,
          baixadoEstoque: false,
        },
      ],
      desconto: 0,
      sinalPago: 0,
      valorPecas: 300,
      valorServicos: 200,
      valorTotal: 500,
      valorRestante: 0,
      garantiaDias: 90,
      garantiaAte: '2026-12-15',
      dataAbertura: '2026-12-06',
      horaAbertura: '10:00',
      timestampAbertura: new Date(2026, 11, 6, 10, 0, 0).getTime(),
      pago: true,
      fotosIds: [],
      historico: [],
    },
    {
      id: 'os_b',
      numero: 2,
      status: 'aguardando_peca',
      prioridade: 'alta',
      clienteId: 'c2',
      clienteNome: 'Ana',
      clienteTelefone: '11999992222',
      aparelho: { tipo: 'Celular / Smartphone', marca: 'Apple', modelo: 'iPhone 12', acessoriosEntregues: [] },
      checklistEntrada: {},
      defeitoRelatado: 'Retorno',
      laudoTecnico: '',
      servicoExecutado: '',
      tecnicoId: 'tec_1',
      tecnicoNome: 'Marcos Técnico',
      itens: [],
      desconto: 0,
      sinalPago: 0,
      valorPecas: 0,
      valorServicos: 0,
      valorTotal: 0,
      valorRestante: 0,
      garantiaDias: 90,
      dataAbertura: '2026-12-06',
      horaAbertura: '14:00',
      timestampAbertura: new Date(2026, 11, 6, 14, 0, 0).getTime(),
      ehRetornoGarantia: true,
      pago: false,
      fotosIds: [],
      historico: [],
    },
  ];

  const mOs = calcularMetricasOsBancada(ordens, equipe, 'todos');
  assert.equal(mOs.totalOs, 2);
  assert.equal(mOs.taxaConversao, 100);
  assert.equal(mOs.taxaRetornoGarantia, 100);
  assert.equal(mOs.topMarcasModelos[0].nome, 'Apple iPhone 12');
  assert.equal(mOs.producaoTecnicos[0].comissaoEstimada, 60); // 30% de 200

  const estoque: ItemEstoque[] = [
    {
      id: 'peca_parada',
      codigo: 'CON-09',
      nome: 'Conector Moto G9',
      categoria: 'Conectores & Flex',
      tipo: 'peca',
      quantidade: 6,
      estoqueMinimo: 1,
      precoCusto: 15,
      precoVenda: 45,
      ativo: true,
      criadoEm: '2026-12-01',
      atualizadoEm: '2026-12-01',
    },
    {
      id: 'peca_urgente',
      codigo: 'BAT-11',
      nome: 'Bateria iPhone 11',
      categoria: 'Baterias',
      tipo: 'peca',
      quantidade: 1,
      estoqueMinimo: 2,
      precoCusto: 90,
      precoVenda: 220,
      ativo: true,
      criadoEm: '2026-12-01',
      atualizadoEm: '2026-12-01',
    },
    {
      id: 'srv_ignorado',
      codigo: 'SRV-02',
      nome: 'Limpeza Química',
      categoria: 'Serviços / Mão de Obra',
      tipo: 'servico',
      quantidade: 0,
      estoqueMinimo: 0,
      estoqueIlimitado: true,
      precoCusto: 0,
      precoVenda: 100,
      ativo: true,
      criadoEm: '2026-12-01',
      atualizadoEm: '2026-12-01',
    },
  ];

  const intel = calcularInteligenciaAssistencia(estoque, [], ordens, '2026-12-06');
  assert.equal(intel.naoInvestir.length, 1);
  assert.equal(intel.naoInvestir[0].id, 'peca_parada');
  assert.equal(intel.totalCapitalParadoCusto, 90);
  assert.equal(intel.investirMais.length, 1);
  assert.equal(intel.investirMais[0].id, 'peca_urgente');
  assert.equal(intel.alertasBancada.osAguardandoPeca, 1);
  assert.equal(intel.alertasBancada.garantiasVencendo15d, 1);
});

test('calcularTamanhoImagemKB e perfis de midia respeitam orcamento leve do banco local', () => {
  assert.equal(calcularTamanhoImagemKB(''), 0);
  const base64Simulado = 'data:image/webp;base64,' + 'A'.repeat(4096); // 4096 chars -> 3072 bytes -> 3.0 KB
  assert.equal(calcularTamanhoImagemKB(base64Simulado), 3);
  assert.equal(calcularTamanhoImagemKB('A'.repeat(2048)), 2);

  assert.equal(LIMITE_FOTOS_POR_OS, 6);
  assert.ok(PERFIL_FOTO_OS.maxTamanhoKB <= 60);
  assert.ok(PERFIL_FOTO_ITEM.maxTamanhoKB <= 40);
  assert.ok(PERFIL_LOGO_LOJA.maxTamanhoKB <= 35);
});

test('converterOrcamentoEmOs, mensagens WhatsApp e calcularDiasParadoPronto funcionam corretamente', () => {
  const cli: Cliente = {
    id: 'cli_orc_1',
    nome: 'Ana Lima',
    telefone: '11999998888',
    saldoDevedorTotal: 0,
    compras: [],
    pagamentos: [],
    dataCadastro: '2026-12-06',
    ativo: true,
  };

  const orc: OrcamentoRapido = {
    id: 'orc_test_1',
    numero: 12,
    status: 'aberto',
    clienteId: cli.id,
    clienteNome: cli.nome,
    clienteTelefone: cli.telefone,
    aparelho: { tipo: 'Celular / Smartphone', marca: 'Apple', modelo: 'iPhone 13' },
    defeitoRelatado: 'Tela quebrada',
    observacoes: 'Troca expressa',
    itens: [
      {
        id: 'it_1',
        tipo: 'peca',
        estoqueItemId: 'est_1',
        codigo: 'TEL-13',
        nome: 'Tela iPhone 13',
        quantidade: 1,
        precoCusto: 300,
        precoUnitario: 600,
        subtotal: 600,
        baixadoEstoque: true,
      },
      {
        id: 'it_2',
        tipo: 'servico',
        nome: 'Mão de obra troca display',
        quantidade: 1,
        precoCusto: 0,
        precoUnitario: 150,
        subtotal: 150,
        baixadoEstoque: false,
      },
    ],
    desconto: 50,
    valorTotal: 700,
    garantiaDias: 90,
    validadeDias: 7,
    validoAte: '2026-12-13',
    dataCriacao: '2026-12-06',
    horaCriacao: '10:00',
  };

  assert.equal(formatarNumeroOrcamento(12), '#ORC-0012');
  const os = converterOrcamentoEmOs(orc, 25, cli, 'Dono');
  assert.equal(os.numero, 25);
  assert.equal(os.status, 'aprovado');
  assert.equal(os.valorTotal, 700);
  assert.equal(os.itens.length, 2);
  assert.equal(os.itens[0].baixadoEstoque, false);
  assert.ok(os.historico[0].descricao.includes('#ORC-0012'));

  const cfg: ConfigAssistencia = {
    nome: 'TechOS Lab',
    subtitulo: 'Bancada',
    cnpjOuCpf: '',
    telefone: '11999990000',
    whatsapp: '11999990000',
    endereco: 'Rua A, 10',
    cidade: 'SP',
    chavePix: 'pix@techos.local',
    garantiaPadraoDias: 90,
    termoEntrada: 'Termo entrada',
    termoGarantia: 'Termo garantia',
    permitirVendaSemEstoque: false,
    somAtivo: true,
    proximoNumeroOs: 26,
    proximoNumeroVenda: 1,
    proximoNumeroOrcamento: 13,
  };

  const msgOrc = montarMensagemOrcamentoRapidoWhatsApp(orc, cfg);
  assert.ok(msgOrc.includes('#ORC-0012'));
  assert.ok(msgOrc.includes('iPhone 13'));

  const osPeca: OrdemServico = {
    ...os,
    status: 'aguardando_peca',
    pecaEncomendada: { descricao: 'Tela OLED 13', previsaoChegada: '2026-12-10' },
  };
  const msgPeca = montarMensagemOsWhatsApp('aguardando_peca', osPeca, cfg);
  assert.ok(msgPeca.includes('Tela OLED 13'));

  const osPronta: OrdemServico = {
    ...os,
    status: 'pronto',
    dataConclusao: '2026-12-01',
  };
  assert.equal(calcularDiasParadoPronto(osPronta, '2026-12-06'), 5);
  assert.equal(calcularDiasParadoPronto(os, '2026-12-06'), 0);

  const msgLembrete = montarMensagemOsWhatsApp('lembrete_retirada', osPronta, cfg);
  assert.ok(msgLembrete.includes('PRONTO PARA RETIRADA'));
  assert.ok(msgLembrete.includes('#OS-0025'));
});

test('preencherFotosPadraoEstoque aplica fotos nos itens vazios sem sobrescrever fotos existentes', () => {
  const itens: ItemEstoque[] = [
    {
      id: 'est_4',
      codigo: 'CON-TYPEC-UN',
      nome: 'Conector USB-C',
      categoria: 'Conectores & Flex',
      tipo: 'peca',
      quantidade: 12,
      estoqueMinimo: 4,
      precoCusto: 14,
      precoVenda: 45,
      ativo: true,
      criadoEm: '2026-12-06',
      atualizadoEm: '2026-12-06',
    },
    {
      id: 'est_2',
      codigo: 'TEL-A54-OLED',
      nome: 'Tela A54',
      categoria: 'Telas & Displays',
      tipo: 'peca',
      quantidade: 3,
      estoqueMinimo: 2,
      precoCusto: 220,
      precoVenda: 410,
      foto: 'foto_item_usuario',
      ativo: true,
      criadoEm: '2026-12-06',
      atualizadoEm: '2026-12-06',
    },
    {
      id: 'est_9',
      codigo: 'SRV-TROCA-TELA',
      nome: 'Troca de Tela',
      categoria: 'Serviços / Mão de Obra',
      tipo: 'servico',
      quantidade: 0,
      estoqueMinimo: 0,
      estoqueIlimitado: true,
      precoCusto: 0,
      precoVenda: 120,
      ativo: true,
      criadoEm: '2026-12-06',
      atualizadoEm: '2026-12-06',
    },
  ];

  const res = preencherFotosPadraoEstoque(itens);
  assert.equal(res[0].foto, FOTOS_PADRAO_ESTOQUE['CON-TYPEC-UN']);
  assert.equal(res[1].foto, 'foto_item_usuario');
  assert.equal(res[2].foto, FOTOS_PADRAO_ESTOQUE['SRV-TROCA-TELA']);
});

test('catalogo expandido v2 adiciona pecas, acessorios e servicos com fotos locais validas e sem duplicar', () => {
  const novos = criarItensCatalogoExpandidoV2('2026-12-06');
  assert.equal(novos.length, 12);
  assert.equal(novos.filter((i) => i.tipo === 'peca').length, 4);
  assert.equal(novos.filter((i) => i.tipo === 'acessorio').length, 4);
  assert.equal(novos.filter((i) => i.tipo === 'servico').length, 4);

  const pastaImagens = path.resolve(import.meta.dirname, '..', 'public');
  for (const item of novos) {
    assert.ok(item.foto && item.foto.startsWith('/imagens-padrao/'), `Foto invalida em ${item.codigo}`);
    const arquivo = path.join(pastaImagens, item.foto.replace(/^\//, ''));
    assert.ok(fs.existsSync(arquivo), `Arquivo de imagem ausente: ${arquivo}`);
    const stat = fs.statSync(arquivo);
    assert.ok(stat.size > 0 && stat.size <= 35 * 1024, `Tamanho fora do limite em ${arquivo}: ${stat.size} bytes`);
  }

  const existentes: ItemEstoque[] = [
    {
      ...novos[0], // duplicata por id (est_11)
      precoVenda: 999,
    },
    {
      id: 'item_custom_1',
      codigo: 'cap-sil-mag', // duplicata case-insensitive por codigo
      nome: 'Capa Customizada',
      categoria: 'Capas & Películas',
      tipo: 'acessorio',
      quantidade: 3,
      estoqueMinimo: 1,
      precoCusto: 15,
      precoVenda: 55,
      foto: 'foto_usuario',
      ativo: true,
      criadoEm: '2026-12-05',
      atualizadoEm: '2026-12-05',
    },
  ];

  const mesclado = mesclarCatalogoPadraoSemDuplicar(existentes, novos);
  assert.equal(mesclado.length, existentes.length + 10);
  const capaCustom = mesclado.find((i) => i.id === 'item_custom_1');
  assert.equal(capaCustom?.foto, 'foto_usuario');

  const seed = criarSeedDemonstracao();
  assert.equal(seed.estoque.length, 40);
  const iphone11Tela = seed.estoque.find((i) => i.id === 'est_1');
  assert.ok(iphone11Tela);
  assert.notEqual(iphone11Tela.foto, FOTOS_PADRAO_ESTOQUE['TEL-A54-OLED']);
});

test('catalogo expandido v3 adiciona mais 18 pecas, acessorios e servicos com fotos locais validas e sem duplicar', () => {
  const novos = criarItensCatalogoExpandidoV3('2026-12-06');
  assert.equal(novos.length, 18);
  assert.equal(novos.filter((i) => i.tipo === 'peca').length, 6);
  assert.equal(novos.filter((i) => i.tipo === 'acessorio').length, 6);
  assert.equal(novos.filter((i) => i.tipo === 'servico').length, 6);

  const pastaImagens = path.resolve(import.meta.dirname, '..', 'public');
  for (const item of novos) {
    assert.ok(item.foto && item.foto.startsWith('/imagens-padrao/'), `Foto invalida em ${item.codigo}`);
    const arquivo = path.join(pastaImagens, item.foto.replace(/^\//, ''));
    assert.ok(fs.existsSync(arquivo), `Arquivo de imagem ausente: ${arquivo}`);
    const stat = fs.statSync(arquivo);
    assert.ok(stat.size > 0 && stat.size <= 35 * 1024, `Tamanho fora do limite em ${arquivo}: ${stat.size} bytes`);
  }

  const existentes: ItemEstoque[] = [
    {
      ...novos[0], // duplicata por id (est_23)
      precoVenda: 999,
    },
    {
      id: 'item_custom_v3_1',
      codigo: 'car-veic-36w', // duplicata case-insensitive por codigo
      nome: 'Carregador Customizado',
      categoria: 'Cabos & Carregadores',
      tipo: 'acessorio',
      quantidade: 2,
      estoqueMinimo: 1,
      precoCusto: 20,
      precoVenda: 65,
      foto: 'foto_usuario_v3',
      ativo: true,
      criadoEm: '2026-12-05',
      atualizadoEm: '2026-12-05',
    },
  ];

  const mesclado = mesclarCatalogoPadraoSemDuplicar(existentes, novos);
  assert.equal(mesclado.length, existentes.length + 16);
  const custom = mesclado.find((i) => i.id === 'item_custom_v3_1');
  assert.equal(custom?.foto, 'foto_usuario_v3');

  const seed = criarSeedDemonstracao();
  assert.equal(seed.estoque.length, 40);
  const idsUnicos = new Set(seed.estoque.map((i) => i.id));
  const codigosUnicos = new Set(seed.estoque.map((i) => i.codigo.trim().toUpperCase()));
  assert.equal(idsUnicos.size, 40);
  assert.equal(codigosUnicos.size, 40);
  assert.equal(seed.estoque.filter((i) => i.tipo === 'peca').length, 15);
  assert.equal(seed.estoque.filter((i) => i.tipo === 'acessorio').length, 13);
  assert.equal(seed.estoque.filter((i) => i.tipo === 'servico').length, 12);
});

test('Auditoria de Hooks React: nenhum hook apos if (!visivel) return null nos componentes TSX', () => {
  const srcDir = path.resolve(import.meta.dirname, '..', 'src');
  const arquivosTsx: string[] = [];

  function coletarTsx(dir: string) {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        coletarTsx(full);
      } else if (ent.name.endsWith('.tsx')) {
        arquivosTsx.push(full);
      }
    }
  }
  coletarTsx(srcDir);

  const hookRegex =
    /\b(?:useState|useEffect|useMemo|useCallback|useRef|useVoltarHierarquico)\s*\(/;

  for (const arq of arquivosTsx) {
    const linhas = fs.readFileSync(arq, 'utf8').split(/\r?\n/);
    let linhaRetorno = 0;
    for (let i = 0; i < linhas.length; i++) {
      const linha = linhas[i];
      if (linhaRetorno === 0 && /^\s*if\s*\(\s*!visivel\b.*return\s+null\s*;/.test(linha)) {
        linhaRetorno = i + 1;
        continue;
      }
      if (linhaRetorno > 0 && hookRegex.test(linha)) {
        assert.fail(
          `Arquivo ${path.basename(arq)} declara hook na linha ${i + 1} apos retorno antecipado na linha ${linhaRetorno}: ${linha.trim()}`
        );
      }
    }
  }
});

test('Auditoria de isolamento: zero referencias a outros projetos, Sentry ou Gemini', () => {
  const raiz = path.resolve(import.meta.dirname, '..');
  const termosProibidos = [
    '@sentry',
    '@google/genai',
    'adega-delivery-pdv',
    'estoque-mobile-eight',
  ];

  const arquivos: string[] = [
    path.join(raiz, 'package.json'),
    path.join(raiz, 'index.html'),
  ];

  function coletarTs(dir: string) {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true })) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) {
        coletarTs(full);
      } else if (/\.(ts|tsx|css)$/.test(ent.name)) {
        arquivos.push(full);
      }
    }
  }
  coletarTs(path.join(raiz, 'src'));

  for (const arq of arquivos) {
    const conteudo = fs.readFileSync(arq, 'utf8').toLowerCase();
    for (const termo of termosProibidos) {
      assert.equal(
        conteudo.includes(termo),
        false,
        `Arquivo ${arq} nao pode conter referencia proibida: ${termo}`
      );
    }
  }
});

test('Seguranca de senhas: politica forte no cliente e servidor + PBKDF2-SHA256 210k', () => {
  assert.equal(validarPoliticaSenha('1234', 'paulo').valido, false);
  assert.equal(validarPoliticaSenha('abcdefgh', 'paulo').valido, false);
  assert.equal(validarPoliticaSenha('admin123', 'admin').valido, false);
  assert.equal(validarPoliticaSenha('paulo2026', 'paulo').valido, false);
  assert.equal(validarPoliticaSenha('Oficina2026', 'paulo').valido, true);

  assert.equal(validarPoliticaSenhaServidor('12345678', 'dono').valido, false);
  assert.equal(validarPoliticaSenhaServidor('TechOS@2026', 'dono').valido, true);

  const hash = criarHashSenhaPbkdf2('Oficina@2026');
  assert.ok(hash.startsWith('pbkdf2_sha256$210000$'));
  assert.equal(verificarHashSenhaPbkdf2('Oficina@2026', hash), true);
  assert.equal(verificarHashSenhaPbkdf2('SenhaErrada1', hash), false);

  const original = {
    id: 'm1',
    nome: 'Tecnico',
    senhaHash: 'abc',
    senhaSalt: 'def',
  };
  const limpo = sanitizeUserForSession(original);
  assert.equal('senhaHash' in limpo, false);
  assert.equal('senhaSalt' in limpo, false);
  assert.equal(original.senhaHash, 'abc');
});

test('Seguranca de imagens: bloqueia SVG XSS e valida magic bytes PNG reais', () => {
  const svgBase64 = Buffer.from('<svg onload="alert(1)"><script>alert(1)</script></svg>').toString(
    'base64'
  );
  const resSvg = validarDataUrlImagemSegura(`data:image/svg+xml;base64,${svgBase64}`);
  assert.equal(resSvg.valido, false);

  const svgFalsificadoComoPng = validarDataUrlImagemSegura(`data:image/png;base64,${svgBase64}`);
  assert.equal(svgFalsificadoComoPng.valido, false);

  const pngValido1x1 = new Uint8Array([
    0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
    0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
    0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01,
    0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4, 0x89,
  ]);
  const resPng = validarImagemBinariaSegura(pngValido1x1);
  assert.equal(resPng.valido, true);
  assert.equal(resPng.mimeType, 'image/png');
  assert.equal(resPng.width, 1);
  assert.equal(resPng.height, 1);
});

test('Seguranca lockout e alvo estrito do banco Firestore ai-studio-9e85a6f9-5799-4312-8468-162bb462d926', () => {
  const agora = Date.now();
  const bloqueado = normalizarEstadoLockout(
    { tentativas: 5, bloqueadoAte: agora + 60000, atualizadoEm: agora },
    agora
  );
  assert.ok(bloqueado.segundosRestantes > 0);

  const revogado = escolherEstadoLockout(
    bloqueado,
    { tentativas: 0, bloqueadoAte: 0, atualizadoEm: agora + 1000, revogadoEm: agora + 1000 },
    agora + 1500,
    agora + 1000
  );
  assert.equal(revogado.segundosRestantes, 0);
  assert.equal(revogado.tentativas, 0);

  const dbEsperado = 'ai-studio-9e85a6f9-5799-4312-8468-162bb462d926';
  assert.equal(obterDatabaseId(), dbEsperado);

  const raiz = path.resolve(import.meta.dirname, '..');
  const firebaseJson = JSON.parse(fs.readFileSync(path.join(raiz, 'firebase.json'), 'utf8'));
  assert.equal(firebaseJson.firestore.database, dbEsperado);

  const appletCfg = JSON.parse(
    fs.readFileSync(path.join(raiz, 'firebase-applet-config.json'), 'utf8')
  );
  assert.equal(appletCfg.projectId, 'gen-lang-client-0672680374');
  assert.equal(appletCfg.firestoreDatabaseId, dbEsperado);

  const rules = fs.readFileSync(path.join(raiz, 'firestore.rules'), 'utf8');
  assert.equal(rules.includes('allow read: if true'), false);
  assert.equal(rules.includes('allow write: if true'), false);
  assert.ok(rules.includes('match /controle_login/{docId}'));
  assert.ok(rules.includes('match /credenciais_acesso/{docId}'));
  assert.ok(rules.includes('match /config_sistema/{docId}'));
  assert.ok(rules.includes('allow read, write: if false;'));
});

test('Catalogo padrao (seed + v2 + v3): todos os 40 itens possuem foto valida local', () => {
  const raiz = path.resolve(import.meta.dirname, '..');
  const seed = criarSeedDemonstracao();
  const v2 = criarItensCatalogoExpandidoV2();
  const v3 = criarItensCatalogoExpandidoV3();

  assert.equal(seed.estoque.length, 40);
  assert.equal(v2.length, 12);
  assert.equal(v3.length, 18);

  const catalogoCompleto = [...seed.estoque, ...v2, ...v3];
  for (const item of catalogoCompleto) {
    assert.ok(
      item.foto && item.foto.startsWith('/imagens-padrao/'),
      `Item ${item.id} (${item.nome}) deve possuir foto padrao local`
    );
    const caminhoArquivo = path.join(raiz, 'public', item.foto.replace(/^\//, ''));
    assert.equal(
      fs.existsSync(caminhoArquivo),
      true,
      `Arquivo de foto nao encontrado: ${caminhoArquivo}`
    );
    const bytes = new Uint8Array(fs.readFileSync(caminhoArquivo));
    const check = validarImagemBinariaSegura(bytes);
    assert.equal(
      check.valido,
      true,
      `Foto invalida em ${caminhoArquivo}: ${check.erro || 'desconhecido'}`
    );
  }
});

test('RBAC Admin vs Loja/Funcionario: bloqueia financeiro/config e impede escalacao por localStorage', () => {
  assert.equal(resolverRolePorCargo('Dono / Administrador'), 'dono');
  assert.equal(resolverRolePorCargo('Loja / Funcionário'), 'loja');
  assert.equal(resolverRolePorCargo('Atendente / Caixa'), 'atendente');
  assert.equal(resolverRolePorCargo('Técnico'), 'tecnico');

  // Loja/Funcionário pode vender e atender OS/Caixa/Clientes, mas NUNCA acessa financeiro/estoque/admin
  assert.equal(PERMISSOES_LOJA_FUNCIONARIO_PADRAO.abrir_os, true);
  assert.equal(PERMISSOES_LOJA_FUNCIONARIO_PADRAO.vender_balcao, true);
  assert.equal(PERMISSOES_LOJA_FUNCIONARIO_PADRAO.gestao_caixa, true);
  assert.equal(PERMISSOES_LOJA_FUNCIONARIO_PADRAO.ver_relatorios, false);
  assert.equal(PERMISSOES_LOJA_FUNCIONARIO_PADRAO.configuracoes, false);
  assert.equal(PERMISSOES_LOJA_FUNCIONARIO_PADRAO.estornar_venda, false);
  assert.equal(PERMISSOES_LOJA_FUNCIONARIO_PADRAO.gerenciar_estoque, false);
  assert.equal(PERMISSOES_LOJA_FUNCIONARIO_PADRAO.dar_desconto, false);

  // Mesmo se a equipe local tentar conceder permissoes de dono no mesmo ID, a claim `role: loja` prevalece
  const equipeManipulada = [
    {
      id: 'membro_loja',
      nome: 'Loja Falsificada',
      cargo: 'Dono / Administrador' as const,
      usuario: 'loja',
      ativo: true,
      permissoes: { ...PERMISSOES_DONO_PADRAO },
      dataCadastro: '2026-01-01',
    },
  ];
  const membroSessaoLoja = montarMembroDaSessao(
    {
      uid: 'uid_loja',
      role: 'loja',
      lojaId: 'loja-matriz',
      lojaNome: 'Assistencia',
      nome: 'Loja / Funcionário',
      usuario: 'loja',
      operadorId: 'membro_loja',
    },
    equipeManipulada
  );
  assert.equal(membroSessaoLoja.cargo, 'Loja / Funcionário');
  assert.equal(membroSessaoLoja.permissoes.ver_relatorios, false);
  assert.equal(membroSessaoLoja.permissoes.configuracoes, false);
  assert.equal(membroSessaoLoja.permissoes.gerenciar_estoque, false);
  assert.equal(membroSessaoLoja.permissoes.vender_balcao, true);
});

test('Medidor de forca de senha, limite de tentativas e deteccao de dispositivo', () => {
  assert.equal(MAX_TENTATIVAS_LOGIN, 5);

  const vazia = avaliarForcaSenha('');
  assert.equal(vazia.pontos, 0);
  assert.equal(vazia.nivel, 'fraca');

  const comum = avaliarForcaSenha('12345678');
  assert.equal(comum.nivel, 'fraca');
  assert.equal(comum.pontos, 1);

  const media = avaliarForcaSenha('oficina2');
  assert.equal(media.nivel, 'media');
  assert.equal(media.pontos, 2);

  const forte = avaliarForcaSenha('TechOS@2026!');
  assert.equal(forte.nivel, 'forte');
  assert.equal(forte.pontos, 4);

  const dispositivo = obterDescricaoDispositivo();
  assert.equal(typeof dispositivo, 'string');
  assert.ok(dispositivo.length > 0);

  const raiz = path.resolve(import.meta.dirname, '..');
  const gateCode = fs.readFileSync(
    path.join(raiz, 'src', 'components', 'TelaLoginGate.tsx'),
    'utf8'
  );
  assert.equal(gateCode.includes('Acesso direto'), false);
  assert.equal(gateCode.includes('Modo Local no PC'), false);
  assert.equal(gateCode.includes('Primeiro Acesso'), false);
  assert.equal(gateCode.includes('Portal Admin'), false);
});

test('Isolamento do Programador: Admin da loja nao ve sessoes nem auditoria do Master', () => {
  const master = 'rodrigo.souza';
  assert.equal(isRegistroDoProgramador({ role: 'master', usuario: 'x' }, master), true);
  assert.equal(isRegistroDoProgramador({ operadorId: 'master_programador' }, master), true);
  assert.equal(isRegistroDoProgramador({ acao: 'LOGIN_MASTER_SUCESSO' }, master), true);
  assert.equal(isRegistroDoProgramador({ acao: 'MASTER_CONFIGUROU_ACESSO' }, master), true);
  // Tentativa falha na tela normal usando o usuario do Programador
  assert.equal(
    isRegistroDoProgramador({ acao: 'LOGIN_FALHA', usuario: 'rodrigo.souza', role: '' }, master),
    true
  );
  // Registros legitimos da loja continuam visiveis para o Admin
  assert.equal(
    isRegistroDoProgramador({ acao: 'LOGIN_SUCESSO', usuario: 'admin', role: 'dono' }, master),
    false
  );
  assert.equal(
    isRegistroDoProgramador({ acao: 'LOGIN_FALHA', usuario: 'rodrigo', role: '' }, master),
    false
  );
  assert.equal(isRegistroDoProgramador({ operadorId: 'membro_loja', role: 'loja' }, master), false);
});

test('Separacao de Servicos vs Acessorios/Pecas: servicos exibidos apenas na OS e Orcamento Rapido', () => {
  const raiz = path.resolve(import.meta.dirname, '..');
  const appCode = fs.readFileSync(path.join(raiz, 'src', 'App.tsx'), 'utf8');
  const osModalCode = fs.readFileSync(
    path.join(raiz, 'src', 'components', 'OrdemServicoModal.tsx'),
    'utf8'
  );
  const cadastroModalCode = fs.readFileSync(
    path.join(raiz, 'src', 'components', 'CadastroItemModal.tsx'),
    'utf8'
  );

  // PDV e Estoque bloqueiam tipo === 'servico'
  assert.ok(appCode.includes("if (prod.tipo === 'servico')"));
  assert.ok(appCode.includes("e.tipo !== 'servico'"));
  assert.ok(appCode.includes("it.tipo !== 'servico'"));
  // Ordem de Servico possui aba dedicada para Servicos e cadastro direto de servico
  assert.ok(osModalCode.includes('filtroCatalogoOs'));
  assert.ok(osModalCode.includes('Novo Serviço'));
  // Modal de cadastro diferencia estoque fisico de servico
  assert.ok(cadastroModalCode.includes('modoCatalogo'));
});

test('Permissoes granulares da Conta da Loja: Admin escolhe funcoes na nuvem sem liberar configuracoes', () => {
  const totalItens = CATALOGO_PERMISSOES_ASSISTENCIA.reduce((a, c) => a + c.itens.length, 0);
  assert.equal(totalItens, 19);

  // Servidor sanitiza e bloqueia escalacao de `configuracoes` para role loja
  const sanitizadas = sanitizarPermissoesOperadorServidor(
    {
      ...PERMISSOES_LOJA_FUNCIONARIO_PADRAO,
      dar_desconto: true,
      gerenciar_estoque: true,
      repor_estoque: true,
      configuracoes: true, // tentativa bloqueada para nao-admin
    },
    'loja'
  );
  assert.ok(sanitizadas);
  assert.equal(sanitizadas.dar_desconto, true);
  assert.equal(sanitizadas.gerenciar_estoque, true);
  assert.equal(sanitizadas.repor_estoque, true);
  assert.equal(sanitizadas.configuracoes, false);

  const resolvidasBoot = resolverPermissoesSalvasBootstrap(
    { lojaPermissoes: sanitizadas },
    null,
    'membro_loja',
    'loja'
  );
  assert.equal(resolvidasBoot?.gerenciar_estoque, true);
  assert.equal(resolvidasBoot?.configuracoes, false);

  // montarMembroDaSessao aplica as permissoes assinadas pelo servidor
  const membroLojaCustom = montarMembroDaSessao(
    {
      uid: 'uid_loja',
      role: 'loja',
      lojaId: 'loja-matriz',
      lojaNome: 'Assistencia',
      nome: 'Loja / Funcionário',
      usuario: 'loja',
      operadorId: 'membro_loja',
      permissoes: resolvidasBoot,
    },
    []
  );
  assert.equal(membroLojaCustom.permissoes.dar_desconto, true);
  assert.equal(membroLojaCustom.permissoes.gerenciar_estoque, true);
  assert.equal(membroLojaCustom.permissoes.configuracoes, false);

  const normalizadas = normalizarPermissoesMembro({ vender_balcao: false }, undefined, true);
  assert.equal(normalizadas.vender_balcao, false);
  assert.equal(normalizadas.abrir_os, true);
  assert.equal(normalizadas.configuracoes, false);
});

test('Diferenciais: Calculadora de Risco, Central Anti-Abandono (Art. 1.275), Etiqueta Bancada e Manual Completo', () => {
  // 1. Calculadora de precificacao segura com reserva de risco
  const calc = calcularPrecoSeguroReparo({
    custoPeca: 200,
    freteInsumos: 20,
    riscoBancadaPct: 25, // OLED curvo
    taxaMaquininhaImpostoPct: 5,
    comissaoTecnicoPct: 15,
    margemLiquidaDesejadaPct: 30,
  });
  assert.equal(calc.custoDiretoTotal, 220);
  assert.equal(calc.reservaRiscoReais, 55);
  assert.ok(calc.precoRecomendado > calc.precoMinimoEmpate);
  assert.ok(calc.lucroLiquidoLoja > 0);

  // 2. Central Anti-Abandono e mensagem legal 90+ dias
  const seed = criarSeedDemonstracao();
  const osAbandonada = {
    ...seed.ordens[0],
    status: 'pronto' as const,
    dataAbertura: '2026-01-01',
    dataConclusao: '2026-01-05',
    valorRestante: 320,
  };
  const dias = calcularDiasRetencaoOs(osAbandonada, '2026-04-20');
  assert.equal(dias, 105);
  assert.equal(classificarFaixaAbandono(10), 'recente');
  assert.equal(classificarFaixaAbandono(20), 'lembrete_15');
  assert.equal(classificarFaixaAbandono(45), 'guarda_30');
  assert.equal(classificarFaixaAbandono(105), 'juridico_90');

  const msgLegal = montarMensagemAntiAbandonoWhatsApp(
    osAbandonada,
    criarConfigPadrao(),
    dias,
    225,
    true
  );
  assert.ok(msgLegal.includes('1.275'));
  assert.ok(msgLegal.includes('15 (quinze) dias'));

  // 3. Etiqueta de bancada e Manual Interativo com busca
  const raiz = path.resolve(import.meta.dirname, '..');
  const imprimirCode = fs.readFileSync(
    path.join(raiz, 'src', 'components', 'ImprimirOsModal.tsx'),
    'utf8'
  );
  const manualCode = fs.readFileSync(
    path.join(raiz, 'src', 'components', 'ManualUsuarioModal.tsx'),
    'utf8'
  );
  assert.ok(imprimirCode.includes('etiqueta_bancada'));
  assert.ok(manualCode.includes('Manual Interativo'));
  assert.ok(manualCode.includes('termoBusca'));
});

test('PIX QR Code no Cupom/PDV, Dividir Conta, Config Fiscal NFC-e e Importador XML NF-e', () => {
  const xmlExemplo = `
    <nfeProc><NFe><infNFe>
      <ide><nNF>4589</nNF></ide>
      <emit><xNome>Distribuidora TechParts Ltda</xNome></emit>
      <det nItem="1">
        <prod>
          <cProd>TEL-A54</cProd>
          <cEAN>7891234567890</cEAN>
          <xProd>Tela Samsung A54 OLED</xProd>
          <qCom>5.0000</qCom>
          <vUnCom>195.50</vUnCom>
        </prod>
      </det>
    </infNFe></NFe></nfeProc>
  `;
  const resXml = parseXmlNfeReposicao(xmlExemplo);
  assert.equal(resXml.fornecedor, 'Distribuidora TechParts Ltda');
  assert.equal(resXml.numeroNota, '4589');
  assert.equal(resXml.itens.length, 1);
  assert.equal(resXml.itens[0].ean, '7891234567890');
  assert.equal(resXml.itens[0].quantidade, 5);
  assert.equal(resXml.itens[0].valorUnitario, 195.5);

  const raiz = path.resolve(import.meta.dirname, '..');
  const cupomCode = fs.readFileSync(
    path.join(raiz, 'src', 'components', 'CupomVendaModal.tsx'),
    'utf8'
  );
  const pdvCode = fs.readFileSync(
    path.join(raiz, 'src', 'components', 'CaixaPdvLateralPanel.tsx'),
    'utf8'
  );
  const cfgCode = fs.readFileSync(
    path.join(raiz, 'src', 'components', 'ConfiguracoesModal.tsx'),
    'utf8'
  );

  assert.ok(cupomCode.includes('PAGUE COM PIX QR CODE'));
  assert.ok(cupomCode.includes('onAbrirConfigPix'));
  assert.ok(cupomCode.includes('Enviar no WhatsApp'));
  assert.ok(pdvCode.includes('dividirPessoas'));
  assert.ok(pdvCode.includes('cpfNaNota'));
  assert.ok(cfgCode.includes("aba === 'fiscal'"));
  assert.ok(cfgCode.includes('Habilitar Módulo Fiscal NFC-e'));
});

test('Ecossistema Fiscal (Focus NFe / Nuvem Fiscal), PIX Automático, Maquininha em Nuvem e Display PIX', () => {
  const raiz = path.resolve(import.meta.dirname, '..');
  const arquivosEsperados = [
    'api/nfce.js',
    'api/pix-online.js',
    'api/maquininha.js',
    'api/display-pix.js',
    'src/lib/focusNfeService.ts',
    'src/lib/pixOnlineClient.ts',
    'src/lib/maquininhaClient.ts',
    'src/lib/displayPixClient.ts',
    'src/components/ConfigPixOnlineModal.tsx',
    'src/components/ConfigMaquininhaModal.tsx',
    'src/components/ConfigDisplayPixModal.tsx',
    'src/components/CobrancaPixOnlineBox.tsx',
    'src/components/CobrancaMaquininhaBox.tsx',
  ];

  for (const rel of arquivosEsperados) {
    assert.ok(fs.existsSync(path.join(raiz, rel)), `Arquivo esperado ausente: ${rel}`);
  }

  const nfceApi = fs.readFileSync(path.join(raiz, 'api', 'nfce.js'), 'utf8');
  assert.ok(nfceApi.includes('nuvem_fiscal') && nfceApi.includes('focus_nfe'));

  const cupomCode = fs.readFileSync(
    path.join(raiz, 'src', 'components', 'CupomVendaModal.tsx'),
    'utf8'
  );
  assert.ok(cupomCode.includes('emitirNfceVenda'));
  assert.ok(cupomCode.includes('consultarNfceVenda'));
  assert.ok(cupomCode.includes('cancelarNfceVenda'));
});

test('Multi-loja: links exclusivos (?loja=slug), isolamento e UnrecognizedLinkView', () => {
  const raiz = path.resolve(import.meta.dirname, '..');
  assert.ok(fs.existsSync(path.join(raiz, 'src', 'components', 'UnrecognizedLinkView.tsx')));
  const authClientCode = fs.readFileSync(
    path.join(raiz, 'src', 'lib', 'authClient.ts'),
    'utf8'
  );
  const authApiCode = fs.readFileSync(path.join(raiz, 'api', 'auth.js'), 'utf8');
  const masterCode = fs.readFileSync(
    path.join(raiz, 'src', 'components', 'PainelProgramadorView.tsx'),
    'utf8'
  );

  assert.ok(authClientCode.includes('extrairLojaDaUrl'));
  assert.ok(authClientCode.includes('normalizarSlugLoja'));
  assert.ok(authApiCode.includes('listar_lojas_master'));
  assert.ok(authApiCode.includes('criar_loja_master'));
  assert.ok(authApiCode.includes('atualizar_loja_master'));
  assert.ok(authApiCode.includes('excluir_loja_master'));
  assert.ok(authApiCode.includes('verificarLojaAutorizada'));
  assert.ok(masterCode.includes('Copiar Link'));
  assert.ok(masterCode.includes('Nova Loja Cliente'));
});
