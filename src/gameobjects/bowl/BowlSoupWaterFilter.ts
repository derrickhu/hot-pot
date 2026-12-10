import * as PIXI from 'pixi.js';

/**
 * 显式声明高精度匹配的顶点 + 片元着色器：
 * 彻底避免 iOS / Android 微信小游戏 WebGL ES 2.0 因 vertex(隐式 highp) 与
 * fragment(mediump) 对 inputSize / outputFrame 精度声明不一致而导致 gl.linkProgram 静默失败。
 */
const SOUP_WATER_VERT = `
precision highp float;

attribute vec2 aVertexPosition;

uniform mat3 projectionMatrix;
uniform highp vec4 inputSize;
uniform highp vec4 outputFrame;

varying vec2 vTextureCoord;

vec4 filterVertexPosition(void) {
  vec2 position = aVertexPosition * max(outputFrame.zw, vec2(0.0)) + outputFrame.xy;
  return vec4((projectionMatrix * vec3(position, 1.0)).xy, 0.0, 1.0);
}

vec2 filterTextureCoord(void) {
  return aVertexPosition * (outputFrame.zw * inputSize.zw);
}

void main(void) {
  gl_Position = filterVertexPosition();
  vTextureCoord = filterTextureCoord();
}
`;

const SOUP_WATER_FRAG = `
#ifdef GL_FRAGMENT_PRECISION_HIGH
precision highp float;
#else
precision mediump float;
#endif

varying vec2 vTextureCoord;
uniform sampler2D uSampler;
uniform highp vec4 inputSize;
uniform highp vec4 outputFrame;

uniform float uTime;
uniform float uWaveStrength;
uniform float uCausticAlpha;
uniform vec3 uCausticColor;
uniform vec3 uEdgeTintColor;
uniform float uEdgeTintAlpha;
uniform vec2 uRippleCenter;
uniform float uRippleAge;
uniform float uRippleStrength;

void main(void) {
  vec2 uv = vTextureCoord;
  vec2 normPos = (uv * inputSize.xy) / max(outputFrame.zw, vec2(1.0));
  vec2 centered = normPos - vec2(0.5, 0.5);
  float distFromCenter = length(centered);

  // 柔和双频流体折射波 + 轻微旋流相位
  float angle = atan(centered.y, centered.x);
  float w1 = sin(normPos.x * 14.0 + normPos.y * 8.5 + uTime * 1.45);
  float w2 = cos(normPos.y * 16.0 - normPos.x * 10.0 - uTime * 1.18);
  float w3 = sin(distFromCenter * 20.0 - uTime * 1.85 + sin(angle * 3.0 + uTime * 0.5) * 0.7);

  vec2 disp = vec2(w1 * 0.58 + w3 * 0.42, w2 * 0.58 - w3 * 0.36) * uWaveStrength;

  // 点击/捞起触发的光学水波扩散折射
  if (uRippleAge > 0.0 && uRippleAge < 1.2) {
    vec2 toRipple = normPos - uRippleCenter;
    float rDist = length(toRipple);
    float ringRadius = uRippleAge * 0.44;
    float band = exp(-pow((rDist - ringRadius) * 16.0, 2.0));
    float fade = (1.0 - uRippleAge / 1.2);
    float rippleWave = sin((rDist - ringRadius) * 42.0) * band * fade * uRippleStrength;
    vec2 dir = rDist > 0.001 ? toRipple / rDist : vec2(0.0);
    disp += dir * rippleWave;
  }

  // 边缘衰减，避免碗沿像素被扯出边界
  float edgeDamp = clamp(1.0 - smoothstep(0.36, 0.49, distFromCenter), 0.1, 1.0);
  vec2 sampleUv = clamp(uv + disp * edgeDamp, vec2(0.001), vec2(0.999));

  vec4 color = texture2D(uSampler, sampleUv);
  if (color.a <= 0.001) {
    gl_FragColor = color;
    return;
  }

  // 柔和液面焦散流光（油光/果汁水波反光）
  if (uCausticAlpha > 0.001) {
    float c1 = sin(normPos.x * 11.5 + normPos.y * 9.0 + uTime * 1.05);
    float c2 = cos(normPos.x * 9.5 - normPos.y * 12.5 - uTime * 0.85);
    float caustic = pow(clamp((c1 * c2 + 1.0) * 0.5, 0.0, 1.0), 2.6);
    float centerMask = 1.0 - smoothstep(0.18, 0.47, distFromCenter);
    float glow = caustic * centerMask * uCausticAlpha;
    color.rgb += uCausticColor * glow * color.a;
  }

  // 碗内壁液面微暗纵深渐变
  if (uEdgeTintAlpha > 0.001) {
    float rimFactor = smoothstep(0.28, 0.49, distFromCenter) * uEdgeTintAlpha;
    color.rgb = mix(color.rgb, uEdgeTintColor * color.a, rimFactor);
  }

  gl_FragColor = color;
}
`;

export interface BowlSoupWaterFilterOptions {
  waveStrength: number;
  causticAlpha: number;
  causticColorHex: number;
  edgeTintColorHex: number;
  edgeTintAlpha: number;
}

function hexToRgbArray(hex: number): Float32Array {
  return new Float32Array([
    ((hex >> 16) & 0xff) / 255,
    ((hex >> 8) & 0xff) / 255,
    (hex & 0xff) / 255,
  ]);
}

export class BowlSoupWaterFilter extends PIXI.Filter {
  constructor(options: BowlSoupWaterFilterOptions) {
    super(SOUP_WATER_VERT, SOUP_WATER_FRAG, {
      uTime: 0,
      uWaveStrength: options.waveStrength,
      uCausticAlpha: options.causticAlpha,
      uCausticColor: hexToRgbArray(options.causticColorHex),
      uEdgeTintColor: hexToRgbArray(options.edgeTintColorHex),
      uEdgeTintAlpha: options.edgeTintAlpha,
      uRippleCenter: new Float32Array([0.5, 0.5]),
      uRippleAge: 2.0,
      uRippleStrength: 0.011,
    });
    this.padding = 4;
  }

  setStyleColors(causticHex: number, edgeTintHex: number, causticAlpha: number, edgeTintAlpha: number): void {
    const c = this.uniforms.uCausticColor as Float32Array;
    c[0] = ((causticHex >> 16) & 0xff) / 255;
    c[1] = ((causticHex >> 8) & 0xff) / 255;
    c[2] = (causticHex & 0xff) / 255;

    const e = this.uniforms.uEdgeTintColor as Float32Array;
    e[0] = ((edgeTintHex >> 16) & 0xff) / 255;
    e[1] = ((edgeTintHex >> 8) & 0xff) / 255;
    e[2] = (edgeTintHex & 0xff) / 255;

    this.uniforms.uCausticAlpha = causticAlpha;
    this.uniforms.uEdgeTintAlpha = edgeTintAlpha;
  }

  triggerRipple(normX: number, normY: number, strength = 0.012): void {
    const rc = this.uniforms.uRippleCenter as Float32Array;
    rc[0] = Math.max(0.05, Math.min(0.95, normX));
    rc[1] = Math.max(0.05, Math.min(0.95, normY));
    this.uniforms.uRippleAge = 0.001;
    this.uniforms.uRippleStrength = strength;
  }

  step(dtSec: number, waveStrength: number): void {
    this.uniforms.uTime = (this.uniforms.uTime as number) + dtSec;
    this.uniforms.uWaveStrength = waveStrength;
    const age = this.uniforms.uRippleAge as number;
    if (age < 1.25) {
      this.uniforms.uRippleAge = age + dtSec;
    }
  }
}

export function createSafeBowlSoupWaterFilter(
  options: BowlSoupWaterFilterOptions,
): BowlSoupWaterFilter | null {
  try {
    return new BowlSoupWaterFilter(options);
  } catch (error) {
    console.warn('[BowlSoupWaterFilter] fallback due to WebGL shader init error:', error);
    return null;
  }
}
