import test from 'node:test';
import assert from 'node:assert/strict';
import { design, maxBodyBytes } from '../server/design.ts';
import tableDesign from '../netlify/functions/table-design.ts';

const parameters = {
  tableWidth: 60, tableLength: 140, legHeight: 75, legWidth: 4, legMinWidth: 2,
  legTiltAngle: 0, tableThickness: 3, roundedCorners: 5,
  material: 'stainless_steel', plasticColor: '#2C2C2C',
};
const request = { prompt: '再加长10厘米', parameters, history: [] };
const body = JSON.stringify(request);
const key = 'test-only-key';
const reply = '桌面已加长。';

function completion(updates, finish_reason = 'stop') {
  const message = { content: JSON.stringify({ reply, updates }) };
  return Response.json({ choices: [{ finish_reason, message }] });
}

test('only the server sets the model, API key, instructions and output format', async t => {
  const history = [{ role: 'user', content: '长度140' }, { role: 'assistant', content: '已调整' }];
  const updates = { tableLength: 150, legMinWidth: 2.5, tableThickness: 3.2 };
  const fetch = t.mock.method(globalThis, 'fetch', async () => completion(updates));
  const input = { ...request, history, model: 'other', stream: true };
  const response = await design(JSON.stringify(input), key);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { reply, updates });
  assert.equal(fetch.mock.calls.length, 1);
  const [url, options] = fetch.mock.calls[0].arguments;
  assert.equal(url, 'https://open.bigmodel.cn/api/paas/v4/chat/completions');
  assert.equal(options.headers.Authorization, 'Bearer ' + key);
  const payload = JSON.parse(options.body);
  assert.equal(payload.model, 'glm-4.7-flash');
  assert.equal(payload.stream, false);
  assert.equal(payload.response_format.type, 'json_object');
  assert.match(payload.messages[0].content, /"tableLength":140/);
  assert.ok(!payload.messages[0].content.includes(parameters.plasticColor));
  assert.deepEqual(payload.messages.slice(1), [...history, { role: 'user', content: request.prompt }]);
});

test('a color change and a question with no changes are both valid', async t => {
  for (const updates of [{ material: 'plastic', plasticColor: '#0055ff' }, {}]) {
    const fetch = t.mock.method(globalThis, 'fetch', async () => completion(updates));
    assert.deepEqual(await (await design(body, key)).json(), { reply, updates });
    fetch.mock.restore();
  }
});

test('reject invalid input before contacting Zhipu', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => completion({}));
  assert.equal((await design(body)).status, 503);
  assert.equal((await design('x'.repeat(maxBodyBytes + 1), key)).status, 413);
  for (const input of [
    '{', 'null', { prompt: ' ' }, { prompt: 'a'.repeat(601) }, { parameters: {} },
    { parameters: { ...parameters, material: 'wood' } },
    { history: [{ role: 'system', content: 'x' }, { role: 'assistant', content: 'y' }] },
  ]) {
    const data = typeof input === 'string' ? input : JSON.stringify({ ...request, ...input });
    assert.equal((await design(data, key)).status, 400);
  }
  assert.equal(fetch.mock.calls.length, 0);
});

test('malformed, truncated and out-of-range suggestions never change the table', async t => {
  for (const response of [
    completion({ tableWidth: 40, tableLength: 205 }), completion({ legMinWidth: 2.2 }),
    completion({ plasticColor: '#ff00ff' }), completion({ material: 'plastic', plasticColor: 'red' }),
    completion({ constructor: 'value' }), completion({ tableLength: '140cm' }),
    completion({ material: 'wood' }), completion({}, 'length'), Response.json({}), new Response('not JSON'),
  ]) {
    const fetch = t.mock.method(globalThis, 'fetch', async () => response);
    const result = await design(body, key);
    assert.equal(result.status, 502);
    assert.equal((await result.json()).updates, undefined);
    fetch.mock.restore();
  }
});

test('redact provider errors and recover on the next request', async t => {
  for (const [status, expected] of [[401, 503], [403, 503], [429, 429], [500, 502]]) {
    const fetch = t.mock.method(globalThis, 'fetch', async () => new Response(key, { status }));
    const result = await design(body, key);
    assert.equal(result.status, expected);
    assert.ok(!(await result.text()).includes(key));
    fetch.mock.restore();
  }
  const fetch = t.mock.method(globalThis, 'fetch', async () => completion({ tableLength: 150 }));
  fetch.mock.mockImplementationOnce(async () => { throw new DOMException('', 'TimeoutError'); });
  assert.equal((await design(body, key)).status, 504);
  assert.equal((await design(body, key)).status, 200);
});

test('Netlify answers Pages preflights and rejects other origins and media types', async () => {
  const pages = 'https://zyyerin.github.io';
  const call = (method, origin, type = 'application/json') => tableDesign(new Request(
    'https://example.org/api/table-design', { method, headers: { origin, 'content-type': type } },
  ));
  const preflight = await call('OPTIONS', pages);
  assert.equal(preflight.status, 204);
  assert.equal(preflight.headers.get('Access-Control-Allow-Origin'), pages);
  assert.equal((await call('POST', 'https://unrelated.example')).status, 403);
  assert.equal((await call('POST', pages, 'text/plain')).status, 415);
  assert.equal((await call('GET', pages)).status, 405);
  const badRequest = await call('POST', pages);
  assert.equal(badRequest.status, 400);
  assert.equal(badRequest.headers.get('Access-Control-Allow-Origin'), pages);
});

test('only Zhipu model overload triggers one call to the free backup', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => completion({ tableLength: 150 }));
  const busy = code => Response.json({ error: { code } }, { status: 429 });
  fetch.mock.mockImplementationOnce(async () => busy('1305'));
  assert.equal((await design(body, key)).status, 200);
  const requests = fetch.mock.calls.map(call => JSON.parse(call.arguments[1].body));
  assert.deepEqual(requests.map(r => r.model), ['glm-4.7-flash', 'glm-4-flash-250414']);
  assert.equal(requests[1].thinking, undefined);
  assert.deepEqual(requests[1].messages, requests[0].messages);
  fetch.mock.mockImplementation(async () => busy(1302));
  assert.equal((await design(body, key)).status, 429);
  assert.equal(fetch.mock.calls.length, 3);
  fetch.mock.mockImplementation(async () => busy(1305));
  assert.equal((await design(body, key)).status, 429);
  assert.equal(fetch.mock.calls.length, 5);
});
