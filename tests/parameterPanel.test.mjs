import assert from 'node:assert/strict';
import test from 'node:test';
import { dimensions, isTablePatch, materials } from '../src/types.ts';
import { guideFor, sliderPosition, sliderValue } from '../src/parameterGuides.ts';
import { estimate, materialPrice, signedYuan, yuan } from '../src/pricing.ts';
import { presets } from '../src/presets.ts';

const defaults = {
  tableLength: 120, tableWidth: 60, legHeight: 75, tableThickness: 3, roundedCorners: 5,
  legWidth: 4, legMinWidth: 2, legTiltAngle: 0, material: 'stainless_steel', plasticColor: '#2C2C2C',
};

test('height bands are descriptive only, including every gap and adjacent height', () => {
  for (let height = 35; height <= 90; height++) {
    const hint = height <= 46 ? '茶几' : height >= 50 && height <= 59 ? '边几'
      : height >= 71 && height <= 76 ? '餐桌' : height >= 86 ? '高桌' : '';
    assert.equal(guideFor('legHeight', height), hint);
    assert.equal(sliderValue('legHeight', (height - 35) / 55), height);
  }
  assert.equal(guideFor('tableThickness', 3), '轻薄');
  assert.equal(guideFor('roundedCorners', 35), '柔和');
  assert.equal(guideFor('legMinWidth', 1.5), '');
  assert.equal(guideFor('legTiltAngle', 0), '直立');
});

test('every slider rounds only to its own step, including decimal steps and endpoints', () => {
  for (const [field, [, min, max, step]] of Object.entries(dimensions)) {
    assert.equal(sliderValue(field, -1), min);
    assert.equal(sliderValue(field, 2), max);
    for (let i = 0; i <= Math.round((max - min) / step); i++) {
      const value = Number((min + step * i).toFixed(1));
      for (const offset of [-0.49, 0, 0.49]) {
        const actual = sliderValue(field, sliderPosition(field, value + step * offset));
        assert.equal(actual, value);
        assert.ok(isTablePatch({ [field]: actual }));
      }
    }
  }
  assert.equal(sliderValue('legHeight', sliderPosition('legHeight', 74.8)), 75);
  assert.equal(sliderValue('tableThickness', sliderPosition('tableThickness', 3.05)), 3.1);
  assert.equal(sliderValue('legMinWidth', sliderPosition('legMinWidth', 2.26)), 2.5);
});

test('RMB estimates, signed differences and material alternatives agree on rounded totals', () => {
  const normal = estimate(defaults);
  assert.equal(normal.subtotal, 10150);
  assert.equal(normal.adjustment, 2030);
  assert.equal(normal.total, 12180);
  assert.equal(yuan(normal.total), new Intl.NumberFormat('zh-CN', {
    style: 'currency', currency: 'CNY', maximumFractionDigits: 0,
  }).format(12180));
  assert.equal(signedYuan(360), '+' + yuan(360));
  assert.equal(signedYuan(-360), yuan(-360));
  for (const [material, difference] of [['titanium', 6090], ['bronze', 3045], ['plastic', -4060]]) {
    assert.equal(materialPrice(normal.subtotal, material).total - normal.total, difference);
  }
  const coffee = { ...defaults, legHeight: 45 };
  const low = { ...coffee, tableWidth: 40, tableLength: 80, legHeight: 35 };
  assert.equal(estimate(coffee).total, 8580);
  assert.equal(estimate(low).total, 5000);
  assert.equal(estimate({ ...low, material: 'plastic' }).total, 5000);
  assert.equal(estimate({ ...defaults, tableLength: 80 }).minimumAdjustment, 20);
  for (const p of [defaults, low, coffee, ...presets.map(x => x.parameters),
    { ...defaults, legMinWidth: 3.5, tableThickness: 3.7, legTiltAngle: 18 }]) {
    for (const material of Object.keys(materials)) {
      const quote = estimate({ ...p, material });
      const old = 10000 + (p.tableWidth - 60) * 200 + (p.tableLength - 120) * 150
        + (p.legHeight - 75) * 100 + (p.tableThickness - 3) * 500 + (p.legWidth - 4) * 200
        + (p.legMinWidth - 2) * 150 + Math.abs(p.legTiltAngle) * 50 + p.roundedCorners * 30;
      const rate = { titanium: 1.8, bronze: 1.5, plastic: 0.8, stainless_steel: 1.2 }[material];
      assert.equal(quote.total, Math.max(5000, Math.round(old * rate)));
      assert.equal(quote.basePrice + quote.lines.reduce((sum, line) => sum + line.amount, 0)
        + quote.adjustment + quote.minimumAdjustment, quote.total);
      assert.equal(materialPrice(quote.subtotal, material).total, quote.total);
    }
  }
});
