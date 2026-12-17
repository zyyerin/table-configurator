import { CylinderGeometry, ExtrudeGeometry, MathUtils, Matrix4, Shape, Vector2 } from 'three';
import type { TableParameters } from './types.ts';

// 本地模型使用厘米，渲染时只在整个模型的根节点换算为米。
export const CM_TO_M = 0.01;
const CURVE_SEGMENTS = 12;
const BEVEL = 0.12; // 1.2 mm
const MOUNT_MARGIN = 0.1; // 1 mm

export function tableProfile(width: number, length: number, roundedCorners: number) {
  const halfWidth = width / 2;
  const halfLength = length / 2;
  const r = Math.min(halfWidth, halfLength) * roundedCorners / 100;
  const x = halfWidth - r;
  const z = halfLength - r;
  const shape = new Shape();
  shape.moveTo(-x, -halfLength);
  shape.lineTo(x, -halfLength);
  shape.absarc(x, -z, r, -Math.PI / 2, 0, false);
  shape.lineTo(halfWidth, z);
  shape.absarc(x, z, r, 0, Math.PI / 2, false);
  shape.lineTo(-x, halfLength);
  shape.absarc(-x, z, r, Math.PI / 2, Math.PI, false);
  shape.lineTo(-halfWidth, -z);
  shape.absarc(-x, -z, r, Math.PI, 1.5 * Math.PI, false);
  shape.closePath();

  // 圆弧端点和直线端点可能只差浮点误差。极短边会使挤出的倒角方向翻转。
  const outline = shape.getPoints(CURVE_SEGMENTS).filter((point, i, points) =>
    i === 0 || point.distanceToSquared(points[i - 1]) > 1e-16);
  outline[outline.length - 1] = outline[0];

  return {
    shape: new Shape(outline), halfWidth, halfLength, cornerRadius: r, outline,
    outerRadius: Math.hypot(x, z) + r,
  };
}

type Profile = ReturnType<typeof tableProfile>;

// 对凸轮廓的每条实际渲染边求内缩半平面，沿原安装点到中心的射线寻找最小退让量。
// 轮廓逆时针排列，边的右法线朝外。极短的弧线连接段不构成有效边。
function mountPosition({ halfWidth, halfLength, outline }: Profile, topRadius: number) {
  const mount = new Vector2(halfWidth, halfLength).multiplyScalar(0.65);
  let scale = 1;
  const clearance = topRadius + BEVEL + MOUNT_MARGIN + 1e-4; // 为 Float32 顶点留出余量
  for (let i = 1; i < outline.length; i++) {
    const a = outline[i - 1];
    const b = outline[i];
    const nx = b.y - a.y;
    const nz = a.x - b.x;
    const edgeLength = Math.hypot(nx, nz);
    const projection = nx * mount.x + nz * mount.y;
    if (edgeLength < 1e-8 || projection <= 0) continue;
    scale = Math.min(scale, (nx * a.x + nz * a.y - clearance * edgeLength) / projection);
  }
  return mount.multiplyScalar(scale);
}

type LegDimensions = Pick<TableParameters,
  'legHeight' | 'tableThickness' | 'legWidth' | 'legMinWidth' | 'legTiltAngle'>;

export function tableClearance({ legHeight, tableThickness }: Pick<LegDimensions, 'legHeight' | 'tableThickness'>) {
  return legHeight - tableThickness;
}

export function tableLayout(profile: Profile, dimensions: LegDimensions) {
  const { legHeight: height, legWidth, legMinWidth, legTiltAngle } = dimensions;
  const clearance = tableClearance(dimensions);
  const mount = mountPosition(profile, legWidth / 2);
  const offset = clearance * Math.tan(legTiltAngle * Math.PI / 180) / Math.SQRT2;
  const footRadius = Math.hypot(mount.x + offset, mount.y + offset) + legMinWidth / 2;

  // 绕 Y 轴每次转 90°，从 +X、+Z 象限开始。四条腿共用同一份几何体。
  const legs = [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([sx, sz], index) => ({
    x: sx * mount.x,
    z: sz * mount.y,
    footX: sx * (mount.x + offset),
    footZ: sz * (mount.y + offset),
    yaw: index * Math.PI / 2,
  }));

  // 以半高处为球心，覆盖桌板和四只脚在任意自转角度下的轮廓。
  const radius = Math.hypot(Math.max(profile.outerRadius, footRadius), height / 2);
  return { legs, clearance, offset, radius };
}

export function createTabletop(profile: Profile, thickness: number) {
  const geometry = new ExtrudeGeometry(profile.shape, {
    // 负偏移将倒角收进原轮廓，补偿上下两端各自增加的厚度。
    depth: thickness - 2 * BEVEL,
    bevelThickness: BEVEL, bevelSize: BEVEL, bevelOffset: -BEVEL,
    bevelSegments: 3, curveSegments: CURVE_SEGMENTS,
  });
  // 把挤出方向从 +Z 转到 +Y，底面原点位于板底中心。
  geometry.translate(0, 0, BEVEL);
  geometry.rotateX(-Math.PI / 2);

  // 挤出几何体每个三角形都有独立法线。按圆角中心与倒角高度求连续法线，
  // 让高光跨越相邻面片，同时保持上下平面法线竖直。
  const position = geometry.getAttribute('position');
  const normal = geometry.getAttribute('normal');
  const cx = profile.halfWidth - profile.cornerRadius;
  const cz = profile.halfLength - profile.cornerRadius;
  const outward = new Vector2();
  for (let i = 0; i < position.count; i++) {
    const x = position.getX(i);
    const y = position.getY(i);
    const z = position.getZ(i);
    if (y < 1e-5 || y > thickness - 1e-5) {
      normal.setXYZ(i, 0, y < thickness / 2 ? -1 : 1, 0);
      continue;
    }
    const ny = (y - MathUtils.clamp(y, BEVEL, thickness - BEVEL)) / BEVEL;
    outward.set(x - MathUtils.clamp(x, -cx, cx), z - MathUtils.clamp(z, -cz, cz));
    outward.setLength(Math.sqrt(1 - ny * ny));
    normal.setXYZ(i, outward.x, ny, outward.y);
  }
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}

export function createLeg(clearance: number, offset: number, topDiameter: number, footDiameter: number) {
  const geometry = new CylinderGeometry(topDiameter / 2, footDiameter / 2, clearance, 32);
  // 水平圆环随高度线性平移。顶部中心 (0,H,0)，底部中心 (offset,0,offset)。
  // applyMatrix4 同时用逆转置矩阵变换法线，保留水平端面和连续的侧面光照。
  const slope = offset / clearance;
  geometry.applyMatrix4(new Matrix4().set(
    1, -slope, 0, offset / 2,
    0,      1, 0, clearance / 2,
    0, -slope, 1, offset / 2,
    0,      0, 0, 1,
  ));
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
  return geometry;
}
