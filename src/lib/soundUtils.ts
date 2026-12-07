// Sintetizador procedural de áudio via Web Audio API (100% offline, sem arquivos externos)

let audioCtx: AudioContext | null = null;

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const AudioContextClass =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (AudioContextClass) {
      audioCtx = new AudioContextClass();
    }
  }
  if (audioCtx && audioCtx.state === 'suspended') {
    audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

export function tocarBeep(ativo = true) {
  if (!ativo) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(1750, ctx.currentTime);
    gain.gain.setValueAtTime(0.16, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.08);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.08);
  } catch {
    // ignora
  }
}

export function tocarSomSucesso(ativo = true) {
  if (!ativo) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notas = [
      { freq: 523.25, inicio: 0, dur: 0.12 },
      { freq: 659.25, inicio: 0.1, dur: 0.15 },
      { freq: 783.99, inicio: 0.2, dur: 0.24 },
    ];
    for (const n of notas) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(n.freq, now + n.inicio);
      gain.gain.setValueAtTime(0.18, now + n.inicio);
      gain.gain.exponentialRampToValueAtTime(0.001, now + n.inicio + n.dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + n.inicio);
      osc.stop(now + n.inicio + n.dur);
    }
  } catch {
    // ignora
  }
}

export function tocarSomAlerta(ativo = true) {
  if (!ativo) return;
  try {
    const ctx = getAudioContext();
    if (!ctx) return;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(320, now);
    osc.frequency.setValueAtTime(240, now + 0.1);
    gain.gain.setValueAtTime(0.14, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + 0.22);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + 0.22);
  } catch {
    // ignora
  }
}
