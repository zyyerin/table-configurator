import { useLayoutEffect, useMemo, useRef } from 'react';
import { Line } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { Color, Group, MathUtils, Vector3 } from 'three';
import type { LineSegments2 } from 'three-stdlib';
import { adaptiveInk } from '../outlineContrast';
import { outlines } from '../referenceOutlines';
import { BOOK_ANGLE, CLOCK_ANGLE, fitGroundReference, furnitureVisibility, referenceLayout, type Point } from '../scaleLayout';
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
  ground: 'chair' | 'sofa' | 'stool' | 'slippers';
  item: { outline: Point[]; detail: Point[]; silhouette?: Point[] };
  floor: Point;
  top: Point;
  angle?: number;
}

const groundDepth = { chair: 50, sofa: 80, stool: 40 };

function Setting({ active, ground, item, floor, top, angle = 0 }: SettingProps) {
  const floorLines = useRef<LineSegments2>(null);
  const floorDetails = useRef<LineSegments2>(null);
  const objectLines = useRef<LineSegments2>(null);
  const objectDetails = useRef<LineSegments2>(null);
  const cupSides = useRef<LineSegments2>(null);
  const group = useRef<Group>(null);
  const eye = useMemo(() => new Vector3(), []);
  const invalidate = useThree(state => state.invalidate);
  const fade = useRef({ start: 0, from: Number(active), value: Number(active) });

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
    // 拖鞋始终在地面，不会像座椅靠背一样遮挡桌板。
    const opacity = ground === 'slippers' ? 0.54 : 0.42 * furnitureVisibility(eye.x, eye.z, floor, groundDepth[ground]);
    floorLines.current!.material.opacity = mix.value * opacity;
    floorDetails.current!.material.opacity = mix.value * opacity * 0.6;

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
        <Line ref={floorLines} {...lineProps} color={furnitureInk} lineWidth={1.2} points={outlines[ground].outline} />
        <Line ref={floorDetails} {...lineProps} color={furnitureInk} lineWidth={1.2} points={outlines[ground].detail} />
      </group>
      <group position={top} rotation-y={angle}>
        <Line ref={objectLines} {...lineProps} {...itemProps} renderOrder={3} points={item.outline} />
        <Line ref={objectDetails} {...lineProps} {...itemProps} points={item.detail} />
        {item.silhouette && (
          <Line ref={cupSides} {...lineProps} {...itemProps} points={item.silhouette} />
        )}
      </group>
    </group>
  );
}

export function ScaleReferences({ parameters, footX, radius }: ReferenceProps) {
  const { width, height } = useThree(state => state.size);
  const layout = referenceLayout(parameters, footX);
  const chair = fitGroundReference('chair', layout.chair, parameters.legHeight, radius, width, height);
  const stool = fitGroundReference('stool', layout.stool, parameters.legHeight, radius, width, height);
  const slippers = fitGroundReference('slippers', layout.slippers, parameters.legHeight, radius, width, height);
  return (
    <>
      <Setting active={layout.scene === 'lounge'} ground="sofa" item={outlines.book}
        floor={layout.sofa} top={layout.book} angle={BOOK_ANGLE} />
      <Setting active={layout.scene === 'side'} ground="slippers" item={outlines.clock}
        floor={slippers} top={layout.clock} angle={CLOCK_ANGLE} />
      <Setting active={layout.scene === 'dining'} ground="chair" item={outlines.mug} floor={chair} top={layout.mug} />
      <Setting active={layout.scene === 'bar'} ground="stool" item={outlines.glass} floor={stool} top={layout.glass} />
    </>
  );
}
