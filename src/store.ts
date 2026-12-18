import AsyncStorage from '@react-native-async-storage/async-storage';
import * as SecureStore from 'expo-secure-store';
import type { Data, Todo } from './types';

const KEY = 'todoplus:data';

export const emptyData = (): Data => ({ todos: [], groups: [], categories: [], locationEnabled: false });

// shortcut: ganze Daten als ein JSON-Blob; bei vielen tausend Todos auf expo-sqlite umstellen.
export async function loadData(): Promise<Data> {
  const raw = await AsyncStorage.getItem(KEY);
  return raw ? { ...emptyData(), ...JSON.parse(raw) } : emptyData();
}

export async function saveData(data: Data): Promise<void> {
  await AsyncStorage.setItem(KEY, JSON.stringify(data));
}

// Nur KI-Felder per id zurückschreiben, damit parallele Änderungen aus der UI nicht verloren gehen.
export async function mergePlaces(updates: Pick<Todo, 'id' | 'places' | 'placesFor'>[]): Promise<Data> {
  const data = await loadData();
  const byId = new Map(updates.map((u) => [u.id, u]));
  data.todos = data.todos.map((t) => {
    const u = byId.get(t.id);
    return u && u.placesFor === aiText(t) ? { ...t, places: u.places, placesFor: u.placesFor } : t;
  });
  await saveData(data);
  return data;
}

export const aiText = (t: Pick<Todo, 'title' | 'notes'>) => `${t.title}\n${t.notes}`.trim();
export const needsScan = (t: Todo) => !t.done && t.placesFor !== aiText(t);

// AFTER_FIRST_UNLOCK: der Hintergrund-Task muss den Key auch bei gesperrtem Gerät lesen können.
const secure = { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK };
export const getApiKey = () => SecureStore.getItemAsync('anthropic-key', secure);
export const setApiKey = (key: string) =>
  key ? SecureStore.setItemAsync('anthropic-key', key, secure) : SecureStore.deleteItemAsync('anthropic-key', secure);

export const getJSON = async <T,>(key: string, fallback: T): Promise<T> => {
  const raw = await AsyncStorage.getItem(key);
  return raw ? JSON.parse(raw) : fallback;
};
export const setJSON = (key: string, value: unknown) => AsyncStorage.setItem(key, JSON.stringify(value));
