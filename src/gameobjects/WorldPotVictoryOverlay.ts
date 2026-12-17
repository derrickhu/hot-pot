import * as PIXI from 'pixi.js';
import {
  getWorldCountryDef,
  WORLD_FOOD_PROP_WAX_SEAL,
  type WorldCountryId,
} from '@/config/worldFoodTour';
import { AudioManager } from '@/core/AudioManager';
import { Game } from '@/core/Game';
import {
  getWorldTicketSummary,
  isCountryUnlocked,
  type WorldStageClearResult,
} from '@/game/WorldFoodTourState';
import { COIN_ICON_TEXTURE_KEY } from '@/gameobjects/CoinBar';
import {
  createStorybookCtaPill,
  createStorybookVideoIcon,
  getStorybookModalV2Tex,
} from '@/utils/storybookModalBoards';
import { createCelebrationResultShell } from '@/utils/storybookResultKits';
import { STORYBOOK_FONT_FAMILY } from '@/utils/storybookUiKit';
import { TextureCache } from '@/utils/TextureCache';

export interface WorldPotVictoryOptions {
  readonly result: WorldStageClearResult;
  readonly doubleOffer?: {
    readonly totalCoinsDisplay: number;
    readonly onWatchDouble: () => Promise<boolean>;
  };
  readonly adMilestoneHint?: string | null;
  readonly onNext: () => void;
  readonly onBackMap: () => void;
  readonly onSharePassport?: () => void;
}

export class WorldPotVictoryOverlay extends PIXI.Container {
  private readonly contentRoot = new PIXI.Container();
  private doubleBusy = false;

  constructor() {
    super();
    this.visible = false;
    this.eventMode = 'static';
    this.addChild(this.contentRoot);
  }

  show(opts: WorldPotVictoryOptions): void {
    this.contentRoot.removeChildren();
    this.doubleBusy = false;

    const country = getWorldCountryDef(opts.result.countryId);
    const stageDef = country.stages[opts.result.stageNumber - 1]!;
    const isStamped = opts.result.newlyStamped;
    const hasDouble = Boolean(opts.doubleOffer);

    const shell = createCelebrationResultShell({
      titleText: isStamped ? `${country.shortBadge}盖章!` : `第${opts.result.stageNumber}关通关!`,
      ribbonText: isStamped
        ? `✦ ${country.stampTitle} · 护照已盖章 ✦`
        : `✦ ${country.name} · ${stageDef.title} ✦`,
      tallBoard: isStamped || hasDouble,
      showStars: true,
      celebrateBurst: true,
      showMascot: true,
    });
    this.contentRoot.addChild(shell.root);

    const body = shell.contentLayer;
    const innerW = Math.round(shell.panelW * 0.78);
    const useTall = isStamped || hasDouble;
    const heroY = Math.round(shell.panelH * (useTall ? -0.11 : -0.08));

    // 1. 国家地标发光展台 + 通关第 3 关时的火漆邮戳弹落动画
    const pinWrap = new PIXI.Container();
    const pinTex = TextureCache.get(`wf_pin_${country.id}`) ?? TextureCache.get(country.pinAsset);
    if (pinTex && pinTex.width > 4) {
      const pinSp = new PIXI.Sprite(pinTex);
      pinSp.anchor.set(0.5);
      const maxDim = isStamped ? 112 : 104;
      pinSp.scale.set(maxDim / Math.max(pinTex.width, pinTex.height));
      pinWrap.addChild(pinSp);
    }

    const spotlight = shell.addSpotlightStage(pinWrap, isStamped ? 64 : 58, heroY, {
      showNewBadge: isStamped,
      tintHex: 0xffdf72,
    });

    const sealTex = TextureCache.get('wf_prop_wax_seal') ?? TextureCache.get(WORLD_FOOD_PROP_WAX_SEAL);
    if (isStamped && sealTex && sealTex.width > 4) {
      const sealSp = new PIXI.Sprite(sealTex);
      sealSp.anchor.set(0.5);
      const sc = 82 / Math.max(sealTex.width, sealTex.height);
      sealSp.scale.set(sc * 1.42);
      sealSp.rotation = -0.18;
      sealSp.position.set(58, 36);
      spotlight.addChild(sealSp);

      let t = 0;
      const anim = () => {
        if (!this.visible || sealSp.destroyed) {
          Game.ticker.remove(anim);
          return;
        }
        t = Math.min(1, t + Game.ticker.deltaMS / 260);
        const k = 1 - Math.pow(1 - t, 3);
        sealSp.scale.set(sc * (1.42 - 0.42 * k));
        if (t >= 1) Game.ticker.remove(anim);
      };
      Game.ticker.add(anim);
    }

    // 2. 邮戳金句 / 下站航线解锁提示
    const quoteStr = isStamped
      ? (opts.result.newlyUnlockedCountryId
          ? `解锁新航线：${getWorldCountryDef(opts.result.newlyUnlockedCountryId).name}！`
          : country.stampQuote)
      : `${country.potTitle} · 进度 ${opts.result.stageNumber} / 3 关`;
    const quoteText = new PIXI.Text(quoteStr, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: isStamped ? 21 : 19,
      fill: isStamped ? 0xb8381d : 0x7b4c26,
      fontWeight: '900',
    });
    quoteText.anchor.set(0.5);
    quoteText.resolution = 2;
    if (quoteText.width > innerW - 12) quoteText.scale.set((innerW - 12) / quoteText.width);
    quoteText.position.set(0, heroY + (isStamped ? 88 : 80));
    body.addChild(quoteText);

    // 3. 赏金羊皮条带（复用手绘 questStrip，带金币图标，零生硬矩形框）
    const rewardY = quoteText.y + 52;
    const stripW = Math.min(innerW - 8, 430);
    const stripTex = getStorybookModalV2Tex('questStrip');
    if (stripTex) {
      const stripSp = new PIXI.Sprite(stripTex);
      stripSp.anchor.set(0.5);
      stripSp.width = stripW;
      stripSp.height = 58;
      stripSp.position.set(0, rewardY);
      body.addChild(stripSp);
    }

    const rewardRow = new PIXI.Container();
    rewardRow.position.set(0, rewardY);
    const coinTex = TextureCache.get(COIN_ICON_TEXTURE_KEY);
    if (coinTex && coinTex.width > 4) {
      const cSp = new PIXI.Sprite(coinTex);
      cSp.anchor.set(0.5);
      cSp.scale.set(30 / Math.max(coinTex.width, coinTex.height));
      cSp.position.set(-124, 0);
      rewardRow.addChild(cSp);
    }
    const rewardParts = [`+${opts.result.coinsGranted}`];
    if (opts.result.starTokensGranted > 0) {
      rewardParts.push(`果徽 +${opts.result.starTokensGranted}`);
    }
    const rewardLabel = new PIXI.Text(
      `${opts.result.isFirstClear ? '首通赏金' : '通关赏金'}  ${rewardParts.join(' · ')}`,
      {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 22,
        fill: 0x6b3a17,
        fontWeight: '900',
      },
    );
    rewardLabel.anchor.set(0.5);
    rewardLabel.resolution = 2;
    rewardLabel.position.set(coinTex && coinTex.width > 4 ? 14 : 0, 0);
    if (rewardLabel.width > stripW - 58) {
      rewardLabel.scale.set((stripW - 58) / rewardLabel.width);
    }
    rewardRow.addChild(rewardLabel);
    body.addChild(rewardRow);

    // 4. 底部行动按钮区（严格落在木板暖奶白内区，零压木框）
    const bottomRowY = Math.round(shell.panelH * (useTall ? 0.285 : 0.29));
    if (opts.doubleOffer) {
      const dblY = bottomRowY - 84;
      const dblBtn = createStorybookCtaPill(
        `双倍领取 +${opts.doubleOffer.totalCoinsDisplay}金币`,
        Math.min(innerW - 8, 430),
        62,
        'orange',
        () => {
          if (this.doubleBusy) return;
          this.doubleBusy = true;
          AudioManager.playButtonSound();
          void opts.doubleOffer!.onWatchDouble().then((ok) => {
            if (ok) {
              dblBtn.alpha = 0.52;
              dblBtn.eventMode = 'none';
              rewardLabel.text = `已双倍入账  +${opts.doubleOffer!.totalCoinsDisplay}${
                opts.result.starTokensGranted > 0 ? ` · 果徽+${opts.result.starTokensGranted}` : ''
              }`;
            } else {
              this.doubleBusy = false;
            }
          });
        },
        { fontSize: 21, leftIcon: createStorybookVideoIcon(0.8) },
      );
      dblBtn.position.set(0, dblY);
      body.addChild(dblBtn);

      if (opts.adMilestoneHint) {
        const hint = new PIXI.Text(`✦ ${opts.adMilestoneHint}`, {
          fontFamily: STORYBOOK_FONT_FAMILY,
          fontSize: 15,
          fill: 0x9c5e27,
          fontWeight: '800',
        });
        hint.anchor.set(0.5);
        hint.resolution = 2;
        hint.position.set(0, dblY + 40);
        body.addChild(hint);
      }
    }

    const rowSpanW = Math.min(innerW - 6, 434);
    const gap = 14;
    const leftW = Math.round(rowSpanW * 0.42);
    const rightW = rowSpanW - gap - leftW;

    const backBtn = createStorybookCtaPill(
      '世界地图',
      leftW,
      58,
      'cream',
      () => {
        AudioManager.playButtonSound();
        this.hide();
        opts.onBackMap();
      },
      { fontSize: 20 },
    );
    backBtn.position.set(-rowSpanW / 2 + leftW / 2, bottomRowY);
    body.addChild(backBtn);

    const nextTargetUnlocked = isCountryUnlocked(country.id);
    let nextLabel = nextTargetUnlocked ? '下一关 ▸' : '返回地图 ▸';
    if (nextTargetUnlocked && opts.result.stageNumber >= 3) {
      if (opts.result.newlyUnlockedCountryId) {
        const nextC = getWorldCountryDef(opts.result.newlyUnlockedCountryId);
        nextLabel = `飞往${nextC.shortBadge} ▸`;
      } else {
        nextLabel = '再品一锅 ▸';
      }
    }
    const nextBtn = createStorybookCtaPill(
      nextLabel,
      rightW,
      58,
      'green',
      () => {
        AudioManager.playButtonSound();
        this.hide();
        opts.onNext();
      },
      { fontSize: 21 },
    );
    nextBtn.position.set(rowSpanW / 2 - rightW / 2, bottomRowY);
    body.addChild(nextBtn);

    if (isStamped && opts.onSharePassport) {
      const shareText = new PIXI.Text('晒出我的美食护照 ›', {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 17,
        fill: 0x7d4c26,
        fontWeight: '900',
      });
      shareText.anchor.set(0.5);
      shareText.resolution = 2;
      shareText.position.set(0, bottomRowY + 48);
      shareText.eventMode = 'static';
      shareText.cursor = 'pointer';
      shareText.on('pointertap', () => {
        AudioManager.playButtonSound();
        opts.onSharePassport?.();
      });
      body.addChild(shareText);
    } else if (nextTargetUnlocked) {
      const tickets = getWorldTicketSummary();
      const ticketHint = new PIXI.Text(`✦ 剩余环球机票：${tickets.totalTickets} 张`, {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 15.5,
        fill: 0x8a5b32,
        fontWeight: '800',
      });
      ticketHint.anchor.set(0.5);
      ticketHint.resolution = 2;
      ticketHint.position.set(0, bottomRowY + 46);
      body.addChild(ticketHint);
    }

    this.visible = true;
    if (this.parent) {
      this.parent.setChildIndex(this, this.parent.children.length - 1);
    }
  }

  hide(): void {
    this.visible = false;
    this.contentRoot.removeChildren();
  }
}

export function getNextWorldPotSessionTarget(
  countryId: WorldCountryId,
  stageNumber: 1 | 2 | 3,
  newlyUnlockedCountryId: WorldCountryId | null,
): { countryId: WorldCountryId; stageNumber: 1 | 2 | 3 } {
  if (stageNumber < 3) {
    return { countryId, stageNumber: (stageNumber + 1) as 2 | 3 };
  }
  if (newlyUnlockedCountryId) {
    return { countryId: newlyUnlockedCountryId, stageNumber: 1 };
  }
  return { countryId, stageNumber: 3 };
}
