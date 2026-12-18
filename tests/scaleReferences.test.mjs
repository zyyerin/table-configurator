import assert from 'node:assert/strict';
import test from 'node:test';
import { Box3, PerspectiveCamera, Vector3 } from 'three';
import { outlines } from '../src/referenceOutlines.ts';
import { HOME_DIRECTION, HOME_FOV, framePreview } from '../src/tableView.ts';
import { BOOK_ANGLE, CLOCK_ANGLE, fitGroundReference, furnitureVisibility, referenceLayout, slipperPoses } from '../src/scaleLayout.ts';
import { tableLayout, tableProfile } from '../src/tableGeometry.ts';
import { isTablePatch } from '../src/types.ts';
import { presets } from '../src/presets.ts';

const table = presets[0].parameters;

function bounds(points) {
  return new Box3().setFromPoints(points.map(p => new Vector3(...p)));
}

test('each reference has a fixed life-size outline with its base at zero', () => {
  for (const [name, shape] of Object.entries(outlines)) {
    for (const batch of Object.values(shape)) {
      assert.equal(batch.length % 2, 0);
      assert.ok(batch.flat().every(Number.isFinite));
    }
    const box = bounds(Object.values(shape).flat());
    assert.equal(box.min.y, 0);
    const size = box.getSize(new Vector3()).toArray();
    if (name === 'mug') {
      assert.equal(size[1], 9.5);
      const rim = shape.outline.filter(([, y]) => y === 9.5);
      assert.deepEqual(bounds(rim).getSize(new Vector3()).toArray(), [8, 0, 8]);
      assert.ok(box.min.z < -5);
    } else if (name === 'slippers') {
      assert.equal(size[1], 7);
      assert.ok([box.min.x, box.min.z, box.max.x, box.max.z].every(n => Math.abs(n) <= 16));
    } else if (name === 'glass') {
      assert.equal(size[1], 21);
      assert.equal(size[0], 9);
      assert.equal(bounds(shape.outline.filter(([, y]) => y === 0)).max.x, 3.5);
    } else {
      assert.deepEqual(size, {
        chair: [50, 82, 44], sofa: [80, 78, 160], book: [14.8, 2, 21],
        stool: [40, 78, 40], clock: [12, 15, 6],
      }[name]);
    }
  }
  assert.ok(outlines.chair.outline.some(([, y]) => y === 45));
  assert.ok(outlines.stool.outline.some(([, y]) => y === 65));
  assert.ok(outlines.sofa.outline.some(([, y]) => y === 40));
});

test('the staggered slippers keep their dimensions and leave space between the two soles', () => {
  const pair = Object.values(outlines.slippers);
  const [left, right] = slipperPoses.map(({ x, z, yaw }, i) => {
    const shoe = pair.flatMap(batch => batch.slice(i * batch.length / 2, (i + 1) * batch.length / 2));
    const local = shoe.map(([u, y, v]) => [
      (u - x) * Math.cos(yaw) - (v - z) * Math.sin(yaw), y,
      (u - x) * Math.sin(yaw) + (v - z) * Math.cos(yaw),
    ]);
    assert.deepEqual(bounds(local).getSize(new Vector3()).toArray().map(n => +n.toFixed(6)), [10, 7, 27]);
    return bounds(shoe);
  });
  assert.ok(left.max.x < right.min.x);
  assert.notEqual(left.min.z, right.min.z);
});

test('all four scenes follow overall height at every slider step', () => {
  for (let legHeight = 35; legHeight <= 90; legHeight++) {
    assert.ok(isTablePatch({ legHeight }));
    for (const tableThickness of [2, 8]) {
      const layout = referenceLayout({ ...table, legHeight, tableThickness }, 30);
      const expected = legHeight < 50 ? 'lounge' : legHeight < 60 ? 'side' : legHeight < 86 ? 'dining' : 'bar';
      assert.equal(layout.scene, expected);
      assert.equal(layout.glass[1], legHeight);
      assert.equal(layout.clock[1], legHeight);
      assert.equal(layout.mug[1], legHeight);
      assert.equal(layout.book[1], legHeight);
    }
  }
  for (const legHeight of [34, 35.5, 91]) assert.equal(isTablePatch({ legHeight }), false);
  assert.equal(isTablePatch({ showReferences: true }), false);
});

test('seat fronts clear the slab and splayed feet, and all tabletop items fit the rounded top during a fade', () => {
  for (const width of [40, 60, 80, 120]) for (const length of [80, 120, 200]) {
    for (const rounding of [5, 95]) {
      const profile = tableProfile(width, length, rounding);
      for (const legTiltAngle of [0, 30]) for (const legHeight of [35, 45, 50, 55, 59, 60, 75, 86, 90]) {
        const p = { ...table, tableWidth: width, tableLength: length,
          legWidth: 10, legMinWidth: 8, legHeight, legTiltAngle, tableThickness: 2 };
        const { legs } = tableLayout(profile, p);
        const { chair, sofa, mug, book, glass, stool, slippers, clock } = referenceLayout(p, legs[0].footX);
        assert.equal(stool[1], 0);
        assert.equal(slippers[1], 0);
        assert.ok(-stool[0] > width / 2);
        assert.equal(chair[1], 0);
        assert.equal(sofa[1], 0);
        assert.equal(sofa[2], -30);
        assert.ok(-sofa[0] >= width / 2 + 30);
        assert.ok(-chair[0] > width / 2);
        for (const leg of legs) {
          const outer = Math.max(Math.abs(leg.footX) + 4, Math.abs(leg.x) + 5);
          assert.ok(Math.min(-chair[0], -sofa[0], -stool[0], slippers[0] - 16) > outer);
        }
        for (const [center, shape, angle] of [
          [glass, outlines.glass, 0], [mug, outlines.mug, 0],
          [book, outlines.book, BOOK_ANGLE], [clock, outlines.clock, CLOCK_ANGLE],
        ]) {
          const r = profile.cornerRadius;
          for (const [x, , z] of Object.values(shape).flat()) {
            const worldX = center[0] + x * Math.cos(angle) + z * Math.sin(angle);
            const worldZ = center[2] - x * Math.sin(angle) + z * Math.cos(angle);
            const dx = Math.max(0, Math.abs(worldX) - width / 2 + r);
            const dz = Math.max(0, Math.abs(worldZ) - length / 2 + r);
            assert.ok(Math.hypot(dx, dz) < r - 0.12);
          }
        }
      }
    }
  }
});

test('foreground furniture fades without changing the physical layout', () => {
  const floor = [-40, 0, 0];
  const levels = [100, 40, 0, -40, -100].map(x => furnitureVisibility(x, 70, floor, 50));
  assert.equal(levels[0], 1);
  assert.ok(levels.at(-1) < 0.15);
  assert.deepEqual(levels, [...levels].sort((a, b) => b - a));
  assert.equal(furnitureVisibility(0, 0, floor, 50), 1);
});

test('both chairs clear the left edge at the home view without zooming the table out', () => {
  for (const p of [...presets.map(preset => preset.parameters),
    { ...table, tableWidth: 120, tableLength: 120, roundedCorners: 95, legHeight: 60 },
    { ...table, tableWidth: 40, tableLength: 80, roundedCorners: 95, legTiltAngle: 30 },
  ]) {
    const { radius, legs } = tableLayout(tableProfile(p.tableWidth, p.tableLength, p.roundedCorners), p);
    const layout = referenceLayout(p, legs[0].footX);
    for (const [width, height] of [[900, 540], [900, 900], [1280, 720], [1920, 1080]]) {
      const camera = new PerspectiveCamera(HOME_FOV);
      const { home } = framePreview(camera, width, height, radius);
      const center = new Vector3(0, p.legHeight / 2, 0);
      camera.position.set(...HOME_DIRECTION).setLength(home).add(center);
      camera.lookAt(center);
      camera.updateMatrixWorld();
      for (const seat of ['chair', 'stool']) {
        const origin = new Vector3(...fitGroundReference(seat, layout[seat], p.legHeight, radius, width, height));
        for (const point of outlines[seat].outline) {
          const projected = new Vector3(...point).add(origin).project(camera);
          assert.ok(projected.x > -1 && Math.abs(projected.y) < 1);
        }
      }
    }
  }
});

test('both slippers clear the table legs, view controls and parameter panel at the home view', () => {
  for (const [width, height] of [[900, 540], [1280, 720], [1440, 900], [1920, 1080]]) {
    for (const [w, l] of [[40, 80], [50, 80], [60, 120], [80, 80], [120, 200]]) {
      for (const legTiltAngle of [0, 10, 30]) for (const legHeight of [50, 59]) {
        const p = { ...table, tableWidth: w, tableLength: l, legHeight, legTiltAngle, legWidth: 10, legMinWidth: 8 };
        const { legs, radius } = tableLayout(tableProfile(w, l, 95), p);
        const { slippers } = referenceLayout(p, legs[0].footX);
        const origin = new Vector3(...fitGroundReference('slippers', slippers, legHeight, radius, width, height));
        const camera = new PerspectiveCamera(HOME_FOV);
        const { home } = framePreview(camera, width, height, radius);
        const center = new Vector3(0, legHeight / 2, 0);
        camera.position.set(...HOME_DIRECTION).setLength(home).add(center);
        camera.lookAt(center);
        camera.updateMatrixWorld();
        for (const batch of Object.values(outlines.slippers)) {
          for (const point of batch) {
            const v = new Vector3(...point).add(origin);
            assert.ok(v.x > legs[0].footX + 5 || Math.abs(v.z) < legs[0].z - 5);
            assert.ok(v.y < legHeight - 8);
            v.project(camera);
            if (width === 900) assert.ok((1 - v.y) * height / 2 < height - 68);
            assert.ok((v.x + 1) * width / 2 < width - 420 && Math.abs(v.y) < 1,
              JSON.stringify({ width, w, l, legTiltAngle, legHeight, v }));
          }
        }
      }
    }
  }
});
