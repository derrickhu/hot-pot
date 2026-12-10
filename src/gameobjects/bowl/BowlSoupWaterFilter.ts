import * as PIXI from 'pixi.js';

const SOUP_WATER_FRAG = `
precision mediump float;

varying vec2 vTextureCoord;
uniform sampler2D uSampler;
uniform vec4 inputSize;
uniform vec4 outputFrame;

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
  float w1 = sin(normPos.x * 16.0 + normPos.y * 9.5 + uTime * 1.65);
  float w2 = cos(normPos.y * 18.0 - normPos.x * 11.0 - uTime * 1.32);
  float w3 = sin(distFromCenter * 22.0 - uTime * 2.1 + sin(angle * 3.0 + uTime * 0.6) * 0.8);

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
  float edgeDamp = clamp(1.0 - smoothstep(0.36, 0.5, distFromCenter), 0.12, 1.0);
  vec2 sampleUv = clamp(uv + disp * edgeDamp, vec2(0.001), vec2(0.999));

  vec4 color = texture2D(uSampler, sampleUv);
  if (color.a <= 0.001) {
    gl_FragColor = color;
    return;
  }

  // 柔和液面焦散流光（仅在汤底开启，沉底水果层关闭以防泛白）
  if (uCausticAlpha > 0.001) {
    float c1 = sin(normPos.x * 13.0 + normPos.y * 10.0 + uTime * 1.15);
    float c2 = cos(normPos.x * 11.0 - normPos.y * 14.0 - uTime * 0.95);
    float caustic = pow(clamp((c1 * c2 + 1.0) * 0.5, 0.0, 1.0), 3.0);
    float centerMask = 1.0 - smoothstep(0.18, 0.48, distFromCenter);
    float glow = caustic * centerMask * uCausticAlpha;
    color.rgb += uCausticColor * glow * color.a;
  }

  // 碗内壁液面微暗纵深渐变（增强深碗盛满汤汁的厚重感）
  if (uEdgeTintAlpha > 0.001) {
    float rimFactor = smoothstep(0.30, 0.50, distFromCenter) * uEdgeTintAlpha;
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
    super(undefined, SOUP_WATER_FRAG, {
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
