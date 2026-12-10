import * as PIXI from 'pixi.js';
import { AudioManager } from '@/core/AudioManager';
import { Haptics } from '@/core/Haptics';
import { BOWL_IMAGES_ROOT } from '@/config/bowlAssets';
import {
  attachStorybookPressScale,
  createStorybookCloseButton,
  createStorybookNineSlice,
  preloadStorybookUiKit,
  STORYBOOK_FONT_FAMILY,
} from '@/utils/storybookUiKit';

export const BOWL_PAUSE_PANEL_TEXTURE_KEY = 'bowl_pause_panel_three_buttons';
export const BOWL_PAUSE_PANEL_ASSET = `${BOWL_IMAGES_ROOT}/bowl_pause_panel_three_buttons.png`;

export interface SettingsPauseCallbacks {
  onReplay: () => void;
  onHome: () => void;
  onContinue: () => void;
}

export interface SettingsPauseOptions {
  mode?: 'full' | 'home';
}

/** 设置 / 暂停面板（主页模式与游戏圈福利/签到任务统一暖木质手绘风格；局内保持原手绘剪贴板三钮图） */
export class SettingsPauseOverlay extends PIXI.Container {
  private readonly musicOn = { value: AudioManager.isMusicEnabled() };
  private readonly soundOn = { value: AudioManager.isSoundEnabled() };
  private readonly vibrateOn = { value: Haptics.isEnabled() };
  private readonly pausePanelSprite = new PIXI.Sprite(PIXI.Texture.EMPTY);
  private readonly homeContentRoot = new PIXI.Container();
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

    const panelW = Math.min(492, this.panelScreenW - 68);
    const panelH = 408;
    this.homeContentRoot.position.set(
      Math.round(this.panelScreenW / 2),
      Math.round(this.panelScreenH / 2 - 10),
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
    const plaqueW = 290;
    const plaqueH = 88;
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
    const closeBtn = createStorybookCloseButton(60, () => {
      AudioManager.playButtonSound();
      this.visible = false;
      this.callbacks.onContinue();
    });
    closeBtn.position.set(panelW / 2 - 14, -panelH / 2 + 12);
    this.homeContentRoot.addChild(closeBtn);

    // 4. 三行手绘手账卡片开关（背景音乐 / 游戏音效 / 触感震动）
    const rowW = panelW - 76;
    const rowH = 76;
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
        onChange: (enabled) => Haptics.setEnabled(enabled),
      },
    ];

    const startY = -panelH / 2 + 122;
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
      row.position.set(0, startY + idx * (rowH + 15));
      this.homeContentRoot.addChild(row);
    });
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
    badge.drawCircle(badgeX, 0, 21);
    badge.endFill();
    badge.lineStyle(0);
    badge.beginFill(0xffffff, 0.35);
    badge.drawEllipse(badgeX - 6, -8, 7, 4);
    badge.endFill();
    row.addChild(badge);

    const glyphTxt = new PIXI.Text(glyph, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 22,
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
      track.drawRoundedRect(-46, -22, 92, 44, 22);
      track.endFill();
      track.lineStyle(0);
      track.beginFill(0xffffff, 0.25);
      track.drawRoundedRect(-36, -16, 72, 10, 5);
      track.endFill();

      stateText.text = on ? '开' : '关';
      stateText.position.set(on ? -18 : 18, 0);

      knob.clear();
      const kx = on ? 22 : -22;
      knob.beginFill(0x522d18, 0.22);
      knob.drawCircle(kx + 1, 3, 17);
      knob.endFill();
      knob.beginFill(0xfffaf0, 1);
      knob.lineStyle(3.5, 0x522d18, 1);
      knob.drawCircle(kx, 0, 17);
      knob.endFill();
      knob.lineStyle(0);
      knob.beginFill(0xffffff, 0.85);
      knob.drawCircle(kx - 5, -6, 4.5);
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
