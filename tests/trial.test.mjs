import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { design } from '../server/design.ts';
import { localLedger } from '../server/localLedger.ts';
import { monthlyBudget } from '../server/trial.ts';
import { presets } from '../src/presets.ts';

const password = 'only-used-for-this-unit-test';
const prompt = '再加长 10 厘米';
const sample = { prompt, parameters: presets[1].parameters, history: [] };
const response = () => Response.json({
  usage: { prompt_tokens: 600, completion_tokens: 50 },
  choices: [{ finish_reason: 'stop', message: {
    content: JSON.stringify({ reply: '已加长', updates: { tableLength: 130 } }),
  } }],
});

function fixture(t, store = localLedger(':memory:')) {
  const fetch = t.mock.method(globalThis, 'fetch', async () => response());
  let time = Date.parse('2026-12-31T15:59:59Z');
  const id = randomUUID();
  const trial = { store, password, now: () => time };
  const send = (extra = {}) => design(JSON.stringify({ ...sample, visitorId: id, ...extra }),
    'test-key', 'glm-5.3-flash', trial);
  const status = async () => (await (await send({ action: 'status' })).json()).trial;
  const ledger = async () => JSON.parse((await store.read()).text);
  const advance = ms => { time += ms; };
  return { id, trial, send, status, fetch, ledger, advance };
}

test('ten lifetime uses persist across restarts, then require a monthly password in Beijing time', async t => {
  const dir = mkdtempSync(join(tmpdir(), 'table-ledger-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = join(dir, 'usage.sqlite');
  const { trial, send, status, fetch, advance, id } = fixture(t, localLedger(path));
  assert.deepEqual(await status(), { remaining: 10, unlocked: false });
  assert.equal(fetch.mock.calls.length, 0);
  for (let i = 1; i <= 10; i++) {
    assert.equal((await (await send()).json()).trial.remaining, 10 - i);
  }
  trial.store = localLedger(path);
  assert.equal((await send({ remaining: 10, unlocked: true })).status, 403);
  assert.equal((await send({ password: 'wrong' })).status, 403);
  assert.equal(fetch.mock.calls.length, 10);
  const unlock = await (await send({ password })).json();
  assert.equal(unlock.trial.unlocked, true);
  assert.equal((await send()).status, 200);
  for (const value of [JSON.stringify(unlock), (await trial.store.read()).text, fetch.mock.calls[10].arguments[1].body]) {
    assert.ok(!value.includes(password));
    assert.ok(!value.includes(id));
  }
  advance(1000);
  assert.deepEqual(await status(), { remaining: 0, unlocked: false });
  assert.equal((await send()).status, 403);
  assert.equal((await send({ password })).status, 200);
  trial.password = 'new-test-secret';
  assert.equal((await send()).status, 403);
  assert.equal((await (await send({ visitorId: randomUUID() })).json()).trial.remaining, 9);
});

test('bad IDs, invalid messages and storage failures never contact the provider', async t => {
  const { trial, send, fetch } = fixture(t);
  for (const value of [null, undefined, 'bad-id', '__proto__']) {
    assert.equal((await send({ visitorId: value })).status, 400);
  }
  assert.equal((await send({ prompt: '' })).status, 400);
  trial.store.read = async () => { throw new Error('private detail'); };
  assert.equal((await send()).status, 503);
  trial.store.read = async () => null;
  trial.store.write = async () => false;
  assert.equal((await send()).status, 503);
  assert.equal(fetch.mock.calls.length, 0);
});

test('one remaining slot permits one concurrent request and counts retries only once', async t => {
  const { send, fetch, status } = fixture(t);
  for (let i = 0; i < 9; i++) await send();
  fetch.mock.mockImplementationOnce(async () => Response.json({ error: { code: '1305' } }, { status: 429 }));
  const results = await Promise.all([send(), send()]);
  assert.deepEqual(results.map(r => r.status).sort(), [200, 403]);
  assert.equal(fetch.mock.calls.length, 11);
  assert.equal((await status()).remaining, 0);
});

test('failed generations refund the visitor, keep incurred costs, and protect unknown usage', async t => {
  const { send, fetch, status, ledger } = fixture(t);
  fetch.mock.mockImplementationOnce(async () => Response.json({
    usage: { prompt_tokens: 600, completion_tokens: 50 }, choices: [],
  }));
  assert.equal((await send()).status, 502);
  assert.equal((await ledger()).costs['2026-12'], 620);
  fetch.mock.mockImplementationOnce(async () => { throw new DOMException('', 'TimeoutError'); });
  assert.equal((await send()).status, 504);
  assert.ok((await ledger()).costs['2026-12'] > 29_000);
  assert.equal((await status()).remaining, 10);
});

test('monthly spending is reserved before concurrent requests, including unlocked users', async t => {
  const { trial, send, ledger, advance, fetch } = fixture(t);
  for (let i = 0; i < 10; i++) await send();
  const data = await ledger();
  data.costs['2026-12'] = monthlyBudget - 30_000;
  await trial.store.write(JSON.stringify(data), (await trial.store.read()).version);
  await Promise.all([send({ password }), send({ visitorId: randomUUID() })]);
  const models = () => fetch.mock.calls.map(c => JSON.parse(c.arguments[1].body).model);
  assert.deepEqual(models().slice(-2).sort(), ['glm-4.7-flash', 'glm-5.3-flash']);
  assert.equal((await ledger()).costs['2026-12'], monthlyBudget - 30_000 + 620);
  data.costs['2026-12'] = monthlyBudget;
  await trial.store.write(JSON.stringify(data), (await trial.store.read()).version);
  assert.equal((await send({ password })).status, 200);
  assert.equal(models().at(-1), 'glm-4.7-flash');
  advance(1000);
  assert.equal((await send({ password })).status, 200);
  assert.equal(models().at(-1), 'glm-5.3-flash');
  assert.equal((await ledger()).costs['2027-01'], 620);
});

test('five wrong passwords block further attempts for ten minutes without consuming tokens', async t => {
  const { send, advance, fetch } = fixture(t);
  for (let i = 0; i < 10; i++) await send();
  for (let i = 0; i < 5; i++) assert.equal((await send({ password: 'wrong' })).status, 403);
  assert.equal((await send({ password })).status, 429);
  assert.equal(fetch.mock.calls.length, 10);
  advance(600_001);
  assert.equal((await send({ password })).status, 200);
});
