export type ModoConfirmacaoDisplayPix = 'manual' | 'mercadopago';
export type StatusDisplayPix = 'livre' | 'aguardando_pix' | 'pago';

export interface ConfigDisplayPix {
  lojaId: string;
  ativo: boolean;
  nomeExibicao: string;
  displayToken: string;
  modoConfirmacao: ModoConfirmacaoDisplayPix;
  finalizarAutoMercadoPago: boolean;
  mercadopagoConfigurado: boolean;
  mercadopagoTokenMascarado?: string;
  webhookUrl?: string;
  atualizadoEm?: number;
}

export interface EstadoDisplayPix {
  status: StatusDisplayPix;
  valor: number;
  loja: string;
  payload: string;
  txid?: string;
  modo?: string;
  rev?: number;
}

export type ComandoDisplayUsb =
  | {
      cmd: 'pix';
      valor: number;
      payload: string;
      loja?: string;
      txid?: string;
    }
  | {
      cmd: 'pago';
      valor: number;
      loja?: string;
    }
  | {
      cmd: 'livre';
      loja?: string;
    }
  | {
      cmd: 'config';
      ssid: string;
      senha: string;
      api: string;
      token: string;
      loja?: string;
    }
  | {
      cmd: 'ping';
    };

/**
 * Serializa comandos JSON (uma linha por mensagem, terminada em `\n`)
 * para comunicação com o ESP32 CYD via Serial USB a 115200 baud.
 */
export function serializarComandoDisplayUsb(comando: ComandoDisplayUsb): string {
  switch (comando.cmd) {
    case 'pix':
      return `${JSON.stringify({
        cmd: 'pix',
        valor: Number((Number(comando.valor) || 0).toFixed(2)),
        payload: String(comando.payload || '').trim().slice(0, 600),
        loja: String(comando.loja || '').trim().slice(0, 60),
        txid: String(comando.txid || '***').trim().slice(0, 40),
      })}\n`;
    case 'pago':
      return `${JSON.stringify({
        cmd: 'pago',
        valor: Number((Number(comando.valor) || 0).toFixed(2)),
        loja: String(comando.loja || '').trim().slice(0, 60),
      })}\n`;
    case 'livre':
      return `${JSON.stringify({
        cmd: 'livre',
        loja: String(comando.loja || '').trim().slice(0, 60),
      })}\n`;
    case 'config':
      return `${JSON.stringify({
        cmd: 'config',
        ssid: String(comando.ssid || '').trim().slice(0, 64),
        senha: String(comando.senha || '').slice(0, 64),
        api: String(comando.api || '').trim().slice(0, 240),
        token: String(comando.token || '').trim().slice(0, 100),
        loja: String(comando.loja || '').trim().slice(0, 60),
      })}\n`;
    case 'ping':
      return `${JSON.stringify({ cmd: 'ping' })}\n`;
  }
}
