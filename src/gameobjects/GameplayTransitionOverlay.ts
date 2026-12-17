import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import { createSoftWarmAuraSprite, STORYBOOK_FONT_FAMILY } from '@/utils/storybookUiKit';
import { TextureCache } from '@/utils/TextureCache';

export type GameplayTransitionTheme = 'bowl' | 'fruitSlice' | 'dailyLimited' | 'milkTea' | 'gacha' | 'worldFood';

interface ThemeVisualSpec {
  backdropColor: number;
  accentColor: number;
  titleFill: number;
  titleStroke: number;
  defaultTitle: string;
  subtitle: string;
  emblemKeys: string[];
}

const THEME_SPECS: Record<GameplayTransitionTheme, ThemeVisualSpec> = {
  bowl: {
    backdropColor: 0xfff4e0,
    accentColor: 0xffb347,
    titleFill: 0xfffaf0,
    titleStroke: 0x6e2a0c,
    defaultTitle: '鲜果上桌中',
    subtitle: '酸奶果碗马上就好',
    emblemKeys: ['home_hero_fruit_strawberry', 'home_hero_fruit_peach', 'home_hero_fruit_lemon'],
  },
  fruitSlice: {
    backdropColor: 0xfdf1dc,
    accentColor: 0xf07a24,
    titleFill: 0xfff9ec,
    titleStroke: 0x6b2408,
    defaultTitle: '磨刀备果中',
    subtitle: '鲜果正在排排站',
    emblemKeys: ['home_v2_card_slice', 'home_hero_fruit_orange', 'home_hero_fruit_kiwi'],
  },
  dailyLimited: {
    backdropColor: 0xfdf2e4,
    accentColor: 0x2f94db,
    titleFill: 0xfffaf0,
    titleStroke: 0x164a72,
    defaultTitle: '特调备料中',
    subtitle: '今日限定果茶现摇',
    emblemKeys: ['home_v2_card_daily', 'home_hero_fruit_strawberry', 'home_hero_fruit_blueberry'],
  },
  milkTea: {
    backdropColor: 0xfbf0e6,
    accentColor: 0x9c46ad,
    titleFill: 0xfffaf2,
    titleStroke: 0x521d61,
    defaultTitle: '果茶店开张啦',
    subtitle: '店长正在摆托盘',
    emblemKeys: ['home_v2_card_tea', 'home_hero_fruit_peach', 'home_hero_fruit_blueberry'],
  },
  gacha: {
    backdropColor: 0xf2f8ec,
    accentColor: 0xe6881c,
    titleFill: 0xfffaf0,
    titleStroke: 0x612a08,
    defaultTitle: '扭蛋机预热中',
    subtitle: '满满彩蛋翻滚就位',
    emblemKeys: ['home_gacha_icon', 'home_hero_fruit_lemon', 'home_hero_fruit_orange'],
  },
  worldFood: {
    backdropColor: 0xf7ecd6,
    accentColor: 0xd96b27,
    titleFill: 0xfffaf0,
    titleStroke: 0x5c2b10,
    defaultTitle: '起飞吃遍世界',
    subtitle: '小飞机正在展开美食地图',
    emblemKeys: ['home_v2_world_food_btn', 'home_hero_fruit_peach', 'home_hero_fruit_orange'],
  },
};

const CANDIDATE_FRUIT_KEYS = [
  'home_hero_fruit_strawberry',
  'home_hero_fruit_peach',
  'home_hero_fruit_lemon',
  'home_hero_fruit_kiwi',
  'home_hero_fruit_orange',
  'home_hero_fruit_blueberry',
  'strawberry__b2',
  'watermelon__b2',
  'peach__b2',
  'lemon__b2',
  'kiwi__b2',
  'orange__b2',
  'blueberry__b2',
  'pineapple__b2',
  'grape__b2',
  'strawberry',
  'watermelon',
  'peach',
  'lemon',
  'kiwi',
  'orange',
  'blueberry',
];

const FALLBACK_FRUIT_COLORS = [0xff5e6c, 0xffb347, 0xffe04a, 0x7cd44a, 0x6280e8, 0xff92b0];

interface CascadeFruit {
  node: PIXI.DisplayObject;
  x: number;
  startY: number;
  seatY: number;
  baseScale: number;
  baseRot: number;
  enterDelay: number;
  enterDur: number;
  exitDelay: number;
  exitVy: number;
  exitVx: number;
  exitSpin: number;
  bobPhase: number;
  bobAmp: number;
}

interface SparkleMote {
  gfx: PIXI.Graphics;
  baseX: number;
  y: number;
  vy: number;
  phase: number;
}

/**
 * 游戏内活泼转场 Loading 组件（区别于冷启动合规封面 LoadingOverlay）：
 * - 切入玩法时，30+ 枚真实手绘鲜果从顶部弹跳倾泻漫屏铺满，配模式徽标与无框绘本大字；
 * - 玩法准备完毕并切入底层场景后，底层鲜果顺重力分批哗啦滑落 + 暖奶油幕布柔散退场，
 *   无缝衔接各玩法内部的场景元素逐一入场演出；
 * - 零程序椭圆框，全物理视口出血铺满（兼容 9:16 / iPad / 19.5:9）。
 */
export class GameplayTransitionOverlay {
  readonly container = new PIXI.Container();

  private readonly originX: number;
  private readonly originY: number;
  private readonly fullW: number;
  private readonly fullH: number;
  private readonly centerX: number;
  private readonly centerY: number;

  private readonly backdrop = new PIXI.Graphics();
  private readonly sparkleLayer = new PIXI.Container();
  private readonly fruitLayer = new PIXI.Container();
  private readonly centerWrap = new PIXI.Container();
  private readonly dots: PIXI.Graphics[] = [];

  private readonly fruits: CascadeFruit[] = [];
  private readonly sparkles: SparkleMote[] = [];

  private phase: 'in' | 'hold' | 'out' | 'done' = 'in';
  private phaseTime = 0;
  private totalTime = 0;
  private destroyed = false;
  private tickerFn: (() => void) | null = null;
  private onInComplete: (() => void) | null = null;
  private onOutComplete: (() => void) | null = null;

  constructor(theme: GameplayTransitionTheme, customTitle?: string) {
    const safeScale = Game.scale > 0 ? Game.scale : 1;
    const rawW = Game.screenWidth > 0 && Game.dpr > 0 ? (Game.screenWidth * Game.dpr) / safeScale : Game.logicWidth;
    const rawH = Game.screenHeight > 0 && Game.dpr > 0 ? (Game.screenHeight * Game.dpr) / safeScale : Game.logicHeight;
    this.fullW = Math.max(Game.logicWidth, rawW) + 8;
    this.fullH = Math.max(Game.logicHeight, rawH) + 8;
    this.originX = -(Game.stageOffsetX || 0) / safeScale - 4;
    this.originY = -(Game.stageOffsetY || 0) / safeScale - 4;
    this.centerX = Game.logicWidth * 0.5;
    this.centerY = Game.logicHeight * 0.48;

    this.container.sortableChildren = true;
    this.container.zIndex = 99985;
    this.container.eventMode = 'static';
    this.container.hitArea = new PIXI.Rectangle(this.originX, this.originY, this.fullW, this.fullH);

    const spec = THEME_SPECS[theme];

    // 1. 全出血暖奶油绘本幕布底板 + 柔光中晕
    this.backdrop.beginFill(spec.backdropColor, 1);
    this.backdrop.drawRect(this.originX, this.originY, this.fullW, this.fullH);
    this.backdrop.endFill();
    // 顶部柔和主题彩带微光（增加活泼色彩层次）
    this.backdrop.beginFill(spec.accentColor, 0.14);
    this.backdrop.drawCircle(this.centerX, this.centerY, Math.max(this.fullW, this.fullH) * 0.44);
    this.backdrop.endFill();
    this.backdrop.alpha = 0;
    this.container.addChild(this.backdrop);

    // 2. 漂浮星屑与微泡层
    this.container.addChild(this.sparkleLayer);
    this.buildSparkles(spec.accentColor);

    // 3. 30 枚真实手绘鲜果漫屏倾泻层
    this.container.addChild(this.fruitLayer);
    this.buildFruitCascade();

    // 4. 居中无框活泼徽标 + 粗描边圆体标题 + 弹跳小圆点（零程序椭圆框！）
    this.centerWrap.position.set(this.centerX, this.centerY);
    this.centerWrap.scale.set(0.72);
    this.centerWrap.alpha = 0;
    this.buildCenterEmblem(spec, customTitle ?? spec.defaultTitle);
    this.container.addChild(this.centerWrap);

    this.tickerFn = () => this.onTick();
    Game.ticker.add(this.tickerFn);
  }

  /** 播放「鲜果雨漫屏合拢」入场（约 0.34s），结束后进入活态漂浮等待加载 */
  playIn(): Promise<void> {
    if (this.destroyed) return Promise.resolve();
    this.phase = 'in';
    this.phaseTime = 0;
    return new Promise((resolve) => {
      this.onInComplete = resolve;
    });
  }

  /** 播放「鲜果顺重力哗啦散落 + 幕布渐隐」揭幕退场（约 0.44s），期间即刻放开底层交互 */
  revealOut(): Promise<void> {
    if (this.destroyed) return Promise.resolve();
    this.phase = 'out';
    this.phaseTime = 0;
    // 揭幕瞬间即解除拦截，让玩家看到场景元素弹出时就能顺手点
    this.container.eventMode = 'none';
    this.container.hitArea = null as unknown as PIXI.IHitArea;
    return new Promise((resolve) => {
      this.onOutComplete = resolve;
    });
  }

  destroy(): void {
    if (this.destroyed) return;
    this.destroyed = true;
    if (this.tickerFn) {
      Game.ticker.remove(this.tickerFn);
      this.tickerFn = null;
    }
    this.onInComplete?.();
    this.onInComplete = null;
    this.onOutComplete?.();
    this.onOutComplete = null;
    if (this.container.parent) {
      this.container.parent.removeChild(this.container);
    }
    this.container.destroy({ children: true });
  }

  private collectCachedFruitTextures(): PIXI.Texture[] {
    const out: PIXI.Texture[] = [];
    const seenBase = new Set<PIXI.BaseTexture>();
    for (const key of CANDIDATE_FRUIT_KEYS) {
      const tex = TextureCache.get(key);
      if (tex && tex !== PIXI.Texture.EMPTY && tex.width > 16 && !seenBase.has(tex.baseTexture)) {
        seenBase.add(tex.baseTexture);
        out.push(tex);
      }
    }
    return out;
  }

  private buildSparkles(accentColor: number): void {
    for (let i = 0; i < 18; i += 1) {
      const g = new PIXI.Graphics();
      const r = 4 + (i % 4) * 2.5;
      g.beginFill(i % 2 === 0 ? 0xffffff : accentColor, i % 2 === 0 ? 0.65 : 0.32);
      g.drawCircle(0, 0, r);
      g.endFill();
      const bx = this.originX + Math.random() * this.fullW;
      const by = this.originY + Math.random() * this.fullH;
      g.position.set(bx, by);
      this.sparkleLayer.addChild(g);
      this.sparkles.push({
        gfx: g,
        baseX: bx,
        y: by,
        vy: 36 + Math.random() * 44,
        phase: Math.random() * Math.PI * 2,
      });
    }
  }

  private buildFruitCascade(): void {
    const textures = this.collectCachedFruitTextures();
    // 6 列 × 9 排（54 枚饱满大果）丰盈堆叠铺满整个物理视口，形成真正活泼的「鲜果瀑布满屏」观感，
    // 同时在中央标题椭圆安全区外柔顺让位，确保标题、徽标与跳动圆点 100% 清透不被压脸
    const cols = 6;
    const rows = 9;
    const cellW = this.fullW / cols;
    const cellH = this.fullH / rows;
    let idx = 0;

    // 确定性 Fisher-Yates 洗牌，确保全部已加载鲜果（草莓/水蜜桃/柠檬/猕猴桃/橙子/蓝莓等）
    // 等比例彩虹混排，绝不出现单色条纹或遗漏某款水果
    const totalSlots = cols * rows;
    const shuffledTexIndices = Array.from({ length: totalSlots }, (_, i) =>
      textures.length > 0 ? i % textures.length : i % FALLBACK_FRUIT_COLORS.length,
    );
    let seed = 20261213;
    for (let i = shuffledTexIndices.length - 1; i > 0; i -= 1) {
      seed = (seed * 1664525 + 1013904223) >>> 0;
      const j = seed % (i + 1);
      const tmp = shuffledTexIndices[i]!;
      shuffledTexIndices[i] = shuffledTexIndices[j]!;
      shuffledTexIndices[j] = tmp;
    }

    for (let r = rows - 1; r >= 0; r -= 1) {
      for (let c = 0; c < cols; c += 1) {
        const staggerX = r % 2 === 1 ? cellW * 0.34 : -cellW * 0.14;
        const jitterX = (((idx * 37) % 100) / 100 - 0.5) * cellW * 0.44;
        const jitterY = (((idx * 53) % 100) / 100 - 0.5) * cellH * 0.36;
        const x = this.originX + (c + 0.5) * cellW + staggerX + jitterX;
        const seatY = this.originY + (r + 0.5) * cellH + jitterY;

        // 椭圆中心安全区让位（rx=245, ry=190），让中心标题与三枚小圆点干净透亮，四周果潮紧簇环抱
        const dxC = x - this.centerX;
        const dyC = seatY - (this.centerY + 6);
        const rx = 245;
        const ry = 190;
        const ellipNorm = Math.hypot(dxC / rx, dyC / ry);
        let finalX = x;
        let finalSeatY = seatY;
        if (ellipNorm < 1.04) {
          const ang = ellipNorm > 0.02 ? Math.atan2(dyC / ry, dxC / rx) : (idx * 1.15);
          const ring = 1.06 + (idx % 3) * 0.08;
          finalX = this.centerX + Math.cos(ang) * rx * ring;
          finalSeatY = this.centerY + 6 + Math.sin(ang) * ry * ring;
        }

        let node: PIXI.DisplayObject;
        let baseScale = 1;
        const pickedTexIdx = shuffledTexIndices[idx] ?? 0;
        if (textures.length > 0) {
          const tex = textures[pickedTexIdx % textures.length]!;
          const sp = new PIXI.Sprite(tex);
          sp.anchor.set(0.5);
          const targetPx = 136 + ((idx * 29) % 48);
          baseScale = targetPx / Math.max(1, Math.max(tex.width, tex.height));
          sp.scale.set(baseScale);
          node = sp;
        } else {
          const g = new PIXI.Graphics();
          const rad = 52 + (idx % 3) * 10;
          g.beginFill(FALLBACK_FRUIT_COLORS[idx % FALLBACK_FRUIT_COLORS.length]!, 0.92);
          g.lineStyle(4, 0x5c2e10, 0.85);
          g.drawCircle(0, 0, rad);
          g.endFill();
          node = g;
        }

        const baseRot = (((idx * 71) % 100) / 100 - 0.5) * 1.45;
        const startY = this.originY - 130 - (rows - 1 - r) * 44 - (c % 2) * 30;
        node.position.set(finalX, startY);
        node.rotation = baseRot;
        this.fruitLayer.addChild(node);

        // 下排先落位、上排紧跟（入场），退场同样下排先顺重力哗啦掉出，逐层揭开底层玩法
        const rowNormFromBottom = (rows - 1 - r) / Math.max(1, rows - 1);
        this.fruits.push({
          node,
          x: finalX,
          startY,
          seatY: finalSeatY,
          baseScale,
          baseRot,
          enterDelay: rowNormFromBottom * 0.14 + (c % 3) * 0.015,
          enterDur: 0.24 + (idx % 3) * 0.02,
          exitDelay: rowNormFromBottom * 0.13 + (c % 2) * 0.016,
          exitVy: 520 + (idx % 5) * 105,
          exitVx: (finalX - this.centerX) * 0.42,
          exitSpin: ((idx % 2 === 0 ? 1 : -1) * (2.4 + (idx % 4) * 0.85)),
          bobPhase: idx * 0.57,
          bobAmp: 4.5 + (idx % 3) * 2.0,
        });
        idx += 1;
      }
    }
  }

  private buildCenterEmblem(spec: ThemeVisualSpec, titleStr: string): void {
    // 柔暖中心光晕（无实体圆框，柔和托起徽标与大字）
    const aura = createSoftWarmAuraSprite(440, 0xfff8e6, 0.94);
    aura.scale.set(1.1, 0.88);
    this.centerWrap.addChild(aura);

    // 尝试展示模式专属手绘徽标图（优先用首页已缓存的模式插画或三果小簇）
    let primaryTex: PIXI.Texture | null = null;
    for (const k of spec.emblemKeys) {
      const t = TextureCache.get(k);
      if (t && t !== PIXI.Texture.EMPTY && t.width > 16) {
        primaryTex = t;
        break;
      }
    }
    if (primaryTex) {
      const emblem = new PIXI.Sprite(primaryTex);
      emblem.anchor.set(0.5);
      const s = 132 / Math.max(1, Math.max(primaryTex.width, primaryTex.height));
      emblem.scale.set(s);
      emblem.position.set(0, -56);
      this.centerWrap.addChild(emblem);
    }

    const title = new PIXI.Text(titleStr, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 38,
      fill: spec.titleFill,
      fontWeight: '900',
      stroke: spec.titleStroke,
      strokeThickness: 8,
      lineJoin: 'round',
      dropShadow: true,
      dropShadowColor: 0x3b1705,
      dropShadowAlpha: 0.42,
      dropShadowBlur: 6,
      dropShadowDistance: 4,
    });
    title.anchor.set(0.5);
    title.resolution = 2;
    title.position.set(0, 36);
    this.centerWrap.addChild(title);

    const sub = new PIXI.Text(spec.subtitle, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 20,
      fill: spec.titleStroke,
      fontWeight: '800',
      stroke: 0xfff8e8,
      strokeThickness: 4,
      lineJoin: 'round',
    });
    sub.anchor.set(0.5);
    sub.resolution = 2;
    sub.position.set(0, 76);
    this.centerWrap.addChild(sub);

    // 三枚活泼弹跳进度小圆点
    for (let i = 0; i < 3; i += 1) {
      const dot = new PIXI.Graphics();
      dot.beginFill(spec.accentColor, 0.96);
      dot.lineStyle(2.5, 0xfff8e8, 0.95);
      dot.drawCircle(0, 0, 6.5);
      dot.endFill();
      dot.position.set((i - 1) * 24, 110);
      this.centerWrap.addChild(dot);
      this.dots.push(dot);
    }
  }

  private onTick(): void {
    if (this.destroyed) return;
    const dt = Math.min(0.05, Math.max(0.001, Game.ticker.deltaMS / 1000));
    this.phaseTime += dt;
    this.totalTime += dt;

    // 漂浮微光粒子
    for (const s of this.sparkles) {
      s.y -= s.vy * dt;
      if (s.y < this.originY - 20) s.y = this.originY + this.fullH + 20;
      s.gfx.x = s.baseX + Math.sin(this.totalTime * 2.1 + s.phase) * 14;
      s.gfx.y = s.y;
    }

    // 三枚弹跳小点波浪动画
    for (let i = 0; i < this.dots.length; i += 1) {
      const wave = Math.max(0, Math.sin(this.totalTime * 7.5 - i * 0.9));
      this.dots[i]!.y = 110 - wave * 11;
      this.dots[i]!.scale.set(0.9 + wave * 0.32);
    }

    if (this.phase === 'in') {
      const bgP = Math.min(1, this.phaseTime / 0.22);
      this.backdrop.alpha = bgP;

      const cP = Math.min(1, Math.max(0, (this.phaseTime - 0.04) / 0.26));
      const cOvershoot = 1 + Math.sin(cP * Math.PI) * 0.09;
      this.centerWrap.alpha = cP;
      this.centerWrap.scale.set((0.76 + 0.24 * this.easeOutCubic(cP)) * cOvershoot);

      let allLanded = true;
      for (const f of this.fruits) {
        const localT = this.phaseTime - f.enterDelay;
        if (localT <= 0) {
          allLanded = false;
          continue;
        }
        const p = Math.min(1, localT / f.enterDur);
        if (p < 1) allLanded = false;
        const dropEase = this.easeOutCubic(p);
        f.node.y = f.startY + (f.seatY - f.startY) * dropEase;
        f.node.rotation = f.baseRot + (1 - p) * 0.65;
        // 落地瞬间弹性挤压回弹（Squash & Stretch）
        if (p > 0.72) {
          const bounceP = (p - 0.72) / 0.28;
          const squash = Math.sin(bounceP * Math.PI) * 0.14;
          f.node.scale.set(f.baseScale * (1 + squash), f.baseScale * (1 - squash * 0.85));
        } else {
          f.node.scale.set(f.baseScale * 0.94, f.baseScale * 1.07);
        }
      }

      if (allLanded && this.phaseTime >= 0.34) {
        this.phase = 'hold';
        this.phaseTime = 0;
        const cb = this.onInComplete;
        this.onInComplete = null;
        cb?.();
      }
      return;
    }

    if (this.phase === 'hold') {
      this.backdrop.alpha = 1;
      this.centerWrap.alpha = 1;
      this.centerWrap.scale.set(1 + Math.sin(this.totalTime * 4.2) * 0.022);
      for (const f of this.fruits) {
        f.node.y = f.seatY + Math.sin(this.totalTime * 3.1 + f.bobPhase) * f.bobAmp;
        f.node.rotation = f.baseRot + Math.sin(this.totalTime * 2.2 + f.bobPhase) * 0.06;
        f.node.scale.set(f.baseScale);
      }
      return;
    }

    if (this.phase === 'out') {
      const outDur = 0.44;
      const p = Math.min(1, this.phaseTime / outDur);

      // 中心徽标轻快弹缩消散
      const cFade = Math.max(0, 1 - this.phaseTime / 0.18);
      this.centerWrap.alpha = cFade;
      this.centerWrap.scale.set(1 + (1 - cFade) * 0.16);

      // 幕布顺畅揭开（稍微滞后于底排鲜果起落，露出活态场景）
      const bgFade = Math.max(0, 1 - Math.max(0, (this.phaseTime - 0.05) / 0.3));
      this.backdrop.alpha = bgFade;
      this.sparkleLayer.alpha = bgFade;

      // 鲜果按排分批受重力加速哗啦滑出底边，揭开底层新玩法！
      for (const f of this.fruits) {
        const lt = Math.max(0, this.phaseTime - f.exitDelay);
        if (lt <= 0) continue;
        const gravityY = f.exitVy * lt + 2900 * lt * lt * 0.5;
        f.node.y = f.seatY + gravityY;
        f.node.x = f.x + f.exitVx * lt;
        f.node.rotation = f.baseRot + f.exitSpin * lt;
        f.node.alpha = Math.max(0, 1 - Math.max(0, lt - 0.22) / 0.18);
      }

      if (p >= 1) {
        this.phase = 'done';
        const cb = this.onOutComplete;
        this.onOutComplete = null;
        cb?.();
        this.destroy();
      }
    }
  }

  private easeOutCubic(t: number): number {
    return 1 - Math.pow(1 - t, 3);
  }
}

/**
 * 统一封装「活泼鲜果雨漫屏转场 → 后台准备目标场景 → 切换场景 → 鲜果瀑布滑落揭幕」全流程。
 */
export async function runGameplayTransition(
  theme: GameplayTransitionTheme,
  prepareTask: () => Promise<void>,
  onSceneReady: () => void,
  customTitle?: string,
): Promise<void> {
  const overlay = new GameplayTransitionOverlay(theme, customTitle);
  Game.stage.addChild(overlay.container);
  try {
    const coverInPromise = overlay.playIn();
    const preparePromise = prepareTask();
    await Promise.all([coverInPromise, preparePromise]);
    onSceneReady();
    // 让目标场景首帧落屏并同步启动内部物体入场演出后，再拉开鲜果幕布
    await new Promise<void>((r) => setTimeout(r, 24));
    await overlay.revealOut();
  } catch (err) {
    overlay.destroy();
    throw err;
  }
}
