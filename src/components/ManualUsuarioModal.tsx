import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  BarChart3,
  BookOpen,
  Calculator,
  ChevronLeft,
  ChevronRight,
  ClipboardList,
  Crown,
  Package,
  QrCode,
  Rocket,
  Scale,
  Search,
  ShieldCheck,
  ShoppingCart,
  Sparkles,
  Store,
  Tag,
  Wrench,
  X,
} from 'lucide-react';
import { PermissoesMembro } from '../types';
import { useVoltarHierarquico } from '../hooks/useVoltarHierarquico';

interface ManualUsuarioModalProps {
  visivel: boolean;
  onFechar: () => void;
  ehAdmin?: boolean;
  nomeLoja?: string;
  nomeOperador?: string;
  permissoes?: PermissoesMembro;
}

interface TopicoManual {
  id: string;
  numero: number;
  categoria: string;
  titulo: string;
  tituloCurto: string;
  destaque: string;
  keywords: string;
  novo?: boolean;
  icone: React.ReactNode;
  conteudo: React.ReactNode;
}

function normalizarBusca(texto: string): string {
  return texto
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

export const ManualUsuarioModal: React.FC<ManualUsuarioModalProps> = ({
  visivel,
  onFechar,
  ehAdmin = true,
  nomeLoja = 'Minha Assistência Técnica',
  nomeOperador = 'Operador',
  permissoes,
}) => {
  const [termoBusca, setTermoBusca] = useState('');
  const [topicoId, setTopicoId] = useState('visao_geral');
  const scrollConteudoRef = useRef<HTMLDivElement | null>(null);

  useVoltarHierarquico(visivel, onFechar);

  const topicos = useMemo<TopicoManual[]>(() => {
    let n = 1;
    const lista: TopicoManual[] = [
      {
        id: 'visao_geral',
        numero: n++,
        categoria: '1. Comece Aqui',
        titulo: 'Visão Geral & Rotina Diária da Assistência (5 Passos)',
        tituloCurto: 'Visão Geral & Rotina',
        destaque: 'Do check-in na bancada ao fechamento do caixa',
        keywords: 'inicio rotina passo a passo menu lateral atalhos f2 f4 f8 visao geral',
        icone: <Rocket size={16} />,
        conteudo: (
          <div className="space-y-4">
            <div className="rounded-2xl border border-sky-200 bg-gradient-to-br from-sky-50 to-indigo-50 p-4 text-slate-800">
              <div className="flex items-center gap-2 font-black text-slate-900 text-sm sm:text-base mb-1">
                <Sparkles size={18} className="text-sky-600 shrink-0" />
                <span>Manual Completo — {nomeLoja}</span>
              </div>
              <p className="text-xs sm:text-[13px] leading-relaxed text-slate-700 m-0">
                O sistema separa claramente a <strong>Bancada Técnica (Ordens de Serviço e Serviços)</strong>{' '}
                do <strong>PDV Balcão (Venda Rápida de Acessórios e Peças)</strong>, integrando{' '}
                <strong>Checklist Anti-Conflito com Fotos</strong>, <strong>QR Code PIX Offline</strong>,{' '}
                <strong>Central Anti-Abandono</strong>, <strong>Calculadora de Preço Seguro</strong> e{' '}
                <strong>Nuvem Segura Firebase</strong>.
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2.5">
              <h4 className="text-xs sm:text-sm font-black text-slate-900 m-0">
                Os 5 passos da operação diária sem furo de estoque nem dor de cabeça
              </h4>
              {[
                {
                  num: 1,
                  cor: 'border-l-emerald-600 bg-emerald-50/40',
                  badge: 'bg-emerald-600',
                  titulo: 'Abra o Turno do Caixa (Menu Lateral → Caixa / Turno)',
                  texto:
                    'Informe o fundo de troco inicial da gaveta para registrar todas as entradas em Dinheiro, PIX, Cartão e Fiado do expediente.',
                },
                {
                  num: 2,
                  cor: 'border-l-sky-600 bg-sky-50/40',
                  badge: 'bg-sky-600',
                  titulo: 'Faça o Check-in Blindado da OS (+ Nova OS ou tecla F2)',
                  texto:
                    'Cadastre o cliente, IMEI/Série, senha/padrão, gaveta física, marque o Checklist de Entrada, tire até 6 fotos e imprima a Etiqueta de Bancada + Via do Cliente.',
                },
                {
                  num: 3,
                  cor: 'border-l-indigo-600 bg-indigo-50/40',
                  badge: 'bg-indigo-600',
                  titulo: 'Lance Serviços e Peças na OS (com Baixa Automática)',
                  texto:
                    'Os Serviços aparecem exclusivamente dentro da OS/Orçamento. Quando a OS muda para Aprovado, Em Reparo, Pronto ou Entregue, as peças são baixadas automaticamente uma única vez.',
                },
                {
                  num: 4,
                  cor: 'border-l-amber-500 bg-amber-50/50',
                  badge: 'bg-amber-600',
                  titulo: 'Venda Acessórios no PDV Balcão (tecla F4) e Monitore Prateleira',
                  texto:
                    'Capinhas, películas, cabos e fones ficam limpos no PDV Balcão (bipe pelo leitor USB ou câmera). Use a Central Anti-Abandono para aparelhos parados há 15, 30 ou 90+ dias.',
                },
                {
                  num: 5,
                  cor: 'border-l-slate-800 bg-slate-50',
                  badge: 'bg-slate-800',
                  titulo: 'Entregue com Termo de Garantia e Feche o Turno',
                  texto:
                    'Ao clicar em Finalizar / Receber na OS, o sistema abate o sinal pago, gera QR Code PIX, colhe assinatura de retirada e ativa a contagem automática da garantia.',
                },
              ].map((p) => (
                <div
                  key={p.num}
                  className={`flex items-start gap-3 p-3 rounded-xl border border-slate-200 border-l-4 ${p.cor}`}
                >
                  <span
                    className={`${p.badge} text-white w-6 h-6 rounded-full inline-flex items-center justify-center text-xs font-black shrink-0 mt-0.5`}
                  >
                    {p.num}
                  </span>
                  <div>
                    <div className="text-xs sm:text-sm font-extrabold text-slate-900">{p.titulo}</div>
                    <p className="text-xs text-slate-600 mt-0.5 mb-0 leading-relaxed">{p.texto}</p>
                  </div>
                </div>
              ))}
            </div>

            <div className="rounded-xl border border-slate-200 bg-slate-100 px-3.5 py-2.5 text-xs text-slate-700 flex flex-wrap gap-x-4 gap-y-1">
              <strong className="text-slate-900">Atalhos Rápidos no Computador:</strong>
              <span>
                <code>F2</code> Abrir Nova OS
              </span>
              <span>
                <code>F4</code> Ir para PDV Balcão
              </span>
              <span>
                <code>F8</code> Orçamentos Rápidos
              </span>
              <span>
                <code>ESC</code> Fechar janelas
              </span>
            </div>
          </div>
        ),
      },
      {
        id: 'checkin_os',
        numero: n++,
        categoria: '2. Bancada & Ordens de Serviço',
        titulo: 'Check-in Blindado de OS (Checklist, Fotos, Senha & Assinatura)',
        tituloCurto: 'Check-in Blindado da OS',
        destaque: 'Elimine disputas do tipo "estava funcionando antes"',
        keywords:
          'nova os entrada checklist defeito risco tela face id biometria foto assinatura padrao desbloqueio pin imei',
        icone: <Wrench size={16} />,
        conteudo: (
          <div className="space-y-3.5 text-xs text-slate-700 leading-relaxed">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2">
              <h4 className="text-sm font-black text-slate-900 m-0">
                Como blindar a assistência na recepção do aparelho
              </h4>
              <ul className="pl-5 m-0 space-y-2 list-disc">
                <li>
                  <strong>Passaporte Automático por IMEI / Nº de Série:</strong> assim que você digita
                  ou bipa o IMEI/Série na aba <b>1. Atendimento</b>, o sistema verifica na hora se o
                  aparelho já passou pela loja, mostra se a garantia anterior está ativa e alerta
                  quais defeitos já existiam no check-in anterior.
                </li>
                <li>
                  <strong>Senha / PIN + Desenho do Padrão Android:</strong> anote o PIN ou desenhe o
                  padrão de 9 pontos na grade interativa. O desenho sai impresso na{' '}
                  <b>1ª Via da Bancada</b> e na <b>Etiqueta do Aparelho</b> (nunca na via do cliente),
                  evitando ligar para o cliente no meio do reparo.
                </li>
                <li>
                  <strong>Aba 2. Checklist &amp; Fotos (Entrada e Saída):</strong> marque cada item
                  como <b>OK</b>, <b>Defeito</b> ou <b>Não Testado</b> (ex.: aparelho entrou apagado,
                  marque câmeras/Face ID como <i>Não Testado</i>). Anexe até <b>6 fotos otimizadas</b>{' '}
                  (Entrada, Bancada ou Saída) e colha a <b>Assinatura Digital</b> na tela.
                </li>
              </ul>
            </div>
          </div>
        ),
      },
      {
        id: 'etiqueta_bancada',
        numero: n++,
        categoria: '2. Bancada & Ordens de Serviço',
        titulo: 'Etiqueta Física do Aparelho & Gavetas (Zero Mistura na Bancada)',
        tituloCurto: 'Etiqueta de Bancada',
        destaque: 'Identifique aparelho, gaveta e saquinho de parafusos',
        keywords: 'etiqueta bancada gaveta bandeja localizacao impressora termica 58mm aparelho misturar',
        novo: true,
        icone: <Tag size={16} />,
        conteudo: (
          <div className="space-y-3.5 text-xs text-slate-700 leading-relaxed">
            <div className="rounded-2xl border border-indigo-200 bg-indigo-50/70 p-4 space-y-2 text-indigo-950">
              <div className="text-sm font-black">
                Resolva de vez o problema de celulares parecidos amontoados na bancada
              </div>
              <p className="m-0">
                Ao criar ou editar uma OS, preencha o campo{' '}
                <b>Gaveta / Bandeja / Localização Física</b> (ex.: <code>Gaveta A2</code>,{' '}
                <code>Caixa 07</code>).
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2">
              <ul className="pl-5 m-0 space-y-2 list-disc">
                <li>
                  Clique em <b>Salvar e Imprimir</b> (ou no ícone de impressora da OS) e escolha o
                  modo <b>🏷️ Etiqueta Aparelho (Bancada)</b>.
                </li>
                <li>
                  A etiqueta compacta imprime em alta legibilidade: <b>Nº da OS</b>,{' '}
                  <b>Prioridade (Urgente/Alta)</b>, <b>Gaveta/Caixa</b>, <b>Cliente + Telefone</b>,{' '}
                  <b>Modelo + IMEI</b>, <b>PIN + Desenho do Padrão</b>, defeito resumido e acessórios
                  deixados.
                </li>
                <li>
                  Cole atrás do aparelho ou no saquinho zip de peças/parafusos para localização
                  instantânea por qualquer técnico.
                </li>
              </ul>
            </div>
          </div>
        ),
      },
      {
        id: 'servicos_calculadora',
        numero: n++,
        categoria: '2. Bancada & Ordens de Serviço',
        titulo: 'Serviços Exclusivos na OS & Calculadora de Preço com Risco',
        tituloCurto: 'Serviços & Calc. Risco',
        destaque: 'Serviços separados de acessórios + margem blindada contra quebra',
        keywords:
          'servico mao de obra separado acessorio peca calculadora preco risco quebra oled taxa maquininha comissao',
        novo: true,
        icone: <Calculator size={16} />,
        conteudo: (
          <div className="space-y-3.5 text-xs text-slate-700 leading-relaxed">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              <div className="rounded-2xl border border-sky-200 bg-sky-50/70 p-4 space-y-2">
                <div className="text-sm font-black text-sky-950">
                  🛠️ Serviços aparecem somente na OS (e Orçamento)
                </div>
                <ul className="pl-4 m-0 space-y-1.5 list-disc text-sky-950/90">
                  <li>
                    Para manter o <b>PDV Balcão</b> e o <b>Estoque Físico</b> limpos, os serviços de
                    mão de obra não se misturam com capinhas, cabos ou peças.
                  </li>
                  <li>
                    Dentro da OS (aba <b>3. Peças &amp; Orçamento</b>), você tem 3 abas separadas:{' '}
                    <b>🛠️ Serviços / Mão de Obra</b>, <b>🔧 Peças de Reposição</b> e{' '}
                    <b>🔌 Acessórios</b>, além do botão <b>+ Novo Serviço</b>.
                  </li>
                </ul>
              </div>

              <div className="rounded-2xl border border-emerald-200 bg-emerald-50/70 p-4 space-y-2">
                <div className="text-sm font-black text-emerald-950">
                  🧮 Calculadora de Precificação &amp; Risco Técnico
                </div>
                <ul className="pl-4 m-0 space-y-1.5 list-disc text-emerald-950/90">
                  <li>
                    Abra pela barra superior (botão <b>Calc. Preço</b>) ou dentro da OS.
                  </li>
                  <li>
                    Informe <b>Custo da Peça</b>, <b>Frete + Cola/Insumos</b>,{' '}
                    <b>Grau de Risco (5% Baixo, 12% Médio, 25% Alto p/ OLED curvo ou placa)</b>,{' '}
                    <b>Taxa da Maquininha</b>, <b>Comissão do Técnico</b> e <b>Margem Líquida</b>.
                  </li>
                  <li>
                    Veja o <b>Preço Mínimo de Empate</b>, o <b>Preço Recomendado</b> e lance a mão de
                    obra direto na OS em 1 clique!
                  </li>
                </ul>
              </div>
            </div>
          </div>
        ),
      },
      {
        id: 'orcamentos_whatsapp',
        numero: n++,
        categoria: '2. Bancada & Ordens de Serviço',
        titulo: 'Orçamentos Rápidos & Comunicação Automática no WhatsApp',
        tituloCurto: 'Orçamentos & WhatsApp',
        destaque: 'Cotação rápida sem reter aparelho e conversão em OS com 1 clique',
        keywords: 'orcamento rapido pre os aprovar whatsapp converter validade',
        icone: <ClipboardList size={16} />,
        conteudo: (
          <div className="space-y-3 text-xs text-slate-700 leading-relaxed">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2">
              <ul className="pl-5 m-0 space-y-2 list-disc">
                <li>
                  Cliente pediu preço no balcão ou WhatsApp mas ainda não deixou o aparelho? Use{' '}
                  <b>Orçamentos Rápidos (F8)</b>.
                </li>
                <li>
                  Monte os serviços e peças (separados por abas), defina prazo de validade da cotação
                  e envie formatado no <b>WhatsApp</b> em 1 clique.
                </li>
                <li>
                  Quando o cliente aprovar e trouxer o aparelho, clique em <b>Virar OS</b>: todos os
                  dados, peças, serviços e valores viram uma Ordem de Serviço numerada sem redigitar
                  nada!
                </li>
              </ul>
            </div>
          </div>
        ),
      },
      {
        id: 'garantias_radar',
        numero: n++,
        categoria: '3. Pós-Venda, Garantias & Anti-Abandono',
        titulo: 'Garantias, Prova de Check-in & Radar de Fornecedores de Peças',
        tituloCurto: 'Garantias & Fornecedores',
        destaque: 'Descubra lotes ruins de peças e evite garantias indevidas',
        keywords: 'garantia retorno fornecedor lote peca ruim vencendo prova checkin',
        novo: true,
        icone: <ShieldCheck size={16} />,
        conteudo: (
          <div className="space-y-3.5 text-xs text-slate-700 leading-relaxed">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2">
              <ul className="pl-5 m-0 space-y-2 list-disc">
                <li>
                  <strong>Contagem Automática de Prazo:</strong> toda OS entregue calcula a data final
                  da garantia e destaca quantos dias restam (ou há quantos dias expirou).
                </li>
                <li>
                  <strong>Prova Instantânea de Check-in:</strong> cada card de garantia exibe os{' '}
                  <b>itens que já entraram com defeito na recepção</b>, protegendo a loja contra
                  reclamações injustas.
                </li>
                <li>
                  <strong>Radar de Qualidade de Peças &amp; Fornecedores:</strong> no topo da aba{' '}
                  <b>Garantias</b>, o sistema cruza automaticamente todas as OS de{' '}
                  <i>Retorno de Garantia</i> com as peças e fornecedores cadastrados no estoque,
                  apontando se algum fornecedor ou modelo de tela/bateria está gerando retrabalho!
                </li>
              </ul>
            </div>
          </div>
        ),
      },
      {
        id: 'anti_abandono',
        numero: n++,
        categoria: '3. Pós-Venda, Garantias & Anti-Abandono',
        titulo: 'Central Anti-Abandono de Aparelhos (15, 30 e 90+ Dias + Carta Legal)',
        tituloCurto: 'Central Anti-Abandono',
        destaque: 'Destrave aparelhos esquecidos com respaldo do Código Civil',
        keywords:
          'abandono aparelho esquecido prateleira 30 dias 90 dias taxa guarda armazenamento codigo civil 1275 notificacao carta a4',
        novo: true,
        icone: <Scale size={16} />,
        conteudo: (
          <div className="space-y-3.5 text-xs text-slate-700 leading-relaxed">
            <div className="rounded-2xl border border-amber-200 bg-amber-50/70 p-4 space-y-1.5 text-amber-950">
              <div className="text-sm font-black">
                Fim das prateleiras lotadas de aparelhos esquecidos há meses
              </div>
              <p className="m-0">
                Acesse pelo <b>Menu Lateral → Anti-Abandono</b> para ver o capital travado e acionar
                clientes por faixa de atraso.
              </p>
            </div>
            <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2">
              <ul className="pl-5 m-0 space-y-2 list-disc">
                <li>
                  <strong>🟡 15 a 29 dias:</strong> disparo amigável no WhatsApp com resumo da OS,
                  endereço e chave PIX para agilizar a retirada.
                </li>
                <li>
                  <strong>🟠 30 a 89 dias (Taxa de Guarda):</strong> calcula automaticamente a diária
                  de armazenamento após o prazo de carência configurável (ex.: 30 dias grátis + R$
                  3,00/dia).
                </li>
                <li>
                  <strong>🔴 90+ dias (Notificação Extrajudicial — Art. 1.275, III do Código Civil):</strong>{' '}
                  gera mensagem formal no WhatsApp e <b>Carta de Notificação A4 pronta para impressão</b>{' '}
                  concedendo prazo final de 15 dias antes da destinação técnica/descarte legal.
                </li>
              </ul>
            </div>
          </div>
        ),
      },
      {
        id: 'pdv_pix',
        numero: n++,
        categoria: '4. PDV Balcão, Estoque & Clientes',
        titulo: 'PDV Balcão, Leitor de Código de Barras, PIX Offline & Fiado',
        tituloCurto: 'PDV Balcão & PIX',
        destaque: 'Venda rápida de acessórios sem misturar com serviços de bancada',
        keywords: 'pdv balcao venda acessorio leitor usb camera pix qr code troco fiado cupom',
        icone: <ShoppingCart size={16} />,
        conteudo: (
          <div className="space-y-3 text-xs text-slate-700 leading-relaxed">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2">
              <ul className="pl-5 m-0 space-y-2 list-disc">
                <li>
                  <strong>Bipagem Direta:</strong> conecte qualquer leitor USB/Bluetooth e bipe o
                  código de barras direto na tela (ou clique no ícone da câmera para ler pelo celular).
                </li>
                <li>
                  <strong>QR Code PIX Offline (Padrão Banco Central):</strong> basta cadastrar sua
                  Chave PIX em <b>Configurações → Dados, Logo &amp; PIX</b>. Tanto no PDV quanto na
                  entrega da OS o QR Code e o Copia-e-Cola já saem com o valor exato!
                </li>
                <li>
                  <strong>Caderneta de Fiado Integrada:</strong> vendas ou entregas de OS marcadas no{' '}
                  <i>Fiado</i> lançam o débito na ficha do cliente em <b>Clientes</b>, permitindo
                  recebimentos parciais ou totais com recibo.
                </li>
              </ul>
            </div>
          </div>
        ),
      },
      {
        id: 'estoque_etiquetas',
        numero: n++,
        categoria: '4. PDV Balcão, Estoque & Clientes',
        titulo: 'Estoque Físico, Entrada de Lote & Etiquetas de Preço/Código',
        tituloCurto: 'Estoque & Etiquetas',
        destaque: 'Peças e acessórios com alerta de mínimo e reposição em lote',
        keywords: 'estoque peca acessorio minimo entrada lote reposicao etiqueta gondola preco codigo',
        icone: <Package size={16} />,
        conteudo: (
          <div className="space-y-3 text-xs text-slate-700 leading-relaxed">
            <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2">
              <ul className="pl-5 m-0 space-y-2 list-disc">
                <li>
                  <strong>Peças vs. Acessórios:</strong> cadastre modelo compatível, fornecedor,
                  localização (gaveta/expositor), custo, preço de venda e estoque mínimo.
                </li>
                <li>
                  <strong>Entrada / Reposição de Lote:</strong> chegou pedido do fornecedor? Use o
                  botão <b>Entrada de Lote</b> em Estoque para somar quantidades e atualizar custos de
                  vários itens de uma só vez.
                </li>
                <li>
                  <strong>Gerador de Etiquetas:</strong> em <b>Menu Lateral → Etiquetas</b>, gere e
                  imprima etiquetas com código de barras e preço para organizar gôndolas e caixas de
                  peças.
                </li>
              </ul>
            </div>
          </div>
        ),
      },
      {
        id: 'permissoes_seguranca',
        numero: n++,
        categoria: '5. Financeiro, Permissões & Segurança',
        titulo: 'Permissões da Conta da Loja, DRE Financeiro & Segurança na Nuvem',
        tituloCurto: 'Permissões & Segurança',
        destaque: 'Escolha função por função o que a Conta da Loja pode acessar',
        keywords:
          'permissao conta da loja funcionario admin senha bloquear sessao nuvem firebase relatorio lucro dre comissao despesa',
        novo: true,
        icone: <BarChart3 size={16} />,
        conteudo: (
          <div className="space-y-3.5 text-xs text-slate-700 leading-relaxed">
            <div className="rounded-2xl border border-sky-200 bg-sky-50/70 p-4 space-y-2 text-sky-950">
              <div className="text-sm font-black flex items-center gap-1.5">
                <Crown size={15} className="text-sky-700" />
                <span>Controle Total do Administrador sobre a Conta da Loja / Funcionário</span>
              </div>
              <p className="m-0">
                Em <b>Configurações → 👥 Equipe &amp; Comissão</b>, o Administrador marca ou desmarca
                individualmente cada uma das <b>19 funções</b> divididas em 4 blocos (OS/Bancada,
                PDV/Desconto/Estorno, Estoque/Etiquetas e Custo/Despesas/Relatórios).
              </p>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 space-y-2">
              <ul className="pl-5 m-0 space-y-2 list-disc">
                <li>
                  <strong>Aplicação Imediata na Nuvem:</strong> ao clicar em{' '}
                  <b>💾 Salvar Permissões</b>, a regra fica gravada com segurança no servidor — mesmo
                  que o funcionário recarregue a página ou tente alterar o navegador, valem apenas as
                  funções autorizadas pelo Administrador.
                </li>
                <li>
                  <strong>Ocultação de Preço de Custo e Margem:</strong> mantendo a opção{' '}
                  <i>Ver Preço de Custo &amp; Margem</i> desmarcada para a Loja, o funcionário vende e
                  abre OS normalmente sem ver quanto você paga nas peças no fornecedor.
                </li>
                <li>
                  <strong>Segurança &amp; Sessões Ativas:</strong> em{' '}
                  <b>Configurações → 🛡️ Segurança &amp; Sessões</b>, desconecte aparelhos remotos em 1
                  clique, desbloqueie tentativas erradas (15 min) ou force a troca de senha da Loja.
                </li>
              </ul>
            </div>
          </div>
        ),
      },
    ];
    return lista;
  }, [nomeLoja]);

  const topicosFiltrados = useMemo(() => {
    const q = normalizarBusca(termoBusca.trim());
    if (!q) return topicos;
    return topicos.filter((t) =>
      normalizarBusca(`${t.titulo} ${t.categoria} ${t.destaque} ${t.keywords}`).includes(q)
    );
  }, [topicos, termoBusca]);

  const topicoAtivo = useMemo(() => {
    return (
      topicosFiltrados.find((t) => t.id === topicoId) ||
      topicosFiltrados[0] ||
      topicos[0]
    );
  }, [topicosFiltrados, topicos, topicoId]);

  useEffect(() => {
    if (scrollConteudoRef.current) {
      scrollConteudoRef.current.scrollTop = 0;
    }
  }, [topicoAtivo?.id]);

  if (!visivel) return null;

  const indiceAtual = topicosFiltrados.findIndex((t) => t.id === topicoAtivo?.id);
  const anterior = indiceAtual > 0 ? topicosFiltrados[indiceAtual - 1] : null;
  const proximo =
    indiceAtual >= 0 && indiceAtual < topicosFiltrados.length - 1
      ? topicosFiltrados[indiceAtual + 1]
      : null;

  const qtdFuncoesLiberadas = permissoes
    ? Object.entries(permissoes).filter(([k, v]) => k !== 'configuracoes' && Boolean(v)).length
    : null;

  return (
    <div className="modal-overlay" onClick={onFechar}>
      <div
        className="bg-white w-full max-w-5xl rounded-2xl shadow-2xl border border-slate-200 overflow-hidden flex flex-col max-h-[92vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Cabeçalho */}
        <div className="bg-slate-900 text-white px-4 py-3.5 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-sky-500/20 border border-sky-400/30 text-sky-300 flex items-center justify-center shrink-0">
              <BookOpen size={18} />
            </div>
            <div>
              <div className="flex items-center gap-2 flex-wrap">
                <h3 className="font-black text-sm sm:text-base text-white m-0">
                  Manual Interativo &amp; Guia de Operação
                </h3>
                <span
                  className={`px-2 py-0.5 rounded-full text-[10px] font-extrabold inline-flex items-center gap-1 ${
                    ehAdmin
                      ? 'bg-amber-400/20 text-amber-200 border border-amber-300/30'
                      : 'bg-emerald-400/20 text-emerald-200 border border-emerald-300/30'
                  }`}
                >
                  {ehAdmin ? <Crown size={11} /> : <Store size={11} />}
                  <span>
                    {ehAdmin
                      ? `Administrador (${nomeOperador})`
                      : `Conta Loja / Equipe (${
                          qtdFuncoesLiberadas !== null ? `${qtdFuncoesLiberadas} funções` : nomeOperador
                        })`}
                  </span>
                </span>
              </div>
              <p className="text-[11px] text-slate-300 m-0">
                Passo a passo completo de bancada, PDV, garantias, anti-abandono, calculadora e
                permissões
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onFechar}
            className="w-8 h-8 rounded-full bg-white/15 hover:bg-white/25 text-white flex items-center justify-center cursor-pointer"
          >
            <X size={16} />
          </button>
        </div>

        {/* Barra de Busca */}
        <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="relative flex-1 min-w-[230px]">
            <Search size={14} className="absolute left-3 top-2.5 text-slate-400" />
            <input
              value={termoBusca}
              onChange={(e) => setTermoBusca(e.target.value)}
              placeholder="Pesquisar dúvida ou função (ex: etiqueta, garantia, abandono, risco, pix, permissão...)"
              className="input-modal pl-8 bg-white"
            />
          </div>
          <div className="text-[11px] font-bold text-slate-500 flex items-center gap-1.5">
            <QrCode size={13} className="text-sky-600" />
            <span>{topicosFiltrados.length} tópico(s) disponível(is)</span>
          </div>
        </div>

        {/* Corpo em 2 colunas */}
        <div className="flex-1 min-h-0 flex flex-col md:flex-row overflow-hidden">
          {/* Menu lateral de tópicos */}
          <div className="md:w-72 border-b md:border-b-0 md:border-r border-slate-200 bg-slate-50/70 overflow-x-auto md:overflow-y-auto p-2.5 flex md:flex-col gap-1.5 shrink-0">
            {topicosFiltrados.map((t) => {
              const ativo = t.id === topicoAtivo?.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setTopicoId(t.id)}
                  className={`text-left px-3 py-2 rounded-xl border transition-colors cursor-pointer shrink-0 md:shrink flex items-start gap-2.5 ${
                    ativo
                      ? 'bg-sky-600 text-white border-sky-600 shadow-xs'
                      : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  <span
                    className={`mt-0.5 shrink-0 ${ativo ? 'text-white' : 'text-sky-600'}`}
                  >
                    {t.icone}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-1.5 flex-wrap">
                      <span className="text-xs font-extrabold leading-tight">
                        {t.numero}. {t.tituloCurto}
                      </span>
                      {t.novo && (
                        <span
                          className={`px-1.5 py-0.2 rounded-full text-[9px] font-black uppercase ${
                            ativo
                              ? 'bg-white/25 text-white'
                              : 'bg-emerald-100 text-emerald-800'
                          }`}
                        >
                          Novo
                        </span>
                      )}
                    </div>
                    <div
                      className={`text-[10px] truncate hidden md:block mt-0.5 ${
                        ativo ? 'text-sky-100' : 'text-slate-500'
                      }`}
                    >
                      {t.destaque}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* Conteúdo do Tópico Selecionado */}
          <div
            ref={scrollConteudoRef}
            className="flex-1 overflow-y-auto p-4 sm:p-5 bg-slate-50/30 space-y-4"
          >
            {topicoAtivo ? (
              <>
                <div className="border-b border-slate-200 pb-3">
                  <div className="text-[11px] font-extrabold uppercase tracking-wide text-sky-700">
                    {topicoAtivo.categoria}
                  </div>
                  <h4 className="text-base sm:text-lg font-black text-slate-900 mt-0.5 mb-0 flex items-center gap-2 flex-wrap">
                    <span>{topicoAtivo.titulo}</span>
                    {topicoAtivo.novo && (
                      <span className="px-2 py-0.5 rounded-full bg-emerald-100 text-emerald-800 text-[10px] font-black uppercase">
                        Diferencial Exclusivo
                      </span>
                    )}
                  </h4>
                </div>

                {topicoAtivo.conteudo}
              </>
            ) : (
              <div className="p-8 text-center text-xs text-slate-500">
                Nenhum tópico encontrado para &ldquo;{termoBusca}&rdquo;. Limpe a busca para ver
                todos os capítulos.
              </div>
            )}
          </div>
        </div>

        {/* Rodapé de Navegação Anterior / Próximo */}
        <div className="px-4 py-2.5 bg-white border-t border-slate-200 flex items-center justify-between gap-2 shrink-0">
          <button
            type="button"
            disabled={!anterior}
            onClick={() => anterior && setTopicoId(anterior.id)}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-300 bg-slate-50 text-xs font-bold text-slate-700 cursor-pointer disabled:opacity-40"
          >
            <ChevronLeft size={14} />
            <span>{anterior ? anterior.tituloCurto : 'Início'}</span>
          </button>

          <span className="text-[11px] font-bold text-slate-500">
            Passo {indiceAtual >= 0 ? indiceAtual + 1 : 1} de {Math.max(1, topicosFiltrados.length)}
          </span>

          {proximo ? (
            <button
              type="button"
              onClick={() => setTopicoId(proximo.id)}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-sky-600 hover:bg-sky-700 text-white text-xs font-extrabold cursor-pointer"
            >
              <span>Próximo: {proximo.tituloCurto}</span>
              <ChevronRight size={14} />
            </button>
          ) : (
            <button
              type="button"
              onClick={onFechar}
              className="px-3.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-extrabold cursor-pointer"
            >
              Concluir Leitura
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
