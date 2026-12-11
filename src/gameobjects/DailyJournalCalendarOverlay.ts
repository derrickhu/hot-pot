import * as PIXI from 'pixi.js';
import type { DailyThemeLevelDef } from '@/config/dailyLimitedLevels';
import { FRUIT_MAP } from '@/config/fruits';
import { AudioManager } from '@/core/AudioManager';
import { Game } from '@/core/Game';
import {
  claimMonthlyJournalMilestone,
  DAILY_JOURNAL_CATCHUP_COIN_COST,
  getMonthlyJournalSummary,
  unlockCatchupDayByAd,
  unlockCatchupDayWithCoins,
  type CalendarDayEntry,
} from '@/game/DailyJournalState';
import { getDailyModifierForDay } from '@/game/DailyLimitedLogic';
import { createCoinIcon } from '@/gameobjects/CoinBar';
import { showRewardedAd } from '@/utils/rewardedAd';
import {
  attachStorybookPressScale,
  createStorybookButton,
  createStorybookCloseButton,
  createStorybookNineSlice,
  STORYBOOK_FONT_FAMILY,
} from '@/utils/storybookUiKit';

const FONT = STORYBOOK_FONT_FAMILY;
const DAILY_LIMITED_REWARDED_AD_UNIT_ID = 'adunit-bf1f15914de547fc';

export interface DailyJournalCalendarCallbacks {
  readonly onPlayDayLevel: (level: DailyThemeLevelDef, isCatchup: boolean) => void;
  readonly onViewRecipe: (level: DailyThemeLevelDef) => void;
  readonly onCoinsChanged: () => void;
  readonly onToast: (msg: string) => void;
  readonly onClose?: () => void;
}

function destroyChildren(container: PIXI.Container): void {
  const kids = container.removeChildren();
  kids.forEach((c) => {
    if (!c.destroyed) {
      c.destroy({ children: true });
    }
  });
}

/**
 * 每日限定「本月特调手账日历」弹窗（100% 暖橡木手绘粗墨线风格）：
 * - 展示当月 1..31 日全部限定特调进度与 3 档月度集饮宝箱（3杯/10杯/20杯）；
 * - 当日免费挑战，已通关日可重温或查看配方卡，往日漏打支持 20 金币或看广告补挑解锁并同步入图鉴！
 */
export class DailyJournalCalendarOverlay extends PIXI.Container {
  private readonly dimBg = new PIXI.Graphics();
  private readonly modalRoot = new PIXI.Container();
  private readonly callbacks: DailyJournalCalendarCallbacks;
  private selectedDay: number = new Date().getDate();
  private activePlayingDay: number = new Date().getDate();
  private adBusy = false;

  constructor(callbacks: DailyJournalCalendarCallbacks) {
    super();
    this.callbacks = callbacks;
    this.visible = false;
    this.eventMode = 'static';

    this.dimBg.eventMode = 'static';
    this.dimBg.on('pointertap', () => {
      AudioManager.playButtonSound();
      this.close();
    });
    this.modalRoot.eventMode = 'static';
    this.modalRoot.on('pointertap', (e: PIXI.FederatedPointerEvent) => e.stopPropagation());

    this.addChild(this.dimBg, this.modalRoot);
  }

  open(currentPlayingDay: number): void {
    this.activePlayingDay = currentPlayingDay;
    this.selectedDay = currentPlayingDay;
    this.visible = true;
    this.renderModal();
  }

  close(): void {
    if (!this.visible) return;
    this.visible = false;
    destroyChildren(this.modalRoot);
    this.callbacks.onClose?.();
  }

  private renderModal(): void {
    const W = Game.logicWidth;
    const H = Game.logicHeight;
    this.dimBg.clear();
    this.dimBg.beginFill(0x24140a, 0.62);
    this.dimBg.drawRect(0, 0, W, H);
    this.dimBg.endFill();

    destroyChildren(this.modalRoot);
    const summary = getMonthlyJournalSummary();
    if (this.selectedDay < 1 || this.selectedDay > summary.daysInMonth) {
      this.selectedDay = summary.todayDay;
    }

    const panelW = Math.min(646, W - 40);
    const innerW = panelW - 60;
    const compact = H < 1420;

    // 计算精准内容高度，杜绝底部留白死区
    const topPad = 56;
    const milestoneH = 92;
    const weekHeaderH = 26;
    const rows = Math.ceil(summary.daysInMonth / 7);
    const cellGap = 7;
    const cellW = Math.floor((innerW - cellGap * 6) / 7);
    const cellH = compact ? 54 : 62;
    const gridH = rows * cellH + (rows - 1) * cellGap;
    const footerH = 166;
    const bottomPad = 26;
    const idealH = topPad + milestoneH + 14 + weekHeaderH + 6 + gridH + 16 + footerH + bottomPad;
    const maxH = H - Math.max(96, Game.safeTop + 56);
    const panelH = Math.min(idealH, maxH);
    const bodyScale = panelH < idealH ? panelH / idealH : 1;

    this.modalRoot.position.set(Math.round(W / 2), Math.round(H / 2 + 8));

    // 1. 暖橡木外框
    const frame = createStorybookNineSlice(
      'panelWoodFrame',
      panelW,
      panelH,
      { left: 64, top: 64, right: 64, bottom: 64 },
      { fill: 0xfff8ea, stroke: 0x522d18, radius: 34, strokeWidth: 6 },
    );
    this.modalRoot.addChild(frame);

    // 2. 顶部木质招牌匾额
    const plaqueW = Math.min(410, panelW - 110);
    const plaqueH = 80;
    const plaqueY = -panelH / 2 + 6;
    const plaque = createStorybookNineSlice(
      'titlePlaque',
      plaqueW,
      plaqueH,
      { left: 64, top: 24, right: 64, bottom: 24 },
      { fill: 0xfff5db, stroke: 0x522d18, radius: 24, strokeWidth: 6 },
    );
    plaque.position.set(0, plaqueY);
    this.modalRoot.addChild(plaque);

    const title = new PIXI.Text(`${summary.month}月特调手账`, {
      fontFamily: FONT,
      fontSize: 31,
      fill: 0xffe45c,
      fontWeight: '900',
      stroke: 0x592c14,
      strokeThickness: 6.5,
      lineJoin: 'round',
    });
    title.anchor.set(0.5);
    title.resolution = 2;
    title.position.set(0, plaqueY - 1);
    this.modalRoot.addChild(title);

    // 3. 右上角珊瑚红关闭按钮
    const closeBtn = createStorybookCloseButton(58, () => {
      AudioManager.playButtonSound();
      this.close();
    });
    closeBtn.position.set(panelW / 2 - 14, -panelH / 2 + 12);
    this.modalRoot.addChild(closeBtn);

    // 内容体
    const body = new PIXI.Container();
    body.scale.set(bodyScale);
    body.position.set(0, -panelH / 2 + topPad * bodyScale);
    this.modalRoot.addChild(body);

    let cursorY = 0;

    // ================== 区块 1：月度里程碑集饮栏 ==================
    const milestoneBar = this.buildMilestoneBar(innerW, milestoneH, summary);
    milestoneBar.position.set(0, cursorY + milestoneH / 2);
    body.addChild(milestoneBar);
    cursorY += milestoneH + 14;

    // ================== 区块 2：7列手账月历网格 ==================
    const legend = new PIXI.Text(
      `本月已解锁 ${summary.clearedCount}/${summary.daysInMonth} 杯  ·  点选往日可补挑入图鉴`,
      {
        fontFamily: FONT,
        fontSize: 16,
        fill: 0x85532a,
        fontWeight: '800',
      },
    );
    legend.anchor.set(0.5);
    legend.resolution = 2;
    legend.position.set(0, cursorY + weekHeaderH / 2);
    body.addChild(legend);
    cursorY += weekHeaderH + 6;

    const totalGridW = cellW * 7 + cellGap * 6;
    const startX = -totalGridW / 2;
    summary.days.forEach((entry, idx) => {
      const col = idx % 7;
      const row = Math.floor(idx / 7);
      const cx = startX + col * (cellW + cellGap) + cellW / 2;
      const cy = cursorY + row * (cellH + cellGap) + cellH / 2;
      const cell = this.buildDayCell(entry, cellW, cellH, entry.dayOfMonth === this.selectedDay);
      cell.position.set(cx, cy);
      body.addChild(cell);
    });
    cursorY += gridH + 16;

    // ================== 区块 3：选中日期饮品详情 + 行动操作卡 ==================
    const selectedEntry = summary.days[this.selectedDay - 1] ?? summary.days[0]!;
    const footer = this.buildSelectedDayFooter(innerW, footerH, summary.year, summary.month, selectedEntry);
    footer.position.set(0, cursorY + footerH / 2);
    body.addChild(footer);
  }

  private buildMilestoneBar(
    w: number,
    h: number,
    summary: ReturnType<typeof getMonthlyJournalSummary>,
  ): PIXI.Container {
    const root = new PIXI.Container();
    const bg = createStorybookNineSlice(
      'cardParchment',
      w,
      h,
      { left: 26, top: 22, right: 26, bottom: 22 },
      { fill: 0xfffcf4, stroke: 0x7a4a24, radius: 18 },
    );
    root.addChild(bg);

    const leftTitle = new PIXI.Text('月度集饮礼', {
      fontFamily: FONT,
      fontSize: 20,
      fill: 0x5c2e12,
      fontWeight: '900',
    });
    leftTitle.anchor.set(0, 0.5);
    leftTitle.resolution = 2;
    leftTitle.position.set(-w / 2 + 18, -14);
    root.addChild(leftTitle);

    const progressTxt = new PIXI.Text(`已集 ${summary.clearedCount} 杯`, {
      fontFamily: FONT,
      fontSize: 16,
      fill: 0xb85814,
      fontWeight: '900',
    });
    progressTxt.anchor.set(0, 0.5);
    progressTxt.resolution = 2;
    progressTxt.position.set(-w / 2 + 18, 16);
    root.addChild(progressTxt);

    // 右侧 3 档里程碑奖励卡
    const boxW = 128;
    const boxH = 66;
    const gap = 10;
    const rightEnd = w / 2 - 16;
    summary.milestones.forEach((m, idx) => {
      const bx = rightEnd - (summary.milestones.length - 1 - idx) * (boxW + gap) - boxW / 2;
      const box = new PIXI.Container();
      box.position.set(bx, 0);

      const cardBg = new PIXI.Graphics();
      const fill = m.claimable ? 0xffeeb3 : m.claimed ? 0xeef2e6 : 0xf7ecd6;
      const stroke = m.claimable ? 0xe06d18 : m.claimed ? 0x5c9e54 : 0xb58f63;
      cardBg.beginFill(fill, 1);
      cardBg.lineStyle(m.claimable ? 3 : 2, stroke, 1);
      cardBg.drawRoundedRect(-boxW / 2, -boxH / 2, boxW, boxH, 14);
      cardBg.endFill();
      box.addChild(cardBg);

      const topLabel = new PIXI.Text(m.label, {
        fontFamily: FONT,
        fontSize: 15,
        fill: m.claimed ? 0x458b3c : 0x5c2e12,
        fontWeight: '900',
      });
      topLabel.anchor.set(0.5);
      topLabel.resolution = 2;
      topLabel.position.set(0, -15);
      box.addChild(topLabel);

      if (m.claimed) {
        const done = new PIXI.Text('✓ 已领', {
          fontFamily: FONT,
          fontSize: 16,
          fill: 0x3b8c3b,
          fontWeight: '900',
        });
        done.anchor.set(0.5);
        done.resolution = 2;
        done.position.set(0, 12);
        box.addChild(done);
      } else {
        const coin = createCoinIcon(11);
        coin.position.set(-28, 12);
        const amt = new PIXI.Text(m.claimable ? '点击领!' : `+${m.rewardCoins}`, {
          fontFamily: FONT,
          fontSize: 15,
          fill: m.claimable ? 0xd94b16 : 0x995318,
          fontWeight: '900',
        });
        amt.anchor.set(0, 0.5);
        amt.resolution = 2;
        amt.position.set(-13, 12);
        box.addChild(coin, amt);
      }

      if (m.claimable) {
        box.eventMode = 'static';
        box.cursor = 'pointer';
        box.hitArea = new PIXI.Rectangle(-boxW / 2, -boxH / 2, boxW, boxH);
        attachStorybookPressScale(box, 1);
        box.on('pointertap', () => {
          AudioManager.playBadgeUnlockSound();
          const res = claimMonthlyJournalMilestone(m.targetDays);
          if (res.ok) {
            this.callbacks.onCoinsChanged();
            this.callbacks.onToast(`领取月度集饮礼：+${res.coinsGranted} 金币！`);
            this.renderModal();
          }
        });
      }
      root.addChild(box);
    });

    return root;
  }

  private buildDayCell(entry: CalendarDayEntry, w: number, h: number, selected: boolean): PIXI.Container {
    const root = new PIXI.Container();
    root.eventMode = 'static';
    root.cursor = 'pointer';
    root.hitArea = new PIXI.Rectangle(-w / 2, -h / 2, w, h);

    const isFuture = entry.status === 'future';
    const isToday = entry.status === 'today';
    const isCleared = entry.status === 'cleared';
    const isCatchupReady = entry.status === 'catchup_unlocked';

    const fill = isToday
      ? 0xffebb0
      : isCleared
        ? 0xe8f7de
        : isCatchupReady
          ? 0xfff7df
          : isFuture
            ? 0xf3eadc
            : 0xfffcf4;
    const stroke = selected
      ? 0xd95614
      : isToday
        ? 0xd97318
        : isCleared
          ? 0x529e4c
          : isFuture
            ? 0xcbb69a
            : 0x9b7148;
    const strokeW = selected ? 3.5 : isToday ? 2.8 : 2;

    const bg = new PIXI.Graphics();
    bg.beginFill(fill, isFuture ? 0.65 : 1);
    bg.lineStyle(strokeW, stroke, 1);
    bg.drawRoundedRect(-w / 2, -h / 2, w, h, 12);
    bg.endFill();
    root.addChild(bg);

    // 日期数字
    const num = new PIXI.Text(String(entry.dayOfMonth), {
      fontFamily: FONT,
      fontSize: 19,
      fill: isFuture ? 0xa38c72 : 0x522a12,
      fontWeight: '900',
    });
    num.anchor.set(0.5);
    num.resolution = 2;
    num.position.set(0, -10);
    root.addChild(num);

    // 底部微状态标签
    let subStr = '补挑';
    let subCol = 0xb86624;
    if (isCleared) {
      subStr = '✓ 已得';
      subCol = 0x358735;
    } else if (isToday) {
      subStr = '今日';
      subCol = 0xc9490c;
    } else if (isCatchupReady) {
      subStr = '可玩';
      subCol = 0x2e8540;
    } else if (isFuture) {
      subStr = '未到';
      subCol = 0xb09b82;
    }
    const sub = new PIXI.Text(subStr, {
      fontFamily: FONT,
      fontSize: 12,
      fill: subCol,
      fontWeight: '900',
    });
    sub.anchor.set(0.5);
    sub.resolution = 2;
    sub.position.set(0, 14);
    root.addChild(sub);

    // 正在游玩的日期右上角小圆点指示
    if (entry.dayOfMonth === this.activePlayingDay) {
      const dot = new PIXI.Graphics();
      dot.beginFill(0xe85a2b, 1);
      dot.lineStyle(1.5, 0xfffef8, 1);
      dot.drawCircle(w / 2 - 8, -h / 2 + 8, 5);
      dot.endFill();
      root.addChild(dot);
    }

    attachStorybookPressScale(root, 1);
    root.on('pointertap', () => {
      AudioManager.playButtonSound();
      this.selectedDay = entry.dayOfMonth;
      this.renderModal();
    });

    return root;
  }

  private buildSelectedDayFooter(
    w: number,
    h: number,
    year: number,
    month: number,
    entry: CalendarDayEntry,
  ): PIXI.Container {
    const root = new PIXI.Container();
    const bg = createStorybookNineSlice(
      entry.status === 'today' ? 'cardHighlight' : 'cardParchment',
      w,
      h,
      { left: 26, top: 24, right: 26, bottom: 24 },
      { fill: 0xfffcf4, stroke: 0x7a4a24, radius: 18 },
    );
    root.addChild(bg);

    const modifier = getDailyModifierForDay(year, month - 1, entry.dayOfMonth);
    const titleStr = `${month}月${entry.dayOfMonth}日 · 「${entry.level.drinkName}」`;
    const title = new PIXI.Text(titleStr, {
      fontFamily: FONT,
      fontSize: 22,
      fill: 0x522810,
      fontWeight: '900',
    });
    title.anchor.set(0, 0.5);
    title.resolution = 2;
    title.position.set(-w / 2 + 20, -48);
    root.addChild(title);

    // 右上角当天特调词条徽章
    const modPill = new PIXI.Graphics();
    const modLabel = new PIXI.Text(`✦ ${modifier.badge}`, {
      fontFamily: FONT,
      fontSize: 14,
      fill: 0xfffef8,
      fontWeight: '900',
    });
    modLabel.anchor.set(0.5);
    modLabel.resolution = 2;
    const modW = Math.ceil(modLabel.width + 22);
    const modX = w / 2 - 20 - modW / 2;
    modPill.beginFill(modifier.accentColor, 1);
    modPill.lineStyle(2, 0x522d18, 1);
    modPill.drawRoundedRect(modX - modW / 2, -60, modW, 26, 13);
    modPill.endFill();
    modLabel.position.set(modX, -47);
    root.addChild(modPill, modLabel);

    // 目标水果摘要 + 词条简述
    const targetDesc = entry.level.targets
      .map((t) => `${FRUIT_MAP[t.fruitId].label}×${t.requiredCount}`)
      .join(' · ');
    const info = new PIXI.Text(`主料：${targetDesc}   |   ${modifier.shortDesc}`, {
      fontFamily: FONT,
      fontSize: 15,
      fill: 0x85532a,
      fontWeight: '800',
    });
    info.anchor.set(0, 0.5);
    info.resolution = 2;
    if (info.width > w - 40) {
      info.scale.set((w - 40) / info.width);
    }
    info.position.set(-w / 2 + 20, -14);
    root.addChild(info);

    // 底部行动按钮区
    const btnY = 38;
    if (entry.status === 'future') {
      const waitTxt = new PIXI.Text(`${month}月${entry.dayOfMonth}日开放「${entry.level.drinkName}」，敬请期待~`, {
        fontFamily: FONT,
        fontSize: 18,
        fill: 0x9c744c,
        fontWeight: '900',
      });
      waitTxt.anchor.set(0.5);
      waitTxt.resolution = 2;
      waitTxt.position.set(0, btnY);
      root.addChild(waitTxt);
    } else if (entry.status === 'missed') {
      const coinBtn = createStorybookButton(`    ${DAILY_JOURNAL_CATCHUP_COIN_COST}金币补挑`, 216, 54, 'orange', 20);
      const miniCoin = createCoinIcon(16);
      miniCoin.position.set(-68, -1);
      coinBtn.addChild(miniCoin);
      coinBtn.position.set(-118, btnY);
      coinBtn.on('pointertap', () => {
        AudioManager.playButtonSound();
        const res = unlockCatchupDayWithCoins(entry.dayOfMonth);
        if (!res.ok) {
          this.callbacks.onToast(res.reason ?? '金币不足');
          return;
        }
        this.callbacks.onCoinsChanged();
        this.close();
        this.callbacks.onPlayDayLevel(entry.level, true);
      });

      const adBtn = createStorybookButton('▶ 看广告补挑', 216, 54, 'green', 20);
      adBtn.position.set(118, btnY);
      adBtn.on('pointertap', () => {
        if (this.adBusy) return;
        AudioManager.playButtonSound();
        void this.handleAdCatchup(entry);
      });
      root.addChild(coinBtn, adBtn);
    } else if (entry.status === 'cleared') {
      const replayBtn = createStorybookButton('再次重温', 210, 54, 'green', 20);
      replayBtn.position.set(-116, btnY);
      replayBtn.on('pointertap', () => {
        AudioManager.playButtonSound();
        this.close();
        this.callbacks.onPlayDayLevel(entry.level, entry.dayOfMonth !== new Date().getDate());
      });

      const recipeBtn = createStorybookButton('查看秘制配方', 210, 54, 'orange', 20);
      recipeBtn.position.set(116, btnY);
      recipeBtn.on('pointertap', () => {
        AudioManager.playButtonSound();
        this.callbacks.onViewRecipe(entry.level);
      });
      root.addChild(replayBtn, recipeBtn);
    } else {
      // today or catchup_unlocked
      const playLabel = entry.dayOfMonth === this.activePlayingDay
        ? '继续当前挑战'
        : entry.status === 'today'
          ? '挑战今日特调'
          : `开始补挑 ${month}月${entry.dayOfMonth}日`;
      const playBtn = createStorybookButton(playLabel, 286, 56, 'green', 22);
      playBtn.position.set(0, btnY);
      playBtn.on('pointertap', () => {
        AudioManager.playButtonSound();
        const isSame = entry.dayOfMonth === this.activePlayingDay;
        this.close();
        if (!isSame) {
          this.callbacks.onPlayDayLevel(entry.level, entry.status === 'catchup_unlocked');
        }
      });
      root.addChild(playBtn);
    }

    return root;
  }

  private async handleAdCatchup(entry: CalendarDayEntry): Promise<void> {
    this.adBusy = true;
    try {
      const result = await showRewardedAd(
        { scene: 'daily_limited_calendar_catchup', levelId: entry.level.themeId },
        DAILY_LIMITED_REWARDED_AD_UNIT_ID,
      );
      if (result !== 'completed' && result !== 'unavailable') {
        this.callbacks.onToast(result === 'skipped' ? '看完广告才能解锁补挑哦' : '广告加载失败，请稍后再试');
        return;
      }
      unlockCatchupDayByAd(entry.dayOfMonth);
      this.close();
      this.callbacks.onPlayDayLevel(entry.level, true);
    } finally {
      this.adBusy = false;
    }
  }
}
