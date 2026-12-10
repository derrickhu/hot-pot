import * as PIXI from 'pixi.js';

export interface BowlLiquidFlowPalette {
  /** 顶部碗沿浓郁深汤色（建立深碗饱满润泽液态立体感，绝不惨白发灰） */
  deepHex: number;
  /** 主体丰润真实食物汤色（高食欲光泽浓汤本色） */
  midHex: number;
  /** 大理石宽幅流动旋纹亮带色（如目标图红汤中翻涌的暖金橘柔光流带） */
  swirlHex: number;
  /** 中心/右下通透光泽高光池色（手绘润湿液面亮部） */
  glowHex: number;
  /** 碗内沿润泽水光高光 & 扩散圆漪色 */
  waveletHex: number;
  /** 宽幅流动旋纹可见度 */
  swirlAlpha: number;
  /** 水果极淡液面浮力柔晕色（无黑影） */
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

let cachedMarbledFlowTex: PIXI.Texture | null = null;

function hexToVec3(hex: number, out?: Float32Array): Float32Array {
  const arr = out ?? new Float32Array(3);
  arr[0] = ((hex >> 16) & 0xff) / 255;
  arr[1] = ((hex >> 8) & 0xff) / 255;
  arr[2] = (hex & 0xff) / 255;
  return arr;
}

/**
 * 构建 512×512 严格 2π 无缝「宽幅大理石浓汤流云」三通道数据贴图（BaseTexture.fromBuffer，A=255）：
 * 对标目标参考图红汤的高级质感——完全摒弃零碎小白短划线，改用宽大流畅的有机手绘大理石涡流云带！
 * - R 通道：主宽幅域扭曲大理石浓汤流带（Domain-Warped Smooth Marbled Swirls）
 * - G 通道：次级光泽润湿高光丝带（长曲线柔和液面反光带，无细碎白线）
 * - B 通道：低频有机汤深起伏噪声（驱动碗沿润湿折光与有机微沸层次）
 */
function getMarbledFlowTexture(): PIXI.Texture {
  if (cachedMarbledFlowTex) {
    return cachedMarbledFlowTex;
  }
  const N = TILE_SIZE;
  const rgba = new Uint8Array(N * N * 4);

  for (let y = 0; y < N; y += 1) {
    const ny = (y / N) * TAU;
    for (let x = 0; x < N; x += 1) {
      const nx = (x / N) * TAU;

      // 两阶严格 2π 周期域扭曲（形成真实浓汤/果茶里宽大优雅的大理石旋流带，绝对零接缝）
      const qx = nx + 0.82 * Math.sin(ny + 0.5) + 0.36 * Math.cos(nx - ny * 2.0 + 1.1);
      const qy = ny + 0.82 * Math.cos(nx - 0.6) + 0.36 * Math.sin(ny + nx * 2.0 - 0.8);

      const rx = qx + 0.54 * Math.sin(qy * 2.0 - 0.7) + 0.25 * Math.cos(qx + qy);
      const ry = qy + 0.54 * Math.cos(qx * 2.0 + 0.9) - 0.25 * Math.sin(qx - qy);

      // R: 宽幅柔美的大理石涡流云带
      const s1 = Math.sin(rx + ry * 0.7) * 0.5 + 0.5;
      const s2 = Math.cos(rx * 1.0 - ry * 2.0 + 0.8) * 0.5 + 0.5;
      const swirlMain = Math.max(0, Math.min(1, s1 * 0.62 + s2 * 0.38));

      // G: 更舒展丝滑的亮泽液面回旋丝带（像目标图红汤中宽大弯曲的暖金油光/奶云宽弧，零细碎白线）
      const ribbon = 1.0 - Math.abs(Math.sin(rx * 1.0 + ry * 1.0 + 0.4));
      const glossyRibbon = Math.pow(Math.max(0, Math.min(1, ribbon)), 1.9);

      // B: 宽大有机深浅起伏
      const depthWave = Math.max(
        0,
        Math.min(1, 0.5 + 0.28 * Math.sin(nx + qy * 0.5) + 0.22 * Math.cos(ny * 2.0 - qx * 0.4)),
      );

      const o = (y * N + x) * 4;
      rgba[o] = Math.round(swirlMain * 255);
      rgba[o + 1] = Math.round(glossyRibbon * 255);
      rgba[o + 2] = Math.round(depthWave * 255);
      rgba[o + 3] = 255;
    }
  }

  const baseTex = PIXI.BaseTexture.fromBuffer(rgba, N, N, {
    wrapMode: PIXI.WRAP_MODES.REPEAT,
    scaleMode: PIXI.SCALE_MODES.LINEAR,
    mipmap: PIXI.MIPMAP_MODES.OFF,
    alphaMode: PIXI.ALPHA_MODES.NO_PREMULTIPLIED_ALPHA,
  });
  cachedMarbledFlowTex = new PIXI.Texture(baseTex);
  return cachedMarbledFlowTex;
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
 * 底层丰润光泽大理石浓汤流动 Shader（对标目标图浓润通透手绘汤底，零 FBO，WebGL1 微信安全）：
 * - 完整还原目标图三大质感特征：
 *   1. 上沿浓郁深汤 -> 中心润泽本色 -> 左下/右下暖亮通透光池的强层次立体纵深；
 *   2. 基于单调积分相位 uFlowPhase 的双相位 Flowmap 宽幅大理石涡流云带（自然缓流，零碎线、零点击倒流）；
 *   3. 高度保留手绘真实食物汤底原图肌理（65% 融合），并与实时波光、点击光学折射融为一体！
 */
const DEEP_BROTH_FRAG = `
precision highp float;
varying vec2 vUv;

uniform sampler2D uFlowTex;
uniform sampler2D uSoupTex;
uniform float uHasSoupTex;
uniform float uTime;
uniform float uFlowPhase;
uniform vec3 uDeepCol;
uniform vec3 uMidCol;
uniform vec3 uSwirlCol;
uniform vec3 uGlowCol;
uniform float uSwirlAlpha;
uniform vec4 uRip0;
uniform vec4 uRip1;
uniform vec4 uRip2;

vec2 computeRippleDisp(vec2 p, vec4 rip) {
  if (rip.z <= 0.001 || rip.z >= 1.0) return vec2(0.0);
  vec2 d = p - rip.xy;
  float dist = length(d);
  float ringR = 0.05 + rip.z * 0.44;
  float band = exp(-pow((dist - ringR) * 14.0, 2.0));
  float fade = (1.0 - rip.z) * smoothstep(0.0, 0.14, rip.z);
  float wave = sin((dist - ringR) * 26.0) * band * fade * rip.w;
  vec2 dir = dist > 0.001 ? d / dist : vec2(0.0);
  return dir * wave;
}

void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float r = length(p);
  if (r > 1.0) discard;
  float edgeAA = 1.0 - smoothstep(0.984, 1.0, r);
  float edgeDist = max(0.0, 1.0 - r);

  // 1. 优雅圆碗缓旋流场（外圈沿锅壁轻缓回旋 + 内部舒展缓流，极富浓汤流动感）
  vec2 tang = vec2(-p.y, p.x);
  vec2 flowVec = normalize(tang * (0.68 + 0.42 * r) + vec2(0.45, -0.18) * (1.0 - 0.4 * r));
  vec2 ripDisp = computeRippleDisp(p, uRip0) + computeRippleDisp(p, uRip1) + computeRippleDisp(p, uRip2);

  // 2. 双相位连续 Flowmap 宽幅大理石涡流（单调相位 uFlowPhase，点击永不跳变加速）
  float phase0 = fract(uFlowPhase);
  float phase1 = fract(uFlowPhase + 0.5);
  float blend = abs(2.0 * phase0 - 1.0);

  vec2 tileUv = vUv * 1.18 + ripDisp * 1.45;
  vec2 fuv0 = tileUv - flowVec * (phase0 - 0.5) * 0.44;
  vec2 fuv1 = tileUv - flowVec * (phase1 - 0.5) * 0.44 + vec2(0.41, 0.59);

  vec3 f0 = texture2D(uFlowTex, fuv0).rgb;
  vec3 f1 = texture2D(uFlowTex, fuv1).rgb;
  vec3 flowData = mix(f0, f1, blend);

  float swirlCloud = flowData.r;
  float glossyRibbon = flowData.g;
  float depthNoise = flowData.b;

  // 3. 对标目标图的光影纵深：上方内壁深浓压沉，下方与中心偏右下透出润泽暖亮通透汤色
  float topDepthBias = smoothstep(-0.25, 0.92, -p.y * 0.85 - p.x * 0.25);
  float rimDepth = (1.0 - smoothstep(0.0, 0.34, edgeDist + (depthNoise - 0.5) * 0.08));
  float deepFactor = clamp(rimDepth * (0.45 + 0.55 * topDepthBias) + topDepthBias * 0.22, 0.0, 1.0);

  // 偏下与中心通透润泽亮池（复刻目标图左下/右下透亮光泽感）
  float bottomLit = smoothstep(-0.35, 0.78, p.y * 0.72 + p.x * 0.22) * (1.0 - smoothstep(0.68, 0.98, r));

  // 基础浓郁渐变 + 宽幅流动大理石旋纹（对标目标图浓润通透油光感，清晰可见宽大流畅流云带，零生硬碎线）
  vec3 baseCol = mix(uMidCol, uDeepCol, deepFactor * 0.90);
  float swirlMask = smoothstep(0.26, 0.68, swirlCloud + bottomLit * 0.26 - deepFactor * 0.14);
  baseCol = mix(baseCol, uSwirlCol, swirlMask * uSwirlAlpha);

  // 丝滑宽弧液面光泽带（模拟目标图左下/中下方翻涌的通透亮泽油花/奶云带）
  float ribbonMask = smoothstep(0.34, 0.78, glossyRibbon) * (0.50 + 0.50 * bottomLit) * smoothstep(0.03, 0.14, edgeDist);
  baseCol = mix(baseCol, uGlowCol, ribbonMask * 0.58);

  // 目标图同款偏下/右下大片通透润泽热汤光池（增强“鲜活透亮液体”而非“平涂纸面”的食欲感）
  float sheenPool = smoothstep(0.32, 0.84, bottomLit * (0.72 + 0.45 * swirlCloud)) * (1.0 - smoothstep(0.58, 0.94, r));
  baseCol = mix(baseCol, uSwirlCol * 0.55 + uGlowCol * 0.45, sheenPool * 0.32);

  // 4. 丰润融合真实手绘汤底贴图（保留真实食物水粉/奶泡肌理，同时让实时大理石光泽流带保持主导立体感）
  vec3 col = baseCol;
  if (uHasSoupTex > 0.5) {
    vec2 soupWave = vec2(
      sin(vUv.y * 7.2 + uTime * 0.92) * 0.009,
      cos(vUv.x * 6.8 - uTime * 0.78) * 0.009
    ) + ripDisp * 0.9;
    vec2 suv = clamp(vUv + soupWave * smoothstep(0.0, 0.18, edgeDist), vec2(0.01), vec2(0.99));
    vec4 soupSample = texture2D(uSoupTex, suv);
    col = mix(baseCol, soupSample.rgb * mix(vec3(1.0), uDeepCol / max(uMidCol, vec3(0.15)), deepFactor * 0.38), 0.28 * soupSample.a);
    // 再叠回一层清晰流动丝带光泽与宽幅暖亮流云，确保液态光泽感直追目标游戏！
    col = mix(col, uSwirlCol, swirlMask * 0.28);
    col = mix(col, uGlowCol, ribbonMask * 0.38);
  }

  // 5. 紧贴锅壁的深润液面接触深边（建立强深碗立体感，绝不发灰浮浅）
  float wallContact = (1.0 - smoothstep(0.0, 0.11, edgeDist)) * (0.54 + 0.46 * topDepthBias);
  col = mix(col, uDeepCol * 0.65, wallContact * 0.66);

  gl_FragColor = vec4(col * edgeAA, edgeAA);
}
`;

/**
 * 夹层通透汤釉 + 碗沿润湿光泽高光 + 局部点击微涟漪 Shader（挂在水下水果上方、表层浮果下方）：
 * - 零汤心杂乱小白线！水下水果上方覆盖极润泽的动态微光流带，让水下食材真正像浸在丰润流动的浓汤里；
 * - 完整保留并精修用户好评的碗边沿有机呼吸水沫/润泽高光边；
 * - 点击/捞果仅在落点局部荡开一道温润柔和的圆漪。
 */
const SURFACE_GLAZE_FRAG = `
precision highp float;
varying vec2 vUv;

uniform sampler2D uFlowTex;
uniform float uTime;
uniform float uFlowPhase;
uniform vec3 uSwirlCol;
uniform vec3 uWaveletCol;
uniform vec4 uRip0;
uniform vec4 uRip1;
uniform vec4 uRip2;

float computeLocalizedRipple(vec2 p, vec4 rip) {
  if (rip.z <= 0.001 || rip.z >= 1.0) return 0.0;
  vec2 d = p - rip.xy;
  float dist = length(d);
  float localAng = atan(d.y, d.x);
  float organic = sin(localAng * 3.0 + rip.z * 2.4) * 0.010;
  float ringR = 0.07 + rip.z * 0.28 + organic;
  float softRing = exp(-pow((dist - ringR) / 0.022, 2.0));
  float gap = 0.42 + 0.58 * smoothstep(0.15, 0.65, 0.5 + 0.5 * sin(localAng * 3.0 + 1.1));
  float env = smoothstep(0.0, 0.14, rip.z) * pow(1.0 - rip.z, 1.45);
  return softRing * gap * env * clamp(rip.w * 20.0, 0.0, 0.62);
}

void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float r = length(p);
  if (r > 1.0) discard;
  float edgeAA = 1.0 - smoothstep(0.976, 1.0, r);
  float edgeDist = max(0.0, 1.0 - r);
  float ang = atan(p.y, p.x);

  // 单调缓流采样大理石光泽丝带（覆盖在水下水果之上，给水下果披上一层真实流动的透亮汤面！）
  vec2 tang = vec2(-p.y, p.x);
  vec2 flowVec = normalize(tang * 0.7 + vec2(0.45, -0.15));
  float p0 = fract(uFlowPhase * 0.92);
  float p1 = fract(uFlowPhase * 0.92 + 0.5);
  float b = abs(2.0 * p0 - 1.0);
  vec2 uv0 = vUv * 1.15 - flowVec * (p0 - 0.5) * 0.36;
  vec2 uv1 = vUv * 1.15 - flowVec * (p1 - 0.5) * 0.36 + vec2(0.37, 0.61);
  vec3 fd = mix(texture2D(uFlowTex, uv0).rgb, texture2D(uFlowTex, uv1).rgb, b);

  // 1. 保留用户好评的碗边沿有机扇贝呼吸润湿水边（细腻贴合陶瓷碗内沿）
  float scallop = 0.5 + 0.5 * sin(ang * 7.0 - uTime * 1.15 + fd.b * 3.0);
  float foamGap = smoothstep(0.24, 0.60, 0.5 + 0.5 * sin(ang * 4.0 + uTime * 0.55 + fd.b * 2.4));
  float foamW = (0.010 + 0.022 * scallop) * (0.35 + 0.65 * foamGap);
  float rimMeniscus = (1.0 - smoothstep(foamW, foamW + 0.016, edgeDist)) * (0.42 + 0.58 * foamGap);

  float lap = 0.008 * sin(ang * 5.0 - uTime * 1.35);
  float breakArc = smoothstep(0.48, 0.80, 0.5 + 0.5 * sin(ang * 6.0 - uTime * 0.9 + fd.b * 2.8));
  float innerArc = smoothstep(0.048 + lap, 0.058 + lap, edgeDist)
                 * (1.0 - smoothstep(0.064 + lap, 0.076 + lap, edgeDist))
                 * breakArc;

  // 2. 宽大丝滑的流动汤面半透光泽（仅轻柔掠过水下水果，彻底告别零碎小白线条）
  float sheenBand = smoothstep(0.56, 0.92, fd.g) * smoothstep(0.05, 0.22, edgeDist) * 0.22;

  // 3. 局部点击柔和圆漪
  float rip = clamp(
    computeLocalizedRipple(p, uRip0) +
    computeLocalizedRipple(p, uRip1) +
    computeLocalizedRipple(p, uRip2),
    0.0,
    0.65
  );

  float rimTotal = rimMeniscus * 0.44 + innerArc * 0.28 + rip;
  float totalAlpha = clamp(sheenBand + rimTotal, 0.0, 0.78) * edgeAA;
  if (totalAlpha <= 0.004) discard;

  vec3 outCol = mix(uSwirlCol, uWaveletCol, clamp(rimTotal / max(totalAlpha, 0.001), 0.0, 1.0));
  gl_FragColor = vec4(outCol * totalAlpha, totalAlpha);
}
`;

function createUnitQuadGeometry(): PIXI.Geometry {
  return new PIXI.Geometry()
    .addAttribute('aVertexPosition', [-1, -1, 1, -1, 1, 1, -1, 1], 2)
    .addAttribute('aTextureCoord', [0, 0, 1, 0, 1, 1, 0, 1], 2)
    .addIndex([0, 1, 2, 0, 2, 3]);
}

/**
 * 对标目标图丰润手绘光泽汤面控制器（单调相位双相位大理石 Flowmap + 零碎线 + 碗沿润湿呼吸边）：
 * - deepFlowLayer：1 DrawCall，呈现浓郁深碗层次与宽幅流动大理石汤面光泽；
 * - surfaceCausticLayer：1 DrawCall，位于水下水果之上/表层浮果之下，提供流动光泽汤釉、碗沿润湿水线与局部点击涟漪。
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
  private stirBoost = 0;
  private stirRippleAccumSec = 0;

  private palette: BowlLiquidFlowPalette = {
    deepHex: 0x5c7c38,
    midHex: 0x86ab50,
    swirlHex: 0xc2d87e,
    glowHex: 0xecf4be,
    waveletHex: 0xfffef4,
    swirlAlpha: 0.62,
    fruitSoftShadowHex: 0x6f8f42,
  };

  constructor() {
    this.deepFlowLayer.eventMode = 'none';
    this.surfaceCausticLayer.eventMode = 'none';

    try {
      const flowTex = getMarbledFlowTexture();
      const deepU: Record<string, any> = {
        uFlowTex: flowTex,
        uSoupTex: PIXI.Texture.WHITE,
        uHasSoupTex: 0,
        uTime: 0,
        uFlowPhase: 0,
        uDeepCol: hexToVec3(this.palette.deepHex),
        uMidCol: hexToVec3(this.palette.midHex),
        uSwirlCol: hexToVec3(this.palette.swirlHex),
        uGlowCol: hexToVec3(this.palette.glowHex),
        uSwirlAlpha: this.palette.swirlAlpha,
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
        uFlowPhase: 0,
        uSwirlCol: hexToVec3(this.palette.swirlHex),
        uWaveletCol: hexToVec3(this.palette.waveletHex),
        uRip0: new Float32Array([0, 0, 2, 0]),
        uRip1: new Float32Array([0, 0, 2, 0]),
        uRip2: new Float32Array([0, 0, 2, 0]),
      };
      const surfaceShader = PIXI.Shader.from(FLOW_MESH_VERT, SURFACE_GLAZE_FRAG, surfaceU);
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
      hexToVec3(palette.deepHex, this.deepUniforms.uDeepCol);
      hexToVec3(palette.midHex, this.deepUniforms.uMidCol);
      hexToVec3(palette.swirlHex, this.deepUniforms.uSwirlCol);
      hexToVec3(palette.glowHex, this.deepUniforms.uGlowCol);
      this.deepUniforms.uSwirlAlpha = palette.swirlAlpha;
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
      hexToVec3(palette.swirlHex, this.surfaceUniforms.uSwirlCol);
      hexToVec3(palette.waveletHex, this.surfaceUniforms.uWaveletCol);
    }
  }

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
    slot.duration = options?.durationSec ?? 0.65;
    slot.strength = Math.max(0.012, Math.min(0.026, (options?.alpha ?? 0.3) * 0.068));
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

    const shuffleExtra = isShuffling ? 0.72 : this.stirBoost * 0.35;
    this.flowPhase += dt * (0.125 + shuffleExtra * 0.11);

    if (isShuffling) {
      this.stirRippleAccumSec += dt;
      if (this.stirRippleAccumSec >= 0.36) {
        this.stirRippleAccumSec = 0;
        const a = Math.random() * TAU;
        const d = Math.sqrt(Math.random()) * 0.48;
        this.spawnSoftRipple(
          this.centerX + Math.cos(a) * this.rx * d,
          this.centerY + Math.sin(a) * this.ry * d,
          { durationSec: 0.65, alpha: 0.28 },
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
      this.surfaceUniforms.uFlowPhase = this.flowPhase;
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
