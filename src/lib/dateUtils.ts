/**
 * Datas no fuso horário LOCAL do aparelho (YYYY-MM-DD), evitando avanço de dia às 21h UTC-3.
 */
export function obterDataLocalISO(data: Date = new Date()): string {
  const dataValida =
    data instanceof Date && !Number.isNaN(data.getTime()) ? data : new Date();
  const ano = dataValida.getFullYear();
  const mes = String(dataValida.getMonth() + 1).padStart(2, '0');
  const dia = String(dataValida.getDate()).padStart(2, '0');
  return `${ano}-${mes}-${dia}`;
}

export function obterHoraLocalHHMM(data: Date = new Date()): string {
  const d = data instanceof Date && !Number.isNaN(data.getTime()) ? data : new Date();
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

export function obterDataHoraBr(data: Date = new Date()): string {
  const d = data instanceof Date && !Number.isNaN(data.getTime()) ? data : new Date();
  return d.toLocaleString('pt-BR', {
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

export function formatarDataIsoParaBr(dataIso?: string): string {
  if (!dataIso) return '';
  if (/^\d{4}-\d{2}-\d{2}$/.test(dataIso)) {
    return dataIso.split('-').reverse().join('/');
  }
  return dataIso;
}

export function adicionarDiasIso(dataIso: string, dias: number): string {
  const partes = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dataIso);
  const base = partes
    ? new Date(Number(partes[1]), Number(partes[2]) - 1, Number(partes[3]))
    : new Date();
  base.setDate(base.getDate() + Math.round(Number(dias) || 0));
  return obterDataLocalISO(base);
}
