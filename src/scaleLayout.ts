import { MathUtils, Vector3 } from 'three';
import { HOME_DIRECTION, HOME_FOV, previewLayout } from './tableView.ts';
import { referenceHeights, type TableParameters } from './types.ts';

export type Point = [number, number, number];
export const CLOCK_ANGLE = MathUtils.degToRad(32);
// 摆放后整双鞋的轮廓落在中心左右、前后各 16 cm 内。
const slipperMargin = 16;
export const slipperPoses = [
  { x: -7, z: 1.6, yaw: MathUtils.degToRad(19) },
  { x: 7, z: -1.6, yaw: MathUtils.degToRad(5) },
];
export const BOOK_ANGLE = MathUtils.degToRad(8);

export function referenceScene(height: number) {
  if (height >= referenceHeights.bar) return 'bar';
  if (height >= referenceHeights.dining) return 'dining';
  if (height >= referenceHeights.side) return 'side';
  return 'lounge';
}

// 座椅的原点在前沿正中，面朝 +X。所有坐标都是相对于桌子中心的厘米值。
export function referenceLayout(p: TableParameters, footX: number) {
  const edge = p.tableWidth / 2;
  // 锥形腿的外侧是线性的，用最远轴心和较大半径保守地避让整条腿。
  const outside = Math.abs(footX) + Math.max(p.legWidth, p.legMinWidth) / 2;
  // 短桌居中，长桌靠近左侧座位，让默认视角能同时看到椅背和部分座面。
  const chairZ = Math.min((p.tableLength - 80) * 0.7, p.tableLength / 2 - 27);
  return {
    scene: referenceScene(p.legHeight),
    chair: [-Math.max(edge + 4, outside + 3), 0, chairZ] as Point,
    sofa: [-Math.max(edge + 30, outside + 3), 0, -30] as Point,
    stool: [-Math.max(edge + 6, outside + 3), 0, p.tableLength / 2] as Point,
    // 拖鞋摆放在桌子侧前方。给外倾腿预留整双鞋的横向间距。
    slippers: [Math.max(edge, outside + 1) + slipperMargin, 0, -p.tableLength * 0.17] as Point,
    clock: [p.tableWidth * 0.22, p.legHeight, -p.tableLength * 0.09] as Point,
    glass: [p.tableWidth * 0.14, p.legHeight, -p.tableLength * 0.16] as Point,
    mug: [p.tableWidth * 0.16, p.legHeight, -p.tableLength * 0.18] as Point,
    book: [0, p.legHeight, -p.tableLength * 0.14] as Point,
  };
}

// 只按默认视角沿桌边退让。旋转、平移和手动缩放时不移动家具。
export function fitGroundReference(
  kind: 'chair' | 'stool' | 'slippers', [x, y, z]: Point,
  tableHeight: number, radius: number, width: number, height: number,
): Point {
  if (!width || !height) return [x, y, z];
  const { aspect, home } = previewLayout(width, height, radius);
  const view = new Vector3(...HOME_DIRECTION).normalize();
  const right = new Vector3(view.z, 0, -view.x).normalize();
  const slope = Math.tan(MathUtils.degToRad(HOME_FOV / 2)) * aspect * 0.94;
  if (kind === 'slippers') {
    // 为错开的两只拖鞋留出地面空间，避免落到参数栏下。
    const normal = right.clone().addScaledVector(view, slope);
    const extent = slipperMargin * (Math.abs(normal.x) + Math.abs(normal.z));
    const limit = slope * home - normal.y * (7 - tableHeight / 2) - extent;
    const along = normal.z < 0 ? Math.max(z, (limit - normal.x * x) / normal.z) : z;
    // 短而宽的桌子旁空间不足时，将拖鞋收至两腿之间，同时避开画面底边。
    // 可视区域较窄时，给左下角的视图按钮留出 72 px。
    const bottomPadding = aspect * height < 600 ? 72 : height * 0.03;
    const slopeY = Math.tan(MathUtils.degToRad(HOME_FOV / 2)) * (1 - 2 * bottomPadding / height);
    const bottom = right.cross(view).addScaledVector(view, slopeY);
    const floor = slopeY * home + bottom.y * tableHeight / 2 - slipperMargin * (bottom.x + bottom.z);
    if (along <= 0 && bottom.x * x + bottom.z * along <= floor) return [x, y, along];
    return [Math.min(x, limit / normal.x, floor / bottom.x), y, 0];
  }
  // 左侧视锥平面向内留出 3% 画幅，求椅背最左上角在平面内的最大 Z。
  const normal = right.addScaledVector(view, -slope);
  const [depth, high, halfWidth] = kind === 'stool' ? [40, 78, 20] : [50, 82, 22];
  const margin = slope * home + normal.x * (x - depth) + normal.y * (high - tableHeight / 2);
  return [x, y, Math.min(z, -margin / normal.z - halfWidth)];
}

// 在桌子局部坐标系里比较相机和家具的水平朝向。正上方观察时不需要淡化。
export function furnitureVisibility(cameraX: number, cameraZ: number, [front, , z]: Point, depth: number) {
  const x = front - depth / 2;
  const distance = Math.hypot(cameraX, cameraZ);
  if (distance < 0.01) return 1;
  const facing = (cameraX * x + cameraZ * z) / (distance * Math.hypot(x, z));
  return 1 - 0.9 * MathUtils.smoothstep(facing, -0.2, 0.65);
}
