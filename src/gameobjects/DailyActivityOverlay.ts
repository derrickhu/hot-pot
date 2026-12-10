import * as PIXI from 'pixi.js';
import { AudioManager } from '@/core/AudioManager';
import { Game } from '@/core/Game';
import {
  claimDailyAllClearChest,
  claimDailyQuest,
  claimTodayCheckIn,
  getDailyActivitySummary,
  type CheckInDayView,
  type DailyActivityRewardItem,
  type DailyQuestId,
  type DailyQuestJumpTarget,
  type DailyQuestView,
} from '@/game/DailyActivityState';
import { createCoinIcon } from '@/gameobjects/CoinBar';
import { createRewardIconNode } from '@/utils/gachaRewardIcons';
import {
  attachStorybookPressScale,
  createStorybookButton,
  createStorybookCloseButton,
  createStorybookNineSlice,
  getStorybookTexture,
  preloadStorybookUiKit,
  STORYBOOK_FONT_FAMILY,
} from '@/utils/storybookUiKit';

export interface DailyActivityOverlayCallbacks {
  readonly onRewardClaimed?: (coinsGranted: number, summaryLabel: string) => void;
  readonly onJumpToMode?: (target: DailyQuestJumpTarget) => void;
}

const FONT_FAMILY = STORYBOOK_FONT_FAMILY;

export class DailyActivityOverlay extends PIXI.Container {
  private readonly dimBg = new PIXI.Graphics();
  private readonly cardRoot = new PIXI.Container();
  private readonly contentLayer = new PIXI.Container();
  private readonly toastLayer = new PIXI.Container();
  private readonly callbacks: DailyActivityOverlayCallbacks;

  private screenW: number;
  private screenH: number;
  private popTicker: (() => void) | null = null;
  private toastTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(screenW: number, screenH: number, callbacks: DailyActivityOverlayCallbacks = {}) {
    super();
    this.screenW = screenW;
    this.screenH = screenH;
    this.callbacks = callbacks;
    this.visible = false;
    this.zIndex = 19950;
    this.eventMode = 'static';

    this.dimBg.eventMode = 'static';
    this.dimBg.on('pointertap', (e) => {
      e.stopPropagation();
      AudioManager.playButtonSound();
      this.close();
    });
    this.addChild(this.dimBg);

    this.cardRoot.eventMode = 'static';
    this.cardRoot.on('pointertap', (e) => {
      e.stopPropagation();
    });
    this.addChild(this.cardRoot);
    this.cardRoot.addChild(this.contentLayer);
    this.addChild(this.toastLayer);
  }

  open(): void {
    this.screenW = Game.logicWidth;
    this.screenH = Game.logicHeight;
    this.visible = true;
    this.renderModal();
    this.playPopIn();
    void preloadStorybookUiKit().then(() => {
      if (this.visible) {
        this.renderModal();
      }
    });
  }

  close(): void {
    this.stopPopIn();
    this.clearToast();
    this.visible = false;
  }

  refreshIcons(): void {
    if (this.visible) {
      this.renderModal();
    }
  }

  private playPopIn(): void {
    this.stopPopIn();
    this.cardRoot.scale.set(0.88);
    this.dimBg.alpha = 0;
    let elapsed = 0;
    const duration = 0.22;
    const tick = (): void => {
      elapsed += Game.ticker.deltaMS / 1000;
      const t = Math.min(1, elapsed / duration);
      const easeOutBack = 1 + 1.8 * Math.pow(t - 1, 3) + 0.8 * Math.pow(t - 1, 2);
      this.cardRoot.scale.set(easeOutBack);
      this.dimBg.alpha = t;
      if (t >= 1) {
        this.stopPopIn();
      }
    };
    this.popTicker = tick;
    Game.ticker.add(tick);
  }

  private stopPopIn(): void {
    if (this.popTicker) {
      Game.ticker.remove(this.popTicker);
      this.popTicker = null;
    }
    this.cardRoot.scale.set(1);
    this.dimBg.alpha = 1;
  }

  private destroyChildren(target: PIXI.Container): void {
    const list = target.removeChildren();
    for (const c of list) {
      if (!c.destroyed) {
        c.destroy({ children: true });
      }
    }
  }

  private showToast(text: string): void {
    this.clearToast();
    const wrap = new PIXI.Container();
    wrap.position.set(this.screenW / 2, Math.max(120, this.cardRoot.y - 432));

    const label = new PIXI.Text(text, {
      fontFamily: FONT_FAMILY,
      fontSize: 22,
      fill: 0xfff8df,
      fontWeight: '900',
      stroke: 0x522d18,
      strokeThickness: 5,
      lineJoin: 'round',
    });
    label.anchor.set(0.5);
    label.resolution = 2;

    const w = Math.max(296, Math.ceil(label.width + 52));
    const h = 52;
    const bg = new PIXI.Graphics();
    bg.beginFill(0x522d18, 0.94);
    bg.lineStyle(3.5, 0xffe296, 1);
    bg.drawRoundedRect(-w / 2, -h / 2, w, h, 26);
    bg.endFill();

    wrap.addChild(bg, label);
    this.toastLayer.addChild(wrap);
    this.toastTimer = setTimeout(() => {
      this.clearToast();
    }, 1800);
  }

  private clearToast(): void {
    if (this.toastTimer) {
      clearTimeout(this.toastTimer);
      this.toastTimer = null;
    }
    this.destroyChildren(this.toastLayer);
  }

  private renderModal(): void {
    const W = this.screenW;
    const H = this.screenH;

    this.dimBg.clear();
    this.dimBg.beginFill(0x28160b, 0.56);
    this.dimBg.drawRect(0, 0, W, H);
    this.dimBg.endFill();

    this.destroyChildren(this.contentLayer);

    const summary = getDailyActivitySummary();
    const cardW = Math.min(646, W - 40);
    const innerW = cardW - 64;

    // 精准包裹全部区块内容，彻底消灭底部空余白板！
    const gapX = 12;
    const gapY = 10;
    const cellW = Math.floor((innerW - gapX * 2) / 3);
    const cellH = 122;
    const day7H = 98;
    const allClearH = 60;
    const questRowH = 96;
    const questGap = 10;
    const questCount = summary.quests.length;

    const topPad = 56;
    const sec1HeaderH = 38;
    const gridH = cellH * 2 + gapY;
    const questsTotalH = questCount * questRowH + Math.max(0, questCount - 1) * questGap;
    const bottomPad = 30;
    const idealCardH = topPad + sec1HeaderH + gridH + 12 + day7H + 16 + allClearH + 12 + questsTotalH + bottomPad;
    const maxCardH = H - Math.max(120, Game.safeTop + 72);
    const cardH = Math.min(idealCardH, maxCardH);
    const layoutScale = cardH < idealCardH ? cardH / idealCardH : 1;

    this.cardRoot.position.set(Math.round(W / 2), Math.round(H / 2 + 12));

    // 1. 暖木手绘粗墨线外框 + 水彩手账底纸（与游戏圈福利 1:1 同源画风）
    const frame = createStorybookNineSlice(
      'panelWoodFrame',
      cardW,
      cardH,
      { left: 64, top: 64, right: 64, bottom: 64 },
      { fill: 0xfff7e6, stroke: 0x522d18, radius: 34, strokeWidth: 6 },
    );
    this.contentLayer.addChild(frame);

    // 2. 顶部手绘木质招牌匾额（替代廉价橙色高亮胶囊）
    const plaqueW = Math.min(426, cardW - 110);
    const plaqueH = 82;
    const plaqueY = -cardH / 2 + 6;
    const plaque = createStorybookNineSlice(
      'titlePlaque',
      plaqueW,
      plaqueH,
      { left: 64, top: 24, right: 64, bottom: 24 },
      { fill: 0xfff5db, stroke: 0x522d18, radius: 26, strokeWidth: 6 },
    );
    plaque.position.set(0, plaqueY);
    this.contentLayer.addChild(plaque);

    const titleText = new PIXI.Text('每日签到 · 营业目标', {
      fontFamily: FONT_FAMILY,
      fontSize: 30,
      fill: 0xffe45c,
      fontWeight: '900',
      stroke: 0x592c14,
      strokeThickness: 6.5,
      lineJoin: 'round',
    });
    titleText.anchor.set(0.5);
    titleText.resolution = 2;
    titleText.position.set(0, plaqueY - 1);
    this.contentLayer.addChild(titleText);

    // 3. 右上角手绘珊瑚红陶瓷关闭钮（与游戏圈福利红叉同款）
    const closeBtn = createStorybookCloseButton(58, () => {
      AudioManager.playButtonSound();
      this.close();
    });
    closeBtn.position.set(cardW / 2 - 14, -cardH / 2 + 12);
    this.contentLayer.addChild(closeBtn);

    // 内容流容器（超矮屏时自动微缩不裁切）
    const body = new PIXI.Container();
    body.scale.set(layoutScale);
    body.position.set(0, -cardH / 2 + topPad * layoutScale);
    this.contentLayer.addChild(body);

    let cursorY = 0;

    // ================== 区块 1：七日循环打卡 ==================
    const sec1Title = this.createSectionHeader('七日打卡礼', '断签不重置 · 满7天享大奖', innerW);
    sec1Title.position.set(0, cursorY);
    body.addChild(sec1Title);
    cursorY += sec1HeaderH;

    for (let i = 0; i < 6; i += 1) {
      const dayView = summary.checkInDays[i]!;
      const col = i % 3;
      const row = Math.floor(i / 3);
      const card = this.createCheckInSmallCard(dayView, cellW, cellH);
      const x = -innerW / 2 + col * (cellW + gapX) + cellW / 2;
      const y = cursorY + row * (cellH + gapY) + cellH / 2;
      card.position.set(x, y);
      body.addChild(card);
    }
    cursorY += gridH + 12;

    // 第 7 天通栏手绘金蜜大奖横幅
    const day7View = summary.checkInDays[6]!;
    const day7Card = this.createCheckInDay7Banner(day7View, innerW, day7H);
    day7Card.position.set(0, cursorY + day7H / 2);
    body.addChild(day7Card);
    cursorY += day7H + 16;

    // ================== 区块 2：今日目标 + 手绘全勤宝箱 ==================
    const sec2Header = this.createAllClearQuestBar(
      innerW,
      allClearH,
      summary.completedQuestCount,
      summary.totalQuestCount,
      summary.allClearChestClaimable,
      summary.allClearChestClaimed,
      summary.allClearChestLabel,
    );
    sec2Header.position.set(0, cursorY + allClearH / 2);
    body.addChild(sec2Header);
    cursorY += allClearH + 12;

    summary.quests.forEach((quest, idx) => {
      const row = this.createQuestRow(quest, innerW, questRowH);
      row.position.set(0, cursorY + idx * (questRowH + questGap) + questRowH / 2);
      body.addChild(row);
    });
  }

  private createSectionHeader(title: string, subtitle: string, width: number): PIXI.Container {
    const root = new PIXI.Container();

    // 手账风格暖木圆点装饰 + 分隔虚线感底线
    const deco = new PIXI.Graphics();
    deco.beginFill(0xf0852e, 1);
    deco.lineStyle(2.5, 0x522d18, 1);
    deco.drawCircle(-width / 2 + 10, 15, 6);
    deco.endFill();
    root.addChild(deco);

    const t = new PIXI.Text(title, {
      fontFamily: FONT_FAMILY,
      fontSize: 23,
      fill: 0x5a2f15,
      fontWeight: '900',
    });
    t.anchor.set(0, 0.5);
    t.resolution = 2;
    t.position.set(-width / 2 + 24, 15);
    root.addChild(t);

    const sub = new PIXI.Text(subtitle, {
      fontFamily: FONT_FAMILY,
      fontSize: 15,
      fill: 0x99653a,
      fontWeight: '800',
    });
    sub.anchor.set(1, 0.5);
    sub.resolution = 2;
    sub.position.set(width / 2 - 4, 16);
    root.addChild(sub);
    return root;
  }

  private createRewardPreviewIcon(item: DailyActivityRewardItem, size: number): PIXI.Container {
    return createRewardIconNode(item, size, () => createCoinIcon(Math.round(size * 0.48)));
  }

  private createCheckInSmallCard(dayView: CheckInDayView, w: number, h: number): PIXI.Container {
    const root = new PIXI.Container();
    const isClaimable = dayView.status === 'claimable';
    const isClaimed = dayView.status === 'claimed';

    // 手绘 9-Slice 粗墨线打卡小卡
    const cardBg = createStorybookNineSlice(
      isClaimable ? 'cardHighlight' : isClaimed ? 'cardClaimed' : 'cardParchment',
      w,
      h,
      { left: 28, top: 28, right: 28, bottom: 28 },
      {
        fill: isClaimable ? 0xffefc2 : isClaimed ? 0xefe4cd : 0xfffcf4,
        stroke: isClaimable ? 0xc75d16 : 0x7a4a24,
        radius: 18,
      },
    );
    root.addChild(cardBg);

    // 顶部暖木/珊瑚手账标签条（内收留白，避免压到外框圆角墨线）
    const tabG = new PIXI.Graphics();
    const tabW = w - 28;
    const tabH = 24;
    const tabY = -h / 2 + 10;
    tabG.beginFill(isClaimable ? 0xf27324 : isClaimed ? 0xb59c7d : 0xe8c796, 1);
    tabG.lineStyle(2, isClaimable ? 0x732d0c : 0x7a4a24, 0.55);
    tabG.drawRoundedRect(-tabW / 2, tabY, tabW, tabH, 12);
    tabG.endFill();
    root.addChild(tabG);

    const dayLabel = new PIXI.Text(isClaimable ? `第${dayView.day}天 · 可签` : `第 ${dayView.day} 天`, {
      fontFamily: FONT_FAMILY,
      fontSize: 15,
      fill: isClaimable || isClaimed ? 0xfffef8 : 0x5c3214,
      fontWeight: '900',
      stroke: 0x732d0c,
      strokeThickness: isClaimable ? 3 : 0,
    });
    dayLabel.anchor.set(0.5);
    dayLabel.resolution = 2;
    dayLabel.position.set(0, tabY + tabH / 2);
    root.addChild(dayLabel);

    // 图标柔和奶白托碟（让道具图标饱满居中、绝不空荡漂浮）
    const dish = new PIXI.Graphics();
    dish.beginFill(isClaimable ? 0xfffef4 : 0xf7ead0, isClaimed ? 0.55 : 0.92);
    dish.lineStyle(2, isClaimable ? 0xf0ab48 : 0xe3cca6, 0.7);
    dish.drawCircle(0, 4, 27);
    dish.endFill();
    root.addChild(dish);

    const primaryReward = dayView.rewards[0]!;
    const icon = this.createRewardPreviewIcon(primaryReward, 48);
    icon.position.set(0, 4);
    icon.alpha = isClaimed ? 0.55 : 1;
    root.addChild(icon);

    const rewardTxt = new PIXI.Text(
      isClaimed ? '已签到' : isClaimable ? '点击签到' : dayView.shortRewardLabel,
      {
        fontFamily: FONT_FAMILY,
        fontSize: 16,
        fill: isClaimed ? 0x458b3c : isClaimable ? 0xc4470c : 0x5c3416,
        fontWeight: '900',
      },
    );
    rewardTxt.anchor.set(0.5);
    rewardTxt.resolution = 2;
    if (rewardTxt.width > w - 32) {
      rewardTxt.scale.set((w - 32) / rewardTxt.width);
    }
    rewardTxt.position.set(0, h / 2 - 20);
    root.addChild(rewardTxt);

    // 已签盖章印记（手账风圆印章）
    if (isClaimed) {
      const stampWrap = new PIXI.Container();
      stampWrap.position.set(w / 2 - 22, 6);
      stampWrap.rotation = -0.18;
      const stamp = new PIXI.Graphics();
      stamp.beginFill(0x4cb848, 0.95);
      stamp.lineStyle(2.5, 0xfffdf6, 1);
      stamp.drawCircle(0, 0, 14);
      stamp.endFill();
      const check = new PIXI.Text('✓', {
        fontFamily: FONT_FAMILY,
        fontSize: 17,
        fill: 0xffffff,
        fontWeight: '900',
      });
      check.anchor.set(0.5);
      stampWrap.addChild(stamp, check);
      root.addChild(stampWrap);
    }

    if (isClaimable) {
      root.eventMode = 'static';
      root.cursor = 'pointer';
      root.hitArea = new PIXI.Rectangle(-w / 2, -h / 2, w, h);
      attachStorybookPressScale(root, 1);
      root.on('pointertap', () => {
        this.handleClaimCheckIn();
      });
    }

    return root;
  }

  private createCheckInDay7Banner(dayView: CheckInDayView, w: number, h: number): PIXI.Container {
    const root = new PIXI.Container();
    const isClaimable = dayView.status === 'claimable';
    const isClaimed = dayView.status === 'claimed';

    const bg = createStorybookNineSlice(
      isClaimed ? 'cardClaimed' : 'day7Banner',
      w,
      h,
      isClaimed ? { left: 28, top: 28, right: 28, bottom: 28 } : { left: 60, top: 24, right: 60, bottom: 24 },
      { fill: 0xffe494, stroke: 0x522d18, radius: 22, strokeWidth: 5 },
    );
    root.addChild(bg);

    // 左上角暖红手绘缎带角标
    const badge = new PIXI.Graphics();
    badge.beginFill(0xe54d2b, 1);
    badge.lineStyle(3, 0x592412, 1);
    badge.drawRoundedRect(-w / 2 + 16, -h / 2 + 12, 114, 30, 15);
    badge.endFill();
    const badgeTxt = new PIXI.Text('第7天大奖', {
      fontFamily: FONT_FAMILY,
      fontSize: 16,
      fill: 0xfff8df,
      fontWeight: '900',
      stroke: 0x6e200e,
      strokeThickness: 3,
    });
    badgeTxt.anchor.set(0.5);
    badgeTxt.resolution = 2;
    badgeTxt.position.set(-w / 2 + 73, -h / 2 + 27);
    root.addChild(badge, badgeTxt);

    const desc = new PIXI.Text(dayView.shortRewardLabel, {
      fontFamily: FONT_FAMILY,
      fontSize: 22,
      fill: 0x5c2b10,
      fontWeight: '900',
      stroke: 0xfffaf0,
      strokeThickness: 4,
      lineJoin: 'round',
    });
    desc.anchor.set(0, 0.5);
    desc.resolution = 2;
    desc.position.set(-w / 2 + 20, 18);
    root.addChild(desc);

    if (isClaimable) {
      const btn = createStorybookButton('领大奖', 132, 52, 'orange', 21);
      btn.position.set(w / 2 - 82, 0);
      btn.on('pointertap', () => this.handleClaimCheckIn());
      root.addChild(btn);
    } else if (isClaimed) {
      const doneTxt = new PIXI.Text('✓ 本轮已领', {
        fontFamily: FONT_FAMILY,
        fontSize: 20,
        fill: 0x458b3c,
        fontWeight: '900',
      });
      doneTxt.anchor.set(1, 0.5);
      doneTxt.resolution = 2;
      doneTxt.position.set(w / 2 - 24, 0);
      root.addChild(doneTxt);
    } else {
      const iconsWrap = new PIXI.Container();
      dayView.rewards.slice(0, 3).forEach((item, idx) => {
        const halo = new PIXI.Graphics();
        halo.beginFill(0xfffef6, 0.88);
        halo.lineStyle(2.5, 0xc78028, 0.65);
        halo.drawCircle(idx * 50, 0, 26);
        halo.endFill();
        iconsWrap.addChild(halo);

        const ic = this.createRewardPreviewIcon(item, 46);
        ic.position.set(idx * 50, 0);
        iconsWrap.addChild(ic);
      });
      iconsWrap.position.set(w / 2 - 140, 1);
      root.addChild(iconsWrap);
    }

    return root;
  }

  private createAllClearQuestBar(
    w: number,
    h: number,
    done: number,
    total: number,
    claimable: boolean,
    claimed: boolean,
    rewardLabel: string,
  ): PIXI.Container {
    const root = new PIXI.Container();

    const barBg = createStorybookNineSlice(
      claimable ? 'cardHighlight' : 'cardParchment',
      w,
      h,
      { left: 26, top: 20, right: 26, bottom: 20 },
      { fill: claimable ? 0xfff0be : 0xf6e6c8, stroke: 0x7a4a24, radius: 18, strokeWidth: 3.5 },
    );
    root.addChild(barBg);

    // 手绘全勤宝箱小图标
    const chestTex = getStorybookTexture('dailyChestIcon');
    let titleLeftX = -w / 2 + 18;
    if (chestTex) {
      const chest = new PIXI.Sprite(chestTex);
      chest.anchor.set(0.5);
      chest.scale.set(44 / Math.max(chestTex.width, chestTex.height));
      chest.position.set(-w / 2 + 34, -1);
      root.addChild(chest);
      titleLeftX = -w / 2 + 62;
    }

    const title = new PIXI.Text(`今日目标 (${done}/${total})`, {
      fontFamily: FONT_FAMILY,
      fontSize: 20,
      fill: 0x5a2f15,
      fontWeight: '900',
    });
    title.anchor.set(0, 0.5);
    title.resolution = 2;
    title.position.set(titleLeftX, 0);
    root.addChild(title);

    if (claimable) {
      const btn = createStorybookButton(`领全勤礼 ${rewardLabel}`, 228, 44, 'orange', 17);
      btn.position.set(w / 2 - 128, 0);
      btn.on('pointertap', () => {
        AudioManager.playBadgeUnlockSound();
        const res = claimDailyAllClearChest();
        if (res.ok) {
          this.showToast(res.summaryLabel);
          this.callbacks.onRewardClaimed?.(res.coinsGranted, res.summaryLabel);
          this.renderModal();
        }
      });
      root.addChild(btn);
    } else {
      const rightTxt = new PIXI.Text(
        claimed ? '✓ 全勤宝箱已开启' : `全勤奖：${rewardLabel}`,
        {
          fontFamily: FONT_FAMILY,
          fontSize: 16,
          fill: claimed ? 0x458b3c : 0xb35212,
          fontWeight: '900',
        },
      );
      rightTxt.anchor.set(1, 0.5);
      rightTxt.resolution = 2;
      rightTxt.position.set(w / 2 - 18, 0);
      root.addChild(rightTxt);
    }

    return root;
  }

  private createQuestRow(quest: DailyQuestView, w: number, h: number): PIXI.Container {
    const root = new PIXI.Container();
    const bg = createStorybookNineSlice(
      quest.claimable ? 'cardHighlight' : quest.claimed ? 'cardClaimed' : 'cardParchment',
      w,
      h,
      { left: 28, top: 24, right: 28, bottom: 24 },
      {
        fill: quest.claimable ? 0xfff5d1 : 0xfffcf4,
        stroke: quest.claimable ? 0xc75d16 : 0x7a4a24,
        radius: 20,
      },
    );
    root.addChild(bg);

    // 左侧手绘暖木边圆托盘 + 饱满奖励图标
    const medalX = -w / 2 + 44;
    const medal = new PIXI.Graphics();
    medal.beginFill(0xfff9ea, 1);
    medal.lineStyle(3, 0x8f592c, 0.75);
    medal.drawCircle(medalX, 0, 30);
    medal.endFill();
    root.addChild(medal);

    const showcaseReward = quest.rewards.find((r) => r.kind !== 'coins') ?? quest.rewards[0]!;
    const icon = this.createRewardPreviewIcon(showcaseReward, 50);
    icon.position.set(medalX, 0);
    root.addChild(icon);

    const textLeft = -w / 2 + 86;
    const title = new PIXI.Text(`${quest.title} `, {
      fontFamily: FONT_FAMILY,
      fontSize: 20,
      fill: 0x522a12,
      fontWeight: '900',
    });
    title.anchor.set(0, 0.5);
    title.resolution = 2;
    title.position.set(textLeft, -23);
    root.addChild(title);

    const rewardBadge = new PIXI.Text(quest.rewardLabel, {
      fontFamily: FONT_FAMILY,
      fontSize: 16,
      fill: 0xd45910,
      fontWeight: '900',
    });
    rewardBadge.anchor.set(0, 0.5);
    rewardBadge.resolution = 2;
    rewardBadge.position.set(textLeft + title.width + 4, -23);
    root.addChild(rewardBadge);

    const desc = new PIXI.Text(quest.desc, {
      fontFamily: FONT_FAMILY,
      fontSize: 15,
      fill: 0x825834,
      fontWeight: '800',
    });
    desc.anchor.set(0, 0.5);
    desc.resolution = 2;
    desc.position.set(textLeft, 2);
    root.addChild(desc);

    // 手绘粗墨线进度槽（替代细线条条）
    const barW = 230;
    const barH = 18;
    const barX = textLeft;
    const barY = 26;
    const ratio = Math.min(1, quest.progress / Math.max(1, quest.target));
    const barGfx = new PIXI.Graphics();
    barGfx.beginFill(0xe9d6b3, 1);
    barGfx.lineStyle(2.5, 0x734420, 0.85);
    barGfx.drawRoundedRect(barX, barY - barH / 2, barW, barH, barH / 2);
    barGfx.endFill();
    if (ratio > 0) {
      const fillW = Math.max(barH - 4, (barW - 4) * ratio);
      barGfx.lineStyle(0);
      barGfx.beginFill(quest.completed ? 0x59c441 : 0xffa026, 1);
      barGfx.drawRoundedRect(barX + 2, barY - barH / 2 + 2, fillW, barH - 4, (barH - 4) / 2);
      barGfx.endFill();
      barGfx.beginFill(0xffffff, 0.36);
      barGfx.drawRoundedRect(barX + 6, barY - barH / 2 + 4, Math.max(6, fillW - 8), 4, 2);
      barGfx.endFill();
    }
    root.addChild(barGfx);

    const progTxt = new PIXI.Text(`${quest.progress}/${quest.target}`, {
      fontFamily: FONT_FAMILY,
      fontSize: 14,
      fill: 0x6b3f1c,
      fontWeight: '900',
    });
    progTxt.anchor.set(0, 0.5);
    progTxt.resolution = 2;
    progTxt.position.set(barX + barW + 8, barY);
    root.addChild(progTxt);

    // 右侧手绘 3D 釉面行动按钮
    const btnX = w / 2 - 74;
    if (quest.claimable) {
      const btn = createStorybookButton('领取', 118, 50, 'orange', 20);
      btn.position.set(btnX, 0);
      btn.on('pointertap', () => this.handleClaimQuest(quest.id));
      root.addChild(btn);
    } else if (quest.claimed) {
      const done = new PIXI.Text('✓ 已完成', {
        fontFamily: FONT_FAMILY,
        fontSize: 19,
        fill: 0x458b3c,
        fontWeight: '900',
      });
      done.anchor.set(0.5);
      done.resolution = 2;
      done.position.set(btnX, 0);
      root.addChild(done);
    } else {
      const goBtn = createStorybookButton('去完成', 118, 50, 'green', 20);
      goBtn.position.set(btnX, 0);
      goBtn.on('pointertap', () => {
        AudioManager.playButtonSound();
        this.close();
        this.callbacks.onJumpToMode?.(quest.jumpTarget);
      });
      root.addChild(goBtn);
    }

    return root;
  }

  private handleClaimCheckIn(): void {
    AudioManager.playBadgeUnlockSound();
    const dayNum = getDailyActivitySummary().currentCycleDay;
    const res = claimTodayCheckIn();
    if (!res.ok) {
      this.showToast('今日已签到，明天再来哦~');
      return;
    }
    this.showToast(`第${dayNum}天签到成功：${res.summaryLabel}`);
    this.callbacks.onRewardClaimed?.(res.coinsGranted, res.summaryLabel);
    this.renderModal();
  }

  private handleClaimQuest(id: DailyQuestId): void {
    AudioManager.playBadgeUnlockSound();
    const res = claimDailyQuest(id);
    if (!res.ok) {
      return;
    }
    this.showToast(`任务奖励：${res.summaryLabel}`);
    this.callbacks.onRewardClaimed?.(res.coinsGranted, res.summaryLabel);
    this.renderModal();
  }
}
