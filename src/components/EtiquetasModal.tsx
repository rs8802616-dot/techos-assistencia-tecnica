import React, { useMemo, useState } from 'react';
import {
  LayoutGrid,
  Minus,
  Palette,
  Plus,
  Printer,
  Search,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import { ConfigAssistencia, ItemEstoque, OrdemServico } from '../types';
import { formatarMoeda, formatarNumeroOs } from '../utils/formatters';
import { formatarDataIsoParaBr } from '../lib/dateUtils';
import { imprimirDocumentoA4 } from '../utils/impressaoTermica';
import { useVoltarHierarquico } from '../hooks/useVoltarHierarquico';
import { gerarCodigoBarrasReal, gerarSvgCodigoBarrasHtml } from '../utils/barcodeGenerator';

interface EtiquetasModalProps {
  visivel: boolean;
  estoque: ItemEstoque[];
  ordens: OrdemServico[];
  config: ConfigAssistencia;
  onFechar: () => void;
}

function escHtml(v: unknown): string {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function formatarPrecoEtiqueta(valor: unknown): string {
  return (Number(valor) || 0).toFixed(2).replace('.', ',');
}

export const EtiquetasModal: React.FC<EtiquetasModalProps> = ({
  visivel,
  estoque,
  ordens,
  config,
  onFechar,
}) => {
  const [modo, setModo] = useState<'pecas' | 'os'>('pecas');
  const [selecionadasOs, setSelecionadasOs] = useState<string[]>([]);
  const [itensSelecionados, setItensSelecionados] = useState<
    { item: ItemEstoque; copias: number }[]
  >([]);
  const [busca, setBusca] = useState('');
  const [categoriaFiltro, setCategoriaFiltro] = useState<string>('todas');
  const [estiloEtiqueta, setEstiloEtiqueta] = useState<'oferta' | 'classica'>('oferta');
  const [colunasImpressao, setColunasImpressao] = useState<2 | 3>(3);

  const itensFisicos = useMemo(
    () => estoque.filter((e) => !e.estoqueIlimitado && e.ativo !== false),
    [estoque]
  );

  const categoriasDisponiveis = useMemo(() => {
    const set = new Set<string>();
    itensFisicos.forEach((p) => {
      const cat = String(p.categoria || '').trim();
      if (cat) set.add(cat);
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b, 'pt-BR'));
  }, [itensFisicos]);

  useVoltarHierarquico(visivel, onFechar);

  if (!visivel) return null;

  const ordensAbertas = ordens.filter(
    (o) => o.status !== 'entregue' && o.status !== 'sem_conserto'
  );
  const listaOsImprimir =
    selecionadasOs.length > 0
      ? ordensAbertas.filter((o) => selecionadasOs.includes(o.id))
      : ordensAbertas.slice(0, 6);

  const termoBusca = busca.trim().toLowerCase();
  const estoqueFiltrado = itensFisicos.filter((p) => {
    if (categoriaFiltro !== 'todas' && String(p.categoria || '').trim() !== categoriaFiltro) {
      return false;
    }
    if (!termoBusca) return true;
    return (
      p.nome.toLowerCase().includes(termoBusca) ||
      p.codigo.toLowerCase().includes(termoBusca) ||
      String(p.marca || '').toLowerCase().includes(termoBusca)
    );
  });

  const copiasPorId = new Map<string, number>();
  itensSelecionados.forEach((sel) => {
    copiasPorId.set(sel.item.id, (copiasPorId.get(sel.item.id) || 0) + sel.copias);
  });

  const totalEtiquetasPecas = itensSelecionados.reduce((acc, i) => acc + i.copias, 0);

  const handleAdicionarEtiqueta = (item: ItemEstoque) => {
    setItensSelecionados((prev) => {
      const idx = prev.findIndex((i) => i.item.id === item.id);
      if (idx >= 0) {
        const copia = [...prev];
        copia[idx] = { ...copia[idx], copias: copia[idx].copias + 1 };
        return copia;
      }
      return [...prev, { item, copias: 1 }];
    });
  };

  const handleAlterarCopias = (itemId: string, delta: number) => {
    setItensSelecionados((prev) =>
      prev
        .map((i) => (i.item.id === itemId ? { ...i, copias: i.copias + delta } : i))
        .filter((i) => i.copias > 0)
    );
  };

  const handleImprimirPecas = () => {
    const listaParaImprimir =
      itensSelecionados.length > 0
        ? itensSelecionados
        : estoqueFiltrado.slice(0, 6).map((item) => ({ item, copias: 1 }));
    if (listaParaImprimir.length === 0) return;

    const etiquetasHtml: string[] = [];
    for (const sel of listaParaImprimir) {
      const codBarra = sel.item.codigo || sel.item.id.slice(0, 12);
      const svgBarra = gerarSvgCodigoBarrasHtml(codBarra, 28);
      const precoFmt = formatarPrecoEtiqueta(sel.item.precoVenda);
      const [reais, centavos] = precoFmt.split(',');
      for (let c = 0; c < sel.copias; c++) {
        etiquetasHtml.push(
          estiloEtiqueta === 'oferta'
            ? `<div style="border:2px solid #dc2626;border-radius:8px;overflow:hidden;background:#ffffff;page-break-inside:avoid;font-family:Arial,sans-serif;">
                <div style="background:#dc2626;color:#fef08a;font-weight:900;font-size:10px;padding:3px 6px;display:flex;justify-content:space-between;align-items:center;">
                  <span>OFERTA ESPECIAL</span>
                  <span style="color:#ffffff;font-size:9px;">${escHtml((config.nome || 'TECHOS').slice(0, 18))}</span>
                </div>
                <div style="padding:6px 8px;text-align:center;">
                  <div style="font-size:11px;font-weight:800;color:#0f172a;line-height:1.15;min-height:26px;">${escHtml(sel.item.nome)}</div>
                  <div style="background:#fef08a;border:1px dashed #eab308;border-radius:6px;margin:5px 0;padding:3px 6px;">
                    <span style="font-size:11px;font-weight:900;color:#b91c1c;">R$ </span>
                    <span style="font-size:22px;font-weight:900;color:#b91c1c;line-height:1;">${escHtml(reais)}</span>
                    <span style="font-size:12px;font-weight:900;color:#b91c1c;">,${escHtml(centavos || '00')}</span>
                  </div>
                  <div style="margin-top:3px;">${svgBarra}</div>
                  <div style="font-size:9px;color:#475569;font-family:monospace;margin-top:2px;">${escHtml(codBarra)}</div>
                </div>
              </div>`
            : `<div style="border:1.5px solid #0f172a;border-radius:8px;padding:8px;background:#ffffff;page-break-inside:avoid;font-family:Arial,sans-serif;text-align:center;">
                <div style="font-size:9px;font-weight:800;color:#64748b;text-transform:uppercase;">${escHtml((config.nome || 'TECHOS').slice(0, 22))}</div>
                <div style="font-size:11px;font-weight:800;color:#0f172a;margin:3px 0;min-height:26px;">${escHtml(sel.item.nome)}</div>
                <div style="font-size:19px;font-weight:900;color:#0f172a;margin:3px 0;">R$ ${escHtml(precoFmt)}</div>
                <div>${svgBarra}</div>
                <div style="font-size:9px;color:#475569;font-family:monospace;margin-top:2px;">${escHtml(codBarra)}</div>
              </div>`
        );
      }
    }

    const win = window.open('', '_blank', 'width=900,height=700');
    if (!win) {
      imprimirDocumentoA4('area-etiquetas-imprimir', 'Etiquetas_Pecas');
      return;
    }
    win.document.write(
      `<!DOCTYPE html><html><head><title>Etiquetas</title><style>body{margin:12px;font-family:Arial,sans-serif;} .grid{display:grid;grid-template-columns:repeat(${colunasImpressao},1fr);gap:10px;} @media print{body{margin:4mm;}}</style></head><body><div class="grid">${etiquetasHtml.join('')}</div><script>window.onload=function(){window.print();}</script></body></html>`
    );
    win.document.close();
  };

  return (
    <div className="modal-overlay" onClick={onFechar}>
      <div
        className="modal-container max-w-5xl max-h-[92vh] flex flex-col overflow-hidden p-0"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cabeçalho */}
        <div className="px-5 py-3.5 border-b border-slate-200 bg-gradient-to-r from-sky-50 via-white to-emerald-50 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-sky-600 text-white flex items-center justify-center shrink-0">
              <Tag size={18} />
            </div>
            <div>
              <h3 className="font-black text-base text-slate-900">
                Impressão de Etiquetas (Gôndola / Peças / Bancada OS)
              </h3>
              <p className="text-[11px] text-slate-500">
                Gere etiquetas com código de barras real (EAN-13 / Code128) ou etiquetas de identificação de OS.
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <div className="flex bg-slate-100 p-1 rounded-xl border border-slate-200">
              <button
                type="button"
                onClick={() => setModo('pecas')}
                className={`px-3 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer ${
                  modo === 'pecas' ? 'bg-sky-600 text-white shadow-xs' : 'text-slate-700'
                }`}
              >
                📦 Peças &amp; Acessórios
              </button>
              <button
                type="button"
                onClick={() => setModo('os')}
                className={`px-3 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer ${
                  modo === 'os' ? 'bg-sky-600 text-white shadow-xs' : 'text-slate-700'
                }`}
              >
                📱 Aparelhos (OS)
              </button>
            </div>
            <button type="button" onClick={onFechar} className="btn-fechar-modal">
              <X size={16} />
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
          {modo === 'pecas' ? (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              {/* Coluna Esquerda: Seleção de Produtos/Peças */}
              <div className="lg:col-span-6 space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div className="relative">
                    <Search
                      size={14}
                      className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                    />
                    <input
                      type="text"
                      value={busca}
                      onChange={(e) => setBusca(e.target.value)}
                      placeholder="Buscar peça, código ou marca..."
                      className="input-modal pl-8 text-xs"
                    />
                  </div>
                  <select
                    value={categoriaFiltro}
                    onChange={(e) => setCategoriaFiltro(e.target.value)}
                    className="input-modal text-xs font-bold"
                  >
                    <option value="todas">Todas as categorias ({itensFisicos.length})</option>
                    {categoriasDisponiveis.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="border border-slate-200 rounded-xl max-h-72 overflow-y-auto divide-y divide-slate-100 bg-white">
                  {estoqueFiltrado.map((item) => {
                    const qtdFila = copiasPorId.get(item.id) || 0;
                    return (
                      <div
                        key={item.id}
                        className="px-3 py-2 flex items-center justify-between gap-2 hover:bg-slate-50"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-extrabold text-slate-900 truncate">
                            {item.nome}
                          </div>
                          <div className="text-[11px] text-slate-500 font-mono">
                            {item.codigo} • {formatarMoeda(item.precoVenda)}
                          </div>
                        </div>
                        {qtdFila > 0 ? (
                          <div className="flex items-center gap-1 shrink-0">
                            <button
                              type="button"
                              onClick={() => handleAlterarCopias(item.id, -1)}
                              className="w-6 h-6 rounded-lg bg-slate-200 hover:bg-slate-300 flex items-center justify-center cursor-pointer"
                            >
                              <Minus size={12} />
                            </button>
                            <span className="w-6 text-center text-xs font-black text-sky-700">
                              {qtdFila}
                            </span>
                            <button
                              type="button"
                              onClick={() => handleAlterarCopias(item.id, 1)}
                              className="w-6 h-6 rounded-lg bg-sky-600 hover:bg-sky-700 text-white flex items-center justify-center cursor-pointer"
                            >
                              <Plus size={12} />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleAdicionarEtiqueta(item)}
                            className="px-2.5 py-1 rounded-lg bg-sky-50 border border-sky-200 hover:bg-sky-100 text-sky-700 text-[11px] font-bold cursor-pointer shrink-0"
                          >
                            + Fila
                          </button>
                        )}
                      </div>
                    );
                  })}
                  {estoqueFiltrado.length === 0 && (
                    <div className="p-6 text-center text-xs text-slate-500">
                      Nenhum item encontrado no estoque.
                    </div>
                  )}
                </div>

                {/* Opções de Estilo & Colunas */}
                <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <Palette size={14} className="text-rose-600" />
                    <select
                      value={estiloEtiqueta}
                      onChange={(e) => setEstiloEtiqueta(e.target.value as 'oferta' | 'classica')}
                      className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-xs font-bold"
                    >
                      <option value="oferta">Estilo Oferta (Vermelho/Amarelo)</option>
                      <option value="classica">Estilo Clássico (Branco/Preto)</option>
                    </select>
                  </div>
                  <div className="flex items-center gap-2">
                    <LayoutGrid size={14} className="text-sky-600" />
                    <select
                      value={colunasImpressao}
                      onChange={(e) => setColunasImpressao(Number(e.target.value) === 2 ? 2 : 3)}
                      className="px-2.5 py-1 rounded-lg border border-slate-300 bg-white text-xs font-bold"
                    >
                      <option value={3}>3 colunas (A4)</option>
                      <option value={2}>2 colunas (Maior)</option>
                    </select>
                  </div>
                  {itensSelecionados.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setItensSelecionados([])}
                      className="px-2.5 py-1 rounded-lg bg-rose-50 text-rose-700 border border-rose-200 text-[11px] font-bold inline-flex items-center gap-1 cursor-pointer"
                    >
                      <Trash2 size={12} />
                      <span>Limpar ({totalEtiquetasPecas})</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Coluna Direita: Pré-visualização ao Vivo */}
              <div className="lg:col-span-6 flex flex-col space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-black text-slate-700">
                    Pré-visualização ({totalEtiquetasPecas || Math.min(6, estoqueFiltrado.length)} etiquetas)
                  </span>
                  <button
                    type="button"
                    onClick={handleImprimirPecas}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer"
                  >
                    <Printer size={14} />
                    <span>Imprimir Etiquetas</span>
                  </button>
                </div>

                <div
                  id="area-etiquetas-imprimir"
                  className={`grid gap-2.5 p-3 rounded-xl border border-slate-200 bg-slate-50 max-h-96 overflow-y-auto ${
                    colunasImpressao === 2 ? 'grid-cols-2' : 'grid-cols-2 sm:grid-cols-3'
                  }`}
                >
                  {(itensSelecionados.length > 0
                    ? itensSelecionados
                    : estoqueFiltrado.slice(0, 6).map((item) => ({ item, copias: 1 }))
                  ).map(({ item }) => {
                    const codBarra = item.codigo || item.id.slice(0, 12);
                    const gerado = gerarCodigoBarrasReal(codBarra);
                    const precoFmt = formatarPrecoEtiqueta(item.precoVenda);
                    const [reais, centavos] = precoFmt.split(',');

                    return estiloEtiqueta === 'oferta' ? (
                      <div
                        key={item.id}
                        className="border-2 border-red-600 rounded-lg overflow-hidden bg-white shadow-xs"
                      >
                        <div className="bg-red-600 text-yellow-200 text-[9px] font-black px-2 py-0.5 flex items-center justify-between">
                          <span>OFERTA</span>
                          <span className="text-white truncate max-w-[75px]">{config.nome}</span>
                        </div>
                        <div className="p-2 text-center space-y-1">
                          <div className="text-[11px] font-extrabold text-slate-900 leading-tight line-clamp-2 min-h-[26px]">
                            {item.nome}
                          </div>
                          <div className="bg-yellow-200 border border-dashed border-yellow-500 rounded-md py-0.5 px-1">
                            <span className="text-[10px] font-black text-red-700">R$ </span>
                            <span className="text-lg font-black text-red-700">{reais}</span>
                            <span className="text-[11px] font-black text-red-700">
                              ,{centavos || '00'}
                            </span>
                          </div>
                          <svg
                            viewBox={`0 0 ${gerado.totalModulos} 24`}
                            className="w-full h-6"
                            preserveAspectRatio="none"
                          >
                            {gerado.barras.map((b, i) => (
                              <rect key={i} x={b.x} y={0} width={b.w} height={24} fill="#0f172a" />
                            ))}
                          </svg>
                          <div className="text-[9px] font-mono text-slate-500">{codBarra}</div>
                        </div>
                      </div>
                    ) : (
                      <div
                        key={item.id}
                        className="border border-slate-800 rounded-lg p-2 bg-white text-center space-y-1"
                      >
                        <div className="text-[9px] font-bold text-slate-500 truncate uppercase">
                          {config.nome}
                        </div>
                        <div className="text-[11px] font-extrabold text-slate-900 leading-tight line-clamp-2 min-h-[26px]">
                          {item.nome}
                        </div>
                        <div className="text-base font-black text-slate-900">R$ {precoFmt}</div>
                        <svg
                          viewBox={`0 0 ${gerado.totalModulos} 24`}
                          className="w-full h-6"
                          preserveAspectRatio="none"
                        >
                          {gerado.barras.map((b, i) => (
                            <rect key={i} x={b.x} y={0} width={b.w} height={24} fill="#0f172a" />
                          ))}
                        </svg>
                        <div className="text-[9px] font-mono text-slate-500">{codBarra}</div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex flex-wrap gap-1.5 flex-1">
                  {ordensAbertas.map((o) => {
                    const ativa = selecionadasOs.includes(o.id);
                    return (
                      <button
                        key={o.id}
                        type="button"
                        onClick={() =>
                          setSelecionadasOs((prev) =>
                            ativa ? prev.filter((x) => x !== o.id) : [...prev, o.id]
                          )
                        }
                        className={`px-2.5 py-1 rounded-full text-xs font-bold border cursor-pointer ${
                          ativa
                            ? 'bg-sky-600 text-white border-sky-600'
                            : 'bg-white text-slate-700 border-slate-300'
                        }`}
                      >
                        {formatarNumeroOs(o.numero)} • {o.clienteNome}
                      </button>
                    );
                  })}
                </div>
                <button
                  type="button"
                  onClick={() => imprimirDocumentoA4('area-etiquetas-os-imprimir', 'Etiquetas_OS')}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer"
                >
                  <Printer size={14} />
                  <span>Imprimir OS</span>
                </button>
              </div>

              <div
                id="area-etiquetas-os-imprimir"
                className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3 border border-slate-200 rounded-xl p-3 bg-white max-h-96 overflow-y-auto"
              >
                {listaOsImprimir.map((o) => (
                  <div
                    key={o.id}
                    className="border-2 border-slate-800 rounded-lg p-2.5 text-xs space-y-1 bg-white"
                  >
                    <div className="flex justify-between items-center border-b border-slate-300 pb-1">
                      <span className="font-black text-slate-900">{config.nome}</span>
                      <span className="font-bold text-slate-700">
                        {formatarDataIsoParaBr(o.dataAbertura)}
                      </span>
                    </div>
                    <div className="font-black text-base text-slate-900 text-center">
                      {formatarNumeroOs(o.numero)}
                    </div>
                    <div className="font-bold text-slate-800 truncate">{o.clienteNome}</div>
                    <div className="text-slate-700 truncate">
                      {o.aparelho.marca} {o.aparelho.modelo}
                    </div>
                    <div className="text-[11px] text-slate-600 truncate">
                      Def: {o.defeitoRelatado}
                    </div>
                    {o.aparelho.senhaDesbloqueio && (
                      <div className="text-[11px] font-bold text-slate-900">
                        Senha: {o.aparelho.senhaDesbloqueio}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
