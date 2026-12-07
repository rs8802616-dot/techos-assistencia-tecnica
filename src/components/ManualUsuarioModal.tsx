import React from 'react';
import { BookOpen, X } from 'lucide-react';
import { useVoltarHierarquico } from '../hooks/useVoltarHierarquico';

interface ManualUsuarioModalProps {
  visivel: boolean;
  onFechar: () => void;
}

export const ManualUsuarioModal: React.FC<ManualUsuarioModalProps> = ({ visivel, onFechar }) => {
  useVoltarHierarquico(visivel, onFechar);

  if (!visivel) return null;

  return (
    <div className="modal-overlay" onClick={onFechar}>
      <div className="modal-container max-w-2xl space-y-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between border-b border-slate-200 pb-2.5">
          <div className="flex items-center gap-2">
            <BookOpen size={19} className="text-sky-600" />
            <h3 className="font-black text-base text-slate-900">
              Guia Rápido — Sistema de Assistência Técnica
            </h3>
          </div>
          <button type="button" onClick={onFechar} className="btn-fechar-modal">
            <X size={16} />
          </button>
        </div>

        <div className="space-y-3 text-xs text-slate-700 leading-relaxed">
          <div className="p-3 rounded-xl bg-sky-50 border border-sky-200">
            <div className="font-extrabold text-sky-900 text-sm mb-1">
              1. Fluxo da Ordem de Serviço (OS)
            </div>
            <p>
              Clique em <b>+ Nova OS</b> no topo, escolha ou cadastre o cliente, preencha os dados
              do aparelho (IMEI/série, senha, acessórios, checklist de entrada e fotos) e o defeito
              relatado. Em seguida, imprima a <b>via de entrada (A4 ou Térmica)</b> ou envie no WhatsApp.
            </p>
          </div>

          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200">
            <div className="font-extrabold text-slate-900 text-sm mb-1">
              2. Orçamento, Peças e Baixa Automática de Estoque
            </div>
            <p>
              Na aba <b>4. Peças & Orçamento</b> dentro da OS, busque peças do seu estoque ou lance
              mão de obra. Quando a OS mudar para <i>Aprovado</i>, <i>Em Bancada</i>, <i>Pronto</i>{' '}
              ou for finalizada, as peças vinculadas são baixadas automaticamente uma única vez.
            </p>
          </div>

          <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
            <div className="font-extrabold text-emerald-900 text-sm mb-1">
              3. Entrega, Garantia & Venda Balcão
            </div>
            <p>
              Quando o aparelho ficar pronto, clique em <b>Finalizar / Receber</b>. O sistema calcula
              o restante (abatendo o sinal), gera a validade da garantia, registra no Caixa/Relatórios
              e exibe o QR Code PIX offline (se a sua Chave PIX estiver preenchida em Configurações).
              Acessórios como cabos, capinhas e películas podem ser vendidos direto pelo <b>Estoque & Balcão</b>.
            </p>
          </div>

          <div className="p-3 rounded-xl bg-amber-50 border border-amber-200">
            <div className="font-extrabold text-amber-900 text-sm mb-1">
              4. Funcionamento 100% Local & Backup
            </div>
            <p>
              Todos os dados ficam gravados neste computador, sem usar nenhuma API externa ou banco
              dos seus outros apps. Sempre que quiser guardar uma cópia de segurança (ou levar para
              outro PC/servidor futuro), abra <b>Configurações → Banco Local & Backup</b> e clique em{' '}
              <b>Baixar Backup Agora</b>.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
};
