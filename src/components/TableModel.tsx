import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { OrbitControls } from 'three-stdlib';
import { useTableStore } from '../store/tableStore';
import { CM_TO_M, createLeg, createTabletop, tableLayout, tableProfile } from '../tableGeometry';
import { framePreview, HOME_DIRECTION } from '../tableView';
import { SnapshotHelper } from './SnapshotHelper';
import type { TableParameters } from '../types';
import { ScaleReferences } from './ScaleReferences';
import { TableShadow } from './TableShadow';

function useTableCamera(centerY: number, radius: number, turntable: RefObject<THREE.Group>) {
  const invalidate = useThree(state => state.invalidate);
  const camera = useThree(state => state.camera);
  const { width, height } = useThree(state => state.size);
  const controls = useThree(state => state.controls) as OrbitControls | null;
  const previousHome = useRef<number | null>(null);

  useLayoutEffect(() => {
    if (!(camera instanceof THREE.PerspectiveCamera) || !controls || controls.object !== camera
        || width <= 0 || height <= 0) return;

    const { home } = framePreview(camera, width, height, radius);
    controls.maxDistance = Math.max(8, home * 1.5);

    const frame = (reset: boolean) => {
      const direction = camera.position.clone().sub(controls.target);
      const oldHome = previousHome.current;
      // 尺寸变化沿用当前观察方向，保留手动缩放比例，避免连续拖动时镜头跳变。
      const distance = reset || !oldHome ? home : direction.length() * home / oldHome;
      if (reset) {
        // 清空上一次拖动残留的阻尼，再恢复物体朝向和镜头。
        const damping = controls.enableDamping;
        controls.enableDamping = false;
        controls.update();
        controls.enableDamping = damping;
        direction.set(...HOME_DIRECTION);
        if (turntable.current) turntable.current.rotation.y = 0;
      }
      controls.target.set(0, centerY, 0);
      camera.position.copy(controls.target).add(direction.setLength(distance));
      controls.update();
      previousHome.current = home;
      invalidate();
    };

    frame(previousHome.current === null);
    const reset = () => frame(true);
    window.addEventListener('reset-view', reset);
    return () => {
      window.removeEventListener('reset-view', reset);
      camera.clearViewOffset();
    };
  }, [camera, controls, width, height, centerY, radius, turntable, invalidate]);
}

function useGeometryDisposal(geometry: THREE.BufferGeometry) {
  useEffect(() => () => geometry.dispose(), [geometry]);
}

function useTableMaterial(kind: TableParameters['material'], plasticColor: string) {
  const invalidate = useThree(state => state.invalidate);
  const target = useMemo(() => {
    const finish = {
      titanium: { color: '#80858B', metalness: 0.95, roughness: 0.38, envMapIntensity: 1 },
      bronze: { color: '#AB713D', metalness: 0.92, roughness: 0.32, envMapIntensity: 1 },
      plastic: { color: plasticColor, metalness: 0, roughness: 0.48, envMapIntensity: 0.24 },
      stainless_steel: { color: '#C6D0DB', metalness: 1, roughness: 0.18, envMapIntensity: 1 },
    }[kind];
    return { ...finish, color: new THREE.Color(finish.color) };
  }, [kind, plasticColor]);

  const [surface] = useState(() => new THREE.MeshStandardMaterial(target));
  const fade = useRef<{ from: typeof target; start: number } | null>(null);
  useEffect(() => () => surface.dispose(), [surface]);

  useLayoutEffect(() => {
    // 快速连续切换时从画面上的当前值开始，避免退回上一个预设。
    const { color, metalness, roughness, envMapIntensity } = surface;
    fade.current = {
      from: { color: color.clone(), metalness, roughness, envMapIntensity },
      start: performance.now(),
    };
    invalidate();
  }, [target, surface, invalidate]);

  const finishTransition = useCallback(() => {
    surface.setValues(target);
    fade.current = null;
  }, [surface, target]);

  useFrame(() => {
    if (!fade.current) return;
    const { from, start } = fade.current;
    const elapsed = performance.now() - start;
    if (elapsed >= 300) return finishTransition();
    const t = THREE.MathUtils.smoothstep(elapsed, 0, 300);
    surface.color.lerpColors(from.color, target.color, t);
    surface.metalness = THREE.MathUtils.lerp(from.metalness, target.metalness, t);
    surface.roughness = THREE.MathUtils.lerp(from.roughness, target.roughness, t);
    surface.envMapIntensity = THREE.MathUtils.lerp(from.envMapIntensity, target.envMapIntensity, t);
    invalidate();
  });

  return { surface, finishTransition };
}

interface TableModelProps {
  rotating: boolean;
  showReferences: boolean;
}

export function TableModel({ rotating, showReferences }: TableModelProps) {
  const invalidate = useThree(state => state.invalidate);
  const product = useRef<THREE.Group>(null);
  const references = useRef<THREE.Group>(null);
  const meshRef = useRef<THREE.Group>(null);
  const parameters = useTableStore(state => state.parameters);
  const {
    tableWidth, tableLength, tableThickness, roundedCorners,
    legHeight, legWidth, legMinWidth, legTiltAngle, material, plasticColor,
  } = parameters;

  const profile = useMemo(() => tableProfile(tableWidth, tableLength, roundedCorners),
    [tableWidth, tableLength, roundedCorners]);
  const { legs, clearance, offset, radius } = useMemo(() => tableLayout(profile, {
    legHeight, tableThickness, legWidth, legMinWidth, legTiltAngle,
  }), [profile, legHeight, tableThickness, legWidth, legMinWidth, legTiltAngle]);

  const tabletop = useMemo(() => createTabletop(profile, tableThickness), [profile, tableThickness]);
  const leg = useMemo(() => createLeg(clearance, offset, legWidth, legMinWidth),
    [clearance, offset, legWidth, legMinWidth]);
  useGeometryDisposal(tabletop);
  useGeometryDisposal(leg);

  const centerY = legHeight * CM_TO_M / 2;
  const viewRadius = radius * CM_TO_M;
  useTableCamera(centerY, viewRadius, meshRef);
  const { surface, finishTransition } = useTableMaterial(material, plasticColor);

  useLayoutEffect(() => {
    if (rotating) invalidate();
  }, [rotating, invalidate]);

  useFrame((state, delta) => {
    if (!rotating || !meshRef.current) return;
    // 按秒旋转；切回后台标签页或按需渲染唤醒时，不补转停留的时间。
    meshRef.current.rotation.y += Math.min(delta, 0.1) * (2 * Math.PI / 40);
    state.invalidate();
  });

  return (
    <>
      <group ref={meshRef} scale={CM_TO_M}>
        <group ref={product}>
          <mesh geometry={tabletop} position={[0, clearance, 0]} material={surface} />
          {legs.map(({ x, z, yaw }) => (
            <mesh key={yaw} geometry={leg} position={[x, 0, z]} rotation={[0, yaw, 0]} material={surface} />
          ))}
        </group>
        <TableShadow width={tableWidth} length={tableLength} clearance={clearance}
          footX={legs[0].footX} footZ={legs[0].footZ} footDiameter={legMinWidth} />
        <group ref={references} visible={showReferences}>
          <ScaleReferences parameters={parameters} footX={legs[0].footX} radius={radius} />
        </group>
      </group>
      <SnapshotHelper model={product} references={references} centerY={centerY} radius={viewRadius}
        finishTransition={finishTransition} />
    </>
  );
}
