import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseResult } from './providers.ts';

const ok = { todos: [{ id: 'a', places: ['shop=supermarket'] }] };

test('parseResult: reines JSON', () => {
  assert.deepEqual(parseResult(JSON.stringify(ok)), ok);
});

test('parseResult: ```json-Zaun mit Text drumherum', () => {
  assert.deepEqual(parseResult('Klar, hier:\n```json\n' + JSON.stringify(ok) + '\n```\nViel Erfolg!'), ok);
});

test('parseResult: ungültiges JSON -> null', () => {
  assert.equal(parseResult('kein json'), null);
  assert.equal(parseResult('{"todos": [}'), null);
});

test('parseResult: falsche Form -> null', () => {
  assert.equal(parseResult('{"todos":[{"id":1,"places":"x"}]}'), null);
  assert.equal(parseResult('{"foo":1}'), null);
});
