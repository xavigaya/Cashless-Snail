/** Magatzem segur del dispositiu, en memòria. És independent d'AsyncStorage. */
export const secureData = new Map<string, string>();

/** Per simular que no es pot llegir o escriure. */
export const brokenSecure = { read: false, write: false };

export const getItemAsync = async (key: string) => {
  if (brokenSecure.read) throw new Error('lectura fallida');
  return secureData.get(key) ?? null;
};
export const setItemAsync = async (key: string, value: string) => {
  if (brokenSecure.write) throw new Error('escriptura fallida');
  secureData.set(key, value);
};
export const deleteItemAsync = async (key: string) => void secureData.delete(key);
