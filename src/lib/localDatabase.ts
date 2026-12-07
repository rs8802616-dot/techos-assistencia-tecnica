import {
  BackupAssistencia,
  Cliente,
  ConfigAssistencia,
  DespesaOperacional,
  ItemEstoque,
  ItemOrdemServico,
  LogAuditoria,
  MembroEquipe,
  MovimentacaoCaixa,
  OrcamentoRapido,
  OrdemServico,
  PERMISSOES_DONO_PADRAO,
  PERMISSOES_TECNICO_PADRAO,
  SessaoCaixaTurno,
  Venda,
} from '../types';
import { adicionarDiasIso, obterDataHoraBr, obterDataLocalISO, obterHoraLocalHHMM } from './dateUtils';
import { lerJsonStorage, limparTodoStorageAssistencia, salvarJsonStorage } from './safeStorage';
import {
  carregarTodasImagensIndexedDB,
  importarImagensEmLoteIndexedDB,
  limparTodasImagensIndexedDB,
} from './imageIndexedDB';
import { calcularTotaisOs } from '../utils/formatters';
import { gerarIdLocal } from '../utils/security';

export const CHAVES_BANCO_LOCAL = {
  CONFIG: 'config',
  EQUIPE: 'equipe',
  CLIENTES: 'clientes',
  ESTOQUE: 'estoque',
  ORDENS: 'ordens_servico',
  ORCAMENTOS: 'orcamentos',
  VENDAS: 'vendas',
  SESSOES_CAIXA: 'sessoes_caixa',
  MOVIMENTACOES_CAIXA: 'movimentacoes_caixa',
  DESPESAS: 'despesas',
  LOGS: 'logs_auditoria',
  SESSAO_MEMBRO_ID: 'sessao_membro_id',
  INICIALIZADO: 'inicializado',
  FOTOS_PADRAO_APLICADAS: 'fotos_padrao_v1_aplicadas',
  FOTOS_PADRAO_V2_APLICADAS: 'fotos_padrao_v2_aplicadas',
  CATALOGO_EXPANDIDO_V2_APLICADO: 'catalogo_expandido_v2_aplicado',
  CATALOGO_EXPANDIDO_V3_APLICADO: 'catalogo_expandido_v3_aplicado',
} as const;

export const FOTOS_PADRAO_ESTOQUE: Record<string, string> = {
  'TEL-IP11-INC': '/imagens-padrao/tela-lcd-iphone-11.jpg',
  'BAT-IP11-OR': '/imagens-padrao/bateria-iphone-11.jpg',
  'SSD-480-SATA': '/imagens-padrao/ssd-480gb-sata.jpg',
  'CAB-USBC-20W': '/imagens-padrao/cabo-usbc-lightning.jpg',
  'CAR-20W-PD': '/imagens-padrao/carregador-turbo-20w.jpg',
  'PEL-3D-UN': '/imagens-padrao/pelicula-vidro-3d.jpg',
  'CON-TYPEC-UN': '/imagens-padrao/conector-usbc-samsung.jpg',
  'TEL-A54-OLED': '/imagens-padrao/tela-oled-galaxy-a54.jpg',
  'SRV-TROCA-TELA': '/imagens-padrao/servico-troca-tela.jpg',
  'SRV-FORM-LIM': '/imagens-padrao/servico-formatacao-limpeza.jpg',
  'TEL-MG54-LCD': '/imagens-padrao/tela-moto-g54.jpg',
  'BAT-A54-5000': '/imagens-padrao/bateria-samsung-a54.jpg',
  'MEM-DDR4-8GB': '/imagens-padrao/memoria-ram-ddr4-notebook.jpg',
  'FLX-CARG-IP12': '/imagens-padrao/flex-carga-iphone.jpg',
  'CAP-SIL-MAG': '/imagens-padrao/capa-magsafe-transparente.jpg',
  'FON-TWS-BT53': '/imagens-padrao/fone-tws-bluetooth.jpg',
  'PWR-10000-PD': '/imagens-padrao/powerbank-10000mah.jpg',
  'CAB-USBC-2M': '/imagens-padrao/cabo-usbc-trancado.jpg',
  'SRV-TROCA-BAT': '/imagens-padrao/servico-troca-bateria.jpg',
  'SRV-CONECTOR': '/imagens-padrao/servico-reparo-conector.jpg',
  'SRV-DESOXID': '/imagens-padrao/servico-desoxidacao-placa.jpg',
  'SRV-APLIC-PEL': '/imagens-padrao/servico-aplicacao-pelicula.jpg',
  'TEL-RN12-AMO': '/imagens-padrao/tela-redmi-note12.jpg',
  'BAT-RN12-5000': '/imagens-padrao/bateria-xiaomi-redmi.jpg',
  'SSD-512-NVME': '/imagens-padrao/ssd-nvme-m2.jpg',
  'CAM-TRAS-IP12': '/imagens-padrao/camera-traseira-iphone.jpg',
  'ALT-FAL-UN': '/imagens-padrao/alto-falante-celular.jpg',
  'TMP-VID-IP13': '/imagens-padrao/tampa-traseira-vidro.jpg',
  'CAR-VEIC-36W': '/imagens-padrao/carregador-veicular-turbo.jpg',
  'SUP-VEIC-MAG': '/imagens-padrao/suporte-veicular-magnetico.jpg',
  'PEL-CAM-3D': '/imagens-padrao/pelicula-lente-camera.jpg',
  'FON-P2-COMF': '/imagens-padrao/fone-intra-com-fio.jpg',
  'CXA-BT-PORT': '/imagens-padrao/caixa-som-bluetooth.jpg',
  'ADP-OTG-USBC': '/imagens-padrao/adaptador-otg-usbc.jpg',
  'SRV-TROCA-TAMP': '/imagens-padrao/servico-troca-tampa.jpg',
  'SRV-REINST-SIS': '/imagens-padrao/servico-reinstalacao-sistema.jpg',
  'SRV-PASTA-TERM': '/imagens-padrao/servico-limpeza-notebook.jpg',
  'SRV-REPARO-PLA': '/imagens-padrao/servico-microsoldagem-placa.jpg',
  'SRV-UPG-SSD': '/imagens-padrao/servico-upgrade-ssd.jpg',
  'SRV-LIMP-AUDIO': '/imagens-padrao/servico-limpeza-audio.jpg',
};

const FOTOS_PADRAO_POR_ID: Record<string, string> = {
  est_1: '/imagens-padrao/tela-lcd-iphone-11.jpg',
  est_3: '/imagens-padrao/bateria-iphone-11.jpg',
  est_5: '/imagens-padrao/ssd-480gb-sata.jpg',
  est_6: '/imagens-padrao/cabo-usbc-lightning.jpg',
  est_7: '/imagens-padrao/carregador-turbo-20w.jpg',
  est_8: '/imagens-padrao/pelicula-vidro-3d.jpg',
  est_4: '/imagens-padrao/conector-usbc-samsung.jpg',
  est_2: '/imagens-padrao/tela-oled-galaxy-a54.jpg',
  est_9: '/imagens-padrao/servico-troca-tela.jpg',
  est_10: '/imagens-padrao/servico-formatacao-limpeza.jpg',
  est_11: '/imagens-padrao/tela-moto-g54.jpg',
  est_12: '/imagens-padrao/bateria-samsung-a54.jpg',
  est_13: '/imagens-padrao/memoria-ram-ddr4-notebook.jpg',
  est_14: '/imagens-padrao/flex-carga-iphone.jpg',
  est_15: '/imagens-padrao/capa-magsafe-transparente.jpg',
  est_16: '/imagens-padrao/fone-tws-bluetooth.jpg',
  est_17: '/imagens-padrao/powerbank-10000mah.jpg',
  est_18: '/imagens-padrao/cabo-usbc-trancado.jpg',
  est_19: '/imagens-padrao/servico-troca-bateria.jpg',
  est_20: '/imagens-padrao/servico-reparo-conector.jpg',
  est_21: '/imagens-padrao/servico-desoxidacao-placa.jpg',
  est_22: '/imagens-padrao/servico-aplicacao-pelicula.jpg',
  est_23: '/imagens-padrao/tela-redmi-note12.jpg',
  est_24: '/imagens-padrao/bateria-xiaomi-redmi.jpg',
  est_25: '/imagens-padrao/ssd-nvme-m2.jpg',
  est_26: '/imagens-padrao/camera-traseira-iphone.jpg',
  est_27: '/imagens-padrao/alto-falante-celular.jpg',
  est_28: '/imagens-padrao/tampa-traseira-vidro.jpg',
  est_29: '/imagens-padrao/carregador-veicular-turbo.jpg',
  est_30: '/imagens-padrao/suporte-veicular-magnetico.jpg',
  est_31: '/imagens-padrao/pelicula-lente-camera.jpg',
  est_32: '/imagens-padrao/fone-intra-com-fio.jpg',
  est_33: '/imagens-padrao/caixa-som-bluetooth.jpg',
  est_34: '/imagens-padrao/adaptador-otg-usbc.jpg',
  est_35: '/imagens-padrao/servico-troca-tampa.jpg',
  est_36: '/imagens-padrao/servico-reinstalacao-sistema.jpg',
  est_37: '/imagens-padrao/servico-limpeza-notebook.jpg',
  est_38: '/imagens-padrao/servico-microsoldagem-placa.jpg',
  est_39: '/imagens-padrao/servico-upgrade-ssd.jpg',
  est_40: '/imagens-padrao/servico-limpeza-audio.jpg',
};

/**
 * Gera os 12 itens adicionais do catálogo padrão (4 peças, 4 acessórios e 4 serviços)
 * com fotos locais e categorias compatíveis para PDV Balcão e Ordens de Serviço.
 */
export function criarItensCatalogoExpandidoV2(dataRef?: string): ItemEstoque[] {
  const data = dataRef || obterDataLocalISO();
  return [
    {
      id: 'est_11',
      codigo: 'TEL-MG54-LCD',
      nome: 'Tela Frontal Display Motorola Moto G54 / G84',
      categoria: 'Telas & Displays',
      tipo: 'peca',
      marca: 'Motorola',
      modeloCompativel: 'Moto G54 5G / G84',
      localizacao: 'Gaveta A4',
      quantidade: 4,
      estoqueMinimo: 2,
      precoCusto: 128,
      precoVenda: 260,
      fornecedor: 'Distribuidora TechPeças',
      garantiaDias: 90,
      foto: FOTOS_PADRAO_ESTOQUE['TEL-MG54-LCD'],
      ativo: true,
      criadoEm: data,
      atualizadoEm: data,
    },
    {
      id: 'est_12',
      codigo: 'BAT-A54-5000',
      nome: 'Bateria Original Linha Samsung Galaxy A54 / A34',
      categoria: 'Baterias',
      tipo: 'peca',
      marca: 'Samsung',
      modeloCompativel: 'Galaxy A34 / A54 (EB-BA546ABY)',
      localizacao: 'Gaveta B4',
      quantidade: 6,
      estoqueMinimo: 2,
      precoCusto: 55,
      precoVenda: 140,
      fornecedor: 'Distribuidora TechPeças',
      garantiaDias: 90,
      foto: FOTOS_PADRAO_ESTOQUE['BAT-A54-5000'],
      ativo: true,
      criadoEm: data,
      atualizadoEm: data,
    },
    {
      id: 'est_13',
      codigo: 'MEM-DDR4-8GB',
      nome: 'Memória RAM Notebook 8GB DDR4 3200MHz',
      categoria: 'Peças Informática / PC',
      tipo: 'peca',
      marca: 'Crucial',
      modeloCompativel: 'Notebooks DDR4 SO-DIMM',
      localizacao: 'Prateleira Info 2',
      quantidade: 5,
      estoqueMinimo: 2,
      precoCusto: 92,
      precoVenda: 189,
      fornecedor: 'InfoMaster Distribuidora',
      garantiaDias: 180,
      foto: FOTOS_PADRAO_ESTOQUE['MEM-DDR4-8GB'],
      ativo: true,
      criadoEm: data,
      atualizadoEm: data,
    },
    {
      id: 'est_14',
      codigo: 'FLX-CARG-IP12',
      nome: 'Flex Dock Conector de Carga iPhone 11 / 12',
      categoria: 'Conectores & Flex',
      tipo: 'peca',
      marca: 'Apple',
      modeloCompativel: 'iPhone 11 / iPhone 12',
      localizacao: 'Caixa C2',
      quantidade: 7,
      estoqueMinimo: 3,
      precoCusto: 38,
      precoVenda: 95,
      fornecedor: 'Distribuidora TechPeças',
      garantiaDias: 90,
      foto: FOTOS_PADRAO_ESTOQUE['FLX-CARG-IP12'],
      ativo: true,
      criadoEm: data,
      atualizadoEm: data,
    },
    {
      id: 'est_15',
      codigo: 'CAP-SIL-MAG',
      nome: 'Capa Silicone Anti-Impacto MagSafe Transparente',
      categoria: 'Capas & Películas',
      tipo: 'acessorio',
      marca: 'Premium',
      modeloCompativel: 'iPhone 11 ao 15 / Linha Galaxy S',
      localizacao: 'Painel Capas',
      quantidade: 14,
      estoqueMinimo: 4,
      precoCusto: 12,
      precoVenda: 45,
      fornecedor: 'Atacado Acessórios BR',
      garantiaDias: 30,
      foto: FOTOS_PADRAO_ESTOQUE['CAP-SIL-MAG'],
      ativo: true,
      criadoEm: data,
      atualizadoEm: data,
    },
    {
      id: 'est_16',
      codigo: 'FON-TWS-BT53',
      nome: 'Fone de Ouvido Bluetooth TWS Sem Fio',
      categoria: 'Fones & Áudio',
      tipo: 'acessorio',
      marca: 'Lenovo',
      modeloCompativel: 'Android / iOS / Notebooks',
      localizacao: 'Vitrine Áudio',
      quantidade: 6,
      estoqueMinimo: 2,
      precoCusto: 48,
      precoVenda: 119.9,
      fornecedor: 'Atacado Acessórios BR',
      garantiaDias: 90,
      foto: FOTOS_PADRAO_ESTOQUE['FON-TWS-BT53'],
      ativo: true,
      criadoEm: data,
      atualizadoEm: data,
    },
    {
      id: 'est_17',
      codigo: 'PWR-10000-PD',
      nome: 'Power Bank Carregador Portátil 10.000mAh Turbo',
      categoria: 'Cabos & Carregadores',
      tipo: 'acessorio',
      marca: 'Baseus',
      modeloCompativel: 'Universal USB-A / USB-C',
      localizacao: 'Vitrine Balcão',
      quantidade: 5,
      estoqueMinimo: 2,
      precoCusto: 65,
      precoVenda: 149.9,
      fornecedor: 'Atacado Acessórios BR',
      garantiaDias: 90,
      foto: FOTOS_PADRAO_ESTOQUE['PWR-10000-PD'],
      ativo: true,
      criadoEm: data,
      atualizadoEm: data,
    },
    {
      id: 'est_18',
      codigo: 'CAB-USBC-2M',
      nome: 'Cabo USB-C para USB-C 60W Trançado 2m',
      categoria: 'Cabos & Carregadores',
      tipo: 'acessorio',
      marca: 'Essager',
      modeloCompativel: 'Samsung / Xiaomi / Motorola / Notebooks',
      localizacao: 'Painel Balcão',
      quantidade: 18,
      estoqueMinimo: 5,
      precoCusto: 11,
      precoVenda: 39.9,
      fornecedor: 'Atacado Acessórios BR',
      garantiaDias: 30,
      foto: FOTOS_PADRAO_ESTOQUE['CAB-USBC-2M'],
      ativo: true,
      criadoEm: data,
      atualizadoEm: data,
    },
    {
      id: 'est_19',
      codigo: 'SRV-TROCA-BAT',
      nome: 'Mão de Obra — Troca de Bateria + Vedação',
      categoria: 'Serviços / Mão de Obra',
      tipo: 'servico',
      quantidade: 0,
      estoqueMinimo: 0,
      estoqueIlimitado: true,
      precoCusto: 0,
      precoVenda: 80,
      garantiaDias: 90,
      foto: FOTOS_PADRAO_ESTOQUE['SRV-TROCA-BAT'],
      ativo: true,
      criadoEm: data,
      atualizadoEm: data,
    },
    {
      id: 'est_20',
      codigo: 'SRV-CONECTOR',
      nome: 'Troca / Reparo de Conector de Carga',
      categoria: 'Serviços / Mão de Obra',
      tipo: 'servico',
      quantidade: 0,
      estoqueMinimo: 0,
      estoqueIlimitado: true,
      precoCusto: 0,
      precoVenda: 110,
      garantiaDias: 90,
      foto: FOTOS_PADRAO_ESTOQUE['SRV-CONECTOR'],
      ativo: true,
      criadoEm: data,
      atualizadoEm: data,
    },
    {
      id: 'est_21',
      codigo: 'SRV-DESOXID',
      nome: 'Banho Químico / Desoxidação de Placa',
      categoria: 'Serviços / Mão de Obra',
      tipo: 'servico',
      quantidade: 0,
      estoqueMinimo: 0,
      estoqueIlimitado: true,
      precoCusto: 0,
      precoVenda: 140,
      garantiaDias: 30,
      foto: FOTOS_PADRAO_ESTOQUE['SRV-DESOXID'],
      ativo: true,
      criadoEm: data,
      atualizadoEm: data,
    },
    {
      id: 'est_22',
      codigo: 'SRV-APLIC-PEL',
      nome: 'Aplicação de Película + Limpeza de Conector',
      categoria: 'Serviços / Mão de Obra',
      tipo: 'servico',
      quantidade: 0,
      estoqueMinimo: 0,
      estoqueIlimitado: true,
      precoCusto: 0,
      precoVenda: 25,
      garantiaDias: 0,
      foto: FOTOS_PADRAO_ESTOQUE['SRV-APLIC-PEL'],
      ativo: true,
      criadoEm: data,
      atualizadoEm: data,
    },
  ];
}

/**
 * Gera mais 18 itens adicionais do catálogo padrão V3 (6 peças, 6 acessórios e 6 serviços)
 * com fotos locais e categorias válidas para deixar o PDV Balcão e OS ainda mais completos.
 */
export function criarItensCatalogoExpandidoV3(dataRef?: string): ItemEstoque[] {
  const data = dataRef || obterDataLocalISO();
  return [
    {
      id: 'est_23',
      codigo: 'TEL-RN12-AMO',
      nome: 'Tela Frontal AMOLED Xiaomi Redmi Note 12 / 13',
      categoria: 'Telas & Displays',
      tipo: 'peca',
      marca: 'Xiaomi',
      modeloCompativel: 'Redmi Note 12 / Note 13 4G',
      localizacao: 'Gaveta A5',
      quantidade: 4,
      estoqueMinimo: 2,
      precoCusto: 175,
      precoVenda: 340,
      fornecedor: 'Distribuidora TechPeças',
      garantiaDias: 90,
      foto: FOTOS_PADRAO_ESTOQUE['TEL-RN12-AMO'],
      ativo: true,
      criadoEm: data,
      atualizadoEm: data,
    },
    {
      id: 'est_24',
      codigo: 'BAT-RN12-5000',
      nome: 'Bateria 5000mAh Xiaomi Redmi Note 11 / 12',
      categoria: 'Baterias',
      tipo: 'peca',
      marca: 'Xiaomi',
      modeloCompativel: 'Redmi Note 11 / Note 12 (BN5D)',
      localizacao: 'Gaveta B5',
      quantidade: 7,
      estoqueMinimo: 2,
      precoCusto: 49,
      precoVenda: 135,
      fornecedor: 'Distribuidora TechPeças',
      garantiaDias: 90,
      foto: FOTOS_PADRAO_ESTOQUE['BAT-RN12-5000'],
      ativo: true,
      criadoEm: data,
      atualizadoEm: data,
    },
    {
      id: 'est_25',
      codigo: 'SSD-512-NVME',
      nome: 'SSD M.2 NVMe 512GB PCIe Gen3',
      categoria: 'Peças Informática / PC',
      tipo: 'peca',
      marca: 'Kingston',
      modeloCompativel: 'Notebooks / Desktops M.2 2280',
      localizacao: 'Prateleira Info 1',
      quantidade: 5,
      estoqueMinimo: 2,
      precoCusto: 185,
      precoVenda: 330,
      fornecedor: 'InfoMaster Distribuidora',
      garantiaDias: 180,
      foto: FOTOS_PADRAO_ESTOQUE['SSD-512-NVME'],
      ativo: true,
      criadoEm: data,
      atualizadoEm: data,
    },
    {
      id: 'est_26',
      codigo: 'CAM-TRAS-IP12',
      nome: 'Câmera Traseira Dupla Principal iPhone 11 / 12',
      categoria: 'Placas & Componentes',
      tipo: 'peca',
      marca: 'Apple',
      modeloCompativel: 'iPhone 11 / iPhone 12',
      localizacao: 'Caixa D1',
      quantidade: 3,
      estoqueMinimo: 1,
      precoCusto: 145,
      precoVenda: 290,
      fornecedor: 'Distribuidora TechPeças',
      garantiaDias: 90,
      foto: FOTOS_PADRAO_ESTOQUE['CAM-TRAS-IP12'],
      ativo: true,
      criadoEm: data,
      atualizadoEm: data,
    },
    {
      id: 'est_27',
      codigo: 'ALT-FAL-UN',
      nome: 'Alto-Falante Campainha / Auricular Linha Android',
      categoria: 'Placas & Componentes',
      tipo: 'peca',
      marca: 'Genérica',
      modeloCompativel: 'Samsung / Motorola / Xiaomi',
      localizacao: 'Caixa C6',
      quantidade: 10,
      estoqueMinimo: 3,
      precoCusto: 18,
      precoVenda: 55,
      fornecedor: 'Distribuidora TechPeças',
      garantiaDias: 90,
      foto: FOTOS_PADRAO_ESTOQUE['ALT-FAL-UN'],
      ativo: true,
      criadoEm: data,
      atualizadoEm: data,
    },
    {
      id: 'est_28',
      codigo: 'TMP-VID-IP13',
      nome: 'Tampa Traseira de Vidro iPhone 11 / 12 / 13',
      categoria: 'Placas & Componentes',
      tipo: 'peca',
      marca: 'Apple',
      modeloCompativel: 'iPhone 11 / 12 / 13 (Cores Sortidas)',
      localizacao: 'Gaveta E2',
      quantidade: 5,
      estoqueMinimo: 2,
      precoCusto: 42,
      precoVenda: 120,
      fornecedor: 'Distribuidora TechPeças',
      garantiaDias: 90,
      foto: FOTOS_PADRAO_ESTOQUE['TMP-VID-IP13'],
      ativo: true,
      criadoEm: data,
      atualizadoEm: data,
    },
    {
      id: 'est_29',
      codigo: 'CAR-VEIC-36W',
      nome: 'Carregador Veicular Turbo Dual USB-C + USB 36W',
      categoria: 'Cabos & Carregadores',
      tipo: 'acessorio',
      marca: 'Baseus',
      modeloCompativel: 'Carros 12V / 24V Universal',
      localizacao: 'Painel Balcão',
      quantidade: 9,
      estoqueMinimo: 3,
      precoCusto: 22,
      precoVenda: 59.9,
      fornecedor: 'Atacado Acessórios BR',
      garantiaDias: 90,
      foto: FOTOS_PADRAO_ESTOQUE['CAR-VEIC-36W'],
      ativo: true,
      criadoEm: data,
      atualizadoEm: data,
    },
    {
      id: 'est_30',
      codigo: 'SUP-VEIC-MAG',
      nome: 'Suporte Veicular Magnético 360° para Celular',
      categoria: 'Outros',
      tipo: 'acessorio',
      marca: 'Hrebos',
      modeloCompativel: 'Universal Painel / Saída de Ar',
      localizacao: 'Painel Balcão',
      quantidade: 11,
      estoqueMinimo: 3,
      precoCusto: 15,
      precoVenda: 44.9,
      fornecedor: 'Atacado Acessórios BR',
      garantiaDias: 30,
      foto: FOTOS_PADRAO_ESTOQUE['SUP-VEIC-MAG'],
      ativo: true,
      criadoEm: data,
      atualizadoEm: data,
    },
    {
      id: 'est_31',
      codigo: 'PEL-CAM-3D',
      nome: 'Película Protetora de Lente de Câmera 3D',
      categoria: 'Capas & Películas',
      tipo: 'acessorio',
      marca: 'Premium',
      modeloCompativel: 'iPhone 11 ao 15 / Galaxy Linha A e S',
      localizacao: 'Expositor Vidro',
      quantidade: 20,
      estoqueMinimo: 6,
      precoCusto: 4,
      precoVenda: 24.9,
      fornecedor: 'Atacado Acessórios BR',
      garantiaDias: 0,
      foto: FOTOS_PADRAO_ESTOQUE['PEL-CAM-3D'],
      ativo: true,
      criadoEm: data,
      atualizadoEm: data,
    },
    {
      id: 'est_32',
      codigo: 'FON-P2-COMF',
      nome: 'Fone de Ouvido Intra-Auricular com Fio P2 / USB-C',
      categoria: 'Fones & Áudio',
      tipo: 'acessorio',
      marca: 'JBL',
      modeloCompativel: 'Celulares / Notebooks P2 ou USB-C',
      localizacao: 'Vitrine Áudio',
      quantidade: 12,
      estoqueMinimo: 4,
      precoCusto: 16,
      precoVenda: 49.9,
      fornecedor: 'Atacado Acessórios BR',
      garantiaDias: 90,
      foto: FOTOS_PADRAO_ESTOQUE['FON-P2-COMF'],
      ativo: true,
      criadoEm: data,
      atualizadoEm: data,
    },
    {
      id: 'est_33',
      codigo: 'CXA-BT-PORT',
      nome: 'Caixa de Som Bluetooth Portátil Mini 10W',
      categoria: 'Fones & Áudio',
      tipo: 'acessorio',
      marca: 'Kimiso',
      modeloCompativel: 'Bluetooth / USB / Cartão SD',
      localizacao: 'Vitrine Áudio',
      quantidade: 5,
      estoqueMinimo: 2,
      precoCusto: 45,
      precoVenda: 109.9,
      fornecedor: 'Atacado Acessórios BR',
      garantiaDias: 90,
      foto: FOTOS_PADRAO_ESTOQUE['CXA-BT-PORT'],
      ativo: true,
      criadoEm: data,
      atualizadoEm: data,
    },
    {
      id: 'est_34',
      codigo: 'ADP-OTG-USBC',
      nome: 'Adaptador OTG USB-C para USB 3.0 + Leitor SD',
      categoria: 'Cabos & Carregadores',
      tipo: 'acessorio',
      marca: 'Ugreen',
      modeloCompativel: 'Smartphones / Tablets / Notebooks',
      localizacao: 'Painel Balcão',
      quantidade: 14,
      estoqueMinimo: 4,
      precoCusto: 12,
      precoVenda: 34.9,
      fornecedor: 'Atacado Acessórios BR',
      garantiaDias: 30,
      foto: FOTOS_PADRAO_ESTOQUE['ADP-OTG-USBC'],
      ativo: true,
      criadoEm: data,
      atualizadoEm: data,
    },
    {
      id: 'est_35',
      codigo: 'SRV-TROCA-TAMP',
      nome: 'Troca de Tampa Traseira de Vidro (Laser / Estação)',
      categoria: 'Serviços / Mão de Obra',
      tipo: 'servico',
      quantidade: 0,
      estoqueMinimo: 0,
      estoqueIlimitado: true,
      precoCusto: 0,
      precoVenda: 130,
      garantiaDias: 90,
      foto: FOTOS_PADRAO_ESTOQUE['SRV-TROCA-TAMP'],
      ativo: true,
      criadoEm: data,
      atualizadoEm: data,
    },
    {
      id: 'est_36',
      codigo: 'SRV-REINST-SIS',
      nome: 'Reinstalação de Sistema / Recuperação de Software',
      categoria: 'Serviços / Mão de Obra',
      tipo: 'servico',
      quantidade: 0,
      estoqueMinimo: 0,
      estoqueIlimitado: true,
      precoCusto: 0,
      precoVenda: 90,
      garantiaDias: 30,
      foto: FOTOS_PADRAO_ESTOQUE['SRV-REINST-SIS'],
      ativo: true,
      criadoEm: data,
      atualizadoEm: data,
    },
    {
      id: 'est_37',
      codigo: 'SRV-PASTA-TERM',
      nome: 'Limpeza Interna de Notebook + Troca de Pasta Térmica',
      categoria: 'Serviços / Mão de Obra',
      tipo: 'servico',
      quantidade: 0,
      estoqueMinimo: 0,
      estoqueIlimitado: true,
      precoCusto: 0,
      precoVenda: 140,
      garantiaDias: 90,
      foto: FOTOS_PADRAO_ESTOQUE['SRV-PASTA-TERM'],
      ativo: true,
      criadoEm: data,
      atualizadoEm: data,
    },
    {
      id: 'est_38',
      codigo: 'SRV-REPARO-PLA',
      nome: 'Microsoldagem / Reparo Avançado em Placa-Mãe',
      categoria: 'Serviços / Mão de Obra',
      tipo: 'servico',
      quantidade: 0,
      estoqueMinimo: 0,
      estoqueIlimitado: true,
      precoCusto: 0,
      precoVenda: 250,
      garantiaDias: 90,
      foto: FOTOS_PADRAO_ESTOQUE['SRV-REPARO-PLA'],
      ativo: true,
      criadoEm: data,
      atualizadoEm: data,
    },
    {
      id: 'est_39',
      codigo: 'SRV-UPG-SSD',
      nome: 'Instalação de SSD / Memória RAM + Clonagem de Sistema',
      categoria: 'Serviços / Mão de Obra',
      tipo: 'servico',
      quantidade: 0,
      estoqueMinimo: 0,
      estoqueIlimitado: true,
      precoCusto: 0,
      precoVenda: 110,
      garantiaDias: 90,
      foto: FOTOS_PADRAO_ESTOQUE['SRV-UPG-SSD'],
      ativo: true,
      criadoEm: data,
      atualizadoEm: data,
    },
    {
      id: 'est_40',
      codigo: 'SRV-LIMP-AUDIO',
      nome: 'Limpeza Técnica de Alto-Falante, Microfone e Auricular',
      categoria: 'Serviços / Mão de Obra',
      tipo: 'servico',
      quantidade: 0,
      estoqueMinimo: 0,
      estoqueIlimitado: true,
      precoCusto: 0,
      precoVenda: 45,
      garantiaDias: 30,
      foto: FOTOS_PADRAO_ESTOQUE['SRV-LIMP-AUDIO'],
      ativo: true,
      criadoEm: data,
      atualizadoEm: data,
    },
  ];
}

/**
 * Mescla novos itens padrão ao estoque existente ignorando duplicatas por ID ou código,
 * preservando itens, preços, quantidades e fotos personalizadas do usuário.
 */
export function mesclarCatalogoPadraoSemDuplicar(
  estoqueAtual: ItemEstoque[],
  novosItens: ItemEstoque[]
): ItemEstoque[] {
  const atual = estoqueAtual || [];
  const idsExistentes = new Set(atual.map((i) => i.id));
  const codigosExistentes = new Set(
    atual.map((i) => (i.codigo || '').trim().toUpperCase()).filter(Boolean)
  );
  const paraAdicionar = (novosItens || []).filter((item) => {
    const codigoNorm = (item.codigo || '').trim().toUpperCase();
    return !idsExistentes.has(item.id) && (!codigoNorm || !codigosExistentes.has(codigoNorm));
  });
  return [...atual, ...paraAdicionar];
}

/**
 * Preenche fotos padrão locais apenas nos itens correspondentes que ainda estiverem sem foto,
 * preservando qualquer imagem personalizada já salva pelo usuário.
 */
export function preencherFotosPadraoEstoque(itens: ItemEstoque[]): ItemEstoque[] {
  return (itens || []).map((item) => {
    if (item.foto && item.foto.trim()) return item;
    const codigoNorm = (item.codigo || '').trim().toUpperCase();
    const padrao = FOTOS_PADRAO_ESTOQUE[codigoNorm] || FOTOS_PADRAO_POR_ID[item.id];
    return padrao ? { ...item, foto: padrao } : item;
  });
}

export function criarConfigPadrao(): ConfigAssistencia {
  return {
    nome: 'Minha Assistência Técnica',
    subtitulo: 'Especializada em Smartphones, Notebooks e Eletrônicos',
    cnpjOuCpf: '',
    telefone: '(11) 99999-0000',
    whatsapp: '(11) 99999-0000',
    endereco: 'Rua Principal, 100 - Centro',
    cidade: 'São Paulo - SP',
    chavePix: '',
    garantiaPadraoDias: 90,
    termoEntrada:
      'Aparelhos não retirados em até 90 dias após a comunicação de conclusão poderão ser descartados ou vendidos para custeio das peças. Não nos responsabilizamos por dados/arquivos sem backup prévio.',
    termoGarantia:
      'Garantia válida exclusivamente para o serviço executado e peça substituída, não cobrindo mau uso, quedas, oxidação/líquidos ou rompimento de lacre.',
    permitirVendaSemEstoque: false,
    somAtivo: true,
    proximoNumeroOs: 6,
    proximoNumeroVenda: 3,
    proximoNumeroOrcamento: 2,
  };
}

export function criarEquipePadrao(): MembroEquipe[] {
  const hoje = obterDataLocalISO();
  return [
    {
      id: 'membro_dono',
      nome: 'Dono (Administrador)',
      cargo: 'Dono / Administrador',
      usuario: 'admin',
      comissaoPercentual: 0,
      ativo: true,
      permissoes: { ...PERMISSOES_DONO_PADRAO },
      dataCadastro: hoje,
    },
    {
      id: 'membro_tecnico_1',
      nome: 'Lucas Técnico',
      cargo: 'Técnico',
      usuario: 'lucas',
      comissaoPercentual: 15,
      ativo: true,
      permissoes: { ...PERMISSOES_TECNICO_PADRAO },
      dataCadastro: hoje,
    },
  ];
}

export function criarSeedDemonstracao(): {
  clientes: Cliente[];
  estoque: ItemEstoque[];
  ordens: OrdemServico[];
  orcamentos: OrcamentoRapido[];
  vendas: Venda[];
  despesas: DespesaOperacional[];
} {
  const hoje = obterDataLocalISO();
  const ontem = adicionarDiasIso(hoje, -1);
  const amanha = adicionarDiasIso(hoje, 1);

  const clientes: Cliente[] = [
    {
      id: 'cli_1',
      nome: 'Carlos Eduardo Silva',
      telefone: '(11) 98765-4321',
      cpfOuCnpj: '123.456.789-00',
      endereco: 'Av. Brasil, 450',
      observacoes: 'Cliente frequente',
      limiteFiado: 500,
      saldoDevedorTotal: 0,
      compras: [],
      pagamentos: [],
      dataCadastro: ontem,
      ativo: true,
    },
    {
      id: 'cli_2',
      nome: 'Mariana Oliveira',
      telefone: '(11) 99123-7788',
      endereco: 'Rua das Flores, 88',
      limiteFiado: 300,
      saldoDevedorTotal: 0,
      compras: [],
      pagamentos: [],
      dataCadastro: ontem,
      ativo: true,
    },
    {
      id: 'cli_3',
      nome: 'João Pedro Ferreira',
      telefone: '(11) 97410-2200',
      endereco: 'Centro',
      limiteFiado: 0,
      saldoDevedorTotal: 0,
      compras: [],
      pagamentos: [],
      dataCadastro: hoje,
      ativo: true,
    },
  ];

  const estoque: ItemEstoque[] = [
    {
      id: 'est_1',
      codigo: 'TEL-IP11-INC',
      nome: 'Tela Display LCD Incell iPhone 11',
      categoria: 'Telas & Displays',
      tipo: 'peca',
      marca: 'Apple',
      modeloCompativel: 'iPhone 11 (A2111 / A2221)',
      localizacao: 'Gaveta A1',
      quantidade: 6,
      estoqueMinimo: 2,
      precoCusto: 115,
      precoVenda: 240,
      fornecedor: 'Distribuidora TechPeças',
      garantiaDias: 90,
      foto: FOTOS_PADRAO_ESTOQUE['TEL-IP11-INC'],
      ativo: true,
      criadoEm: ontem,
      atualizadoEm: ontem,
    },
    {
      id: 'est_2',
      codigo: 'TEL-A54-OLED',
      nome: 'Tela Frontal OLED Samsung Galaxy A54',
      categoria: 'Telas & Displays',
      tipo: 'peca',
      marca: 'Samsung',
      modeloCompativel: 'Galaxy A54 5G',
      localizacao: 'Gaveta A3',
      quantidade: 3,
      estoqueMinimo: 2,
      precoCusto: 220,
      precoVenda: 410,
      fornecedor: 'Distribuidora TechPeças',
      garantiaDias: 90,
      foto: FOTOS_PADRAO_ESTOQUE['TEL-A54-OLED'],
      ativo: true,
      criadoEm: ontem,
      atualizadoEm: ontem,
    },
    {
      id: 'est_3',
      codigo: 'BAT-IP11-OR',
      nome: 'Bateria Premium Zero Ciclo iPhone 11',
      categoria: 'Baterias',
      tipo: 'peca',
      marca: 'Apple',
      modeloCompativel: 'iPhone 11',
      localizacao: 'Gaveta B2',
      quantidade: 5,
      estoqueMinimo: 2,
      precoCusto: 68,
      precoVenda: 160,
      garantiaDias: 90,
      foto: FOTOS_PADRAO_ESTOQUE['BAT-IP11-OR'],
      ativo: true,
      criadoEm: ontem,
      atualizadoEm: ontem,
    },
    {
      id: 'est_4',
      codigo: 'CON-TYPEC-UN',
      nome: 'Conector de Carga USB-C Samsung Linha A',
      categoria: 'Conectores & Flex',
      tipo: 'peca',
      marca: 'Samsung',
      modeloCompativel: 'A14 / A24 / A34 / A54',
      localizacao: 'Caixa C4',
      quantidade: 12,
      estoqueMinimo: 4,
      precoCusto: 14,
      precoVenda: 45,
      garantiaDias: 90,
      foto: FOTOS_PADRAO_ESTOQUE['CON-TYPEC-UN'],
      ativo: true,
      criadoEm: ontem,
      atualizadoEm: ontem,
    },
    {
      id: 'est_5',
      codigo: 'SSD-480-SATA',
      nome: 'SSD 480GB SATA III 2.5"',
      categoria: 'Peças Informática / PC',
      tipo: 'peca',
      marca: 'Kingston',
      modeloCompativel: 'Notebooks / Desktops SATA',
      localizacao: 'Prateleira Info 1',
      quantidade: 4,
      estoqueMinimo: 2,
      precoCusto: 155,
      precoVenda: 290,
      garantiaDias: 180,
      foto: FOTOS_PADRAO_ESTOQUE['SSD-480-SATA'],
      ativo: true,
      criadoEm: ontem,
      atualizadoEm: ontem,
    },
    {
      id: 'est_6',
      codigo: 'CAB-USBC-20W',
      nome: 'Cabo USB-C para Lightning Turbo 1m',
      categoria: 'Cabos & Carregadores',
      tipo: 'acessorio',
      marca: 'Baseus',
      modeloCompativel: 'iPhone / iPad',
      localizacao: 'Painel Balcão',
      quantidade: 15,
      estoqueMinimo: 5,
      precoCusto: 18,
      precoVenda: 49.9,
      garantiaDias: 30,
      foto: FOTOS_PADRAO_ESTOQUE['CAB-USBC-20W'],
      ativo: true,
      criadoEm: ontem,
      atualizadoEm: ontem,
    },
    {
      id: 'est_7',
      codigo: 'CAR-20W-PD',
      nome: 'Fonte Carregador Turbo 20W USB-C PD',
      categoria: 'Cabos & Carregadores',
      tipo: 'acessorio',
      marca: 'Hrebos',
      modeloCompativel: 'Universal USB-C',
      localizacao: 'Painel Balcão',
      quantidade: 8,
      estoqueMinimo: 3,
      precoCusto: 26,
      precoVenda: 79.9,
      garantiaDias: 90,
      foto: FOTOS_PADRAO_ESTOQUE['CAR-20W-PD'],
      ativo: true,
      criadoEm: ontem,
      atualizadoEm: ontem,
    },
    {
      id: 'est_8',
      codigo: 'PEL-3D-UN',
      nome: 'Película de Vidro 3D Privacidade / Transparente',
      categoria: 'Capas & Películas',
      tipo: 'acessorio',
      marca: 'Genérica',
      modeloCompativel: 'Diversos Modelos',
      localizacao: 'Expositor Vidro',
      quantidade: 1,
      estoqueMinimo: 5,
      precoCusto: 4.5,
      precoVenda: 29.9,
      garantiaDias: 0,
      foto: FOTOS_PADRAO_ESTOQUE['PEL-3D-UN'],
      ativo: true,
      criadoEm: ontem,
      atualizadoEm: ontem,
    },
    {
      id: 'est_9',
      codigo: 'SRV-TROCA-TELA',
      nome: 'Mão de Obra — Troca de Tela / Frontal',
      categoria: 'Serviços / Mão de Obra',
      tipo: 'servico',
      quantidade: 0,
      estoqueMinimo: 0,
      estoqueIlimitado: true,
      precoCusto: 0,
      precoVenda: 120,
      garantiaDias: 90,
      foto: FOTOS_PADRAO_ESTOQUE['SRV-TROCA-TELA'],
      ativo: true,
      criadoEm: ontem,
      atualizadoEm: ontem,
    },
    {
      id: 'est_10',
      codigo: 'SRV-FORM-LIM',
      nome: 'Formatação + Backup + Limpeza Preventiva',
      categoria: 'Serviços / Mão de Obra',
      tipo: 'servico',
      quantidade: 0,
      estoqueMinimo: 0,
      estoqueIlimitado: true,
      precoCusto: 0,
      precoVenda: 150,
      garantiaDias: 30,
      foto: FOTOS_PADRAO_ESTOQUE['SRV-FORM-LIM'],
      ativo: true,
      criadoEm: ontem,
      atualizadoEm: ontem,
    },
    ...criarItensCatalogoExpandidoV2(ontem),
    ...criarItensCatalogoExpandidoV3(ontem),
  ];

  const itensOs1: ItemOrdemServico[] = [
    {
      id: 'ios_1',
      tipo: 'peca',
      estoqueItemId: 'est_1',
      codigo: 'TEL-IP11-INC',
      nome: 'Tela Display LCD Incell iPhone 11',
      quantidade: 1,
      precoCusto: 115,
      precoUnitario: 240,
      subtotal: 240,
      baixadoEstoque: true,
    },
    {
      id: 'ios_2',
      tipo: 'servico',
      estoqueItemId: 'est_9',
      codigo: 'SRV-TROCA-TELA',
      nome: 'Mão de Obra — Troca de Tela / Frontal',
      quantidade: 1,
      precoCusto: 0,
      precoUnitario: 120,
      subtotal: 120,
      baixadoEstoque: false,
    },
  ];
  const tot1 = calcularTotaisOs(itensOs1, 0, 100);

  const itensOs2: ItemOrdemServico[] = [
    {
      id: 'ios_3',
      tipo: 'peca',
      estoqueItemId: 'est_5',
      codigo: 'SSD-480-SATA',
      nome: 'SSD 480GB SATA III 2.5"',
      quantidade: 1,
      precoCusto: 155,
      precoUnitario: 290,
      subtotal: 290,
      baixadoEstoque: false,
    },
    {
      id: 'ios_4',
      tipo: 'servico',
      estoqueItemId: 'est_10',
      codigo: 'SRV-FORM-LIM',
      nome: 'Formatação + Backup + Limpeza Preventiva',
      quantidade: 1,
      precoCusto: 0,
      precoUnitario: 150,
      subtotal: 150,
      baixadoEstoque: false,
    },
  ];
  const tot2 = calcularTotaisOs(itensOs2, 20, 0);

  const itensOs4: ItemOrdemServico[] = [
    {
      id: 'ios_5',
      tipo: 'peca',
      estoqueItemId: 'est_3',
      codigo: 'BAT-IP11-OR',
      nome: 'Bateria Premium Zero Ciclo iPhone 11',
      quantidade: 1,
      precoCusto: 68,
      precoUnitario: 160,
      subtotal: 160,
      baixadoEstoque: true,
    },
    {
      id: 'ios_6',
      tipo: 'servico',
      nome: 'Troca de Bateria + Vedação',
      quantidade: 1,
      precoCusto: 0,
      precoUnitario: 80,
      subtotal: 80,
      baixadoEstoque: false,
    },
  ];
  const tot4 = calcularTotaisOs(itensOs4, 0, 0);

  const ordens: OrdemServico[] = [
    {
      id: 'os_1',
      numero: 1,
      status: 'em_reparo',
      prioridade: 'alta',
      clienteId: 'cli_1',
      clienteNome: 'Carlos Eduardo Silva',
      clienteTelefone: '(11) 98765-4321',
      clienteCpf: '123.456.789-00',
      aparelho: {
        tipo: 'Celular / Smartphone',
        marca: 'Apple',
        modelo: 'iPhone 11 128GB',
        cor: 'Preto',
        imeiOuSerie: '356891104455661',
        senhaDesbloqueio: '2580',
        acessoriosEntregues: ['Capa / Case', 'Chip SIM'],
        observacoesAparelho: 'Riscos leves na lateral inferior',
      },
      checklistEntrada: {
        liga: 'ok',
        tela: 'defeito',
        touch: 'defeito',
        carregamento: 'ok',
        bateria: 'ok',
        audio_mic: 'ok',
        cameras: 'ok',
        wifi_sinal: 'ok',
        botoes: 'ok',
        carcaca: 'ok',
      },
      defeitoRelatado: 'Queda; tela trincada com manchas pretas e touch falhando.',
      laudoTecnico: 'Display danificado. Face ID preservado e testado.',
      servicoExecutado: 'Substituição de módulo frontal com transferência de sensores.',
      tecnicoId: 'membro_tecnico_1',
      tecnicoNome: 'Lucas Técnico',
      itens: itensOs1,
      desconto: 0,
      sinalPago: 100,
      valorPecas: tot1.valorPecas,
      valorServicos: tot1.valorServicos,
      valorTotal: tot1.valorTotal,
      valorRestante: tot1.valorRestante,
      garantiaDias: 90,
      previsaoEntrega: hoje,
      dataAbertura: ontem,
      horaAbertura: '14:20',
      timestampAbertura: Date.now() - 86400000,
      pago: false,
      fotosIds: [],
      historico: [
        {
          id: 'ev_1',
          dataHora: `${ontem} 14:20`,
          usuario: 'Dono (Administrador)',
          statusNovo: 'aguardando_analise',
          descricao: 'OS aberta no balcão (Sinal R$ 100,00)',
        },
        {
          id: 'ev_2',
          dataHora: `${hoje} 09:10`,
          usuario: 'Lucas Técnico',
          statusAnterior: 'aprovado',
          statusNovo: 'em_reparo',
          descricao: 'Iniciada substituição da tela na bancada',
        },
      ],
    },
    {
      id: 'os_2',
      numero: 2,
      status: 'em_orcamento',
      prioridade: 'normal',
      clienteId: 'cli_2',
      clienteNome: 'Mariana Oliveira',
      clienteTelefone: '(11) 99123-7788',
      aparelho: {
        tipo: 'Notebook',
        marca: 'Dell',
        modelo: 'Inspiron 15 3520',
        cor: 'Prata',
        imeiOuSerie: 'BR-DL99281X',
        acessoriosEntregues: ['Fonte Notebook'],
      },
      checklistEntrada: {
        liga: 'ok',
        tela: 'ok',
        touch: 'nao_testado',
        carregamento: 'ok',
        bateria: 'ok',
        audio_mic: 'ok',
        cameras: 'ok',
        wifi_sinal: 'ok',
        botoes: 'ok',
        carcaca: 'ok',
      },
      defeitoRelatado: 'Notebook muito lento e esquentando bastante.',
      laudoTecnico: 'HD mecânico com bad blocks e pasta térmica ressecada. Recomendado upgrade para SSD 480GB + limpeza.',
      servicoExecutado: '',
      tecnicoId: 'membro_tecnico_1',
      tecnicoNome: 'Lucas Técnico',
      itens: itensOs2,
      desconto: 20,
      sinalPago: 0,
      valorPecas: tot2.valorPecas,
      valorServicos: tot2.valorServicos,
      valorTotal: tot2.valorTotal,
      valorRestante: tot2.valorRestante,
      garantiaDias: 90,
      previsaoEntrega: amanha,
      dataAbertura: hoje,
      horaAbertura: '09:45',
      timestampAbertura: Date.now() - 10800000,
      pago: false,
      fotosIds: [],
      historico: [
        {
          id: 'ev_3',
          dataHora: `${hoje} 09:45`,
          usuario: 'Dono (Administrador)',
          statusNovo: 'aguardando_analise',
          descricao: 'Notebook recebido para avaliação de lentidão',
        },
        {
          id: 'ev_4',
          dataHora: `${hoje} 10:30`,
          usuario: 'Lucas Técnico',
          statusAnterior: 'aguardando_analise',
          statusNovo: 'em_orcamento',
          descricao: 'Orçamento montado: SSD 480GB + Formatação e Limpeza',
        },
      ],
    },
    {
      id: 'os_3',
      numero: 3,
      status: 'aguardando_peca',
      prioridade: 'urgente',
      clienteId: 'cli_3',
      clienteNome: 'João Pedro Ferreira',
      clienteTelefone: '(11) 97410-2200',
      aparelho: {
        tipo: 'Celular / Smartphone',
        marca: 'Samsung',
        modelo: 'Galaxy A54 5G',
        cor: 'Violeta',
        padraoDesbloqueio: [1, 4, 7, 8, 9],
        acessoriosEntregues: ['Gaveta SIM'],
      },
      checklistEntrada: {
        liga: 'ok',
        tela: 'ok',
        touch: 'ok',
        carregamento: 'defeito',
        bateria: 'ok',
        audio_mic: 'ok',
        cameras: 'ok',
        wifi_sinal: 'ok',
        botoes: 'ok',
        carcaca: 'ok',
      },
      defeitoRelatado: 'Não carrega no turbo e conector USB-C frouxo.',
      laudoTecnico: 'Subplaca de carga oxidada. Necessária troca do módulo completo.',
      servicoExecutado: '',
      tecnicoId: 'membro_tecnico_1',
      tecnicoNome: 'Lucas Técnico',
      pecaEncomendada: {
        descricao: 'Subplaca de Carga Original Samsung A54',
        fornecedor: 'Distribuidora TechPeças',
        previsaoChegada: amanha,
        valorPrevisto: 55,
      },
      itens: [
        {
          id: 'ios_os3_1',
          tipo: 'servico',
          nome: 'Troca de Subplaca de Carga + Limpeza',
          quantidade: 1,
          precoCusto: 0,
          precoUnitario: 140,
          subtotal: 140,
          baixadoEstoque: false,
        },
      ],
      desconto: 0,
      sinalPago: 0,
      valorPecas: 0,
      valorServicos: 140,
      valorTotal: 140,
      valorRestante: 140,
      garantiaDias: 90,
      previsaoEntrega: amanha,
      dataAbertura: hoje,
      horaAbertura: '11:15',
      timestampAbertura: Date.now() - 3600000,
      pago: false,
      fotosIds: [],
      historico: [
        {
          id: 'ev_5',
          dataHora: `${hoje} 11:15`,
          usuario: 'Dono (Administrador)',
          statusNovo: 'aguardando_analise',
          descricao: 'Entrada registrada com prioridade urgente',
        },
        {
          id: 'ev_5b',
          dataHora: `${hoje} 11:40`,
          usuario: 'Lucas Técnico',
          statusAnterior: 'aguardando_analise',
          statusNovo: 'aguardando_peca',
          descricao: 'Encomendada subplaca original Samsung A54',
        },
      ],
    },
    {
      id: 'os_4',
      numero: 4,
      status: 'pronto',
      prioridade: 'normal',
      clienteId: 'cli_1',
      clienteNome: 'Carlos Eduardo Silva',
      clienteTelefone: '(11) 98765-4321',
      aparelho: {
        tipo: 'Celular / Smartphone',
        marca: 'Apple',
        modelo: 'iPhone 11 (Esposa)',
        cor: 'Branco',
        acessoriosEntregues: [],
      },
      checklistEntrada: {
        liga: 'ok',
        tela: 'ok',
        touch: 'ok',
        carregamento: 'ok',
        bateria: 'defeito',
        audio_mic: 'ok',
        cameras: 'ok',
        wifi_sinal: 'ok',
        botoes: 'ok',
        carcaca: 'ok',
      },
      defeitoRelatado: 'Bateria descarregando muito rápido (saúde em 68%).',
      laudoTecnico: 'Bateria degradada substituída.',
      servicoExecutado: 'Troca de bateria + aplicação de vedação nova + teste de carga.',
      tecnicoId: 'membro_tecnico_1',
      tecnicoNome: 'Lucas Técnico',
      itens: itensOs4,
      desconto: 0,
      sinalPago: 0,
      valorPecas: tot4.valorPecas,
      valorServicos: tot4.valorServicos,
      valorTotal: tot4.valorTotal,
      valorRestante: tot4.valorRestante,
      garantiaDias: 90,
      previsaoEntrega: hoje,
      dataAbertura: ontem,
      horaAbertura: '16:00',
      timestampAbertura: Date.now() - 75000000,
      dataConclusao: hoje,
      pago: false,
      fotosIds: [],
      historico: [
        {
          id: 'ev_6',
          dataHora: `${ontem} 16:00`,
          usuario: 'Dono (Administrador)',
          statusNovo: 'aguardando_analise',
          descricao: 'Entrada para troca de bateria',
        },
        {
          id: 'ev_7',
          dataHora: `${hoje} 09:50`,
          usuario: 'Lucas Técnico',
          statusAnterior: 'em_reparo',
          statusNovo: 'pronto',
          descricao: 'Bateria trocada, 100% saúde e testes concluídos',
        },
      ],
    },
    {
      id: 'os_5',
      numero: 5,
      status: 'entregue',
      prioridade: 'normal',
      clienteId: 'cli_2',
      clienteNome: 'Mariana Oliveira',
      clienteTelefone: '(11) 99123-7788',
      aparelho: {
        tipo: 'Celular / Smartphone',
        marca: 'Motorola',
        modelo: 'Moto G84 5G',
        cor: 'Azul',
        imeiOuSerie: '351900881234569',
        acessoriosEntregues: ['Capa / Case'],
      },
      checklistEntrada: {
        liga: 'ok',
        tela: 'ok',
        touch: 'ok',
        carregamento: 'defeito',
        bateria: 'ok',
        audio_mic: 'ok',
        cameras: 'ok',
        wifi_sinal: 'ok',
        botoes: 'ok',
        carcaca: 'ok',
      },
      defeitoRelatado: 'Conector de carga falhando.',
      laudoTecnico: 'Conector USB-C substituído na microsolda.',
      servicoExecutado: 'Troca de conector USB-C e limpeza da placa.',
      tecnicoId: 'membro_tecnico_1',
      tecnicoNome: 'Lucas Técnico',
      itens: [
        {
          id: 'ios_os5_1',
          tipo: 'peca',
          estoqueItemId: 'est_4',
          codigo: 'CON-TYPEC-UN',
          nome: 'Conector de Carga USB-C Samsung Linha A',
          quantidade: 1,
          precoCusto: 14,
          precoUnitario: 45,
          subtotal: 45,
          baixadoEstoque: true,
        },
        {
          id: 'ios_os5_2',
          tipo: 'servico',
          nome: 'Microsolda de Conector Tipo-C',
          quantidade: 1,
          precoCusto: 0,
          precoUnitario: 110,
          subtotal: 110,
          baixadoEstoque: false,
        },
      ],
      desconto: 0,
      sinalPago: 0,
      valorPecas: 45,
      valorServicos: 110,
      valorTotal: 155,
      valorRestante: 155,
      garantiaDias: 90,
      garantiaAte: adicionarDiasIso(ontem, 90),
      previsaoEntrega: ontem,
      dataAbertura: adicionarDiasIso(ontem, -1),
      horaAbertura: '10:00',
      timestampAbertura: Date.now() - 172800000,
      dataConclusao: ontem,
      dataEntrega: ontem,
      horaEntrega: '16:15',
      formaPagamento: 'pix',
      vendaIdGerada: 'vnd_seed_2',
      pago: true,
      fotosIds: [],
      historico: [
        {
          id: 'ev_8',
          dataHora: `${ontem} 16:15`,
          usuario: 'Dono (Administrador)',
          statusAnterior: 'pronto',
          statusNovo: 'entregue',
          descricao: 'OS finalizada e entregue (PIX) • Garantia 90 dias',
        },
      ],
    },
  ];

  const vendas: Venda[] = [
    {
      id: 'vnd_seed_2',
      numeroVenda: 2,
      origem: 'os',
      osId: 'os_5',
      osNumero: 5,
      data: ontem,
      hora: '16:15',
      timestamp: Date.now() - 80000000,
      operadorId: 'membro_dono',
      operadorNome: 'Dono (Administrador)',
      clienteId: 'cli_2',
      clienteNome: 'Mariana Oliveira',
      itens: [
        {
          estoqueItemId: 'est_4',
          codigo: 'CON-TYPEC-UN',
          nome: 'Conector de Carga USB-C Samsung Linha A',
          tipo: 'peca',
          quantidade: 1,
          preco_unitario: 45,
          preco_custo: 14,
          subtotal: 45,
        },
        {
          codigo: 'OS-0005',
          nome: 'Microsolda de Conector Tipo-C',
          tipo: 'servico',
          quantidade: 1,
          preco_unitario: 110,
          preco_custo: 0,
          subtotal: 110,
        },
      ],
      subtotal: 155,
      desconto: 0,
      valorTotal: 155,
      formaPagamento: 'pix',
      status: 'concluida',
    },
    {
      id: 'vnd_seed_1',
      numeroVenda: 1,
      origem: 'balcao',
      data: ontem,
      hora: '17:35',
      timestamp: Date.now() - 70000000,
      operadorId: 'membro_dono',
      operadorNome: 'Dono (Administrador)',
      clienteNome: 'Consumidor Balcão',
      itens: [
        {
          estoqueItemId: 'est_6',
          codigo: 'CAB-USBC-20W',
          nome: 'Cabo USB-C para Lightning Turbo 1m',
          tipo: 'acessorio',
          quantidade: 1,
          preco_unitario: 49.9,
          preco_custo: 18,
          subtotal: 49.9,
        },
        {
          estoqueItemId: 'est_8',
          codigo: 'PEL-3D-UN',
          nome: 'Película de Vidro 3D Privacidade / Transparente',
          tipo: 'acessorio',
          quantidade: 1,
          preco_unitario: 29.9,
          preco_custo: 4.5,
          subtotal: 29.9,
        },
      ],
      subtotal: 79.8,
      desconto: 0,
      valorTotal: 79.8,
      formaPagamento: 'pix',
      status: 'concluida',
    },
  ];

  const despesas: DespesaOperacional[] = [
    {
      id: 'desp_1',
      data: ontem,
      categoria: 'Ferramentas & Insumos',
      descricao: 'Álcool isopropílico 1L + fluxo pastoso',
      valor: 48.0,
      formaPagamento: 'pix',
      pago: true,
      fornecedor: 'Distribuidora TechPeças',
    },
    {
      id: 'desp_2',
      data: hoje,
      categoria: 'Energia / Água / Internet',
      descricao: 'Internet Fibra da Bancada',
      valor: 99.9,
      formaPagamento: 'boleto',
      pago: false,
    },
  ];

  const orcamentos: OrcamentoRapido[] = [
    {
      id: 'orc_1',
      numero: 1,
      status: 'aberto',
      clienteId: 'cli_3',
      clienteNome: 'João Pedro Ferreira',
      clienteTelefone: '(11) 97410-2200',
      aparelho: {
        tipo: 'Notebook',
        marca: 'Lenovo',
        modelo: 'IdeaPad 3',
      },
      defeitoRelatado: 'Notebook lento, demorando para iniciar o Windows',
      observacoes: 'Cliente avaliando upgrade de SSD + formatação com backup',
      itens: [
        {
          id: 'iorc_1',
          tipo: 'peca',
          estoqueItemId: 'est_5',
          codigo: 'SSD-480-SATA',
          nome: 'SSD 480GB SATA III 2.5"',
          quantidade: 1,
          precoCusto: 155,
          precoUnitario: 290,
          subtotal: 290,
          baixadoEstoque: false,
        },
        {
          id: 'iorc_2',
          tipo: 'servico',
          nome: 'Formatação + Backup + Instalação SSD',
          quantidade: 1,
          precoCusto: 0,
          precoUnitario: 120,
          subtotal: 120,
          baixadoEstoque: false,
        },
      ],
      desconto: 20,
      valorTotal: 390,
      garantiaDias: 90,
      validadeDias: 7,
      validoAte: adicionarDiasIso(hoje, 7),
      dataCriacao: hoje,
      horaCriacao: '10:30',
    },
  ];

  return { clientes, estoque, ordens, orcamentos, vendas, despesas };
}

export interface EstadoInicialBanco {
  config: ConfigAssistencia;
  equipe: MembroEquipe[];
  clientes: Cliente[];
  estoque: ItemEstoque[];
  ordens: OrdemServico[];
  orcamentos: OrcamentoRapido[];
  vendas: Venda[];
  sessoesCaixa: SessaoCaixaTurno[];
  movimentacoesCaixa: MovimentacaoCaixa[];
  despesas: DespesaOperacional[];
  logsAuditoria: LogAuditoria[];
}

export function inicializarBancoLocalSeNecessario(): EstadoInicialBanco {
  const jaInicializado = lerJsonStorage<boolean>(CHAVES_BANCO_LOCAL.INICIALIZADO, false);

  if (!jaInicializado) {
    const config = criarConfigPadrao();
    const equipe = criarEquipePadrao();
    const seed = criarSeedDemonstracao();
    const logsAuditoria: LogAuditoria[] = [
      {
        id: gerarIdLocal('log'),
        operadorId: 'membro_dono',
        operadorNome: 'Dono (Administrador)',
        acao: 'SISTEMA_INICIALIZADO',
        detalhes: 'Banco local inicializado com dados de demonstração no computador.',
        dataHora: obterDataHoraBr(),
      },
    ];

    salvarJsonStorage(CHAVES_BANCO_LOCAL.CONFIG, config);
    salvarJsonStorage(CHAVES_BANCO_LOCAL.EQUIPE, equipe);
    salvarJsonStorage(CHAVES_BANCO_LOCAL.CLIENTES, seed.clientes);
    salvarJsonStorage(CHAVES_BANCO_LOCAL.ESTOQUE, seed.estoque);
    salvarJsonStorage(CHAVES_BANCO_LOCAL.ORDENS, seed.ordens);
    salvarJsonStorage(CHAVES_BANCO_LOCAL.ORCAMENTOS, seed.orcamentos);
    salvarJsonStorage(CHAVES_BANCO_LOCAL.VENDAS, seed.vendas);
    salvarJsonStorage(CHAVES_BANCO_LOCAL.SESSOES_CAIXA, []);
    salvarJsonStorage(CHAVES_BANCO_LOCAL.MOVIMENTACOES_CAIXA, []);
    salvarJsonStorage(CHAVES_BANCO_LOCAL.DESPESAS, seed.despesas);
    salvarJsonStorage(CHAVES_BANCO_LOCAL.LOGS, logsAuditoria);
    salvarJsonStorage(CHAVES_BANCO_LOCAL.INICIALIZADO, true);
    salvarJsonStorage(CHAVES_BANCO_LOCAL.FOTOS_PADRAO_APLICADAS, true);
    salvarJsonStorage(CHAVES_BANCO_LOCAL.FOTOS_PADRAO_V2_APLICADAS, true);
    salvarJsonStorage(CHAVES_BANCO_LOCAL.CATALOGO_EXPANDIDO_V2_APLICADO, true);
    salvarJsonStorage(CHAVES_BANCO_LOCAL.CATALOGO_EXPANDIDO_V3_APLICADO, true);

    return {
      config,
      equipe,
      clientes: seed.clientes,
      estoque: seed.estoque,
      ordens: seed.ordens,
      orcamentos: seed.orcamentos,
      vendas: seed.vendas,
      sessoesCaixa: [],
      movimentacoesCaixa: [],
      despesas: seed.despesas,
      logsAuditoria,
    };
  }

  let estoqueCarregado = lerJsonStorage<ItemEstoque[]>(CHAVES_BANCO_LOCAL.ESTOQUE, []);
  const fotosPadraoAplicadas = lerJsonStorage<boolean>(
    CHAVES_BANCO_LOCAL.FOTOS_PADRAO_APLICADAS,
    false
  );
  const fotosPadraoV2Aplicadas = lerJsonStorage<boolean>(
    CHAVES_BANCO_LOCAL.FOTOS_PADRAO_V2_APLICADAS,
    false
  );
  if ((!fotosPadraoAplicadas || !fotosPadraoV2Aplicadas) && estoqueCarregado.length > 0) {
    estoqueCarregado = preencherFotosPadraoEstoque(estoqueCarregado);
    salvarJsonStorage(CHAVES_BANCO_LOCAL.ESTOQUE, estoqueCarregado);
    salvarJsonStorage(CHAVES_BANCO_LOCAL.FOTOS_PADRAO_APLICADAS, true);
    salvarJsonStorage(CHAVES_BANCO_LOCAL.FOTOS_PADRAO_V2_APLICADAS, true);
  }
  const catalogoExpandidoAplicado = lerJsonStorage<boolean>(
    CHAVES_BANCO_LOCAL.CATALOGO_EXPANDIDO_V2_APLICADO,
    false
  );
  if (!catalogoExpandidoAplicado && estoqueCarregado.length > 0) {
    estoqueCarregado = mesclarCatalogoPadraoSemDuplicar(
      estoqueCarregado,
      criarItensCatalogoExpandidoV2()
    );
    salvarJsonStorage(CHAVES_BANCO_LOCAL.ESTOQUE, estoqueCarregado);
    salvarJsonStorage(CHAVES_BANCO_LOCAL.CATALOGO_EXPANDIDO_V2_APLICADO, true);
  }
  const catalogoExpandidoV3Aplicado = lerJsonStorage<boolean>(
    CHAVES_BANCO_LOCAL.CATALOGO_EXPANDIDO_V3_APLICADO,
    false
  );
  if (!catalogoExpandidoV3Aplicado && estoqueCarregado.length > 0) {
    estoqueCarregado = mesclarCatalogoPadraoSemDuplicar(
      estoqueCarregado,
      criarItensCatalogoExpandidoV3()
    );
    salvarJsonStorage(CHAVES_BANCO_LOCAL.ESTOQUE, estoqueCarregado);
    salvarJsonStorage(CHAVES_BANCO_LOCAL.CATALOGO_EXPANDIDO_V3_APLICADO, true);
  }

  return {
    config: { ...criarConfigPadrao(), ...lerJsonStorage<Partial<ConfigAssistencia>>(CHAVES_BANCO_LOCAL.CONFIG, {}) },
    equipe: lerJsonStorage<MembroEquipe[]>(CHAVES_BANCO_LOCAL.EQUIPE, criarEquipePadrao()),
    clientes: lerJsonStorage<Cliente[]>(CHAVES_BANCO_LOCAL.CLIENTES, []),
    estoque: estoqueCarregado,
    ordens: lerJsonStorage<OrdemServico[]>(CHAVES_BANCO_LOCAL.ORDENS, []),
    orcamentos: lerJsonStorage<OrcamentoRapido[]>(CHAVES_BANCO_LOCAL.ORCAMENTOS, []),
    vendas: lerJsonStorage<Venda[]>(CHAVES_BANCO_LOCAL.VENDAS, []),
    sessoesCaixa: lerJsonStorage<SessaoCaixaTurno[]>(CHAVES_BANCO_LOCAL.SESSOES_CAIXA, []),
    movimentacoesCaixa: lerJsonStorage<MovimentacaoCaixa[]>(CHAVES_BANCO_LOCAL.MOVIMENTACOES_CAIXA, []),
    despesas: lerJsonStorage<DespesaOperacional[]>(CHAVES_BANCO_LOCAL.DESPESAS, []),
    logsAuditoria: lerJsonStorage<LogAuditoria[]>(CHAVES_BANCO_LOCAL.LOGS, []),
  };
}

/**
 * Calcula e aplica no estoque a diferença exata entre os itens já baixados na OS anterior
 * e os itens que devem estar baixados na OS atual, impedindo baixa duplicada e permitindo estorno automático.
 */
export function aplicarDeltaEstoqueOs(
  estoqueAtual: ItemEstoque[],
  itensAnteriores: ItemOrdemServico[],
  itensNovos: ItemOrdemServico[],
  deveBaixarPecasAgora: boolean
): {
  estoqueAtualizado: ItemEstoque[];
  itensAtualizados: ItemOrdemServico[];
} {
  const deltaPorEstoqueId = new Map<string, number>();

  for (const ant of itensAnteriores || []) {
    if (ant.baixadoEstoque && ant.estoqueItemId && ant.tipo === 'peca') {
      const atual = deltaPorEstoqueId.get(ant.estoqueItemId) || 0;
      deltaPorEstoqueId.set(ant.estoqueItemId, atual + (Number(ant.quantidade) || 0));
    }
  }

  const estoquePorId = new Map(estoqueAtual.map((e) => [e.id, e]));

  const itensAtualizados: ItemOrdemServico[] = (itensNovos || []).map((novo) => {
    const itemEstoque = novo.estoqueItemId ? estoquePorId.get(novo.estoqueItemId) : undefined;
    const ehPecaRastreada = Boolean(
      novo.tipo === 'peca' && novo.estoqueItemId && itemEstoque && !itemEstoque.estoqueIlimitado
    );

    const marcarComoBaixado = ehPecaRastreada && (deveBaixarPecasAgora || novo.baixadoEstoque);
    if (marcarComoBaixado && novo.estoqueItemId) {
      const atual = deltaPorEstoqueId.get(novo.estoqueItemId) || 0;
      deltaPorEstoqueId.set(novo.estoqueItemId, atual - (Number(novo.quantidade) || 0));
    }

    return {
      ...novo,
      baixadoEstoque: marcarComoBaixado,
    };
  });

  const hoje = obterDataLocalISO();
  const estoqueAtualizado = estoqueAtual.map((item) => {
    const delta = deltaPorEstoqueId.get(item.id);
    if (!delta || item.estoqueIlimitado) return item;
    const novaQtd = Math.max(0, Number((item.quantidade + delta).toFixed(3)));
    return {
      ...item,
      quantidade: novaQtd,
      atualizadoEm: hoje,
    };
  });

  return { estoqueAtualizado, itensAtualizados };
}

export interface EntradaReposicaoEstoque {
  estoqueItemId: string;
  quantidadeAdicionar: number;
  novoPrecoCusto?: number;
  novoPrecoVenda?: number;
  fornecedor?: string;
}

/**
 * Aplica entrada de lote/reposição em múltiplos itens do estoque de forma pura e segura.
 */
export function aplicarEntradaLoteEstoque(
  estoqueAtual: ItemEstoque[],
  entradas: EntradaReposicaoEstoque[]
): ItemEstoque[] {
  const mapaEntradas = new Map<string, EntradaReposicaoEstoque>();
  for (const ent of entradas || []) {
    if (!ent.estoqueItemId || ent.quantidadeAdicionar <= 0) continue;
    const prev = mapaEntradas.get(ent.estoqueItemId);
    mapaEntradas.set(ent.estoqueItemId, {
      ...ent,
      quantidadeAdicionar: (prev?.quantidadeAdicionar || 0) + Number(ent.quantidadeAdicionar),
    });
  }

  const hoje = obterDataLocalISO();
  return estoqueAtual.map((item) => {
    const ent = mapaEntradas.get(item.id);
    if (!ent || item.estoqueIlimitado) return item;
    return {
      ...item,
      quantidade: Number((item.quantidade + ent.quantidadeAdicionar).toFixed(3)),
      precoCusto:
        ent.novoPrecoCusto !== undefined && ent.novoPrecoCusto >= 0
          ? Number(ent.novoPrecoCusto)
          : item.precoCusto,
      precoVenda:
        ent.novoPrecoVenda !== undefined && ent.novoPrecoVenda >= 0
          ? Number(ent.novoPrecoVenda)
          : item.precoVenda,
      fornecedor: ent.fornecedor?.trim() ? ent.fornecedor.trim() : item.fornecedor,
      atualizadoEm: hoje,
    };
  });
}

/**
 * Cria uma nova Ordem de Serviço vinculada como Retorno de Garantia de uma OS anterior.
 */
export function criarOsRetornoGarantia(
  osOrigem: OrdemServico,
  proximoNumero: number,
  operadorNome: string
): OrdemServico {
  const hoje = obterDataLocalISO();
  const hora = obterHoraLocalHHMM();
  return {
    id: gerarIdLocal('os'),
    numero: proximoNumero,
    status: 'aguardando_analise',
    prioridade: 'alta',
    clienteId: osOrigem.clienteId,
    clienteNome: osOrigem.clienteNome,
    clienteTelefone: osOrigem.clienteTelefone,
    clienteCpf: osOrigem.clienteCpf,
    aparelho: {
      ...osOrigem.aparelho,
      acessoriosEntregues: [],
    },
    checklistEntrada: { ...osOrigem.checklistEntrada },
    defeitoRelatado: `Retorno em garantia referente à #OS-${String(osOrigem.numero).padStart(4, '0')}: `,
    laudoTecnico: '',
    servicoExecutado: '',
    tecnicoId: osOrigem.tecnicoId,
    tecnicoNome: osOrigem.tecnicoNome,
    itens: [],
    desconto: 0,
    sinalPago: 0,
    valorPecas: 0,
    valorServicos: 0,
    valorTotal: 0,
    valorRestante: 0,
    garantiaDias: osOrigem.garantiaDias,
    previsaoEntrega: hoje,
    dataAbertura: hoje,
    horaAbertura: hora,
    timestampAbertura: Date.now(),
    pago: false,
    fotosIds: [],
    ehRetornoGarantia: true,
    osOrigemId: osOrigem.id,
    osOrigemNumero: osOrigem.numero,
    historico: [
      {
        id: gerarIdLocal('ev'),
        dataHora: obterDataHoraBr(),
        usuario: operadorNome,
        statusNovo: 'aguardando_analise',
        descricao: `OS de Retorno em Garantia aberta a partir da #OS-${String(osOrigem.numero).padStart(4, '0')}`,
      },
    ],
  };
}

/**
 * Converte um Orçamento Rápido aprovado em uma Ordem de Serviço real pronta para a bancada.
 */
export function converterOrcamentoEmOs(
  orc: OrcamentoRapido,
  proximoNumeroOs: number,
  clienteFinal: Cliente,
  operadorNome: string
): OrdemServico {
  const hoje = obterDataLocalISO();
  const hora = obterHoraLocalHHMM();
  const itensCopiados: ItemOrdemServico[] = (orc.itens || []).map((it) => ({
    ...it,
    id: gerarIdLocal('ios'),
    baixadoEstoque: false,
  }));
  const totais = calcularTotaisOs(itensCopiados, orc.desconto || 0, 0, 'valor');

  return {
    id: gerarIdLocal('os'),
    numero: proximoNumeroOs,
    status: 'aprovado',
    prioridade: 'normal',
    clienteId: clienteFinal.id,
    clienteNome: clienteFinal.nome,
    clienteTelefone: clienteFinal.telefone || orc.clienteTelefone || '',
    clienteCpf: clienteFinal.cpfOuCnpj,
    aparelho: {
      tipo: orc.aparelho.tipo,
      marca: orc.aparelho.marca,
      modelo: orc.aparelho.modelo,
      acessoriosEntregues: [],
      observacoesAparelho: orc.observacoes,
    },
    checklistEntrada: {},
    defeitoRelatado: orc.defeitoRelatado,
    laudoTecnico: '',
    servicoExecutado: '',
    itens: itensCopiados,
    desconto: totais.descontoAplicado,
    sinalPago: 0,
    valorPecas: totais.valorPecas,
    valorServicos: totais.valorServicos,
    valorTotal: totais.valorTotal,
    valorRestante: totais.valorRestante,
    garantiaDias: Math.max(0, Number(orc.garantiaDias) || 90),
    previsaoEntrega: hoje,
    dataAbertura: hoje,
    horaAbertura: hora,
    timestampAbertura: Date.now(),
    pago: false,
    fotosIds: [],
    historico: [
      {
        id: gerarIdLocal('ev'),
        dataHora: obterDataHoraBr(),
        usuario: operadorNome,
        statusNovo: 'aprovado',
        descricao: `OS criada e aprovada a partir do Orçamento #ORC-${String(orc.numero).padStart(4, '0')}`,
      },
    ],
  };
}

export async function exportarBackupCompleto(estado: {
  config: ConfigAssistencia;
  equipe: MembroEquipe[];
  clientes: Cliente[];
  estoque: ItemEstoque[];
  ordens: OrdemServico[];
  orcamentos: OrcamentoRapido[];
  vendas: Venda[];
  sessoesCaixa: SessaoCaixaTurno[];
  movimentacoesCaixa: MovimentacaoCaixa[];
  despesas: DespesaOperacional[];
  logsAuditoria: LogAuditoria[];
}): Promise<BackupAssistencia> {
  const imagens = await carregarTodasImagensIndexedDB();
  return {
    versao: 1,
    app: 'assistencia-tecnica-local',
    exportadoEm: new Date().toISOString(),
    dados: {
      ...estado,
      imagens,
    },
  };
}

export function validarEstruturaBackup(raw: unknown): raw is BackupAssistencia {
  if (!raw || typeof raw !== 'object') return false;
  const obj = raw as Partial<BackupAssistencia>;
  if (obj.app !== 'assistencia-tecnica-local' || !obj.dados || typeof obj.dados !== 'object') {
    return false;
  }
  const d = obj.dados as Partial<BackupAssistencia['dados']>;
  return (
    Boolean(d.config && typeof d.config === 'object') &&
    Array.isArray(d.equipe) &&
    Array.isArray(d.clientes) &&
    Array.isArray(d.estoque) &&
    Array.isArray(d.ordens) &&
    Array.isArray(d.vendas)
  );
}

export async function restaurarBackupCompleto(backup: BackupAssistencia): Promise<EstadoInicialBanco> {
  const d = backup.dados;
  await limparTodasImagensIndexedDB();
  if (d.imagens) {
    await importarImagensEmLoteIndexedDB(d.imagens);
  }

  const configFinal = { ...criarConfigPadrao(), ...d.config };
  const equipeFinal = d.equipe.length > 0 ? d.equipe : criarEquipePadrao();
  const orcamentosFinal = Array.isArray(d.orcamentos) ? d.orcamentos : [];
  const sessoesFinal = Array.isArray(d.sessoesCaixa) ? d.sessoesCaixa : [];
  const movsFinal = Array.isArray(d.movimentacoesCaixa) ? d.movimentacoesCaixa : [];
  const despesasFinal = Array.isArray(d.despesas) ? d.despesas : [];
  const logsFinal = Array.isArray(d.logsAuditoria) ? d.logsAuditoria : [];

  salvarJsonStorage(CHAVES_BANCO_LOCAL.CONFIG, configFinal);
  salvarJsonStorage(CHAVES_BANCO_LOCAL.EQUIPE, equipeFinal);
  salvarJsonStorage(CHAVES_BANCO_LOCAL.CLIENTES, d.clientes);
  salvarJsonStorage(CHAVES_BANCO_LOCAL.ESTOQUE, d.estoque);
  salvarJsonStorage(CHAVES_BANCO_LOCAL.ORDENS, d.ordens);
  salvarJsonStorage(CHAVES_BANCO_LOCAL.ORCAMENTOS, orcamentosFinal);
  salvarJsonStorage(CHAVES_BANCO_LOCAL.VENDAS, d.vendas);
  salvarJsonStorage(CHAVES_BANCO_LOCAL.SESSOES_CAIXA, sessoesFinal);
  salvarJsonStorage(CHAVES_BANCO_LOCAL.MOVIMENTACOES_CAIXA, movsFinal);
  salvarJsonStorage(CHAVES_BANCO_LOCAL.DESPESAS, despesasFinal);
  salvarJsonStorage(CHAVES_BANCO_LOCAL.LOGS, logsFinal);
  salvarJsonStorage(CHAVES_BANCO_LOCAL.INICIALIZADO, true);
  salvarJsonStorage(CHAVES_BANCO_LOCAL.FOTOS_PADRAO_APLICADAS, true);
  salvarJsonStorage(CHAVES_BANCO_LOCAL.FOTOS_PADRAO_V2_APLICADAS, true);
  salvarJsonStorage(CHAVES_BANCO_LOCAL.CATALOGO_EXPANDIDO_V2_APLICADO, true);
  salvarJsonStorage(CHAVES_BANCO_LOCAL.CATALOGO_EXPANDIDO_V3_APLICADO, true);

  return {
    config: configFinal,
    equipe: equipeFinal,
    clientes: d.clientes,
    estoque: d.estoque,
    ordens: d.ordens,
    orcamentos: orcamentosFinal,
    vendas: d.vendas,
    sessoesCaixa: sessoesFinal,
    movimentacoesCaixa: movsFinal,
    despesas: despesasFinal,
    logsAuditoria: logsFinal,
  };
}

export async function limparParaUsoLimpo(configAtual: ConfigAssistencia, equipeAtual: MembroEquipe[]): Promise<EstadoInicialBanco> {
  limparTodoStorageAssistencia();
  await limparTodasImagensIndexedDB();

  const configLimpa: ConfigAssistencia = {
    ...configAtual,
    proximoNumeroOs: 1,
    proximoNumeroVenda: 1,
    proximoNumeroOrcamento: 1,
  };
  const equipeLimpa = equipeAtual.length > 0 ? equipeAtual : criarEquipePadrao();

  salvarJsonStorage(CHAVES_BANCO_LOCAL.CONFIG, configLimpa);
  salvarJsonStorage(CHAVES_BANCO_LOCAL.EQUIPE, equipeLimpa);
  salvarJsonStorage(CHAVES_BANCO_LOCAL.CLIENTES, []);
  salvarJsonStorage(CHAVES_BANCO_LOCAL.ESTOQUE, []);
  salvarJsonStorage(CHAVES_BANCO_LOCAL.ORDENS, []);
  salvarJsonStorage(CHAVES_BANCO_LOCAL.ORCAMENTOS, []);
  salvarJsonStorage(CHAVES_BANCO_LOCAL.VENDAS, []);
  salvarJsonStorage(CHAVES_BANCO_LOCAL.SESSOES_CAIXA, []);
  salvarJsonStorage(CHAVES_BANCO_LOCAL.MOVIMENTACOES_CAIXA, []);
  salvarJsonStorage(CHAVES_BANCO_LOCAL.DESPESAS, []);
  salvarJsonStorage(CHAVES_BANCO_LOCAL.LOGS, []);
  salvarJsonStorage(CHAVES_BANCO_LOCAL.INICIALIZADO, true);
  salvarJsonStorage(CHAVES_BANCO_LOCAL.FOTOS_PADRAO_APLICADAS, true);
  salvarJsonStorage(CHAVES_BANCO_LOCAL.FOTOS_PADRAO_V2_APLICADAS, true);
  salvarJsonStorage(CHAVES_BANCO_LOCAL.CATALOGO_EXPANDIDO_V2_APLICADO, true);
  salvarJsonStorage(CHAVES_BANCO_LOCAL.CATALOGO_EXPANDIDO_V3_APLICADO, true);

  return {
    config: configLimpa,
    equipe: equipeLimpa,
    clientes: [],
    estoque: [],
    ordens: [],
    orcamentos: [],
    vendas: [],
    sessoesCaixa: [],
    movimentacoesCaixa: [],
    despesas: [],
    logsAuditoria: [],
  };
}
