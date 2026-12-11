import * as PIXI from 'pixi.js';
import { BOWL_LEVEL_COUNT } from '@/config/bowlLevels';
import { AudioManager } from '@/core/AudioManager';
import {
  PublishHub,
  STANDARD_WIPE_CONFIRM_BODY,
  STANDARD_WIPE_CONFIRM_TITLE,
} from '@/core/PublishHub';
import {
  getBowlLevelIndex,
  recordBowlBadgeUnlocked,
  setBowlLevelIndex,
} from '@/game/BowlProgress';
import { addCoins, getCoinBalance } from '@/game/Wallet';
import { CloudSyncManager } from '@/managers/CloudSyncManager';
import {
  attachStorybookPressScale,
  createStorybookButton,
  createStorybookCloseButton,
  createStorybookNineSlice,
  preloadStorybookUiKit,
  STORYBOOK_FONT_FAMILY,
} from '@/utils/storybookUiKit';

export interface GmToolsCallbacks {
  onStateMutated: () => void;
  onWipeReloadHome: () => void;
}

function showToast(title: string): void {
  const api = typeof wx !== 'undefined' ? wx : null;
  try {
    api?.showToast?.({ title, icon: 'none', duration: 2200 });
  } catch {
    // ignore outside wechat
  }
}

/**
 * 双轨 GM 独立测试工坊弹窗（严禁放入设置页！仅在 PublishHub.isGmAllowed() === true 时渲染入口并放行）：
 * - 标配「一键清档（本地双槽 + 远程云端 wipeEpoch 全清）」带二次防误触确认；
 * - 提供跳关、解锁模式、测试金币与远程配置刷新等开发/QA 高频工具。
 */
export class GmToolsOverlay extends PIXI.Container {
  private readonly screenW: number;
  private readonly screenH: number;
  private readonly callbacks: GmToolsCallbacks;
  private readonly panelRoot = new PIXI.Container();
  private readonly confirmRoot = new PIXI.Container();
  private statusText!: PIXI.Text;
  private feedbackText!: PIXI.Text;
  private wiping = false;

  constructor(width: number, height: number, callbacks: GmToolsCallbacks) {
    super();
    this.screenW = width;
    this.screenH = height;
    this.callbacks = callbacks;
    this.visible = false;
    this.zIndex = 20160;
    this.eventMode = 'static';

    const dim = new PIXI.Graphics();
    dim.beginFill(0x201209, 0.64);
    dim.drawRect(0, 0, width, height);
    dim.endFill();
    dim.eventMode = 'static';
    dim.on('pointertap', (e) => {
      e.stopPropagation();
      if (!this.confirmRoot.visible && !this.wiping) {
        this.close();
      }
    });
    this.addChild(dim);

    this.panelRoot.position.set(Math.round(width / 2), Math.round(height / 2));
    this.panelRoot.eventMode = 'static';
    this.panelRoot.on('pointertap', (e) => e.stopPropagation());
    this.addChild(this.panelRoot);

    this.confirmRoot.position.set(Math.round(width / 2), Math.round(height / 2));
    this.confirmRoot.visible = false;
    this.confirmRoot.eventMode = 'static';
    this.confirmRoot.on('pointertap', (e) => e.stopPropagation());
    this.addChild(this.confirmRoot);

    this.buildPanel();
    this.buildWipeConfirmDialog();
    void preloadStorybookUiKit().then(() => {
      if (!this.destroyed) {
        this.rebuildPanel();
      }
    });
  }

  open(): void {
    if (!PublishHub.isGmAllowed()) {
      return;
    }
    this.confirmRoot.visible = false;
    this.rebuildPanel();
    this.visible = true;
    this.refreshStatus();
  }

  private rebuildPanel(): void {
    const old = this.panelRoot.removeChildren();
    for (const c of old) {
      if (!c.destroyed) c.destroy({ children: true });
    }
    this.buildPanel();
    this.refreshStatus();
  }

  close(): void {
    this.confirmRoot.visible = false;
    this.visible = false;
  }

  private buildPanel(): void {
    const panelW = Math.min(540, this.screenW - 56);
    const panelH = 560;

    const frame = createStorybookNineSlice(
      'panelWoodFrame',
      panelW,
      panelH,
      { left: 64, top: 64, right: 64, bottom: 64 },
      { fill: 0xfff7e6, stroke: 0x522d18, radius: 32, strokeWidth: 6 },
    );
    this.panelRoot.addChild(frame);

    const plaque = createStorybookNineSlice(
      'titlePlaque',
      300,
      82,
      { left: 56, top: 22, right: 56, bottom: 22 },
      { fill: 0xfff5db, stroke: 0x522d18, radius: 22, strokeWidth: 6 },
    );
    plaque.position.set(0, -panelH / 2 + 8);
    this.panelRoot.addChild(plaque);

    const title = new PIXI.Text('GM 工坊', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 34,
      fill: 0xffe45c,
      fontWeight: '900',
      stroke: 0x592c14,
      strokeThickness: 7,
      lineJoin: 'round',
    });
    title.anchor.set(0.5);
    title.resolution = 2;
    title.position.set(0, -panelH / 2 + 7);
    this.panelRoot.addChild(title);

    const closeBtn = createStorybookCloseButton(56, () => {
      if (this.wiping) return;
      AudioManager.playButtonSound();
      this.close();
    });
    closeBtn.position.set(panelW / 2 - 14, -panelH / 2 + 12);
    this.panelRoot.addChild(closeBtn);

    // 实时状态摘要卡片
    const cardW = panelW - 72;
    const card = createStorybookNineSlice(
      'cardParchment',
      cardW,
      78,
      { left: 26, top: 22, right: 26, bottom: 22 },
      { fill: 0xfffcf4, stroke: 0x7a4a24, radius: 16 },
    );
    card.position.set(0, -panelH / 2 + 114);
    this.panelRoot.addChild(card);

    this.statusText = new PIXI.Text('', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 20,
      fill: 0x5b3015,
      fontWeight: '800',
      align: 'center',
      lineHeight: 28,
    });
    this.statusText.anchor.set(0.5);
    this.statusText.resolution = 2;
    this.statusText.position.set(0, -panelH / 2 + 114);
    this.panelRoot.addChild(this.statusText);

    // 快捷调试按钮 2x2
    const btnW = Math.floor((cardW - 18) / 2);
    const btnH = 66;
    const colOffset = btnW / 2 + 9;
    const row1Y = -panelH / 2 + 206;
    const row2Y = row1Y + btnH + 16;

    const addCoinBtn = createStorybookButton('+200 金币', btnW, btnH, 'orange', 22);
    addCoinBtn.position.set(-colOffset, row1Y);
    addCoinBtn.on('pointertap', () => {
      if (!PublishHub.isGmAllowed()) return;
      AudioManager.playButtonSound();
      addCoins(200);
      this.refreshStatus('已发放 200 测试金币');
      this.callbacks.onStateMutated();
    });

    const nextLvBtn = createStorybookButton('关卡 +1', btnW, btnH, 'green', 22);
    nextLvBtn.position.set(colOffset, row1Y);
    nextLvBtn.on('pointertap', () => {
      if (!PublishHub.isGmAllowed()) return;
      AudioManager.playButtonSound();
      const cur = getBowlLevelIndex();
      const next = Math.min(BOWL_LEVEL_COUNT - 1, cur + 1);
      recordBowlBadgeUnlocked(cur + 1);
      setBowlLevelIndex(next);
      this.refreshStatus(`已推进至第 ${next + 1} 关`);
      this.callbacks.onStateMutated();
    });

    const unlockAllModesBtn = createStorybookButton('解锁全玩法', btnW, btnH, 'green', 21);
    unlockAllModesBtn.position.set(-colOffset, row2Y);
    unlockAllModesBtn.on('pointertap', () => {
      if (!PublishHub.isGmAllowed()) return;
      AudioManager.playButtonSound();
      recordBowlBadgeUnlocked(8);
      setBowlLevelIndex(8);
      this.refreshStatus('已解锁每日限定 / 果切 / 果茶店');
      this.callbacks.onStateMutated();
    });

    const refreshCfgBtn = createStorybookButton('刷新远程配置', btnW, btnH, 'orange', 20);
    refreshCfgBtn.position.set(colOffset, row2Y);
    refreshCfgBtn.on('pointertap', () => {
      if (!PublishHub.isGmAllowed()) return;
      AudioManager.playButtonSound();
      this.refreshStatus('正在刷新远程配置...');
      void PublishHub.syncRemoteManageConfig().then((ok) => {
        if (!this.destroyed) {
          this.refreshStatus(ok ? '远程配置已刷新' : '远程配置刷新失败');
        }
      });
    });

    this.panelRoot.addChild(addCoinBtn, nextLvBtn, unlockAllModesBtn, refreshCfgBtn);

    // 标配红底警示按钮：一键清档（本地双槽 + 远程云端全清）
    const wipeY = row2Y + btnH + 34;
    const wipeBtn = this.createDangerButton('一键清档（本地+云端）', cardW, 74, () => {
      if (!PublishHub.isGmAllowed() || this.wiping) return;
      AudioManager.playButtonSound();
      this.confirmRoot.visible = true;
    });
    wipeBtn.position.set(0, wipeY);
    this.panelRoot.addChild(wipeBtn);

    this.feedbackText = new PIXI.Text('清档会同步清除本地主备双槽、云端存档与引导记录', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 17,
      fill: 0x8a5634,
      fontWeight: '700',
      align: 'center',
      wordWrap: true,
      wordWrapWidth: cardW,
    });
    this.feedbackText.anchor.set(0.5);
    this.feedbackText.resolution = 2;
    this.feedbackText.position.set(0, panelH / 2 - 44);
    this.panelRoot.addChild(this.feedbackText);
  }

  private buildWipeConfirmDialog(): void {
    const scrim = new PIXI.Graphics();
    scrim.beginFill(0x0e0704, 0.62);
    scrim.drawRect(-this.screenW, -this.screenH, this.screenW * 2, this.screenH * 2);
    scrim.endFill();
    this.confirmRoot.addChild(scrim);

    const w = Math.min(480, this.screenW - 76);
    const h = 340;
    const box = new PIXI.Graphics();
    box.beginFill(0xfff9ee, 1);
    box.lineStyle(5, 0x9e2b25, 1);
    box.drawRoundedRect(-w / 2, -h / 2, w, h, 26);
    box.endFill();
    this.confirmRoot.addChild(box);

    const heading = new PIXI.Text(STANDARD_WIPE_CONFIRM_TITLE, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 28,
      fill: 0x9e2b25,
      fontWeight: '900',
    });
    heading.anchor.set(0.5);
    heading.resolution = 2;
    heading.position.set(0, -h / 2 + 48);
    this.confirmRoot.addChild(heading);

    const body = new PIXI.Text(STANDARD_WIPE_CONFIRM_BODY, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 20,
      fill: 0x4d2a14,
      fontWeight: '700',
      align: 'center',
      lineHeight: 30,
      wordWrap: true,
      wordWrapWidth: w - 56,
    });
    body.anchor.set(0.5);
    body.resolution = 2;
    body.position.set(0, -6);
    this.confirmRoot.addChild(body);

    const cancelBtn = createStorybookButton('取消', 174, 62, 'green', 22);
    cancelBtn.position.set(-100, h / 2 - 58);
    cancelBtn.on('pointertap', () => {
      if (this.wiping) return;
      AudioManager.playButtonSound();
      this.confirmRoot.visible = false;
    });

    const okBtn = this.createDangerButton('确认清档', 174, 62, () => {
      if (this.wiping) return;
      AudioManager.playButtonSound();
      void this.executeWipe();
    });
    okBtn.position.set(100, h / 2 - 58);

    this.confirmRoot.addChild(cancelBtn, okBtn);
  }

  private async executeWipe(): Promise<void> {
    if (!PublishHub.isGmAllowed() || this.wiping) {
      return;
    }
    this.wiping = true;
    this.confirmRoot.visible = false;
    this.feedbackText.text = '正在清空本地双槽与云端存档...';
    try {
      const res = await PublishHub.gmWipeAllSave(() => {
        this.callbacks.onWipeReloadHome();
      });
      if (!this.destroyed) {
        this.refreshStatus(res.message);
        showToast(res.ok ? '已彻底清档并重置回第 1 关' : res.message);
        if (res.ok) {
          this.close();
        }
      }
    } finally {
      this.wiping = false;
    }
  }

  private refreshStatus(feedback?: string): void {
    const lv = getBowlLevelIndex() + 1;
    const coins = getCoinBalance();
    const gmState = PublishHub.getManageState();
    const roleTag = gmState.remoteGmEnabled ? `远程GM(${gmState.scope})` : '本地模拟器';
    this.statusText.text = `第 ${lv} 关  ·  金币 ${coins}  ·  ${roleTag}\n云存档：${CloudSyncManager.statusSummary}`;
    if (feedback) {
      this.feedbackText.text = feedback;
    }
  }

  private createDangerButton(label: string, w: number, h: number, onTap: () => void): PIXI.Container {
    const btn = new PIXI.Container();
    btn.eventMode = 'static';
    btn.cursor = 'pointer';
    btn.hitArea = new PIXI.Rectangle(-w / 2, -h / 2, w, h);

    const shadow = new PIXI.Graphics();
    shadow.beginFill(0x4a120d, 0.3);
    shadow.drawRoundedRect(-w / 2 + 2, -h / 2 + 5, w, h, h / 2);
    shadow.endFill();

    const bg = new PIXI.Graphics();
    bg.beginFill(0xd94336, 1);
    bg.lineStyle(4, 0x5c1812, 1);
    bg.drawRoundedRect(-w / 2, -h / 2, w, h, h / 2);
    bg.endFill();
    bg.lineStyle(0);
    bg.beginFill(0xffffff, 0.22);
    bg.drawRoundedRect(-w / 2 + 16, -h / 2 + 7, w - 32, Math.max(12, h * 0.34), h / 4);
    bg.endFill();

    const txt = new PIXI.Text(label, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 22,
      fill: 0xfffef8,
      fontWeight: '900',
      stroke: 0x63150f,
      strokeThickness: 5,
      lineJoin: 'round',
    });
    txt.anchor.set(0.5);
    txt.position.set(0, -1);
    txt.resolution = 2;

    btn.addChild(shadow, bg, txt);
    attachStorybookPressScale(btn, 1);
    btn.on('pointertap', (e) => {
      e.stopPropagation();
      onTap();
    });
    return btn;
  }
}
