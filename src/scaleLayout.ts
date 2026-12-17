import { MathUtils, Vector3 } from 'three';
import { HOME_DIRECTION, HOME_FOV, previewLayout } from './tableView.ts';
import { DINING_HEIGHT, type TableParameters } from './types.ts';

export type Point = [number, number, number];
export const BOOK_ANGLE = MathUtils.degToRad(8);

// 地面家具的原点在前沿正中，面朝 +X。所有坐标都是相对于桌子中心的厘米值。
export function referenceLayout(p: TableParameters, footX: number) {
  const edge = p.tableWidth / 2;
  // 锥形腿的外侧是线性的，用最远轴心和较大半径保守地避让整条腿。
  const outside = Math.abs(footX) + Math.max(p.legWidth, p.legMinWidth) / 2;
  // 短桌居中，长桌靠近左侧座位，让默认视角能同时看到椅背和部分座面。
  const chairZ = Math.min((p.tableLength - 80) * 0.7, p.tableLength / 2 - 27);
  return {
    dining: p.legHeight >= DINING_HEIGHT,
    chair: [-Math.max(edge + 4, outside + 3), 0, chairZ] as Point,
    sofa: [-Math.max(edge + 30, outside + 3), 0, -30] as Point,
    mug: [p.tableWidth * 0.16, p.legHeight, -p.tableLength * 0.18] as Point,
    book: [0, p.legHeight, -p.tableLength * 0.14] as Point,
  };
}

// 只根据默认构图沿桌边退让。旋转、平移和手动缩放时椅子不跟着镜头移动。
export function fitChair([x, y, z]: Point, tableHeight: number, radius: number, width: number, height: number): Point {
  if (!width || !height) return [x, y, z];
  const { aspect, home } = previewLayout(width, height, radius);
  const view = new Vector3(...HOME_DIRECTION).normalize();
  const right = new Vector3(view.z, 0, -view.x).normalize();
  // 左侧视锥平面向内留出 3% 画幅，求椅背最左上角在平面内的最大 Z。
  const slope = Math.tan(MathUtils.degToRad(HOME_FOV / 2)) * aspect * 0.94;
  const normal = right.addScaledVector(view, -slope);
  const margin = slope * home + normal.x * (x - 50) + normal.y * (82 - tableHeight / 2);
  return [x, y, Math.min(z, -margin / normal.z - 22)];
}

// 在桌子局部坐标系里比较相机和家具的水平朝向。正上方观察时不需要淡化。
export function furnitureVisibility(cameraX: number, cameraZ: number, [front, , z]: Point, depth: number) {
  const x = front - depth / 2;
  const distance = Math.hypot(cameraX, cameraZ);
  if (distance < 0.01) return 1;
  const facing = (cameraX * x + cameraZ * z) / (distance * Math.hypot(x, z));
  return 1 - 0.9 * MathUtils.smoothstep(facing, -0.2, 0.65);
}
