import * as PIXI from 'pixi.js';
import { FiveTapTrigger, defaultWxPrivacyGate } from '@gp/publish-sdk';
import { AudioManager } from '@/core/AudioManager';
import { Haptics } from '@/core/Haptics';
import { PublishHub } from '@/core/PublishHub';
import { BOWL_IMAGES_ROOT } from '@/config/bowlAssets';
import {
  attachStorybookPressScale,
  createStorybookButton,
  createStorybookCloseButton,
  createStorybookNineSlice,
  preloadStorybookUiKit,
  STORYBOOK_FONT_FAMILY,
} from '@/utils/storybookUiKit';
import { shareGame } from '@/utils/wechatShare';

export const BOWL_PAUSE_PANEL_TEXTURE_KEY = 'bowl_pause_panel_three_buttons';
export const BOWL_PAUSE_PANEL_ASSET = `${BOWL_IMAGES_ROOT}/bowl_pause_panel_three_buttons.png`;

export interface SettingsPauseCallbacks {
  onReplay: () => void;
  onHome: () => void;
  onContinue: () => void;
  onOpenDiagnostic?: () => void;
}

export interface SettingsPauseOptions {
  mode?: 'full' | 'home';
}

function showToast(title: string): void {
  const api = typeof wx !== 'undefined' ? wx : null;
  try {
    api?.showToast?.({ title, icon: 'none' });
  } catch {
    // ignore outside wechat
  }
}

/**
 * 设置 / 暂停面板：
 * - 主页模式（mode='home'）：暖木手绘粗墨线风格，面向玩家纯净四区：
 *   1. 玩家 ID + 一键复制（中性短码，绝不暴露 OpenID/UnionID/GM）
 *   2. 背景音乐 / 游戏音效 / 触感震动 3 行开关
 *   3. 隐私保护授权 + 分享好友（绝不外露手动云同步按钮）
 *   4. 底部整行纯净动态版本号（静默绑定 FiveTapTrigger 3 秒 5 连点唤起账号诊断窗，绝无 GM/Debug 按钮）
 * - 局内模式（mode='full'）：保持原手绘剪贴板三钮图。
 */
export class SettingsPauseOverlay extends PIXI.Container {
  private readonly musicOn = { value: AudioManager.isMusicEnabled() };
  private readonly soundOn = { value: AudioManager.isSoundEnabled() };
  private readonly vibrateOn = { value: Haptics.isEnabled() };
  private readonly pausePanelSprite = new PIXI.Sprite(PIXI.Texture.EMPTY);
  private readonly homeContentRoot = new PIXI.Container();
  private readonly fiveTap = new FiveTapTrigger(5, 3000);
  private readonly isHomeMode: boolean;
  private readonly panelScreenW: number;
  private readonly panelScreenH: number;
  private readonly callbacks: SettingsPauseCallbacks;

  constructor(
    width: number,
    height: number,
    callbacks: SettingsPauseCallbacks,
    options: SettingsPauseOptions = {},
  ) {
    super();
    this.visible = false;
    this.zIndex = 20050;
    this.eventMode = 'static';
    this.isHomeMode = options.mode === 'home';
    this.panelScreenW = width;
    this.panelScreenH = height;
    this.callbacks = callbacks;

    const dim = new PIXI.Graphics();
    dim.beginFill(0x28160b, 0.56);
    dim.drawRect(0, 0, width, height);
    dim.endFill();
    dim.eventMode = 'static';
    dim.on('pointertap', (e) => {
      e.stopPropagation();
      if (this.isHomeMode) {
        AudioManager.playButtonSound();
        this.visible = false;
        this.callbacks.onContinue();
      }
    });
    this.addChild(dim);

    if (!this.isHomeMode) {
      this.addArtworkPausePanel(width, height, callbacks);
      return;
    }

    this.homeContentRoot.eventMode = 'static';
    this.homeContentRoot.on('pointertap', (e) => e.stopPropagation());
    this.addChild(this.homeContentRoot);
    this.renderHomeStorybookSettings();
    void preloadStorybookUiKit().then(() => {
      if (!this.destroyed) {
        this.renderHomeStorybookSettings();
      }
    });
  }

  openHomeSettings(): void {
    this.musicOn.value = AudioManager.isMusicEnabled();
    this.soundOn.value = AudioManager.isSoundEnabled();
    this.vibrateOn.value = Haptics.isEnabled();
    this.fiveTap.reset();
    if (this.isHomeMode && !this.destroyed) {
      this.renderHomeStorybookSettings();
    }
    this.visible = true;
  }

  refreshStorybookArt(): void {
    if (this.isHomeMode && !this.destroyed) {
      this.renderHomeStorybookSettings();
    }
  }

  private renderHomeStorybookSettings(): void {
    const old = this.homeContentRoot.removeChildren();
    for (const c of old) {
      if (!c.destroyed) {
        c.destroy({ children: true });
      }
    }

    const panelW = Math.min(528, this.panelScreenW - 56);
    const panelH = 602;
    this.homeContentRoot.position.set(
      Math.round(this.panelScreenW / 2),
      Math.round(this.panelScreenH / 2 - 4),
    );

    // 1. 暖木手绘粗墨线外框 + 水彩手账底纸
    const frame = createStorybookNineSlice(
      'panelWoodFrame',
      panelW,
      panelH,
      { left: 64, top: 64, right: 64, bottom: 64 },
      { fill: 0xfff7e6, stroke: 0x522d18, radius: 34, strokeWidth: 6 },
    );
    this.homeContentRoot.addChild(frame);

    // 2. 顶部手绘木质招牌匾额
    const plaqueW = 286;
    const plaqueH = 84;
    const plaqueY = -panelH / 2 + 8;
    const plaque = createStorybookNineSlice(
      'titlePlaque',
      plaqueW,
      plaqueH,
      { left: 56, top: 22, right: 56, bottom: 22 },
      { fill: 0xfff5db, stroke: 0x522d18, radius: 24, strokeWidth: 6 },
    );
    plaque.position.set(0, plaqueY);
    this.homeContentRoot.addChild(plaque);

    const title = new PIXI.Text('设置', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 36,
      fill: 0xffe45c,
      fontWeight: '900',
      stroke: 0x592c14,
      strokeThickness: 7,
      lineJoin: 'round',
    });
    title.anchor.set(0.5);
    title.resolution = 2;
    title.position.set(0, plaqueY - 1);
    this.homeContentRoot.addChild(title);

    // 3. 右上角手绘珊瑚红陶瓷关闭按钮
    const closeBtn = createStorybookCloseButton(58, () => {
      AudioManager.playButtonSound();
      this.visible = false;
      this.callbacks.onContinue();
    });
    closeBtn.position.set(panelW / 2 - 14, -panelH / 2 + 12);
    this.homeContentRoot.addChild(closeBtn);

    const rowW = panelW - 72;

    // 4. Zone 1：中性玩家 ID 卡 + 一键复制按钮
    const idCardH = 76;
    const idCardY = -panelH / 2 + 114;
    const idCard = this.createPlayerIdRow(rowW, idCardH);
    idCard.position.set(0, idCardY);
    this.homeContentRoot.addChild(idCard);

    // 5. Zone 2：三行手绘手账卡片开关（背景音乐 / 游戏音效 / 触感震动）
    const rowH = 68;
    const rowGap = 12;
    const rows: Array<{
      label: string;
      iconColor: number;
      iconGlyph: string;
      state: { value: boolean };
      onChange: (enabled: boolean) => void;
    }> = [
      {
        label: '背景音乐',
        iconColor: 0xffa630,
        iconGlyph: '♪',
        state: this.musicOn,
        onChange: (enabled) => AudioManager.setMusicEnabled(enabled),
      },
      {
        label: '游戏音效',
        iconColor: 0x5ec23c,
        iconGlyph: '♬',
        state: this.soundOn,
        onChange: (enabled) => AudioManager.setSoundEnabled(enabled),
      },
      {
        label: '触感震动',
        iconColor: 0xec6d4a,
        iconGlyph: '✦',
        state: this.vibrateOn,
        onChange: (enabled) => {
          Haptics.setEnabled(enabled);
          if (enabled) {
            Haptics.light();
          }
        },
      },
    ];

    const toggleStartY = idCardY + idCardH / 2 + 16 + rowH / 2;
    rows.forEach((item, idx) => {
      const row = this.createStorybookToggleRow(
        rowW,
        rowH,
        item.label,
        item.iconColor,
        item.iconGlyph,
        item.state,
        item.onChange,
      );
      row.position.set(0, toggleStartY + idx * (rowH + rowGap));
      this.homeContentRoot.addChild(row);
    });

    // 6. Zone 3：合规与社交双钮行（隐私保护 + 分享好友；云档后台静默同步不外露）
    const actionY = toggleStartY + rows.length * (rowH + rowGap) + 22;
    const halfBtnW = Math.floor((rowW - 18) / 2);
    const actionH = 62;

    const privacyBtn = createStorybookButton('隐私保护', halfBtnW, actionH, 'green', 22);
    privacyBtn.position.set(-(halfBtnW / 2 + 9), actionY);
    privacyBtn.on('pointertap', () => {
      AudioManager.playButtonSound();
      void defaultWxPrivacyGate.ensurePrivacy(true).then((ok) => {
        showToast(ok ? '已同意隐私保护指引' : '未完成隐私协议确认');
      });
    });

    const shareBtn = createStorybookButton('分享好友', halfBtnW, actionH, 'orange', 22);
    shareBtn.position.set(halfBtnW / 2 + 9, actionY);
    shareBtn.on('pointertap', () => {
      AudioManager.playButtonSound();
      const shared = shareGame();
      if (!shared) {
        showToast('请在微信中转发给好友');
      }
    });

    this.homeContentRoot.addChild(privacyBtn, shareBtn);

    // 7. Zone 4：底部整行纯净动态版本号（静默绑定 3 秒 5 连点账号诊断窗，绝无 Debug/GM 按钮）
    const footerY = panelH / 2 - 42;
    const footerHit = new PIXI.Container();
    footerHit.position.set(0, footerY);
    footerHit.eventMode = 'static';
    footerHit.cursor = 'pointer';
    footerHit.hitArea = new PIXI.Rectangle(-rowW / 2, -24, rowW, 48);

    const versionLabel = new PIXI.Text(PublishHub.getVersionFooter(), {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 20,
      fill: 0x8a6142,
      fontWeight: '700',
    });
    versionLabel.anchor.set(0.5);
    versionLabel.resolution = 2;
    footerHit.addChild(versionLabel);

    footerHit.on('pointertap', (e) => {
      e.stopPropagation();
      if (this.fiveTap.recordTap()) {
        AudioManager.playButtonSound();
        this.visible = false;
        this.callbacks.onOpenDiagnostic?.();
      }
    });
    this.homeContentRoot.addChild(footerHit);
  }

  private createPlayerIdRow(w: number, h: number): PIXI.Container {
    const row = new PIXI.Container();
    const card = createStorybookNineSlice(
      'cardParchment',
      w,
      h,
      { left: 26, top: 22, right: 26, bottom: 22 },
      { fill: 0xfff8e8, stroke: 0x7a4a24, radius: 18 },
    );
    row.addChild(card);

    const badgeX = -w / 2 + 38;
    const badge = new PIXI.Graphics();
    badge.beginFill(0x4b9ee8, 1);
    badge.lineStyle(3.2, 0x522d18, 1);
    badge.drawCircle(badgeX, 0, 20);
    badge.endFill();
    row.addChild(badge);

    const badgeTxt = new PIXI.Text('ID', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 16,
      fill: 0xfffef8,
      fontWeight: '900',
    });
    badgeTxt.anchor.set(0.5);
    badgeTxt.resolution = 2;
    badgeTxt.position.set(badgeX, 0);
    row.addChild(badgeTxt);

    const idTitle = new PIXI.Text('玩家 ID', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 16,
      fill: 0x8f6340,
      fontWeight: '700',
    });
    idTitle.anchor.set(0, 0.5);
    idTitle.resolution = 2;
    idTitle.position.set(-w / 2 + 70, -14);
    row.addChild(idTitle);

    const playerId = PublishHub.getNeutralPlayerId();
    const idVal = new PIXI.Text(playerId, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 22,
      fill: 0x522a12,
      fontWeight: '900',
    });
    idVal.anchor.set(0, 0.5);
    idVal.resolution = 2;
    idVal.position.set(-w / 2 + 70, 13);
    const maxValW = w - 216;
    if (idVal.width > maxValW) {
      idVal.scale.set(maxValW / idVal.width);
    }
    row.addChild(idVal);

    const copyBtn = createStorybookButton('复制 ID', 118, 50, 'orange', 19);
    copyBtn.position.set(w / 2 - 72, 0);
    copyBtn.on('pointertap', (e) => {
      e.stopPropagation();
      AudioManager.playButtonSound();
      const currentId = PublishHub.getNeutralPlayerId();
      if (!currentId || currentId === '本地旅人') {
        showToast('账号加载中，请稍后再试');
        return;
      }
      const ok = PublishHub.copyText(currentId);
      showToast(ok ? `已复制玩家 ID：${currentId}` : '复制失败，请稍后重试');
    });
    row.addChild(copyBtn);

    return row;
  }

  private createStorybookToggleRow(
    w: number,
    h: number,
    label: string,
    badgeFill: number,
    glyph: string,
    state: { value: boolean },
    onChange: (enabled: boolean) => void,
  ): PIXI.Container {
    const row = new PIXI.Container();
    row.eventMode = 'static';
    row.cursor = 'pointer';
    row.hitArea = new PIXI.Rectangle(-w / 2, -h / 2, w, h);

    const card = createStorybookNineSlice(
      'cardParchment',
      w,
      h,
      { left: 26, top: 22, right: 26, bottom: 22 },
      { fill: 0xfffcf4, stroke: 0x7a4a24, radius: 18 },
    );
    row.addChild(card);

    // 左侧手绘圆润图标章
    const badgeX = -w / 2 + 38;
    const badge = new PIXI.Graphics();
    badge.beginFill(badgeFill, 1);
    badge.lineStyle(3.5, 0x522d18, 1);
    badge.drawCircle(badgeX, 0, 20);
    badge.endFill();
    badge.lineStyle(0);
    badge.beginFill(0xffffff, 0.35);
    badge.drawEllipse(badgeX - 6, -7, 6.5, 3.8);
    badge.endFill();
    row.addChild(badge);

    const glyphTxt = new PIXI.Text(glyph, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 21,
      fill: 0xfffef8,
      fontWeight: '900',
      stroke: 0x522d18,
      strokeThickness: 3,
    });
    glyphTxt.anchor.set(0.5);
    glyphTxt.resolution = 2;
    glyphTxt.position.set(badgeX, -1);
    row.addChild(glyphTxt);

    const lab = new PIXI.Text(label, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 24,
      fill: 0x522a12,
      fontWeight: '900',
    });
    lab.anchor.set(0, 0.5);
    lab.resolution = 2;
    lab.position.set(-w / 2 + 72, 0);
    row.addChild(lab);

    // 右侧手绘粗墨线 3D 胶囊拨钮开关
    const switchRoot = new PIXI.Container();
    switchRoot.position.set(w / 2 - 64, 0);
    const track = new PIXI.Graphics();
    const stateText = new PIXI.Text('', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 15,
      fill: 0xfffef6,
      fontWeight: '900',
    });
    stateText.anchor.set(0.5);
    stateText.resolution = 2;
    const knob = new PIXI.Graphics();
    switchRoot.addChild(track, stateText, knob);
    row.addChild(switchRoot);

    const draw = (on: boolean): void => {
      track.clear();
      track.beginFill(on ? 0x58c23c : 0xcab99f, 1);
      track.lineStyle(4, 0x522d18, 1);
      track.drawRoundedRect(-44, -20, 88, 40, 20);
      track.endFill();
      track.lineStyle(0);
      track.beginFill(0xffffff, 0.25);
      track.drawRoundedRect(-34, -15, 68, 9, 5);
      track.endFill();

      stateText.text = on ? '开' : '关';
      stateText.position.set(on ? -17 : 17, 0);

      knob.clear();
      const kx = on ? 21 : -21;
      knob.beginFill(0x522d18, 0.22);
      knob.drawCircle(kx + 1, 3, 16);
      knob.endFill();
      knob.beginFill(0xfffaf0, 1);
      knob.lineStyle(3.5, 0x522d18, 1);
      knob.drawCircle(kx, 0, 16);
      knob.endFill();
      knob.lineStyle(0);
      knob.beginFill(0xffffff, 0.85);
      knob.drawCircle(kx - 5, -5, 4);
      knob.endFill();
    };

    draw(state.value);
    attachStorybookPressScale(switchRoot, 1);
    row.on('pointertap', () => {
      AudioManager.playButtonSound();
      state.value = !state.value;
      draw(state.value);
      onChange(state.value);
    });
    return row;
  }

  setPanelTexture(texture?: PIXI.Texture | null): void {
    if (!texture) {
      return;
    }
    this.pausePanelSprite.texture = texture;
    this.pausePanelSprite.visible = true;
  }

  private addArtworkPausePanel(width: number, height: number, callbacks: SettingsPauseCallbacks): void {
    const sourceW = 902;
    const sourceH = 854;
    const panelW = Math.min(430, Math.floor(width * 0.84));
    const panelH = Math.round(panelW * (sourceH / sourceW));
    const panelX = Math.round((width - panelW) / 2);
    const panelY = Math.round((height - panelH) / 2 - 14);
    const scaleX = panelW / sourceW;
    const scaleY = panelH / sourceH;

    this.pausePanelSprite.anchor.set(0);
    this.pausePanelSprite.position.set(panelX, panelY);
    this.pausePanelSprite.width = panelW;
    this.pausePanelSprite.height = panelH;
    this.pausePanelSprite.visible = false;
    this.addChild(this.pausePanelSprite);

    const addHotspot = (x: number, y: number, w: number, h: number, onTap: () => void): void => {
      const root = new PIXI.Container();
      root.position.set(panelX + x * scaleX, panelY + y * scaleY);
      root.eventMode = 'static';
      root.cursor = 'pointer';
      root.hitArea = new PIXI.Rectangle(0, 0, w * scaleX, h * scaleY);
      root.on('pointertap', () => {
        AudioManager.playButtonSound();
        onTap();
      });
      this.addChild(root);
    };

    addHotspot(152, 232, 600, 148, () => {
      this.visible = false;
      callbacks.onReplay();
    });
    addHotspot(152, 412, 600, 148, () => {
      this.visible = false;
      callbacks.onHome();
    });
    addHotspot(152, 592, 600, 148, () => {
      this.visible = false;
      callbacks.onContinue();
    });
  }
}
