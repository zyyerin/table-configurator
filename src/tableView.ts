import { Box3, MathUtils, Matrix4, Mesh, PerspectiveCamera, Vector3, type Group } from 'three';

export const PANEL_WIDTH = 420;
export const HOME_FOV = 50;
export const HOME_DIRECTION: [number, number, number] = [2.25, 1.55, 2];

// 包围球在透视相机中的切线半角为 asin(radius / distance)。
// 以实际可见区域的短边为准，给桌脚和桌面边缘留白。
export function fitDistance(radius: number, fov: number, aspect: number, fill = 0.8) {
  const halfAngle = Math.atan(Math.tan(MathUtils.degToRad(fov / 2)) * Math.min(1, aspect) * fill);
  return radius / Math.sin(halfAngle);
}

export function previewLayout(width: number, height: number, radius: number, fov = HOME_FOV) {
  const covered = Math.min(PANEL_WIDTH + 16, width * 0.75);
  const aspect = (width - covered) / height;
  return { covered, aspect, home: fitDistance(radius, fov, aspect, 0.84) };
}

export function framePreview(camera: PerspectiveCamera, width: number, height: number, radius: number) {
  const { covered, home } = previewLayout(width, height, radius, camera.getEffectiveFOV());
  camera.setViewOffset(width, height, covered / 2, 0, width, height);
  return { home };
}

export function posterCamera(centerY: number, radius: number, aspect: number, model: Group) {
  const camera = new PerspectiveCamera(30, aspect, 0.01, 100);
  const distance = fitDistance(radius, camera.fov, aspect, 0.9);
  camera.position.set(2.8, 1.95, 2.8).setLength(distance);
  camera.position.y += centerY;
  camera.lookAt(0, centerY, 0);
  // 海报只截取当前姿态。按投影后的网格边界取景，让横桌、窄桌都保留相同的最小留白。
  camera.updateMatrixWorld();
  model.updateWorldMatrix(true, true);
  const projection = new Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
  const clip = new Matrix4();
  const bounds = new Box3();
  const point = new Vector3();
  model.traverse(child => {
    if (!(child instanceof Mesh)) return;
    const positions = child.geometry.getAttribute('position');
    clip.multiplyMatrices(projection, child.matrixWorld);
    for (let i = 0; i < positions.count; i++) {
      bounds.expandByPoint(point.fromBufferAttribute(positions, i).applyMatrix4(clip));
    }
  });
  const size = bounds.getSize(new Vector3());
  const extent = Math.max(size.x, size.y);
  if (extent > 0) {
    const center = bounds.getCenter(new Vector3());
    // 投影坐标范围为 [-1, 1]，视口偏移从左上角起算，Y 轴方向相反。
    camera.zoom = 2 * 0.82 / extent;
    camera.setViewOffset(aspect, 1, center.x * camera.zoom * aspect / 2, -center.y * camera.zoom / 2, aspect, 1);
  }
  return camera;
}
