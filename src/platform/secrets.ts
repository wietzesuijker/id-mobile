import { deleteItemAsync, getItemAsync, setItemAsync } from 'expo-secure-store';

export const secrets = {
  // Android throws when its keys were reset, for example after a restore. That is a sign-out, not a fault.
  get: (key: string) => getItemAsync(key).catch(() => null),
  set: (key: string, value: string) => setItemAsync(key, value),
  remove: (key: string) => deleteItemAsync(key),
};
