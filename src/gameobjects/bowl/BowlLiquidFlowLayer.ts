import * as PIXI from 'pixi.js';

export interface BowlLiquidFlowPalette {
  /** 轻盈通透中心高亮色（真实食物浅奶/清茶亮心） */
  lightHex: number;
  /** 轻盈主汤色（真实食物主色，保持高明度轻盈感） */
  midHex: number;
  /** 柔浅边缘过渡色（绝不发黑发脏，保持清爽通透） */
  deepHex: number;
  /** 碗北沿 2.5D 轻薄透亮冷/暖影乘色（保留用户好评的碗沿立体质感） */
  rimShadeHex: number;
  /** 柔和水波光 & 碗沿呼吸水沫色（柔奶白/清茶高光） */
  waveletHex: number;
  /** 汤心稀疏柔波光可见度（克制在 0.30~0.38，避免满碗小白线） */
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
 * 在无缝环面 [0, size) 缓冲上绘制柔和羽化的稀疏日系手绘水光丝带（两头尖锐、边缘柔和不生硬）
 */
function stampSoftWaveStroke(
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
    const lx = (u - 0.5) * length;
    const arch = Math.sin(u * Math.PI) * archHeight + Math.sin(u * TAU) * sCurve;
    const ly = -arch;
    const hw = Math.pow(Math.sin(u * Math.PI), 0.9) * maxHalfWidth;
    if (hw < 0.25) {
      continue;
    }

    const wx = x0 + lx * cosT - ly * sinT;
    const wy = y0 + lx * sinT + ly * cosT;
    const feather = 2.2;
    const rCeil = Math.ceil(hw + feather);
    const ix0 = Math.floor(wx);
    const iy0 = Math.floor(wy);

    for (let oy = -rCeil; oy <= rCeil; oy += 1) {
      for (let ox = -rCeil; ox <= rCeil; ox += 1) {
        const px = ix0 + ox;
        const py = iy0 + oy;
        const d = Math.hypot(px + 0.5 - wx, py + 0.5 - wy);
        if (d >= hw + feather) {
          continue;
        }
        const t = d <= hw * 0.35 ? 1 : Math.max(0, 1 - (d - hw * 0.35) / (hw * 0.65 + feather));
        const cov = t * t * (3 - 2 * t);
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
 * 构建 512×512 严格 2π 无缝三通道手绘水体数据贴图（经 BaseTexture.fromBuffer 上传，A=255）：
 * - R 通道：柔和无接缝水彩流云底纹（供双相位 Flowmap 驱动温和丝滑流动）
 * - G 通道：极稀疏柔和的日系水波丝光（全图仅 9 笔，杜绝满碗杂乱小白线！）
 * - B 通道：极稀疏柔和的宽幅淡波光云带（5 笔柔光，无细碎短划线）
 */
function getFlowTileTexture(): PIXI.Texture {
  if (cachedFlowTileTexture) {
    return cachedFlowTileTexture;
  }
  const N = TILE_SIZE;
  const gPlane = new Float32Array(N * N);
  const bPlane = new Float32Array(N * N);
  const rand = seededRand(20261211);

  // 1. G 通道：仅 9 笔舒展、稀疏、柔边的手绘水光丝带（3×3 疏朗网格，每格最多 1 笔）
  const cols = 3;
  const rows = 3;
  const cell = N / cols;
  for (let ry = 0; ry < rows; ry += 1) {
    for (let rx = 0; rx < cols; rx += 1) {
      const cx = (rx + 0.24 + rand() * 0.52) * cell;
      const cy = (ry + 0.24 + rand() * 0.52) * cell;
      const len = 54 + rand() * 38;
      const halfW = 1.6 + rand() * 1.0;
      const arch = 3.2 + rand() * 3.0;
      const sCurve = (rand() - 0.5) * 3.2;
      const tilt = (rand() - 0.5) * 0.22;
      stampSoftWaveStroke(gPlane, N, cx, cy, len, halfW, arch, sCurve, tilt, 0.85);
    }
  }

  // 2. B 通道：仅 6 笔更宽更淡的柔和折射丝光（像水面柔和折射光带，而非尖硬白线）
  for (let i = 0; i < 6; i += 1) {
    const cx = rand() * N;
    const cy = rand() * N;
    const len = 68 + rand() * 48;
    const halfW = 2.8 + rand() * 1.4;
    const arch = 4.0 + rand() * 3.5;
    const sCurve = (rand() - 0.5) * 4.5;
    const tilt = (rand() - 0.5) * 0.26;
    stampSoftWaveStroke(bPlane, N, cx, cy, len, halfW, arch, sCurve, tilt, 0.55);
  }

  // 3. R 通道：严格 2π 周期的柔和有机水彩流动云纹（主流动质感载体：自然、丝滑、不吵眼）
  const rgba = new Uint8Array(N * N * 4);
  for (let y = 0; y < N; y += 1) {
    const ny = (y / N) * TAU;
    for (let x = 0; x < N; x += 1) {
      const nx = (x / N) * TAU;
      const wx = nx + 0.58 * Math.sin(ny + 0.4) + 0.28 * Math.cos(nx * 2 - ny);
      const wy = ny + 0.58 * Math.cos(nx - 0.7) + 0.28 * Math.sin(ny * 2 + nx);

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
 * 底层实时流动轻盈汤底 Shader（单 DrawCall、无 FBO、WebGL1 微信安全）：
 * - 使用单调积分相位 uFlowPhase（彻底修复点击时 uTime*speedMul 导致水流跳帧倒流的问题！）
 * - 双相位 Flowmap 驱动柔和真实水彩流云，让“水感”来自柔和的液面光影流动而非满屏小白线；
 * - 完整保留用户好评的碗北沿 2.5D 透亮浅影与手绘食物质感。
 */
const DEEP_BROTH_FRAG = `
precision highp float;
varying vec2 vUv;

uniform sampler2D uFlowTex;
uniform sampler2D uSoupTex;
uniform float uHasSoupTex;
uniform float uTime;
uniform float uFlowPhase;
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
  float ringR = 0.06 + rip.z * 0.42;
  float band = exp(-pow((dist - ringR) * 14.0, 2.0));
  float fade = (1.0 - rip.z) * smoothstep(0.0, 0.14, rip.z);
  float wave = sin((dist - ringR) * 24.0) * band * fade * rip.w;
  vec2 dir = dist > 0.001 ? d / dist : vec2(0.0);
  return dir * wave;
}

void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float r = length(p);
  if (r > 1.0) discard;
  float edgeAA = 1.0 - smoothstep(0.982, 1.0, r);
  float edgeDist = max(0.0, 1.0 - r);

  // 1. 温和自然的碗内环流场
  vec2 tang = vec2(-p.y, p.x);
  vec2 flowVec = normalize(vec2(0.76, 0.24) + tang * (0.42 + 0.38 * r));
  vec2 ripDisp = computeRippleDisp(p, uRip0) + computeRippleDisp(p, uRip1) + computeRippleDisp(p, uRip2);

  // 2. Valve/Ghibli 双相位连续 Flowmap 水彩流云（基于单调积分相位 uFlowPhase，点击绝不突变或倒流！）
  float phase0 = fract(uFlowPhase * 1.15);
  float phase1 = fract(uFlowPhase * 1.15 + 0.5);
  float blend = abs(2.0 * phase0 - 1.0);

  vec2 baseTileUv = vUv * 1.38 + ripDisp * 1.4;
  vec2 fuv0 = baseTileUv - flowVec * (phase0 - 0.5) * 0.46 + vec2(0.0, sin(vUv.x * 4.8 + uTime * 0.55) * 0.016);
  vec2 fuv1 = baseTileUv - flowVec * (phase1 - 0.5) * 0.46 + vec2(0.37, 0.51 + cos(vUv.y * 4.6 - uTime * 0.48) * 0.016);

  float cloud0 = texture2D(uFlowTex, fuv0).r;
  float cloud1 = texture2D(uFlowTex, fuv1).r;
  float cloud = mix(cloud0, cloud1, blend);

  // 轻盈柔和的双阶水彩明度流动：靠柔和明暗流云自然传达“一碗清透活水在缓流”
  float centerGlow = 1.0 - smoothstep(0.0, 0.92, r);
  float bandA = smoothstep(0.24, 0.74, cloud * 0.68 + centerGlow * 0.44);
  float bandB = smoothstep(0.54, 0.86, cloud * 0.62 + centerGlow * 0.46);

  vec3 flowCol = mix(uDeepCol, uMidCol, bandA);
  flowCol = mix(flowCol, uLightCol, bandB * 0.82);

  // 3. 轻柔融合真实手绘汤底肌理
  vec3 col = flowCol;
  if (uHasSoupTex > 0.5) {
    vec2 soupWave = vec2(
      sin(vUv.y * 8.0 + uTime * 0.95) * 0.007,
      cos(vUv.x * 7.6 - uTime * 0.82) * 0.007
    ) + ripDisp * 0.75;
    vec2 suv = clamp(vUv + soupWave * smoothstep(0.0, 0.16, edgeDist), vec2(0.01), vec2(0.99));
    vec4 soupSample = texture2D(uSoupTex, suv);
    vec3 airySoup = mix(soupSample.rgb, uLightCol, 0.24);
    col = mix(flowCol, airySoup, 0.36 * soupSample.a);
  }

  // 4. 保留用户好评的碗北沿 2.5D 透亮浅影
  float northBias = smoothstep(-0.35, 0.85, -p.y * 0.85 - p.x * 0.35);
  float rimCast = (1.0 - smoothstep(0.0, 0.16, edgeDist)) * (0.32 + 0.68 * northBias);
  col = mix(col, col * uRimShadeCol, rimCast * 0.44);

  gl_FragColor = vec4(col * edgeAA, edgeAA);
}
`;

/**
 * 表层水光与碗沿白沫 Shader（挂在水下水果上方、表层浮果下方）：
 * - 完整保留用户称赞的「碗边沿有机扇贝断续呼吸白沫 + 内侧轻荡细水线」；
 * - 汤心波光大幅减密至 5~7 笔极稀疏柔光，并以单调相位 uWaveDrift 匀速舒缓飘动（点击绝不加速乱窜！）；
 * - 点击水果仅在落点局部荡开一道克制柔和的微涟漪，绝不干扰整碗流速。
 */
const SURFACE_WAVELET_FRAG = `
precision highp float;
varying vec2 vUv;

uniform sampler2D uFlowTex;
uniform float uTime;
uniform float uWaveDrift;
uniform vec3 uWaveletCol;
uniform float uWaveletAlpha;
uniform vec4 uRip0;
uniform vec4 uRip1;
uniform vec4 uRip2;

float computeLocalizedRipple(vec2 p, vec4 rip) {
  if (rip.z <= 0.001 || rip.z >= 1.0) return 0.0;
  vec2 d = p - rip.xy;
  float dist = length(d);
  float localAng = atan(d.y, d.x);
  // 局部单道柔和扩散圆漪（半径仅在落点周围 0.07 -> 0.32 舒缓扩散，不抢戏、不乱画多道白圈）
  float ringR = 0.07 + rip.z * 0.26;
  float softRing = exp(-pow((dist - ringR) / 0.024, 2.0));
  // 沿受光面略亮、背光面渐淡，呈现自然水面张力反光
  float lightSide = 0.45 + 0.55 * cos(localAng + 2.2);
  float env = smoothstep(0.0, 0.16, rip.z) * pow(1.0 - rip.z, 1.6);
  return softRing * lightSide * env * clamp(rip.w * 14.0, 0.0, 0.42);
}

void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float r = length(p);
  if (r > 1.0) discard;
  float edgeAA = 1.0 - smoothstep(0.975, 1.0, r);
  float edgeDist = max(0.0, 1.0 - r);
  float ang = atan(p.y, p.x);

  // 匀速单调漂移相位 uWaveDrift（点击水果绝不加速、绝不跳帧倒流！）
  float drift = uWaveDrift;
  float sway = sin(p.x * 2.6 + uTime * 0.65) * 0.016;
  float curve = (1.0 - r * r) * 0.06;

  // 低频稀疏采样（0.88x），确保全碗仅零星点缀 5~7 笔温润柔水光，清澈高级绝不花眼
  vec2 wuv1 = vec2(vUv.x * 0.88 - drift, vUv.y * 0.94 + sway + curve);
  vec2 wuv2 = vec2(vUv.x * 0.96 - drift * 0.72 + 0.43, vUv.y * 1.02 - sway * 0.8 - curve + 0.57);

  float g1 = texture2D(uFlowTex, wuv1).g;
  float b1 = texture2D(uFlowTex, wuv2).b;
  float nCloud = texture2D(uFlowTex, vUv * 1.5 + vec2(-drift * 0.55, drift * 0.28)).r;

  // 1. 保留用户好评的碗沿有机扇贝断续呼吸白沫 + 第二道轻盈微荡细涟漪弧
  float scallop = 0.5 + 0.5 * sin(ang * 7.0 - uTime * 1.25 + nCloud * 3.0);
  float foamGap = smoothstep(0.22, 0.58, 0.5 + 0.5 * sin(ang * 4.0 + uTime * 0.58 + nCloud * 2.4));
  float foamWidth = (0.012 + 0.025 * scallop) * (0.35 + 0.65 * foamGap);
  float mainFoam = (1.0 - smoothstep(foamWidth, foamWidth + 0.018, edgeDist)) * (0.44 + 0.56 * foamGap);

  float lap = 0.009 * sin(ang * 5.0 - uTime * 1.4);
  float breakArc = smoothstep(0.46, 0.78, 0.5 + 0.5 * sin(ang * 6.0 - uTime * 0.95 + nCloud * 3.0));
  float outerRing = smoothstep(0.052 + lap, 0.064 + lap, edgeDist)
                  * (1.0 - smoothstep(0.070 + lap, 0.084 + lap, edgeDist))
                  * breakArc;

  // 2. 极克制稀疏柔水光（缓慢明灭呼吸，像阳光轻拂水面，绝无满碗白线条感）
  float tw1 = smoothstep(0.22, 0.78, sin(p.x * 2.2 + p.y * 2.8 + uTime * 0.9) * 0.5 + 0.5);
  float tw2 = smoothstep(0.26, 0.80, sin(p.x * 2.6 - p.y * 2.3 - uTime * 0.72 + 1.8) * 0.5 + 0.5);
  float wavelet = clamp(g1 * (0.30 + 0.70 * tw1) * 0.72 + b1 * (0.28 + 0.72 * tw2) * 0.55, 0.0, 1.0);
  wavelet *= (1.0 - mainFoam * 0.88) * smoothstep(0.04, 0.14, edgeDist);

  // 3. 局部柔和点击微涟漪
  float ripCrest = clamp(
    computeLocalizedRipple(p, uRip0) +
    computeLocalizedRipple(p, uRip1) +
    computeLocalizedRipple(p, uRip2),
    0.0,
    0.48
  );

  float totalAlpha = clamp(
    wavelet * uWaveletAlpha +
    mainFoam * 0.56 +
    outerRing * 0.36 +
    ripCrest,
    0.0,
    0.78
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
 * 轻盈真实活水汤面控制器（单调积分相位 + 碗沿有机呼吸白沫 + 极稀疏柔水光 + 局部克制微涟漪）：
 * - 全程使用单调积分相位 flowPhase / waveDrift，点击水果绝不加速、绝不倒流、绝不冒出杂乱白线；
 * - 完整保留碗边沿自然水感，同时让底层水下水果清晰透过清透流云可见！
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
    duration: 0.65,
    strength: 0,
  }));
  private nextRippleIdx = 0;

  private centerX = 0;
  private centerY = 0;
  private rx = 300;
  private ry = 280;
  private elapsedSec = 0;
  private flowPhase = 0;
  private waveDrift = 0;
  private stirBoost = 0;
  private stirRippleAccumSec = 0;

  private palette: BowlLiquidFlowPalette = {
    lightHex: 0xfcf8f0,
    midHex: 0xf0e6d5,
    deepHex: 0xe4d7c0,
    rimShadeHex: 0xd4c6b2,
    waveletHex: 0xffffff,
    waveletAlpha: 0.34,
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
        uFlowPhase: 0,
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
        uWaveDrift: 0,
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

  /** 仅搅拌(Shuffle)时才温和提速整碗水流；普通点击水果不调用整碗加速，避免波纹乱窜 */
  triggerSurge(strength = 1.0): void {
    if (strength >= 1.5) {
      this.stirBoost = Math.min(1.0, Math.max(this.stirBoost, 0.85));
    }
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
    slot.duration = options?.durationSec ?? 0.62;
    slot.strength = Math.max(0.01, Math.min(0.024, (options?.alpha ?? 0.28) * 0.065));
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
    this.stirBoost = Math.max(0, this.stirBoost - dt * 0.9);

    // 单调积分相位：常态恒定温润舒缓流速，仅搅拌时平滑轻度加速，绝无任何点击跳变或倒流！
    const shuffleExtra = isShuffling ? 0.65 : this.stirBoost * 0.35;
    this.flowPhase += dt * (0.11 + shuffleExtra * 0.08);
    this.waveDrift += dt * (0.044 + shuffleExtra * 0.04);

    if (isShuffling) {
      this.stirRippleAccumSec += dt;
      if (this.stirRippleAccumSec >= 0.38) {
        this.stirRippleAccumSec = 0;
        const a = Math.random() * TAU;
        const d = Math.sqrt(Math.random()) * 0.48;
        this.spawnSoftRipple(
          this.centerX + Math.cos(a) * this.rx * d,
          this.centerY + Math.sin(a) * this.ry * d,
          { durationSec: 0.65, alpha: 0.26 },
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
      this.deepUniforms.uFlowPhase = this.flowPhase;
    }
    if (this.surfaceUniforms) {
      this.surfaceUniforms.uTime = this.elapsedSec;
      this.surfaceUniforms.uWaveDrift = this.waveDrift;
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
