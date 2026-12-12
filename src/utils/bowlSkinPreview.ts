import * as PIXI from 'pixi.js';

export interface BowlPreviewPalette {
  /** 碗内壁主瓷色 */
  readonly baseTint: number;
  /** 碗壁弧面阴影色 */
  readonly wallShadow: number;
  /** 碗底圆心釉面亮色 */
  readonly floorHighlight: number;
  /** 碗底极细瓷圈线条色 */
  readonly floorRing: number;
}

const DEFAULT_BOWL_PALETTE: BowlPreviewPalette = {
  baseTint: 0xfff8ee,
  wallShadow: 0xd9c2ad,
  floorHighlight: 0xffffff,
  floorRing: 0xdbc5b0,
};

const RIM_PALETTES: Record<string, BowlPreviewPalette> = {
  sakura_crystal: {
    baseTint: 0xfff3f6,
    wallShadow: 0xe6b4c2,
    floorHighlight: 0xfffbfc,
    floorRing: 0xe4b2c2,
  },
  royal_honey: {
    baseTint: 0xfff8e8,
    wallShadow: 0xdfbe84,
    floorHighlight: 0xfffdf5,
    floorRing: 0xdcb878,
  },
  pink_ceramic: {
    baseTint: 0xfff4f4,
    wallShadow: 0xe5b8ba,
    floorHighlight: 0xfffcfc,
    floorRing: 0xdfb4b6,
  },
  mint_glass: {
    baseTint: 0xf2fffc,
    wallShadow: 0xaad9cf,
    floorHighlight: 0xfafffe,
    floorRing: 0x9ecfc4,
  },
  star_glass: {
    baseTint: 0xf4f8ff,
    wallShadow: 0xb6c6e8,
    floorHighlight: 0xfcfdff,
    floorRing: 0xaabce0,
  },
  honey_amber_glass: {
    baseTint: 0xfff7e2,
    wallShadow: 0xe0b56c,
    floorHighlight: 0xfffdf2,
    floorRing: 0xd9aa5e,
  },
  sesame_clay: {
    baseTint: 0xf6efe6,
    wallShadow: 0xc2b09c,
    floorHighlight: 0xfbf7f2,
    floorRing: 0xb8a48e,
  },
  coral_shell: {
    baseTint: 0xfff3ee,
    wallShadow: 0xe4b2a0,
    floorHighlight: 0xfffaf8,
    floorRing: 0xdca896,
  },
};

/**
 * 构建带完整立体瓷底的碗 / 汤底预览节点（供扭蛋产出、藏品亭、图鉴「碗汤换装」共用）：
 * - `rim`（甜碗）：在镂空碗沿下合成具有内壁弧度阴影、碗底釉环与瓷面高光的真实实体碗底，彻底告别「空心无底圈」。
 * - `soup`（汤底）：为纯圆形浓汤外圈套上温润奶白绘本瓷碗沿，清晰呈现「一碗装满特调汤底的甜品碗」。
 */
export function createBowlSkinPreviewNode(
  kind: 'rim' | 'soup',
  skinTex: PIXI.Texture | null | undefined,
  size: number,
  skinKey?: string,
): PIXI.Container {
  const root = new PIXI.Container();
  const r = size * 0.48;

  // 1. 柔和投影（让立体碗浮于画面有实体厚重感）
  const shadow = new PIXI.Graphics();
  shadow.beginFill(0x3a1c0a, 0.24);
  shadow.drawEllipse(0, size * 0.045, r * 1.01, r * 0.97);
  shadow.endFill();
  root.addChild(shadow);

  if (kind === 'rim') {
    const pal = (skinKey && RIM_PALETTES[skinKey]) || DEFAULT_BOWL_PALETTE;
    const inner = new PIXI.Graphics();

    // 实心底盘（严密封住碗沿内侧，杜绝任何镂空漏背景）
    inner.beginFill(pal.baseTint, 1);
    inner.drawCircle(0, 0, r * 0.95);
    inner.endFill();

    // 碗内壁弧面立体凹陷阴影（上深下浅，模拟真实顶斜打光的瓷碗碗腔）
    inner.beginFill(pal.wallShadow, 0.42);
    inner.drawCircle(0, 0, r * 0.86);
    inner.endFill();

    inner.beginFill(pal.baseTint, 0.95);
    inner.drawCircle(size * 0.015, size * 0.024, r * 0.78);
    inner.endFill();

    // 碗底圆形平底高光釉面 + 精致内底瓷环
    inner.beginFill(pal.floorHighlight, 0.92);
    inner.drawCircle(size * 0.01, size * 0.018, r * 0.52);
    inner.endFill();

    inner.lineStyle(Math.max(1.2, size * 0.012), pal.floorRing, 0.5);
    inner.drawCircle(0, size * 0.01, r * 0.50);
    inner.lineStyle(0);

    // 碗内左上釉面弧形柔光反射
    inner.lineStyle(Math.max(2, size * 0.022), 0xffffff, 0.58);
    inner.arc(0, 0, r * 0.68, -Math.PI * 0.82, -Math.PI * 0.34);
    inner.lineStyle(0);

    // 贴近碗沿内唇的一圈细微下压暗边（让碗沿与碗壁自然咬合）
    inner.lineStyle(Math.max(2.2, size * 0.024), pal.wallShadow, 0.52);
    inner.drawCircle(0, 0, r * 0.83);
    inner.lineStyle(0);

    root.addChild(inner);

    if (skinTex && skinTex.width > 2) {
      const sp = new PIXI.Sprite(skinTex);
      sp.anchor.set(0.5);
      sp.scale.set(size / Math.max(skinTex.width, skinTex.height));
      root.addChild(sp);
    }
    return root;
  }

  // kind === 'soup'：给特调汤底配一圈温润奶白绘本瓷碗沿，一眼认出是一碗甜品汤底！
  const rimWrap = new PIXI.Graphics();
  rimWrap.beginFill(0xfff9ef, 1);
  rimWrap.lineStyle(Math.max(2, size * 0.024), 0x5c3318, 0.92);
  rimWrap.drawCircle(0, 0, r);
  rimWrap.endFill();
  rimWrap.lineStyle(Math.max(1.5, size * 0.016), 0xe6cfb2, 0.85);
  rimWrap.drawCircle(0, 0, r * 0.90);
  rimWrap.lineStyle(0);
  root.addChild(rimWrap);

  if (skinTex && skinTex.width > 2) {
    const sp = new PIXI.Sprite(skinTex);
    sp.anchor.set(0.5);
    const soupD = size * 0.84;
    sp.scale.set(soupD / Math.max(skinTex.width, skinTex.height));
    root.addChild(sp);
  }

  // 汤面灵动晶莹反光弧线
  const sheen = new PIXI.Graphics();
  sheen.lineStyle(Math.max(2, size * 0.02), 0xffffff, 0.52);
  sheen.arc(0, 0, r * 0.66, -Math.PI * 0.78, -Math.PI * 0.42);
  root.addChild(sheen);

  return root;
}
