/**
 * Armazenamento local em IndexedDB exclusivo para fotos de peças e aparelhos de OS.
 * Sem expiração automática (TTL) para nunca apagar registros locais da assistência.
 */
import { calcularTamanhoImagemKB } from './imageCompressor';

const DB_NAME = 'assistencia_tec_midia_db';
const DB_VERSION = 1;
const STORE_NAME = 'midias';

const cacheImagensMemoria = new Map<string, string>();
const listenersCache = new Set<() => void>();

function notificarListeners() {
  listenersCache.forEach((fn) => {
    try {
      fn();
    } catch {
      // ignora
    }
  });
}

function abrirBanco(): Promise<IDBDatabase | null> {
  if (typeof window === 'undefined' || !('indexedDB' in window)) {
    return Promise.resolve(null);
  }
  return new Promise((resolve) => {
    try {
      const req = window.indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME, { keyPath: 'id' });
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

export function obterFotoCache(id?: string): string | undefined {
  if (!id) return undefined;
  return cacheImagensMemoria.get(String(id).trim());
}

export function obterEstatisticasImagensCache(): { totalFotos: number; totalKB: number } {
  let totalKB = 0;
  cacheImagensMemoria.forEach((v) => {
    totalKB += calcularTamanhoImagemKB(v);
  });
  return {
    totalFotos: cacheImagensMemoria.size,
    totalKB: Math.round(totalKB * 10) / 10,
  };
}

export function subscreverCacheImagens(callback: () => void): () => void {
  listenersCache.add(callback);
  return () => {
    listenersCache.delete(callback);
  };
}

export async function carregarTodasImagensIndexedDB(): Promise<Record<string, string>> {
  const db = await abrirBanco();
  const mapa: Record<string, string> = {};
  if (!db) {
    cacheImagensMemoria.forEach((v, k) => {
      mapa[k] = v;
    });
    return mapa;
  }

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.getAll();
      req.onsuccess = () => {
        const lista = Array.isArray(req.result) ? req.result : [];
        for (const row of lista) {
          if (row?.id && row?.dataUrl) {
            cacheImagensMemoria.set(String(row.id), String(row.dataUrl));
            mapa[String(row.id)] = String(row.dataUrl);
          }
        }
        notificarListeners();
        resolve(mapa);
      };
      req.onerror = () => resolve(mapa);
    } catch {
      resolve(mapa);
    }
  });
}

export async function salvarImagemIndexedDB(id: string, dataUrl: string): Promise<void> {
  const chave = String(id || '').trim();
  if (!chave || !dataUrl) return;
  cacheImagensMemoria.set(chave, dataUrl);
  notificarListeners();

  const db = await abrirBanco();
  if (!db) return;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      store.put({ id: chave, dataUrl, atualizadoEm: Date.now() });
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function removerImagemIndexedDB(id: string): Promise<void> {
  const chave = String(id || '').trim();
  if (!chave) return;
  cacheImagensMemoria.delete(chave);
  notificarListeners();

  const db = await abrirBanco();
  if (!db) return;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).delete(chave);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}

export async function importarImagensEmLoteIndexedDB(mapa?: Record<string, string>): Promise<void> {
  if (!mapa || typeof mapa !== 'object') return;
  const entradas = Object.entries(mapa);
  for (const [id, dataUrl] of entradas) {
    if (id && typeof dataUrl === 'string' && dataUrl.startsWith('data:image/')) {
      await salvarImagemIndexedDB(id, dataUrl);
    }
  }
}

export async function limparTodasImagensIndexedDB(): Promise<void> {
  cacheImagensMemoria.clear();
  notificarListeners();

  const db = await abrirBanco();
  if (!db) return;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      tx.objectStore(STORE_NAME).clear();
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
    } catch {
      resolve();
    }
  });
}
