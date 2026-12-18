import { test } from 'node:test';
import assert from 'node:assert/strict';
import { distanceM, shouldScan, overpassQuery, parseOverpass, matchTodos, isValidTag, MIN_INTERVAL_MS } from './geo.ts';

const berlin = { lat: 52.52, lon: 13.405 };

test('distanceM', () => {
  const d = distanceM(berlin, { lat: 52.53, lon: 13.405 });
  assert.ok(Math.abs(d - 1112) < 5, String(d));
});

test('shouldScan: erst bei Bewegung und nach Mindestabstand', () => {
  const last = { ...berlin, t: 0 };
  assert.equal(shouldScan(null, last), true);
  assert.equal(shouldScan(last, { lat: 52.53, lon: 13.405, t: 60_000 }), false); // zu früh
  assert.equal(shouldScan(last, { ...berlin, t: MIN_INTERVAL_MS }), false); // nicht bewegt
  assert.equal(shouldScan(last, { lat: 52.53, lon: 13.405, t: MIN_INTERVAL_MS }), true);
});

test('overpassQuery verwirft gefährliche Tags', () => {
  assert.equal(isValidTag('shop=supermarket'), true);
  assert.equal(isValidTag('shop="x"];out;'), false);
  const q = overpassQuery(['shop=supermarket', 'shop=supermarket', 'bad"tag=x'], 52.52, 13.405, 600);
  assert.equal(q.match(/nwr/g)?.length, 1);
  assert.ok(q.includes('["shop"="supermarket"](around:600,52.52000,13.40500)'));
});

test('parse + match: nächster Ort, sortiert nach Priorität', () => {
  const places = parseOverpass({
    elements: [
      { type: 'node', id: 1, lat: 52.521, lon: 13.405, tags: { shop: 'supermarket', name: 'Nah' } },
      { type: 'way', id: 2, center: { lat: 52.53, lon: 13.405 }, tags: { shop: 'supermarket', name: 'Fern' } },
      { type: 'node', id: 3, lat: 52.522, lon: 13.405, tags: { amenity: 'pharmacy', name: 'Apo' } },
      { type: 'relation', id: 4, tags: { shop: 'supermarket' } }, // ohne Koordinate
    ],
  });
  assert.equal(places.length, 3);
  const todos = [
    { id: 'milch', priority: 3, places: ['shop=supermarket'] },
    { id: 'pflaster', priority: 1, places: ['amenity=pharmacy'] },
    { id: 'steuer', priority: 1, places: [] },
  ];
  const m = matchTodos(todos, places, berlin);
  assert.deepEqual(m.map((x) => [x.todo.id, x.place.name]), [['pflaster', 'Apo'], ['milch', 'Nah']]);
});
