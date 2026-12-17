import * as PIXI from 'pixi.js';
import type { BowlContainerShape } from '@/game/BowlContainerGeometry';

export interface BowlLiquidFlowPalette {
  /** 顶部碗沿浓郁深汤色（建立深碗饱满润泽液态立体感，绝不惨白发灰） */
  deepHex: number;
  /** 主体丰润真实食物汤色（高食欲光泽浓汤本色） */
  midHex: number;
  /** 大理石宽幅流动旋纹亮带色（如红油/奶汤中翻涌的暖金橘柔光流带） */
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

export interface BowlLiquidConfigureOptions {
  /** 器皿几何形态（支持圆碗 / 方锅 / 九宫格 / 八角盒） */
  readonly shape?: BowlContainerShape;
  /**
   * 吃遍世界实绘锅底模式：按 uSoupUvRect 采样并实时液态波动底层手绘红油/高汤原画，
   * 同时叠加通透流动油光对流与沿锅壁真实起伏拍岸波浪（绝不糊白原画，不溢出铜壁/木框！）。
   */
  readonly worldOverlay?: boolean;
  /** 底层汤贴图内液腔对应 UV 区域 [uMin, vMin, uSpan, vSpan]（圆碗为 [0,0,1,1]，吃遍世界按实测净汤腔传入） */
  readonly soupUvRect?: readonly [number, number, number, number];
  /** 底层手绘汤面流动折射幅度（默认 0.014；川渝九宫格铜隔断用 0.0048 保持隔断稳重微颤） */
  readonly warpScale?: number;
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

function shapeToModeFloat(shape: BowlContainerShape | undefined): number {
  if (shape === 'rounded_square' || shape === 'quad_grid') return 1.0;
  if (shape === 'octagon_box') return 2.0;
  return 0.0;
}

/**
 * 构建 512×512 严格 2π 无缝「宽幅大理石浓汤流云」三通道数据贴图（BaseTexture.fromBuffer，A=255）：
 * - R 通道：主宽幅域扭曲大理石浓汤流带（Domain-Warped Smooth Marbled Swirls）
 * - G 通道：次级光泽润湿高光丝带（长曲线柔和液面反光带，无细碎白线）
 * - B 通道：低频有机汤深起伏噪声（驱动锅壁润湿起伏折光与微沸层次）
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

      const qx = nx + 0.82 * Math.sin(ny + 0.5) + 0.36 * Math.cos(nx - ny * 2.0 + 1.1);
      const qy = ny + 0.82 * Math.cos(nx - 0.6) + 0.36 * Math.sin(ny + nx * 2.0 - 0.8);

      const rx = qx + 0.54 * Math.sin(qy * 2.0 - 0.7) + 0.25 * Math.cos(qx + qy);
      const ry = qy + 0.54 * Math.cos(qx * 2.0 + 0.9) - 0.25 * Math.sin(qx - qy);

      const s1 = Math.sin(rx + ry * 0.7) * 0.5 + 0.5;
      const s2 = Math.cos(rx * 1.0 - ry * 2.0 + 0.8) * 0.5 + 0.5;
      const swirlMain = Math.max(0, Math.min(1, s1 * 0.62 + s2 * 0.38));

      const ribbon = 1.0 - Math.abs(Math.sin(rx * 1.0 + ry * 1.0 + 0.4));
      const glossyRibbon = Math.pow(Math.max(0, Math.min(1, ribbon)), 1.85);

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

const SHAPE_SDF_GLSL = `
float shapeSdf(vec2 p, float shapeMode) {
  if (shapeMode > 1.5) {
    vec2 a = abs(p);
    float dBox = max(a.x, a.y) - 1.0;
    float dDiag = (a.x + a.y - 1.42) * 0.7071;
    return max(dBox, dDiag);
  }
  if (shapeMode > 0.5) {
    float cr = 0.20;
    vec2 q = abs(p) - (1.0 - cr);
    return length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - cr;
  }
  return length(p) - 1.0;
}

// 底层湿壁退潮暗槽与表层拍壁高光弯月面共用同一精确起伏波形（100% 像素级锁相！）
// 基准紧贴锅壁 0.022，波峰直抵内壁 0.002、波谷柔和退潮至 0.056，自然起伏不悬空
float computeWallSlosh(float ang, float t, float stir) {
  float w =
      0.017 * sin(ang * 5.0 - t * 2.55)
    + 0.011 * sin(ang * 8.0 + t * 1.90 + 1.1)
    + 0.007 * cos(ang * 3.0 - t * 1.25 - 0.6);
  return clamp(0.022 + w * (1.0 + stir * 0.72), 0.002, 0.062);
}
`;

/**
 * 底层丰润光泽浓汤流动 Shader（支持圆形果碗 + 方形九宫格/木锅 + 吃遍世界实绘活汤模式）：
 * - 全器皿统一精确 SDF + 真实起伏液面退涨岸线（computeWallSlosh）：波峰紧贴锅壁，波谷退潮露出湿润深影内壁，彻底打破死图边缘；
 * - 主线模式 (uWorldOverlay < 0.5)：完整渲染丰润流动果汤 + 真实手绘汤纹折射 + 起伏湿壁接触影；
 * - 吃遍世界模式 (uWorldOverlay > 0.5)：直接按 uSoupUvRect 采样并实时液态波动底层手绘红油/高汤/冬阴功原画，再叠加热汤对流油光丝带与紧贴铜壁/木壁起伏的液面接触影。
 */
const DEEP_BROTH_FRAG = `
precision highp float;
varying vec2 vUv;

uniform sampler2D uFlowTex;
uniform sampler2D uSoupTex;
uniform float uHasSoupTex;
uniform vec4 uSoupUvRect;
uniform float uWarpScale;
uniform float uShapeMode;
uniform float uWorldOverlay;
uniform float uTime;
uniform float uFlowPhase;
uniform float uStirBoost;
uniform vec3 uDeepCol;
uniform vec3 uMidCol;
uniform vec3 uSwirlCol;
uniform vec3 uGlowCol;
uniform float uSwirlAlpha;
uniform vec4 uRip0;
uniform vec4 uRip1;
uniform vec4 uRip2;

${SHAPE_SDF_GLSL}

vec2 computeRippleDisp(vec2 p, vec4 rip) {
  if (rip.z <= 0.001 || rip.z >= 1.0) return vec2(0.0);
  vec2 d = p - rip.xy;
  float dist = length(d);
  float ringR = 0.05 + rip.z * 0.46;
  float band = exp(-pow((dist - ringR) * 13.0, 2.0));
  float fade = (1.0 - rip.z) * smoothstep(0.0, 0.14, rip.z);
  float wave = sin((dist - ringR) * 26.0) * band * fade * rip.w;
  vec2 dir = dist > 0.001 ? d / dist : vec2(0.0);
  return dir * wave;
}

void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float sdf = shapeSdf(p, uShapeMode);
  if (sdf > 0.0) discard;
  float edgeAA = 1.0 - smoothstep(-0.022, 0.0, sdf);
  float edgeDist = max(0.0, -sdf);
  float r = clamp(1.0 - edgeDist, 0.0, 1.0);
  float ang = atan(p.y, p.x);

  // 1. 缓旋对流流场 + 拍壁回旋 + 局部点击波纹位移
  vec2 tang = vec2(-p.y, p.x);
  float lenT = max(0.15, length(tang));
  vec2 flowVec = normalize((tang / lenT) * (0.74 + 0.36 * r) + vec2(0.46, -0.22) * (1.0 - 0.35 * r));
  vec2 ripDisp = computeRippleDisp(p, uRip0) + computeRippleDisp(p, uRip1) + computeRippleDisp(p, uRip2);

  // 2. 双相位连续 Flowmap 宽幅大理石对流涡流
  float phase0 = fract(uFlowPhase);
  float phase1 = fract(uFlowPhase + 0.5);
  float blend = abs(2.0 * phase0 - 1.0);

  vec2 tileUv = vUv * 1.24 + ripDisp * 1.65;
  vec2 fuv0 = tileUv - flowVec * (phase0 - 0.5) * 0.56;
  vec2 fuv1 = tileUv - flowVec * (phase1 - 0.5) * 0.56 + vec2(0.41, 0.59);

  vec3 f0 = texture2D(uFlowTex, fuv0).rgb;
  vec3 f1 = texture2D(uFlowTex, fuv1).rgb;
  vec3 flowData = mix(f0, f1, blend);

  float swirlCloud = flowData.r;
  float glossyRibbon = flowData.g;
  float depthNoise = flowData.b;

  // 紧贴锅壁的真实液面起伏岸线（waterlineDist < 0 为退潮露出的柔润湿壁影，waterlineDist ≈ 0 为拍岸波峰！）
  float shoreline = computeWallSlosh(ang, uTime, uStirBoost);
  float waterlineDist = edgeDist - shoreline;
  float wetTrough = 1.0 - smoothstep(-0.012, 0.028, waterlineDist);
  float rimCrestGlow = exp(-pow((waterlineDist - 0.012) / 0.026, 2.0));

  // ==================== 吃遍世界模式：手绘原画实汤活水波动 + 对流油光 + 拍壁起伏岸线 ====================
  if (uWorldOverlay > 0.5) {
    float simmerWave = 0.5 + 0.5 * sin(p.x * 5.4 + p.y * 4.6 - uTime * 2.05 + swirlCloud * 4.4);
    float darkCurrent = smoothstep(0.54, 0.94, (1.0 - swirlCloud) * 0.62 + simmerWave * 0.38) * smoothstep(0.02, 0.20, edgeDist);
    float brightOilRibbon = smoothstep(0.46, 0.84, glossyRibbon * 0.72 + simmerWave * 0.34) * smoothstep(0.02, 0.14, edgeDist);
    float swirlGlow = smoothstep(0.42, 0.84, swirlCloud) * smoothstep(0.03, 0.22, edgeDist);

    if (uHasSoupTex > 0.5) {
      // 直接波动采样底层手绘红油/高汤像素，让整锅原画汤纹肉眼可见地缓缓流转与涌动
      vec2 waveUv = vec2(
        sin(p.y * 6.8 + uTime * 2.15 + swirlCloud * 2.4) * uWarpScale,
        cos(p.x * 6.4 - uTime * 1.85 - depthNoise * 2.2) * uWarpScale
      ) + ripDisp * 0.45;
      float innerWarpMask = smoothstep(0.0, 0.12, edgeDist);
      vec2 baseSuv = uSoupUvRect.xy + vUv * uSoupUvRect.zw;
      vec2 minUv = uSoupUvRect.xy + vec2(0.002);
      vec2 maxUv = uSoupUvRect.xy + uSoupUvRect.zw - vec2(0.002);
      vec2 suv = clamp(baseSuv + waveUv * uSoupUvRect.zw * innerWarpMask, minUv, maxUv);
      vec4 potSample = texture2D(uSoupTex, suv);

      vec3 col = potSample.rgb;
      // 慢沸深浅对流色带 + 温暖油光流带
      col = mix(col, uDeepCol * 0.80, darkCurrent * 0.18);
      col = mix(col, uSwirlCol, swirlGlow * 0.16);
      col = mix(col, mix(uSwirlCol, uGlowCol, 0.72), brightOilRibbon * 0.32);
      // 拍壁湿润退潮柔影 + 波峰暖油高光（随 waterlineDist 自然起伏，绝不生硬画圈！）
      col = mix(col, uDeepCol * 0.74, wetTrough * 0.36);
      col = mix(col, uGlowCol, rimCrestGlow * 0.22 * (1.0 - wetTrough * 0.65));
      float a = edgeAA * potSample.a;
      gl_FragColor = vec4(col * a, a);
      return;
    }

    float darkA = clamp(darkCurrent * 0.18 + wetTrough * 0.42, 0.0, 0.50);
    float lightA = clamp(brightOilRibbon * 0.30 + swirlGlow * 0.16 + rimCrestGlow * 0.26, 0.0, 0.50);
    float totalA = clamp(darkA + lightA, 0.0, 0.58) * edgeAA;
    if (totalA <= 0.004) discard;
    vec3 darkMix = uDeepCol * 0.70;
    vec3 lightMix = mix(uSwirlCol, uGlowCol, clamp(brightOilRibbon * 0.85 + rimCrestGlow * 0.75, 0.0, 1.0));
    vec3 outCol = mix(darkMix, lightMix, lightA / max(darkA + lightA, 0.001));
    gl_FragColor = vec4(outCol * totalA, totalA);
    return;
  }

  // ==================== 主线鲜果碗模式：丰润流动果汤 + 起伏锅壁接触影 ====================
  float topDepthBias = smoothstep(-0.25, 0.92, -p.y * 0.85 - p.x * 0.25);
  float rimDepth = 1.0 - smoothstep(0.0, 0.34, max(0.0, waterlineDist) + (depthNoise - 0.5) * 0.08);
  float deepFactor = clamp(rimDepth * (0.45 + 0.55 * topDepthBias) + topDepthBias * 0.22, 0.0, 1.0);

  float bottomLit = smoothstep(-0.35, 0.78, p.y * 0.72 + p.x * 0.22) * (1.0 - smoothstep(0.68, 0.98, r));

  vec3 baseCol = mix(uMidCol, uDeepCol, deepFactor * 0.70);
  float swirlMask = smoothstep(0.22, 0.68, swirlCloud + bottomLit * 0.26 - deepFactor * 0.14);
  baseCol = mix(baseCol, uSwirlCol, swirlMask * uSwirlAlpha);

  float ribbonMask = smoothstep(0.30, 0.75, glossyRibbon) * (0.54 + 0.46 * bottomLit) * smoothstep(0.02, 0.14, max(0.0, waterlineDist));
  baseCol = mix(baseCol, uGlowCol, ribbonMask * 0.68);

  float sheenPool = smoothstep(0.30, 0.82, bottomLit * (0.72 + 0.45 * swirlCloud)) * (1.0 - smoothstep(0.58, 0.94, r));
  baseCol = mix(baseCol, uSwirlCol * 0.55 + uGlowCol * 0.45, sheenPool * 0.36);

  vec3 col = baseCol;
  if (uHasSoupTex > 0.5) {
    vec2 soupWave = vec2(
      sin(vUv.y * 7.8 + uTime * 1.65) * uWarpScale,
      cos(vUv.x * 7.4 - uTime * 1.45) * uWarpScale
    ) + ripDisp * 1.15;
    vec2 suv = clamp(vUv + soupWave * smoothstep(0.0, 0.15, edgeDist), vec2(0.01), vec2(0.99));
    vec4 soupSample = texture2D(uSoupTex, suv);
    col = mix(baseCol, soupSample.rgb * mix(vec3(1.0), uDeepCol / max(uMidCol, vec3(0.18)), deepFactor * 0.24), 0.34 * soupSample.a);
    col = mix(col, uSwirlCol, swirlMask * 0.34);
    col = mix(col, uGlowCol, ribbonMask * 0.44);
  }

  // 紧贴陶瓷内壁随波退涨的柔润深影接触带 + 波峰水光（自然起伏拍壁，无塑料边线感）
  col = mix(col, uDeepCol * 0.78, wetTrough * (0.36 + 0.26 * topDepthBias));
  col = mix(col, uGlowCol, rimCrestGlow * 0.20 * (1.0 - wetTrough * 0.7));

  gl_FragColor = vec4(col * edgeAA, edgeAA);
}
`;

/**
 * 夹层流动汤釉 + 沿锅壁起伏拍岸水浪 + 局部点击波纹 Shader（挂在水下食材上方、表层浮菜下方）：
 * - 与 DEEP_BROTH_FRAG 共用 computeWallSlosh 锁相起伏曲线：亮泽弯月面水光紧贴起伏液岸蛇行涌动；
 * - 双错峰内推细浪弧源源不断从锅壁向锅心轻柔滚进；
 * - 锅心持续漂移柔和液面光泽波带 + 点击捞菜从落点荡开扩散圆漪。
 */
const SURFACE_GLAZE_FRAG = `
precision highp float;
varying vec2 vUv;

uniform sampler2D uFlowTex;
uniform float uShapeMode;
uniform float uWorldOverlay;
uniform float uTime;
uniform float uFlowPhase;
uniform float uStirBoost;
uniform vec3 uSwirlCol;
uniform vec3 uWaveletCol;
uniform vec4 uRip0;
uniform vec4 uRip1;
uniform vec4 uRip2;

${SHAPE_SDF_GLSL}

float computeLocalizedRipple(vec2 p, vec4 rip) {
  if (rip.z <= 0.001 || rip.z >= 1.0) return 0.0;
  vec2 d = p - rip.xy;
  float dist = length(d);
  float localAng = atan(d.y, d.x);
  float organic = sin(localAng * 3.0 + rip.z * 2.8) * 0.012;
  float ringR = 0.06 + rip.z * 0.30 + organic;
  float softRing = exp(-pow((dist - ringR) / 0.022, 2.0));
  float gap = 0.45 + 0.55 * smoothstep(0.15, 0.65, 0.5 + 0.5 * sin(localAng * 3.0 + 1.1));
  float env = smoothstep(0.0, 0.14, rip.z) * pow(1.0 - rip.z, 1.40);
  return softRing * gap * env * clamp(rip.w * 24.0, 0.0, 0.72);
}

void main() {
  vec2 p = (vUv - 0.5) * 2.0;
  float sdf = shapeSdf(p, uShapeMode);
  if (sdf > 0.0) discard;
  float edgeAA = 1.0 - smoothstep(-0.024, 0.0, sdf);
  float edgeDist = max(0.0, -sdf);
  float ang = atan(p.y, p.x);

  // 1. 双相位连续大理石波纹采样（流过水下食材上方，呈现清晰液体流动感）
  vec2 tang = vec2(-p.y, p.x);
  float lenT = max(0.15, length(tang));
  vec2 flowVec = normalize((tang / lenT) * 0.76 + vec2(0.45, -0.18));
  float p0 = fract(uFlowPhase * 0.98);
  float p1 = fract(uFlowPhase * 0.98 + 0.5);
  float b = abs(2.0 * p0 - 1.0);
  vec2 uv0 = vUv * 1.22 - flowVec * (p0 - 0.5) * 0.48;
  vec2 uv1 = vUv * 1.22 - flowVec * (p1 - 0.5) * 0.48 + vec2(0.37, 0.61);
  vec3 fd = mix(texture2D(uFlowTex, uv0).rgb, texture2D(uFlowTex, uv1).rgb, b);

  // 2. 与底层完全锁相的拍壁起伏弯月面水光（多段自然断开的手绘水光弧沿锅壁行进起伏，绝无塑料闭合环！）
  float shoreline = computeWallSlosh(ang, uTime, uStirBoost);
  float waterlineDist = edgeDist - shoreline;

  float foamGap = smoothstep(0.24, 0.78, 0.5 + 0.5 * sin(ang * 5.0 + uTime * 1.15 + fd.b * 3.0));
  float secondaryGap = smoothstep(0.30, 0.80, 0.5 + 0.5 * cos(ang * 3.0 - uTime * 0.85 + fd.r * 2.4));
  float organicBreak = clamp(foamGap * 0.72 + secondaryGap * 0.36, 0.0, 1.0);
  // 紧骑在起伏岸线波峰上的柔润手绘水光弧（宽柔过渡 + 自然呼吸断点）
  float meniscusCrest = exp(-pow((waterlineDist - 0.008) / (0.015 + 0.005 * uStirBoost), 2.0)) * (0.16 + 0.84 * organicBreak);
  // 岸线波峰贴壁瞬间微亮润泽光晕
  float crestLift = smoothstep(0.044, 0.008, shoreline);
  float wallKissFoam = (1.0 - smoothstep(0.0, 0.024, abs(waterlineDist - 0.004))) * (0.22 + 0.78 * crestLift) * foamGap;

  // 第二道：从起伏液岸脱离向锅心轻柔滚进的细浪弧
  float rollPhase1 = fract(uTime * 0.42 + fd.b * 0.52);
  float arcCenter1 = shoreline + 0.016 + rollPhase1 * 0.095;
  float arcEnv1 = smoothstep(0.0, 0.22, rollPhase1) * (1.0 - smoothstep(0.55, 1.0, rollPhase1));
  float breakArc1 = smoothstep(0.38, 0.78, 0.5 + 0.5 * sin(ang * 6.0 - uTime * 1.35 + fd.b * 2.8));
  float innerLap1 = exp(-pow((edgeDist - arcCenter1) / 0.015, 2.0)) * arcEnv1 * breakArc1;

  // 第三道：半周期错峰的第二道内推柔浪，保证四周连绵起伏且轻盈通透
  float rollPhase2 = fract(uTime * 0.42 + 0.5 + fd.r * 0.42);
  float arcCenter2 = shoreline + 0.016 + rollPhase2 * 0.095;
  float arcEnv2 = smoothstep(0.0, 0.22, rollPhase2) * (1.0 - smoothstep(0.55, 1.0, rollPhase2));
  float breakArc2 = smoothstep(0.42, 0.80, 0.5 + 0.5 * sin(ang * 5.0 + uTime * 1.15 - fd.b * 2.5));
  float innerLap2 = exp(-pow((edgeDist - arcCenter2) / 0.015, 2.0)) * arcEnv2 * breakArc2;

  // 3. 锅内缓缓移动的流动液面光泽带（让整锅中心液体也有清晰流向与呼吸感）
  float centerRipple = 0.5 + 0.5 * sin(p.x * 6.4 - p.y * 5.6 + uTime * 2.15 + fd.r * 3.8);
  float sheenStrength = uWorldOverlay > 0.5 ? 0.34 : 0.28;
  float sheenBand = smoothstep(0.48, 0.86, fd.g * 0.74 + centerRipple * 0.30)
                  * smoothstep(0.02, 0.16, max(0.0, waterlineDist))
                  * sheenStrength;

  // 4. 局部点击/捞起扩散圆漪
  float rip = clamp(
    computeLocalizedRipple(p, uRip0) +
    computeLocalizedRipple(p, uRip1) +
    computeLocalizedRipple(p, uRip2),
    0.0,
    0.72
  );

  float rimAlphaScale = uWorldOverlay > 0.5 ? 0.56 : 0.50;
  float lapAlphaScale = uWorldOverlay > 0.5 ? 0.42 : 0.36;
  float rimTotal = (meniscusCrest * 0.76 + wallKissFoam * 0.34) * rimAlphaScale + (innerLap1 + innerLap2) * lapAlphaScale + rip;
  float totalAlpha = clamp(sheenBand + rimTotal, 0.0, 0.80) * edgeAA;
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
 * 全器皿通用活态浓汤流动与锅壁起伏水浪控制器（2 DrawCalls，WebGL1 微信安全）：
 * - 同时支持经典圆碗、方形九宫格铜锅、原木方格关东煮锅、双耳圆锅与八角盒；
 * - deepFlowLayer：底层流动汤纹与沿壁暗涌（吃遍世界自动切为通透油光对流，不糊白手绘锅底）；
 * - surfaceCausticLayer：沿锅壁明显起伏的拍岸弯月面 + 双错峰内推水浪弧 + 水面移动光泽 + 局部点击波纹。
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
        uSoupUvRect: new Float32Array([0, 0, 1, 1]),
        uWarpScale: 0.015,
        uShapeMode: 0,
        uWorldOverlay: 0,
        uTime: 0,
        uFlowPhase: 0,
        uStirBoost: 0,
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
        uShapeMode: 0,
        uWorldOverlay: 0,
        uTime: 0,
        uFlowPhase: 0,
        uStirBoost: 0,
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
    options?: BowlLiquidConfigureOptions,
  ): void {
    this.centerX = centerX;
    this.centerY = centerY;
    this.rx = Math.max(40, rx);
    this.ry = Math.max(40, ry);
    this.palette = { ...palette };
    const shapeMode = shapeToModeFloat(options?.shape);
    const worldOverlay = options?.worldOverlay ? 1.0 : 0.0;

    if (this.deepMesh && this.deepUniforms) {
      this.deepMesh.position.set(centerX, centerY);
      this.deepMesh.scale.set(this.rx, this.ry);
      this.deepUniforms.uShapeMode = shapeMode;
      this.deepUniforms.uWorldOverlay = worldOverlay;
      this.deepUniforms.uWarpScale = options?.warpScale ?? (options?.worldOverlay ? 0.011 : 0.015);
      const uvRect = this.deepUniforms.uSoupUvRect as Float32Array;
      const srcRect = options?.soupUvRect;
      uvRect[0] = srcRect ? srcRect[0] : 0;
      uvRect[1] = srcRect ? srcRect[1] : 0;
      uvRect[2] = srcRect ? srcRect[2] : 1;
      uvRect[3] = srcRect ? srcRect[3] : 1;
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
      this.surfaceMesh.scale.set(this.rx, this.ry);
      this.surfaceUniforms.uShapeMode = shapeMode;
      this.surfaceUniforms.uWorldOverlay = worldOverlay;
      hexToVec3(palette.swirlHex, this.surfaceUniforms.uSwirlCol);
      hexToVec3(palette.waveletHex, this.surfaceUniforms.uWaveletCol);
    }
  }

  triggerSurge(strength = 1.0): void {
    const boost = strength >= 1.5 ? 0.95 : Math.min(0.65, Math.max(0.25, strength * 0.35));
    this.stirBoost = Math.min(1.0, Math.max(this.stirBoost, boost));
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
    slot.duration = options?.durationSec ?? 0.72;
    slot.strength = Math.max(0.016, Math.min(0.032, (options?.alpha ?? 0.36) * 0.078));
    // 每次捞起食材同步触发一阵轻微锅壁涌浪
    this.stirBoost = Math.min(1.0, Math.max(this.stirBoost, 0.34));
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
    this.stirBoost = Math.max(0, this.stirBoost - dt * 0.75);

    const shuffleExtra = isShuffling ? 0.85 : this.stirBoost * 0.48;
    // 提升基础流速（0.125 -> 0.22），让汤面波光与旋涡肉眼可见地缓缓流转
    this.flowPhase += dt * (0.22 + shuffleExtra * 0.16);

    if (isShuffling) {
      this.stirRippleAccumSec += dt;
      if (this.stirRippleAccumSec >= 0.32) {
        this.stirRippleAccumSec = 0;
        const a = Math.random() * TAU;
        const d = Math.sqrt(Math.random()) * 0.48;
        this.spawnSoftRipple(
          this.centerX + Math.cos(a) * this.rx * d,
          this.centerY + Math.sin(a) * this.ry * d,
          { durationSec: 0.72, alpha: 0.34 },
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
      this.deepUniforms.uStirBoost = this.stirBoost;
    }
    if (this.surfaceUniforms) {
      this.surfaceUniforms.uTime = this.elapsedSec;
      this.surfaceUniforms.uFlowPhase = this.flowPhase;
      this.surfaceUniforms.uStirBoost = this.stirBoost;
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
