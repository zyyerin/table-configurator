import test from 'node:test';
import assert from 'node:assert/strict';
import { design, maxBodyBytes } from '../server/design.ts';
import tableDesign from '../netlify/functions/table-design.ts';
import { isDesign, isTable } from '../src/types.ts';
import { changesDesign } from '../src/designSession.ts';

const parameters = {
  tableWidth: 60, tableLength: 140, legHeight: 75, legWidth: 4, legMinWidth: 2,
  legTiltAngle: 0, tableThickness: 3, roundedCorners: 5,
  material: 'stainless_steel', plasticColor: '#2C2C2C',
};
const request = { prompt: '再加长10厘米', parameters, history: [] };
const body = JSON.stringify(request);
const key = 'test-only-key';
const reply = '桌面已加长。';

function completion(updates, finish_reason = 'stop', text = reply) {
  const message = { content: JSON.stringify({ reply: text, updates }) };
  return Response.json({ choices: [{ finish_reason, message }] });
}

test('only the server sets the model, API key, instructions and output format', async t => {
  const history = [{ role: 'user', content: '长度140' }, { role: 'assistant', content: '已调整' }];
  const updates = { tableLength: 150, legMinWidth: 2.5, tableThickness: 3.2 };
  const fetch = t.mock.method(globalThis, 'fetch', async () => completion(updates));
  const input = { ...request, history, model: 'glm-5.3-flash', stream: true };
  const response = await design(JSON.stringify(input), key);
  assert.equal(response.status, 200);
  assert.deepEqual(await response.json(), { reply, updates });
  assert.equal(fetch.mock.calls.length, 1);
  const [url, options] = fetch.mock.calls[0].arguments;
  assert.equal(url, 'https://open.bigmodel.cn/api/paas/v4/chat/completions');
  assert.equal(options.headers.Authorization, 'Bearer ' + key);
  const payload = JSON.parse(options.body);
  assert.equal(payload.model, 'glm-4.7-flash');
  assert.equal(payload.temperature, 0.7);
  assert.equal(payload.stream, false);
  assert.equal(payload.response_format.type, 'json_object');
  assert.equal(payload.messages[0].role, 'system');
  assert.deepEqual(payload.messages.slice(1, -1), history);
  const latest = payload.messages.at(-1);
  assert.equal(latest.role, 'user');
  assert.match(latest.content, /"tableLength":140/);
  assert.ok(!latest.content.includes(parameters.plasticColor));
  assert.ok(latest.content.includes(request.prompt));
  assert.match(latest.content, /JSON.*updates.*reply/);
});

test('only the configured Flash trial can enable reasoning and consume paid tokens', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => completion({ tableLength: 150 }));
  const result = await design(body, key, 'glm-5.3-flash');
  assert.deepEqual(await result.json(), { reply, updates: { tableLength: 150 } });
  const payload = JSON.parse(fetch.mock.calls[0].arguments[1].body);
  assert.equal(payload.model, 'glm-5.3-flash');
  assert.equal(payload.temperature, 0.7);
  assert.equal(payload.thinking.type, 'enabled');
  assert.equal(payload.reasoning_effort, 'low');
  assert.equal(payload.max_tokens, 1024);
  assert.equal(payload.response_format.type, 'json_object');
  await design(body, key, 'glm-5.3');
  assert.equal(JSON.parse(fetch.mock.calls[1].arguments[1].body).model, 'glm-4.7-flash');
});

test('Flash trial retries overload once with free 4.7 settings and respects other limits', async t => {
  const busy = code => Response.json({ error: { code } }, { status: 429 });
  const fetch = t.mock.method(globalThis, 'fetch', async () => completion({ tableLength: 150 }));
  fetch.mock.mockImplementationOnce(async () => busy(1305));
  assert.equal((await design(body, key, 'glm-5.3-flash')).status, 200);
  const requests = fetch.mock.calls.map(call => JSON.parse(call.arguments[1].body));
  assert.deepEqual(requests.map(r => r.model), ['glm-5.3-flash', 'glm-4.7-flash']);
  assert.deepEqual(requests[1].messages, requests[0].messages);
  assert.equal(requests[1].thinking.type, 'disabled');
  assert.equal(requests[1].reasoning_effort, undefined);
  assert.equal(requests[1].max_tokens, 450);
  fetch.mock.mockImplementation(async () => busy('1302'));
  assert.equal((await design(body, key, 'glm-5.3-flash')).status, 429);
  assert.equal(fetch.mock.calls.length, 3);
  fetch.mock.mockImplementation(async () => busy('1305'));
  assert.equal((await design(body, key, 'glm-5.3-flash')).status, 429);
  assert.equal(fetch.mock.calls.length, 5);
});

test('a color change and a question with no changes are both valid', async t => {
  for (const updates of [{ material: 'plastic', plasticColor: '#0055ff' }, {}]) {
    const fetch = t.mock.method(globalThis, 'fetch', async () => completion(updates));
    assert.deepEqual(await (await design(body, key)).json(), { reply, updates });
    fetch.mock.restore();
  }
});

test('creative examples in the actual system prompt are usable table designs', async t => {
  const fetch = t.mock.method(globalThis, 'fetch', async () => completion({}));
  await design(JSON.stringify({ ...request, prompt: '像一朵云' }), key);
  const { messages } = JSON.parse(fetch.mock.calls[0].arguments[1].body);
  const examples = messages[0].content.split('\n')
    .filter(line => line.startsWith('{'))
    .map(line => JSON.parse(line));
  assert.ok(examples.length >= 2);
  for (const example of examples) {
    assert.ok(isDesign(example));
    assert.ok(isTable({ ...parameters, ...example.updates }));
  }
  assert.ok(examples.some(({ updates }) =>
    updates.legHeight < parameters.legHeight && updates.legTiltAngle > 0 &&
    updates.roundedCorners > parameters.roundedCorners && updates.material === 'plastic' && updates.plasticColor
  ));
  assert.ok(examples.some(({ updates }) =>
    !('legHeight' in updates) && updates.legWidth < parameters.legWidth
  ));
});

test('a creative design carries into an exact edit and a read-only follow-up', async t => {
  const useTableStore = await testTableStore(t);
  const history = [];
  const fetch = t.mock.method(globalThis, 'fetch', async () => { throw new Error('unexpected retry'); });
  async function turn(prompt, expectedReply, updates) {
    const current = useTableStore.getState().parameters;
    fetch.mock.mockImplementationOnce(async () => completion(updates, 'stop', expectedReply));
    const response = await design(JSON.stringify({ prompt, parameters: current, history }), key);
    assert.equal(response.status, 200);
    const result = await response.json();
    assert.deepEqual(result, { reply: expectedReply, updates });
    const { messages } = JSON.parse(fetch.mock.calls.at(-1).arguments[1].body);
    const visible = { ...current };
    if (visible.material !== 'plastic') delete visible.plasticColor;
    assert.deepEqual(messages.slice(1, -1), history);
    assert.ok(messages.at(-1).content.includes(JSON.stringify(visible)));
    assert.ok(messages.at(-1).content.includes(prompt));
    history.push({ role: 'user', content: prompt });
    history.push({ role: 'assistant', content: result.reply });
    if (changesDesign(current, result.updates)) useTableStore.getState().applyDesign(result.updates);
    return useTableStore.getState().parameters;
  }

  const puppy = await turn('保持桌高不变，让它像小狗', '桌角变圆，四条腿也像小狗一样岔开了。', {
    roundedCorners: 80, legWidth: 7, legTiltAngle: 9, material: 'plastic', plasticColor: '#E8C89A',
  });
  assert.equal(puppy.legHeight, parameters.legHeight);
  const longer = await turn('只加长 10 厘米', '小狗伸了个懒腰。', { tableLength: puppy.tableLength + 10 });
  assert.deepEqual(longer, { ...puppy, tableLength: puppy.tableLength + 10 });
  assert.equal(await turn('这张桌子适合几个人？', '四个人围坐刚好。', {}), longer);
  assert.equal(fetch.mock.calls.length, 3);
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
  assert.equal(requests[1].temperature, 0.7);
  assert.equal(requests[1].thinking, undefined);
  assert.deepEqual(requests[1].messages, requests[0].messages);
  fetch.mock.mockImplementation(async () => busy(1302));
  assert.equal((await design(body, key)).status, 429);
  assert.equal(fetch.mock.calls.length, 3);
  fetch.mock.mockImplementation(async () => busy(1305));
  assert.equal((await design(body, key)).status, 429);
  assert.equal(fetch.mock.calls.length, 5);
});

async function testTableStore(t) {
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  const items = new Map();
  Object.defineProperty(globalThis, 'localStorage', {
    configurable: true,
    value: { getItem: k => items.get(k) ?? null, setItem: (k, v) => items.set(k, v) },
  });
  t.after(() => {
    if (previous) Object.defineProperty(globalThis, 'localStorage', previous);
    else delete globalThis.localStorage;
  });
  const { useTableStore } = await import('../src/store/tableStore.ts');
  const initial = useTableStore.getState();
  t.after(() => useTableStore.setState(initial, true));
  return useTableStore;
}

test('AI, the saved design, materials and pricing agree on overall height and outward tilt', async t => {
  const useTableStore = await testTableStore(t);
  const { tableLayout, tableProfile } = await import('../src/tableGeometry.ts');
  const state = useTableStore.getState();
  assert.equal(state.calculatePrice(), 12180);
  const updates = { legHeight: 80, tableThickness: 5, legTiltAngle: 30 };
  const fetch = t.mock.method(globalThis, 'fetch', async () => completion(updates));
  const response = await design(JSON.stringify({
    parameters: state.parameters, history: [], prompt: '桌高80厘米，桌面厚5厘米，桌腿向外倾斜30度',
  }), key);
  const prompt = JSON.parse(fetch.mock.calls[0].arguments[1].body).messages[0].content;
  for (const label of ['整桌高度', '桌腿顶部直径', '桌腿底部直径', '桌腿外倾角度', '桌下净高']) {
    assert.ok(prompt.includes(label));
  }
  assert.equal(response.status, 200);
  state.applyDesign((await response.json()).updates);
  const applied = useTableStore.getState().parameters;
  const layout = tableLayout(tableProfile(applied.tableWidth, applied.tableLength, applied.roundedCorners), applied);
  assert.equal(layout.clearance, 75);
  assert.equal(applied.legTiltAngle, 30);
  assert.equal(state.calculatePrice(), 15780);

  const saved = state.saveDesign('倾斜桌腿');
  for (const [material, price] of [['titanium', 23670], ['bronze', 19725], ['plastic', 10520]]) {
    state.updateParameter('material', material);
    assert.equal(state.calculatePrice(), price);
  }
  state.updateParameter('plasticColor', '#0055FF');
  state.updateParameter('tableThickness', 8);
  assert.equal(useTableStore.getState().parameters.legHeight, 80);
  state.loadDesign(saved.id);
  assert.deepEqual(useTableStore.getState().parameters, applied);
  assert.equal(state.calculatePrice(), 15780);
});

test('AI and restored designs select all four scenes by height alone', async t => {
  // 存档使用毫秒时间戳作为 ID。模拟依次保存，避免多次同步调用落在同一毫秒。
  let now = Date.now();
  t.mock.method(Date, 'now', () => ++now);
  const fetch = t.mock.method(globalThis, 'fetch', async () => completion({ legHeight: 45 }));
  const response = await design(JSON.stringify({ ...request, prompt: '改成茶几' }), key);
  const { updates } = await response.json();
  assert.deepEqual(updates, { legHeight: 45 });
  const prompt = JSON.parse(fetch.mock.calls[0].arguments[1].body).messages[0].content;
  assert.match(prompt, /整桌高度 35–90 cm/);
  assert.match(prompt, /沙发和书/);
  assert.match(prompt, /50–59 cm 是双铃闹钟和一双拖鞋/);
  assert.match(prompt, /86 cm 起是吧台椅和高脚酒杯/);

  const useTableStore = await testTableStore(t);
  const { referenceLayout } = await import('../src/scaleLayout.ts');
  const state = useTableStore.getState();
  const current = () => useTableStore.getState().parameters;
  state.applyDesign({ ...parameters, tableLength: 120, ...updates });
  assert.equal(referenceLayout(current(), 20).scene, 'lounge');
  assert.equal(state.calculatePrice(), 8580);
  const saved = state.saveDesign('客厅茶几');
  state.updateParameter('legHeight', 60);
  assert.equal(referenceLayout(current(), 20).scene, 'dining');
  state.loadDesign(saved.id);
  assert.equal(referenceLayout(current(), 20).scene, 'lounge');

  for (const [name, height, scene] of [['边几', 55, 'side'], ['高桌', 90, 'bar']]) {
    fetch.mock.mockImplementation(async () => completion({ legHeight: height }));
    const result = await design(JSON.stringify({ ...request, parameters: current(), prompt: '改成' + name }), key);
    const { updates } = await result.json();
    assert.deepEqual(updates, { legHeight: height });
    state.applyDesign(updates);
    assert.equal(referenceLayout(current(), 20).scene, scene);
    const record = state.saveDesign(name);
    state.updateParameter('legHeight', 75);
    state.loadDesign(record.id);
    assert.equal(referenceLayout(current(), 20).scene, scene);
  }

  fetch.mock.mockImplementation(async () => completion({ legHeight: 35 }));
  const resized = await design(JSON.stringify({ ...request, parameters: current(), prompt: '降低到35厘米' }), key);
  assert.deepEqual((await resized.json()).updates, { legHeight: 35 });
  state.applyDesign({ legHeight: 35, tableLength: 80, tableWidth: 40, material: 'plastic' });
  assert.equal(state.calculatePrice(), 5000);
});
