import * as PIXI from 'pixi.js';
import { WORLD_FOOD_PROP_BOARDING_PASS } from '@/config/worldFoodTour';
import { AudioManager } from '@/core/AudioManager';
import { recordDailyAdMilestoneView } from '@/game/DailyAdMilestoneState';
import {
  buyWorldTicketWithCoins,
  getWorldTicketSummary,
  grantWorldTicketByRewardedAd,
} from '@/game/WorldFoodTourState';
import { getCoinBalance } from '@/game/Wallet';
import { showGameplayRewardedAd } from '@/utils/rewardedAd';
import {
  createCompactStorybookBoardShell,
  createStorybookCtaPill,
  createStorybookVideoIcon,
  getStorybookModalV2Tex,
} from '@/utils/storybookModalBoards';
import { createSoftWarmAuraSprite, STORYBOOK_FONT_FAMILY } from '@/utils/storybookUiKit';
import { TextureCache } from '@/utils/TextureCache';

export interface WorldTicketRefillOptions {
  readonly promptReason?: string;
  readonly onTicketGained?: (newTotal: number) => void;
  readonly onGoMainBowl?: () => void;
  readonly onClose?: () => void;
  readonly onToast?: (msg: string) => void;
}

/**
 * 「补充环球机票」统一手绘绘本弹窗（复用 compactBoard + questStrip + 手绘果冻胶囊按钮，零生硬绘制框）：
 * 1. 看激励视频领 1 张机票（每日限 2 次）
 * 2. 主线/副玩法每通关 3 局自动送 1 张（每日限 2 张）
 * 3. 花 80 金币购 1 张加急机票（每日限 1 张）
 */
export class WorldTicketRefillOverlay extends PIXI.Container {
  private readonly contentRoot = new PIXI.Container();
  private activeOpts: WorldTicketRefillOptions | null = null;
  private adBusy = false;

  constructor() {
    super();
    this.visible = false;
    this.eventMode = 'static';
    this.addChild(this.contentRoot);
  }

  open(opts: WorldTicketRefillOptions): void {
    this.activeOpts = opts;
    this.adBusy = false;
    this.rebuildContent();
    this.visible = true;
    if (this.parent) {
      this.parent.setChildIndex(this, this.parent.children.length - 1);
    }
  }

  close(): void {
    this.visible = false;
    this.activeOpts = null;
    this.contentRoot.removeChildren();
  }

  private rebuildContent(): void {
    this.contentRoot.removeChildren();
    const opts = this.activeOpts;
    if (!opts) return;

    const summary = getWorldTicketSummary();
    const handleClose = () => {
      AudioManager.playButtonSound();
      const cb = opts.onClose;
      this.close();
      cb?.();
    };

    const shell = createCompactStorybookBoardShell('补充环球机票', handleClose, true, true);
    this.contentRoot.addChild(shell.root);

    const body = shell.stage;
    const innerW = 486;

    // 1. 顶部机票主视觉 + 剩余张数 + 清晰规则一句话（与上方木匾留足 16px 呼吸间距）
    const heroY = -152;
    const aura = createSoftWarmAuraSprite(136, 0xffe28a, 0.52);
    aura.position.set(-148, heroY);
    body.addChild(aura);

    const ticketTex = TextureCache.get('wf_prop_boarding_pass') ?? TextureCache.get(WORLD_FOOD_PROP_BOARDING_PASS);
    if (ticketTex && ticketTex.width > 4) {
      const sp = new PIXI.Sprite(ticketTex);
      sp.anchor.set(0.5);
      sp.scale.set(82 / Math.max(ticketTex.width, ticketTex.height));
      sp.position.set(-148, heroY);
      body.addChild(sp);
    }

    const countText = new PIXI.Text(`当前机票：${summary.totalTickets} 张`, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 28,
      fill: 0x5c2b10,
      fontWeight: '900',
    });
    countText.anchor.set(0, 0.5);
    countText.resolution = 2;
    countText.position.set(-92, heroY - 14);
    body.addChild(countText);

    const ruleStr = opts.promptReason || `每日 0 点刷新 ${summary.dailyFreeMax} 张免费票 · 失败复活不扣票`;
    const ruleText = new PIXI.Text(ruleStr, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 16,
      fill: 0x8b5830,
      fontWeight: '800',
    });
    ruleText.anchor.set(0, 0.5);
    ruleText.resolution = 2;
    if (ruleText.width > 330) ruleText.scale.set(330 / ruleText.width);
    ruleText.position.set(-92, heroY + 20);
    body.addChild(ruleText);

    const stripTex = getStorybookModalV2Tex('questStrip');
    const rowH = 84;
    const rowGap = 12;
    const startY = -46;

    const addStripRow = (
      idx: number,
      title: string,
      sub: string,
      buildRight: (row: PIXI.Container) => void,
      tintHex?: number,
    ): void => {
      const row = new PIXI.Container();
      row.position.set(0, startY + idx * (rowH + rowGap));
      if (stripTex) {
        const bg = new PIXI.Sprite(stripTex);
        bg.anchor.set(0.5);
        bg.width = innerW;
        bg.height = rowH;
        if (tintHex) bg.tint = tintHex;
        row.addChild(bg);
      }

      const t1 = new PIXI.Text(title, {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 21,
        fill: 0x572a10,
        fontWeight: '900',
      });
      t1.anchor.set(0, 0.5);
      t1.resolution = 2;
      t1.position.set(-innerW / 2 + 24, -14);
      row.addChild(t1);

      const t2 = new PIXI.Text(sub, {
        fontFamily: STORYBOOK_FONT_FAMILY,
        fontSize: 15.5,
        fill: 0x8a5b32,
        fontWeight: '800',
      });
      t2.anchor.set(0, 0.5);
      t2.resolution = 2;
      if (t2.width > innerW - 196) t2.scale.set((innerW - 196) / t2.width);
      t2.position.set(-innerW / 2 + 24, 18);
      row.addChild(t2);

      buildRight(row);
      body.addChild(row);
    };

    // Row 0: 看视频领机票 ×1（每日 2 次）
    addStripRow(
      0,
      '看视频领机票 ×1',
      `立即起飞 · 今日剩余 ${summary.adRemaining}/${summary.adCap} 次`,
      (row) => {
        if (summary.adRemaining > 0) {
          const btn = createStorybookCtaPill(
            '领 1 张',
            136,
            52,
            'orange',
            () => {
              if (this.adBusy) return;
              this.adBusy = true;
              AudioManager.playButtonSound();
              void showGameplayRewardedAd({
                scene: 'world_food_ticket_refill',
              }).then((res) => {
                this.adBusy = false;
                if (res !== 'completed' && res !== 'unavailable') {
                  opts.onToast?.(res === 'skipped' ? '看完视频即可领 1 张环球机票' : '视频暂不可用，请稍后再试');
                  return;
                }
                if (res === 'unavailable') {
                  recordDailyAdMilestoneView();
                }
                const grant = grantWorldTicketByRewardedAd();
                if (grant.ok) {
                  AudioManager.playBadgeUnlockSound();
                  opts.onToast?.(`补领成功！当前机票 ${grant.remaining} 张`);
                  this.rebuildContent();
                  opts.onTicketGained?.(grant.remaining);
                }
              });
            },
            { fontSize: 18, leftIcon: createStorybookVideoIcon(0.72) },
          );
          btn.position.set(innerW / 2 - 84, 0);
          row.addChild(btn);
        } else {
          const done = new PIXI.Text('今日已领完', {
            fontFamily: STORYBOOK_FONT_FAMILY,
            fontSize: 16,
            fill: 0x9b846d,
            fontWeight: '900',
          });
          done.anchor.set(0.5);
          done.resolution = 2;
          done.position.set(innerW / 2 - 76, 0);
          row.addChild(done);
        }
      },
      summary.adRemaining > 0 ? 0xfff5d6 : undefined,
    );

    // Row 1: 主线/副玩法每通关 3 局送 1 张（每日限 2 张）
    const crossCapped = summary.dailyCrossModeEarned >= summary.dailyCrossModeCap;
    addStripRow(
      1,
      '闯关赚免费机票 ×1',
      crossCapped
        ? `今日跨玩法赠票已满（${summary.dailyCrossModeEarned}/${summary.dailyCrossModeCap}）`
        : `主线/副玩法每通 3 局送 1 张 · 进度 ${summary.clearsInCurrentCycle}/${summary.clearsPerTicket}`,
      (row) => {
        if (!crossCapped && opts.onGoMainBowl) {
          const btn = createStorybookCtaPill(
            '去闯关',
            128,
            52,
            'blue',
            () => {
              AudioManager.playButtonSound();
              const go = opts.onGoMainBowl;
              this.close();
              go?.();
            },
            { fontSize: 18 },
          );
          btn.position.set(innerW / 2 - 80, 0);
          row.addChild(btn);
        } else {
          const done = new PIXI.Text(crossCapped ? '今日已满' : `${summary.clearsInCurrentCycle}/${summary.clearsPerTicket}`, {
            fontFamily: STORYBOOK_FONT_FAMILY,
            fontSize: 16,
            fill: crossCapped ? 0x4b8736 : 0x8b5830,
            fontWeight: '900',
          });
          done.anchor.set(0.5);
          done.resolution = 2;
          done.position.set(innerW / 2 - 76, 0);
          row.addChild(done);
        }
      },
    );

    // Row 2: 80 金币买加急机票 ×1（每日限购 1 张）
    const coins = getCoinBalance();
    addStripRow(
      2,
      '加急机票 ×1',
      summary.coinRemaining > 0
        ? `每日限购 ${summary.coinCap} 张 · 当前金币 ${coins}`
        : `今日加急机票已购（${summary.coinBoughtToday}/${summary.coinCap}）`,
      (row) => {
        if (summary.coinRemaining > 0) {
          const canAfford = coins >= summary.coinPrice;
          const btn = createStorybookCtaPill(
            `${summary.coinPrice}金币`,
            128,
            52,
            canAfford ? 'green' : 'stone',
            () => {
              AudioManager.playButtonSound();
              const buy = buyWorldTicketWithCoins();
              if (!buy.ok) {
                opts.onToast?.(
                  buy.reason === 'insufficient_coins'
                    ? `金币不足 ${summary.coinPrice}，可先看视频或去主线赚票`
                    : '今日加急机票已购完',
                );
                return;
              }
              AudioManager.playBadgeUnlockSound();
              opts.onToast?.(`购买成功！当前机票 ${buy.remaining} 张`);
              this.rebuildContent();
              opts.onTicketGained?.(buy.remaining);
            },
            { fontSize: 18 },
          );
          btn.position.set(innerW / 2 - 80, 0);
          row.addChild(btn);
        } else {
          const done = new PIXI.Text('今日已购', {
            fontFamily: STORYBOOK_FONT_FAMILY,
            fontSize: 16,
            fill: 0x9b846d,
            fontWeight: '900',
          });
          done.anchor.set(0.5);
          done.resolution = 2;
          done.position.set(innerW / 2 - 76, 0);
          row.addChild(done);
        }
      },
    );

    // 底部轻提示：失败复活不扣票，降低心理焦虑
    const foot = new PIXI.Text('✦ 进局消耗 1 张机票，局内看视频复活续关不再扣票', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 15.5,
      fill: 0x9c6028,
      fontWeight: '800',
    });
    foot.anchor.set(0.5);
    foot.resolution = 2;
    foot.position.set(0, 212);
    body.addChild(foot);
  }
}
