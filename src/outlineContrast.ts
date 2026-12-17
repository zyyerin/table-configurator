import { FramebufferTexture, MathUtils, Vector2, Vector3 } from 'three';
import type { LineSegments2 } from 'three-stdlib';

// 金属桌面的明暗取决于当前视角和反射。仅复制物品附近的一小块像素，
// 在线条着色器内判断背景亮度，无需读取到 CPU，也不增加场景渲染次数。
export function adaptiveInk(main: LineSegments2, detail: LineSegments2, sides: LineSegments2 | null) {
  const size = 192;
  const patch = new FramebufferTexture(size, size);
  const origin = new Vector2();
  const center = new Vector3();
  const before = main.onBeforeRender;
  main.onBeforeRender = function (...args) {
    before.apply(this, args);
    const [gl, , camera] = args;
    const { width, height } = gl.domElement;
    if (width < size || height < size) return;
    center.setFromMatrixPosition(main.matrixWorld).project(camera);
    origin.set(
      MathUtils.clamp(Math.round((center.x + 1) * width / 2 - size / 2), 0, width - size),
      MathUtils.clamp(Math.round((center.y + 1) * height / 2 - size / 2), 0, height - size),
    );
    gl.copyFramebufferToTexture(origin, patch);
  };

  const lines = sides ? [main, detail, sides] : [main, detail];
  const originals = lines.map(({ material }) => material.fragmentShader);
  for (const { material } of lines) {
    material.uniforms.paper = { value: patch };
    material.uniforms.paperOrigin = { value: origin };
    material.fragmentShader = `
      uniform sampler2D paper;
      uniform vec2 paperOrigin;
    ` + material.fragmentShader.replace('#include <tonemapping_fragment>', /* glsl */ `
      vec2 uv = (gl_FragCoord.xy - paperOrigin) / ${size}.0;
      vec3 background = texture2D(paper, uv).rgb;
      float lightness = dot(background, vec3(0.2126, 0.7152, 0.0722));
      vec3 darkInk = mix(vec3(0.05, 0.08, 0.13), diffuse, smoothstep(0.66, 0.81, lightness));
      gl_FragColor.rgb = mix(vec3(0.82, 0.89, 0.97), darkInk, smoothstep(0.55, 0.64, lightness));
    `);
    material.needsUpdate = true;
  }

  return () => {
    main.onBeforeRender = before;
    lines.forEach(({ material }, i) => {
      material.fragmentShader = originals[i];
      delete material.uniforms.paper;
      delete material.uniforms.paperOrigin;
      material.needsUpdate = true;
    });
    patch.dispose();
  };
}
