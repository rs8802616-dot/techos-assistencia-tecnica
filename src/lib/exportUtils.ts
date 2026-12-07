import { Cliente, ItemEstoque, LogAuditoria, OrdemServico, Venda } from '../types';
import { formatarNumeroOs, formatarNumeroVenda, STATUS_OS_META } from '../utils/formatters';
import { obterDataLocalISO } from './dateUtils';

export function sanitizarCelulaCSV(val: unknown): string {
  const bruto = String(val ?? '').replace(/\r?\n/g, ' ');
  const trimEsquerda = bruto.replace(/^[ ]+/, '');
  const ehNumeroNegativoSimples = /^-\d+(?:[.,]\d+)?$/.test(trimEsquerda);
  const perigoso =
    /^[=+@\t\r]/.test(trimEsquerda) || (trimEsquerda.startsWith('-') && !ehNumeroNegativoSimples);
  const seguro = perigoso ? `'${bruto}` : bruto;
  return `"${seguro.replace(/"/g, '""')}"`;
}

function baixarArquivo(conteudo: string, nomeArquivo: string, mimeType: string) {
  const blob = new Blob(['\uFEFF' + conteudo], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = nomeArquivo;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function exportarOrdensServicoCSV(ordens: OrdemServico[]): void {
  const cabecalho = [
    'Numero OS',
    'Status',
    'Prioridade',
    'Data Abertura',
    'Previsao Entrega',
    'Cliente',
    'Telefone',
    'Aparelho',
    'Marca',
    'Modelo',
    'IMEI / Serie',
    'Defeito Relatado',
    'Tecnico',
    'Valor Pecas',
    'Valor Servicos',
    'Desconto',
    'Sinal Pago',
    'Valor Total',
    'Pago',
  ].join(';');

  const linhas = ordens.map((os) =>
    [
      sanitizarCelulaCSV(formatarNumeroOs(os.numero)),
      sanitizarCelulaCSV(STATUS_OS_META[os.status]?.label || os.status),
      sanitizarCelulaCSV(os.prioridade),
      sanitizarCelulaCSV(os.dataAbertura),
      sanitizarCelulaCSV(os.previsaoEntrega || ''),
      sanitizarCelulaCSV(os.clienteNome),
      sanitizarCelulaCSV(os.clienteTelefone),
      sanitizarCelulaCSV(os.aparelho.tipo),
      sanitizarCelulaCSV(os.aparelho.marca),
      sanitizarCelulaCSV(os.aparelho.modelo),
      sanitizarCelulaCSV(os.aparelho.imeiOuSerie || ''),
      sanitizarCelulaCSV(os.defeitoRelatado),
      sanitizarCelulaCSV(os.tecnicoNome || ''),
      os.valorPecas.toFixed(2).replace('.', ','),
      os.valorServicos.toFixed(2).replace('.', ','),
      os.desconto.toFixed(2).replace('.', ','),
      os.sinalPago.toFixed(2).replace('.', ','),
      os.valorTotal.toFixed(2).replace('.', ','),
      sanitizarCelulaCSV(os.pago ? 'Sim' : 'Nao'),
    ].join(';')
  );

  baixarArquivo(
    [cabecalho, ...linhas].join('\n'),
    `ordens_servico_${obterDataLocalISO()}.csv`,
    'text/csv;charset=utf-8;'
  );
}

export function exportarVendasCSV(vendas: Venda[]): void {
  const cabecalho = [
    'Numero',
    'Origem',
    'OS',
    'Data',
    'Hora',
    'Cliente',
    'Operador',
    'Forma Pagamento',
    'Status',
    'Subtotal',
    'Desconto',
    'Valor Total',
    'Custo Total',
    'Lucro',
    'Itens',
  ].join(';');

  const linhas = vendas.map((v) => {
    const custo = v.itens.reduce((acc, it) => acc + (Number(it.preco_custo) || 0) * it.quantidade, 0);
    const estornada = v.status === 'estornada';
    const total = estornada ? 0 : v.valorTotal;
    const custoFinal = estornada ? 0 : custo;
    const lucro = total - custoFinal;
    const descItens = v.itens.map((i) => `${i.quantidade}x ${i.nome}`).join(' | ');
    return [
      sanitizarCelulaCSV(formatarNumeroVenda(v.numeroVenda)),
      sanitizarCelulaCSV(v.origem === 'os' ? 'Ordem de Servico' : 'Balcao'),
      sanitizarCelulaCSV(v.osNumero ? formatarNumeroOs(v.osNumero) : ''),
      sanitizarCelulaCSV(v.data),
      sanitizarCelulaCSV(v.hora),
      sanitizarCelulaCSV(v.clienteNome || 'Consumidor'),
      sanitizarCelulaCSV(v.operadorNome),
      sanitizarCelulaCSV(v.formaPagamento.toUpperCase()),
      sanitizarCelulaCSV(v.status.toUpperCase()),
      (estornada ? 0 : v.subtotal).toFixed(2).replace('.', ','),
      (estornada ? 0 : v.desconto).toFixed(2).replace('.', ','),
      total.toFixed(2).replace('.', ','),
      custoFinal.toFixed(2).replace('.', ','),
      lucro.toFixed(2).replace('.', ','),
      sanitizarCelulaCSV(descItens),
    ].join(';');
  });

  baixarArquivo(
    [cabecalho, ...linhas].join('\n'),
    `vendas_assistencia_${obterDataLocalISO()}.csv`,
    'text/csv;charset=utf-8;'
  );
}

export function exportarEstoqueCSV(estoque: ItemEstoque[]): void {
  const cabecalho = [
    'Codigo',
    'Nome',
    'Tipo',
    'Categoria',
    'Marca',
    'Modelo Compativel',
    'Localizacao',
    'Quantidade',
    'Estoque Minimo',
    'Preco Custo',
    'Preco Venda',
    'Fornecedor',
  ].join(';');

  const linhas = estoque.map((p) =>
    [
      sanitizarCelulaCSV(p.codigo),
      sanitizarCelulaCSV(p.nome),
      sanitizarCelulaCSV(p.tipo),
      sanitizarCelulaCSV(p.categoria),
      sanitizarCelulaCSV(p.marca || ''),
      sanitizarCelulaCSV(p.modeloCompativel || ''),
      sanitizarCelulaCSV(p.localizacao || ''),
      p.estoqueIlimitado ? 'ILIMITADO' : String(p.quantidade),
      String(p.estoqueMinimo),
      p.precoCusto.toFixed(2).replace('.', ','),
      p.precoVenda.toFixed(2).replace('.', ','),
      sanitizarCelulaCSV(p.fornecedor || ''),
    ].join(';')
  );

  baixarArquivo(
    [cabecalho, ...linhas].join('\n'),
    `estoque_assistencia_${obterDataLocalISO()}.csv`,
    'text/csv;charset=utf-8;'
  );
}

export function exportarClientesCSV(clientes: Cliente[]): void {
  const cabecalho = ['Nome', 'Telefone', 'CPF/CNPJ', 'Endereco', 'Saldo Devedor', 'Limite'].join(';');
  const linhas = clientes.map((c) =>
    [
      sanitizarCelulaCSV(c.nome),
      sanitizarCelulaCSV(c.telefone),
      sanitizarCelulaCSV(c.cpfOuCnpj || ''),
      sanitizarCelulaCSV(c.endereco || ''),
      (Number(c.saldoDevedorTotal) || 0).toFixed(2).replace('.', ','),
      (Number(c.limiteFiado) || 0).toFixed(2).replace('.', ','),
    ].join(';')
  );

  baixarArquivo(
    [cabecalho, ...linhas].join('\n'),
    `clientes_assistencia_${obterDataLocalISO()}.csv`,
    'text/csv;charset=utf-8;'
  );
}

export interface LinhaProducaoTecnicoCSV {
  nome: string;
  cargo: string;
  totalOs: number;
  emAberto: number;
  concluidas: number;
  retornos: number;
  receitaServicos: number;
  receitaPecas: number;
  receitaTotal: number;
  percentualComissao: number;
  comissaoEstimada: number;
}

export function exportarProducaoTecnicosCSV(linhasDados: LinhaProducaoTecnicoCSV[]): void {
  const cabecalho = [
    'Tecnico',
    'Cargo',
    'OS Atribuidas',
    'Em Bancada',
    'Concluidas',
    'Retornos Garantia',
    'Receita Servicos',
    'Receita Pecas',
    'Receita Total',
    'Comissao (%)',
    'Comissao Estimada',
  ].join(';');

  const linhas = linhasDados.map((r) =>
    [
      sanitizarCelulaCSV(r.nome),
      sanitizarCelulaCSV(r.cargo),
      String(r.totalOs),
      String(r.emAberto),
      String(r.concluidas),
      String(r.retornos),
      r.receitaServicos.toFixed(2).replace('.', ','),
      r.receitaPecas.toFixed(2).replace('.', ','),
      r.receitaTotal.toFixed(2).replace('.', ','),
      r.percentualComissao.toFixed(1).replace('.', ','),
      r.comissaoEstimada.toFixed(2).replace('.', ','),
    ].join(';')
  );

  baixarArquivo(
    [cabecalho, ...linhas].join('\n'),
    `producao_tecnicos_${obterDataLocalISO()}.csv`,
    'text/csv;charset=utf-8;'
  );
}

export function exportarAuditoriaCSV(logs: LogAuditoria[]): void {
  const cabecalho = ['Data/Hora', 'Operador', 'Acao', 'Detalhes'].join(';');
  const linhas = logs.map((l) =>
    [
      sanitizarCelulaCSV(l.dataHora),
      sanitizarCelulaCSV(l.operadorNome),
      sanitizarCelulaCSV(l.acao),
      sanitizarCelulaCSV(l.detalhes),
    ].join(';')
  );

  baixarArquivo(
    [cabecalho, ...linhas].join('\n'),
    `auditoria_assistencia_${obterDataLocalISO()}.csv`,
    'text/csv;charset=utf-8;'
  );
}
