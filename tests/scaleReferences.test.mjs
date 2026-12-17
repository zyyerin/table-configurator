import assert from 'node:assert/strict';
import test from 'node:test';
import { Box3, PerspectiveCamera, Vector3 } from 'three';
import { outlines } from '../src/referenceOutlines.ts';
import { HOME_DIRECTION, HOME_FOV, framePreview } from '../src/tableView.ts';
import { BOOK_ANGLE, fitChair, furnitureVisibility, referenceLayout } from '../src/scaleLayout.ts';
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
    } else {
      assert.deepEqual(size, { chair: [50, 82, 44], sofa: [80, 78, 160], book: [14.8, 2, 21] }[name]);
    }
  }
  assert.ok(outlines.chair.outline.some(([, y]) => y === 45));
  assert.ok(outlines.sofa.outline.some(([, y]) => y === 40));
});

test('only the overall height selects the scene, including at 59 and 60 cm', () => {
  for (const legHeight of [35, 45, 59, 60, 75, 90]) {
    assert.ok(isTablePatch({ legHeight }));
    for (const tableThickness of [2, 8]) {
      const layout = referenceLayout({ ...table, legHeight, tableThickness }, 30);
      assert.equal(layout.dining, legHeight >= 60);
      assert.equal(layout.mug[1], legHeight);
      assert.equal(layout.book[1], legHeight);
    }
  }
  for (const legHeight of [34, 35.5, 91]) assert.equal(isTablePatch({ legHeight }), false);
  assert.equal(isTablePatch({ showReferences: true }), false);
});

test('seat fronts clear the slab and splayed feet, and both items fit the rounded top during a fade', () => {
  for (const width of [40, 60, 80, 120]) for (const length of [80, 120, 200]) {
    for (const rounding of [5, 95]) {
      const profile = tableProfile(width, length, rounding);
      for (const legTiltAngle of [0, 30]) for (const legHeight of [35, 45, 59, 60, 75, 90]) {
        const p = { ...table, tableWidth: width, tableLength: length,
          legWidth: 10, legMinWidth: 8, legHeight, legTiltAngle, tableThickness: 2 };
        const { legs } = tableLayout(profile, p);
        const { chair, sofa, mug, book } = referenceLayout(p, legs[0].footX);
        assert.equal(chair[1], 0);
        assert.equal(sofa[1], 0);
        assert.equal(sofa[2], -30);
        assert.ok(-sofa[0] >= width / 2 + 30);
        assert.ok(-chair[0] > width / 2);
        for (const leg of legs) {
          const outer = Math.max(Math.abs(leg.footX) + 4, Math.abs(leg.x) + 5);
          assert.ok(Math.min(-chair[0], -sofa[0]) > outer);
        }
        for (const [center, shape, angle] of [[mug, outlines.mug, 0], [book, outlines.book, BOOK_ANGLE]]) {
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

test('the chair clears the left edge at the home view without zooming the table out', () => {
  for (const p of [...presets.map(preset => preset.parameters),
    { ...table, tableWidth: 120, tableLength: 120, roundedCorners: 95, legHeight: 60 },
    { ...table, tableWidth: 40, tableLength: 80, roundedCorners: 95, legTiltAngle: 30 },
  ]) {
    const { radius, legs } = tableLayout(tableProfile(p.tableWidth, p.tableLength, p.roundedCorners), p);
    const { chair } = referenceLayout(p, legs[0].footX);
    for (const [width, height] of [[900, 540], [900, 900], [1280, 720], [1920, 1080]]) {
      const origin = new Vector3(...fitChair(chair, p.legHeight, radius, width, height));
      const camera = new PerspectiveCamera(HOME_FOV);
      const { home } = framePreview(camera, width, height, radius);
      const center = new Vector3(0, p.legHeight / 2, 0);
      camera.position.set(...HOME_DIRECTION).setLength(home).add(center);
      camera.lookAt(center);
      camera.updateMatrixWorld();
      for (const point of outlines.chair.outline) {
        const projected = new Vector3(...point).add(origin).project(camera);
        assert.ok(projected.x > -1 && Math.abs(projected.y) < 1);
      }
    }
  }
});
