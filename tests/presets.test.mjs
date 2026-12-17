import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { presets } from '../src/presets.ts';
import { isTable } from '../src/types.ts';
import {
  appendMessages, changesDesign, clearConversation, restoreDesign, startSession, switchPreset,
} from '../src/designSession.ts';

const [silver, blue, bronze] = presets;
const original = { ...silver.parameters, tableLength: 149, legTiltAngle: 8 };
const oldTurn = [
  { role: 'user', content: '改为 149 厘米', timestamp: new Date() },
  { role: 'assistant', content: '长度已更新。', timestamp: new Date(), appliedTo: original },
];
const question = [
  { role: 'user', content: '能坐几个人？', timestamp: new Date() },
  { role: 'assistant', content: '适合四人。', timestamp: new Date() },
];
const withChat = appendMessages(startSession(original), ...oldTurn);

test('five unique presets have complete, valid parameters and matching WebP assets', () => {
  assert.equal(presets.length, 5);
  assert.equal(new Set(presets.map(p => p.id)).size, 5);
  for (const preset of presets) {
    assert.ok(isTable(preset.parameters), preset.name);
    assert.equal(preset.thumbnail, preset.id + '.webp');
    const image = readFileSync(new URL('../public/presets/' + preset.thumbnail, import.meta.url));
    assert.equal(image.toString('ascii', 0, 4), 'RIFF');
    assert.equal(image.toString('ascii', 8, 12), 'WEBP');
    assert.equal(image.readUInt32LE(4), image.length - 8);
  }
});

test('browsing before chat creates no messages and restores only the last design', () => {
  const first = switchPreset(startSession(original), original, blue, blue.parameters);
  const second = switchPreset(first, blue.parameters, bronze, bronze.parameters);
  assert.deepEqual(second.transcript, []);
  assert.equal(second.previous.parameters, blue.parameters);
  const restored = restoreDesign(second, bronze.parameters);
  assert.equal(restored.current.preset, blue);
  assert.equal(restored.current.initialParameters, blue.parameters);
  assert.equal(restored.previous, undefined);
  assert.deepEqual(restored.transcript, []);
});

test('a switch preserves the visible transcript, isolates AI context and restores prior metadata', () => {
  const applied = { ...original, ...blue.parameters };
  const session = switchPreset(withChat, original, blue, applied);
  assert.equal(applied.tableLength, 120);
  assert.equal(applied.legTiltAngle, 0);
  assert.deepEqual(session.transcript, [...oldTurn, { role: 'divider', content: '已切换至「波普蓝」' }]);
  assert.deepEqual(session.current.messages, []);
  const restored = restoreDesign(session, applied);
  assert.deepEqual(restored, withChat);
  assert.equal(restored.current.messages.at(-1).appliedTo, session.previous.parameters);
});

test('questions stay visible on restore but are not sent with the previous design', () => {
  const session = appendMessages(switchPreset(withChat, original, blue, blue.parameters), ...question);
  assert.deepEqual(session.current.messages, question);
  const restored = restoreDesign(session, blue.parameters);
  assert.deepEqual(restored.current.messages, oldTurn);
  assert.deepEqual(restored.transcript.slice(-3, -1), question);
  assert.equal(restored.transcript.at(-1).content, '已恢复上个设计');
});

test('an actual edit invalidates restore, including after moving the slider back', () => {
  const session = switchPreset(withChat, original, blue, blue.parameters);
  assert.equal(changesDesign(blue.parameters, {}), false);
  assert.equal(changesDesign(blue.parameters, { tableLength: 120, plasticColor: '#0055ff' }), false);
  assert.equal(changesDesign(blue.parameters, { tableLength: 130 }), true);
  const edited = { ...blue.parameters, tableLength: 130 };
  assert.equal(restoreDesign(session, edited), session);
  assert.equal(restoreDesign(session, { ...edited, tableLength: 120 }), session);
  const switched = switchPreset(session, edited, bronze, bronze.parameters);
  assert.equal(switched.previous.parameters, edited);
  assert.notEqual(restoreDesign(switched, bronze.parameters).current.initialParameters, edited);
});

test('clearing the chat does not let restore resurrect any cleared messages', () => {
  const session = switchPreset(withChat, original, silver, silver.parameters);
  const cleared = clearConversation(appendMessages(session, ...question));
  assert.equal(cleared.current.preset, silver);
  assert.deepEqual(cleared.current.messages, []);
  const restored = restoreDesign(cleared, silver.parameters);
  assert.deepEqual(restored.transcript, []);
  assert.deepEqual(restored.current.messages, []);
});
