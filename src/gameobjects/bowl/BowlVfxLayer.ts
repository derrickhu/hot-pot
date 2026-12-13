import * as PIXI from 'pixi.js';
import { Game } from '@/core/Game';
import { getStorybookModalV2Tex } from '@/utils/storybookModalBoards';
import { createSoftWarmAuraSprite, STORYBOOK_FONT_FAMILY } from '@/utils/storybookUiKit';

export type BowlTapFeedbackKind = 'order' | 'buffer' | 'frozen' | 'invalid';

interface BurstParticle {
  node: PIXI.Graphics;
  dx: number;
  dy: number;
  spin: number;
}

export class BowlVfxLayer extends PIXI.Container {
  private readonly activeTickers = new Set<() => void>();

  constructor() {
    super();
    this.eventMode = 'none';
    this.sortableChildren = true;
  }

  destroy(options?: Parameters<PIXI.Container['destroy']>[0]): void {
    for (const ticker of this.activeTickers) {
      Game.ticker.remove(ticker);
    }
    this.activeTickers.clear();
    super.destroy(options);
  }

  playTapRipple(x: number, y: number, kind: BowlTapFeedbackKind): void {
    const root = new PIXI.Container();
    root.position.set(x, y);
    root.zIndex = kind === 'invalid' ? 30 : 10;
    this.addChild(root);

    const color = kind === 'order' ? 0xfff3c4 : kind === 'frozen' ? 0xd9f2ff : kind === 'invalid' ? 0xff8b7a : 0xfff8eb;
    const droplets: BurstParticle[] = [];

    const dropletCount = kind === 'invalid' ? 3 : 5;
    for (let i = 0; i < dropletCount; i += 1) {
      const a = (Math.PI * 2 * i) / dropletCount + Math.random() * 0.42;
      const d = kind === 'frozen' ? 20 + Math.random() * 14 : 18 + Math.random() * 20;
      const drop = new PIXI.Graphics();
      drop.beginFill(color, kind === 'invalid' ? 0.62 : 0.72);
      drop.drawCircle(0, 0, 2.2 + Math.random() * 1.4);
      drop.endFill();
      root.addChild(drop);
      droplets.push({
        node: drop,
        dx: Math.cos(a) * d,
        dy: Math.sin(a) * d,
        spin: (Math.random() - 0.5) * 0.1,
      });
    }

    this.animate(0.32, (t) => {
      const grow = this.easeOutCubic(t);
      const fade = 1 - t;
      for (const p of droplets) {
        p.node.x = p.dx * grow;
        p.node.y = p.dy * grow - Math.sin(t * Math.PI) * 7;
        p.node.alpha = fade * 0.85;
        p.node.rotation += p.spin;
        p.node.scale.set(0.65 + (1 - t) * 0.45);
      }
    }, () => {
      root.removeFromParent();
      root.destroy({ children: true });
    });
  }

  /** 破水捞起微光反馈：轻巧自然的真圆触控瞬闪环 + 细腻水珠（波纹统一交由柔和羽化液面层呈现） */
  playSpoonScoop(x: number, y: number, kind: BowlTapFeedbackKind): void {
    if (kind === 'invalid') {
      return;
    }
    const root = new PIXI.Container();
    root.position.set(x, y);
    root.zIndex = 55;
    this.addChild(root);

    const ringColor = kind === 'order' ? 0xffe896 : kind === 'frozen' ? 0xcceeff : 0xfff6e2;
    const tapRing = new PIXI.Graphics();
    root.addChild(tapRing);

    this.animate(0.26, (t) => {
      const ease = this.easeOutCubic(t);
      const fade = 1 - t;

      tapRing.clear();
      const rRing = 14 + ease * 22;
      tapRing.lineStyle({
        width: Math.max(1.0, 3.2 * fade),
        color: ringColor,
        alpha: 0.68 * fade,
        cap: PIXI.LINE_CAP.ROUND,
      });
      tapRing.drawCircle(0, 0, rRing);
    }, () => {
      root.removeFromParent();
      root.destroy({ children: true });
    });
  }

  /** 连续完成订单时的多巴胺连击演出：专属手绘艺术字贴图 + 倾斜大倍率字 + 金芒火花（零程序椭圆框！） */
  playComboBanner(x: number, y: number, combo: number, bonusCoins = 0): void {
    const safeX = Math.max(176, Math.min(Game.logicWidth - 176, x));
    const safeY = Math.max(150, Math.min(Game.logicHeight - 240, y));
    const root = new PIXI.Container();
    root.position.set(safeX, safeY);
    root.zIndex = 85;
    this.addChild(root);

    const sparkColor = combo >= 5 ? 0xffd24d : combo >= 3 ? 0xffa63b : 0x6ce8e0;
    const sparks = this.buildSparks(root, Math.min(18, 8 + combo * 2), sparkColor, 34, 92);

    const badge = new PIXI.Container();
    const auraColor = combo >= 5 ? 0xffb830 : combo >= 3 ? 0xff7b29 : 0x2ec4b6;
    const aura = createSoftWarmAuraSprite(combo >= 4 ? 320 : 270, auraColor, 0.42);
    aura.scale.y *= 0.56;
    badge.addChild(aura);

    const calloutKey =
      combo >= 5
        ? 'calloutComboGod'
        : combo >= 3
          ? 'calloutComboBurst'
          : 'calloutComboFresh';
    const artTex = getStorybookModalV2Tex(calloutKey);

    if (artTex && artTex.width > 16) {
      const targetW = combo >= 5 ? 218 : combo >= 3 ? 204 : 188;
      const artSp = new PIXI.Sprite(artTex);
      artSp.anchor.set(0.5);
      artSp.scale.set(targetW / artTex.width);
      artSp.position.set(-42, 0);
      badge.addChild(artSp);

      const multText = new PIXI.Text(`×${combo}!`, {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: combo >= 5 ? 48 : combo >= 3 ? 44 : 40,
        fill: combo >= 5 ? 0xfff08a : combo >= 3 ? 0xffe46b : 0xe4ffff,
        fontWeight: '900',
        stroke: combo >= 5 ? 0x5c1f06 : combo >= 3 ? 0x6e200a : 0x144e5a,
        strokeThickness: 8,
        lineJoin: 'round',
        dropShadow: true,
        dropShadowColor: 0x2b1004,
        dropShadowAlpha: 0.48,
        dropShadowBlur: 4,
        dropShadowDistance: 3,
      });
      multText.anchor.set(0, 0.5);
      multText.resolution = 2;
      multText.rotation = -0.1;
      multText.position.set(targetW * 0.5 - 32, -4);
      badge.addChild(multText);
    } else {
      const titlePrefix = combo >= 5 ? '神勺连捞' : combo >= 3 ? '暴爽连击' : '清爽连击';
      const label = new PIXI.Text(`${titlePrefix} ×${combo}!`, {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: combo >= 4 ? 38 : 34,
        fill: combo >= 4 ? 0xfff38a : 0xe8ffff,
        fontWeight: '900',
        stroke: combo >= 4 ? 0x6e1f08 : 0x15525e,
        strokeThickness: 7.5,
        lineJoin: 'round',
        dropShadow: true,
        dropShadowColor: 0x2b1004,
        dropShadowAlpha: 0.5,
        dropShadowBlur: 5,
        dropShadowDistance: 3,
      });
      label.anchor.set(0.5);
      label.resolution = 2;
      label.rotation = -0.05;
      badge.addChild(label);
    }

    if (bonusCoins > 0) {
      const coinText = new PIXI.Text(`连击赏金 +${bonusCoins} 金币`, {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 22,
        fill: 0xffe869,
        fontWeight: '900',
        stroke: 0x5a2308,
        strokeThickness: 6,
        lineJoin: 'round',
        dropShadow: true,
        dropShadowColor: 0x240d03,
        dropShadowAlpha: 0.45,
        dropShadowBlur: 4,
        dropShadowDistance: 2,
      });
      coinText.anchor.set(0.5);
      coinText.resolution = 2;
      coinText.position.set(0, 56);
      badge.addChild(coinText);
    }

    root.addChild(badge);

    this.animate(1.05, (t) => {
      const pop =
        t < 0.18
          ? 0.42 + (t / 0.18) * 0.78
          : t < 0.32
            ? 1.2 - ((t - 0.18) / 0.14) * 0.2
            : 1;
      const fade = t < 0.72 ? 1 : 1 - (t - 0.72) / 0.28;
      badge.scale.set(pop);
      badge.y = -this.easeOutCubic(t) * 34;
      badge.alpha = fade;
      this.updateSparks(sparks, Math.min(1, t * 1.25));
    }, () => {
      root.removeFromParent();
      root.destroy({ children: true });
    });
  }

  playPlateHit(x: number, y: number, color = 0xfff0a6): void {
    const root = new PIXI.Container();
    root.position.set(x, y);
    root.zIndex = 40;
    this.addChild(root);

    const flash = new PIXI.Graphics();
    const ring = new PIXI.Graphics();
    root.addChild(flash, ring);

    const sparks = this.buildSparks(root, 8, color, 20, 46);
    this.animate(0.36, (t) => {
      const fade = 1 - t;
      const pop = Math.sin(t * Math.PI);
      flash.clear();
      flash.beginFill(0xffffff, 0.32 * fade);
      flash.drawCircle(0, 0, 18 + pop * 18);
      flash.endFill();
      ring.clear();
      ring.lineStyle(5 * fade, color, 0.9 * fade);
      ring.drawCircle(0, 0, 16 + this.easeOutCubic(t) * 34);
      this.updateSparks(sparks, t);
    }, () => {
      root.removeFromParent();
      root.destroy({ children: true });
    });
  }

  playOrderCompleteBurst(x: number, y: number): void {
    const root = new PIXI.Container();
    root.position.set(x, y);
    root.zIndex = 60;
    this.addChild(root);

    const halo = new PIXI.Graphics();
    const ring = new PIXI.Graphics();
    root.addChild(halo, ring);
    const sparks = this.buildSparks(root, 18, 0xffe16b, 34, 88);

    this.animate(0.62, (t) => {
      const grow = this.easeOutCubic(t);
      const fade = 1 - Math.max(0, (t - 0.18) / 0.82);
      halo.clear();
      halo.beginFill(0xfff4b8, 0.24 * fade);
      halo.drawCircle(0, 0, 36 + grow * 58);
      halo.endFill();
      ring.clear();
      ring.lineStyle(8 * fade, 0xffd856, 0.92 * fade);
      ring.drawCircle(0, 0, 42 + grow * 68);
      ring.lineStyle(3 * fade, 0xffffff, 0.7 * fade);
      ring.drawCircle(0, 0, 26 + grow * 42);
      this.updateSparks(sparks, t);
    }, () => {
      root.removeFromParent();
      root.destroy({ children: true });
    });
  }

  playBufferLand(x: number, y: number): void {
    const root = new PIXI.Container();
    root.position.set(x, y);
    root.zIndex = 20;
    this.addChild(root);

    const glow = new PIXI.Graphics();
    root.addChild(glow);
    this.animate(0.28, (t) => {
      const fade = 1 - t;
      glow.clear();
      glow.lineStyle(4 * fade, 0xdff8ff, 0.76 * fade);
      glow.drawRoundedRect(-34 - t * 8, -20 - t * 4, 68 + t * 16, 40 + t * 8, 14);
      glow.beginFill(0xffffff, 0.16 * fade);
      glow.drawRoundedRect(-28, -16, 56, 32, 12);
      glow.endFill();
    }, () => {
      root.removeFromParent();
      root.destroy({ children: true });
    });
  }

  /** 搅拌道具：真俯视柔润奶白旋流（去除刺眼荧光绿/青扁椭圆线框） */
  playShuffleStir(x: number, y: number, halfW: number, halfH: number): void {
    const root = new PIXI.Container();
    root.position.set(x, y);
    root.zIndex = 50;
    this.addChild(root);

    const swirl = new PIXI.Container();
    root.addChild(swirl);

    const arcCount = 3;
    const arcs: PIXI.Graphics[] = [];
    for (let i = 0; i < arcCount; i += 1) {
      const arc = new PIXI.Graphics();
      arc.rotation = (Math.PI * 2 * i) / arcCount;
      swirl.addChild(arc);
      arcs.push(arc);
    }

    const droplets: BurstParticle[] = [];
    for (let i = 0; i < 8; i += 1) {
      const a = (Math.PI * 2 * i) / 8 + Math.random() * 0.24;
      const d = halfW * 0.16 + Math.random() * halfW * 0.24;
      const drop = new PIXI.Graphics();
      drop.beginFill(i % 2 === 0 ? 0xfff7e8 : 0xfcecd4, 0.72);
      drop.drawCircle(0, 0, 2.5 + Math.random() * 1.6);
      drop.endFill();
      root.addChild(drop);
      droplets.push({
        node: drop,
        dx: Math.cos(a) * d,
        dy: Math.sin(a) * d,
        spin: (Math.random() - 0.5) * 0.14,
      });
    }

    const radiusBase = Math.min(halfW, halfH);
    const duration = 2.65;
    this.animate(duration, (t) => {
      const fadeIn = Math.min(1, t / 0.14);
      const fadeOut = 1 - Math.max(0, (t - 0.25) / 0.75);
      const fade = fadeIn * fadeOut;
      const spin = t * Math.PI * 4.4;

      swirl.rotation = spin;
      for (let i = 0; i < arcs.length; i += 1) {
        const arc = arcs[i]!;
        const r = radiusBase * (0.24 + i * 0.12);
        arc.clear();
        arc.lineStyle({
          width: Math.max(1.2, (3.4 - i * 0.5) * fade),
          color: i % 2 === 0 ? 0xfffaf0 : 0xf7e9d2,
          alpha: (0.42 - i * 0.08) * fade,
          cap: PIXI.LINE_CAP.ROUND,
        });
        arc.arc(0, 0, r, -0.5, 0.85, false);
      }

      for (const p of droplets) {
        const move = this.easeOutCubic(Math.min(1, t * 1.15));
        p.node.x = p.dx * move;
        p.node.y = p.dy * move;
        p.node.alpha = fade * 0.78;
        p.node.rotation = spin * 0.35 + p.spin;
      }
    }, () => {
      root.removeFromParent();
      root.destroy({ children: true });
    });
  }

  private buildSparks(root: PIXI.Container, count: number, color: number, minD: number, maxD: number): BurstParticle[] {
    const sparks: BurstParticle[] = [];
    for (let i = 0; i < count; i += 1) {
      const a = (Math.PI * 2 * i) / count + Math.random() * 0.24;
      const d = minD + Math.random() * (maxD - minD);
      const star = new PIXI.Graphics();
      this.drawDiamond(star, color, 4 + Math.random() * 3);
      root.addChild(star);
      sparks.push({
        node: star,
        dx: Math.cos(a) * d,
        dy: Math.sin(a) * d,
        spin: (Math.random() - 0.5) * 0.22,
      });
    }
    return sparks;
  }

  private updateSparks(sparks: BurstParticle[], t: number): void {
    const move = this.easeOutCubic(t);
    const fade = 1 - Math.max(0, (t - 0.18) / 0.82);
    for (const spark of sparks) {
      spark.node.x = spark.dx * move;
      spark.node.y = spark.dy * move - Math.sin(t * Math.PI) * 12;
      spark.node.alpha = fade;
      spark.node.rotation += spark.spin;
      spark.node.scale.set(0.55 + Math.sin(t * Math.PI) * 0.72);
    }
  }

  private drawDiamond(g: PIXI.Graphics, color: number, r: number): void {
    g.clear();
    g.beginFill(0xffffff, 0.92);
    g.moveTo(0, -r * 1.45);
    g.lineTo(r * 0.45, -r * 0.45);
    g.lineTo(r * 1.45, 0);
    g.lineTo(r * 0.45, r * 0.45);
    g.lineTo(0, r * 1.45);
    g.lineTo(-r * 0.45, r * 0.45);
    g.lineTo(-r * 1.45, 0);
    g.lineTo(-r * 0.45, -r * 0.45);
    g.closePath();
    g.endFill();
    g.beginFill(color, 0.72);
    g.drawCircle(0, 0, r * 0.55);
    g.endFill();
  }

  private animate(durationSec: number, onFrame: (t: number) => void, onDone: () => void): void {
    let elapsed = 0;
    const ticker = () => {
      elapsed += Game.ticker.deltaMS / 1000;
      const t = Math.min(1, elapsed / durationSec);
      onFrame(t);
      if (t >= 1) {
        Game.ticker.remove(ticker);
        this.activeTickers.delete(ticker);
        onDone();
      }
    };
    this.activeTickers.add(ticker);
    Game.ticker.add(ticker);
  }

  private easeOutCubic(t: number): number {
    const x = Math.max(0, Math.min(1, t));
    return 1 - (1 - x) * (1 - x) * (1 - x);
  }
}
