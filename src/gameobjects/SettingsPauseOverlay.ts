import * as PIXI from 'pixi.js';
import { FiveTapTrigger, defaultWxPrivacyGate } from '@gp/publish-sdk';
import { AudioManager } from '@/core/AudioManager';
import { Haptics } from '@/core/Haptics';
import { PublishHub } from '@/core/PublishHub';
import { BOWL_IMAGES_ROOT } from '@/config/bowlAssets';
import {
  attachStorybookPressScale,
  createStorybookCloseButton,
  STORYBOOK_FONT_FAMILY,
} from '@/utils/storybookUiKit';
import {
  createFullBleedDim,
  createStorybookCtaPill,
  getStorybookModalV2Tex,
  preloadStorybookModalBoardsV2,
  type StorybookModalV2Key,
} from '@/utils/storybookModalBoards';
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

    const dim = createFullBleedDim(0.58, 0x241309, () => {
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
    void preloadStorybookModalBoardsV2().then(() => {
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

    // 统一使用一体化手绘鲜果木框看板（storybook_board_compact_v2.png，零程序框！）
    const boardW = 660;
    const boardH = 674;
    const fitScale = Math.min(1, (this.panelScreenW - 22) / boardW, (this.panelScreenH - 130) / boardH);
    this.homeContentRoot.position.set(
      Math.round(this.panelScreenW / 2),
      Math.round(this.panelScreenH / 2),
    );
    this.homeContentRoot.scale.set(fitScale);

    const boardTex = getStorybookModalV2Tex('compactBoard');
    if (boardTex) {
      const bsp = new PIXI.Sprite(boardTex);
      bsp.anchor.set(0.5);
      bsp.width = boardW;
      bsp.height = boardH;
      this.homeContentRoot.addChild(bsp);
    }

    const title = new PIXI.Text('设置', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 36,
      fill: 0xffe454,
      fontWeight: '900',
      stroke: 0x5c2b10,
      strokeThickness: 7,
      lineJoin: 'round',
      dropShadow: true,
      dropShadowColor: 0x4a200a,
      dropShadowAlpha: 0.32,
      dropShadowDistance: 2.5,
      dropShadowBlur: 2,
    });
    title.anchor.set(0.5);
    title.resolution = 2;
    title.position.set(0, -264);
    this.homeContentRoot.addChild(title);

    const closeBtn = createStorybookCloseButton(56, () => {
      AudioManager.playButtonSound();
      this.visible = false;
      this.callbacks.onContinue();
    });
    closeBtn.position.set(282, -242);
    this.homeContentRoot.addChild(closeBtn);

    const rowW = 462;

    // 1. 玩家 ID 行（手绘厨师徽章 + 手绘羊皮条 + 芒果橙手绘复制钮）
    const idCardH = 74;
    const idCardY = -148;
    const idCard = this.createPlayerIdRow(rowW, idCardH);
    idCard.position.set(0, idCardY);
    this.homeContentRoot.addChild(idCard);

    // 2. 三行手绘木框开关行（全用美术徽章图 + 陶瓷质感 ON/OFF 开关图！）
    const rowH = 66;
    const rowGap = 10;
    const rows: Array<{
      label: string;
      iconKey: StorybookModalV2Key;
      state: { value: boolean };
      onChange: (enabled: boolean) => void;
    }> = [
      {
        label: '背景音乐',
        iconKey: 'iconMusic',
        state: this.musicOn,
        onChange: (enabled) => AudioManager.setMusicEnabled(enabled),
      },
      {
        label: '游戏音效',
        iconKey: 'iconSfx',
        state: this.soundOn,
        onChange: (enabled) => AudioManager.setSoundEnabled(enabled),
      },
      {
        label: '触感震动',
        iconKey: 'iconVibrate',
        state: this.vibrateOn,
        onChange: (enabled) => {
          Haptics.setEnabled(enabled);
          if (enabled) {
            Haptics.light();
          }
        },
      },
    ];

    const toggleStartY = idCardY + idCardH / 2 + 12 + rowH / 2;
    rows.forEach((item, idx) => {
      const row = this.createStorybookToggleRow(
        rowW,
        rowH,
        item.label,
        item.iconKey,
        item.state,
        item.onChange,
      );
      row.position.set(0, toggleStartY + idx * (rowH + rowGap));
      this.homeContentRoot.addChild(row);
    });

    // 3. 合规与社交双钮行（100% 手绘果冻钮）
    const actionY = toggleStartY + rows.length * (rowH + rowGap) + 18;
    const halfBtnW = Math.floor((rowW - 18) / 2);
    const actionH = 58;

    const privacyBtn = createStorybookCtaPill(
      '隐私保护',
      halfBtnW,
      actionH,
      'green',
      () => {
        AudioManager.playButtonSound();
        void defaultWxPrivacyGate.ensurePrivacy(true).then((ok) => {
          showToast(ok ? '已同意隐私保护指引' : '未完成隐私协议确认');
        });
      },
      { fontSize: 22 },
    );
    privacyBtn.position.set(-(halfBtnW / 2 + 9), actionY);

    const shareBtn = createStorybookCtaPill(
      '分享好友',
      halfBtnW,
      actionH,
      'orange',
      () => {
        AudioManager.playButtonSound();
        const shared = shareGame();
        if (!shared) {
          showToast('请在微信中转发给好友');
        }
      },
      { fontSize: 22 },
    );
    shareBtn.position.set(halfBtnW / 2 + 9, actionY);
    this.homeContentRoot.addChild(privacyBtn, shareBtn);

    // 4. 底部纯净动态版本号（静默绑定 3 秒 5 连点账号诊断窗）
    const footerY = actionY + 54;
    const footerHit = new PIXI.Container();
    footerHit.position.set(0, footerY);
    footerHit.eventMode = 'static';
    footerHit.cursor = 'pointer';
    footerHit.hitArea = new PIXI.Rectangle(-rowW / 2, -22, rowW, 44);

    const versionLabel = new PIXI.Text(PublishHub.getVersionFooter(), {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 19,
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
    const stripTex = getStorybookModalV2Tex('questStrip');
    if (stripTex) {
      const sp = new PIXI.Sprite(stripTex);
      sp.anchor.set(0.5);
      sp.width = w;
      sp.height = h;
      row.addChild(sp);
    }

    const iconTex = getStorybookModalV2Tex('iconId');
    if (iconTex) {
      const isp = new PIXI.Sprite(iconTex);
      isp.anchor.set(0.5);
      isp.scale.set(48 / Math.max(iconTex.width, iconTex.height));
      isp.position.set(-w / 2 + 38, 0);
      row.addChild(isp);
    }

    const idTitle = new PIXI.Text('玩家 ID', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 15,
      fill: 0x8f6340,
      fontWeight: '800',
    });
    idTitle.anchor.set(0, 0.5);
    idTitle.resolution = 2;
    idTitle.position.set(-w / 2 + 72, -13);
    row.addChild(idTitle);

    const playerId = PublishHub.getNeutralPlayerId();
    const idVal = new PIXI.Text(playerId, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 21,
      fill: 0x522a12,
      fontWeight: '900',
    });
    idVal.anchor.set(0, 0.5);
    idVal.resolution = 2;
    idVal.position.set(-w / 2 + 72, 12);
    const maxValW = w - 210;
    if (idVal.width > maxValW) {
      idVal.scale.set(maxValW / idVal.width);
    }
    row.addChild(idVal);

    const copyBtn = createStorybookCtaPill(
      '复制 ID',
      116,
      46,
      'blue',
      () => {
        AudioManager.playButtonSound();
        const currentId = PublishHub.getNeutralPlayerId();
        if (!currentId || currentId === '本地旅人') {
          showToast('账号加载中，请稍后再试');
          return;
        }
        const ok = PublishHub.copyText(currentId);
        showToast(ok ? `已复制玩家 ID：${currentId}` : '复制失败，请稍后重试');
      },
      { fontSize: 18 },
    );
    copyBtn.position.set(w / 2 - 70, 0);
    row.addChild(copyBtn);

    return row;
  }

  private createStorybookToggleRow(
    w: number,
    h: number,
    label: string,
    iconKey: StorybookModalV2Key,
    state: { value: boolean },
    onChange: (enabled: boolean) => void,
  ): PIXI.Container {
    const row = new PIXI.Container();
    row.eventMode = 'static';
    row.cursor = 'pointer';
    row.hitArea = new PIXI.Rectangle(-w / 2, -h / 2, w, h);

    const stripTex = getStorybookModalV2Tex('questStrip');
    if (stripTex) {
      const sp = new PIXI.Sprite(stripTex);
      sp.anchor.set(0.5);
      sp.width = w;
      sp.height = h;
      row.addChild(sp);
    }

    const iconTex = getStorybookModalV2Tex(iconKey);
    if (iconTex) {
      const isp = new PIXI.Sprite(iconTex);
      isp.anchor.set(0.5);
      isp.scale.set(46 / Math.max(iconTex.width, iconTex.height));
      isp.position.set(-w / 2 + 38, 0);
      row.addChild(isp);
    }

    const lab = new PIXI.Text(label, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 23,
      fill: 0x522a12,
      fontWeight: '900',
    });
    lab.anchor.set(0, 0.5);
    lab.resolution = 2;
    lab.position.set(-w / 2 + 72, 0);
    row.addChild(lab);

    // 右侧手绘陶瓷质感 ON/OFF 拨钮贴图（零程序绘制开关！）
    const switchRoot = new PIXI.Container();
    switchRoot.position.set(w / 2 - 66, 0);
    const toggleSp = new PIXI.Sprite();
    toggleSp.anchor.set(0.5);
    const stateText = new PIXI.Text('', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 15,
      fill: 0xfffef6,
      fontWeight: '900',
      stroke: 0x3b220e,
      strokeThickness: 3,
    });
    stateText.anchor.set(0.5);
    stateText.resolution = 2;
    switchRoot.addChild(toggleSp, stateText);
    row.addChild(switchRoot);

    const draw = (on: boolean): void => {
      const tex = getStorybookModalV2Tex(on ? 'toggleOn' : 'toggleOff');
      if (tex) {
        toggleSp.texture = tex;
        toggleSp.width = 92;
        toggleSp.height = 46;
      }
      stateText.text = on ? '开' : '关';
      stateText.position.set(on ? -18 : 18, -1);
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
