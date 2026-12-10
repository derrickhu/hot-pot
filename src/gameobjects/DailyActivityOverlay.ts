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

export interface DailyActivityOverlayCallbacks {
  readonly onRewardClaimed?: (coinsGranted: number, summaryLabel: string) => void;
  readonly onJumpToMode?: (target: DailyQuestJumpTarget) => void;
}

const FONT_FAMILY = 'PingFang SC, Microsoft YaHei, Arial, sans-serif';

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
    wrap.position.set(this.screenW / 2, Math.max(120, this.cardRoot.y - 446));

    const label = new PIXI.Text(text, {
      fontFamily: FONT_FAMILY,
      fontSize: 22,
      fill: 0xfff8df,
      fontWeight: '900',
      stroke: 0x5c2f10,
      strokeThickness: 4,
      lineJoin: 'round',
    });
    label.anchor.set(0.5);
    label.resolution = 2;

    const w = Math.max(280, Math.ceil(label.width + 48));
    const h = 50;
    const bg = new PIXI.Graphics();
    bg.beginFill(0x4a2510, 0.92);
    bg.lineStyle(3, 0xffd56a, 1);
    bg.drawRoundedRect(-w / 2, -h / 2, w, h, 25);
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
    const cardW = Math.min(636, W - 44);
    const cardH = Math.min(946, H - Math.max(120, Game.safeTop + 72));
    this.cardRoot.position.set(Math.round(W / 2), Math.round(H / 2 + 12));

    // 外框底板（暖奶油手绘质感双层圆角）
    const chrome = new PIXI.Graphics();
    chrome.beginFill(0x2d170b, 0.34);
    chrome.drawRoundedRect(-cardW / 2 + 6, -cardH / 2 + 10, cardW, cardH, 36);
    chrome.endFill();
    chrome.beginFill(0xd79a52, 1);
    chrome.lineStyle(5, 0x8b4c1f, 1);
    chrome.drawRoundedRect(-cardW / 2, -cardH / 2, cardW, cardH, 34);
    chrome.endFill();
    chrome.beginFill(0xfff8eb, 1);
    chrome.lineStyle(3, 0xffe6bd, 1);
    chrome.drawRoundedRect(-cardW / 2 + 12, -cardH / 2 + 12, cardW - 24, cardH - 24, 26);
    chrome.endFill();
    this.contentLayer.addChild(chrome);

    // 顶部缎带横幅
    const ribbonW = 368;
    const ribbonH = 66;
    const ribbonY = -cardH / 2 + 6;
    const ribbon = new PIXI.Graphics();
    ribbon.beginFill(0x7c3314, 0.25);
    ribbon.drawRoundedRect(-ribbonW / 2 + 3, ribbonY - ribbonH / 2 + 6, ribbonW, ribbonH, 33);
    ribbon.endFill();
    ribbon.beginFill(0xff8b2b, 1);
    ribbon.lineStyle(4, 0xfff2c7, 1);
    ribbon.drawRoundedRect(-ribbonW / 2, ribbonY - ribbonH / 2, ribbonW, ribbonH, 33);
    ribbon.endFill();
    ribbon.beginFill(0xffb648, 0.48);
    ribbon.drawRoundedRect(-ribbonW / 2 + 18, ribbonY - ribbonH / 2 + 7, ribbonW - 36, 18, 9);
    ribbon.endFill();
    this.contentLayer.addChild(ribbon);

    const titleText = new PIXI.Text('每日签到 · 营业目标', {
      fontFamily: FONT_FAMILY,
      fontSize: 29,
      fill: 0xffffff,
      fontWeight: '900',
      stroke: 0x7b3310,
      strokeThickness: 6,
      lineJoin: 'round',
    });
    titleText.anchor.set(0.5);
    titleText.resolution = 2;
    titleText.position.set(0, ribbonY);
    this.contentLayer.addChild(titleText);

    // 右上角关闭按钮
    const closeBtn = new PIXI.Container();
    closeBtn.position.set(cardW / 2 - 30, -cardH / 2 + 28);
    closeBtn.eventMode = 'static';
    closeBtn.cursor = 'pointer';
    closeBtn.hitArea = new PIXI.Circle(0, 0, 30);
    const closeGfx = new PIXI.Graphics();
    closeGfx.beginFill(0xe85a4f, 1);
    closeGfx.lineStyle(4, 0xfff5e4, 1);
    closeGfx.drawCircle(0, 0, 24);
    closeGfx.endFill();
    const closeTxt = new PIXI.Text('×', {
      fontFamily: FONT_FAMILY,
      fontSize: 34,
      fill: 0xffffff,
      fontWeight: '900',
    });
    closeTxt.anchor.set(0.5);
    closeTxt.position.set(0, -2);
    closeBtn.addChild(closeGfx, closeTxt);
    closeBtn.on('pointertap', () => {
      AudioManager.playButtonSound();
      this.close();
    });
    this.contentLayer.addChild(closeBtn);

    const innerW = cardW - 56;
    let cursorY = -cardH / 2 + 54;

    // ================== 区块 1：七日循环打卡 ==================
    const sec1Title = this.createSectionHeader('七日打卡礼', '断签不重置 · 满7天享大奖', innerW);
    sec1Title.position.set(0, cursorY);
    this.contentLayer.addChild(sec1Title);
    cursorY += 42;

    const gapX = 12;
    const gapY = 10;
    const cellW = Math.floor((innerW - gapX * 2) / 3);
    const cellH = 108;

    for (let i = 0; i < 6; i += 1) {
      const dayView = summary.checkInDays[i]!;
      const col = i % 3;
      const row = Math.floor(i / 3);
      const card = this.createCheckInSmallCard(dayView, cellW, cellH);
      const x = -innerW / 2 + col * (cellW + gapX) + cellW / 2;
      const y = cursorY + row * (cellH + gapY) + cellH / 2;
      card.position.set(x, y);
      this.contentLayer.addChild(card);
    }
    cursorY += cellH * 2 + gapY + 10;

    // 第 7 天通栏大奖卡
    const day7View = summary.checkInDays[6]!;
    const day7H = 92;
    const day7Card = this.createCheckInDay7Banner(day7View, innerW, day7H);
    day7Card.position.set(0, cursorY + day7H / 2);
    this.contentLayer.addChild(day7Card);
    cursorY += day7H + 18;

    // ================== 区块 2：今日 3 项轻任务 + 全勤宝箱 ==================
    const sec2Header = this.createAllClearQuestBar(
      innerW,
      summary.completedQuestCount,
      summary.totalQuestCount,
      summary.allClearChestClaimable,
      summary.allClearChestClaimed,
      summary.allClearChestLabel,
    );
    sec2Header.position.set(0, cursorY + 28);
    this.contentLayer.addChild(sec2Header);
    cursorY += 68;

    const questRowH = 92;
    const questGap = 10;
    summary.quests.forEach((quest, idx) => {
      const row = this.createQuestRow(quest, innerW, questRowH);
      row.position.set(0, cursorY + idx * (questRowH + questGap) + questRowH / 2);
      this.contentLayer.addChild(row);
    });
  }

  private createSectionHeader(title: string, subtitle: string, width: number): PIXI.Container {
    const root = new PIXI.Container();
    const t = new PIXI.Text(title, {
      fontFamily: FONT_FAMILY,
      fontSize: 23,
      fill: 0x7c3c16,
      fontWeight: '900',
    });
    t.anchor.set(0, 0.5);
    t.resolution = 2;
    t.position.set(-width / 2 + 4, 16);
    root.addChild(t);

    const sub = new PIXI.Text(subtitle, {
      fontFamily: FONT_FAMILY,
      fontSize: 16,
      fill: 0xa66e40,
      fontWeight: '700',
    });
    sub.anchor.set(1, 0.5);
    sub.resolution = 2;
    sub.position.set(width / 2 - 4, 16);
    root.addChild(sub);
    return root;
  }

  private createRewardPreviewIcon(item: DailyActivityRewardItem, size: number): PIXI.Container {
    return createRewardIconNode(item, size, () => createCoinIcon(Math.round(size * 0.46)));
  }

  private createCheckInSmallCard(dayView: CheckInDayView, w: number, h: number): PIXI.Container {
    const root = new PIXI.Container();
    const isClaimable = dayView.status === 'claimable';
    const isClaimed = dayView.status === 'claimed';

    const bg = new PIXI.Graphics();
    bg.beginFill(isClaimable ? 0xffefc2 : isClaimed ? 0xf2eadc : 0xfffdf7, 1);
    bg.lineStyle(isClaimable ? 4 : 2.5, isClaimable ? 0xf08a18 : isClaimed ? 0xcbbd9f : 0xe4cfa8, 1);
    bg.drawRoundedRect(-w / 2, -h / 2, w, h, 18);
    bg.endFill();

    // 顶部天数码条
    bg.beginFill(isClaimable ? 0xff9426 : isClaimed ? 0xbcae93 : 0xf4dfb8, 1);
    bg.drawRoundedRect(-w / 2 + 4, -h / 2 + 4, w - 8, 26, 13);
    bg.endFill();
    root.addChild(bg);

    const dayLabel = new PIXI.Text(isClaimable ? `第${dayView.day}天 · 可签` : `第 ${dayView.day} 天`, {
      fontFamily: FONT_FAMILY,
      fontSize: 15,
      fill: isClaimable || isClaimed ? 0xffffff : 0x7c4820,
      fontWeight: '900',
    });
    dayLabel.anchor.set(0.5);
    dayLabel.resolution = 2;
    dayLabel.position.set(0, -h / 2 + 17);
    root.addChild(dayLabel);

    const primaryReward = dayView.rewards[0]!;
    const icon = this.createRewardPreviewIcon(primaryReward, 40);
    icon.position.set(0, 4);
    icon.alpha = isClaimed ? 0.55 : 1;
    root.addChild(icon);

    const rewardTxt = new PIXI.Text(
      isClaimed ? '已领取' : isClaimable ? '点击签到' : dayView.shortRewardLabel,
      {
        fontFamily: FONT_FAMILY,
        fontSize: 15,
        fill: isClaimed ? 0x4b9441 : isClaimable ? 0xd85610 : 0x6e4320,
        fontWeight: '900',
      },
    );
    rewardTxt.anchor.set(0.5);
    rewardTxt.resolution = 2;
    if (rewardTxt.width > w - 14) {
      rewardTxt.scale.set((w - 14) / rewardTxt.width);
    }
    rewardTxt.position.set(0, h / 2 - 16);
    root.addChild(rewardTxt);

    if (isClaimed) {
      const stamp = new PIXI.Graphics();
      stamp.beginFill(0x46b04a, 0.95);
      stamp.lineStyle(2, 0xffffff, 1);
      stamp.drawCircle(w / 2 - 18, 2, 13);
      stamp.endFill();
      const check = new PIXI.Text('✓', {
        fontFamily: FONT_FAMILY,
        fontSize: 16,
        fill: 0xffffff,
        fontWeight: '900',
      });
      check.anchor.set(0.5);
      check.position.set(w / 2 - 18, 2);
      root.addChild(stamp, check);
    }

    if (isClaimable) {
      root.eventMode = 'static';
      root.cursor = 'pointer';
      root.hitArea = new PIXI.Rectangle(-w / 2, -h / 2, w, h);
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

    const bg = new PIXI.Graphics();
    bg.beginFill(isClaimed ? 0xf2eadc : 0xffe69c, 1);
    bg.lineStyle(isClaimable ? 4.5 : 3, isClaimable ? 0xe85a18 : 0xd99626, 1);
    bg.drawRoundedRect(-w / 2, -h / 2, w, h, 20);
    bg.endFill();
    bg.beginFill(0xffffff, 0.42);
    bg.drawRoundedRect(-w / 2 + 10, -h / 2 + 7, w - 20, 20, 10);
    bg.endFill();
    root.addChild(bg);

    const badge = new PIXI.Graphics();
    badge.beginFill(0xe04f26, 1);
    badge.drawRoundedRect(-w / 2 + 14, -h / 2 + 12, 104, 28, 14);
    badge.endFill();
    const badgeTxt = new PIXI.Text('第7天大奖', {
      fontFamily: FONT_FAMILY,
      fontSize: 16,
      fill: 0xfff6d8,
      fontWeight: '900',
    });
    badgeTxt.anchor.set(0.5);
    badgeTxt.resolution = 2;
    badgeTxt.position.set(-w / 2 + 66, -h / 2 + 26);
    root.addChild(badge, badgeTxt);

    const desc = new PIXI.Text(dayView.shortRewardLabel, {
      fontFamily: FONT_FAMILY,
      fontSize: 21,
      fill: 0x7c3410,
      fontWeight: '900',
      stroke: 0xfff9e8,
      strokeThickness: 3,
    });
    desc.anchor.set(0, 0.5);
    desc.resolution = 2;
    desc.position.set(-w / 2 + 18, 16);
    root.addChild(desc);

    // 右侧奖励图标串或签到按钮
    if (isClaimable) {
      const btn = this.createActionPill('领大奖', 132, 50, 0xf0651b, 0xa8360a);
      btn.position.set(w / 2 - 82, 0);
      btn.on('pointertap', () => this.handleClaimCheckIn());
      root.addChild(btn);
    } else if (isClaimed) {
      const doneTxt = new PIXI.Text('本轮已领 ✓', {
        fontFamily: FONT_FAMILY,
        fontSize: 19,
        fill: 0x469841,
        fontWeight: '900',
      });
      doneTxt.anchor.set(1, 0.5);
      doneTxt.resolution = 2;
      doneTxt.position.set(w / 2 - 22, 0);
      root.addChild(doneTxt);
    } else {
      const iconsWrap = new PIXI.Container();
      dayView.rewards.slice(0, 3).forEach((item, idx) => {
        const ic = this.createRewardPreviewIcon(item, 42);
        ic.position.set(idx * 44, 0);
        iconsWrap.addChild(ic);
      });
      iconsWrap.position.set(w / 2 - 122, 2);
      root.addChild(iconsWrap);
    }

    return root;
  }

  private createAllClearQuestBar(
    w: number,
    done: number,
    total: number,
    claimable: boolean,
    claimed: boolean,
    rewardLabel: string,
  ): PIXI.Container {
    const root = new PIXI.Container();
    const h = 54;

    const bg = new PIXI.Graphics();
    bg.beginFill(claimable ? 0xfff0be : 0xf6ebd6, 1);
    bg.lineStyle(2.5, claimable ? 0xe88a1e : 0xdcc49e, 1);
    bg.drawRoundedRect(-w / 2, -h / 2, w, h, 16);
    bg.endFill();
    root.addChild(bg);

    const title = new PIXI.Text(`今日目标 (${done}/${total})`, {
      fontFamily: FONT_FAMILY,
      fontSize: 20,
      fill: 0x7c3c16,
      fontWeight: '900',
    });
    title.anchor.set(0, 0.5);
    title.resolution = 2;
    title.position.set(-w / 2 + 16, 0);
    root.addChild(title);

    if (claimable) {
      const btn = this.createActionPill(`领全勤礼 ${rewardLabel}`, 236, 40, 0xf08319, 0xa84b0c, 17);
      btn.position.set(w / 2 - 130, 0);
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
        claimed ? '全勤宝箱已开启 ✓' : `全勤额外奖：${rewardLabel}`,
        {
          fontFamily: FONT_FAMILY,
          fontSize: 16,
          fill: claimed ? 0x469841 : 0xb85e19,
          fontWeight: '800',
        },
      );
      rightTxt.anchor.set(1, 0.5);
      rightTxt.resolution = 2;
      rightTxt.position.set(w / 2 - 16, 0);
      root.addChild(rightTxt);
    }

    return root;
  }

  private createQuestRow(quest: DailyQuestView, w: number, h: number): PIXI.Container {
    const root = new PIXI.Container();
    const bg = new PIXI.Graphics();
    bg.beginFill(quest.claimable ? 0xfff8dc : 0xfffdf8, 1);
    bg.lineStyle(quest.claimable ? 3.5 : 2.5, quest.claimable ? 0xf0921c : 0xe4cfa8, 1);
    bg.drawRoundedRect(-w / 2, -h / 2, w, h, 18);
    bg.endFill();
    root.addChild(bg);

    const icon = this.createRewardPreviewIcon(quest.rewards[0]!, 46);
    icon.position.set(-w / 2 + 38, 0);
    root.addChild(icon);

    const textLeft = -w / 2 + 74;
    const title = new PIXI.Text(`${quest.title}  `, {
      fontFamily: FONT_FAMILY,
      fontSize: 19,
      fill: 0x6b3514,
      fontWeight: '900',
    });
    title.anchor.set(0, 0.5);
    title.resolution = 2;
    title.position.set(textLeft, -22);
    root.addChild(title);

    const rewardBadge = new PIXI.Text(quest.rewardLabel, {
      fontFamily: FONT_FAMILY,
      fontSize: 16,
      fill: 0xd96514,
      fontWeight: '900',
    });
    rewardBadge.anchor.set(0, 0.5);
    rewardBadge.resolution = 2;
    rewardBadge.position.set(textLeft + title.width + 2, -22);
    root.addChild(rewardBadge);

    const desc = new PIXI.Text(quest.desc, {
      fontFamily: FONT_FAMILY,
      fontSize: 15,
      fill: 0x8c623d,
      fontWeight: '700',
    });
    desc.anchor.set(0, 0.5);
    desc.resolution = 2;
    desc.position.set(textLeft, 3);
    root.addChild(desc);

    // 进度条
    const barW = 248;
    const barH = 14;
    const barX = textLeft;
    const barY = 25;
    const ratio = Math.min(1, quest.progress / Math.max(1, quest.target));
    const barGfx = new PIXI.Graphics();
    barGfx.beginFill(0xead9be, 1);
    barGfx.drawRoundedRect(barX, barY - barH / 2, barW, barH, barH / 2);
    barGfx.endFill();
    if (ratio > 0) {
      barGfx.beginFill(quest.completed ? 0x52bf56 : 0xffa62e, 1);
      barGfx.drawRoundedRect(barX, barY - barH / 2, Math.max(barH, barW * ratio), barH, barH / 2);
      barGfx.endFill();
    }
    root.addChild(barGfx);

    const progTxt = new PIXI.Text(`${quest.progress}/${quest.target}`, {
      fontFamily: FONT_FAMILY,
      fontSize: 13,
      fill: 0x7c4c24,
      fontWeight: '900',
    });
    progTxt.anchor.set(0, 0.5);
    progTxt.resolution = 2;
    progTxt.position.set(barX + barW + 8, barY);
    root.addChild(progTxt);

    // 右侧动作按钮
    const btnX = w / 2 - 72;
    if (quest.claimable) {
      const btn = this.createActionPill('领取', 112, 46, 0xf08319, 0xa84b0c);
      btn.position.set(btnX, 0);
      btn.on('pointertap', () => this.handleClaimQuest(quest.id));
      root.addChild(btn);
    } else if (quest.claimed) {
      const done = new PIXI.Text('已完成', {
        fontFamily: FONT_FAMILY,
        fontSize: 18,
        fill: 0x4b9944,
        fontWeight: '900',
      });
      done.anchor.set(0.5);
      done.resolution = 2;
      done.position.set(btnX, 0);
      root.addChild(done);
    } else {
      const goBtn = this.createActionPill('去完成', 112, 46, 0x4cb849, 0x2c7a2a);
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

  private createActionPill(
    label: string,
    w: number,
    h: number,
    fill: number,
    stroke: number,
    fontSize = 20,
  ): PIXI.Container {
    const btn = new PIXI.Container();
    btn.eventMode = 'static';
    btn.cursor = 'pointer';
    btn.hitArea = new PIXI.Rectangle(-w / 2, -h / 2, w, h);

    const g = new PIXI.Graphics();
    g.beginFill(stroke, 0.28);
    g.drawRoundedRect(-w / 2 + 2, -h / 2 + 4, w, h, h / 2);
    g.endFill();
    g.beginFill(fill, 1);
    g.lineStyle(3, 0xffffff, 0.92);
    g.drawRoundedRect(-w / 2, -h / 2, w, h, h / 2);
    g.endFill();
    g.beginFill(0xffffff, 0.26);
    g.drawRoundedRect(-w / 2 + 12, -h / 2 + 5, w - 24, Math.max(8, h * 0.26), 6);
    g.endFill();
    btn.addChild(g);

    const txt = new PIXI.Text(label, {
      fontFamily: FONT_FAMILY,
      fontSize,
      fill: 0xffffff,
      fontWeight: '900',
      stroke,
      strokeThickness: 4,
      lineJoin: 'round',
    });
    txt.anchor.set(0.5);
    txt.resolution = 2;
    if (txt.width > w - 18) {
      txt.scale.set((w - 18) / txt.width);
    }
    btn.addChild(txt);
    return btn;
  }

  private handleClaimCheckIn(): void {
    AudioManager.playBadgeUnlockSound();
    const res = claimTodayCheckIn();
    if (!res.ok) {
      return;
    }
    this.showToast(res.summaryLabel);
    this.callbacks.onRewardClaimed?.(res.coinsGranted, res.summaryLabel);
    this.renderModal();
  }

  private handleClaimQuest(id: DailyQuestId): void {
    AudioManager.playBadgeUnlockSound();
    const res = claimDailyQuest(id);
    if (!res.ok) {
      return;
    }
    this.showToast(res.summaryLabel);
    this.callbacks.onRewardClaimed?.(res.coinsGranted, res.summaryLabel);
    this.renderModal();
  }
}
