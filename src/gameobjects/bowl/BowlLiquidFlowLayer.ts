import * as PIXI from 'pixi.js';

export interface BowlLiquidFlowPalette {
  /** 轻盈通透中心高亮色（真实食物浅奶/清茶亮心） */
  lightHex: number;
  /** 轻盈主汤色（真实食物主色，保持高明度轻盈感） */
  midHex: number;
  /** 柔浅边缘过渡色（绝不发黑发脏，保持清爽通透） */
  deepHex: number;
  /** 碗北沿 2.5D 轻薄透亮冷/暖影乘色（参考 mori-rosa 驳岸清爽投影） */
  rimShadeHex: number;
  /** mori 风格手绘笔触水波光 & 碗沿呼吸水沫色（柔奶白/清茶高光） */
  waveletHex: number;
  /** 水波光可见度（0.55~0.82） */
  waveletAlpha: number;
  /** 水果轻盈浮力柔影色（取代脏黑阴影） */
  fruitSoftShadowHex: number;
}

interface RippleSlot {
  nx: number;
  ny: number;
  age: number;
  duration: number;
  strength: number;
}

const TAU = Math.PI * 2;
const TILE_SIZE = 512;
const MAX_RIPPLES = 3;

let cachedFlowTileTexture: PIXI.Texture | null = null;

function hexToVec3(hex: number, out?: Float32Array): Float32Array {
  const arr = out ?? new Float32Array(3);
  arr[0] = ((hex >> 16) & 0xff) / 255;
  arr[1] = ((hex >> 8) & 0xff) / 255;
  arr[2] = (hex & 0xff) / 255;
  return arr;
}

function seededRand(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

/**
 * 在无缝环面 [0, size) 缓冲上绘制「两头收尖、中段微饱」的 mori 风格日系手绘书法水波笔触：
 * 完全对齐 mori-rosa/Assets/Mori/ForestSlice/Resources/ForestArt/water_tile.png 的清爽海鸥/月牙笔锋。
 */
function stampTaperedWaveStroke(
  plane: Float32Array,
  size: number,
  x0: number,
  y0: number,
  length: number,
  maxHalfWidth: number,
  archHeight: number,
  sCurve: number,
  tiltRad: number,
  intensity: number,
): void {
  const cosT = Math.cos(tiltRad);
  const sinT = Math.sin(tiltRad);
  const steps = Math.max(24, Math.ceil(length * 1.4));
  for (let i = 0; i <= steps; i += 1) {
    const u = i / steps;
    // 沿笔触局部坐标：两端尖锐收束成 0，中段柔润微弓（海鸥翼 / 水波柔弧）
    const lx = (u - 0.5) * length;
    const arch = Math.sin(u * Math.PI) * archHeight + Math.sin(u * TAU) * sCurve;
    const ly = -arch;
    const hw = Math.pow(Math.sin(u * Math.PI), 0.78) * maxHalfWidth;
    if (hw < 0.25) {
      continue;
    }

    const wx = x0 + lx * cosT - ly * sinT;
    const wy = y0 + lx * sinT + ly * cosT;
    const rCeil = Math.ceil(hw + 1.5);
    const ix0 = Math.floor(wx);
    const iy0 = Math.floor(wy);

    for (let oy = -rCeil; oy <= rCeil; oy += 1) {
      for (let ox = -rCeil; ox <= rCeil; ox += 1) {
        const px = ix0 + ox;
        const py = iy0 + oy;
        const d = Math.hypot(px + 0.5 - wx, py + 0.5 - wy);
        if (d >= hw + 1.15) {
          continue;
        }
        const cov = d <= hw - 0.35 ? 1 : Math.max(0, (hw + 1.15 - d) / 1.5);
        const val = cov * intensity;
        const tx = ((px % size) + size) % size;
        const ty = ((py % size) + size) % size;
        const idx = ty * size + tx;
        if (val > plane[idx]!) {
          plane[idx] = val;
        }
      }
    }
  }
}

/**
 * 构建 512×512 严格 2π 无缝三通道手绘水体数据贴图（直接经 BaseTexture.fromBuffer 上传，A=255 杜绝微信 PMA 串通道）：
 * - R 通道：柔和无接缝手绘水彩流云底纹（供双相位 Flowmap 驱动连续流动）
 * - G 通道：主层 mori 风格手绘书法海鸥/月牙波光笔触（稀疏利落、两头尖锐）
 * - B 通道：次层纤细流动水丝 + 极少星点微泡高光
 */
function getFlowTileTexture(): PIXI.Texture {
  if (cachedFlowTileTexture) {
    return cachedFlowTileTexture;
  }
  const N = TILE_SIZE;
  const gPlane = new Float32Array(N * N);
  const bPlane = new Float32Array(N * N);
  const rand = seededRand(20261210);

  // 1. G 通道：32 枚错落分布的 mori 风格日系手绘波峰笔触（海鸥弧 + 纤细月牙弧）
  const cols = 6;
  const rows = 6;
  const cell = N / cols;
  for (let ry = 0; ry < rows; ry += 1) {
    for (let rx = 0; rx < cols; rx += 1) {
      if ((rx + ry) % 5 === 0 && rand() < 0.35) {
        continue;
      }
      const cx = (rx + 0.18 + rand() * 0.64) * cell;
      const cy = (ry + 0.18 + rand() * 0.64) * cell;
      const len = 34 + rand() * 44;
      const halfW = 1.85 + rand() * 1.45;
      const isGull = rand() < 0.42;
      const arch = isGull ? 4.5 + rand() * 3.8 : 2.6 + rand() * 3.4;
      const sCurve = isGull ? (rand() - 0.5) * 4.2 : (rand() - 0.5) * 1.6;
      const tilt = (rand() - 0.5) * 0.24;
      stampTaperedWaveStroke(gPlane, N, cx, cy, len, halfW, arch, sCurve, tilt, 0.94);

      // 约 40% 配一枚紧跟其后的小副波（完全复刻 mori water_tile.png 双笔呼应韵律）
      if (rand() < 0.42) {
        stampTaperedWaveStroke(
          gPlane,
          N,
          cx + (rand() - 0.3) * 16,
          cy + 8 + rand() * 6,
          len * (0.45 + rand() * 0.2),
          halfW * 0.72,
          arch * 0.6,
          sCurve * 0.5,
          tilt,
          0.74,
        );
      }
    }
  }

  // 2. B 通道：40 枚更纤细轻灵的次级流动水丝 + 少量极细腻水珠微光
  for (let i = 0; i < 40; i += 1) {
    const cx = rand() * N;
    const cy = rand() * N;
    const len = 24 + rand() * 34;
    const halfW = 1.15 + rand() * 0.85;
    const arch = 2.0 + rand() * 2.8;
    const sCurve = (rand() - 0.5) * 3.0;
    const tilt = (rand() - 0.5) * 0.28;
    stampTaperedWaveStroke(bPlane, N, cx, cy, len, halfW, arch, sCurve, tilt, 0.85);
  }
  for (let i = 0; i < 24; i += 1) {
    const cx = rand() * N;
    const cy = rand() * N;
    const br = 1.4 + rand() * 1.3;
    const rCeil = Math.ceil(br + 1.2);
    const ix0 = Math.floor(cx);
    const iy0 = Math.floor(cy);
    for (let oy = -rCeil; oy <= rCeil; oy += 1) {
      for (let ox = -rCeil; ox <= rCeil; ox += 1) {
        const px = ix0 + ox;
        const py = iy0 + oy;
        const d = Math.hypot(px + 0.5 - cx, py + 0.5 - cy);
        if (d >= br + 1.0) continue;
        const cov = d <= br - 0.3 ? 0.75 : Math.max(0, (br + 1.0 - d) / 1.3) * 0.75;
        const tx = ((px % N) + N) % N;
        const ty = ((py % N) + N) % N;
        const idx = ty * N + tx;
        if (cov > bPlane[idx]!) bPlane[idx] = cov;
      }
    }
  }

  // 3. R 通道：严格 2π 周期的柔和有机水彩流动云纹（零接缝、低对比、柔美水粉感）
  const rgba = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y += 1) {
    const ny = (y / N) * TAU;
    for (let x = 0; x < N; x += 1) {
      const nx = (x / N) * TAU;
      const wx = nx + 0.55 * Math.sin(ny + 0.4) + 0.26 * Math.cos(nx * 2 - ny);
      const wy = ny + 0.55 * Math.cos(nx - 0.7) + 0.26 * Math.sin(ny * 2 + nx);

      const c1 = Math.sin(wx + wy * 0.5) * 0.5 + 0.5;
      const c2 = Math.cos(wx * 2 - wy + 0.9) * 0.5 + 0.5;
      const c3 = Math.sin(wy * 2 + wx * 1.0 - 0.6) * 0.5 + 0.5;
      const cloud = Math.max(0, Math.min(1, c1 * 0.5 + c2 * 0.3 + c3 * 0.2));

      const idx = y * N + x;
      const o = idx * 4;
      rgba[o] = Math.round(cloud * 255);
      rgba[o + 1] = Math.round(Math.min(1, gPlane[idx]!) * 255);
      rgba[o + 2] = Math.round(Math.min(1, bPlane[idx]!) * 255);
      rgba[o + 3] = 255;
    }
  }

  const baseTex = PIXI.BaseTexture.fromBuffer(rgba, N, N, {
    wrapMode: PIXI.WRAP_MODES.REPEAT,
    scaleMode: PIXI.SCALE_MODES.LINEAR,
    mipmap: PIXI.MIPMAP_MODES.OFF,
    alphaMode: PIXI.ALPHA_MODES.NO_PREMULTIPLIED_ALPHA,
  });
  cachedFlowTileTexture = new PIXI.Texture(baseTex);
  return cachedFlowTileTexture;
}

const FLOW_MESH_VERT = `
precision highp float;
attribute vec2 aVertexPosition;
attribute vec2 aTextureCoord;
uniform mat3 translationMatrix;
uniform mat3 projectionMatrix;
varying vec2 vUv;

void main() {
  vUv = aTextureCoord;
  gl_Position = vec4((projectionMatrix * translationMatrix * vec3(aVertexPosition, 1.0)).xy, 0.0, 1.0);
}
`;

/**
 * 底层实时流动轻盈汤底 Shader（单 DrawCall、无 FBO、100% 兼容 WebGL1 与微信小游戏）：
 * 融合 Valve/Ghibli 双相位 Flowmap 连续水彩流云 + 真实手绘汤底柔波扭曲 + mori 级轻盈北沿 2.5D 透亮影。
 */
const DEEP_BROTH_FRAG = `
precision highp float;
varying vec2 vUv;

uniform sampler2D uFlowTex;
uniform sampler2D uSoupTex;
uniform float uHasSoupTex;
uniform float uTime;
uniform float uFlowBoost;
uniform vec3 uLightCol;
uniform vec3 uMidCol;
uniform vec3 uDeepCol;
uniform vec3 uRimShadeCol;
uniform vec4 uRip0;
uniform vec4 uRip1;
uniform vec4 uRip2;

vec2 computeRippleDisp(vec2 p, vec4 rip) {
  if (rip.z <= 0.001 || rip.z >= 1.0) return vec2(0.0);
  vec2 d = p - rip.xy;
  float dist = length(d);
  float ringR = 0.08 + rip.z * 0.72;
  float band = exp(-pow((dist - ringR) * 11.5, 2.0));
  float fade = (1.0 - rip.z) * smoothstep(0.0, 0.12, rip.z);
  float wave = sin((dist - ringR) * 28.0) * band * fade * rip.w;
  vec2 dir = dist > 0.001 ? d / dist : vec2(0.0);
  return dir * wave;
}

void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float r = length(p);
  if (r > 1.0) discard;
  float edgeAA = 1.0 - smoothstep(0.982, 1.0, r);
  float edgeDist = max(0.0, 1.0 - r);

  // 1. 柔和流畅的碗内自然流场（轻缓斜向微流 + 沿圆碗内壁的自然柔和回旋，彻底告别僵硬旋转或静止死图）
  vec2 tang = vec2(-p.y, p.x);
  vec2 flowVec = normalize(vec2(0.76, 0.24) + tang * (0.42 + 0.38 * r));
  vec2 ripDisp = computeRippleDisp(p, uRip0) + computeRippleDisp(p, uRip1) + computeRippleDisp(p, uRip2);

  // 2. Valve/Ghibli 双相位连续 Flowmap 水彩流云（无限丝滑流动、零接缝、零跳帧）
  float speed = 0.13 + uFlowBoost * 0.14;
  float phase0 = fract(uTime * speed);
  float phase1 = fract(uTime * speed + 0.5);
  float blend = abs(2.0 * phase0 - 1.0);

  vec2 baseTileUv = vUv * 1.45 + ripDisp * 1.6;
  vec2 fuv0 = baseTileUv - flowVec * (phase0 - 0.5) * 0.42 + vec2(0.0, sin(vUv.x * 5.2 + uTime * 0.65) * 0.018);
  vec2 fuv1 = baseTileUv - flowVec * (phase1 - 0.5) * 0.42 + vec2(0.37, 0.51 + cos(vUv.y * 5.0 - uTime * 0.58) * 0.018);

  float cloud0 = texture2D(uFlowTex, fuv0).r;
  float cloud1 = texture2D(uFlowTex, fuv1).r;
  float cloud = mix(cloud0, cloud1, blend);

  // 柔和双阶赛璐璐/水彩明度层次：中心清透柔亮 -> 中段温润食物本色 -> 碗沿微润浅影（全程高明度轻盈感）
  float centerGlow = 1.0 - smoothstep(0.0, 0.92, r);
  float bandA = smoothstep(0.26, 0.74, cloud * 0.62 + centerGlow * 0.48);
  float bandB = smoothstep(0.56, 0.88, cloud * 0.55 + centerGlow * 0.52);

  vec3 flowCol = mix(uDeepCol, uMidCol, bandA);
  flowCol = mix(flowCol, uLightCol, bandB * 0.78);

  // 3. 轻柔融合真实手绘汤底笔触（给手绘肌理赋予水波呼吸蠕动，同时以轻盈流动流云为主角）
  vec3 col = flowCol;
  if (uHasSoupTex > 0.5) {
    vec2 soupWave = vec2(
      sin(vUv.y * 9.0 + uTime * 1.15) * 0.0085,
      cos(vUv.x * 8.5 - uTime * 0.98) * 0.0085
    ) + ripDisp * 0.85;
    vec2 suv = clamp(vUv + soupWave * smoothstep(0.0, 0.16, edgeDist), vec2(0.01), vec2(0.99));
    vec4 soupSample = texture2D(uSoupTex, suv);
    // 提亮并柔化原图，与连续流动水彩流云自然合一（保留手绘食物质感，彻底消除暗沉死板）
    vec3 airySoup = mix(soupSample.rgb, uLightCol, 0.22);
    col = mix(flowCol, airySoup, 0.42 * soupSample.a);
  }

  // 4. 碗北沿 2.5D 清爽透亮浅影（对齐 mori-rosa 河岸清爽冷/柔投影，零黑泥感）
  float northBias = smoothstep(-0.35, 0.85, -p.y * 0.85 - p.x * 0.35);
  float rimCast = (1.0 - smoothstep(0.0, 0.16, edgeDist)) * (0.32 + 0.68 * northBias);
  col = mix(col, col * uRimShadeCol, rimCast * 0.44);

  gl_FragColor = vec4(col * edgeAA, edgeAA);
}
`;

/**
 * 表层流动水光与岸沫 Shader（挂在水下水果上方、表层浮果下方！单 DrawCall、无 FBO）：
 * 100% 复刻 mori-rosa/ForestGround.shader 溪流的核心灵魂：
 * - 双层错速顺流漂移 + 轻缓明灭闪烁的手绘书法海鸥/月牙波光（从水下水果上方优雅滑过！）
 * - 碗沿有机扇贝断续呼吸白沫线 + 第二道轻盈断续细涟漪弧
 * - 点击/捞果/搅拌触发的断续手绘感光学水波扩散环
 */
const SURFACE_WAVELET_FRAG = `
precision highp float;
varying vec2 vUv;

uniform sampler2D uFlowTex;
uniform float uTime;
uniform float uFlowBoost;
uniform vec3 uWaveletCol;
uniform float uWaveletAlpha;
uniform vec4 uRip0;
uniform vec4 uRip1;
uniform vec4 uRip2;

float computeRippleCrest(vec2 p, float angNoise, vec4 rip) {
  if (rip.z <= 0.001 || rip.z >= 1.0) return 0.0;
  vec2 d = p - rip.xy;
  float dist = length(d);
  float localAng = atan(d.y, d.x);
  // 轻微有机波动与断续感，像日系手绘动画水花圈而非圆规铁丝线
  float organic = sin(localAng * 4.0 + rip.z * 3.0) * 0.012 + cos(localAng * 7.0 - 1.2) * 0.006;
  float ringR = 0.08 + rip.z * 0.64 + organic;
  float ring1 = exp(-pow((dist - ringR) / 0.022, 2.0));
  float ring2 = exp(-pow((dist - (ringR - 0.075)) / 0.018, 2.0)) * 0.48 * smoothstep(0.14, 0.32, rip.z);
  // 断续留白，自然有呼吸
  float gap = smoothstep(0.18, 0.62, 0.5 + 0.5 * sin(localAng * 3.0 + rip.z * 2.5 + angNoise * 2.0));
  float env = smoothstep(0.0, 0.14, rip.z) * pow(1.0 - rip.z, 1.35);
  return (ring1 * (0.45 + 0.55 * gap) + ring2 * gap) * env * clamp(rip.w * 24.0, 0.0, 1.0);
}

void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float r = length(p);
  if (r > 1.0) discard;
  float edgeAA = 1.0 - smoothstep(0.975, 1.0, r);
  float edgeDist = max(0.0, 1.0 - r);
  float ang = atan(p.y, p.x);

  // 沿碗内轻缓微流方向双层错速滚动（完全对齐 mori-rosa ForestGround.shader L116-122）
  float speedMul = 1.0 + uFlowBoost * 1.45;
  float drift = uTime * 0.072 * speedMul;
  float sway1 = sin(p.x * 3.2 + uTime * 0.85) * 0.022;
  float sway2 = cos(p.y * 3.4 - uTime * 0.72) * 0.020;

  // 轻微顺碗沿弯曲坐标，让笔触流过圆碗时带温柔弧度
  float curve = (1.0 - r * r) * 0.08;
  vec2 wuv1 = vec2(vUv.x * 1.48 - drift, vUv.y * 1.56 + sway1 + curve);
  vec2 wuv2 = vec2(vUv.x * 1.88 - drift * 1.38 + 0.37, vUv.y * 1.96 - sway2 - curve + 0.53);

  float g1 = texture2D(uFlowTex, wuv1).g;
  float g2 = texture2D(uFlowTex, wuv2).g;
  float b1 = texture2D(uFlowTex, wuv2 * 1.12 + vec2(0.19, 0.27)).b;
  float nCloud = texture2D(uFlowTex, vUv * 1.6 + vec2(-drift * 0.4, drift * 0.25)).r;

  // 1. 碗沿 mori 风格有机扇贝断续呼吸白沫线（严格整数次角谐波，零 ±π 接缝！）
  float scallop = 0.5 + 0.5 * sin(ang * 7.0 - uTime * 1.35 + nCloud * 3.2);
  float foamGap = smoothstep(0.22, 0.58, 0.5 + 0.5 * sin(ang * 4.0 + uTime * 0.62 + nCloud * 2.4));
  float foamWidth = (0.012 + 0.026 * scallop) * (0.35 + 0.65 * foamGap);
  float mainFoam = (1.0 - smoothstep(foamWidth, foamWidth + 0.018, edgeDist)) * (0.42 + 0.58 * foamGap);

  // 第二道轻盈断续内侧微荡细涟漪弧（模仿 mori 岸边第二道轻泛水线）
  float lap = 0.010 * sin(ang * 5.0 - uTime * 1.55);
  float breakArc = smoothstep(0.46, 0.78, 0.5 + 0.5 * sin(ang * 6.0 - uTime * 1.05 + nCloud * 3.0));
  float outerRing = smoothstep(0.052 + lap, 0.064 + lap, edgeDist)
                  * (1.0 - smoothstep(0.070 + lap, 0.084 + lap, edgeDist))
                  * breakArc;

  // 2. 双层错峰轻缓明灭漂流的手绘海鸥/月牙波光（一眼看出清透活水在缓缓流淌！）
  float tw1 = smoothstep(0.14, 0.70, sin(p.x * 2.8 + p.y * 3.6 + uTime * 1.18) * 0.5 + 0.5);
  float tw2 = smoothstep(0.18, 0.74, sin(p.x * 3.6 - p.y * 2.9 - uTime * 0.96 + 2.1) * 0.5 + 0.5);
  float wavelet = clamp(
    g1 * (0.52 + 0.48 * tw1) +
    g2 * (0.28 + 0.36 * tw2) +
    b1 * (0.22 + 0.32 * tw2),
    0.0,
    1.0
  );
  // 紧贴白沫区压抑内部波光，保持碗缘清爽干净
  wavelet *= (1.0 - mainFoam * 0.85) * smoothstep(0.025, 0.095, edgeDist);

  // 3. 交互触发的柔和断续手绘扩散波纹
  float ripCrest = clamp(
    computeRippleCrest(p, nCloud, uRip0) +
    computeRippleCrest(p, nCloud, uRip1) +
    computeRippleCrest(p, nCloud, uRip2),
    0.0,
    1.0
  );

  float totalAlpha = clamp(
    wavelet * uWaveletAlpha +
    mainFoam * 0.56 +
    outerRing * 0.38 +
    ripCrest * 0.72,
    0.0,
    0.88
  ) * edgeAA;

  if (totalAlpha <= 0.004) discard;
  gl_FragColor = vec4(uWaveletCol * totalAlpha, totalAlpha);
}
`;

function createUnitQuadGeometry(): PIXI.Geometry {
  return new PIXI.Geometry()
    .addAttribute('aVertexPosition', [-1, -1, 1, -1, 1, 1, -1, 1], 2)
    .addAttribute('aTextureCoord', [0, 0, 1, 0, 1, 1, 0, 1], 2)
    .addIndex([0, 1, 2, 0, 2, 3]);
}

/**
 * 业界级 2D 手绘活水汤面控制器（直接移植 mori-rosa 溪流四层配方 + Valve/Ghibli 双相位 Flowmap）：
 * - deepFlowLayer：1 DrawCall 自定义 WebGL Mesh（零 FBO / 零 Mask 冲突），驱动轻盈通透真实食物色水彩流云；
 * - surfaceCausticLayer：1 DrawCall 自定义 WebGL Mesh（置于水下水果上方、表层浮果下方），驱动双层错速漂移的
 *   mori 手绘海鸥/月牙波光、碗沿有机扇贝断续呼吸白沫线，以及点击/捞果实时光学涟漪！
 */
export class BowlLiquidFlowController {
  readonly deepFlowLayer = new PIXI.Container();
  readonly surfaceCausticLayer = new PIXI.Container();

  private deepMesh: PIXI.Mesh<PIXI.Shader> | null = null;
  private surfaceMesh: PIXI.Mesh<PIXI.Shader> | null = null;
  private deepUniforms: Record<string, any> | null = null;
  private surfaceUniforms: Record<string, any> | null = null;

  private readonly ripples: RippleSlot[] = Array.from({ length: MAX_RIPPLES }, () => ({
    nx: 0,
    ny: 0,
    age: 2,
    duration: 0.75,
    strength: 0,
  }));
  private nextRippleIdx = 0;

  private centerX = 0;
  private centerY = 0;
  private rx = 300;
  private ry = 280;
  private elapsedSec = 0;
  private flowSurge = 0;
  private stirRippleAccumSec = 0;

  private palette: BowlLiquidFlowPalette = {
    lightHex: 0xfcf8f0,
    midHex: 0xf0e6d5,
    deepHex: 0xe4d7c0,
    rimShadeHex: 0xd4c6b2,
    waveletHex: 0xffffff,
    waveletAlpha: 0.62,
    fruitSoftShadowHex: 0xd8ccb8,
  };

  constructor() {
    this.deepFlowLayer.eventMode = 'none';
    this.surfaceCausticLayer.eventMode = 'none';

    try {
      const flowTex = getFlowTileTexture();
      const deepU: Record<string, any> = {
        uFlowTex: flowTex,
        uSoupTex: PIXI.Texture.WHITE,
        uHasSoupTex: 0,
        uTime: 0,
        uFlowBoost: 0,
        uLightCol: hexToVec3(this.palette.lightHex),
        uMidCol: hexToVec3(this.palette.midHex),
        uDeepCol: hexToVec3(this.palette.deepHex),
        uRimShadeCol: hexToVec3(this.palette.rimShadeHex),
        uRip0: new Float32Array([0, 0, 2, 0]),
        uRip1: new Float32Array([0, 0, 2, 0]),
        uRip2: new Float32Array([0, 0, 2, 0]),
      };
      const deepShader = PIXI.Shader.from(FLOW_MESH_VERT, DEEP_BROTH_FRAG, deepU);
      this.deepMesh = new PIXI.Mesh(createUnitQuadGeometry(), deepShader);
      this.deepMesh.eventMode = 'none';
      this.deepUniforms = deepU;
      this.deepFlowLayer.addChild(this.deepMesh);

      const surfaceU: Record<string, any> = {
        uFlowTex: flowTex,
        uTime: 0,
        uFlowBoost: 0,
        uWaveletCol: hexToVec3(this.palette.waveletHex),
        uWaveletAlpha: this.palette.waveletAlpha,
        uRip0: new Float32Array([0, 0, 2, 0]),
        uRip1: new Float32Array([0, 0, 2, 0]),
        uRip2: new Float32Array([0, 0, 2, 0]),
      };
      const surfaceShader = PIXI.Shader.from(FLOW_MESH_VERT, SURFACE_WAVELET_FRAG, surfaceU);
      this.surfaceMesh = new PIXI.Mesh(createUnitQuadGeometry(), surfaceShader);
      this.surfaceMesh.eventMode = 'none';
      this.surfaceUniforms = surfaceU;
      this.surfaceCausticLayer.addChild(this.surfaceMesh);
    } catch (err) {
      console.warn('[BowlLiquidFlowController] WebGL flow shader fallback:', err);
      this.deepMesh = null;
      this.surfaceMesh = null;
    }
  }

  configure(
    centerX: number,
    centerY: number,
    rx: number,
    ry: number,
    palette: BowlLiquidFlowPalette,
    soupTexture?: PIXI.Texture | null,
  ): void {
    this.centerX = centerX;
    this.centerY = centerY;
    this.rx = Math.max(40, rx);
    this.ry = Math.max(40, ry);
    this.palette = { ...palette };

    if (this.deepMesh && this.deepUniforms) {
      this.deepMesh.position.set(centerX, centerY);
      this.deepMesh.scale.set(this.rx, this.ry);
      hexToVec3(palette.lightHex, this.deepUniforms.uLightCol);
      hexToVec3(palette.midHex, this.deepUniforms.uMidCol);
      hexToVec3(palette.deepHex, this.deepUniforms.uDeepCol);
      hexToVec3(palette.rimShadeHex, this.deepUniforms.uRimShadeCol);
      if (soupTexture && soupTexture !== PIXI.Texture.EMPTY && soupTexture.valid) {
        this.deepUniforms.uSoupTex = soupTexture;
        this.deepUniforms.uHasSoupTex = 1;
      } else {
        this.deepUniforms.uSoupTex = PIXI.Texture.WHITE;
        this.deepUniforms.uHasSoupTex = 0;
      }
    }

    if (this.surfaceMesh && this.surfaceUniforms) {
      this.surfaceMesh.position.set(centerX, centerY);
      this.surfaceMesh.scale.set(this.rx * 0.992, this.ry * 0.992);
      hexToVec3(palette.waveletHex, this.surfaceUniforms.uWaveletCol);
      this.surfaceUniforms.uWaveletAlpha = palette.waveletAlpha;
    }
  }

  triggerSurge(strength = 1.0): void {
    this.flowSurge = Math.min(2.0, Math.max(this.flowSurge, strength));
  }

  spawnSoftRipple(
    x: number,
    y: number,
    options?: {
      startRadius?: number;
      endRadius?: number;
      durationSec?: number;
      alpha?: number;
      count?: number;
      tintHex?: number;
    },
  ): void {
    const nx = Math.max(-0.92, Math.min(0.92, (x - this.centerX) / Math.max(1, this.rx)));
    const ny = Math.max(-0.92, Math.min(0.92, (y - this.centerY) / Math.max(1, this.ry)));
    const slot = this.ripples[this.nextRippleIdx]!;
    this.nextRippleIdx = (this.nextRippleIdx + 1) % MAX_RIPPLES;
    slot.nx = nx;
    slot.ny = ny;
    slot.age = 0.002;
    slot.duration = options?.durationSec ?? 0.78;
    slot.strength = Math.max(0.012, Math.min(0.036, (options?.alpha ?? 0.34) * 0.085));
  }

  clearRipples(): void {
    for (const r of this.ripples) {
      r.age = 2;
      r.strength = 0;
    }
    this.syncRippleUniforms();
  }

  update(dtSec: number, isShuffling = false): void {
    const dt = Math.min(0.05, Math.max(0, dtSec));
    this.elapsedSec += dt;
    this.flowSurge = Math.max(0, this.flowSurge - dt * 1.35);

    const boost = this.flowSurge + (isShuffling ? 1.45 : 0);

    if (isShuffling) {
      this.stirRippleAccumSec += dt;
      if (this.stirRippleAccumSec >= 0.28) {
        this.stirRippleAccumSec = 0;
        const a = Math.random() * TAU;
        const d = Math.sqrt(Math.random()) * 0.52;
        this.spawnSoftRipple(
          this.centerX + Math.cos(a) * this.rx * d,
          this.centerY + Math.sin(a) * this.ry * d,
          { durationSec: 0.72, alpha: 0.32 },
        );
      }
    } else {
      this.stirRippleAccumSec = 0;
    }

    for (const r of this.ripples) {
      if (r.age < 1.0) {
        r.age += dt / Math.max(0.25, r.duration);
        if (r.age >= 1.0) {
          r.age = 2.0;
          r.strength = 0;
        }
      }
    }

    if (this.deepUniforms) {
      this.deepUniforms.uTime = this.elapsedSec;
      this.deepUniforms.uFlowBoost = boost;
    }
    if (this.surfaceUniforms) {
      this.surfaceUniforms.uTime = this.elapsedSec;
      this.surfaceUniforms.uFlowBoost = boost;
    }
    this.syncRippleUniforms();
  }

  private syncRippleUniforms(): void {
    const keys = ['uRip0', 'uRip1', 'uRip2'] as const;
    for (let i = 0; i < MAX_RIPPLES; i += 1) {
      const r = this.ripples[i]!;
      const key = keys[i]!;
      if (this.deepUniforms) {
        const dst = this.deepUniforms[key] as Float32Array;
        dst[0] = r.nx;
        dst[1] = r.ny;
        dst[2] = r.age;
        dst[3] = r.strength;
      }
      if (this.surfaceUniforms) {
        const dst = this.surfaceUniforms[key] as Float32Array;
        dst[0] = r.nx;
        dst[1] = r.ny;
        dst[2] = r.age;
        dst[3] = r.strength;
      }
    }
  }

  destroy(): void {
    this.clearRipples();
    this.deepFlowLayer.destroy({ children: true });
    this.surfaceCausticLayer.destroy({ children: true });
  }
}
