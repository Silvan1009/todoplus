import { z } from 'zod';
import type { ProviderId } from './types.ts';

// Reine Logik ohne React-Native/Expo-Imports, damit sie unter `node --test` läuft.
export const PRESETS: Record<ProviderId, { label: string; baseUrl: string; model: string; hint: string }> = {
  gemini: {
    label: 'Google Gemini (kostenlos)',
    baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai',
    model: 'gemini-2.5-flash',
    hint: 'Gratis-Key: aistudio.google.com',
  },
  groq: {
    label: 'Groq (kostenlos)',
    baseUrl: 'https://api.groq.com/openai/v1',
    model: 'llama-3.3-70b-versatile',
    hint: 'Gratis-Key: console.groq.com',
  },
  openrouter: {
    label: 'OpenRouter',
    baseUrl: 'https://openrouter.ai/api/v1',
    model: 'meta-llama/llama-3.3-70b-instruct:free',
    hint: 'Key: openrouter.ai/keys (Modelle mit „:free“ kosten nichts)',
  },
  custom: {
    label: 'Eigene (OpenAI-kompatibel)',
    baseUrl: '',
    model: '',
    hint: 'Jeder OpenAI-kompatible Dienst (OpenAI, Mistral, Ollama …). Key ist bei Ollama optional.',
  },
  anthropic: { label: 'Claude (Anthropic)', baseUrl: '', model: 'claude-opus-5-5', hint: 'Key: console.anthropic.com (bezahlt)' },
};

export const Result = z.object({
  todos: z.array(z.object({ id: z.string(), places: z.array(z.string()) })),
});

export const SYSTEM = `Du ordnest Todos Orten zu, an denen man sie unterwegs erledigen kann.
Gib für jedes Todo die passenden OpenStreetMap-Tags als "key=value" zurück, z.B.
"Milch kaufen" -> ["shop=supermarket","shop=convenience"], "Rezept einlösen" -> ["amenity=pharmacy"],
"Paket abgeben" -> ["amenity=post_office","amenity=parcel_locker"], "Schrauben" -> ["shop=hardware","shop=doityourself"],
"Geld abheben" -> ["amenity=atm","amenity=bank"], "Tanken" -> ["amenity=fuel"].
Nur gängige OSM-Tags, höchstens 4 pro Todo. Ist ein Todo nicht an einen Ortstyp gebunden
(z.B. "Mama anrufen", "Steuererklärung"), gib [] zurück.
Antworte ausschließlich mit JSON der Form {"todos":[{"id":"...","places":["key=value"]}]}.`;

// Antwort eines OpenAI-kompatiblen Dienstes: ```json-Zäune und Text drumherum abschneiden.
export function parseResult(text: string): z.infer<typeof Result> | null {
  const a = text.indexOf('{');
  const b = text.lastIndexOf('}');
  if (a < 0 || b < a) return null;
  try {
    const r = Result.safeParse(JSON.parse(text.slice(a, b + 1)));
    return r.success ? r.data : null;
  } catch {
    return null;
  }
}
