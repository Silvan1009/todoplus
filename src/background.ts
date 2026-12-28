import * as Location from 'expo-location';
import * as Notifications from 'expo-notifications';
import * as TaskManager from 'expo-task-manager';
import { classifyTodos } from './ai';
import { type Fix, matchTodos, overpassQuery, parseOverpass, radiusFor, shouldScan } from './geo';
import { getJSON, loadData, mergePlaces, needsScan, setJSON } from './store';

export const LOCATION_TASK = 'todoplus-location';
const NOTIFY_COOLDOWN_MS = 12 * 60 * 60 * 1000;

// Muss im globalen Scope definiert sein (index.ts importiert diese Datei), damit iOS/Android
// den Task auch starten können, wenn die App beendet war.
TaskManager.defineTask<{ locations: Location.LocationObject[] }>(LOCATION_TASK, async ({ data, error }) => {
  if (error || !data?.locations?.length) return;
  const loc = data.locations[data.locations.length - 1];
  if ((loc.coords.accuracy ?? 0) > 200) return; // zu ungenau
  try {
    await scanAt({ lat: loc.coords.latitude, lon: loc.coords.longitude, t: loc.timestamp, speed: loc.coords.speed });
  } catch (e) {
    console.warn('scan failed', e); // offline o.ä.: nächster Fix versucht es erneut
  }
});

export async function scanAt(fix: Fix): Promise<void> {
  const last = await getJSON<Fix | null>('todoplus:lastScan', null);
  if (!shouldScan(last, fix)) return;
  await setJSON('todoplus:lastScan', fix);

  let data = await loadData();
  if (!data.locationEnabled) return;

  // KI-Scan: nur Todos ohne aktuelles Ergebnis, ein Request für alle.
  const unscanned = data.todos.filter(needsScan);
  if (data.ai && unscanned.length) {
    const results = await classifyTodos(unscanned, data.ai).catch(() => []); // z.B. 429: mit vorhandenen places weiterscannen
    if (results.length) data = await mergePlaces(results);
  }

  const open = data.todos.filter((t) => !t.done && t.places?.length);
  if (!open.length) return;

  const radius = radiusFor(fix.speed);
  const res = await fetch('https://overpass-api.de/api/interpreter', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: 'data=' + encodeURIComponent(overpassQuery(open.flatMap((t) => t.places!), fix.lat, fix.lon, radius)),
  });
  if (!res.ok) return;
  const matches = matchTodos(open, parseOverpass(await res.json()), fix);

  const notified = await getJSON<Record<string, number>>('todoplus:notified', {});
  for (const k of Object.keys(notified)) if (fix.t - notified[k] > NOTIFY_COOLDOWN_MS) delete notified[k];
  const fresh = matches.filter((m) => !notified[m.todo.id]);
  if (!fresh.length) return;
  fresh.forEach((m) => (notified[m.todo.id] = fix.t));
  await setJSON('todoplus:notified', notified);

  const lines = fresh.slice(0, 5).map((m) => `• ${m.todo.title} – ${m.place.name || 'in der Nähe'} (${Math.round(m.distance)} m)`);
  await Notifications.scheduleNotificationAsync({
    content: {
      title: fresh.length === 1 ? 'Hier kannst du was erledigen' : `${fresh.length} Todos in deiner Nähe`,
      body: lines.join('\n'),
    },
    trigger: null,
  });
}

// Energiesparend: grobe Genauigkeit (WLAN/Funkzelle statt GPS), Updates nur bei ~250 m Bewegung,
// iOS pausiert automatisch im Stillstand. Android liefert im Hintergrund ohne Foreground-Service
// nur wenige Updates pro Stunde - das reicht hier und bleibt ohne Dauer-Benachrichtigung unbemerkt.
export async function startBackgroundScan(): Promise<boolean> {
  const fg = await Location.requestForegroundPermissionsAsync();
  if (fg.status !== 'granted') return false;
  const bg = await Location.requestBackgroundPermissionsAsync();
  if (bg.status !== 'granted') return false;
  await Notifications.requestPermissionsAsync();
  if (await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK)) return true;
  await Location.startLocationUpdatesAsync(LOCATION_TASK, {
    accuracy: Location.Accuracy.Balanced,
    distanceInterval: 250,
    deferredUpdatesDistance: 400,
    deferredUpdatesInterval: 5 * 60 * 1000,
    activityType: Location.ActivityType.Other,
    pausesUpdatesAutomatically: true,
    showsBackgroundLocationIndicator: false,
  });
  return true;
}

export async function stopBackgroundScan(): Promise<void> {
  if (await Location.hasStartedLocationUpdatesAsync(LOCATION_TASK)) {
    await Location.stopLocationUpdatesAsync(LOCATION_TASK);
  }
}
