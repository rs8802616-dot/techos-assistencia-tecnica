/**
 * Wrapper seguro para localStorage com prefixo exclusivo da Assistência Técnica.
 * Isolado 100% de outros projetos no mesmo navegador.
 */

const PREFIXO_LOCAL = 'assistencia_tec_v1_';

function normalizarChave(key: string): string {
  return key.startsWith(PREFIXO_LOCAL) ? key : `${PREFIXO_LOCAL}${key}`;
}

export function lerJsonStorage<T>(key: string, fallback: T): T {
  if (typeof window === 'undefined' || !window.localStorage) return fallback;
  try {
    const raw = window.localStorage.getItem(normalizarChave(key));
    if (!raw) return fallback;
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

export function salvarJsonStorage<T>(key: string, valor: T): { ok: boolean; erro?: string } {
  if (typeof window === 'undefined' || !window.localStorage) {
    return { ok: false, erro: 'localStorage indisponível.' };
  }
  const chaveFinal = normalizarChave(key);
  try {
    window.localStorage.setItem(chaveFinal, JSON.stringify(valor));
    return { ok: true };
  } catch {
    // Tenta remover logs antigos caso chegue perto da cota do navegador
    try {
      const logs = lerJsonStorage<unknown[]>('logs_auditoria', []);
      if (Array.isArray(logs) && logs.length > 50) {
        window.localStorage.setItem(
          normalizarChave('logs_auditoria'),
          JSON.stringify(logs.slice(0, 50))
        );
        window.localStorage.setItem(chaveFinal, JSON.stringify(valor));
        return { ok: true };
      }
    } catch {
      // ignora
    }
    return {
      ok: false,
      erro: `Armazenamento local cheio ao salvar "${chaveFinal}". Exporte um backup em Configurações.`,
    };
  }
}

export function removerChaveStorage(key: string): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    window.localStorage.removeItem(normalizarChave(key));
  } catch {
    // ignora
  }
}

export function safeLocalStorageSet(key: string, value: string): boolean {
  if (typeof window === 'undefined' || !window.localStorage) return false;
  try {
    window.localStorage.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export function limparTodoStorageAssistencia(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  try {
    const remover: string[] = [];
    for (let i = 0; i < window.localStorage.length; i++) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith(PREFIXO_LOCAL)) {
        remover.push(k);
      }
    }
    remover.forEach((k) => window.localStorage.removeItem(k));
  } catch {
    // ignora
  }
}
