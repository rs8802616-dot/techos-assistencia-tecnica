import React, { useMemo, useState } from 'react';
import { Calculator, Check, ShieldAlert, TrendingUp, X } from 'lucide-react';
import { formatarMoeda } from '../utils/formatters';
import { useVoltarHierarquico } from '../hooks/useVoltarHierarquico';

interface CalculadoraPrecoReparoModalProps {
  visivel: boolean;
  custoInicial?: number;
  nomeSugeridoInicial?: string;
  comissaoPadraoTecnico?: number;
  onFechar: () => void;
  onAplicarNaOs?: (dados: {
    nomeServico: string;
    precoSugeridoTotal: number;
    maoDeObraSugerida: number;
    custoTotalPeca: number;
  }) => void;
}

export interface EntradaCalculoPrecoReparo {
  custoPeca: number;
  freteInsumos: number;
  riscoBancadaPct: number;
  taxaMaquininhaImpostoPct: number;
  comissaoTecnicoPct: number;
  margemLiquidaDesejadaPct: number;
}

export interface ResultadoCalculoPrecoReparo {
  custoDiretoTotal: number;
  reservaRiscoReais: number;
  custoComRisco: number;
  precoMinimoEmpate: number;
  precoRecomendado: number;
  maoDeObraBruta: number;
  valorTaxaImposto: number;
  valorComissaoTecnico: number;
  lucroLiquidoLoja: number;
  margemLiquidaRealPct: number;
}

export function calcularPrecoSeguroReparo(
  entrada: EntradaCalculoPrecoReparo
): ResultadoCalculoPrecoReparo {
  const custoPeca = Math.max(0, Number(entrada.custoPeca) || 0);
  const freteInsumos = Math.max(0, Number(entrada.freteInsumos) || 0);
  const riscoPct = Math.min(80, Math.max(0, Number(entrada.riscoBancadaPct) || 0));
  const taxaPct = Math.min(45, Math.max(0, Number(entrada.taxaMaquininhaImpostoPct) || 0));
  const comissaoPct = Math.min(60, Math.max(0, Number(entrada.comissaoTecnicoPct) || 0));
  const margemPct = Math.min(75, Math.max(0, Number(entrada.margemLiquidaDesejadaPct) || 0));

  const custoDiretoTotal = Number((custoPeca + freteInsumos).toFixed(2));
  // Reserva anti-prejuízo sobre o custo da peça para cobrir risco de quebra/retorno em garantia
  const reservaRiscoReais = Number(((custoDiretoTotal * riscoPct) / 100).toFixed(2));
  const custoComRisco = Number((custoDiretoTotal + reservaRiscoReais).toFixed(2));

  // Preço = (CustoComRisco - CustoDireto * comissao) / (1 - taxa - comissao - margem)
  // Simplificado e transparente: comissão incide apenas sobre a mão de obra (Preço - CustoDireto)
  const t = taxaPct / 100;
  const c = comissaoPct / 100;
  const m = margemPct / 100;

  const denominadorEmpate = Math.max(0.12, 1 - t - c);
  const precoMinimoEmpate = Number(
    Math.max(custoComRisco, (custoComRisco - custoDiretoTotal * c) / denominadorEmpate).toFixed(2)
  );

  const denominadorAlvo = Math.max(0.12, 1 - t - c - m);
  const precoBruto = Math.max(
    precoMinimoEmpate,
    (custoComRisco - custoDiretoTotal * c) / denominadorAlvo
  );
  // Arredonda para cima em múltiplos amigáveis de R$ 5,00 quando > R$ 30
  const precoRecomendado =
    precoBruto > 30 ? Math.ceil(precoBruto / 5) * 5 : Number(precoBruto.toFixed(2));

  const maoDeObraBruta = Number(Math.max(0, precoRecomendado - custoDiretoTotal).toFixed(2));
  const valorTaxaImposto = Number(((precoRecomendado * taxaPct) / 100).toFixed(2));
  const valorComissaoTecnico = Number(((maoDeObraBruta * comissaoPct) / 100).toFixed(2));
  const lucroLiquidoLoja = Number(
    (
      precoRecomendado -
      custoDiretoTotal -
      reservaRiscoReais -
      valorTaxaImposto -
      valorComissaoTecnico
    ).toFixed(2)
  );
  const margemLiquidaRealPct =
    precoRecomendado > 0 ? Number(((lucroLiquidoLoja / precoRecomendado) * 100).toFixed(1)) : 0;

  return {
    custoDiretoTotal,
    reservaRiscoReais,
    custoComRisco,
    precoMinimoEmpate,
    precoRecomendado,
    maoDeObraBruta,
    valorTaxaImposto,
    valorComissaoTecnico,
    lucroLiquidoLoja,
    margemLiquidaRealPct,
  };
}

export const CalculadoraPrecoReparoModal: React.FC<CalculadoraPrecoReparoModalProps> = ({
  visivel,
  custoInicial = 120,
  nomeSugeridoInicial = 'Mão de Obra Especializada',
  comissaoPadraoTecnico = 15,
  onFechar,
  onAplicarNaOs,
}) => {
  const [nomeServico, setNomeServico] = useState(nomeSugeridoInicial);
  const [custoPeca, setCustoPeca] = useState(String(custoInicial));
  const [freteInsumos, setFreteInsumos] = useState('10');
  const [riscoBancadaPct, setRiscoBancadaPct] = useState(12);
  const [taxaMaquininhaPct, setTaxaMaquininhaPct] = useState('5');
  const [comissaoPct, setComissaoPct] = useState(String(comissaoPadraoTecnico));
  const [margemDesejadaPct, setMargemDesejadaPct] = useState('30');

  useVoltarHierarquico(visivel, onFechar);

  const resultado = useMemo(
    () =>
      calcularPrecoSeguroReparo({
        custoPeca: parseFloat(custoPeca) || 0,
        freteInsumos: parseFloat(freteInsumos) || 0,
        riscoBancadaPct,
        taxaMaquininhaImpostoPct: parseFloat(taxaMaquininhaPct) || 0,
        comissaoTecnicoPct: parseFloat(comissaoPct) || 0,
        margemLiquidaDesejadaPct: parseFloat(margemDesejadaPct) || 0,
      }),
    [custoPeca, freteInsumos, riscoBancadaPct, taxaMaquininhaPct, comissaoPct, margemDesejadaPct]
  );

  if (!visivel) return null;

  const niveisRisco = [
    {
      pct: 5,
      titulo: '🟢 Baixo (5%)',
      desc: 'Limpeza, software, bateria externa, conector simples',
    },
    {
      pct: 12,
      titulo: '🟡 Médio (12%)',
      desc: 'Troca de tela LCD/Incell, bateria colada, tampa vidro',
    },
    {
      pct: 25,
      titulo: '🔴 Alto (25%)',
      desc: 'Tela OLED/Curva, abertura pela tela, reparo de placa/solda',
    },
  ];

  return (
    <div className="modal-overlay" onClick={onFechar}>
      <div
        className="modal-container max-w-2xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-indigo-100 text-indigo-700 flex items-center justify-center shrink-0">
              <Calculator size={19} />
            </div>
            <div>
              <h3 className="font-black text-base text-slate-900">
                Calculadora Inteligente de Precificação &amp; Risco de Bancada
              </h3>
              <p className="text-xs text-slate-500">
                Evite prejuízo: calcule o preço exato somando peça, cola/frete, maquininha, comissão
                e risco de quebra/garantia
              </p>
            </div>
          </div>
          <button type="button" onClick={onFechar} className="btn-fechar-modal">
            <X size={16} />
          </button>
        </div>

        {/* Seletor Rápido de Risco Técnico */}
        <div className="space-y-1.5">
          <label className="rotulo-campo flex items-center gap-1.5">
            <ShieldAlert size={13} className="text-amber-600" />
            <span>1. Grau de Risco na Bancada / Retorno de Garantia</span>
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
            {niveisRisco.map((n) => (
              <button
                key={n.pct}
                type="button"
                onClick={() => setRiscoBancadaPct(n.pct)}
                className={`p-2.5 rounded-xl border text-left cursor-pointer transition-colors ${
                  riscoBancadaPct === n.pct
                    ? 'bg-indigo-50 border-indigo-400 ring-1 ring-indigo-400'
                    : 'bg-white border-slate-200 hover:bg-slate-50'
                }`}
              >
                <div className="text-xs font-extrabold text-slate-900">{n.titulo}</div>
                <div className="text-[11px] text-slate-500 leading-snug mt-0.5">{n.desc}</div>
              </button>
            ))}
          </div>
        </div>

        {/* Campos Numéricos */}
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          <div>
            <label className="rotulo-campo">Custo da Peça (R$)</label>
            <input
              type="number"
              min={0}
              step="0.01"
              className="input-modal font-bold"
              value={custoPeca}
              onChange={(e) => setCustoPeca(e.target.value)}
            />
          </div>
          <div>
            <label className="rotulo-campo">Frete + Cola/Insumos (R$)</label>
            <input
              type="number"
              min={0}
              step="0.01"
              className="input-modal"
              value={freteInsumos}
              onChange={(e) => setFreteInsumos(e.target.value)}
            />
          </div>
          <div>
            <label className="rotulo-campo">Risco Técnico (%)</label>
            <input
              type="number"
              min={0}
              max={80}
              className="input-modal"
              value={riscoBancadaPct}
              onChange={(e) => setRiscoBancadaPct(Math.max(0, Number(e.target.value) || 0))}
            />
          </div>
          <div>
            <label className="rotulo-campo">Taxa Cartão / Imposto (%)</label>
            <input
              type="number"
              min={0}
              max={45}
              step="0.5"
              className="input-modal"
              value={taxaMaquininhaPct}
              onChange={(e) => setTaxaMaquininhaPct(e.target.value)}
            />
          </div>
          <div>
            <label className="rotulo-campo">Comissão Técnico (%)</label>
            <input
              type="number"
              min={0}
              max={60}
              step="1"
              className="input-modal"
              value={comissaoPct}
              onChange={(e) => setComissaoPct(e.target.value)}
            />
          </div>
          <div>
            <label className="rotulo-campo">Margem Líquida Loja (%)</label>
            <input
              type="number"
              min={5}
              max={75}
              step="1"
              className="input-modal font-bold text-emerald-800"
              value={margemDesejadaPct}
              onChange={(e) => setMargemDesejadaPct(e.target.value)}
            />
          </div>
        </div>

        {/* Painel de Resultado Financeiro Real */}
        <div className="rounded-2xl bg-slate-900 text-white p-4 space-y-3">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="bg-white/5 border border-white/10 rounded-xl p-3">
              <div className="text-[11px] font-bold text-slate-300 uppercase">
                Preço Mínimo (Empate)
              </div>
              <div className="text-base font-black text-amber-300 mt-0.5">
                {formatarMoeda(resultado.precoMinimoEmpate)}
              </div>
              <div className="text-[10px] text-slate-400">
                Abaixo disso a loja assume risco/prejuízo
              </div>
            </div>

            <div className="bg-emerald-500/20 border border-emerald-400/40 rounded-xl p-3">
              <div className="text-[11px] font-bold text-emerald-200 uppercase">
                Preço Recomendado (Cliente)
              </div>
              <div className="text-xl font-black text-emerald-300 mt-0.5">
                {formatarMoeda(resultado.precoRecomendado)}
              </div>
              <div className="text-[10px] text-emerald-200">
                Mão de obra sugerida: {formatarMoeda(resultado.maoDeObraBruta)}
              </div>
            </div>

            <div className="bg-sky-500/20 border border-sky-400/40 rounded-xl p-3">
              <div className="text-[11px] font-bold text-sky-200 uppercase flex items-center gap-1">
                <TrendingUp size={12} />
                <span>Lucro Líquido Real</span>
              </div>
              <div className="text-lg font-black text-white mt-0.5">
                {formatarMoeda(resultado.lucroLiquidoLoja)}
              </div>
              <div className="text-[10px] text-sky-200">
                Margem limpa no bolso: {resultado.margemLiquidaRealPct}%
              </div>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 pt-2 border-t border-white/10 text-[11px] text-slate-300">
            <div>
              Peça + Insumos: <b className="text-white">{formatarMoeda(resultado.custoDiretoTotal)}</b>
            </div>
            <div>
              Fundo Risco ({riscoBancadaPct}%):{' '}
              <b className="text-amber-300">{formatarMoeda(resultado.reservaRiscoReais)}</b>
            </div>
            <div>
              Taxa/Imposto: <b className="text-white">{formatarMoeda(resultado.valorTaxaImposto)}</b>
            </div>
            <div>
              Comissão Técnico:{' '}
              <b className="text-sky-300">{formatarMoeda(resultado.valorComissaoTecnico)}</b>
            </div>
          </div>
        </div>

        {onAplicarNaOs && (
          <div className="bg-indigo-50 border border-indigo-200 rounded-xl p-3 flex flex-wrap items-end justify-between gap-2.5">
            <div className="flex-1 min-w-[200px]">
              <label className="rotulo-campo">Descrição para lançar na OS</label>
              <input
                className="input-modal bg-white"
                value={nomeServico}
                onChange={(e) => setNomeServico(e.target.value)}
                placeholder="Ex.: Troca de Tela + Mão de Obra"
              />
            </div>
            <button
              type="button"
              onClick={() => {
                onAplicarNaOs({
                  nomeServico: nomeServico.trim() || 'Serviço Calculado',
                  precoSugeridoTotal: resultado.precoRecomendado,
                  maoDeObraSugerida: resultado.maoDeObraBruta,
                  custoTotalPeca: resultado.custoDiretoTotal,
                });
                onFechar();
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-extrabold cursor-pointer"
            >
              <Check size={14} />
              <span>Lançar Mão de Obra ({formatarMoeda(resultado.maoDeObraBruta)}) na OS</span>
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
