import { useLayoutEffect, useMemo, useRef } from 'react';
import { Line } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { Color, Group, MathUtils, Vector3 } from 'three';
import type { LineSegments2 } from 'three-stdlib';
import { adaptiveInk } from '../outlineContrast';
import { outlines } from '../referenceOutlines';
import { BOOK_ANGLE, fitChair, furnitureVisibility, referenceLayout, type Point } from '../scaleLayout';
import type { TableParameters } from '../types';

const furnitureInk = new Color('#8995A3');
const objectInk = new Color('#718096');
const itemProps = { color: objectInk, lineWidth: 1.4, renderOrder: 4 };
const lineProps = {
  segments: true, transparent: true, toneMapped: false, depthTest: true, depthWrite: false,
  raycast: () => null, renderOrder: 2,
};

interface ReferenceProps {
  parameters: TableParameters;
  footX: number;
  radius: number;
}

interface SettingProps {
  active: boolean;
  seat: 'chair' | 'sofa';
  floor: Point;
  top: Point;
}

function Setting({ active, seat, floor, top }: SettingProps) {
  const floorLines = useRef<LineSegments2>(null);
  const floorDetails = useRef<LineSegments2>(null);
  const objectLines = useRef<LineSegments2>(null);
  const objectDetails = useRef<LineSegments2>(null);
  const cupSides = useRef<LineSegments2>(null);
  const group = useRef<Group>(null);
  const eye = useMemo(() => new Vector3(), []);
  const invalidate = useThree(state => state.invalidate);
  const fade = useRef({ start: 0, from: Number(active), value: Number(active) });
  const item = seat === 'chair' ? outlines.mug : outlines.book;

  useLayoutEffect(() => adaptiveInk(objectLines.current!, objectDetails.current!, cupSides.current), []);

  useLayoutEffect(() => {
    const current = fade.current;
    const instant = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    current.from = instant ? Number(active) : current.value;
    current.start = performance.now();
    invalidate();
  }, [active, invalidate]);

  useFrame(({ camera }) => {
    if (!group.current) return;
    const mix = fade.current;
    const t = MathUtils.smoothstep(performance.now() - mix.start, 0, 300);
    mix.value = MathUtils.lerp(mix.from, Number(active), t);
    if (t < 1 && mix.from !== Number(active)) invalidate();
    group.current.visible = mix.value > 0;
    if (!group.current.visible || !group.current.parent?.visible) return;

    group.current.worldToLocal(eye.copy(camera.position));
    const opacity = mix.value * furnitureVisibility(eye.x, eye.z, floor, seat === 'chair' ? 50 : 80);
    floorLines.current!.material.opacity = opacity * 0.42;
    floorDetails.current!.material.opacity = opacity * 0.42 * 0.6;

    objectLines.current!.material.opacity = mix.value * 0.65;
    objectDetails.current!.material.opacity = mix.value * 0.65 * 0.6;
    if (cupSides.current) {
      cupSides.current.rotation.y = Math.atan2(eye.x - top[0], eye.z - top[2]);
      cupSides.current.material.opacity = mix.value * 0.65;
    }
  });

  return (
    <group ref={group}>
      <group position={floor}>
        <Line ref={floorLines} {...lineProps} color={furnitureInk} lineWidth={1.2} points={outlines[seat].outline} />
        <Line ref={floorDetails} {...lineProps} color={furnitureInk} lineWidth={1.2} points={outlines[seat].detail} />
      </group>
      <group position={top} rotation-y={seat === 'sofa' ? BOOK_ANGLE : 0}>
        <Line ref={objectLines} {...lineProps} {...itemProps} renderOrder={3} points={item.outline} />
        <Line ref={objectDetails} {...lineProps} {...itemProps} points={item.detail} />
        {seat === 'chair' && (
          <Line ref={cupSides} {...lineProps} {...itemProps} points={outlines.mug.silhouette} />
        )}
      </group>
    </group>
  );
}

export function ScaleReferences({ parameters, footX, radius }: ReferenceProps) {
  const { width, height } = useThree(state => state.size);
  const layout = referenceLayout(parameters, footX);
  const chair = fitChair(layout.chair, parameters.legHeight, radius, width, height);
  return (
    <>
      <Setting active={layout.dining} seat="chair" floor={chair} top={layout.mug} />
      <Setting active={!layout.dining} seat="sofa" floor={layout.sofa} top={layout.book} />
    </>
  );
}
