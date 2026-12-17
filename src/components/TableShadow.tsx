import { useLayoutEffect, useMemo } from 'react';
import { Vector2 } from 'three';

interface ShadowProps {
  width: number;
  length: number;
  clearance: number;
  footX: number;
  footZ: number;
  footDiameter: number;
}

// 在同一张地面上计算桌板的漫影和四只脚的接触阴影。
// 所有距离均为模型局部厘米，利用四脚对称性只计算最近一只脚。
const vertexShader = /* glsl */ `
  varying vec2 ground;
  void main() {
    ground = position.xy;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const fragmentShader = /* glsl */ `
  varying vec2 ground;
  uniform vec2 spread;
  uniform vec2 foot;
  uniform float radius;

  void main() {
    vec2 p = abs(ground);
    vec2 uv = p / spread;
    float ambient = 0.14 * exp(-dot(uv, uv));
    float distanceToFoot = max(length(p - foot) - radius, 0.0);
    float contact = 0.43 * exp(-distanceToFoot / 1.2)
                  + 0.16 * exp(-distanceToFoot / 5.0);
    gl_FragColor = vec4(0.065, 0.075, 0.095, ambient + contact);
  }
`;

export function TableShadow({ width, length, clearance, footX, footZ, footDiameter }: ShadowProps) {
  const x = width * 0.46 + clearance * 0.14;
  const y = length * 0.46 + clearance * 0.14;
  // Three.js 会缓存已编译程序的 uniforms 引用，调参时只更新原对象的值。
  const uniforms = useMemo(() => ({
    spread: { value: new Vector2() },
    foot: { value: new Vector2() },
    radius: { value: 0 },
  }), []);

  useLayoutEffect(() => {
    uniforms.spread.value.set(x, y);
    uniforms.foot.value.set(footX, footZ);
    uniforms.radius.value = footDiameter / 2;
  }, [uniforms, x, y, footX, footZ, footDiameter]);

  return (
    <mesh rotation-x={-Math.PI / 2}>
      <planeGeometry args={[2 * Math.max(x * 2.4, footX + 30), 2 * Math.max(y * 2.4, footZ + 30)]} />
      <shaderMaterial vertexShader={vertexShader} fragmentShader={fragmentShader}
        uniforms={uniforms} transparent depthWrite={false} toneMapped={false} />
    </mesh>
  );
}
