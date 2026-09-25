export interface StorageAdapter {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
  /**
   * Opcional: notifica cuando el valor de una key cambió desde otra instancia
   * (ej: otra pestaña del navegador). React Native no lo implementa.
   */
  subscribe?(key: string, listener: () => void): () => void;
}

export function createWebStorage(): StorageAdapter {
  return {
    getItem: (key) => {
      try {
        return localStorage.getItem(key);
      } catch {
        return null;
      }
    },
    setItem: (key, value) => {
      try {
        localStorage.setItem(key, value);
      } catch {
        // Si el storage está lleno o bloqueado, la sesión sigue en memoria.
      }
    },
    removeItem: (key) => {
      try {
        localStorage.removeItem(key);
      } catch {
        // Ignorar: no podemos hacer nada por el usuario en este punto.
      }
    },
    subscribe: (key, listener) => {
      const handler = (event: StorageEvent) => {
        if (event.key === key) {
          listener();
        }
      };
      window.addEventListener('storage', handler);
      return () => window.removeEventListener('storage', handler);
    },
  };
}

export function createMemoryStorage(): StorageAdapter {
  const map = new Map<string, string>();
  return {
    getItem: (key) => map.get(key) ?? null,
    setItem: (key, value) => {
      map.set(key, value);
    },
    removeItem: (key) => {
      map.delete(key);
    },
  };
}