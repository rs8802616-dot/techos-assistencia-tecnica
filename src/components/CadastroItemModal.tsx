import React, { useEffect, useState } from 'react';
import { Camera, ImagePlus, Trash2, X } from 'lucide-react';
import { CATEGORIAS_ASSISTENCIA, ItemEstoque, TipoItemEstoque } from '../types';
import { obterDataLocalISO } from '../lib/dateUtils';
import {
  calcularTamanhoImagemKB,
  comprimirImagemLocal,
  PERFIL_FOTO_ITEM,
} from '../lib/imageCompressor';
import {
  obterFotoCache,
  removerImagemIndexedDB,
  salvarImagemIndexedDB,
} from '../lib/imageIndexedDB';
import { gerarIdLocal } from '../utils/security';
import { useVoltarHierarquico } from '../hooks/useVoltarHierarquico';

interface CadastroItemModalProps {
  visivel: boolean;
  itemEdicao: ItemEstoque | null;
  codigoInicial?: string;
  modoCatalogo?: 'estoque_fisico' | 'servico';
  onFechar: () => void;
  onAbrirCameraCodigo: (callback: (cod: string) => void) => void;
  onSalvar: (item: ItemEstoque) => void;
  onExcluir?: (id: string) => void;
}

export const CadastroItemModal: React.FC<CadastroItemModalProps> = ({
  visivel,
  itemEdicao,
  codigoInicial = '',
  modoCatalogo = 'estoque_fisico',
  onFechar,
  onAbrirCameraCodigo,
  onSalvar,
  onExcluir,
}) => {
  const [tipo, setTipo] = useState<TipoItemEstoque>('peca');
  const [codigo, setCodigo] = useState<string>('');
  const [nome, setNome] = useState<string>('');
  const [categoria, setCategoria] = useState<string>(CATEGORIAS_ASSISTENCIA[0]);
  const [marca, setMarca] = useState<string>('');
  const [modeloCompativel, setModeloCompativel] = useState<string>('');
  const [localizacao, setLocalizacao] = useState<string>('');
  const [quantidade, setQuantidade] = useState<string>('1');
  const [estoqueMinimo, setEstoqueMinimo] = useState<string>('2');
  const [estoqueIlimitado, setEstoqueIlimitado] = useState<boolean>(false);
  const [precoCusto, setPrecoCusto] = useState<string>('0');
  const [precoVenda, setPrecoVenda] = useState<string>('0');
  const [fornecedor, setFornecedor] = useState<string>('');
  const [garantiaDias, setGarantiaDias] = useState<string>('90');
  const [descricao, setDescricao] = useState<string>('');
  const [fotoId, setFotoId] = useState<string>('');
  const [erro, setErro] = useState<string>('');

  useVoltarHierarquico(visivel, onFechar);

  useEffect(() => {
    if (!visivel) return;
    setErro('');
    if (itemEdicao) {
      setTipo(itemEdicao.tipo);
      setCodigo(itemEdicao.codigo);
      setNome(itemEdicao.nome);
      setCategoria(itemEdicao.categoria || CATEGORIAS_ASSISTENCIA[0]);
      setMarca(itemEdicao.marca || '');
      setModeloCompativel(itemEdicao.modeloCompativel || '');
      setLocalizacao(itemEdicao.localizacao || '');
      setQuantidade(String(itemEdicao.quantidade));
      setEstoqueMinimo(String(itemEdicao.estoqueMinimo));
      setEstoqueIlimitado(Boolean(itemEdicao.estoqueIlimitado));
      setPrecoCusto(String(itemEdicao.precoCusto));
      setPrecoVenda(String(itemEdicao.precoVenda));
      setFornecedor(itemEdicao.fornecedor || '');
      setGarantiaDias(String(itemEdicao.garantiaDias ?? 90));
      setDescricao(itemEdicao.descricao || '');
      setFotoId(itemEdicao.foto || '');
    } else if (modoCatalogo === 'servico') {
      setTipo('servico');
      setCodigo(codigoInicial || `SRV-${Math.floor(1000 + Math.random() * 9000)}`);
      setNome('');
      setCategoria('Serviços / Mão de Obra');
      setMarca('');
      setModeloCompativel('');
      setLocalizacao('');
      setQuantidade('0');
      setEstoqueMinimo('0');
      setEstoqueIlimitado(true);
      setPrecoCusto('0');
      setPrecoVenda('0');
      setFornecedor('');
      setGarantiaDias('90');
      setDescricao('');
      setFotoId('');
    } else {
      setTipo('peca');
      setCodigo(codigoInicial || `PEC-${Math.floor(1000 + Math.random() * 9000)}`);
      setNome('');
      setCategoria(CATEGORIAS_ASSISTENCIA[0]);
      setMarca('');
      setModeloCompativel('');
      setLocalizacao('');
      setQuantidade('1');
      setEstoqueMinimo('2');
      setEstoqueIlimitado(false);
      setPrecoCusto('0');
      setPrecoVenda('0');
      setFornecedor('');
      setGarantiaDias('90');
      setDescricao('');
      setFotoId('');
    }
  }, [visivel, itemEdicao, codigoInicial, modoCatalogo]);

  if (!visivel) return null;

  const custoNum = parseFloat(precoCusto.replace(',', '.')) || 0;
  const vendaNum = parseFloat(precoVenda.replace(',', '.')) || 0;
  const margemLucro =
    custoNum > 0 ? (((vendaNum - custoNum) / custoNum) * 100).toFixed(1) : '0.0';
  const fotoPreview = fotoId ? obterFotoCache(fotoId) || fotoId : '';
  const fotoKB = fotoPreview ? calcularTamanhoImagemKB(fotoPreview) : 0;

  const handleUploadFoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const comprimida = await comprimirImagemLocal(
        file,
        PERFIL_FOTO_ITEM.maxDimensao,
        PERFIL_FOTO_ITEM.qualidade,
        PERFIL_FOTO_ITEM.maxTamanhoKB
      );
      if (fotoId && !fotoId.startsWith('/') && (!itemEdicao || fotoId !== itemEdicao.foto)) {
        await removerImagemIndexedDB(fotoId).catch(() => {});
      }
      const idFoto = gerarIdLocal('foto_item');
      await salvarImagemIndexedDB(idFoto, comprimida);
      setFotoId(idFoto);
    } catch {
      setErro('Não foi possível processar a imagem.');
    }
    e.target.value = '';
  };

  const handleSalvar = (e: React.FormEvent) => {
    e.preventDefault();
    if (!nome.trim()) {
      setErro('Informe o nome da peça, acessório ou serviço.');
      return;
    }
    if (!codigo.trim()) {
      setErro('Informe ou gere um código / SKU.');
      return;
    }
    const hoje = obterDataLocalISO();
    const itemFinal: ItemEstoque = {
      id: itemEdicao?.id || gerarIdLocal('est'),
      codigo: codigo.trim(),
      nome: nome.trim(),
      categoria,
      tipo,
      marca: marca.trim() || undefined,
      modeloCompativel: modeloCompativel.trim() || undefined,
      localizacao: localizacao.trim() || undefined,
      quantidade: estoqueIlimitado ? 0 : Math.max(0, parseFloat(quantidade.replace(',', '.')) || 0),
      estoqueMinimo: estoqueIlimitado ? 0 : Math.max(0, parseFloat(estoqueMinimo.replace(',', '.')) || 0),
      estoqueIlimitado: tipo === 'servico' ? true : estoqueIlimitado,
      precoCusto: Math.max(0, custoNum),
      precoVenda: Math.max(0, vendaNum),
      fornecedor: fornecedor.trim() || undefined,
      garantiaDias: Math.max(0, parseInt(garantiaDias, 10) || 0),
      descricao: descricao.trim() || undefined,
      foto: fotoId || undefined,
      ativo: true,
      criadoEm: itemEdicao?.criadoEm || hoje,
      atualizadoEm: hoje,
    };
    onSalvar(itemFinal);
  };

  return (
    <div className="modal-overlay" onClick={onFechar}>
      <form
        className="modal-conteudo modal-cadastro-conteudo"
        onClick={(e) => e.stopPropagation()}
        onSubmit={handleSalvar}
      >
        <div className="modal-cadastro-cab">
          <span>
            {modoCatalogo === 'servico' || itemEdicao?.tipo === 'servico'
              ? itemEdicao
                ? 'Editar Serviço / Mão de Obra'
                : 'Cadastrar Novo Serviço (OS)'
              : itemEdicao
                ? 'Editar Peça / Acessório do Estoque'
                : 'Cadastrar Peça ou Acessório'}
          </span>
          <button
            type="button"
            onClick={onFechar}
            className="w-7 h-7 rounded-full bg-white/20 hover:bg-white/30 flex items-center justify-center text-white cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        <div className="modal-cadastro-corpo space-y-3">
          {/* Seletor de Tipo: Serviços separados de Peças/Acessórios */}
          {modoCatalogo === 'servico' || itemEdicao?.tipo === 'servico' ? (
            <div className="px-3 py-1.5 rounded-lg text-xs font-bold bg-sky-50 text-sky-800 border border-sky-200 inline-flex items-center gap-1.5">
              <span>🛠️ Serviço / Mão de Obra (exclusivo para Ordem de Serviço)</span>
            </div>
          ) : (
            <div className="flex flex-wrap gap-2">
              {(
                [
                  { id: 'peca', label: '🔧 Peça de Reposição' },
                  { id: 'acessorio', label: '🔌 Acessório (Balcão)' },
                ] as const
              ).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => {
                    setTipo(t.id);
                    setEstoqueIlimitado(false);
                  }}
                  className={`px-3 py-1.5 rounded-lg text-xs font-bold border cursor-pointer ${
                    tipo === t.id
                      ? 'bg-sky-600 text-white border-sky-600'
                      : 'bg-slate-50 text-slate-700 border-slate-300'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          )}

          {erro && (
            <div className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs font-bold">
              {erro}
            </div>
          )}

          <div className="modal-cadastro-grid">
            <div className="modal-cadastro-col">
              <div className="grupo-input">
                <label className="rotulo-campo">Código / SKU / Barras *</label>
                <div className="linha-input">
                  <input
                    className="input-modal font-mono"
                    value={codigo}
                    onChange={(e) => setCodigo(e.target.value)}
                  />
                  <button
                    type="button"
                    onClick={() =>
                      onAbrirCameraCodigo((cod) => {
                        setCodigo(cod);
                      })
                    }
                    className="px-2.5 py-2 rounded-lg bg-emerald-600 text-white cursor-pointer"
                    title="Ler código pela câmera"
                  >
                    <Camera size={16} />
                  </button>
                </div>
              </div>

              <div className="grupo-input">
                <label className="rotulo-campo">Nome do Item *</label>
                <input
                  className="input-modal"
                  value={nome}
                  onChange={(e) => setNome(e.target.value)}
                  placeholder="Ex: Tela OLED Samsung A54 / Cabo USB-C..."
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="rotulo-campo">Categoria</label>
                  <select
                    className="input-modal"
                    value={categoria}
                    onChange={(e) => setCategoria(e.target.value)}
                  >
                    {CATEGORIAS_ASSISTENCIA.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="rotulo-campo">Marca</label>
                  <input
                    className="input-modal"
                    value={marca}
                    onChange={(e) => setMarca(e.target.value)}
                    placeholder="Apple, Samsung, Kingston..."
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="rotulo-campo">Modelo Compatível</label>
                  <input
                    className="input-modal"
                    value={modeloCompativel}
                    onChange={(e) => setModeloCompativel(e.target.value)}
                    placeholder="Ex: iPhone 11 / A2111"
                  />
                </div>
                <div>
                  <label className="rotulo-campo">Gaveta / Localização</label>
                  <input
                    className="input-modal"
                    value={localizacao}
                    onChange={(e) => setLocalizacao(e.target.value)}
                    placeholder="Ex: Gaveta A2"
                  />
                </div>
              </div>

              <div>
                <label className="rotulo-campo">Fornecedor / Observações</label>
                <input
                  className="input-modal"
                  value={fornecedor}
                  onChange={(e) => setFornecedor(e.target.value)}
                  placeholder="Nome do fornecedor"
                />
              </div>
            </div>

            <div className="modal-cadastro-col">
              <div className="grid grid-cols-2 gap-2 bg-slate-50 p-2.5 rounded-xl border border-slate-200">
                <div>
                  <label className="rotulo-campo">Preço de Custo (R$)</label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    className="input-modal font-bold"
                    value={precoCusto}
                    onChange={(e) => setPrecoCusto(e.target.value)}
                  />
                </div>
                <div>
                  <label className="rotulo-campo">
                    Preço de Venda (R$) <span className="text-emerald-700">({margemLucro}%)</span>
                  </label>
                  <input
                    type="number"
                    step="0.01"
                    min={0}
                    className="input-modal font-bold"
                    value={precoVenda}
                    onChange={(e) => setPrecoVenda(e.target.value)}
                  />
                </div>
              </div>

              {tipo !== 'servico' && (
                <div className="grid grid-cols-3 gap-2 items-end">
                  <div>
                    <label className="rotulo-campo">Quantidade</label>
                    <input
                      type="number"
                      min={0}
                      disabled={estoqueIlimitado}
                      className="input-modal font-bold"
                      value={quantidade}
                      onChange={(e) => setQuantidade(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="rotulo-campo">Estoque Mínimo</label>
                    <input
                      type="number"
                      min={0}
                      disabled={estoqueIlimitado}
                      className="input-modal"
                      value={estoqueMinimo}
                      onChange={(e) => setEstoqueMinimo(e.target.value)}
                    />
                  </div>
                  <div>
                    <label className="rotulo-campo">Garantia (Dias)</label>
                    <input
                      type="number"
                      min={0}
                      className="input-modal"
                      value={garantiaDias}
                      onChange={(e) => setGarantiaDias(e.target.value)}
                    />
                  </div>
                </div>
              )}

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="rotulo-campo m-0">Foto Local do Item</label>
                  <label className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-sky-50 border border-sky-300 text-sky-800 text-xs font-bold cursor-pointer">
                    <ImagePlus size={13} />
                    <span>Escolher Foto</span>
                    <input type="file" accept="image/*" onChange={handleUploadFoto} className="hidden" />
                  </label>
                </div>
                <div className="h-32 rounded-xl border border-dashed border-slate-300 bg-slate-50 flex items-center justify-center overflow-hidden relative">
                  {fotoPreview &&
                  (fotoPreview.startsWith('data:image/') ||
                    fotoPreview.startsWith('http') ||
                    fotoPreview.startsWith('/')) ? (
                    <>
                      <img src={fotoPreview} alt="Preview" className="h-full object-contain" />
                      <button
                        type="button"
                        onClick={() => {
                          if (
                            fotoId &&
                            !fotoId.startsWith('/') &&
                            (!itemEdicao || fotoId !== itemEdicao.foto)
                          ) {
                            removerImagemIndexedDB(fotoId).catch(() => {});
                          }
                          setFotoId('');
                        }}
                        className="absolute top-1.5 right-1.5 w-6 h-6 rounded-full bg-red-600 text-white flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 size={12} />
                      </button>
                    </>
                  ) : (
                    <span className="text-xs text-slate-400">Sem foto selecionada</span>
                  )}
                </div>
                {fotoPreview && (
                  <p className="text-[11px] text-slate-500 mt-1 text-right">
                    {fotoPreview.startsWith('data:image/') ? (
                      <>
                        Otimizada: <b>{fotoKB} KB</b> • limite {PERFIL_FOTO_ITEM.maxTamanhoKB} KB
                      </>
                    ) : (
                      'Imagem local padrão do catálogo'
                    )}
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>

        <div className="modal-cadastro-footer">
          <div>
            {itemEdicao && onExcluir && (
              <button
                type="button"
                onClick={() => onExcluir(itemEdicao.id)}
                className="inline-flex items-center gap-1 px-3 py-2 rounded-lg bg-red-50 border border-red-200 text-red-700 text-xs font-bold cursor-pointer"
              >
                <Trash2 size={14} />
                <span>Excluir Item</span>
              </button>
            )}
          </div>
          <div className="flex items-center gap-2">
            <button type="button" onClick={onFechar} className="btn-cancelar px-4">
              Cancelar
            </button>
            <button type="submit" className="btn-salvar px-5">
              Salvar Item
            </button>
          </div>
        </div>
      </form>
    </div>
  );
};
