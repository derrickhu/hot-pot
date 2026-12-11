import * as PIXI from 'pixi.js';
import { GAME_DISPLAY_NAME } from '@/config/CloudConfig';
import { AudioManager } from '@/core/AudioManager';
import { BackendService } from '@/core/BackendService';
import { Platform } from '@/core/PlatformService';
import { PublishHub } from '@/core/PublishHub';
import { CloudSyncManager } from '@/managers/CloudSyncManager';
import {
  attachStorybookPressScale,
  createStorybookCloseButton,
  STORYBOOK_FONT_FAMILY,
} from '@/utils/storybookUiKit';

function showToast(title: string): void {
  const api = typeof wx !== 'undefined' ? wx : null;
  try {
    api?.showToast?.({ title, icon: 'none' });
  } catch {
    // ignore outside wechat
  }
}

/**
 * 工作室统一中性「账号诊断信息 + 6 位一次性认领码」弹窗（PixiJS 版）：
 * - 仅通过设置页底部纯净版本号 3 秒 5 连点（FiveTapTrigger）静默唤起，对普通玩家完全隐身；
 * - 展示游戏名 + 动态版本诊断摘要、中性玩家 ID 一键复制、云存档同步态与 UnionID 状态；
 * - 支持一键生成 6 位一次性认领码（自动处理旧缓存缺 UnionID 刷新）并复制给客服/经分后台。
 */
export class AccountDiagnosticOverlay extends PIXI.Container {
  private readonly screenW: number;
  private readonly screenH: number;
  private readonly cardRoot = new PIXI.Container();
  private idValueText!: PIXI.Text;
  private statusInfoText!: PIXI.Text;
  private claimCodeText!: PIXI.Text;
  private claimHintText!: PIXI.Text;
  private latestClaimCode = '';
  private requesting = false;
  private refreshing = false;

  constructor(width: number, height: number) {
    super();
    this.screenW = width;
    this.screenH = height;
    this.visible = false;
    this.zIndex = 20150;
    this.eventMode = 'static';

    const dim = new PIXI.Graphics();
    dim.beginFill(0x0c0e14, 0.76);
    dim.drawRect(0, 0, width, height);
    dim.endFill();
    dim.eventMode = 'static';
    dim.on('pointertap', (e) => {
      e.stopPropagation();
      this.close();
    });
    this.addChild(dim);

    this.cardRoot.position.set(Math.round(width / 2), Math.round(height / 2));
    this.cardRoot.eventMode = 'static';
    this.cardRoot.on('pointertap', (e) => e.stopPropagation());
    this.addChild(this.cardRoot);

    this.buildCard();
  }

  open(): void {
    this.visible = true;
    this.refreshSummary();
  }

  close(): void {
    this.visible = false;
  }

  private buildCard(): void {
    const w = Math.min(580, this.screenW - 52);
    const h = 640;

    // 高对比深靛墨诊断卡片 + 暖金描边
    const bg = new PIXI.Graphics();
    bg.beginFill(0x161a24, 0.98);
    bg.lineStyle(3.5, 0xdcb86b, 0.85);
    bg.drawRoundedRect(-w / 2, -h / 2, w, h, 26);
    bg.endFill();
    this.cardRoot.addChild(bg);

    const title = new PIXI.Text('账号诊断信息', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 32,
      fill: 0xf6de9f,
      fontWeight: '900',
    });
    title.anchor.set(0.5);
    title.resolution = 2;
    title.position.set(0, -h / 2 + 44);
    this.cardRoot.addChild(title);

    const closeBtn = createStorybookCloseButton(52, () => {
      AudioManager.playButtonSound();
      this.close();
    });
    closeBtn.position.set(w / 2 - 22, -h / 2 + 22);
    this.cardRoot.addChild(closeBtn);

    const ver = PublishHub.getVersionSnapshot();
    const verLine = new PIXI.Text(`${GAME_DISPLAY_NAME}  ·  ${ver.diagnosticSummary}`, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 20,
      fill: 0xc8d4e6,
      fontWeight: '700',
    });
    verLine.anchor.set(0.5);
    verLine.resolution = 2;
    verLine.position.set(0, -h / 2 + 86);
    this.cardRoot.addChild(verLine);

    // 1. 玩家 ID 与复制区
    const boxW = w - 52;
    const idBox = new PIXI.Graphics();
    idBox.beginFill(0x222836, 1);
    idBox.lineStyle(1.5, 0x3b465c, 1);
    idBox.drawRoundedRect(-boxW / 2, -h / 2 + 114, boxW, 84, 16);
    idBox.endFill();
    this.cardRoot.addChild(idBox);

    const idLab = new PIXI.Text('玩家 ID', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 18,
      fill: 0x99aac4,
      fontWeight: '700',
    });
    idLab.anchor.set(0, 0.5);
    idLab.resolution = 2;
    idLab.position.set(-boxW / 2 + 18, -h / 2 + 138);
    this.cardRoot.addChild(idLab);

    this.idValueText = new PIXI.Text('初始化中', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 22,
      fill: 0xffffff,
      fontWeight: '800',
    });
    this.idValueText.anchor.set(0, 0.5);
    this.idValueText.resolution = 2;
    this.idValueText.position.set(-boxW / 2 + 18, -h / 2 + 172);
    this.cardRoot.addChild(this.idValueText);

    const copyIdBtn = this.createDarkButton('复制 ID', 132, 52, 0x3a72c8, () => {
      AudioManager.playButtonSound();
      const id = PublishHub.getNeutralPlayerId();
      if (!id || id === '本地旅人') {
        showToast('账号尚未就绪，请稍后重试');
        return;
      }
      const ok = PublishHub.copyText(id);
      showToast(ok ? `已复制玩家 ID：${id}` : '复制失败，请手动记录');
    });
    copyIdBtn.position.set(boxW / 2 - 80, -h / 2 + 156);
    this.cardRoot.addChild(copyIdBtn);

    // 2. 运行环境与云档摘要
    this.statusInfoText = new PIXI.Text('', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 19,
      fill: 0xb8c6db,
      lineHeight: 28,
      wordWrap: true,
      wordWrapWidth: boxW - 12,
    });
    this.statusInfoText.anchor.set(0, 0);
    this.statusInfoText.resolution = 2;
    this.statusInfoText.position.set(-boxW / 2 + 6, -h / 2 + 214);
    this.cardRoot.addChild(this.statusInfoText);

    // 3. 6 位一次性认领码卡片
    const claimTop = -h / 2 + 306;
    const claimBox = new PIXI.Graphics();
    claimBox.beginFill(0x222836, 1);
    claimBox.lineStyle(1.5, 0x4b5872, 1);
    claimBox.drawRoundedRect(-boxW / 2, claimTop, boxW, 214, 18);
    claimBox.endFill();
    this.cardRoot.addChild(claimBox);

    const claimTitle = new PIXI.Text('6 位一次性认领码（仅用于客服/后台核验）', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 18,
      fill: 0xaec0d8,
      fontWeight: '700',
    });
    claimTitle.anchor.set(0.5);
    claimTitle.resolution = 2;
    claimTitle.position.set(0, claimTop + 30);
    this.cardRoot.addChild(claimTitle);

    this.claimCodeText = new PIXI.Text('------', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 44,
      fill: 0xfad873,
      fontWeight: '900',
      letterSpacing: 6,
    });
    this.claimCodeText.anchor.set(0.5);
    this.claimCodeText.resolution = 2;
    this.claimCodeText.position.set(0, claimTop + 82);
    this.cardRoot.addChild(this.claimCodeText);

    this.claimHintText = new PIXI.Text('点击下方按钮生成一次性认领码', {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 17,
      fill: 0x93a4bd,
    });
    this.claimHintText.anchor.set(0.5);
    this.claimHintText.resolution = 2;
    this.claimHintText.position.set(0, claimTop + 124);
    this.cardRoot.addChild(this.claimHintText);

    const genBtn = this.createDarkButton('生成认领码', 210, 56, 0xc98324, () => {
      AudioManager.playButtonSound();
      void this.onGenerateClaimCode();
    });
    genBtn.position.set(-116, claimTop + 172);
    this.cardRoot.addChild(genBtn);

    const copyClaimBtn = this.createDarkButton('复制认领码', 210, 56, 0x2f875e, () => {
      AudioManager.playButtonSound();
      if (!this.latestClaimCode) {
        showToast('请先生成认领码');
        return;
      }
      const ok = PublishHub.copyText(this.latestClaimCode);
      showToast(ok ? `已复制认领码：${this.latestClaimCode}` : '复制失败，请手动记录');
    });
    copyClaimBtn.position.set(116, claimTop + 172);
    this.cardRoot.addChild(copyClaimBtn);

    // 4. 底部操作行：刷新账号状态 + 关闭
    const refreshBtn = this.createDarkButton('刷新账号状态', 220, 58, 0x3b4d6b, () => {
      AudioManager.playButtonSound();
      void this.onRefreshStatus();
    });
    refreshBtn.position.set(-120, h / 2 - 58);
    this.cardRoot.addChild(refreshBtn);

    const closeBottomBtn = this.createDarkButton('关  闭', 200, 58, 0x4b5366, () => {
      AudioManager.playButtonSound();
      this.close();
    });
    closeBottomBtn.position.set(120, h / 2 - 58);
    this.cardRoot.addChild(closeBottomBtn);
  }

  private refreshSummary(): void {
    const id = PublishHub.getNeutralPlayerId();
    this.idValueText.text = id;
    const ver = PublishHub.getVersionSnapshot();
    const unionState = BackendService.unionId ? '已绑定' : '未获取';
    const openTail = BackendService.openId ? BackendService.openId.slice(-8) : '无';
    this.statusInfoText.text =
      `运行环境：${ver.envVersion}   |   云档：${CloudSyncManager.statusSummary}\n` +
      `账号标识：...${openTail}   |   UnionID：${unionState}`;
  }

  private async onGenerateClaimCode(): Promise<void> {
    if (this.requesting) return;
    this.requesting = true;
    this.claimHintText.text = '正在向后台申请一次性认领码...';
    try {
      const reply = await PublishHub.requestClaimCode();
      if (this.destroyed) return;
      this.refreshSummary();
      if (reply.ok && reply.claimCode) {
        this.latestClaimCode = reply.claimCode;
        this.claimCodeText.text = reply.claimCode;
        const mins = Math.max(1, Math.round((reply.expiresInSec || 300) / 60));
        this.claimHintText.text = `有效期约 ${mins} 分钟，使用后立即失效`;
      } else {
        this.claimHintText.text = `申请失败：${reply.error || '网络异常，请稍后重试'}`;
      }
    } catch (error) {
      if (!this.destroyed) {
        const msg = error instanceof Error ? error.message : String(error);
        this.claimHintText.text = `申请失败：${msg}`;
      }
    } finally {
      this.requesting = false;
    }
  }

  private async onRefreshStatus(): Promise<void> {
    if (this.refreshing) return;
    this.refreshing = true;
    this.claimHintText.text = '正在刷新账号与云端配置...';
    try {
      if (Platform.isWechat && !BackendService.unionId) {
        await BackendService.forceRefreshLogin('union_refresh').catch(() => undefined);
      } else if (!BackendService.userId) {
        await BackendService.ensureToken().catch(() => undefined);
      }
      await PublishHub.syncRemoteManageConfig();
      if (!this.destroyed) {
        this.refreshSummary();
        this.claimHintText.text = '账号与服务状态已刷新';
        showToast('账号状态已刷新');
      }
    } finally {
      this.refreshing = false;
    }
  }

  private createDarkButton(
    label: string,
    w: number,
    h: number,
    fill: number,
    onTap: () => void,
  ): PIXI.Container {
    const btn = new PIXI.Container();
    btn.eventMode = 'static';
    btn.cursor = 'pointer';
    btn.hitArea = new PIXI.Rectangle(-w / 2, -h / 2, w, h);

    const bg = new PIXI.Graphics();
    bg.beginFill(fill, 1);
    bg.lineStyle(2, 0xffffff, 0.22);
    bg.drawRoundedRect(-w / 2, -h / 2, w, h, 14);
    bg.endFill();
    btn.addChild(bg);

    const txt = new PIXI.Text(label, {
      fontFamily: STORYBOOK_FONT_FAMILY,
      fontSize: 21,
      fill: 0xffffff,
      fontWeight: '800',
    });
    txt.anchor.set(0.5);
    txt.resolution = 2;
    btn.addChild(txt);

    attachStorybookPressScale(btn, 1);
    btn.on('pointertap', (e) => {
      e.stopPropagation();
      onTap();
    });
    return btn;
  }
}
