import { deleteItemAsync, getItemAsync, setItemAsync } from 'expo-secure-store';

export const secrets = {
  get: (key: string) => getItemAsync(key),
  set: (key: string, value: string) => setItemAsync(key, value),
  remove: (key: string) => deleteItemAsync(key),
};
