import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { z } from 'zod';
import { isValidTag } from './geo';
import { aiText, getApiKey } from './store';
import type { Todo } from './types';

const Result = z.object({
  todos: z.array(z.object({ id: z.string(), places: z.array(z.string()) })),
});

const SYSTEM = `Du ordnest Todos Orten zu, an denen man sie unterwegs erledigen kann.
Gib für jedes Todo die passenden OpenStreetMap-Tags als "key=value" zurück, z.B.
"Milch kaufen" -> ["shop=supermarket","shop=convenience"], "Rezept einlösen" -> ["amenity=pharmacy"],
"Paket abgeben" -> ["amenity=post_office","amenity=parcel_locker"], "Schrauben" -> ["shop=hardware","shop=doityourself"],
"Geld abheben" -> ["amenity=atm","amenity=bank"], "Tanken" -> ["amenity=fuel"].
Nur gängige OSM-Tags, höchstens 4 pro Todo. Ist ein Todo nicht an einen Ortstyp gebunden
(z.B. "Mama anrufen", "Steuererklärung"), gib [] zurück.`;

// Ein Request für alle ungescannten Todos. Ergebnis wird pro Todo gecacht (placesFor),
// daher fragt die App die KI nur bei neuen oder geänderten Todos.
export async function classifyTodos(todos: Todo[]): Promise<Pick<Todo, 'id' | 'places' | 'placesFor'>[]> {
  const apiKey = await getApiKey();
  if (!apiKey || todos.length === 0) return [];

  // shortcut: API-Key liegt auf dem Gerät (nur für private Nutzung); für Verteilung über eigenes Backend proxyen.
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true, timeout: 30_000 });
  const response = await client.beta.messages.parse({
    model: 'claude-opus-5-5',
    max_tokens: 4096,
    betas: ['server-side-fallback-2026-07-01'],
    fallbacks: 'default',
    output_config: { effort: 'low', format: betaZodOutputFormat(Result) },
    system: SYSTEM,
    messages: [
      { role: 'user', content: JSON.stringify(todos.map((t) => ({ id: t.id, text: aiText(t) }))) },
    ],
  });
  if (response.stop_reason === 'refusal' || !response.parsed_output) return [];

  const byId = new Map(todos.map((t) => [t.id, t]));
  return response.parsed_output.todos
    .filter((r) => byId.has(r.id))
    .map((r) => ({
      id: r.id,
      places: r.places.filter(isValidTag).slice(0, 4),
      placesFor: aiText(byId.get(r.id)!),
    }));
}
