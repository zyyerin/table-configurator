import assert from 'node:assert/strict';
import test from 'node:test';
import { Group, MathUtils, Mesh, PerspectiveCamera, Vector2, Vector3 } from 'three';
import { CM_TO_M, createLeg, createTabletop, tableLayout, tableProfile } from '../src/tableGeometry.ts';
import { framePreview, HOME_DIRECTION, PANEL_WIDTH, posterCamera } from '../src/tableView.ts';

const defaults = {
  tableWidth: 60, tableLength: 120, legHeight: 75, tableThickness: 3, roundedCorners: 5,
  legWidth: 4, legMinWidth: 2, legTiltAngle: 0,
};
const square = {
  ...defaults, tableWidth: 80, tableLength: 80, roundedCorners: 95,
  legWidth: 10, legMinWidth: 8, legTiltAngle: 30,
};
const large = { ...square, tableWidth: 120, tableLength: 200, legHeight: 90, tableThickness: 2 };
const small = { ...square, tableWidth: 40, legHeight: 60, tableThickness: 8 };
const minSize = { ...defaults, tableWidth: 40, tableLength: 80, legHeight: 60, tableThickness: 2, legWidth: 2, legMinWidth: 1 };
const maxSize = { ...large, tableThickness: 8, roundedCorners: 5 };
const coffee = { ...small, legHeight: 35 };
const up = new Vector3(0, 1, 0);

function near(actual, expected, tolerance = 0.01) { // 0.1 mm in centimetres
  assert.ok(Math.abs(actual - expected) <= tolerance, [actual, expected, tolerance].join(' / '));
}

function layoutFor(p) {
  const profile = tableProfile(p.tableWidth, p.tableLength, p.roundedCorners);
  const layout = tableLayout(profile, p);
  return { ...layout, profile };
}

function model(p) {
  const { profile, ...layout } = layoutFor(p);
  const tabletop = createTabletop(profile, p.tableThickness);
  const leg = createLeg(layout.clearance, layout.offset, p.legWidth, p.legMinWidth);
  return { ...layout, tabletop, leg };
}

function vertices(geometry) {
  const points = geometry.getAttribute('position');
  return Array.from({ length: points.count }, (_, i) => new Vector3().fromBufferAttribute(points, i));
}

test('the centred slab always ends at the selected overall height', () => {
  for (const p of [defaults, square, small, large, coffee, { ...defaults, legHeight: 80, tableThickness: 5 }]) {
    const { profile, clearance } = layoutFor(p);
    const tabletop = createTabletop(profile, p.tableThickness);
    const { min, max } = tabletop.boundingBox;
    near(min.x, -p.tableWidth / 2);
    near(max.x, p.tableWidth / 2);
    near(min.z, -p.tableLength / 2);
    near(max.z, p.tableLength / 2);
    near(min.y + clearance, p.legHeight - p.tableThickness);
    near(max.y + clearance, p.legHeight);
    tabletop.dispose();
  }
});

test('the three-segment 1.2 mm bevel stays inside both faces and has continuous unit normals', () => {
  for (const p of [defaults, minSize, maxSize, square, large, { ...small, tableThickness: 3.7 }]) {
    const { profile } = layoutFor(p);
    const tabletop = createTabletop(profile, p.tableThickness);
    const points = vertices(tabletop);
    const normals = tabletop.getAttribute('normal');
    const layers = new Set();
    for (const [i, point] of points.entries()) {
      const n = new Vector3().fromBufferAttribute(normals, i);
      near(n.length(), 1, 1e-5);
      layers.add(point.y.toFixed(4));
      if (point.y < 1e-5 || point.y > p.tableThickness - 1e-5) {
        near(n.y, point.y < 1 ? -1 : 1, 1e-6);
      } else {
        assert.ok(n.x * point.x + n.z * point.z > 0);
      }
    }
    assert.equal(layers.size, 8);
    for (const y of [0, p.tableThickness]) {
      const face = points.filter(v => Math.abs(v.y - y) < 1e-5);
      near(Math.max(...face.map(v => Math.abs(v.x))), p.tableWidth / 2 - 0.12, 1e-5);
      near(Math.max(...face.map(v => Math.abs(v.z))), p.tableLength / 2 - 0.12, 1e-5);
    }
    tabletop.dispose();
  }
});

test('all tilt steps preserve horizontal caps, diameter, contact and actual axis angle', () => {
  for (const p of [defaults, small, large, coffee, { ...square, tableThickness: 3.7, legWidth: 2 }]) {
    for (let angle = 0; angle <= 30; angle++) {
      const { legs, clearance, offset } = layoutFor({ ...p, legTiltAngle: angle });
      const leg = createLeg(clearance, offset, p.legWidth, p.legMinWidth);
      const top = new Vector3(0, clearance, 0);
      const foot = new Vector3(offset, 0, offset);
      const normals = leg.getAttribute('normal');
      const points = vertices(leg);
      for (const [i, point] of points.entries()) {
        const isTop = point.y > clearance / 2;
        near(point.y, isTop ? p.legHeight - p.tableThickness : 0);
        const radius = point.distanceTo(isTop ? top : foot);
        if (radius > 1e-4) near(radius, (isTop ? p.legWidth : p.legMinWidth) / 2);
        const normal = new Vector3().fromBufferAttribute(normals, i);
        near(normal.length(), 1, 1e-5);
        if (radius <= 1e-4) near(normal.y, isTop ? 1 : -1);
        assert.ok(leg.boundingBox.containsPoint(point));
        assert.ok(point.distanceTo(leg.boundingSphere.center) <= leg.boundingSphere.radius + 1e-6);
      }
      // Recover the axis from real cap centres, not from the requested angle.
      const [side, topCap, bottomCap] = leg.groups;
      assert.ok(side.count > 0);
      const centre = cap => points[leg.index.getX(cap.start + 2)];
      const axis = centre(topCap).clone().sub(centre(bottomCap));
      near(MathUtils.radToDeg(axis.angleTo(up)), angle, 0.1);
      near(axis.length(), clearance / Math.cos(MathUtils.degToRad(angle)));
      for (const { x, z, yaw, footX, footZ } of legs) {
        const bottom = centre(bottomCap).clone().applyAxisAngle(up, yaw);
        near(bottom.x, Math.sign(x) * offset);
        near(bottom.z, Math.sign(z) * offset);
        near(footX, bottom.x + x, 1e-5);
        near(footZ, bottom.z + z, 1e-5);
        assert.ok(Math.min(Math.abs(x), Math.abs(z)) > Math.max(p.legWidth, p.legMinWidth) / 2);
      }
      leg.dispose();
    }
  }
});

test('mounts retain the original inset when possible and clear the rendered rim by at least 1 mm', () => {
  const regular = layoutFor(defaults);
  near(regular.legs[0].x, 19.5);
  near(regular.legs[0].z, 39);
  assert.ok(layoutFor(square).legs[0].x < 26);
  for (const [w, l] of [[40, 80], [80, 80], [81, 87], [120, 80], [120, 200]]) {
    for (const rounding of [5, 50, 85, 90, 95]) {
      const profile = tableProfile(w, l, rounding);
      const { legs } = tableLayout(profile, square);
      assert.equal(new Set(legs.map(({ x, z }) => [Math.sign(x), Math.sign(z)].join())).size, 4);
      for (const { x, z } of legs) {
        near(Math.abs(x) / w, Math.abs(z) / l, 1e-8);
        near(Math.abs(x), legs[0].x);
        near(Math.abs(z), legs[0].z);
        for (let i = 1; i < profile.outline.length; i++) {
          const a = profile.outline[i - 1];
          const edge = profile.outline[i].clone().sub(a);
          if (edge.length() < 1e-8) continue;
          const distance = edge.normalize().cross(new Vector2(x, z).sub(a));
          assert.ok(distance >= square.legWidth / 2 + 0.12 + 0.1);
        }
      }
    }
  }
});

test('desktop framing and the poster contain the rotating mesh including splayed feet', () => {
  for (const p of [defaults, square, small, large, minSize, maxSize, coffee, { ...minSize, legHeight: 35 }]) {
    const { radius, tabletop, leg, legs, clearance } = model(p);
    const center = new Vector3(0, p.legHeight * CM_TO_M / 2, 0);
    const table = new Group();
    table.scale.setScalar(CM_TO_M);
    const board = new Mesh(tabletop);
    board.position.y = clearance;
    table.add(board);
    const points = vertices(tabletop).map(v => v.addScaledVector(up, clearance));
    for (const { x, z, yaw } of legs) {
      const support = new Mesh(leg, board.material);
      support.rotation.y = yaw;
      support.position.set(x, 0, z);
      table.add(support);
      points.push(...vertices(leg).map(v => v.applyAxisAngle(up, yaw).add(new Vector3(x, 0, z))));
    }
    for (const [width, height] of [[900, 540], [900, 900], [1280, 720], [1440, 900], [1920, 800], [1920, 1080]]) {
      const camera = new PerspectiveCamera(50);
      const { home } = framePreview(camera, width, height, radius * CM_TO_M);
      camera.position.set(...HOME_DIRECTION).setLength(home).add(center);
      camera.lookAt(center);
      camera.updateMatrixWorld();
      const right = 1 - 2 * (PANEL_WIDTH + 16) / width;
      if (p === defaults && width === 1280 && height === 720) {
        const projected = points.map(pt => pt.clone().multiplyScalar(CM_TO_M).project(camera).x);
        near((Math.max(...projected) - Math.min(...projected)) / (right + 1), 0.61, 0.01);
      }
      for (const angle of [0, 0.4, 0.8, 1.2, Math.PI / 2, 2.1, 2.5, 2.9]) {
        table.rotation.y = angle;
        const photo = posterCamera(center.y, radius * CM_TO_M, width / height, table);
        let extent = 0;
        for (const point of points) {
          const world = point.clone().applyAxisAngle(up, angle).multiplyScalar(CM_TO_M);
          const preview = world.clone().project(camera);
          const snapshot = world.project(photo);
          assert.ok(preview.x > -1 && preview.x < right && Math.abs(preview.y) < 1);
          extent = Math.max(extent, Math.abs(snapshot.x), Math.abs(snapshot.y));
        }
        near(extent, 0.82, 1e-6);
      }
    }
    board.material.dispose();
    tabletop.dispose();
    leg.dispose();
  }
});
