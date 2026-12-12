import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  Archive,
  Clock,
  ExternalLink,
  FileWarning,
  MessageCircle,
  Printer,
  Scale,
  Search,
  X,
} from 'lucide-react';
import { ConfigAssistencia, OrdemServico } from '../types';
import {
  formatarMoeda,
  formatarNumeroOs,
  gerarLinkWhatsApp,
  STATUS_OS_META,
} from '../utils/formatters';
import { formatarDataIsoParaBr, obterDataLocalISO } from '../lib/dateUtils';
import { imprimirDocumentoA4 } from '../utils/impressaoTermica';
import { useVoltarHierarquico } from '../hooks/useVoltarHierarquico';

interface CentralAntiAbandonoModalProps {
  visivel: boolean;
  ordens: OrdemServico[];
  config: ConfigAssistencia;
  onFechar: () => void;
  onAbrirOs: (os: OrdemServico) => void;
}

export type FaixaAbandono = 'recente' | 'lembrete_15' | 'guarda_30' | 'juridico_90';

export function calcularDiasRetencaoOs(os: OrdemServico, hojeIso: string): number {
  const refIso = (os.dataConclusao || os.dataAbertura || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(refIso) || !/^\d{4}-\d{2}-\d{2}$/.test(hojeIso)) return 0;
  const [a1, m1, d1] = refIso.split('-').map(Number);
  const [a2, m2, d2] = hojeIso.split('-').map(Number);
  const diff = Math.floor((Date.UTC(a2, m2 - 1, d2) - Date.UTC(a1, m1 - 1, d1)) / 86400000);
  return Math.max(0, diff);
}

export function classificarFaixaAbandono(dias: number): FaixaAbandono {
  if (dias >= 90) return 'juridico_90';
  if (dias >= 30) return 'guarda_30';
  if (dias >= 15) return 'lembrete_15';
  return 'recente';
}

export function montarMensagemAntiAbandonoWhatsApp(
  os: OrdemServico,
  config: ConfigAssistencia,
  diasRetido: number,
  taxaGuardaCalculada: number,
  incluirTaxaGuarda: boolean
): string {
  const numOs = formatarNumeroOs(os.numero);
  const aparelho = `${os.aparelho.marca} ${os.aparelho.modelo}`.trim() || os.aparelho.tipo;
  const faixa = classificarFaixaAbandono(diasRetido);
  const linhas: string[] = [];

  if (faixa === 'juridico_90') {
    linhas.push(`*NOTIFICAÇÃO FORMAL DE RETIRADA — ${config.nome.toUpperCase()}*`);
    linhas.push(`Ref.: Ordem de Serviço *${numOs}*`);
    linhas.push('');
    linhas.push(`Prezado(a) *${os.clienteNome}*,`);
    linhas.push(
      `Informamos que o equipamento *${aparelho}*${
        os.aparelho.imeiOuSerie ? ` (IMEI/Série: ${os.aparelho.imeiOuSerie})` : ''
      } encontra-se sob guarda desta assistência há *${diasRetido} dias* sem retirada.`
    );
    if (os.valorRestante > 0) {
      linhas.push(`• Saldo pendente da OS: *${formatarMoeda(os.valorRestante)}*`);
    }
    if (incluirTaxaGuarda && taxaGuardaCalculada > 0) {
      linhas.push(`• Taxa de guarda/armazenamento acumulada: *${formatarMoeda(taxaGuardaCalculada)}*`);
    }
    linhas.push('');
    linhas.push(
      `Solicitamos a retirada improrrogável no prazo de *15 (quinze) dias corridos*. Decorrido este prazo sem manifestação, o equipamento será enquadrado como bem abandonado nos termos do *Art. 1.275, inciso III, do Código Civil* e das condições do Termo de Entrada, podendo ser destinado a descarte técnico, reciclagem ou ressarcimento dos custos operacionais e peças aplicadas.`
    );
  } else if (faixa === 'guarda_30') {
    linhas.push(`*AVISO DE CUSTÓDIA E RETIRADA (30+ DIAS) — ${config.nome}*`);
    linhas.push(`Olá, *${os.clienteNome}*!`);
    linhas.push(
      `Seu aparelho *${aparelho}* (${numOs}) já está aguardando retirada/posicionamento em nossa loja há *${diasRetido} dias*.`
    );
    if (os.valorRestante > 0) {
      linhas.push(`💰 Valor restante da OS: *${formatarMoeda(os.valorRestante)}*`);
    }
    if (incluirTaxaGuarda && taxaGuardaCalculada > 0) {
      linhas.push(
        `📦 Taxa de guarda após carência: *${formatarMoeda(taxaGuardaCalculada)}* (evite acúmulo retirando esta semana).`
      );
    }
    if (config.chavePix && os.valorRestante > 0) {
      linhas.push(`💠 Chave PIX para agilizar: ${config.chavePix}`);
    }
    linhas.push('Por favor, confirme o melhor dia para retirar seu equipamento no balcão.');
  } else {
    linhas.push(`*LEMBRETE DE RETIRADA — ${config.nome}*`);
    linhas.push(`Olá, *${os.clienteNome}*! Tudo bem?`);
    linhas.push(
      `Passando para lembrar que seu aparelho *${aparelho}* (${numOs} — status: *${
        STATUS_OS_META[os.status].label
      }*) está aguardando você há *${diasRetido} dia(s)*.`
    );
    if (os.valorRestante > 0) {
      linhas.push(`💰 Saldo para retirada: *${formatarMoeda(os.valorRestante)}*`);
      if (config.chavePix) {
        linhas.push(`💠 PIX da loja: ${config.chavePix}`);
      }
    }
    if (config.endereco) {
      linhas.push(`📍 Endereço: ${config.endereco}${config.cidade ? ` - ${config.cidade}` : ''}`);
    }
  }

  return linhas.join('\n');
}

export const CentralAntiAbandonoModal: React.FC<CentralAntiAbandonoModalProps> = ({
  visivel,
  ordens,
  config,
  onFechar,
  onAbrirOs,
}) => {
  const [filtroFaixa, setFiltroFaixa] = useState<'todos' | '15+' | '30+' | '90+' | 'prontos'>('15+');
  const [busca, setBusca] = useState('');
  const [diasCarenciaGuarda, setDiasCarenciaGuarda] = useState(30);
  const [valorDiariaGuarda, setValorDiariaGuarda] = useState(3);
  const [incluirTaxaNoWhats, setIncluirTaxaNoWhats] = useState(true);
  const [osNotificacaoFormal, setOsNotificacaoFormal] = useState<OrdemServico | null>(null);

  useVoltarHierarquico(visivel, onFechar);

  const hojeIso = obterDataLocalISO();

  const registros = useMemo(() => {
    return ordens
      .filter((o) => o.status !== 'entregue')
      .map((os) => {
        const dias = calcularDiasRetencaoOs(os, hojeIso);
        const faixa = classificarFaixaAbandono(dias);
        const diasExcedentes = Math.max(0, dias - Math.max(0, diasCarenciaGuarda));
        const taxaGuarda = Number((diasExcedentes * Math.max(0, valorDiariaGuarda)).toFixed(2));
        return { os, dias, faixa, diasExcedentes, taxaGuarda };
      })
      .sort((a, b) => b.dias - a.dias);
  }, [ordens, hojeIso, diasCarenciaGuarda, valorDiariaGuarda]);

  const resumo = useMemo(() => {
    const retidos15 = registros.filter((r) => r.dias >= 15);
    const criticos30 = registros.filter((r) => r.dias >= 30);
    const juridicos90 = registros.filter((r) => r.dias >= 90);
    const capitalTravado = registros
      .filter((r) => r.os.status === 'pronto' || r.dias >= 15)
      .reduce((acc, r) => acc + (r.os.valorRestante || 0), 0);
    const custoPecasTravado = registros.reduce(
      (acc, r) =>
        acc +
        r.os.itens
          .filter((i) => i.tipo === 'peca')
          .reduce((s, it) => s + (it.precoCusto || 0) * it.quantidade, 0),
      0
    );
    return {
      totalNaLoja: registros.length,
      retidos15: retidos15.length,
      criticos30: criticos30.length,
      juridicos90: juridicos90.length,
      capitalTravado,
      custoPecasTravado,
    };
  }, [registros]);

  const filtrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    return registros.filter((r) => {
      if (filtroFaixa === '15+' && r.dias < 15) return false;
      if (filtroFaixa === '30+' && r.dias < 30) return false;
      if (filtroFaixa === '90+' && r.dias < 90) return false;
      if (filtroFaixa === 'prontos' && r.os.status !== 'pronto') return false;
      if (!q) return true;
      return [
        formatarNumeroOs(r.os.numero),
        r.os.clienteNome,
        r.os.clienteTelefone,
        r.os.aparelho.marca,
        r.os.aparelho.modelo,
        r.os.aparelho.imeiOuSerie || '',
        r.os.aparelho.localizacaoBancada || '',
      ]
        .join(' ')
        .toLowerCase()
        .includes(q);
    });
  }, [registros, filtroFaixa, busca]);

  if (!visivel) return null;

  return (
    <div className="modal-overlay" onClick={onFechar}>
      <div
        className="modal-container max-w-5xl space-y-4"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-slate-200 pb-2.5 gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center shrink-0">
              <Scale size={19} />
            </div>
            <div>
              <h3 className="font-black text-base text-slate-900">
                Central Anti-Abandono &amp; Retirada de Aparelhos
              </h3>
              <p className="text-xs text-slate-500">
                Destrave capital parado na prateleira com lembretes graduais, cálculo de guarda e
                notificação legal (Art. 1.275, III do Código Civil)
              </p>
            </div>
          </div>
          <button type="button" onClick={onFechar} className="btn-fechar-modal">
            <X size={16} />
          </button>
        </div>

        {/* KPIs de Prateleira Parada */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
          <div className="bg-slate-50 border border-slate-200 rounded-xl p-3">
            <div className="text-[11px] font-bold uppercase text-slate-500">
              Na Bancada / Prateleira
            </div>
            <div className="text-lg font-black text-slate-900 mt-0.5">
              {resumo.totalNaLoja} aparelho(s)
            </div>
            <div className="text-[11px] text-slate-500">{resumo.retidos15} com 15+ dias</div>
          </div>

          <div className="bg-amber-50 border border-amber-200 rounded-xl p-3">
            <div className="text-[11px] font-bold uppercase text-amber-800">
              Alerta 30+ Dias (Guarda)
            </div>
            <div className="text-lg font-black text-amber-900 mt-0.5">
              {resumo.criticos30} aparelho(s)
            </div>
            <div className="text-[11px] text-amber-800">Exigem cobrança ativa</div>
          </div>

          <div className="bg-rose-50 border border-rose-200 rounded-xl p-3">
            <div className="text-[11px] font-bold uppercase text-rose-800">
              Crítico 90+ Dias (Jurídico)
            </div>
            <div className="text-lg font-black text-rose-900 mt-0.5">
              {resumo.juridicos90} aparelho(s)
            </div>
            <div className="text-[11px] text-rose-700">Notificação extrajudicial</div>
          </div>

          <div className="bg-emerald-50 border border-emerald-200 rounded-xl p-3">
            <div className="text-[11px] font-bold uppercase text-emerald-800">
              Capital Travado a Receber
            </div>
            <div className="text-lg font-black text-emerald-900 mt-0.5">
              {formatarMoeda(resumo.capitalTravado)}
            </div>
            <div className="text-[11px] text-emerald-700">
              Peças aplicadas: {formatarMoeda(resumo.custoPecasTravado)}
            </div>
          </div>
        </div>

        {/* Regra de Carência e Taxa Diária de Guarda */}
        <div className="bg-sky-50/70 border border-sky-200 rounded-xl p-3 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1.5">
              <Clock size={14} className="text-sky-700" />
              <span className="font-extrabold text-slate-800">Carência grátis (dias):</span>
              <input
                type="number"
                min={0}
                max={180}
                value={diasCarenciaGuarda}
                onChange={(e) => setDiasCarenciaGuarda(Math.max(0, Number(e.target.value) || 0))}
                className="w-16 px-2 py-1 rounded-lg border border-slate-300 bg-white font-bold text-center"
              />
            </div>
            <div className="flex items-center gap-1.5">
              <span className="font-extrabold text-slate-800">Diária de guarda (R$/dia):</span>
              <input
                type="number"
                min={0}
                step="0.5"
                value={valorDiariaGuarda}
                onChange={(e) => setValorDiariaGuarda(Math.max(0, Number(e.target.value) || 0))}
                className="w-20 px-2 py-1 rounded-lg border border-slate-300 bg-white font-bold text-center"
              />
            </div>
          </div>

          <label className="inline-flex items-center gap-2 font-bold text-slate-800 cursor-pointer">
            <input
              type="checkbox"
              checked={incluirTaxaNoWhats}
              onChange={(e) => setIncluirTaxaNoWhats(e.target.checked)}
              className="accent-sky-600"
            />
            <span>Incluir valor da taxa de guarda na mensagem do WhatsApp</span>
          </label>
        </div>

        {/* Filtros e Busca */}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap gap-1.5">
            {(
              [
                { id: '15+', label: `🟡 15+ Dias (${resumo.retidos15})` },
                { id: '30+', label: `🟠 30+ Dias (${resumo.criticos30})` },
                { id: '90+', label: `🔴 90+ Dias (${resumo.juridicos90})` },
                { id: 'prontos', label: '✅ Prontos p/ Retirada' },
                { id: 'todos', label: `Todos na Loja (${resumo.totalNaLoja})` },
              ] as const
            ).map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFiltroFaixa(f.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-extrabold cursor-pointer ${
                  filtroFaixa === f.id
                    ? 'bg-slate-900 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {f.label}
              </button>
            ))}
          </div>

          <div className="relative min-w-[220px] flex-1 max-w-xs">
            <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
            <input
              className="input-modal pl-8"
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar OS, cliente, gaveta ou IMEI..."
            />
          </div>
        </div>

        {/* Lista de Aparelhos Retidos */}
        {filtrados.length === 0 ? (
          <div className="p-8 text-center rounded-2xl bg-slate-50 border border-slate-200 text-xs text-slate-600 space-y-1">
            <Archive size={24} className="mx-auto text-emerald-600 mb-1" />
            <div className="font-extrabold text-sm text-slate-900">
              Nenhum aparelho encalhado nesta faixa!
            </div>
            <div>
              Troque para &ldquo;Todos na Loja&rdquo; caso queira visualizar aparelhos recentes (0 a
              14 dias).
            </div>
          </div>
        ) : (
          <div className="space-y-2.5 max-h-[380px] overflow-y-auto pr-1">
            {filtrados.map(({ os, dias, faixa, taxaGuarda }) => {
              const metaStatus = STATUS_OS_META[os.status];
              const badgeFaixa =
                faixa === 'juridico_90'
                  ? {
                      label: `🔴 ${dias} dias — Abandono Legal (90+d)`,
                      cls: 'bg-rose-100 text-rose-900 border-rose-300',
                    }
                  : faixa === 'guarda_30'
                    ? {
                        label: `🟠 ${dias} dias — Cobrar Guarda (30+d)`,
                        cls: 'bg-amber-100 text-amber-900 border-amber-300',
                      }
                    : faixa === 'lembrete_15'
                      ? {
                          label: `🟡 ${dias} dias — Lembrete Retirada`,
                          cls: 'bg-yellow-100 text-yellow-900 border-yellow-300',
                        }
                      : {
                          label: `🟢 ${dias} dia(s) na loja`,
                          cls: 'bg-emerald-50 text-emerald-800 border-emerald-200',
                        };

              return (
                <div
                  key={os.id}
                  className="bg-white border border-slate-200 rounded-xl p-3.5 flex flex-wrap items-center justify-between gap-3 shadow-2xs"
                >
                  <div className="space-y-1 min-w-[240px] flex-1">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-black text-sm text-slate-900">
                        {formatarNumeroOs(os.numero)}
                      </span>
                      <span
                        className="px-2 py-0.5 rounded-full text-[11px] font-extrabold border"
                        style={{
                          background: metaStatus.bg,
                          color: metaStatus.cor,
                          borderColor: metaStatus.borda,
                        }}
                      >
                        {metaStatus.label}
                      </span>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[11px] font-extrabold border ${badgeFaixa.cls}`}
                      >
                        {badgeFaixa.label}
                      </span>
                      {os.aparelho.localizacaoBancada && (
                        <span className="px-2 py-0.5 rounded-md bg-slate-800 text-white text-[10px] font-bold">
                          📍 {os.aparelho.localizacaoBancada}
                        </span>
                      )}
                    </div>

                    <div className="text-xs font-extrabold text-slate-900">
                      {os.clienteNome} • {os.clienteTelefone || 'Sem telefone'}
                    </div>
                    <div className="text-xs text-slate-700">
                      📱 {os.aparelho.marca} {os.aparelho.modelo}
                      {os.aparelho.imeiOuSerie ? ` • IMEI/SN: ${os.aparelho.imeiOuSerie}` : ''} •
                      Entrada: {formatarDataIsoParaBr(os.dataAbertura)}
                    </div>
                    <div className="text-[11px] text-slate-600 flex flex-wrap gap-3">
                      <span>
                        Saldo OS: <b className="text-slate-900">{formatarMoeda(os.valorRestante)}</b>
                      </span>
                      {taxaGuarda > 0 && (
                        <span className="text-amber-800 font-bold">
                          + Guarda estimada: {formatarMoeda(taxaGuarda)}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    {os.clienteTelefone && (
                      <a
                        href={gerarLinkWhatsApp(
                          os.clienteTelefone,
                          montarMensagemAntiAbandonoWhatsApp(
                            os,
                            config,
                            dias,
                            taxaGuarda,
                            incluirTaxaNoWhats
                          )
                        )}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold no-underline"
                      >
                        <MessageCircle size={13} />
                        <span>
                          {faixa === 'juridico_90'
                            ? 'Notificar 90d (WhatsApp)'
                            : faixa === 'guarda_30'
                              ? 'Cobrar Retirada 30d'
                              : 'Lembrar no WhatsApp'}
                        </span>
                      </a>
                    )}

                    <button
                      type="button"
                      onClick={() => setOsNotificacaoFormal(os)}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-50 hover:bg-amber-100 border border-amber-300 text-amber-950 text-xs font-extrabold cursor-pointer"
                      title="Gerar carta formal A4 de notificação de retirada e guarda"
                    >
                      <FileWarning size={13} />
                      <span>Carta Formal A4</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => {
                        onFechar();
                        onAbrirOs(os);
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-bold cursor-pointer"
                    >
                      <ExternalLink size={13} />
                      <span>Abrir OS</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* Pré-visualização e Impressão da Notificação Extrajudicial A4 */}
        {osNotificacaoFormal && (() => {
          const diasCarta = calcularDiasRetencaoOs(osNotificacaoFormal, hojeIso);
          const diasExcCarta = Math.max(0, diasCarta - Math.max(0, diasCarenciaGuarda));
          const taxaCarta = Number((diasExcCarta * Math.max(0, valorDiariaGuarda)).toFixed(2));
          const numCarta = formatarNumeroOs(osNotificacaoFormal.numero);

          return (
            <div className="border-2 border-amber-400 rounded-2xl bg-amber-50/40 p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 text-xs font-black text-amber-950">
                  <AlertTriangle size={15} className="text-amber-700" />
                  <span>
                    Notificação Formal Pronta para Impressão — {numCarta} ({osNotificacaoFormal.clienteNome})
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      imprimirDocumentoA4(
                        'area-notificacao-abandono-a4',
                        `Notificacao_Retirada_${numCarta}`
                      )
                    }
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-extrabold cursor-pointer"
                  >
                    <Printer size={13} />
                    <span>Imprimir Carta A4</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setOsNotificacaoFormal(null)}
                    className="px-2.5 py-1.5 rounded-lg bg-white border border-slate-300 text-xs font-bold cursor-pointer"
                  >
                    Fechar Carta
                  </button>
                </div>
              </div>

              <div
                id="area-notificacao-abandono-a4"
                className="bg-white border border-slate-300 rounded-xl p-5 text-xs text-slate-900 space-y-3 leading-relaxed"
              >
                <div className="border-b border-slate-300 pb-2.5 flex justify-between items-start">
                  <div>
                    <div className="font-black text-sm uppercase">{config.nome}</div>
                    <div>
                      {config.endereco} {config.cidade ? `• ${config.cidade}` : ''}
                    </div>
                    <div>
                      Tel/WhatsApp: {config.telefone}{' '}
                      {config.cnpjOuCpf ? `• CNPJ/CPF: ${config.cnpjOuCpf}` : ''}
                    </div>
                  </div>
                  <div className="text-right">
                    <div className="font-black text-sm">NOTIFICAÇÃO DE RETIRADA</div>
                    <div>Ref.: {numCarta}</div>
                    <div>Emissão: {formatarDataIsoParaBr(hojeIso)}</div>
                  </div>
                </div>

                <p>
                  <b>Destinatário(a):</b> {osNotificacaoFormal.clienteNome} • Tel:{' '}
                  {osNotificacaoFormal.clienteTelefone || '-'}{' '}
                  {osNotificacaoFormal.clienteCpf ? `• CPF/CNPJ: ${osNotificacaoFormal.clienteCpf}` : ''}
                </p>

                <p>
                  Comunicamos formalmente que o equipamento{' '}
                  <b>
                    {osNotificacaoFormal.aparelho.tipo} {osNotificacaoFormal.aparelho.marca}{' '}
                    {osNotificacaoFormal.aparelho.modelo}
                  </b>
                  {osNotificacaoFormal.aparelho.imeiOuSerie
                    ? ` (IMEI/Série: ${osNotificacaoFormal.aparelho.imeiOuSerie})`
                    : ''}
                  , deixado em nossa assistência em{' '}
                  <b>{formatarDataIsoParaBr(osNotificacaoFormal.dataAbertura)}</b> sob a Ordem de
                  Serviço <b>{numCarta}</b>, permanece sob nossa custódia há <b>{diasCarta} dias</b>{' '}
                  aguardando retirada.
                </p>

                <div className="border border-slate-300 rounded p-2.5 bg-slate-50 space-y-1">
                  <div>
                    • Status atual da OS: <b>{STATUS_OS_META[osNotificacaoFormal.status].label}</b>
                  </div>
                  <div>
                    • Saldo pendente do serviço/peças:{' '}
                    <b>{formatarMoeda(osNotificacaoFormal.valorRestante)}</b>
                  </div>
                  {incluirTaxaNoWhats && taxaCarta > 0 && (
                    <div>
                      • Taxa de guarda e armazenamento ({diasExcCarta} dias após carência):{' '}
                      <b>{formatarMoeda(taxaCarta)}</b>
                    </div>
                  )}
                </div>

                <p>
                  Solicitamos o comparecimento para retirada e quitação no prazo improrrogável de{' '}
                  <b>15 (quinze) dias corridos</b> a contar do recebimento desta notificação. Findo o
                  prazo legal sem manifestação ou retirada, fica configurada a renúncia/abandono do
                  bem móvel, conforme o <b>Art. 1.275, inciso III, do Código Civil Brasileiro</b> e o
                  Termo de Entrada assinado, autorizando a destinação técnica para cobertura de
                  custos de bancada, peças e armazenamento ou descarte ecológico.
                </p>

                <div className="grid grid-cols-2 gap-8 pt-6 text-center text-[11px]">
                  <div className="border-t border-slate-400 pt-1">
                    {config.nome} — Responsável
                  </div>
                  <div className="border-t border-slate-400 pt-1">
                    Ciência / Recebimento ({osNotificacaoFormal.clienteNome})
                  </div>
                </div>
              </div>
            </div>
          );
        })()}
      </div>
    </div>
  );
};
