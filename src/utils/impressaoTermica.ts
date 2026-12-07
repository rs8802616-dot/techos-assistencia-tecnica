function esc(v: unknown): string {
  return String(v ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Imprime cupom térmico (80mm ou 58mm) em iframe isolado.
 */
export function imprimirCupomTermico(
  elementoOuId: HTMLElement | string,
  larguraBobina: '80mm' | '58mm' = '80mm',
  titulo = 'Cupom'
): void {
  const el: HTMLElement | null =
    typeof elementoOuId === 'string' ? document.getElementById(elementoOuId) : elementoOuId;

  if (!el) {
    window.print();
    return;
  }

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = 'none';
  iframe.style.visibility = 'hidden';
  iframe.style.zIndex = '-99999';
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document || iframe.contentDocument;
  if (!doc) {
    iframe.remove();
    window.print();
    return;
  }

  const larguraPage = larguraBobina === '58mm' ? '58mm' : '80mm';
  const tamanhoFonte = larguraBobina === '58mm' ? '10px' : '11.5px';

  doc.open();
  doc.write(`<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <title>${esc(titulo)}</title>
  <style>
    @page { size: ${larguraPage} auto; margin: 0mm !important; }
    * { box-sizing: border-box; margin: 0; padding: 0; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    html, body {
      width: ${larguraPage}; max-width: ${larguraPage}; margin: 0 auto !important;
      padding: 1.5mm 1.5mm 4mm 1.5mm !important;
      background: #fff !important; color: #000 !important;
      font-family: 'Courier New', Courier, monospace !important;
      font-size: ${tamanhoFonte} !important; line-height: 1.25 !important;
    }
    .cupom-divisor { border-bottom: 1px dashed #000 !important; height: 1px !important; margin: 4px 0 !important; }
    table { width: 100% !important; border-collapse: collapse !important; font-size: inherit !important; }
    th, td { padding: 2px 0 !important; color: #000 !important; }
    .no-print, button { display: none !important; }
  </style>
</head>
<body>
  <div>${el.innerHTML}</div>
</body>
</html>`);
  doc.close();

  setTimeout(() => {
    const limpar = () => {
      try {
        iframe.remove();
      } catch {
        // ignora
      }
    };
    try {
      if (iframe.contentWindow) {
        iframe.contentWindow.onafterprint = limpar;
        iframe.contentWindow.focus();
        iframe.contentWindow.print();
      }
    } catch {
      window.print();
    } finally {
      setTimeout(limpar, 12000);
    }
  }, 150);
}

/**
 * Imprime documento A4 completo (ex.: Ordem de Serviço em 2 vias) em iframe isolado.
 */
export function imprimirDocumentoA4(elementoOuId: HTMLElement | string, titulo = 'Ordem de Serviço'): void {
  const el: HTMLElement | null =
    typeof elementoOuId === 'string' ? document.getElementById(elementoOuId) : elementoOuId;

  if (!el) {
    window.print();
    return;
  }

  const iframe = document.createElement('iframe');
  iframe.style.position = 'fixed';
  iframe.style.right = '0';
  iframe.style.bottom = '0';
  iframe.style.width = '0';
  iframe.style.height = '0';
  iframe.style.border = 'none';
  iframe.style.visibility = 'hidden';
  iframe.style.zIndex = '-99999';
  document.body.appendChild(iframe);

  const doc = iframe.contentWindow?.document || iframe.contentDocument;
  if (!doc) {
    iframe.remove();
    window.print();
    return;
  }

  doc.open();
  doc.write(`<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="utf-8">
  <title>${esc(titulo)}</title>
  <style>
    @page { size: A4 portrait; margin: 10mm; }
    * { box-sizing: border-box; -webkit-print-color-adjust: exact !important; print-color-adjust: exact !important; }
    body { font-family: Arial, Helvetica, sans-serif; color: #0f172a; background: #fff; font-size: 11px; line-height: 1.35; margin: 0; }
    table { width: 100%; border-collapse: collapse; }
    th, td { border: 1px solid #cbd5e1; padding: 4px 6px; text-align: left; }
    th { background: #f1f5f9; font-weight: 700; }
    .via-corte { border-top: 1.5px dashed #64748b; margin: 12px 0; padding-top: 2px; text-align: center; font-size: 9px; color: #64748b; }
    .page-break-inside-avoid { page-break-inside: avoid; break-inside: avoid; }
    .no-print, button { display: none !important; }
  </style>
</head>
<body>
  ${el.innerHTML}
</body>
</html>`);
  doc.close();

  setTimeout(() => {
    const limpar = () => {
      try {
        iframe.remove();
      } catch {
        // ignora
      }
    };
    try {
      if (iframe.contentWindow) {
        iframe.contentWindow.onafterprint = limpar;
        iframe.contentWindow.focus();
        iframe.contentWindow.print();
      }
    } catch {
      window.print();
    } finally {
      setTimeout(limpar, 12000);
    }
  }, 180);
}
