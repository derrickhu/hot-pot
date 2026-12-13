import * as PIXI from 'pixi.js';
import { AudioManager } from '@/core/AudioManager';
import type { BowlBadgeDef } from '@/config/bowlBadges';
import { mountBowlBadgeIcon } from '@/gameobjects/BowlBadgeIcon';
import {
  GACHA_UNIVERSAL_TICKET_ICON_KEY,
  preloadGachaRewardIconTextures,
} from '@/utils/gachaRewardIcons';
import {
  createFullBleedDim,
  createStorybookCtaPill,
  getStorybookModalV2Tex,
  preloadStorybookModalBoardsV2,
} from '@/utils/storybookModalBoards';
import { drawFourPointStar } from '@/utils/storybookResultKits';
import { createSoftWarmAuraSprite, STORYBOOK_FONT_FAMILY } from '@/utils/storybookUiKit';
import { TextureCache } from '@/utils/TextureCache';

const BADGE_ICON_SIZE = 236;
const BADGE_CENTER_X = 0;
const BADGE_CENTER_Y = 38;
const BADGE_ROOT_BASE_Y = BADGE_CENTER_Y - BADGE_ICON_SIZE / 2;
const CONFETTI_COLORS = [0xff5e78, 0xffd23f, 0x5bd464, 0x4db5ff, 0xff9442, 0xfff6d4];

export interface BowlBadgeShareRewardResult {
  status: 'claimed' | 'already_claimed' | 'unavailable' | 'failed';
  count?: number;
}

export interface BowlBadgeShareRewardOptions {
  /** 奖励展示名称（全游统一为「万能道具券」，彻底淘汰单道具奖励） */
  rewardLabel?: string;
  iconTexture?: PIXI.Texture | null;
  buttonTexture?: PIXI.Texture | null;
  canClaim: boolean;
  ownedCount: number;
  onShare: () => Promise<BowlBadgeShareRewardResult>;
}

export interface BowlBadgeUnlockOverlayOptions {
  badge: BowlBadgeDef;
  texture: PIXI.Texture | null;
  onClose: () => void;
  shareReward?: BowlBadgeShareRewardOptions;
}

interface BadgeConfetti {
  gfx: PIXI.Graphics;
  vx: number;
  vy: number;
  rotSpeed: number;
  life: number;
  maxLife: number;
}

/**
 * 旗舰版「恭喜解锁新徽章」庆典弹层：
 * - 彻底替换古早程序三角扇形射线与旧绿色程序矩形按钮（含丑箭头 ↗）；
 * - 统一采用手绘水彩旋转金光光轮（stageRaysGold）+ 五彩礼花喷发 + 红金荣耀丝带（ribbonV3）+ 悬浮光环与 NEW 徽标 + 最新手绘立体翡翠绿分享按钮。
 */
export class BowlBadgeUnlockOverlay extends PIXI.Container {
  private readonly screenW: number;
  private readonly screenH: number;
  private readonly maskGfx: PIXI.Graphics;
  private readonly confettiLayer = new PIXI.Container();
  private readonly panelRoot: PIXI.Container;
  private readonly titleRoot: PIXI.Container;
  private readonly badgeRoot: PIXI.Container;
  private readonly auraRoot: PIXI.Container;
  private readonly rayOuter = new PIXI.Container();
  private readonly rayInner = new PIXI.Container();
  private readonly sparkleRoot: PIXI.Container;
  private readonly newBadgeWrap = new PIXI.Container();
  private readonly titleRibbon = new PIXI.Container();
  private readonly titleText: PIXI.Text;
  private readonly badgeTitle: PIXI.Text;
  private readonly hintText: PIXI.Text;
  private readonly shareRewardRoot: PIXI.Container;
  private readonly shareBtnHost = new PIXI.Container();
  private readonly rewardRow = new PIXI.Container();
  private readonly rewardIconHost = new PIXI.Container();
  private readonly rewardHintText: PIXI.Text;
  private readonly sparkles: Array<{ node: PIXI.DisplayObject; radius: number; angle: number; speed: number; phase: number }> = [];
  private readonly confetti: BadgeConfetti[] = [];
  private readonly tick = (delta: number): void => this.updateAnimation(delta);
  private shareRewardOptions: BowlBadgeShareRewardOptions | null = null;
  private shareRewardBusy = false;
  private onClose: () => void = () => {};
  private closing = false;
  private animationTime = 0;

  constructor(w: number, h: number) {
    super();
    this.screenW = w;
    this.screenH = h;
    this.visible = false;
    this.eventMode = 'static';

    this.maskGfx = createFullBleedDim(0.74, 0x160d06);
    this.addChild(this.maskGfx);

    this.confettiLayer.eventMode = 'none';
    this.addChild(this.confettiLayer);

    this.panelRoot = new PIXI.Container();
    this.panelRoot.position.set(w / 2, Math.round(h * 0.43));
    this.addChild(this.panelRoot);

    this.auraRoot = new PIXI.Container();
    this.auraRoot.position.set(BADGE_CENTER_X, BADGE_CENTER_Y);
    this.panelRoot.addChild(this.auraRoot);

    this.auraRoot.addChild(createSoftWarmAuraSprite(360, 0xffe066, 0.58));
    this.auraRoot.addChild(this.rayOuter, this.rayInner);

    this.sparkleRoot = new PIXI.Container();
    this.auraRoot.addChild(this.sparkleRoot);
    this.mountSparkles();

    this.titleRoot = new PIXI.Container();
    this.titleRoot.position.set(0, -182);
    this.panelRoot.addChild(this.titleRoot);
    this.titleRoot.addChild(this.titleRibbon);

    this.titleText = new PIXI.Text('✦ 恭喜解锁新徽章 ✦', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 34,
      fill: 0xfff06a,
      fontWeight: '900',
      stroke: 0x6d2a10,
      strokeThickness: 7,
      dropShadow: true,
      dropShadowBlur: 4,
      dropShadowDistance: 2.5,
      dropShadowColor: 0x2c1208,
      lineJoin: 'round',
    });
    this.titleText.anchor.set(0.5);
    this.titleText.position.set(0, -6);
    this.titleText.resolution = 2;
    this.titleRoot.addChild(this.titleText);

    this.badgeRoot = new PIXI.Container();
    this.badgeRoot.position.set(BADGE_CENTER_X - BADGE_ICON_SIZE / 2, BADGE_ROOT_BASE_Y);
    this.panelRoot.addChild(this.badgeRoot);

    this.newBadgeWrap.position.set(102, BADGE_CENTER_Y - 94);
    this.panelRoot.addChild(this.newBadgeWrap);

    this.badgeTitle = new PIXI.Text('', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 30,
      fill: 0xfff8dc,
      fontWeight: '900',
      stroke: 0x5a2b16,
      strokeThickness: 6,
      lineJoin: 'round',
    });
    this.badgeTitle.anchor.set(0.5, 0);
    this.badgeTitle.resolution = 2;
    this.badgeTitle.position.set(0, 152);
    this.panelRoot.addChild(this.badgeTitle);

    this.shareRewardRoot = new PIXI.Container();
    this.shareRewardRoot.position.set(w / 2, Math.round(h * 0.67));
    this.shareRewardRoot.eventMode = 'static';
    this.shareRewardRoot.on('pointertap', (e: PIXI.FederatedPointerEvent) => e.stopPropagation());
    this.addChild(this.shareRewardRoot);

    this.shareRewardRoot.addChild(this.shareBtnHost);
    this.rewardRow.position.set(0, 62);
    this.shareRewardRoot.addChild(this.rewardRow);
    this.rewardRow.addChild(this.rewardIconHost);

    this.rewardHintText = new PIXI.Text('', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 22,
      fill: 0xfff4d4,
      fontWeight: '900',
      stroke: 0x3b2316,
      strokeThickness: 4,
      lineJoin: 'round',
    });
    this.rewardHintText.anchor.set(0, 0.5);
    this.rewardHintText.resolution = 2;
    this.rewardRow.addChild(this.rewardHintText);

    this.hintText = new PIXI.Text('点击任意处继续', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 23,
      fill: 0xfdf1d4,
      fontWeight: '800',
      stroke: 0x3b2316,
      strokeThickness: 4,
    });
    this.hintText.anchor.set(0.5);
    this.hintText.resolution = 2;
    this.hintText.position.set(w / 2, Math.round(h * 0.81));
    this.addChild(this.hintText);

    this.on('pointertap', () => {
      AudioManager.playButtonSound();
      this.close();
    });

    this.rebuildOpticalDecor();
    void Promise.all([
      preloadStorybookModalBoardsV2(),
      preloadGachaRewardIconTextures(),
    ]).then(() => {
      if (!this.destroyed) {
        this.rebuildOpticalDecor();
        if (this.visible) this.refreshShareRewardVisual();
      }
    });
  }

  /** 兼容既有调用签名（已统一为手绘红金丝带荣耀标题） */
  setTitleTexture(_texture: PIXI.Texture | null): void {}

  show(options: BowlBadgeUnlockOverlayOptions): void {
    this.onClose = options.onClose;
    this.closing = false;
    this.animationTime = 0;
    this.panelRoot.scale.set(0.86);
    this.panelRoot.alpha = 0;
    this.rebuildOpticalDecor();
    mountBowlBadgeIcon(this.badgeRoot, options.badge, options.texture, BADGE_ICON_SIZE);
    this.badgeTitle.text = options.badge.title;
    this.shareRewardOptions = options.shareReward ?? null;
    this.shareRewardBusy = false;
    this.refreshShareRewardVisual();
    this.spawnConfettiBurst();
    this.visible = true;
    PIXI.Ticker.shared.remove(this.tick);
    PIXI.Ticker.shared.add(this.tick);
    AudioManager.playBadgeUnlockSound();
  }

  hide(): void {
    PIXI.Ticker.shared.remove(this.tick);
    this.clearConfetti();
    this.visible = false;
  }

  /** 供自动化验收脚本快进入场动画至稳定展示态 */
  fastForwardEntrance(sec = 0.7): void {
    const steps = Math.max(1, Math.round(sec * 60));
    for (let i = 0; i < steps; i += 1) {
      this.updateAnimation(1);
    }
  }

  private close(): void {
    if (!this.visible || this.closing) {
      return;
    }
    this.closing = true;
    this.hide();
    this.onClose();
  }

  private rebuildOpticalDecor(): void {
    this.rayOuter.removeChildren();
    this.rayInner.removeChildren();
    const raysTex = getStorybookModalV2Tex('stageRaysGold');
    if (raysTex) {
      const r1 = new PIXI.Sprite(raysTex);
      r1.anchor.set(0.5);
      r1.width = 470;
      r1.height = 470;
      r1.alpha = 0.72;
      r1.blendMode = PIXI.BLEND_MODES.ADD;
      this.rayOuter.addChild(r1);

      const r2 = new PIXI.Sprite(raysTex);
      r2.anchor.set(0.5);
      r2.width = 360;
      r2.height = 360;
      r2.alpha = 0.42;
      r2.rotation = Math.PI / 7;
      r2.blendMode = PIXI.BLEND_MODES.ADD;
      this.rayInner.addChild(r2);
    }

    this.titleRibbon.removeChildren();
    const ribTex = getStorybookModalV2Tex('ribbonV3');
    if (ribTex) {
      const sp = new PIXI.Sprite(ribTex);
      sp.anchor.set(0.5);
      const targetW = Math.min(480, this.screenW * 0.74);
      sp.scale.set(targetW / Math.max(1, ribTex.width));
      this.titleRibbon.addChild(sp);
    }

    this.newBadgeWrap.removeChildren();
    const nbTex = getStorybookModalV2Tex('badgeNew');
    if (nbTex) {
      const sp = new PIXI.Sprite(nbTex);
      sp.anchor.set(0.5);
      sp.scale.set(72 / Math.max(nbTex.width, nbTex.height));
      const nt = new PIXI.Text('NEW', {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 15,
        fill: 0xfffef4,
        fontWeight: '900',
        stroke: 0x992312,
        strokeThickness: 3.5,
      });
      nt.anchor.set(0.5);
      nt.resolution = 2;
      nt.position.set(0, -1);
      this.newBadgeWrap.addChild(sp, nt);
    }
  }

  private async handleShareRewardTap(): Promise<void> {
    const reward = this.shareRewardOptions;
    if (!reward || this.shareRewardBusy) {
      return;
    }

    AudioManager.playButtonSound();
    this.shareRewardBusy = true;
    this.refreshShareRewardVisual();
    try {
      const result = await reward.onShare();
      const rewardName = reward.rewardLabel || '万能道具券';
      if (result.status === 'claimed') {
        reward.canClaim = false;
        reward.ownedCount = result.count ?? reward.ownedCount + 1;
        this.rewardHintText.text = `获得${rewardName} ×1 · 已有 ${reward.ownedCount}`;
        this.rewardRow.visible = true;
      } else if (result.status === 'already_claimed') {
        reward.canClaim = false;
        this.rewardRow.visible = false;
      } else if (result.status === 'unavailable') {
        this.rewardHintText.text = '请在微信小游戏中分享领取';
        this.rewardRow.visible = true;
      } else {
        this.rewardHintText.text = '分享未完成，请稍后再试';
        this.rewardRow.visible = true;
      }
    } finally {
      this.shareRewardBusy = false;
      this.refreshShareRewardVisual();
    }
  }

  private refreshShareRewardVisual(): void {
    const reward = this.shareRewardOptions;
    this.shareRewardRoot.visible = !!reward;
    if (!reward) {
      return;
    }

    const oldBtns = this.shareBtnHost.removeChildren();
    for (const b of oldBtns) {
      if (!b.destroyed) b.destroy({ children: true });
    }

    const label = this.shareRewardBusy
      ? '分享中...'
      : reward.canClaim
        ? '分享炫耀领万能券'
        : '继续分享炫耀';
    const cta = createStorybookCtaPill(
      label,
      328,
      74,
      reward.canClaim ? 'green' : 'orange',
      () => {
        void this.handleShareRewardTap();
      },
      { fontSize: 25 },
    );
    if (this.shareRewardBusy) cta.alpha = 0.72;
    this.shareBtnHost.addChild(cta);

    this.rewardIconHost.removeChildren();
    const resolvedIconTex =
      (reward.iconTexture && reward.iconTexture !== PIXI.Texture.EMPTY && reward.iconTexture.width > 4
        ? reward.iconTexture
        : TextureCache.get(GACHA_UNIVERSAL_TICKET_ICON_KEY)) ?? null;
    const hasIcon = Boolean(resolvedIconTex && resolvedIconTex !== PIXI.Texture.EMPTY && resolvedIconTex.width > 4);
    if (hasIcon && resolvedIconTex) {
      const sp = new PIXI.Sprite(resolvedIconTex);
      sp.anchor.set(0.5);
      sp.scale.set(44 / Math.max(resolvedIconTex.width, resolvedIconTex.height));
      this.rewardIconHost.addChild(sp);
    }

    const rewardName = reward.rewardLabel || '万能道具券';
    if (reward.canClaim) {
      this.rewardHintText.text = `每日首享赠 ${rewardName} ×1（全玩法通用）`;
      this.rewardRow.visible = true;
    } else if (!this.rewardHintText.text) {
      this.rewardRow.visible = false;
    }
    const iconSpan = hasIcon ? 50 : 0;
    const totalW = iconSpan + this.rewardHintText.width;
    this.rewardIconHost.position.set(-totalW / 2 + 22, 0);
    this.rewardHintText.position.set(-totalW / 2 + iconSpan, 0);
  }

  private mountSparkles(): void {
    for (let i = 0; i < 8; i += 1) {
      const star = new PIXI.Graphics();
      star.beginFill(i % 2 === 0 ? 0xffffff : 0xffe46b, 0.96);
      drawFourPointStar(star, i % 2 === 0 ? 10 : 7, i % 2 === 0 ? 3.2 : 2.4);
      star.endFill();
      star.blendMode = PIXI.BLEND_MODES.ADD;
      this.sparkleRoot.addChild(star);
      this.sparkles.push({
        node: star,
        radius: 132 + (i % 3) * 18,
        angle: (i * Math.PI * 2) / 8,
        speed: 0.42 + (i % 2) * 0.16,
        phase: i * 0.9,
      });
    }
  }

  private spawnConfettiBurst(): void {
    this.clearConfetti();
    const cx = this.screenW / 2;
    const cy = this.screenH * 0.42;
    for (let i = 0; i < 28; i += 1) {
      const g = new PIXI.Graphics();
      g.beginFill(CONFETTI_COLORS[i % CONFETTI_COLORS.length]!, 0.95);
      if (i % 2 === 0) g.drawRoundedRect(-5, -3, 10, 6, 2);
      else g.drawCircle(0, 0, 4.5);
      g.endFill();
      const angle = (i / 28) * Math.PI * 2 + (Math.random() - 0.5) * 0.2;
      const speed = 180 + Math.random() * 240;
      g.position.set(cx, cy);
      this.confettiLayer.addChild(g);
      this.confetti.push({
        gfx: g,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed - 120,
        rotSpeed: (Math.random() - 0.5) * 8,
        life: 0,
        maxLife: 1.8 + Math.random() * 0.8,
      });
    }
  }

  private clearConfetti(): void {
    for (const c of this.confetti) {
      if (c.gfx.parent) c.gfx.parent.removeChild(c.gfx);
      if (!c.gfx.destroyed) c.gfx.destroy();
    }
    this.confetti.length = 0;
  }

  private updateAnimation(delta: number): void {
    if (!this.visible) {
      return;
    }

    const dt = Math.min(0.05, delta / 60);
    this.animationTime += dt;
    const t = this.animationTime;
    const settle = Math.min(1, t * 4.5);
    this.panelRoot.scale.set(0.86 + settle * 0.14);
    this.panelRoot.alpha = Math.min(1, t * 5);

    this.rayOuter.rotation += dt * 0.36;
    this.rayInner.rotation -= dt * 0.22;
    this.auraRoot.scale.set(1 + Math.sin(t * 3.8) * 0.035);
    this.titleRoot.y = -182 + Math.sin(t * 4.2) * 2.5;
    const badgeBob = Math.sin(t * 3.4) * 4;
    this.badgeRoot.y = BADGE_ROOT_BASE_Y + badgeBob;
    this.auraRoot.y = BADGE_CENTER_Y + badgeBob;
    this.newBadgeWrap.y = BADGE_CENTER_Y - 94 + badgeBob;
    this.newBadgeWrap.rotation = Math.sin(t * 4.0) * 0.06;
    this.hintText.alpha = 0.65 + Math.sin(t * 4.0) * 0.35;

    for (const sp of this.sparkles) {
      const a = sp.angle + t * sp.speed;
      sp.node.position.set(Math.cos(a) * sp.radius, Math.sin(a) * sp.radius);
      const pulse = (Math.sin(t * 5 + sp.phase) + 1) / 2;
      sp.node.alpha = 0.35 + pulse * 0.65;
      sp.node.scale.set(0.65 + pulse * 0.5);
    }

    for (const c of this.confetti) {
      if (c.life >= c.maxLife) {
        c.gfx.visible = false;
        continue;
      }
      c.life += dt;
      c.vy += 380 * dt;
      c.gfx.x += c.vx * dt;
      c.gfx.y += c.vy * dt;
      c.gfx.rotation += c.rotSpeed * dt;
      c.gfx.alpha = Math.max(0, 1 - Math.max(0, c.life - c.maxLife * 0.6) / (c.maxLife * 0.4));
    }
  }
}
