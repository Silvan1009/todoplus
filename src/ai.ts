import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import { isValidTag } from './geo';
import { aiText, getApiKey } from './store';
import { Result, SYSTEM, parseResult } from './providers';
import type { Data, Todo } from './types';

// Ein Request für alle ungescannten Todos. Ergebnis wird pro Todo gecacht (placesFor),
// daher fragt die App die KI nur bei neuen oder geänderten Todos.
export async function classifyTodos(todos: Todo[], ai: Data['ai']): Promise<Pick<Todo, 'id' | 'places' | 'placesFor'>[]> {
  if (!ai || todos.length === 0) return [];
  const apiKey = await getApiKey(ai.provider);
  const content = JSON.stringify(todos.map((t) => ({ id: t.id, text: aiText(t) })));
  let parsed: ReturnType<typeof parseResult>;

  if (ai.provider === 'anthropic') {
    if (!apiKey) return [];
    // shortcut: API-Key liegt auf dem Gerät (nur für private Nutzung); für Verteilung über eigenes Backend proxyen.
    const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true, timeout: 30_000 });
    const response = await client.beta.messages.parse({
      model: ai.model,
      max_tokens: 4096,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default',
      output_config: { effort: 'low', format: betaZodOutputFormat(Result) },
      system: SYSTEM,
      messages: [{ role: 'user', content }],
    });
    if (response.stop_reason === 'refusal') return [];
    parsed = response.parsed_output;
  } else {
    // Alle anderen: OpenAI-kompatible Chat-API per fetch.
    if (!ai.baseUrl || !ai.model) throw new Error('Basis-URL und Modell eintragen');
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 30_000);
    try {
      const res = await fetch(`${ai.baseUrl.replace(/\/+$/, '')}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(apiKey ? { Authorization: `Bearer ${apiKey}` } : {}) },
        body: JSON.stringify({
          model: ai.model,
          messages: [{ role: 'system', content: SYSTEM }, { role: 'user', content }],
          response_format: { type: 'json_object' },
        }),
        signal: ctl.signal,
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 200)}`);
      parsed = parseResult((await res.json()).choices?.[0]?.message?.content ?? '');
    } finally {
      clearTimeout(timer);
    }
  }
  if (!parsed) return [];

  const byId = new Map(todos.map((t) => [t.id, t]));
  return parsed.todos
    .filter((r) => byId.has(r.id))
    .map((r) => ({
      id: r.id,
      places: r.places.filter(isValidTag).slice(0, 4),
      placesFor: aiText(byId.get(r.id)!),
    }));
}
