import * as PIXI from 'pixi.js';
import { BOWL_PROP_CREAM_CLOUD_ASSET } from '@/config/bowlAssets';
import type { BowlLevelDef } from '@/config/bowlLevels';
import type { FruitConfig, FruitId } from '@/config/fruits';
import type { BowlContainerShape } from '@/game/BowlContainerGeometry';
import {
  getWorldCountryDef,
  WORLD_FOOD_PROP_CHEESE_LID,
  WORLD_FOOD_PROP_STEAM_CLOUD,
  type WorldCountryDef,
  type WorldCountryId,
  type WorldCountryStageDef,
} from '@/config/worldFoodTour';
import { AudioManager } from '@/core/AudioManager';
import { Game } from '@/core/Game';
import type { FruitItem } from '@/gameobjects/FruitItem';
import { TextureCache } from '@/utils/TextureCache';

export interface WorldPotSessionTarget {
  readonly countryId: WorldCountryId;
  readonly stageNumber: 1 | 2 | 3;
}

let pendingWorldPotTarget: WorldPotSessionTarget = {
  countryId: 'sichuan',
  stageNumber: 1,
};

export function setPendingWorldPotSession(countryId: WorldCountryId, stageNumber: 1 | 2 | 3): void {
  pendingWorldPotTarget = { countryId, stageNumber };
}

export function getPendingWorldPotSession(): WorldPotSessionTarget {
  return pendingWorldPotTarget;
}

export interface WorldPotRoundContext {
  readonly country: WorldCountryDef;
  readonly stage: WorldCountryStageDef;
  readonly levelDef: BowlLevelDef;
  readonly dishConfigMap: Map<string, FruitConfig>;
  readonly dishSizeMultiplierMap: Map<string, number>;
}

/**
 * 将「吃遍世界」某国某关无缝转换为 BowlScene 可运行的 BowlLevelDef 与食材映射表。
 */
export function buildWorldPotRoundContext(
  countryId: WorldCountryId,
  stageNumber: 1 | 2 | 3,
): WorldPotRoundContext {
  const country = getWorldCountryDef(countryId);
  const stage = country.stages[stageNumber - 1]!;
  const chosenDishes = country.dishes.slice(0, Math.min(stage.dishCount, country.dishes.length));
  const dishConfigMap = new Map<string, FruitConfig>();
  const dishSizeMultiplierMap = new Map<string, number>();

  for (const d of country.dishes) {
    dishConfigMap.set(d.id, {
      id: d.id as FruitId,
      label: d.label,
      color: d.color,
      asset: d.asset,
      bowlAsset2: d.asset,
    });
    dishSizeMultiplierMap.set(d.id, d.sizeMultiplier);
  }

  const levelDef: BowlLevelDef = {
    levelNumber: country.orderIndex * 3 + stage.stageNumber,
    displayName: `${country.shortBadge} · ${stage.title}`,
    paceTag: stage.paceTag,
    fruitIds: chosenDishes.map((d) => d.id as FruitId),
    copiesPerFruit: stage.copiesPerDish,
    orderTarget: 3,
    bufferSize: 5,
    iceCount: 0,
    frozenCount: stage.frozenCount > 0 ? stage.frozenCount : undefined,
    initialVisibleCount: stage.initialVisibleCount,
    revealPerOrderComplete: stage.revealPerOrderComplete,
    plateLanesInitial: stage.plateLanesInitial,
    allowAddDish: true,
    allowRemove: true,
    allowShuffle: true,
    containerShape: country.containerShape,
  };

  return { country, stage, levelDef, dishConfigMap, dishSizeMultiplierMap };
}

interface ActiveCoverLid {
  readonly sprite: PIXI.Sprite;
  vx: number;
  vy: number;
  bobPhase: number;
  baseScale: number;
  peeling: boolean;
  peelElapsed: number;
}

interface SimmerBubble {
  readonly gfx: PIXI.Graphics;
  elapsed: number;
  duration: number;
  maxRadius: number;
}

/**
 * 「吃遍世界」各国专属风味机制运行控制器：
 * - `cheese_lid`（首尔部队锅拉丝芝士盖）/ `steam_cloud`（意式热锅蒸汽云）：飘浮可点击掀开，交单自动吹散 1 朵；
 * - `skewer_pair`（东京关东煮竹签双拼串）：连接锅内成对食材，点击任意一颗一捞两件；
 * - `simmer_bubble`（川渝九宫格红油翻滚）：定时冒泡轻沸，推动底层食材上浮。
 */
export class WorldFlavorMechanicController {
  readonly coverLayer = new PIXI.Container();
  readonly skewerLayer = new PIXI.Graphics();
  readonly bubbleLayer = new PIXI.Container();

  private activeContext: WorldPotRoundContext | null = null;
  private mainRoundActive = false;
  private covers: ActiveCoverLid[] = [];
  private bubbles: SimmerBubble[] = [];
  private linkedPairs = new Map<FruitItem, FruitItem>();
  private simmerTimerSec = 0;

  constructor() {
    this.skewerLayer.eventMode = 'none';
    this.bubbleLayer.eventMode = 'none';
    this.coverLayer.eventMode = 'passive';
  }

  clear(): void {
    this.activeContext = null;
    this.mainRoundActive = false;
    this.covers.length = 0;
    this.bubbles.length = 0;
    this.linkedPairs.clear();
    this.simmerTimerSec = 0;
    this.coverLayer.removeChildren();
    this.bubbleLayer.removeChildren();
    this.skewerLayer.clear();
  }

  hasActiveMechanics(): boolean {
    return this.activeContext !== null || this.mainRoundActive;
  }

  /**
   * 主线 L41+ 与高阶大师巡回赛专属互动机制：
   * - `creamLidCount`（厚奶盖云）：漂浮柔绵奶盖轻遮食材，轻点“啵唧”撇开，每完成 1 盘订单自动吹散 1 朵；
   * - `linkedPairCount`（糖葫芦双拼串）：暖棕竹签串联两颗同池食材，点击一次两颗同时入碟（鸳鸯碗严格同池不跨墙）。
   */
  setupForMainBowlRound(
    opts: {
      creamLidCount: number;
      linkedPairCount: number;
      containerShape: BowlContainerShape;
    },
    fruits: readonly FruitItem[],
    bowlCenter: PIXI.IPointData,
    hx: number,
    hy: number,
    onCoverPeeled?: (x: number, y: number) => void,
  ): void {
    this.clear();
    if (opts.creamLidCount <= 0 && opts.linkedPairCount <= 0) {
      return;
    }
    this.mainRoundActive = true;

    // 1. 厚奶盖云（cream_cloud_lid.png）
    if (opts.creamLidCount > 0) {
      const tex = TextureCache.get('bowl_prop_cream_cloud') ?? TextureCache.get(BOWL_PROP_CREAM_CLOUD_ASSET);
      if (tex && tex.width > 4) {
        for (let i = 0; i < opts.creamLidCount; i += 1) {
          const angle = (Math.PI * 2 * i) / opts.creamLidCount + 0.52;
          const dist = Math.min(hx, hy) * (0.35 + (i % 2) * 0.16);
          let px = bowlCenter.x + Math.cos(angle) * dist;
          const py = bowlCenter.y + Math.sin(angle) * dist;
          if (opts.containerShape === 'dual_split') {
            const side = i % 2 === 0 ? -1 : 1;
            px = bowlCenter.x + side * Math.max(76, hx * 0.48);
          }
          const sp = new PIXI.Sprite(tex);
          sp.anchor.set(0.5);
          const baseScale = 166 / Math.max(tex.width, tex.height);
          sp.scale.set(baseScale);
          sp.alpha = 0.94;
          sp.position.set(px, py);
          sp.eventMode = 'static';
          sp.cursor = 'pointer';

          const entry: ActiveCoverLid = {
            sprite: sp,
            vx: (Math.random() - 0.5) * 16,
            vy: (Math.random() - 0.5) * 13,
            bobPhase: Math.random() * Math.PI * 2,
            baseScale,
            peeling: false,
            peelElapsed: 0,
          };
          sp.on('pointertap', () => {
            if (entry.peeling) return;
            entry.peeling = true;
            sp.eventMode = 'none';
            AudioManager.playScoopSound();
            onCoverPeeled?.(sp.x, sp.y);
          });
          this.coverLayer.addChild(sp);
          this.covers.push(entry);
        }
      }
    }

    // 2. 糖葫芦双拼串（鸳鸯双拼碗仅配对同一池内相邻两颗，绝不穿墙！）
    if (opts.linkedPairCount > 0) {
      const visible = fruits.filter(
        (f) => f.phase === 'bowl' && !f.picked && !f.hiddenReserve && !f.frozen && f.fruitId !== 'ice_cube',
      );
      const used = new Set<FruitItem>();
      let paired = 0;
      for (let i = 0; i < visible.length && paired < opts.linkedPairCount; i += 1) {
        const a = visible[i]!;
        if (used.has(a)) continue;
        let best: FruitItem | null = null;
        let bestDist = Infinity;
        for (let j = i + 1; j < visible.length; j += 1) {
          const b = visible[j]!;
          if (used.has(b)) continue;
          if (opts.containerShape === 'dual_split' && a.containerZone !== b.containerZone) {
            continue;
          }
          const d = Math.hypot(b.x - a.x, b.y - a.y);
          if (d >= 48 && d <= 178 && d < bestDist) {
            bestDist = d;
            best = b;
          }
        }
        if (best) {
          used.add(a);
          used.add(best);
          this.linkedPairs.set(a, best);
          this.linkedPairs.set(best, a);
          paired += 1;
        }
      }
    }
  }

  setupForRound(
    ctx: WorldPotRoundContext,
    fruits: readonly FruitItem[],
    bowlCenter: PIXI.IPointData,
    hx: number,
    hy: number,
    onCoverPeeled?: (x: number, y: number) => void,
  ): void {
    this.clear();
    this.activeContext = ctx;
    const { country, stage } = ctx;

    // 1. 拉丝芝士盖 / 热锅蒸汽云
    if (stage.coverLidCount > 0 && (country.flavorMechanic === 'cheese_lid' || country.flavorMechanic === 'steam_cloud')) {
      const texKey = country.flavorMechanic === 'cheese_lid' ? 'wf_prop_cheese_lid' : 'wf_prop_steam_cloud';
      const fallbackPath = country.flavorMechanic === 'cheese_lid' ? WORLD_FOOD_PROP_CHEESE_LID : WORLD_FOOD_PROP_STEAM_CLOUD;
      const tex = TextureCache.get(texKey) ?? TextureCache.get(fallbackPath);
      if (tex && tex.width > 4) {
        for (let i = 0; i < stage.coverLidCount; i += 1) {
          const angle = (Math.PI * 2 * i) / stage.coverLidCount + 0.45;
          const dist = Math.min(hx, hy) * (0.34 + (i % 2) * 0.14);
          const sp = new PIXI.Sprite(tex);
          sp.anchor.set(0.5);
          const targetDiam = country.flavorMechanic === 'cheese_lid' ? 164 : 178;
          const baseScale = targetDiam / Math.max(tex.width, tex.height);
          sp.scale.set(baseScale);
          sp.alpha = country.flavorMechanic === 'cheese_lid' ? 0.92 : 0.86;
          sp.position.set(
            bowlCenter.x + Math.cos(angle) * dist,
            bowlCenter.y + Math.sin(angle) * dist,
          );
          sp.eventMode = 'static';
          sp.cursor = 'pointer';

          const entry: ActiveCoverLid = {
            sprite: sp,
            vx: (Math.random() - 0.5) * 18,
            vy: (Math.random() - 0.5) * 14,
            bobPhase: Math.random() * Math.PI * 2,
            baseScale,
            peeling: false,
            peelElapsed: 0,
          };
          sp.on('pointertap', () => {
            if (entry.peeling) return;
            entry.peeling = true;
            sp.eventMode = 'none';
            AudioManager.playScoopSound();
            onCoverPeeled?.(sp.x, sp.y);
          });
          this.coverLayer.addChild(sp);
          this.covers.push(entry);
        }
      }
    }

    // 2. 东京关东煮竹签双拼串
    if (stage.skewerPairCount > 0 && country.flavorMechanic === 'skewer_pair') {
      const visible = fruits.filter((f) => f.phase === 'bowl' && !f.picked && !f.hiddenReserve);
      const used = new Set<FruitItem>();
      let paired = 0;
      for (let i = 0; i < visible.length && paired < stage.skewerPairCount; i += 1) {
        const a = visible[i]!;
        if (used.has(a)) continue;
        // 优先挑距离较近的另一颗食材组成双拼串，视觉直观
        let best: FruitItem | null = null;
        let bestDist = Infinity;
        for (let j = i + 1; j < visible.length; j += 1) {
          const b = visible[j]!;
          if (used.has(b)) continue;
          const d = Math.hypot(b.x - a.x, b.y - a.y);
          if (d >= 46 && d <= 168 && d < bestDist) {
            bestDist = d;
            best = b;
          }
        }
        if (best) {
          used.add(a);
          used.add(best);
          this.linkedPairs.set(a, best);
          this.linkedPairs.set(best, a);
          paired += 1;
        }
      }
    }
  }

  /** 取出并解除竹签双拼连结（返回搭档食材；若无则 null） */
  takeLinkedPartner(fruit: FruitItem): FruitItem | null {
    const partner = this.linkedPairs.get(fruit) ?? null;
    if (!partner) return null;
    this.linkedPairs.delete(fruit);
    this.linkedPairs.delete(partner);
    if (partner.picked || partner.phase !== 'bowl' || partner.hiddenReserve) {
      return null;
    }
    return partner;
  }

  /** 每完成 1 盘订单，自动吹散 1 朵芝士盖/蒸汽云，给予正向节奏反馈 */
  blowAwayOneCoverOnOrderComplete(): void {
    const alive = this.covers.find((c) => !c.peeling);
    if (!alive) return;
    alive.peeling = true;
    alive.sprite.eventMode = 'none';
  }

  update(
    dt: number,
    fruits: readonly FruitItem[],
    bowlCenter: PIXI.IPointData,
    hx: number,
    hy: number,
  ): void {
    if (!this.activeContext && !this.mainRoundActive) return;
    const country = this.activeContext?.country ?? null;
    const stage = this.activeContext?.stage ?? null;

    // 1. 更新芝士盖/蒸汽云漂移与揭盖动画
    const maxRx = Math.max(40, hx - 74);
    const maxRy = Math.max(40, hy - 74);
    for (let i = this.covers.length - 1; i >= 0; i -= 1) {
      const c = this.covers[i]!;
      if (c.peeling) {
        c.peelElapsed += dt;
        const t = Math.min(1, c.peelElapsed / 0.26);
        const ease = 1 - Math.pow(1 - t, 3);
        c.sprite.scale.set(c.baseScale * (1 + ease * 0.34), c.baseScale * (1 - ease * 0.22));
        c.sprite.y -= dt * 78;
        c.sprite.alpha = Math.max(0, 0.9 * (1 - ease));
        if (t >= 1) {
          c.sprite.parent?.removeChild(c.sprite);
          c.sprite.destroy();
          this.covers.splice(i, 1);
        }
        continue;
      }

      c.bobPhase += dt * 2.1;
      c.sprite.x += c.vx * dt;
      c.sprite.y += c.vy * dt;
      if (c.sprite.x < bowlCenter.x - maxRx || c.sprite.x > bowlCenter.x + maxRx) {
        c.vx = -c.vx;
        c.sprite.x = Math.max(bowlCenter.x - maxRx, Math.min(bowlCenter.x + maxRx, c.sprite.x));
      }
      if (c.sprite.y < bowlCenter.y - maxRy || c.sprite.y > bowlCenter.y + maxRy) {
        c.vy = -c.vy;
        c.sprite.y = Math.max(bowlCenter.y - maxRy, Math.min(bowlCenter.y + maxRy, c.sprite.y));
      }
      const breathe = 1 + Math.sin(c.bobPhase) * 0.04;
      c.sprite.scale.set(c.baseScale * breathe);
    }

    // 2. 更新竹签双拼连线（柔和弹簧保持两颗距离 + 手绘暖棕竹签）
    this.skewerLayer.clear();
    if (this.linkedPairs.size > 0) {
      const drawn = new Set<FruitItem>();
      for (const [a, b] of this.linkedPairs.entries()) {
        if (drawn.has(a) || drawn.has(b)) continue;
        if (a.picked || b.picked || a.phase !== 'bowl' || b.phase !== 'bowl') {
          this.linkedPairs.delete(a);
          this.linkedPairs.delete(b);
          continue;
        }
        drawn.add(a);
        drawn.add(b);
        // 轻微弹簧把双拼保持在舒适竹签间距内
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const dist = Math.hypot(dx, dy) || 1;
        const targetDist = 86;
        if (dist > targetDist + 8 || dist < targetDist - 12) {
          const pull = (dist - targetDist) * 0.045;
          const nx = dx / dist;
          const ny = dy / dist;
          a.x += nx * pull;
          a.y += ny * pull;
          b.x -= nx * pull;
          b.y -= ny * pull;
        }
        // 画一根手绘暖棕描边竹签贯穿两颗双拼食材：前端探出尖签 + 后端探出手柄与朱红糖衣结，一眼清晰辨认连携关系
        const extFront = 52;
        const extBack = 64;
        const ux = dx / dist;
        const uy = dy / dist;
        const x1 = a.x - ux * extFront;
        const y1 = a.y - uy * extFront;
        const x2 = b.x + ux * extBack;
        const y2 = b.y + uy * extBack;
        this.skewerLayer.lineStyle(9.5, 0x4d2710, 0.96);
        this.skewerLayer.moveTo(x1, y1);
        this.skewerLayer.lineTo(x2, y2);
        this.skewerLayer.lineStyle(5, 0xf5d489, 1);
        this.skewerLayer.moveTo(x1, y1);
        this.skewerLayer.lineTo(x2, y2);

        // 手柄端暖红糖葫芦丝带小结（露出食材外缘，玩家扫一眼即识双拼串）
        const handleKnotX = b.x + ux * (extBack - 12);
        const handleKnotY = b.y + uy * (extBack - 12);
        this.skewerLayer.lineStyle(2.5, 0x5c1a12, 0.96);
        this.skewerLayer.beginFill(0xe84a3c, 1);
        this.skewerLayer.drawCircle(handleKnotX, handleKnotY, 7.5);
        this.skewerLayer.endFill();

        const mx = (a.x + b.x) * 0.5;
        const my = (a.y + b.y) * 0.5;
        this.skewerLayer.lineStyle(2.5, 0x5c3419, 0.95);
        this.skewerLayer.beginFill(0xffd25a, 1);
        this.skewerLayer.drawCircle(mx, my, 8.5);
        this.skewerLayer.endFill();
      }
    }

    // 3. 川渝九宫格「红油翻滚」：定时冒泡并助推底层好菜上浮
    if (stage?.enableSimmerBubble && country?.flavorMechanic === 'simmer_bubble') {
      this.simmerTimerSec += dt;
      if (this.simmerTimerSec >= 4.4) {
        this.simmerTimerSec = 0;
        const deep = fruits.filter(
          (f) => f.phase === 'bowl' && !f.picked && !f.hiddenReserve && f.soupDepth < 0.55,
        );
        for (let k = 0; k < Math.min(3, deep.length); k += 1) {
          const pick = deep[Math.floor(Math.random() * deep.length)]!;
          pick.targetSoupDepth = Math.min(0.95, pick.soupDepth + 0.36);
          pick.soupDepth = Math.min(0.92, pick.soupDepth + 0.22);
          this.spawnSimmerBubble(pick.x, pick.y, 26 + Math.random() * 14);
        }
        // 额外随机 2 个红油咕嘟泡
        for (let k = 0; k < 2; k += 1) {
          const rx = bowlCenter.x + (Math.random() - 0.5) * hx * 1.3;
          const ry = bowlCenter.y + (Math.random() - 0.5) * hy * 1.3;
          this.spawnSimmerBubble(rx, ry, 18 + Math.random() * 12);
        }
      }
    }

    for (let i = this.bubbles.length - 1; i >= 0; i -= 1) {
      const b = this.bubbles[i]!;
      b.elapsed += dt;
      const t = Math.min(1, b.elapsed / b.duration);
      const ease = 1 - Math.pow(1 - t, 2);
      const rad = 6 + (b.maxRadius - 6) * ease;
      b.gfx.clear();
      b.gfx.lineStyle(2.5, 0xffe6a8, Math.max(0, 0.72 * (1 - t)));
      b.gfx.beginFill(0xffb870, Math.max(0, 0.22 * (1 - t)));
      b.gfx.drawCircle(0, 0, rad);
      b.gfx.endFill();
      if (t >= 1) {
        b.gfx.parent?.removeChild(b.gfx);
        b.gfx.destroy();
        this.bubbles.splice(i, 1);
      }
    }
    void Game;
  }

  private spawnSimmerBubble(x: number, y: number, maxRadius: number): void {
    const gfx = new PIXI.Graphics();
    gfx.position.set(x, y);
    this.bubbleLayer.addChild(gfx);
    this.bubbles.push({
      gfx,
      elapsed: 0,
      duration: 0.75 + Math.random() * 0.35,
      maxRadius,
    });
  }
}
