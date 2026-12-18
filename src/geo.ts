// Reine Logik ohne React-Native-Imports: testbar mit `npm test`.

export type Fix = { lat: number; lon: number; t: number; speed?: number | null };
export type Place = { id: string; name: string; lat: number; lon: number; tags: Record<string, string> };

export function distanceM(a: { lat: number; lon: number }, b: { lat: number; lon: number }): number {
  const R = 6371000;
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export const MIN_MOVE_M = 400;
export const MIN_INTERVAL_MS = 10 * 60 * 1000;

// Scan nur, wenn man sich seit dem letzten Scan wirklich bewegt hat und genug Zeit vergangen ist.
export function shouldScan(last: Fix | null, now: Fix): boolean {
  if (!last) return true;
  return now.t - last.t >= MIN_INTERVAL_MS && distanceM(last, now) >= MIN_MOVE_M;
}

// Zu Fuß kleiner Umkreis, im Auto/ÖPNV größer.
export function radiusFor(speed: number | null | undefined): number {
  return speed != null && speed > 5 ? 1500 : 600;
}

// Nur "key=value" mit harmlosen Zeichen: KI-Ausgabe landet in einer Overpass-Query.
const TAG_RE = /^[a-z_:]+=[a-z0-9_:;-]+$/;
export const isValidTag = (tag: string) => TAG_RE.test(tag);

export function overpassQuery(tags: string[], lat: number, lon: number, radius: number): string {
  const parts = [...new Set(tags.filter(isValidTag))].map((tag) => {
    const [k, v] = tag.split('=');
    return `nwr["${k}"="${v}"](around:${Math.round(radius)},${lat.toFixed(5)},${lon.toFixed(5)});`;
  });
  return `[out:json][timeout:15];(${parts.join('')});out center 100;`;
}

export function parseOverpass(json: any): Place[] {
  return (json?.elements ?? [])
    .map((e: any) => ({
      id: `${e.type}/${e.id}`,
      name: e.tags?.name ?? e.tags?.brand ?? '',
      lat: e.lat ?? e.center?.lat,
      lon: e.lon ?? e.center?.lon,
      tags: e.tags ?? {},
    }))
    .filter((p: Place) => typeof p.lat === 'number' && typeof p.lon === 'number');
}

export type Match<T> = { todo: T; place: Place; distance: number };

// Pro Todo der nächstgelegene passende Ort, sortiert nach Priorität, dann Entfernung.
export function matchTodos<T extends { places?: string[]; priority: number }>(
  todos: T[],
  places: Place[],
  here: { lat: number; lon: number },
): Match<T>[] {
  const out: Match<T>[] = [];
  for (const todo of todos) {
    let best: Match<T> | null = null;
    for (const place of places) {
      const fits = (todo.places ?? []).some((tag) => {
        const [k, v] = tag.split('=');
        return place.tags[k] === v;
      });
      if (!fits) continue;
      const d = distanceM(here, place);
      if (!best || d < best.distance) best = { todo, place, distance: d };
    }
    if (best) out.push(best);
  }
  return out.sort((a, b) => a.todo.priority - b.todo.priority || a.distance - b.distance);
}
