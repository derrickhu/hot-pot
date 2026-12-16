import * as PIXI from 'pixi.js';
import type { DailyThemeLevelDef } from '@/config/dailyLimitedLevels';
import { FRUIT_MAP } from '@/config/fruits';
import { AudioManager } from '@/core/AudioManager';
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
import { createStorybookVideoIcon } from '@/gameobjects/FruitSliceModals';
import { recordDailyAdMilestoneView } from '@/game/DailyAdMilestoneState';
import { showRewardedAd } from '@/utils/rewardedAd';
import {
  createStorybookCtaPill,
  createStorybookRibbonBadge,
  createTallStorybookBoardShell,
  getStorybookModalV2Tex,
  preloadStorybookModalBoardsV2,
} from '@/utils/storybookModalBoards';
import {
  attachStorybookPressScale,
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
  private readonly shellRoot = new PIXI.Container();
  private readonly callbacks: DailyJournalCalendarCallbacks;
  private selectedDay: number = new Date().getDate();
  private activePlayingDay: number = new Date().getDate();
  private adBusy = false;

  constructor(callbacks: DailyJournalCalendarCallbacks) {
    super();
    this.callbacks = callbacks;
    this.visible = false;
    this.eventMode = 'static';
    this.addChild(this.shellRoot);
  }

  open(currentPlayingDay: number): void {
    this.activePlayingDay = currentPlayingDay;
    this.selectedDay = currentPlayingDay;
    this.visible = true;
    this.renderModal();
    void preloadStorybookModalBoardsV2().then(() => {
      if (this.visible) {
        this.renderModal();
      }
    });
  }

  close(): void {
    if (!this.visible) return;
    this.visible = false;
    destroyChildren(this.shellRoot);
    this.callbacks.onClose?.();
  }

  private renderModal(): void {
    destroyChildren(this.shellRoot);
    const summary = getMonthlyJournalSummary();
    if (this.selectedDay < 1 || this.selectedDay > summary.daysInMonth) {
      this.selectedDay = summary.todayDay;
    }

    const { root, stage } = createTallStorybookBoardShell(
      `${summary.month}月特调手账`,
      () => {
        AudioManager.playButtonSound();
        this.close();
      },
      true,
      true,
    );
    this.shellRoot.addChild(root);

    const innerW = 508;
    const rows = Math.ceil(summary.daysInMonth / 7);
    const cellGap = 6;
    const cellW = Math.floor((innerW - cellGap * 6) / 7);
    const cellH = rows <= 5 ? 54 : 46;

    // ================== 区块 1：月度里程碑集饮栏 ==================
    const milestoneBar = this.buildMilestoneBar(innerW, 76, summary);
    milestoneBar.position.set(0, -252);
    stage.addChild(milestoneBar);

    // ================== 区块 2：7列手绘陶瓷月历网格 ==================
    const legend = new PIXI.Text(
      `本月已集 ${summary.clearedCount}/${summary.daysInMonth} 杯 · 点选往日可补挑入图鉴`,
      {
        fontFamily: FONT,
        fontSize: 15,
        fill: 0x85532a,
        fontWeight: '800',
      },
    );
    legend.anchor.set(0.5);
    legend.resolution = 2;
    legend.position.set(0, -198);
    stage.addChild(legend);

    const gridTopY = -180;
    const totalGridW = cellW * 7 + cellGap * 6;
    const startX = -totalGridW / 2;
    summary.days.forEach((entry, idx) => {
      const col = idx % 7;
      const row = Math.floor(idx / 7);
      const cx = startX + col * (cellW + cellGap) + cellW / 2;
      const cy = gridTopY + row * (cellH + cellGap) + cellH / 2;
      const cell = this.buildDayCell(entry, cellW, cellH, entry.dayOfMonth === this.selectedDay);
      cell.position.set(cx, cy);
      stage.addChild(cell);
    });

    // ================== 区块 3：选中日期饮品详情 + 行动操作卡 ==================
    const gridBottomY = gridTopY + rows * cellH + (rows - 1) * cellGap;
    const footerH = 196;
    const footerCenterY = Math.min(238, gridBottomY + 14 + footerH / 2);
    const selectedEntry = summary.days[this.selectedDay - 1] ?? summary.days[0]!;
    const footer = this.buildSelectedDayFooter(innerW, footerH, summary.year, summary.month, selectedEntry);
    footer.position.set(0, footerCenterY);
    stage.addChild(footer);
  }

  private buildMilestoneBar(
    w: number,
    h: number,
    summary: ReturnType<typeof getMonthlyJournalSummary>,
  ): PIXI.Container {
    const root = new PIXI.Container();
    const stripTex = getStorybookModalV2Tex('questStrip');
    if (stripTex) {
      const sp = new PIXI.Sprite(stripTex);
      sp.anchor.set(0.5);
      sp.width = w;
      sp.height = h;
      root.addChild(sp);
    } else {
      const bg = new PIXI.Graphics();
      bg.beginFill(0xfffaf0);
      bg.lineStyle(2.5, 0xc99c6b, 1);
      bg.drawRoundedRect(-w / 2, -h / 2, w, h, 16);
      bg.endFill();
      root.addChild(bg);
    }

    const leftTitle = new PIXI.Text('月度集饮礼', {
      fontFamily: FONT,
      fontSize: 18,
      fill: 0x5c2e12,
      fontWeight: '900',
    });
    leftTitle.anchor.set(0, 0.5);
    leftTitle.resolution = 2;
    leftTitle.position.set(-w / 2 + 16, -12);
    root.addChild(leftTitle);

    const progressTxt = new PIXI.Text(`已集 ${summary.clearedCount} 杯`, {
      fontFamily: FONT,
      fontSize: 15,
      fill: 0xb85814,
      fontWeight: '900',
    });
    progressTxt.anchor.set(0, 0.5);
    progressTxt.resolution = 2;
    progressTxt.position.set(-w / 2 + 16, 14);
    root.addChild(progressTxt);

    // 右侧 3 档手绘里程碑瓷卡
    const boxW = 114;
    const boxH = 56;
    const gap = 8;
    const rightEnd = w / 2 - 14;
    const sealTex = getStorybookModalV2Tex('sealCheck');
    summary.milestones.forEach((m, idx) => {
      const bx = rightEnd - (summary.milestones.length - 1 - idx) * (boxW + gap) - boxW / 2;
      const box = new PIXI.Container();
      box.position.set(bx, 0);

      const tileTex = getStorybookModalV2Tex(
        m.claimed ? 'cardClaimed' : m.claimable ? 'cardActive' : 'cardNormal',
      );
      if (tileTex) {
        const tsp = new PIXI.Sprite(tileTex);
        tsp.anchor.set(0.5);
        tsp.width = boxW;
        tsp.height = boxH;
        box.addChild(tsp);
      } else {
        const cardBg = new PIXI.Graphics();
        cardBg.beginFill(m.claimable ? 0xffeeb3 : m.claimed ? 0xeef2e6 : 0xf7ecd6, 1);
        cardBg.drawRoundedRect(-boxW / 2, -boxH / 2, boxW, boxH, 12);
        cardBg.endFill();
        box.addChild(cardBg);
      }

      const topLabel = new PIXI.Text(m.label, {
        fontFamily: FONT,
        fontSize: 14,
        fill: m.claimed ? 0x458b3c : 0x5c2e12,
        fontWeight: '900',
      });
      topLabel.anchor.set(0.5);
      topLabel.resolution = 2;
      topLabel.position.set(0, -12);
      box.addChild(topLabel);

      if (m.claimed) {
        if (sealTex) {
          const seal = new PIXI.Sprite(sealTex);
          seal.anchor.set(0.5);
          const sc = 20 / Math.max(sealTex.width, sealTex.height);
          seal.scale.set(sc);
          seal.position.set(-22, 11);
          box.addChild(seal);
        }
        const done = new PIXI.Text('已领', {
          fontFamily: FONT,
          fontSize: 14,
          fill: 0x3b8c3b,
          fontWeight: '900',
        });
        done.anchor.set(0.5);
        done.resolution = 2;
        done.position.set(sealTex ? 8 : 0, 11);
        box.addChild(done);
      } else {
        const coin = createCoinIcon(10);
        coin.position.set(-24, 11);
        const amt = new PIXI.Text(m.claimable ? '点击领!' : `+${m.rewardCoins}`, {
          fontFamily: FONT,
          fontSize: 14,
          fill: m.claimable ? 0xd94b16 : 0x995318,
          fontWeight: '900',
        });
        amt.anchor.set(0, 0.5);
        amt.resolution = 2;
        amt.position.set(-10, 11);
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

    const tileKey = isToday || selected
      ? 'cardActive'
      : isCleared
        ? 'cardClaimed'
        : 'cardNormal';
    const tileTex = getStorybookModalV2Tex(tileKey);
    if (tileTex) {
      const sp = new PIXI.Sprite(tileTex);
      sp.anchor.set(0.5);
      sp.width = w;
      sp.height = h;
      sp.alpha = isFuture ? 0.6 : 1;
      root.addChild(sp);
    } else {
      const bg = new PIXI.Graphics();
      bg.beginFill(isToday ? 0xffebb0 : isCleared ? 0xe8f7de : 0xfffcf4, isFuture ? 0.65 : 1);
      bg.lineStyle(selected ? 3 : 2, selected ? 0xd95614 : 0xb58f63, 1);
      bg.drawRoundedRect(-w / 2, -h / 2, w, h, 10);
      bg.endFill();
      root.addChild(bg);
    }

    if (selected) {
      const selRing = new PIXI.Graphics();
      selRing.lineStyle(3.2, 0xd95614, 0.95);
      selRing.drawRoundedRect(-w / 2 + 1, -h / 2 + 1, w - 2, h - 2, 11);
      root.addChild(selRing);
    }

    // 日期数字
    const num = new PIXI.Text(String(entry.dayOfMonth), {
      fontFamily: FONT,
      fontSize: h >= 52 ? 18 : 16,
      fill: isFuture ? 0xa38c72 : 0x522a12,
      fontWeight: '900',
    });
    num.anchor.set(0.5);
    num.resolution = 2;
    num.position.set(0, -9);
    root.addChild(num);

    // 底部微状态标签（已通关叠加迷你手绘绿勾印章）
    if (isCleared) {
      const sealTex = getStorybookModalV2Tex('sealCheck');
      if (sealTex) {
        const seal = new PIXI.Sprite(sealTex);
        seal.anchor.set(0.5);
        const sc = 16 / Math.max(sealTex.width, sealTex.height);
        seal.scale.set(sc);
        seal.position.set(-14, 12);
        root.addChild(seal);
      }
      const sub = new PIXI.Text('已得', {
        fontFamily: FONT,
        fontSize: 11,
        fill: 0x358735,
        fontWeight: '900',
      });
      sub.anchor.set(0.5);
      sub.resolution = 2;
      sub.position.set(sealTex ? 8 : 0, 12);
      root.addChild(sub);
    } else {
      let subStr = '补挑';
      let subCol = 0xb86624;
      if (isToday) {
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
        fontSize: 11,
        fill: subCol,
        fontWeight: '900',
      });
      sub.anchor.set(0.5);
      sub.resolution = 2;
      sub.position.set(0, 12);
      root.addChild(sub);
    }

    // 正在游玩的日期右上角小圆点指示
    if (entry.dayOfMonth === this.activePlayingDay) {
      const dot = new PIXI.Graphics();
      dot.beginFill(0xe85a2b, 1);
      dot.lineStyle(1.5, 0xfffef8, 1);
      dot.drawCircle(w / 2 - 7, -h / 2 + 7, 4.5);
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
    const cardTex = getStorybookModalV2Tex('cardNormal');
    if (cardTex) {
      const sp = new PIXI.Sprite(cardTex);
      sp.anchor.set(0.5);
      sp.width = w;
      sp.height = h;
      root.addChild(sp);
    } else {
      const bg = new PIXI.Graphics();
      bg.beginFill(0xfffcf4);
      bg.lineStyle(2.5, 0xc99c6b, 1);
      bg.drawRoundedRect(-w / 2, -h / 2, w, h, 18);
      bg.endFill();
      root.addChild(bg);
    }

    const modifier = getDailyModifierForDay(year, month - 1, entry.dayOfMonth);
    const titleStr = `${month}月${entry.dayOfMonth}日 · 「${entry.level.drinkName}」`;
    const title = new PIXI.Text(titleStr, {
      fontFamily: FONT,
      fontSize: 21,
      fill: 0x522810,
      fontWeight: '900',
    });
    title.anchor.set(0, 0.5);
    title.resolution = 2;
    if (title.width > w - 160) {
      title.scale.set((w - 160) / title.width);
    }
    title.position.set(-w / 2 + 20, -54);
    root.addChild(title);

    // 右上角手绘鎏金缎带词条徽章（淘汰旧程序红框）
    const modBadge = createStorybookRibbonBadge(modifier.badge, 118, 32, 13);
    modBadge.position.set(w / 2 - 74, -54);
    root.addChild(modBadge);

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
    info.position.set(-w / 2 + 20, -16);
    root.addChild(info);

    // 底部手绘立体行动钮（杜绝 Unicode ▶ 表情符号！）
    const btnY = 44;
    if (entry.status === 'future') {
      const waitTxt = new PIXI.Text(`${month}月${entry.dayOfMonth}日开放「${entry.level.drinkName}」，敬请期待~`, {
        fontFamily: FONT,
        fontSize: 17,
        fill: 0x9c744c,
        fontWeight: '900',
      });
      waitTxt.anchor.set(0.5);
      waitTxt.resolution = 2;
      waitTxt.position.set(0, btnY);
      root.addChild(waitTxt);
    } else if (entry.status === 'missed') {
      const miniCoin = createCoinIcon(15);
      const coinBtn = createStorybookCtaPill(
        `${DAILY_JOURNAL_CATCHUP_COIN_COST}金币补挑`,
        220,
        56,
        'orange',
        () => {
          AudioManager.playButtonSound();
          const res = unlockCatchupDayWithCoins(entry.dayOfMonth);
          if (!res.ok) {
            this.callbacks.onToast(res.reason ?? '金币不足');
            return;
          }
          this.callbacks.onCoinsChanged();
          this.close();
          this.callbacks.onPlayDayLevel(entry.level, true);
        },
        { fontSize: 19, leftIcon: miniCoin },
      );
      coinBtn.position.set(-118, btnY);

      const adBtn = createStorybookCtaPill(
        '看广告补挑',
        220,
        56,
        'green',
        () => {
          if (this.adBusy) return;
          AudioManager.playButtonSound();
          void this.handleAdCatchup(entry);
        },
        { fontSize: 19, leftIcon: createStorybookVideoIcon(0.88) },
      );
      adBtn.position.set(118, btnY);
      root.addChild(coinBtn, adBtn);
    } else if (entry.status === 'cleared') {
      const replayBtn = createStorybookCtaPill('再次重温', 214, 56, 'green', () => {
        AudioManager.playButtonSound();
        this.close();
        this.callbacks.onPlayDayLevel(entry.level, entry.dayOfMonth !== new Date().getDate());
      }, { fontSize: 20 });
      replayBtn.position.set(-116, btnY);

      const recipeBtn = createStorybookCtaPill('查看秘制配方', 214, 56, 'orange', () => {
        AudioManager.playButtonSound();
        this.callbacks.onViewRecipe(entry.level);
      }, { fontSize: 20 });
      recipeBtn.position.set(116, btnY);
      root.addChild(replayBtn, recipeBtn);
    } else {
      const playLabel = entry.dayOfMonth === this.activePlayingDay
        ? '继续当前挑战'
        : entry.status === 'today'
          ? '挑战今日特调'
          : `开始补挑 ${month}月${entry.dayOfMonth}日`;
      const playBtn = createStorybookCtaPill(playLabel, 286, 58, 'green', () => {
        AudioManager.playButtonSound();
        const isSame = entry.dayOfMonth === this.activePlayingDay;
        this.close();
        if (!isSame) {
          this.callbacks.onPlayDayLevel(entry.level, entry.status === 'catchup_unlocked');
        }
      }, { fontSize: 22 });
      playBtn.position.set(0, btnY);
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
      if (result === 'unavailable') {
        recordDailyAdMilestoneView();
      }
      unlockCatchupDayByAd(entry.dayOfMonth);
      this.close();
      this.callbacks.onPlayDayLevel(entry.level, true);
    } finally {
      this.adBusy = false;
    }
  }
}
