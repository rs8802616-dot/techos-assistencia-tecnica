import React, { useMemo, useState } from 'react';
import { Check, FileCode2, PackagePlus, Plus, Search, Trash2, X } from 'lucide-react';
import { ItemEstoque } from '../types';
import { EntradaReposicaoEstoque } from '../lib/localDatabase';
import { formatarMoeda } from '../utils/formatters';
import { useVoltarHierarquico } from '../hooks/useVoltarHierarquico';

export interface ItemXmlNfeExtraido {
  codigo: string;
  ean: string;
  nome: string;
  quantidade: number;
  valorUnitario: number;
}

export interface ResultadoXmlNfe {
  fornecedor: string;
  numeroNota: string;
  itens: ItemXmlNfeExtraido[];
}

function extrairTagXml(bloco: string, tag: string): string {
  const re = new RegExp(`<${tag}[^>]*>([\\s\\S]*?)</${tag}>`, 'i');
  const m = bloco.match(re);
  return m ? m[1].replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1').trim() : '';
}

export function parseXmlNfeReposicao(xmlTexto: string): ResultadoXmlNfe {
  const texto = String(xmlTexto || '');
  const emitBloco = extrairTagXml(texto, 'emit');
  const ideBloco = extrairTagXml(texto, 'ide');
  const fornecedor = extrairTagXml(emitBloco || texto, 'xNome');
  const numeroNota = extrairTagXml(ideBloco || texto, 'nNF');

  const itens: ItemXmlNfeExtraido[] = [];
  const detRegex = /<det\b[^>]*>([\s\S]*?)<\/det>/gi;
  let match: RegExpExecArray | null;
  while ((match = detRegex.exec(texto)) !== null) {
    const prodBloco = extrairTagXml(match[1], 'prod') || match[1];
    const codigo = extrairTagXml(prodBloco, 'cProd');
    const ean = extrairTagXml(prodBloco, 'cEAN');
    const nome = extrairTagXml(prodBloco, 'xProd');
    const qCom = parseFloat(extrairTagXml(prodBloco, 'qCom').replace(',', '.')) || 0;
    const vUnCom = parseFloat(extrairTagXml(prodBloco, 'vUnCom').replace(',', '.')) || 0;
    if (nome && qCom > 0) {
      itens.push({
        codigo,
        ean: ean && ean !== 'SEM GTIN' ? ean : '',
        nome,
        quantidade: qCom,
        valorUnitario: Number(vUnCom.toFixed(2)),
      });
    }
  }

  return { fornecedor, numeroNota, itens };
}

interface ReposicaoEstoqueModalProps {
  visivel: boolean;
  estoque: ItemEstoque[];
  onFechar: () => void;
  onConfirmarReposicao: (entradas: EntradaReposicaoEstoque[], fornecedorGeral: string) => void;
}

interface LinhaReposicao {
  item: ItemEstoque;
  qtdAdicionar: number;
  novoCusto: number;
  novoPrecoVenda: number;
}

export const ReposicaoEstoqueModal: React.FC<ReposicaoEstoqueModalProps> = ({
  visivel,
  estoque,
  onFechar,
  onConfirmarReposicao,
}) => {
  const [busca, setBusca] = useState('');
  const [fornecedorGeral, setFornecedorGeral] = useState('');
  const [linhas, setLinhas] = useState<LinhaReposicao[]>([]);
  const [avisoXml, setAvisoXml] = useState('');

  useVoltarHierarquico(visivel, onFechar);

  const candidatos = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    const fisicos = estoque.filter((e) => e.ativo !== false && !e.estoqueIlimitado);
    const filtrados = !termo
      ? fisicos.sort((a, b) => a.quantidade - b.quantidade)
      : fisicos.filter((e) =>
          [e.codigo, e.nome, e.marca || '', e.modeloCompativel || '', e.categoria]
            .join(' ')
            .toLowerCase()
            .includes(termo)
        );
    return filtrados.slice(0, 25);
  }, [estoque, busca]);

  if (!visivel) return null;

  const adicionarLinha = (item: ItemEstoque) => {
    setLinhas((prev) => {
      if (prev.some((l) => l.item.id === item.id)) return prev;
      return [
        ...prev,
        {
          item,
          qtdAdicionar: Math.max(1, item.estoqueMinimo - item.quantidade + 2, 1),
          novoCusto: item.precoCusto,
          novoPrecoVenda: item.precoVenda,
        },
      ];
    });
  };

  const carregarItensCriticos = () => {
    setAvisoXml('');
    const criticos = estoque.filter(
      (e) => e.ativo !== false && !e.estoqueIlimitado && e.quantidade <= e.estoqueMinimo
    );
    setLinhas(
      criticos.map((item) => ({
        item,
        qtdAdicionar: Math.max(2, item.estoqueMinimo * 2 - item.quantidade),
        novoCusto: item.precoCusto,
        novoPrecoVenda: item.precoVenda,
      }))
    );
  };

  const handleImportarXmlNfe = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    try {
      const conteudo = await file.text();
      const parsed = parseXmlNfeReposicao(conteudo);
      if (parsed.itens.length === 0) {
        setAvisoXml('Nenhum item de produto encontrado neste XML de NF-e.');
        return;
      }
      if (parsed.fornecedor) {
        setFornecedorGeral(parsed.fornecedor);
      }

      const fisicos = estoque.filter((it) => it.ativo !== false && !it.estoqueIlimitado);
      const novasLinhas: LinhaReposicao[] = [];
      const naoEncontrados: string[] = [];

      for (const xi of parsed.itens) {
        const codAlvo = (xi.ean || xi.codigo || '').trim().toLowerCase();
        const nomeAlvo = xi.nome.trim().toLowerCase();
        const encontrado =
          fisicos.find(
            (it) =>
              codAlvo &&
              (it.codigo.toLowerCase() === codAlvo ||
                (xi.codigo && it.codigo.toLowerCase() === xi.codigo.toLowerCase()))
          ) ||
          fisicos.find(
            (it) =>
              it.nome.toLowerCase().includes(nomeAlvo.slice(0, 14)) ||
              nomeAlvo.includes(it.nome.toLowerCase().slice(0, 14))
          );

        if (encontrado) {
          const existente = novasLinhas.find((l) => l.item.id === encontrado.id);
          if (existente) {
            existente.qtdAdicionar += xi.quantidade;
          } else {
            novasLinhas.push({
              item: encontrado,
              qtdAdicionar: xi.quantidade,
              novoCusto: xi.valorUnitario > 0 ? xi.valorUnitario : encontrado.precoCusto,
              novoPrecoVenda: encontrado.precoVenda,
            });
          }
        } else {
          naoEncontrados.push(`${xi.nome} (${xi.quantidade}x)`);
        }
      }

      if (novasLinhas.length > 0) {
        setLinhas((prev) => {
          const mapa = new Map<string, LinhaReposicao>();
          for (const l of prev) mapa.set(l.item.id, l);
          for (const nl of novasLinhas) mapa.set(nl.item.id, nl);
          return Array.from(mapa.values());
        });
      }

      setAvisoXml(
        `NF-e ${parsed.numeroNota ? `#${parsed.numeroNota}` : ''} lida: ${
          novasLinhas.length
        } item(ns) vinculados ao estoque.${
          naoEncontrados.length > 0
            ? ` Não cadastrados ainda (${naoEncontrados.length}): ${naoEncontrados
                .slice(0, 3)
                .join(', ')}${naoEncontrados.length > 3 ? '...' : ''}`
            : ''
        }`
      );
    } catch {
      setAvisoXml('Não foi possível ler este arquivo XML.');
    }
  };

  const totalInvestimento = linhas.reduce((acc, l) => acc + l.qtdAdicionar * l.novoCusto, 0);

  return (
    <div className="modal-overlay" onClick={onFechar}>
      <div className="modal-container max-w-4xl space-y-3" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
          <div className="flex items-center gap-2">
            <PackagePlus className="text-sky-600" size={20} />
            <h3 className="font-black text-base text-slate-900">
              Entrada / Reposição Rápida de Peças e Acessórios
            </h3>
          </div>
          <button type="button" onClick={onFechar} className="btn-fechar-modal">
            <X size={16} />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          <div>
            <label className="rotulo-campo">Buscar Peça / Acessório para Dar Entrada</label>
            <div className="relative">
              <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
              <input
                className="input-modal pl-8"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
                placeholder="Nome, código, modelo compatível..."
              />
            </div>
          </div>
          <div>
            <label className="rotulo-campo">Fornecedor desta Compra (Opcional)</label>
            <div className="flex gap-2">
              <input
                className="input-modal"
                value={fornecedorGeral}
                onChange={(e) => setFornecedorGeral(e.target.value)}
                placeholder="Ex: Distribuidora TechPeças"
              />
              <button
                type="button"
                onClick={carregarItensCriticos}
                className="px-3 py-2 rounded-lg bg-amber-100 hover:bg-amber-200 border border-amber-300 text-amber-900 text-xs font-extrabold cursor-pointer whitespace-nowrap"
              >
                + Puxar Baixos
              </button>
              <label
                className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-sky-100 hover:bg-sky-200 border border-sky-300 text-sky-900 text-xs font-extrabold cursor-pointer whitespace-nowrap"
                title="Importar peças e custos de um arquivo XML de NF-e do fornecedor"
              >
                <FileCode2 size={14} />
                <span>XML NF-e</span>
                <input
                  type="file"
                  accept=".xml,text/xml,application/xml"
                  onChange={handleImportarXmlNfe}
                  className="hidden"
                />
              </label>
            </div>
          </div>
        </div>

        {avisoXml && (
          <div className="p-2.5 rounded-xl bg-sky-50 border border-sky-200 text-sky-950 text-xs font-bold">
            {avisoXml}
          </div>
        )}

        {/* Lista de seleção */}
        <div className="max-h-40 overflow-y-auto border border-slate-200 rounded-xl divide-y divide-slate-200 bg-slate-50">
          {candidatos.map((it) => (
            <div
              key={it.id}
              className="px-3 py-2 flex items-center justify-between gap-2 hover:bg-white text-xs"
            >
              <div className="min-w-0">
                <div className="font-bold text-slate-900 truncate">
                  {it.nome} <span className="font-mono text-slate-500">[{it.codigo}]</span>
                </div>
                <div className="text-[11px] text-slate-600">
                  Atual: <b className={it.quantidade <= it.estoqueMinimo ? 'text-red-600' : ''}>{it.quantidade} un</b> • Custo: {formatarMoeda(it.precoCusto)}
                </div>
              </div>
              <button
                type="button"
                onClick={() => adicionarLinha(it)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-600 hover:bg-sky-700 text-white font-bold cursor-pointer shrink-0"
              >
                <Plus size={12} />
                <span>Selecionar</span>
              </button>
            </div>
          ))}
        </div>

        {/* Itens do Lote */}
        <div className="border border-slate-300 rounded-xl overflow-hidden">
          <div className="bg-slate-100 px-3 py-2 text-xs font-extrabold text-slate-700 flex justify-between">
            <span>Itens Selecionados para Entrada ({linhas.length})</span>
            <span>Investimento Total: {formatarMoeda(totalInvestimento)}</span>
          </div>
          {linhas.length === 0 ? (
            <div className="p-6 text-center text-xs text-slate-500">
              Selecione acima as peças que chegaram do fornecedor ou clique em <b>+ Puxar Baixos</b>.
            </div>
          ) : (
            <div className="divide-y divide-slate-200 max-h-56 overflow-y-auto">
              {linhas.map((l) => (
                <div
                  key={l.item.id}
                  className="p-2.5 flex flex-wrap items-center justify-between gap-2 text-xs bg-white"
                >
                  <div className="min-w-[180px] flex-1">
                    <div className="font-bold text-slate-900">{l.item.nome}</div>
                    <div className="text-[11px] text-slate-500">
                      Atual: {l.item.quantidade} un → Novo: <b>{l.item.quantidade + l.qtdAdicionar} un</b>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <div>
                      <span className="text-[10px] font-bold text-slate-500 block">+ Qtd</span>
                      <input
                        type="number"
                        min={1}
                        className="w-16 px-2 py-1 rounded border border-slate-300 font-bold text-center"
                        value={l.qtdAdicionar}
                        onChange={(e) => {
                          const q = Math.max(1, Number(e.target.value) || 1);
                          setLinhas((prev) =>
                            prev.map((x) => (x.item.id === l.item.id ? { ...x, qtdAdicionar: q } : x))
                          );
                        }}
                      />
                    </div>
                    <div>
                      <span className="text-[10px] font-bold text-slate-500 block">Custo R$</span>
                      <input
                        type="number"
                        step="0.01"
                        min={0}
                        className="w-22 px-2 py-1 rounded border border-slate-300 font-bold text-right"
                        value={l.novoCusto}
                        onChange={(e) => {
                          const c = Math.max(0, Number(e.target.value) || 0);
                          setLinhas((prev) =>
                            prev.map((x) => (x.item.id === l.item.id ? { ...x, novoCusto: c } : x))
                          );
                        }}
                      />
                    </div>
                    <div>
                      <span className="text-[10px] font-bold text-slate-500 block">Venda R$</span>
                      <input
                        type="number"
                        step="0.01"
                        min={0}
                        className="w-22 px-2 py-1 rounded border border-slate-300 font-bold text-right"
                        value={l.novoPrecoVenda}
                        onChange={(e) => {
                          const v = Math.max(0, Number(e.target.value) || 0);
                          setLinhas((prev) =>
                            prev.map((x) => (x.item.id === l.item.id ? { ...x, novoPrecoVenda: v } : x))
                          );
                        }}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => setLinhas((prev) => prev.filter((x) => x.item.id !== l.item.id))}
                      className="p-1.5 rounded-lg bg-red-50 text-red-600 cursor-pointer mt-3"
                    >
                      <Trash2 size={14} />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onFechar} className="btn-cancelar max-w-[140px]">
            Cancelar
          </button>
          <button
            type="button"
            disabled={linhas.length === 0}
            onClick={() => {
              const entradas: EntradaReposicaoEstoque[] = linhas.map((l) => ({
                estoqueItemId: l.item.id,
                quantidadeAdicionar: l.qtdAdicionar,
                novoPrecoCusto: l.novoCusto,
                novoPrecoVenda: l.novoPrecoVenda,
                fornecedor: fornecedorGeral.trim() || undefined,
              }));
              onConfirmarReposicao(entradas, fornecedorGeral.trim());
              setLinhas([]);
              setFornecedorGeral('');
            }}
            className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 disabled:opacity-50 text-white text-xs font-extrabold cursor-pointer"
          >
            <Check size={15} />
            <span>Confirmar Entrada no Estoque</span>
          </button>
        </div>
      </div>
    </div>
  );
};
