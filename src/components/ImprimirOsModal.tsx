import React, { useState } from 'react';
import { MessageCircle, Printer, X } from 'lucide-react';
import { CHECKLIST_ITENS_PADRAO, ConfigAssistencia, OrdemServico } from '../types';
import {
  formatarMoeda,
  formatarNumeroOs,
  gerarLinkWhatsApp,
  montarMensagemOsWhatsApp,
  STATUS_OS_META,
  TipoMensagemOsWhatsApp,
} from '../utils/formatters';
import { formatarDataIsoParaBr } from '../lib/dateUtils';
import { imprimirCupomTermico, imprimirDocumentoA4 } from '../utils/impressaoTermica';
import { PixQrCodeBox } from './PixQrCodeBox';
import { PadraoDesbloqueioGrid } from './PadraoDesbloqueioGrid';
import { useVoltarHierarquico } from '../hooks/useVoltarHierarquico';

interface ImprimirOsModalProps {
  visivel: boolean;
  os: OrdemServico | null;
  config: ConfigAssistencia;
  onFechar: () => void;
}

export const ImprimirOsModal: React.FC<ImprimirOsModalProps> = ({
  visivel,
  os,
  config,
  onFechar,
}) => {
  const [formato, setFormato] = useState<'a4' | 'termica80' | 'termica58' | 'etiqueta_bancada'>(
    'a4'
  );

  useVoltarHierarquico(visivel && Boolean(os), onFechar);

  if (!visivel || !os) return null;

  const numOs = formatarNumeroOs(os.numero);
  const aparelho = `${os.aparelho.tipo} — ${os.aparelho.marca} ${os.aparelho.modelo}`.trim();

  const handleImprimir = () => {
    if (formato === 'a4') {
      imprimirDocumentoA4('area-impressao-os-a4', `OS_${numOs}_${os.clienteNome}`);
    } else if (formato === 'etiqueta_bancada') {
      imprimirCupomTermico('area-impressao-etiqueta-bancada', '58mm', `Etiqueta_${numOs}`);
    } else {
      imprimirCupomTermico(
        'area-impressao-os-termica',
        formato === 'termica58' ? '58mm' : '80mm',
        `OS_${numOs}`
      );
    }
  };

  const renderViaA4 = (tituloVia: string, exibirPadraoBancada: boolean) => (
    <div className="border border-slate-400 rounded p-3 space-y-2 text-[11px] bg-white text-slate-900">
      <div className="flex justify-between items-start border-b border-slate-300 pb-2 gap-3">
        <div className="flex items-center gap-2.5">
          {config.logoBase64 && (
            <img
              src={config.logoBase64}
              alt="Logo"
              className="w-12 h-12 object-contain rounded border border-slate-200 p-0.5"
            />
          )}
          <div>
            <div className="font-black text-sm uppercase">{config.nome}</div>
            <div className="text-[10px] text-slate-600">{config.subtitulo}</div>
            <div className="text-[10px]">
              {config.endereco} {config.cidade ? `• ${config.cidade}` : ''}
            </div>
            <div className="text-[10px]">
              Tel/WhatsApp: {config.telefone} {config.cnpjOuCpf ? `• Doc: ${config.cnpjOuCpf}` : ''}
            </div>
          </div>
        </div>
        <div className="text-right shrink-0">
          <div className="font-black text-base">{numOs}</div>
          <div className="font-bold text-[10px] uppercase text-sky-800">{tituloVia}</div>
          <div className="text-[10px]">
            Entrada: {formatarDataIsoParaBr(os.dataAbertura)} às {os.horaAbertura}
          </div>
          {os.previsaoEntrega && (
            <div className="text-[10px] font-bold">
              Previsão: {formatarDataIsoParaBr(os.previsaoEntrega)}
            </div>
          )}
        </div>
      </div>

      <div className="grid grid-cols-12 gap-2">
        <div className={`${exibirPadraoBancada && os.aparelho.padraoDesbloqueio?.length ? 'col-span-5' : 'col-span-6'} border border-slate-200 rounded p-1.5`}>
          <div className="font-bold text-[10px] uppercase text-slate-500">Cliente</div>
          <div className="font-bold">{os.clienteNome}</div>
          <div>Tel: {os.clienteTelefone || '-'}</div>
          {os.clienteCpf && <div>CPF/CNPJ: {os.clienteCpf}</div>}
        </div>
        <div className={`${exibirPadraoBancada && os.aparelho.padraoDesbloqueio?.length ? 'col-span-5' : 'col-span-6'} border border-slate-200 rounded p-1.5`}>
          <div className="font-bold text-[10px] uppercase text-slate-500">Equipamento</div>
          <div className="font-bold">{aparelho}</div>
          <div>
            {os.aparelho.cor ? `Cor: ${os.aparelho.cor} • ` : ''}
            {os.aparelho.imeiOuSerie ? `IMEI/SN: ${os.aparelho.imeiOuSerie}` : 'Sem IMEI/SN'}
            {exibirPadraoBancada && os.aparelho.localizacaoBancada
              ? ` • Local: ${os.aparelho.localizacaoBancada}`
              : ''}
          </div>
          {os.aparelho.acessoriosEntregues.length > 0 && (
            <div>Acessórios: {os.aparelho.acessoriosEntregues.join(', ')}</div>
          )}
        </div>
        {exibirPadraoBancada && os.aparelho.padraoDesbloqueio && os.aparelho.padraoDesbloqueio.length > 0 && (
          <div className="col-span-2 border border-slate-200 rounded p-1 flex flex-col items-center justify-center">
            <span className="text-[9px] font-bold text-slate-500 mb-0.5">Padrão</span>
            <PadraoDesbloqueioGrid valor={os.aparelho.padraoDesbloqueio} readOnly tamanho={58} />
          </div>
        )}
      </div>

      <div className="border border-slate-200 rounded p-1.5 space-y-0.5">
        <div>
          <b>Defeito Relatado:</b> {os.defeitoRelatado}
        </div>
        {os.laudoTecnico && (
          <div>
            <b>Laudo Técnico:</b> {os.laudoTecnico}
          </div>
        )}
        {os.servicoExecutado && (
          <div>
            <b>Serviço Executado:</b> {os.servicoExecutado}
          </div>
        )}
      </div>

      <div className="text-[10px]">
        <b>Checklist de Entrada: </b>
        {CHECKLIST_ITENS_PADRAO.map((c) => {
          const st = os.checklistEntrada[c.chave] || 'nao_testado';
          const marcaSt = st === 'ok' ? 'OK' : st === 'defeito' ? 'DEF' : 'N/T';
          return `${c.label}: [${marcaSt}]`;
        }).join(' • ')}
      </div>

      {os.itens.length > 0 && (
        <table>
          <thead>
            <tr>
              <th>Item / Serviço</th>
              <th style={{ width: '55px', textAlign: 'center' }}>Qtd</th>
              <th style={{ width: '85px', textAlign: 'right' }}>Unit.</th>
              <th style={{ width: '90px', textAlign: 'right' }}>Subtotal</th>
            </tr>
          </thead>
          <tbody>
            {os.itens.map((it) => (
              <tr key={it.id}>
                <td>{it.nome}</td>
                <td style={{ textAlign: 'center' }}>{it.quantidade}</td>
                <td style={{ textAlign: 'right' }}>{formatarMoeda(it.precoUnitario)}</td>
                <td style={{ textAlign: 'right' }}>{formatarMoeda(it.subtotal)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <div className="flex justify-between items-center bg-slate-50 border border-slate-200 rounded p-2 font-bold">
        <div>
          Status: {STATUS_OS_META[os.status].label} • Garantia: {os.garantiaDias} dias
          {os.garantiaAte ? ` (até ${formatarDataIsoParaBr(os.garantiaAte)})` : ''}
        </div>
        <div className="text-right">
          {os.desconto > 0 && <span className="mr-3">Desc: -{formatarMoeda(os.desconto)}</span>}
          {os.sinalPago > 0 && <span className="mr-3">Sinal: {formatarMoeda(os.sinalPago)}</span>}
          <span className="text-sm font-black">Total: {formatarMoeda(os.valorTotal)}</span>
        </div>
      </div>

      <div className="text-[9px] text-slate-600 leading-tight">
        <b>Termos:</b> {os.status === 'entregue' ? config.termoGarantia : config.termoEntrada}
      </div>

      <div className="grid grid-cols-2 gap-6 pt-4 text-center text-[10px] items-end">
        <div className="border-t border-slate-400 pt-1">Assinatura da Assistência</div>
        <div>
          {(os.assinaturaEntregaBase64 || os.assinaturaEntradaBase64) && (
            <img
              src={os.assinaturaEntregaBase64 || os.assinaturaEntradaBase64}
              alt="Assinatura do Cliente"
              className="h-10 w-auto object-contain mx-auto mb-0.5"
            />
          )}
          <div className="border-t border-slate-400 pt-1">
            Assinatura do Cliente ({os.clienteNome})
          </div>
        </div>
      </div>
    </div>
  );

  const botoesWhats: { tipo: TipoMensagemOsWhatsApp; label: string }[] = [
    { tipo: 'entrada', label: 'Entrada' },
    { tipo: 'orcamento', label: 'Orçamento' },
    { tipo: 'aguardando_peca', label: 'Aguard. Peça' },
    { tipo: 'pronto', label: 'Avisar Pronto' },
    { tipo: 'lembrete_retirada', label: 'Lembrete Retirada' },
    { tipo: 'entrega', label: 'Recibo + Garantia' },
  ];

  return (
    <div className="modal-overlay" onClick={onFechar}>
      <div className="modal-container max-w-4xl space-y-3" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
          <h3 className="font-black text-base text-slate-900">
            Imprimir & Enviar Ordem de Serviço {numOs}
          </h3>
          <button type="button" onClick={onFechar} className="btn-fechar-modal">
            <X size={16} />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 bg-slate-50 border border-slate-200 rounded-xl p-2.5">
          <div className="flex flex-wrap items-center gap-1.5">
            {(
              [
                { id: 'a4', label: '📄 Folha A4 (2 Vias)' },
                { id: 'termica80', label: '🧾 Térmica 80mm' },
                { id: 'termica58', label: '🧾 Térmica 58mm' },
                { id: 'etiqueta_bancada', label: '🏷️ Etiqueta Aparelho (Bancada)' },
              ] as const
            ).map((op) => (
              <button
                key={op.id}
                type="button"
                onClick={() => setFormato(op.id)}
                className={`px-3 py-1.5 rounded-lg text-xs font-bold cursor-pointer ${
                  formato === op.id
                    ? 'bg-sky-600 text-white'
                    : 'bg-white border border-slate-300 text-slate-700'
                }`}
              >
                {op.label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleImprimir}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer"
          >
            <Printer size={15} />
            <span>Imprimir Agora</span>
          </button>
        </div>

        {os.clienteTelefone && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="text-xs font-bold text-slate-600 mr-1">Enviar no WhatsApp:</span>
            {botoesWhats.map((b) => (
              <a
                key={b.tipo}
                href={gerarLinkWhatsApp(
                  os.clienteTelefone,
                  montarMensagemOsWhatsApp(b.tipo, os, config)
                )}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 border border-emerald-300 hover:bg-emerald-100 text-emerald-800 text-xs font-bold no-underline"
              >
                <MessageCircle size={12} />
                <span>{b.label}</span>
              </a>
            ))}
          </div>
        )}

        {formato === 'a4' ? (
          <div id="area-impressao-os-a4" className="space-y-3 bg-slate-100 p-3 rounded-xl">
            {renderViaA4('1ª Via — Assistência Técnica', true)}
            <div className="via-corte text-center text-[10px] text-slate-500 border-t border-dashed border-slate-400 pt-1">
              ✂️------------------------------------------- Recorte Aqui -------------------------------------------✂️
            </div>
            {renderViaA4('2ª Via — Cliente', false)}
          </div>
        ) : formato === 'etiqueta_bancada' ? (
          <div className="flex flex-col items-center gap-2 bg-slate-100 p-4 rounded-xl">
            <div className="text-xs font-bold text-slate-600 text-center">
              Etiqueta compacta para colar atrás do aparelho ou no saquinho de peças/parafusos:
            </div>
            <div
              id="area-impressao-etiqueta-bancada"
              className="bg-white border-2 border-slate-900 rounded-lg p-3 text-slate-900 space-y-1.5"
              style={{ width: '255px', fontFamily: 'monospace', fontSize: '11px' }}
            >
              <div className="flex items-center justify-between border-b-2 border-slate-900 pb-1">
                <span className="font-black text-base tracking-tight">{numOs}</span>
                <span className="px-1.5 py-0.5 rounded bg-slate-900 text-white text-[10px] font-black uppercase">
                  {os.prioridade === 'urgente'
                    ? '🔥 URGENTE'
                    : os.prioridade === 'alta'
                      ? '⚡ ALTA'
                      : formatarDataIsoParaBr(os.dataAbertura)}
                </span>
              </div>

              {os.aparelho.localizacaoBancada && (
                <div className="bg-slate-900 text-white px-2 py-0.5 rounded font-black text-center text-xs">
                  GAVETA / CAIXA: {os.aparelho.localizacaoBancada}
                </div>
              )}

              <div>
                <b>CLIENTE:</b> {os.clienteNome}
                {os.clienteTelefone ? ` (${os.clienteTelefone})` : ''}
              </div>
              <div>
                <b>APARELHO:</b> {os.aparelho.marca} {os.aparelho.modelo}
                {os.aparelho.cor ? ` • ${os.aparelho.cor}` : ''}
              </div>
              {os.aparelho.imeiOuSerie && (
                <div>
                  <b>IMEI/SN:</b> {os.aparelho.imeiOuSerie}
                </div>
              )}

              <div className="border-t border-dashed border-slate-400 pt-1 flex items-start justify-between gap-2">
                <div className="space-y-0.5 flex-1">
                  <div>
                    <b>SENHA/PIN:</b> {os.aparelho.senhaDesbloqueio || 'Sem PIN'}
                  </div>
                  <div>
                    <b>DEFEITO:</b> {os.defeitoRelatado.slice(0, 68)}
                  </div>
                  {os.aparelho.acessoriosEntregues.length > 0 && (
                    <div>
                      <b>ACESS.:</b> {os.aparelho.acessoriosEntregues.join(', ')}
                    </div>
                  )}
                </div>
                {os.aparelho.padraoDesbloqueio && os.aparelho.padraoDesbloqueio.length > 0 && (
                  <div className="border border-slate-300 rounded p-0.5 shrink-0">
                    <PadraoDesbloqueioGrid
                      valor={os.aparelho.padraoDesbloqueio}
                      readOnly
                      tamanho={52}
                    />
                  </div>
                )}
              </div>
            </div>
          </div>
        ) : (
          <div className="flex flex-col items-center gap-3">
            <div
              id="area-impressao-os-termica"
              className="cupom-termico-box"
              style={{ width: formato === 'termica58' ? '265px' : '336px' }}
            >
              <div className="text-center">
                {config.logoBase64 && (
                  <img
                    src={config.logoBase64}
                    alt="Logo"
                    className="w-14 h-14 object-contain mx-auto mb-1"
                  />
                )}
                <h4 className="font-black text-sm uppercase">{config.nome}</h4>
                <p>{config.telefone}</p>
                <div className="cupom-divisor" />
                <p className="font-black text-sm">ORDEM DE SERVIÇO {numOs}</p>
                <p>
                  {formatarDataIsoParaBr(os.dataAbertura)} - {os.horaAbertura}
                </p>
                <div className="cupom-divisor" />
              </div>
              <p>
                <b>Cliente:</b> {os.clienteNome}
              </p>
              <p>
                <b>Tel:</b> {os.clienteTelefone || '-'}
              </p>
              <p>
                <b>Aparelho:</b> {aparelho}
              </p>
              {os.aparelho.imeiOuSerie && (
                <p>
                  <b>IMEI/SN:</b> {os.aparelho.imeiOuSerie}
                </p>
              )}
              <p>
                <b>Defeito:</b> {os.defeitoRelatado}
              </p>
              <div className="cupom-divisor" />
              {os.itens.length > 0 && (
                <>
                  {os.itens.map((it) => (
                    <div key={it.id} className="flex justify-between">
                      <span>
                        {it.quantidade}x {it.nome}
                      </span>
                      <span>{formatarMoeda(it.subtotal)}</span>
                    </div>
                  ))}
                  <div className="cupom-divisor" />
                </>
              )}
              <div className="flex justify-between font-bold">
                <span>TOTAL OS:</span>
                <span>{formatarMoeda(os.valorTotal)}</span>
              </div>
              {os.sinalPago > 0 && (
                <div className="flex justify-between">
                  <span>Sinal Pago:</span>
                  <span>{formatarMoeda(os.sinalPago)}</span>
                </div>
              )}
              <div className="flex justify-between font-black">
                <span>RESTANTE:</span>
                <span>{formatarMoeda(os.valorRestante)}</span>
              </div>
              <p className="mt-1">
                <b>Garantia:</b> {os.garantiaDias} dias
              </p>
              <div className="cupom-divisor" />
              <p className="text-[10px] text-center">
                {os.status === 'entregue' ? config.termoGarantia : config.termoEntrada}
              </p>
            </div>

            {config.chavePix && os.valorRestante > 0 && (
              <PixQrCodeBox
                chavePix={config.chavePix}
                nomeRecebedor={config.nome}
                cidadeRecebedor={config.cidade}
                valor={os.valorRestante}
                txid={`OS${os.numero}`}
                compacto
              />
            )}
          </div>
        )}
      </div>
    </div>
  );
};
