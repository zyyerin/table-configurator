import { useEffect, type RefObject } from 'react';
import type { Group, Object3D } from 'three';
import { useThree } from '@react-three/fiber';
import { posterCamera } from '../tableView';

interface SnapshotProps {
  centerY: number;
  radius: number;
  model: RefObject<Group>;
  references: RefObject<Group>;
  finishTransition: () => void;
}

export function SnapshotHelper({ centerY, radius, model, references, finishTransition }: SnapshotProps) {
  const { gl, scene, camera } = useThree();

  useEffect(() => {
    const handleSnapshot = (event: Event) => {
      if (!model.current) return;
      const { callback } = (event as CustomEvent<{ callback: (dataUrl: string) => void }>).detail;
      const grid = scene.getObjectByName('floor-grid');
      const guides = [grid, references.current].filter((guide): guide is Object3D => !!guide?.visible);
      const canvas = gl.domElement;
      const snapshot = posterCamera(centerY, radius, canvas.width / canvas.height, model.current);
      try {
        finishTransition();
        for (const guide of guides) guide.visible = false;
        gl.render(scene, snapshot);
        callback(canvas.toDataURL('image/png'));
      } finally {
        for (const guide of guides) guide.visible = true;
        gl.render(scene, camera);
      }
    };

    window.addEventListener('capture-perfect-snapshot', handleSnapshot);
    return () => window.removeEventListener('capture-perfect-snapshot', handleSnapshot);
  }, [gl, scene, camera, centerY, radius, model, references, finishTransition]);

  return null;
}
