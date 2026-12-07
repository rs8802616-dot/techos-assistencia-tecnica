# 🛠️ TechOS — Sistema de Assistência Técnica, Ordens de Serviço & Estoque

Sistema web local (PC) para gestão completa de **uma única Assistência Técnica** (único dono), construído com a identidade visual e agilidade do *Estoque Mobile*, porém **100% isolado** de qualquer banco de dados ou API externa — pensado para rodar localmente com velocidade e privacidade total até você decidir publicar em um servidor próprio.

---

## ✅ O que o sistema inclui (v2.0)

- **Dashboard Executivo:**
  - 6 KPIs em tempo real (OS abertas/em andamento, faturamento de OS, vendas de balcão, despesas do mês, **Lucro Líquido Real** e alertas de estoque baixo).
  - Atalhos de 1 clique (*Nova OS*, *Entrada em Lote*, *Despesas*, *Nova Venda Balcão*), fila de OS prioritárias e reposição rápida de peças críticas.
- **Ordens de Serviço (OS) em 3 Visões (Cards, Kanban e Lista):**
  - Fluxo completo com arrastar e soltar no Kanban: *Aguardando Análise → Orçamento Enviado → Aprovado → **Aguardando Peça** → Em Bancada/Reparo → Pronto p/ Retirada → Entregue / Sem Conserto*.
  - Aba **Atendimento Rápido** em tela única para entrada ágil de cliente, aparelho, defeito, IMEI/série e **Padrão de Desbloqueio 9 Pontos (grade Android interativa)**.
  - Rastreamento dedicado para **Aguardando Peça** (nome da peça, fornecedor, custo previsto e data estimada de chegada).
  - Checklist de entrada (10 itens), fotos locais organizadas por estágio (`Entrada`, `Bancada`, `Saída`) no IndexedDB com zoom, desconto em **`R$` ou `%`**, cálculo de custo/lucro da OS, tempo em aberto e histórico cronológico.
  - Vínculo direto com peças do estoque: baixa automática sem duplicação e estorno automático se a peça for removida ou a OS marcada como sem conserto.
  - Impressão **A4 (2 vias)** e **Térmica (80mm / 58mm)** com **logotipo personalizado da assistência**, exibindo o padrão 9 pontos apenas na **1ª Via da Assistência**, além de atalhos de **WhatsApp** e **QR Code PIX** 100% offline.
- **Central de Garantias & Retornos:**
  - Controle automático de vigência (`garantiaAte`) com filtros de *Vigentes*, *Vencendo em breve*, *Expiradas* e *Retornos*, além de abertura de **OS de Retorno em Garantia** em 1 clique vinculada à OS original.
- **Estoque de Peças, Acessórios & Serviços:**
  - Cadastro completo (SKU/barras, modelo compatível, gaveta/local, custo, margem, venda, estoque mínimo e foto local), leitura por câmera (`@zxing/library`) e leitor USB, filtro de **Baixos** e modal de **Entrada em Lote / Reposição de Compra**.
- **Venda Balcão, Caixa & Despesas Operacionais:**
  - PDV lateral com busca, desconto em `R$` ou `%`, seleção de cliente para **Fiado**, formas de pagamento (`PIX`, `Dinheiro` com troco, `Crédito`, `Débito`, `Fiado`) e gestão completa de caixa (abertura, suprimento, sangria, fechamento).
  - Módulo de **Despesas & Contas a Pagar** (peças avulsas, aluguel, energia/internet, ferramentas, impostos, etc.) integrado ao lucro líquido do mês.
- **Clientes, Equipe, Central de Relatórios & Painel de BI:**
  - Caderneta de Fiado com recebimento, histórico de vendas/cupons com modal de estorno auditado, personalização de **Logo da Loja** e **Backup / Restauração completa em `.json`** (incluindo fotos e despesas).
  - **Central de Relatórios (6 abas):** *Faturamento & Lucro Real* (com despesas por categoria e resumo copiável), *Vendas & Cupons* (botões rápidos PIX/Dinheiro/Cartões/Fiado e detalhamento item a item), *Inteligência de OS* (top marcas/modelos e serviços), *Produção & Comissões Técnicos*, *Estoque de Peças* e *Auditoria Local* — todos com exportação CSV.
  - **Painel de Inteligência & Gráficos (BI com 6 abas):** comparativo vs período anterior, curva de faturamento/lucro (`Área`, `Barras`, `Linha`), horários de pico do balcão/bancada, diagnóstico automático por forma de pagamento, análise de estornos & garantias, visão patrimonial do estoque, ranking Top 10 (mais vs menos utilizados) e **Inteligência para o Dono** (peças paradas vs reposição urgente em lote).

---

## 🔒 Isolamento Total de Dados

- Prefixo exclusivo no `localStorage`: `assistencia_tec_v1_*`
- Banco exclusivo no `IndexedDB`: `assistencia_tec_midia_db`
- Porta local padrão: **`3001`** (`http://localhost:3001`)
- Nenhuma chamada de rede externa para serviços de nuvem, gateways ou APIs de outros projetos.

---

## 💻 Como rodar no seu computador

1. Dê dois cliques no arquivo **`INICIAR-ASSISTENCIA.bat`** (ou abra o terminal na pasta e rode `npm run dev`).
2. O navegador abrirá automaticamente em **`http://localhost:3001`**.
3. Para limpar os dados de demonstração e começar do zero, acesse **Menu (☰) → Configurações & Backup → Banco Local & Backup → Zerar Banco Local**.

## ☁️ Como conectar a um servidor próprio no futuro

Toda a persistência está centralizada em [`src/lib/localDatabase.ts`](src/lib/localDatabase.ts) e [`src/lib/safeStorage.ts`](src/lib/safeStorage.ts). Quando você preparar um servidor dedicado para este app, basta substituir as funções de leitura/gravação desse arquivo pelas rotas da sua nova API.
