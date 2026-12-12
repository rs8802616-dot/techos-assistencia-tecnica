import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  PackageSearch,
  Printer,
  RotateCcw,
  Search,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { CHECKLIST_ITENS_PADRAO, ItemEstoque, OrdemServico } from '../types';
import {
  calcularDiasRestantesGarantia,
  formatarMoeda,
  formatarNumeroOs,
} from '../utils/formatters';
import { formatarDataIsoParaBr, obterDataLocalISO } from '../lib/dateUtils';

interface GarantiasViewProps {
  ordens: OrdemServico[];
  estoque?: ItemEstoque[];
  buscaExterna?: string;
  podeImprimir?: boolean;
  podeAbrirRetorno?: boolean;
  onAbrirOs: (os: OrdemServico) => void;
  onImprimirOs: (os: OrdemServico) => void;
  onAbrirRetornoGarantia: (osOrigem: OrdemServico) => void;
}

export const GarantiasView: React.FC<GarantiasViewProps> = ({
  ordens,
  estoque = [],
  buscaExterna = '',
  podeImprimir = true,
  podeAbrirRetorno = true,
  onAbrirOs,
  onImprimirOs,
  onAbrirRetornoGarantia,
}) => {
  const [filtro, setFiltro] = useState<
    'todas' | 'vigentes' | 'vencendo' | 'expiradas' | 'retornos'
  >('todas');
  const [buscaLocal, setBuscaLocal] = useState('');
  const hoje = obterDataLocalISO();

  // Radar de Qualidade de Peças e Fornecedores com base nos retornos de garantia
  const radarFornecedores = useMemo(() => {
    const retornos = ordens.filter((o) => o.ehRetornoGarantia);
    const mapa = new Map<
      string,
      { pecaNome: string; fornecedor: string; qtdRetornos: number; ordensRef: string[] }
    >();

    for (const ret of retornos) {
      const origem = ret.osOrigemId
        ? ordens.find((o) => o.id === ret.osOrigemId)
        : ret.osOrigemNumero
          ? ordens.find((o) => o.numero === ret.osOrigemNumero)
          : undefined;
      if (!origem) continue;

      const pecasUsadas = origem.itens.filter((it) => it.tipo === 'peca');
      for (const p of pecasUsadas) {
        const cadastro = p.estoqueItemId
          ? estoque.find((e) => e.id === p.estoqueItemId)
          : estoque.find((e) => e.codigo && e.codigo === p.codigo);
        const fornecedor = cadastro?.fornecedor?.trim() || 'Fornecedor não informado';
        const chave = `${p.nome}__${fornecedor}`;
        const atual = mapa.get(chave) || {
          pecaNome: p.nome,
          fornecedor,
          qtdRetornos: 0,
          ordensRef: [],
        };
        atual.qtdRetornos += 1;
        atual.ordensRef.push(formatarNumeroOs(ret.numero));
        mapa.set(chave, atual);
      }
    }

    return {
      totalRetornos: retornos.length,
      alertas: Array.from(mapa.values()).sort((a, b) => b.qtdRetornos - a.qtdRetornos),
    };
  }, [ordens, estoque]);

  const listaFiltrada = useMemo(() => {
    const termo = `${buscaExterna} ${buscaLocal}`.trim().toLowerCase();

    return ordens
      .filter((o) => o.status === 'entregue' || o.ehRetornoGarantia)
      .filter((o) => {
        const dias = calcularDiasRestantesGarantia(o.garantiaAte, hoje);
        if (filtro === 'vigentes') return dias !== null && dias >= 0;
        if (filtro === 'vencendo') return dias !== null && dias >= 0 && dias <= 15;
        if (filtro === 'expiradas') return dias !== null && dias < 0;
        if (filtro === 'retornos') return Boolean(o.ehRetornoGarantia);
        return true;
      })
      .filter((o) => {
        if (!termo) return true;
        return [
          formatarNumeroOs(o.numero),
          o.clienteNome,
          o.clienteTelefone,
          o.aparelho.marca,
          o.aparelho.modelo,
          o.aparelho.imeiOuSerie || '',
        ]
          .join(' ')
          .toLowerCase()
          .includes(termo);
      })
      .sort((a, b) => b.numero - a.numero);
  }, [ordens, filtro, buscaExterna, buscaLocal, hoje]);

  return (
    <div className="space-y-3">
      {/* Radar Inteligente de Retorno por Lote / Peça / Fornecedor */}
      <div className="bg-white border border-slate-300 rounded-xl p-3.5 space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-black text-slate-900">
            <PackageSearch size={16} className="text-indigo-600" />
            <span>Radar de Qualidade de Peças &amp; Fornecedores (Auditoria de Retornos)</span>
          </div>
          <span
            className={`px-2.5 py-0.5 rounded-full text-[11px] font-extrabold ${
              radarFornecedores.totalRetornos === 0
                ? 'bg-emerald-100 text-emerald-800'
                : 'bg-purple-100 text-purple-900'
            }`}
          >
            {radarFornecedores.totalRetornos} retorno(s) registrado(s)
          </span>
        </div>

        {radarFornecedores.alertas.length === 0 ? (
          <div className="text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-3 py-2 flex items-center gap-2 font-semibold">
            <CheckCircle2 size={14} className="shrink-0" />
            <span>
              Nenhuma peça ou fornecedor do estoque apresenta índice de defeito recorrente em
              retornos de garantia.
            </span>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2">
            {radarFornecedores.alertas.slice(0, 6).map((al) => (
              <div
                key={`${al.pecaNome}_${al.fornecedor}`}
                className="p-2.5 rounded-lg bg-amber-50 border border-amber-200 text-xs space-y-0.5"
              >
                <div className="font-extrabold text-amber-950 flex items-center justify-between gap-1">
                  <span className="truncate">{al.pecaNome}</span>
                  <span className="px-1.5 py-0.5 rounded bg-amber-200 text-amber-950 text-[10px] font-black shrink-0">
                    {al.qtdRetornos}x retorno
                  </span>
                </div>
                <div className="text-[11px] text-amber-900">
                  Fornecedor: <b>{al.fornecedor}</b>
                </div>
                <div className="text-[10px] text-amber-800">
                  OS Retorno: {al.ordensRef.join(', ')}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Barra de Filtros */}
      <div className="bg-white border border-slate-300 rounded-xl p-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {[
            { id: 'todas' as const, label: 'Todas Entregues / Retornos' },
            { id: 'vigentes' as const, label: '🛡️ Vigentes' },
            { id: 'vencendo' as const, label: '⏳ Vencem em 15 dias' },
            { id: 'expiradas' as const, label: 'Expiradas' },
            { id: 'retornos' as const, label: '↩️ Retornos em Garantia' },
          ].map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setFiltro(t.id)}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                filtro === t.id ? 'bg-sky-600 text-white' : 'bg-slate-100 text-slate-700'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <div className="relative min-w-[220px] flex-1 max-w-xs">
          <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
          <input
            className="input-modal pl-8"
            value={buscaLocal}
            onChange={(e) => setBuscaLocal(e.target.value)}
            placeholder="Buscar cliente, OS ou IMEI..."
          />
        </div>
      </div>

      {listaFiltrada.length === 0 ? (
        <div className="vazio">
          Nenhum registro de garantia encontrado para o filtro selecionado.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {listaFiltrada.map((os) => {
            const dias = calcularDiasRestantesGarantia(os.garantiaAte, hoje);
            const vigente = dias !== null && dias >= 0;
            const defeitosEntrada = CHECKLIST_ITENS_PADRAO.filter(
              (it) => os.checklistEntrada?.[it.chave] === 'defeito'
            ).map((it) => it.label);

            return (
              <div
                key={os.id}
                className="bg-white border border-slate-300 rounded-xl p-3.5 flex flex-col justify-between gap-3 shadow-2xs"
              >
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2">
                      <span className="font-black text-sm text-slate-900">
                        {formatarNumeroOs(os.numero)}
                      </span>
                      {os.ehRetornoGarantia && (
                        <span className="px-2 py-0.5 rounded-full bg-purple-100 text-purple-800 border border-purple-300 text-[11px] font-extrabold">
                          ↩️ Retorno Ref. {formatarNumeroOs(os.osOrigemNumero)}
                        </span>
                      )}
                    </div>

                    {dias !== null && (
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold ${
                          vigente
                            ? dias <= 15
                              ? 'bg-amber-100 text-amber-900 border border-amber-300'
                              : 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                            : 'bg-slate-100 text-slate-600 border border-slate-300'
                        }`}
                      >
                        {vigente ? <ShieldCheck size={12} /> : <ShieldAlert size={12} />}
                        {vigente
                          ? `Garantia: ${dias} dia(s) restantes`
                          : `Expirada há ${Math.abs(dias)} dia(s)`}
                      </span>
                    )}
                  </div>

                  <div className="text-xs font-extrabold text-slate-900">
                    {os.clienteNome} • {os.clienteTelefone}
                  </div>
                  <div className="text-xs text-slate-700">
                    📱 {os.aparelho.tipo} — <b>{os.aparelho.marca} {os.aparelho.modelo}</b>
                    {os.aparelho.imeiOuSerie ? ` (IMEI/SN: ${os.aparelho.imeiOuSerie})` : ''}
                  </div>
                  <div className="text-[11px] text-slate-600">
                    Serviço: {os.servicoExecutado || os.defeitoRelatado}
                  </div>
                  {defeitosEntrada.length > 0 && (
                    <div className="text-[11px] bg-slate-100 border border-slate-200 rounded-lg px-2.5 py-1 text-slate-700 flex items-start gap-1.5">
                      <AlertTriangle size={13} className="text-amber-600 shrink-0 mt-0.5" />
                      <span>
                        <b>Prova de Check-in (já entrou com defeito):</b>{' '}
                        {defeitosEntrada.join(', ')}
                      </span>
                    </div>
                  )}
                  <div className="text-[11px] text-slate-600 flex flex-wrap gap-3 pt-1">
                    {os.dataEntrega && (
                      <span>Entregue: {formatarDataIsoParaBr(os.dataEntrega)}</span>
                    )}
                    <span>Prazo: {os.garantiaDias} dias</span>
                    {os.garantiaAte && (
                      <span>
                        Válida até: <b>{formatarDataIsoParaBr(os.garantiaAte)}</b>
                      </span>
                    )}
                    <span>
                      Valor: <b>{formatarMoeda(os.valorTotal)}</b>
                    </span>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-200">
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      onClick={() => onAbrirOs(os)}
                      className="px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold cursor-pointer"
                    >
                      Ver OS
                    </button>
                    {podeImprimir && (
                      <button
                        type="button"
                        onClick={() => onImprimirOs(os)}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 hover:bg-slate-50 text-slate-800 text-xs font-bold cursor-pointer"
                      >
                        <Printer size={13} />
                        <span>Comprovante</span>
                      </button>
                    )}
                  </div>

                  {!os.ehRetornoGarantia && podeAbrirRetorno && (
                    <button
                      type="button"
                      onClick={() => onAbrirRetornoGarantia(os)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-purple-600 hover:bg-purple-700 text-white text-xs font-extrabold cursor-pointer"
                    >
                      <RotateCcw size={13} />
                      <span>Abrir Retorno de Garantia</span>
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
