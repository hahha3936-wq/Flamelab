/* ============================================================
   FlameLab · 火焰粒子着色器系统
   对照提示词 4.0 首屏：火焰开场
   自定义 ShaderMaterial，粒子有真实火焰运动轨迹：
   - 中心上升快、边缘上升慢
   - 顶部随机飘散与消亡
   - 颜色从白芯 → 琥珀金 → 深红边缘
   - 鼠标力场偏移（可"拨动"火焰）
   提供 createFireSystem({count, intensity}) 工厂函数
   ============================================================ */

import * as THREE from 'three';

/* ---------- 顶点着色器 ----------
   每个粒子用 aSeed 生成各异的运动：
   - aLife: 0~1 生命周期，循环
   - aSpeed: 上升速度
   - aSpread: 水平扩散幅度
   - aSize: 粒子基础尺寸
   uPhase 控制整体生命周期推进（由 hero-scene 注入）
*/
const fireVertexShader = /* glsl */`
  uniform float uTime;
  uniform float uPhase;          // 整体强度 0~1（点燃动画用）
  uniform float uMouseForce;     // 鼠标拨动力度
  uniform vec2  uMouseDir;       // 鼠标拨动方向
  uniform float uPixelRatio;
  uniform float uIntensity;      // 火焰强度（稳定后调节大小）

  attribute float aSeed;
  attribute float aSpeed;
  attribute float aSpread;
  attribute float aSize;
  attribute float aOffset;       // 生命周期偏移，使粒子不同步

  varying float vLife;           // 0~1 生命周期，传给片元
  varying float vGlow;

  void main() {
    // 生命周期循环：基于 time + offset
    float life = fract(uTime * aSpeed * 0.15 + aOffset);
    vLife = life;

    // 上升高度（life 越大越高）
    float height = life * 3.5;

    // 水平扩散：越往上越散
    float spreadFactor = life * life;
    float angle = aSeed * 6.2831853;
    float radius = aSpread * spreadFactor * (0.6 + sin(uTime * 2.0 + aSeed * 10.0) * 0.2);
    float xOffset = cos(angle) * radius;
    float zOffset = sin(angle) * radius;

    // 中心收束：底部更聚拢
    float bottomTight = (1.0 - life) * 0.6;
    xOffset *= (1.0 - bottomTight * 0.5);
    zOffset *= (1.0 - bottomTight * 0.5);

    // 顶部飘散抖动
    float flickerX = sin(uTime * 8.0 + aSeed * 20.0) * life * 0.15;
    float flickerZ = cos(uTime * 7.0 + aSeed * 15.0) * life * 0.15;

    vec3 pos = position;
    pos.x += xOffset + flickerX;
    pos.y += height;
    pos.z += zOffset + flickerZ;

    // 鼠标拨动力场：整体偏移
    pos.x += uMouseDir.x * uMouseForce * (0.3 + life * 0.5);
    pos.z += uMouseDir.y * uMouseForce * (0.3 + life * 0.5);

    vec4 mvPosition = modelViewMatrix * vec4(pos, 1.0);
    gl_Position = projectionMatrix * mvPosition;

    // 粒子大小：生命周期中段最大，两端小；受整体强度调节
    float sizeCurve = sin(life * 3.14159);
    float size = aSize * sizeCurve * uIntensity * uPhase;
    gl_PointSize = size * uPixelRatio * (300.0 / -mvPosition.z);

    vGlow = sizeCurve;
  }
`;

/* ---------- 片元着色器 ----------
   颜色随生命周期变化：
   - life 0~0.2: 白芯 (#fff8e7)
   - life 0.2~0.55: 琥珀金 (#f0c27f)
   - life 0.55~1: 深红边缘 (#8b2500)，逐渐淡出
*/
const fireFragmentShader = /* glsl */`
  uniform float uPhase;
  varying float vLife;
  varying float vGlow;

  void main() {
    vec2 uv = gl_PointCoord - 0.5;
    float d = length(uv);
    if (d > 0.5) discard;

    // 柔和边缘
    float alpha = smoothstep(0.5, 0.0, d);

    // 颜色随生命周期渐变
    vec3 whiteCore  = vec3(1.0, 0.97, 0.91);   // #fff8e7
    vec3 amber      = vec3(0.94, 0.76, 0.50);  // #f0c27f
    vec3 deepRed    = vec3(0.55, 0.14, 0.0);   // #8b2500

    vec3 color;
    if (vLife < 0.2) {
      color = mix(whiteCore, amber, vLife / 0.2);
    } else if (vLife < 0.55) {
      color = mix(amber, deepRed * 0.7 + amber * 0.3, (vLife - 0.2) / 0.35);
    } else {
      color = mix(deepRed * 0.7 + amber * 0.3, deepRed, (vLife - 0.55) / 0.45);
    }

    // 末端淡出
    float fadeOut = 1.0 - smoothstep(0.7, 1.0, vLife);
    alpha *= fadeOut * vGlow * uPhase;

    // 中心增亮
    color += vec3(smoothstep(0.3, 0.0, d) * 0.5 * vGlow);

    gl_FragColor = vec4(color, alpha);
  }
`;

/**
 * 创建火焰粒子系统
 * @param {object} opts
 * @param {number} opts.count 粒子数（默认 1200）
 * @param {number} opts.intensity 火焰强度 0~1
 * @returns {{ points: THREE.Points, material: THREE.ShaderMaterial, setPhase, setMouse, setIntensity, dispose }}
 */
export function createFireSystem(opts = {}) {
  const count = opts.count || 1200;
  const pixelRatio = Math.min(window.devicePixelRatio, 2);

  const geometry = new THREE.BufferGeometry();
  const positions = new Float32Array(count * 3);
  const seeds = new Float32Array(count);
  const speeds = new Float32Array(count);
  const spreads = new Float32Array(count);
  const sizes = new Float32Array(count);
  const offsets = new Float32Array(count);

  for (let i = 0; i < count; i++) {
    // 粒子初始位置在原点附近的小圆盘内
    const r = Math.random() * 0.4;
    const a = Math.random() * Math.PI * 2;
    positions[i * 3]     = Math.cos(a) * r;
    positions[i * 3 + 1] = Math.random() * 0.2;
    positions[i * 3 + 2] = Math.sin(a) * r;

    seeds[i]   = Math.random();
    speeds[i]  = 0.6 + Math.random() * 0.8;     // 上升速度
    spreads[i] = 0.15 + Math.random() * 0.35;   // 扩散幅度
    sizes[i]   = 8 + Math.random() * 16;        // 基础尺寸
    offsets[i] = Math.random();                 // 生命周期偏移
  }

  geometry.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute('aSeed',    new THREE.BufferAttribute(seeds, 1));
  geometry.setAttribute('aSpeed',   new THREE.BufferAttribute(speeds, 1));
  geometry.setAttribute('aSpread',  new THREE.BufferAttribute(spreads, 1));
  geometry.setAttribute('aSize',    new THREE.BufferAttribute(sizes, 1));
  geometry.setAttribute('aOffset',  new THREE.BufferAttribute(offsets, 1));

  const material = new THREE.ShaderMaterial({
    vertexShader: fireVertexShader,
    fragmentShader: fireFragmentShader,
    uniforms: {
      uTime:       { value: 0 },
      uPhase:      { value: 0 },          // 点燃动画：0→1
      uMouseForce: { value: 0 },
      uMouseDir:   { value: new THREE.Vector2(0, 0) },
      uPixelRatio: { value: pixelRatio },
      uIntensity:  { value: opts.intensity ?? 1.0 },
    },
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
  });

  const points = new THREE.Points(geometry, material);
  points.frustumCulled = false;

  return {
    points,
    material,
    setPhase(p) { material.uniforms.uPhase.value = p; },
    setIntensity(v) { material.uniforms.uIntensity.value = v; },
    setMouse(force, dirX, dirZ) {
      material.uniforms.uMouseForce.value = force;
      material.uniforms.uMouseDir.value.set(dirX, dirZ);
    },
    update(time) { material.uniforms.uTime.value = time; },
    dispose() {
      geometry.dispose();
      material.dispose();
    },
  };
}

/* 火焰颜色常量（供 hero-scene 等复用） */
export const FIRE_COLORS = {
  whiteCore: '#fff8e7',
  amber:     '#f0c27f',
  deepRed:   '#8b2500',
  amberCore: '#d4a574',
};
