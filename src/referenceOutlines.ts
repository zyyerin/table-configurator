import { slipperPoses, type Point } from './scaleLayout.ts';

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

function ring(r: number, y: number, x = 0, depth = r) {
  return curve(48, t => [x + r * Math.cos(2 * Math.PI * t), y, depth * Math.sin(2 * Math.PI * t)]);
}

function cubic(a: Point, b: Point, c: Point, d: Point): Point[] {
  return curve(12, t => {
    const u = 1 - t;
    const coord = (i: number) => u ** 3 * a[i] + 3 * u * u * t * b[i] + 3 * u * t * t * c[i] + t ** 3 * d[i];
    return [coord(0), coord(1), coord(2)];
  });
}

function stool() {
  const outline: Point[] = [];
  const detail: Point[] = [];
  // 65 cm 高的圆座、弯曲矮靠背和一圈连接外撇细腿的脚踏。
  path(outline, ring(18.5, 65, -20));
  path(detail, ring(18.5, 61, -20));
  path(outline, ring(20, 22, -20));
  path(detail, ring(20, 20.5, -20));
  const back = (z: number, y: number): Point => [-40 + 6 * (z / 14) ** 2, y, z];
  path(outline, rectangle(-14, 72, 14, 78, 2, back));
  for (const side of [-1, 1]) {
    path(outline, [back(12 * side, 72), [-33, 65, 12 * side]]);
    path(detail, [[-20, 61, side * 18.5], [-20, 65, side * 18.5]]);
    for (const dir of [-1, 1]) {
      const leg = (offset: number, y: number): Point => {
        const reach = 16 - y * 5 / 61;
        return [-20 + dir * reach + offset, y, side * reach];
      };
      path(outline, [leg(-1.25, 61), leg(-0.85, 0), leg(0.85, 0), leg(1.25, 61)]);
    }
  }
  return { outline, detail };
}

function wineGlass() {
  const outline: Point[] = [];
  const detail: Point[] = [];
  const silhouette: Point[] = [];
  path(outline, ring(3.5, 0));
  path(outline, ring(3.25, 21));
  path(detail, ring(4.39, 15));
  // 与马克杯相同，绕杯轴转动母线，让杯腹在各观察角度都保持连续的轮廓。
  for (const side of [-1, 1]) {
    const p = (r: number, y: number): Point => [r * side, y, 0];
    path(silhouette, cubic(p(3.5, 0), p(3.4, 0.45), p(0.32, 0.15), p(0.32, 1.45)));
    path(silhouette, [p(0.32, 1.45), p(0.32, 8.5)]);
    path(silhouette, cubic(p(0.32, 8.5), p(0.32, 10.4), p(4.5, 9.25), p(4.5, 13.8)));
    path(silhouette, cubic(p(4.5, 13.8), p(4.5, 16.2), p(3.8, 19.1), p(3.25, 21)));
  }
  return { outline, detail, silhouette };
}

function alarmClock() {
  const outline: Point[] = [];
  const detail: Point[] = [];
  // 表盘朝 +Z，前后两圈和壳体侧边给出 6 cm 的进深。
  const dial = (r: number, z: number) => curve(48, t =>
    [r * Math.cos(2 * Math.PI * t), 7.1 + r * Math.sin(2 * Math.PI * t), z]);
  path(outline, dial(6, 2.9));
  path(detail, dial(5.7, -3));
  path(outline, [[-2.5, 8.85, 3], [0, 7.1, 3], [3.5, 9.12, 3]]); // 10:10
  path(outline, curve(20, t => [2 * Math.cos(t * Math.PI), 12.5 + 2.5 * Math.sin(t * Math.PI), 0]));
  for (const side of [-1, 1]) {
    const p = (x: number, y: number, z = 0): Point => [x * side, y, z];
    path(detail, [p(6, 7.1, 2.9), p(5.7, 7.1, -3)]);
    path(detail, [[0, 7.1 + side * 6, 2.9], [0, 7.1 + side * 5.7, -3]]);
    path(outline, [p(2.4, 1.9), p(3.3, 0), p(4.1, 0), p(3.4, 2.5)]);
    // 两只钟铃略向外倾斜，椭圆口和拱形铃盖共用同一条轴。
    const bell = (u: number, v: number, z = 0) => p(3.8 + 0.8 * u + 0.6 * v, 12.3 - 0.6 * u + 0.8 * v, z);
    path(outline, [bell(0, -0.65), bell(0, 0)]);
    path(outline, curve(24, t => bell(2.3 * Math.cos(t * 2 * Math.PI), 0, 2 * Math.sin(t * 2 * Math.PI))));
    path(outline, curve(16, t => bell(2.3 * Math.cos(t * Math.PI), 1.9 * Math.sin(t * Math.PI))));
    path(detail, curve(12, t => bell(0, 1.9 * Math.sin(t * Math.PI), 2 * Math.cos(t * Math.PI))));
  }
  return { outline, detail };
}

function slippers() {
  const outline: Point[] = [];
  const detail: Point[] = [];
  // 单只 27 × 10 × 7 cm，鞋头朝 -Z。脚跟略窄，鞋底有独立的上下缘。
  for (const side of [-1, 1]) {
    const p = (x: number, y: number, z: number): Point => [x * side, y, z];
    for (const y of [0, 1.6]) {
      const lines = y ? outline : detail;
      path(lines, cubic(p(0, y, -13.5), p(3.4, y, -13.5), p(5, y, -11.7), p(5, y, -8)));
      path(lines, cubic(p(5, y, -8), p(5, y, -1), p(4.25, y, 2), p(4.25, y, 9)));
      path(lines, cubic(p(4.25, y, 9), p(4.25, y, 12), p(2.6, y, 13.5), p(0, y, 13.5)));
    }
    path(detail, [p(4.25, 0, 9), p(4.25, 1.6, 9)]);
    path(detail, [p(5, 0, -8), p(5, 1.6, -8)]);
    // 鞋面开口的两道拱线，前低后高。
    const front = cubic(p(5, 1.6, -8), p(5, 4.8, -8), p(2.8, 5.9, -8.6), p(0, 5.9, -8.6));
    const instep = cubic(p(4.6, 1.6, 1), p(4.6, 5.2, 1), p(3.1, 7, 0), p(0, 7, 0));
    path(outline, front);
    path(outline, instep);
    path(detail, cubic(front[6], p(4.2, 5.1, -6), p(4, 5.4, -2), instep[6]));
  }
  // 两只鞋的姿态固定，合并成两批线段，调参时只移动整双拖鞋。
  const pair = (lines: Point[]) => slipperPoses.flatMap(({ x, z, yaw }) => {
    const c = Math.cos(yaw), s = Math.sin(yaw);
    return lines.map(([u, y, v]): Point => [x + u * c + v * s, y, z - u * s + v * c]);
  });
  return { outline: pair(outline), detail: pair(detail) };
}

function mug() {
  const outline: Point[] = [];
  const detail: Point[] = [];
  const silhouette: Point[] = [];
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

export const outlines = {
  chair: chair(), mug: mug(), sofa: sofa(), book: book(),
  stool: stool(), glass: wineGlass(), slippers: slippers(), clock: alarmClock(),
};
