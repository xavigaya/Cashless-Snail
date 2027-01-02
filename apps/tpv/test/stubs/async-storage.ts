/** Emmagatzematge del dispositiu, en memòria. */
export const data = new Map<string, string>();

/** Per simular que el dispositiu no pot llegir o escriure. */
export const broken = { read: false, write: false };

export default {
  getItem: async (key: string) => {
    if (broken.read) throw new Error('lectura fallida');
    return data.get(key) ?? null;
  },
  setItem: async (key: string, value: string) => {
    if (broken.write) throw new Error('escriptura fallida');
    data.set(key, value);
  },
  removeItem: async (key: string) => void data.delete(key),
  multiRemove: async (keys: string[]) => keys.forEach((k) => data.delete(k)),
};
