export type Priority = 1 | 2 | 3 | 4; // 1 = dringend, 4 = irgendwann

export type Todo = {
  id: string;
  title: string;
  notes: string;
  priority: Priority;
  groupId: string | null;
  categoryIds: string[];
  done: boolean;
  createdAt: number;
  // KI-Ergebnis: OSM-Tags von Orten, an denen das Todo erledigt werden kann ("shop=supermarket").
  // [] = nicht ortsgebunden. Fehlt/veraltet = noch nicht gescannt.
  places?: string[];
  placesFor?: string; // Text, für den `places` berechnet wurde
};

export type ProviderId = 'anthropic' | 'gemini' | 'groq' | 'openrouter' | 'custom';

export type Group = { id: string; name: string };
export type Category = { id: string; name: string; color: string };

export type Data = {
  todos: Todo[];
  groups: Group[];
  categories: Category[];
  locationEnabled: boolean;
  ai: { provider: ProviderId; model: string; baseUrl: string } | null; // null = KI aus
};
