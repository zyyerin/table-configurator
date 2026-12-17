import type { Point } from './scaleLayout.ts';

// 只记录设计轮廓。相邻顶点展开为独立线段，所有同色、同透明度的路径合并绘制。
function path(batch: Point[], points: Point[]) {
  for (let i = 1; i < points.length; i++) batch.push(points[i - 1], points[i]);
}

function curve(steps: number, point: (t: number) => Point) {
  return Array.from({ length: steps + 1 }, (_, i) => point(i / steps));
}

function rectangle(x0: number, y0: number, x1: number, y1: number, r: number,
  project: (x: number, y: number) => Point) {
  const corners = [[x1 - r, y1 - r], [x0 + r, y1 - r], [x0 + r, y0 + r], [x1 - r, y0 + r]];
  const points = corners.flatMap(([cx, cy], i) => curve(5, t => {
    const a = (i + t) * Math.PI / 2;
    return project(cx + r * Math.cos(a), cy + r * Math.sin(a));
  }));
  points.push(points[0]);
  return points;
}

function chair() {
  const outline: Point[] = [];
  const detail: Point[] = [];
  // 微弯的横向背板，中心比两端向后退 4 cm。
  const rail = (z: number, y: number): Point =>
    [-46 + 4 * (z / 21) ** 2 - 4 * ((y - 69) / 13), y, z];
  path(outline, [
    ...curve(16, t => rail(38 * t - 19, 82)),
    ...curve(4, t => rail(19 + 2 * Math.sin(t * Math.PI / 2), 80 + 2 * Math.cos(t * Math.PI / 2))).slice(1),
    rail(21, 70), rail(20, 69),
    ...curve(16, t => rail(20 - 40 * t, 69)).slice(1),
    rail(-21, 70),
    ...curve(4, t => rail(-19 - 2 * Math.cos(t * Math.PI / 2), 80 + 2 * Math.sin(t * Math.PI / 2))),
  ]);
  path(detail, curve(18, t => rail(40 * t - 20, 79.5)));

  path(outline, rectangle(-42, -22, 0, 22, 5, (x, z) => [x, 45, z]));
  path(detail, rectangle(-42, -22, 0, 22, 5, (x, z) => [x, 41.5, z]));
  for (const side of [-1, 1]) {
    const z = side * 18;
    const [back] = rail(z, 69);
    path(outline, [[back - 1.4, 69, z], [-42, 45, z], [-45, 0, side * 20],
      [-42.8, 0, side * 20], [-39, 45, z], [back + 1.4, 69, z]]);
    path(outline, [[-6.8, 41.5, z], [-4.2, 0, side * 20], [-2, 0, side * 20], [-3.6, 41.5, z]]);
    path(detail, [[-40, 38, z], [-5, 38, z], [-5, 41.5, z]]);
    path(detail, [[0, 41.5, side * 17], [0, 45, side * 17]]);
  }
  path(detail, [[-5, 38, -18], [-5, 38, 18]]);
  return { outline, detail };
}

function sofa() {
  const outline: Point[] = [];
  const detail: Point[] = [];
  // 底座与四只短脚。
  path(outline, rectangle(-78, -79, -2, 79, 4, (x, z) => [x, 11, z]));
  path(detail, [[-2, 24, -76], [-2, 24, 76]]);
  for (const side of [-1, 1]) {
    for (const x of [-71, -9]) {
      path(outline, [[x, 11, side * 69], [x, 0, side * 70], [x, 0, side * 74], [x, 11, side * 75]]);
    }
    // 两侧圆角扶手。只画内缘上半段，避免多余的穿透线。
    path(outline, rectangle(-80, 11, 0, 58, 6, (x, y) => [x, y, side * 80]));
    path(outline, [[-65, 58, side * 65], ...curve(6, t =>
      [-6 + 6 * Math.sin(t * Math.PI / 2), 52 + 6 * Math.cos(t * Math.PI / 2), side * 65]),
      [0, 24, side * 65]]);
    path(outline, [[0, 52, side * 65], [0, 52, side * 80]]);
    path(detail, [[-6, 58, side * 65], [-6, 58, side * 80]]);

    // 独立的软包坐垫和略向后倾的靠垫。
    path(outline, rectangle(-58, 0.5, 0, 65, 5, (x, z) => [x, 40, z * side]));
    path(detail, [[0, 40, side * 5.5], [0, 36, side * 0.5], [0, 24, side * 0.5], [0, 24, side * 65]]);
    path(outline, rectangle(0.5, 40, 65, 78, 6, (z, y) => [-57 - (y - 40) * 0.19, y, side * z]));
    path(detail, [[-64.22, 78, 59 * side], [-74, 78, 59 * side]]);
  }
  path(outline, rectangle(-65, 20, 65, 78, 6, (z, y) => [-80, y, z]));
  path(detail, [[-64.22, 78, 0], [-80, 78, 0]]);
  return { outline, detail };
}

function mug() {
  const outline: Point[] = [];
  const detail: Point[] = [];
  const silhouette: Point[] = [];
  const ring = (r: number, y: number) => curve(36, t =>
    [r * Math.cos(2 * Math.PI * t), y, r * Math.sin(2 * Math.PI * t)]);
  path(outline, ring(4, 9.5));
  path(detail, ring(3.6, 9.5));
  path(outline, ring(3.5, 0));
  for (const side of [-1, 1]) {
    path(silhouette, [[4 * side, 9.5, 0], [3.8 * side, 0.4, 0], [3.5 * side, 0, 0]]);
  }
  // 杯耳保持固定朝向，只有杯身两条切线随观察角更新。
  for (const r of [2.8, 1.9]) {
    path(outline, curve(18, t => {
      const reach = 3.9 + r * Math.sin(t * Math.PI);
      return [reach * 0.6, 5 + r * Math.cos(t * Math.PI), -reach * 0.8];
    }));
  }
  return { outline, detail, silhouette };
}

function book() {
  const outline: Point[] = [];
  const detail: Point[] = [];
  for (const y of [0, 2]) {
    path(outline, rectangle(-6.4, -10.5, 7.4, 10.5, 0.27, (x, z) => [x, y, z]));
  }
  for (const z of [-10.5, 10.5]) {
    path(outline, curve(10, t => [-6.4 - Math.sin(t * Math.PI), 1 + Math.cos(t * Math.PI), z]));
    path(detail, [[-6.4, 0.35, z * 0.96], [7, 0.35, z * 0.96], [7, 1.65, z * 0.96], [-6.4, 1.65, z * 0.96]]);
  }
  path(outline, [[-7.4, 1, -10.5], [-7.4, 1, 10.5]]);
  path(detail, [[-5.4, 2, -10.5], [-5.4, 2, 10.5]]);
  path(detail, [[7, 1, -10.1], [7, 1, 10.1]]);
  return { outline, detail };
}

export const outlines = { chair: chair(), mug: mug(), sofa: sofa(), book: book() };
