import { USER_SETTINGS_KEY } from '@/config/CloudConfig';
import { PersistService } from '@/core/PersistService';

const DEFAULT_BGM_SRC = 'assets/audio/melon_spoon_loop.mp3';
const SUBPACKAGE_AUDIO_ROOT = 'subpackages/bowl_game/assets/audio';
/** 全新清脆物理拟音与五声音阶升调套件，存放于常驻预载的 gacha_assets 分包，四玩法全量即刻可用 */
const JUICY_SFX_ROOT = 'subpackages/gacha_assets/assets/audio';

const FRUIT_SLICE_BGM_SRC = `${SUBPACKAGE_AUDIO_ROOT}/fruit_slice_bgm.mp3`;
const MILK_TEA_SHOP_BGM_SRC = `${SUBPACKAGE_AUDIO_ROOT}/milk_tea_shop_bgm.mp3`;

const BUTTON_SFX_SRC = 'assets/audio/button_common.mp3';
const SCOOP_SFX_SRC = `${JUICY_SFX_ROOT}/sfx_scoop_pop.mp3`;
const PLATE_CLINK_SFX_SRC = `${JUICY_SFX_ROOT}/sfx_plate_clink.mp3`;
const ICE_CRACK_SFX_SRC = `${JUICY_SFX_ROOT}/sfx_ice_crack.mp3`;
const TRAY_DROP_SFX_SRC = `${JUICY_SFX_ROOT}/sfx_tray_drop.mp3`;
const CRATE_SMASH_SFX_SRC = `${JUICY_SFX_ROOT}/sfx_crate_smash.mp3`;
const FEVER_SLASH_SFX_SRC = `${JUICY_SFX_ROOT}/sfx_fever_slash.mp3`;
const COIN_SPARKLE_SFX_SRC = `${JUICY_SFX_ROOT}/sfx_coin_sparkle.mp3`;
const ORDER_COMPLETE_SFX_SRC = `${JUICY_SFX_ROOT}/sfx_order_fanfare.mp3`;
const TILE_TAP_SFX_SRC = `${JUICY_SFX_ROOT}/sfx_tile_tap.mp3`;
const COMBO_PEAK_SFX_SRC = `${JUICY_SFX_ROOT}/sfx_combo_peak.mp3`;
/** 四支核心胜负与复活仪式感音效直放主包 assets/audio/，彻底杜绝分包路径与挂载时机风险 */
const LEVEL_WIN_SFX_SRC = 'assets/audio/sfx_level_win.mp3';
const GRAND_VICTORY_SFX_SRC = 'assets/audio/sfx_grand_victory.mp3';
const LEVEL_FAIL_SFX_SRC = 'assets/audio/sfx_level_fail.mp3';
const REVIVE_COMEBACK_SFX_SRC = 'assets/audio/sfx_revive_comeback.mp3';

const SETTLEMENT_STINGER_SRCS: readonly string[] = [
  LEVEL_FAIL_SFX_SRC,
  LEVEL_WIN_SFX_SRC,
  GRAND_VICTORY_SFX_SRC,
  REVIVE_COMEBACK_SFX_SRC,
];

const COMBO_STEP_SFX_SRCS: readonly string[] = [
  `${JUICY_SFX_ROOT}/sfx_combo_1.mp3`,
  `${JUICY_SFX_ROOT}/sfx_combo_2.mp3`,
  `${JUICY_SFX_ROOT}/sfx_combo_3.mp3`,
  `${JUICY_SFX_ROOT}/sfx_combo_4.mp3`,
  `${JUICY_SFX_ROOT}/sfx_combo_5.mp3`,
];

const SLICE_COMBO_SFX_SRCS: readonly string[] = [
  `${JUICY_SFX_ROOT}/sfx_slice_1.mp3`,
  `${JUICY_SFX_ROOT}/sfx_slice_2.mp3`,
  `${JUICY_SFX_ROOT}/sfx_slice_3.mp3`,
  `${JUICY_SFX_ROOT}/sfx_slice_4.mp3`,
  `${JUICY_SFX_ROOT}/sfx_slice_5.mp3`,
];

const BADGE_UNLOCK_SFX_SRC = `${SUBPACKAGE_AUDIO_ROOT}/badge_unlock.mp3`;
const BUFFER_PANIC_SFX_SRC = `${SUBPACKAGE_AUDIO_ROOT}/buffer_panic.mp3`;

const GACHA_PULL_SFX_SRC = `${JUICY_SFX_ROOT}/sfx_gacha_tumble.mp3`;
const GACHA_CAPSULE_POP_SFX_SRC = `${JUICY_SFX_ROOT}/sfx_gacha_pop.mp3`;
const GACHA_JACKPOT_SFX_SRC = `${JUICY_SFX_ROOT}/sfx_gacha_jackpot.mp3`;
const TOOL_SHUFFLE_SFX_SRC = `${JUICY_SFX_ROOT}/sfx_tool_shuffle.mp3`;
const TOOL_MAGIC_SFX_SRC = `${JUICY_SFX_ROOT}/sfx_tool_magic.mp3`;
const SOFT_BUMP_SFX_SRC = `${JUICY_SFX_ROOT}/sfx_soft_bump.mp3`;
const PET_BOOP_SFX_SRC = `${JUICY_SFX_ROOT}/sfx_pet_boop.mp3`;
const FRUIT_CASCADE_SFX_SRC = `${JUICY_SFX_ROOT}/sfx_fruit_cascade.mp3`;

const BGM_BASE_VOLUME = 0.42;
/** 同一音效最小防叠音节流间隔（ms），防止极速连点爆音或跨桥抖动 */
const DEFAULT_SFX_THROTTLE_MS = 42;
/** 高频短音效每条音频保留 2 路轮换池，保证连点时不生硬截断前一声尾韵 */
const POLY_VOICES_PER_SFX = 2;
/** 微信 iOS 真机 InnerAudioContext 全局 LRU 池上限，杜绝长会话多玩法切换后底层音频槽位耗尽静音 */
const MAX_WX_SFX_CONTEXTS = 16;

interface UserAudioSettings {
  musicEnabled: boolean;
  soundEnabled: boolean;
  vibrateEnabled?: boolean;
}

type WxInnerAudioContext = {
  src: string;
  loop: boolean;
  volume: number;
  autoplay?: boolean;
  obeyMuteSwitch?: boolean;
  play: () => void;
  pause: () => void;
  stop?: () => void;
  destroy?: () => void;
  seek?: (position: number) => void;
  onPlay?: (handler: () => void) => void;
  onPause?: (handler: () => void) => void;
  onStop?: (handler: () => void) => void;
  onCanplay?: (handler: () => void) => void;
  onError?: (handler: (error: unknown) => void) => void;
  onEnded?: (handler: () => void) => void;
};

interface PooledSfx {
  src: string;
  ctx: WxInnerAudioContext;
  busy: boolean;
  hasPlayed: boolean;
  startedCurrent: boolean;
  lastUsedAt: number;
  stopTimer: ReturnType<typeof setTimeout> | null;
  kickTimer: ReturnType<typeof setTimeout> | null;
}

/** 池化高频短音效兜底释放时长（ms）：永不截断已裁剪好的真实音频，仅防个别安卓机漏触发 onEnded 导致槽位卡死 */
const POOLED_SFX_SAFETY_RELEASE_MS = 2400;

class AudioManagerClass {
  private wxBgm: WxInnerAudioContext | null = null;
  private webBgm: HTMLAudioElement | null = null;
  private initialized = false;
  private firstGestureBound = false;
  private lifecycleBound = false;
  private musicEnabled = this.readSettings().musicEnabled;
  private soundEnabled = this.readSettings().soundEnabled;
  private bgmSrc = DEFAULT_BGM_SRC;
  private bgmPlaying = false;
  private bgmDuckTimer: ReturnType<typeof setTimeout> | null = null;
  private bgmRestoreTimer: ReturnType<typeof setInterval> | null = null;
  private audioInterrupted = false;
  private pendingAfterInterrupt: Array<{ fn: () => void; queuedAt: number }> = [];
  private interruptFallbackTimer: ReturnType<typeof setTimeout> | null = null;

  // 真机按 src 维护高频轮换池 + WebAudio 预解码单次仪式感通道 + InnerAudio 自动兜底
  private readonly sfxPool = new Map<string, PooledSfx[]>();
  private readonly activeStingers = new Map<string, () => void>();
  private readonly sfxCursor = new Map<string, number>();
  private readonly webSfxPool = new Map<string, HTMLAudioElement[]>();
  private readonly lastPlayedAt = new Map<string, number>();
  private wxWebAudio: ReturnType<NonNullable<typeof wx.createWebAudioContext>> | null = null;
  private readonly wxWebAudioBuffers = new Map<string, { duration?: number; sampleRate?: number }>();
  private readonly wxWebAudioLoading = new Map<string, Promise<{ duration?: number; sampleRate?: number }>>();
  private readonly activeWebAudioStops = new Map<string, () => void>();

  constructor() {
    PersistService.subscribeCloudImport(() => {
      this.reloadSettingsFromPersist();
    });
  }

  private applyWeChatAudioOption(): void {
    const wxAny = typeof wx !== 'undefined' ? (wx as Record<string, any>) : null;
    if (wxAny?.setInnerAudioOption) {
      try {
        wxAny.setInnerAudioOption({
          obeyMuteSwitch: false,
          mixWithOther: true,
        });
      } catch {
        // ignore unsupported option
      }
    }
  }

  initBackgroundMusic(): void {
    if (this.initialized) {
      return;
    }
    this.initialized = true;

    this.applyWeChatAudioOption();
    const api = typeof wx !== 'undefined' ? wx : null;
    if (api?.createInnerAudioContext) {
      const bgm = api.createInnerAudioContext();
      bgm.loop = true;
      bgm.volume = BGM_BASE_VOLUME;
      bgm.autoplay = this.musicEnabled;
      bgm.obeyMuteSwitch = false;
      bgm.onPlay?.(() => {
        this.bgmPlaying = true;
      });
      bgm.onPause?.(() => {
        this.bgmPlaying = false;
      });
      bgm.onStop?.(() => {
        this.bgmPlaying = false;
      });
      bgm.onCanplay?.(() => {
        if (this.musicEnabled && !this.audioInterrupted && !this.bgmPlaying) {
          try {
            bgm.play();
          } catch {
            // ignore
          }
        }
      });
      bgm.onError?.((error) => {
        this.bgmPlaying = false;
        console.warn('[AudioManager] BGM failed', error);
      });
      bgm.src = this.bgmSrc;
      this.wxBgm = bgm;
    } else if (typeof Audio !== 'undefined') {
      const bgm = new Audio(this.bgmSrc);
      bgm.loop = true;
      bgm.volume = BGM_BASE_VOLUME;
      bgm.preload = 'auto';
      this.webBgm = bgm;
    }

    this.bindFirstGestureReplay();
    this.bindWeChatAudioLifecycle();
    console.log(
      `[AudioManager] init sound=${this.soundEnabled} music=${this.musicEnabled} wxInner=${Boolean(api?.createInnerAudioContext)} wxWebAudio=${Boolean(api?.createWebAudioContext)}`,
    );
    void this.prewarmSettlementStingers();
    if (this.musicEnabled) {
      this.playBackgroundMusic();
    }
  }

  /** 启动后台预解码主包 4 支胜负/复活音效到 WebAudio 内存，触发瞬间 <1ms 零延迟出声 */
  private async prewarmSettlementStingers(): Promise<void> {
    const wa = this.ensureWxWebAudio();
    if (!wa) return;
    const summary: string[] = [];
    for (const src of SETTLEMENT_STINGER_SRCS) {
      try {
        const buf = await this.loadWxWebAudioBuffer(src);
        const name = src.slice(src.lastIndexOf('/') + 1);
        summary.push(`${name}=${(buf.duration ?? 0).toFixed(2)}s`);
      } catch (err) {
        console.warn('[AudioManager] prewarm failed:', src, err);
      }
    }
    if (summary.length > 0) {
      console.log(`[AudioManager] prewarmed ${summary.length}/${SETTLEMENT_STINGER_SRCS.length} stingers via WebAudio (${summary.join(', ')})`);
    }
  }

  private ensureWxWebAudio(): ReturnType<NonNullable<typeof wx.createWebAudioContext>> | null {
    if (this.wxWebAudio) {
      return this.wxWebAudio;
    }
    const api = typeof wx !== 'undefined' ? wx : null;
    if (!api?.createWebAudioContext || !api?.getFileSystemManager) {
      return null;
    }
    try {
      this.wxWebAudio = api.createWebAudioContext();
      return this.wxWebAudio;
    } catch (err) {
      console.warn('[AudioManager] createWebAudioContext failed:', err);
      return null;
    }
  }

  private resumeWxWebAudioIfNeeded(): void {
    const wa = this.wxWebAudio;
    if (!wa) return;
    try {
      if (wa.state === 'suspended' && typeof wa.resume === 'function') {
        void wa.resume();
      }
    } catch {
      // ignore
    }
  }

  private loadWxWebAudioBuffer(src: string): Promise<{ duration?: number; sampleRate?: number }> {
    const cached = this.wxWebAudioBuffers.get(src);
    if (cached) {
      return Promise.resolve(cached);
    }
    const inflight = this.wxWebAudioLoading.get(src);
    if (inflight) {
      return inflight;
    }
    const wa = this.ensureWxWebAudio();
    const api = typeof wx !== 'undefined' ? wx : null;
    const getFs = api?.getFileSystemManager?.bind(api);
    if (!wa || !getFs) {
      return Promise.reject(new Error('wx WebAudio or FileSystemManager unavailable'));
    }

    const promise = new Promise<{ duration?: number; sampleRate?: number }>((resolve, reject) => {
      try {
        const fs = getFs();
        fs.readFile({
          filePath: src,
          success: (res: { data: string | ArrayBuffer }) => {
            const raw = res?.data;
            let arrayBuf: ArrayBuffer | null = null;
            if (raw instanceof ArrayBuffer) {
              arrayBuf = raw;
            } else if (raw && typeof raw === 'object' && ArrayBuffer.isView(raw as ArrayBufferView)) {
              const view = raw as ArrayBufferView;
              arrayBuf = view.buffer.slice(view.byteOffset, view.byteOffset + view.byteLength) as ArrayBuffer;
            }
            if (!arrayBuf || arrayBuf.byteLength === 0) {
              reject(new Error(`empty audio buffer for ${src}`));
              return;
            }
            let settled = false;
            const ok = (decoded: { duration?: number; sampleRate?: number }): void => {
              if (settled) return;
              settled = true;
              this.wxWebAudioBuffers.set(src, decoded);
              resolve(decoded);
            };
            const fail = (err: unknown): void => {
              if (settled) return;
              settled = true;
              reject(err ?? new Error(`decodeAudioData failed for ${src}`));
            };
            try {
              const ret = wa.decodeAudioData(arrayBuf, ok, fail);
              if (ret && typeof (ret as Promise<{ duration?: number }>).then === 'function') {
                (ret as Promise<{ duration?: number; sampleRate?: number }>).then(ok, fail);
              }
            } catch (decodeEx) {
              fail(decodeEx);
            }
          },
          fail: (err: unknown) => {
            reject(err ?? new Error(`readFile failed for ${src}`));
          },
        });
      } catch (ex) {
        reject(ex);
      }
    }).finally(() => {
      this.wxWebAudioLoading.delete(src);
    });

    this.wxWebAudioLoading.set(src, promise);
    return promise;
  }

  isMusicEnabled(): boolean {
    return this.musicEnabled;
  }

  setMusicEnabled(enabled: boolean): void {
    this.musicEnabled = enabled;
    this.writeSettings();
    if (enabled) {
      this.playBackgroundMusic();
    } else {
      this.pauseBackgroundMusic();
    }
  }

  isSoundEnabled(): boolean {
    return this.soundEnabled;
  }

  setSoundEnabled(enabled: boolean): void {
    this.soundEnabled = enabled;
    this.writeSettings();
  }

  /** 高潮瞬态闪避 BGM，让必杀斩、通关捷报、复活焕新等情绪音效更立体通透，结束后柔顺淡入回升 */
  duckBgm(ratio = 0.28, holdMs = 720): void {
    if (!this.musicEnabled) return;
    this.clearBgmDuckTimers();
    const duckVol = Math.max(0.06, Math.min(BGM_BASE_VOLUME, BGM_BASE_VOLUME * ratio));
    this.setBgmVolume(duckVol);
    this.bgmDuckTimer = setTimeout(() => {
      this.bgmDuckTimer = null;
      if (!this.musicEnabled) return;
      const steps = 4;
      let step = 0;
      this.bgmRestoreTimer = setInterval(() => {
        step += 1;
        if (!this.musicEnabled || step >= steps) {
          if (this.bgmRestoreTimer !== null) {
            clearInterval(this.bgmRestoreTimer);
            this.bgmRestoreTimer = null;
          }
          if (this.musicEnabled) {
            this.setBgmVolume(BGM_BASE_VOLUME);
          }
          return;
        }
        const t = step / steps;
        this.setBgmVolume(duckVol + (BGM_BASE_VOLUME - duckVol) * t);
      }, 85);
    }, Math.max(120, holdMs));
  }

  private clearBgmDuckTimers(): void {
    if (this.bgmDuckTimer !== null) {
      clearTimeout(this.bgmDuckTimer);
      this.bgmDuckTimer = null;
    }
    if (this.bgmRestoreTimer !== null) {
      clearInterval(this.bgmRestoreTimer);
      this.bgmRestoreTimer = null;
    }
  }

  private setBgmVolume(vol: number): void {
    try {
      if (this.wxBgm) this.wxBgm.volume = vol;
      if (this.webBgm) this.webBgm.volume = vol;
    } catch {
      // ignore
    }
  }

  playScoopSound(): void {
    this.playSoundEffect(SCOOP_SFX_SRC, undefined, 0.9, 36);
  }

  playPlateClinkSound(): void {
    this.playSoundEffect(PLATE_CLINK_SFX_SRC, undefined, 0.88, 36);
  }

  playIceCrackSound(): void {
    this.playSoundEffect(ICE_CRACK_SFX_SRC, undefined, 0.95, 50);
  }

  playTrayDropSound(): void {
    this.playSoundEffect(TRAY_DROP_SFX_SRC, undefined, 0.92, 40);
  }

  playCrateSmashSound(): void {
    this.playSoundEffect(CRATE_SMASH_SFX_SRC, undefined, 0.96, 55);
  }

  playFeverSlashSound(): void {
    this.duckBgm(0.24, 820);
    this.playSoundEffect(FEVER_SLASH_SFX_SRC, undefined, 1.0, 90);
  }

  playCoinSparkleSound(): void {
    this.playSoundEffect(COIN_SPARKLE_SFX_SRC, undefined, 0.92, 45);
  }

  playTileTapSound(): void {
    this.playSoundEffect(TILE_TAP_SFX_SRC, undefined, 0.88, 32);
  }

  playComboPeakSound(): void {
    this.duckBgm(0.32, 760);
    this.playSoundEffect(COMBO_PEAK_SFX_SRC, undefined, 0.96, 90);
  }

  /** 五声音阶连击升调（1->5 对应 Do-Re-Mi-Sol-La），连续消除/连合/连单越连越爽 */
  playComboStepSound(step: number, volume = 0.9): void {
    const idx = Math.max(0, Math.min(COMBO_STEP_SFX_SRCS.length - 1, Math.floor(step) - 1));
    this.playSoundEffect(COMBO_STEP_SFX_SRCS[idx]!, undefined, volume, 35);
    if (step >= 4) {
      this.playComboPeakSound();
    }
  }

  /** 果切无尽专属 5 阶升调脆爽刀切音 */
  playFruitSliceComboSound(combo: number): void {
    const idx = Math.max(0, Math.min(SLICE_COMBO_SFX_SRCS.length - 1, Math.floor(Math.max(1, combo)) - 1));
    this.playSoundEffect(SLICE_COMBO_SFX_SRCS[idx]!, undefined, 0.95, 34);
    if (combo >= 5) {
      this.playComboPeakSound();
    }
  }

  playOrderCompleteSound(): void {
    this.playSoundEffect(ORDER_COMPLETE_SFX_SRC, undefined, 0.96, 65);
  }

  playButtonSound(): void {
    this.playSoundEffect(BUTTON_SFX_SRC, undefined, 0.84, 38);
  }

  playBadgeUnlockSound(): void {
    this.duckBgm(0.22, 1400);
    this.playSoundEffect(BADGE_UNLOCK_SFX_SRC, undefined, 0.95, 100, 1);
  }

  /** 普通通关 / 常规胜利结算欢庆捷报（马林巴 + 钢片琴 + 气泡脆响，2.62s） */
  playLevelWinSound(): void {
    this.duckBgm(0.22, 2400);
    this.playSoundEffect(LEVEL_WIN_SFX_SRC, undefined, 0.96, 260, 1);
  }

  /** 盛大庆典捷报（环球盖戳 / 大师巡回 / 店铺升级 / 破纪录 / 每日首通配方，2.25s） */
  playGrandVictorySound(): void {
    this.duckBgm(0.18, 2150);
    this.playSoundEffect(GRAND_VICTORY_SFX_SRC, undefined, 1.0, 320, 1);
  }

  /** 挑战失败 / 呆萌惜败音（弱音长号轻喜剧四音下行，2.82s，自然唤起看广告复活） */
  playLevelFailSound(): void {
    this.duckBgm(0.16, 2850);
    this.playSoundEffect(LEVEL_FAIL_SFX_SRC, undefined, 1.0, 280, 1);
  }

  /** 看广告满血复活 / 逆风翻盘焕新升调音（竖琴辉光升调和弦，2.65s） */
  playReviveComebackSound(): void {
    this.duckBgm(0.26, 2400);
    this.playSoundEffect(REVIVE_COMEBACK_SFX_SRC, undefined, 0.96, 260, 1);
  }

  /** 扭蛋旋钮咔哒 + 球舱 22 颗彩蛋翻滚碰撞音 */
  playGachaPullSound(): void {
    this.playSoundEffect(GACHA_PULL_SFX_SRC, undefined, 0.94, 180, 1);
  }

  /** 扭蛋从出蛋口弹落脆开「啵！」（十连自动节流连发，节奏明快不刺耳） */
  playGachaCapsulePopSound(): void {
    this.playSoundEffect(GACHA_CAPSULE_POP_SFX_SRC, undefined, 0.9, 58, 2);
  }

  /** 常规奖励 / 扭蛋星幕揭晓闪光音 */
  playGachaRewardRevealSound(): void {
    this.duckBgm(0.24, 1450);
    this.playSoundEffect(GACHA_JACKPOT_SFX_SRC, undefined, 0.92, 140, 1);
  }

  /** 扭蛋传说 SSR / 整件出货 / 紫变金逆袭高燃爆闪音 */
  playGachaJackpotSound(): void {
    this.duckBgm(0.18, 1900);
    this.playSoundEffect(GACHA_JACKPOT_SFX_SRC, undefined, 1.0, 160, 1);
  }

  /** 四玩法通用「打乱 / 洗牌 / 刷新托盘」搅动沙沙音 */
  playToolShuffleSound(): void {
    this.playSoundEffect(TOOL_SHUFFLE_SFX_SRC, undefined, 0.92, 140, 1);
  }

  /** 四玩法通用「移除 / 上移 / 撤回 / 扩槽 / 穿戴换装」轻魔法清扫音 */
  playToolMagicSound(): void {
    this.playSoundEffect(TOOL_MAGIC_SFX_SRC, undefined, 0.92, 110, 1);
  }

  /** 锁定 / 满格 / 放不下 / 金币不足 轻柔可爱木头闷敲提示音 */
  playSoftBumpSound(): void {
    this.playSoundEffect(SOFT_BUMP_SFX_SRC, undefined, 0.82, 90, 2);
  }

  /** 首页戳动物店长 / 换新店长上岗的软弹彩蛋音 */
  playPetBoopSound(): void {
    this.playSoundEffect(PET_BOOP_SFX_SRC, undefined, 0.92, 95, 2);
  }

  /** 鲜果雨倾泻漫屏切场轻盈转场音 */
  playTransitionCascadeSound(): void {
    this.playSoundEffect(FRUIT_CASCADE_SFX_SRC, undefined, 0.74, 280, 1);
  }

  playBufferPanicSound(): void {
    this.playSoundEffect(BUFFER_PANIC_SFX_SRC, undefined, 0.86, 220, 1);
  }

  playBufferMatchSound(comboStep = 1): void {
    this.playComboStepSound(comboStep, 0.92);
  }

  playMilkTeaTraySwapSound(waveStep = 1): void {
    this.playComboStepSound(waveStep, 0.9);
  }

  playBackgroundMusic(): void {
    if (!this.musicEnabled || this.audioInterrupted) {
      return;
    }
    if (!this.initialized) {
      this.initBackgroundMusic();
      return;
    }
    try {
      if (this.wxBgm && !this.bgmPlaying) {
        this.wxBgm.play();
      }
      void this.webBgm?.play?.();
    } catch {
      // Some runtimes require a user gesture; the first tap handler will retry.
    }
  }

  pauseBackgroundMusic(): void {
    this.clearBgmDuckTimers();
    this.bgmPlaying = false;
    try {
      this.wxBgm?.pause();
      this.webBgm?.pause?.();
    } catch {
      // Pausing audio should never block gameplay.
    }
  }

  useDefaultBackgroundMusic(): void {
    this.switchBackgroundMusic(DEFAULT_BGM_SRC);
  }

  useFruitSliceBackgroundMusic(): void {
    this.switchBackgroundMusic(FRUIT_SLICE_BGM_SRC);
  }

  useMilkTeaShopBackgroundMusic(): void {
    this.switchBackgroundMusic(MILK_TEA_SHOP_BGM_SRC);
  }

  private playSoundEffect(
    src: string,
    maxDurationSec?: number,
    volume = 0.88,
    throttleMs = DEFAULT_SFX_THROTTLE_MS,
    maxVoices = POLY_VOICES_PER_SFX,
  ): void {
    if (!this.soundEnabled) {
      if (maxVoices <= 1 && SETTLEMENT_STINGER_SRCS.includes(src)) {
        console.log(`[AudioManager] skipped ${src} (soundEnabled=false)`);
      }
      return;
    }

    const now = Date.now();
    const last = this.lastPlayedAt.get(src) ?? 0;
    if (throttleMs > 0 && now - last < throttleMs) {
      return;
    }
    this.lastPlayedAt.set(src, now);

    const api = typeof wx !== 'undefined' ? wx : null;
    const create = api?.createInnerAudioContext;
    if (create) {
      const boundCreate = create.bind(api);
      if (maxVoices <= 1) {
        this.playWxOneShotStinger(boundCreate, src, maxDurationSec, volume);
      } else {
        this.playWxSfx(boundCreate, src, maxDurationSec, volume, Math.max(2, maxVoices));
      }
      return;
    }

    if (typeof Audio === 'undefined') {
      return;
    }
    this.playWebSfx(src, maxDurationSec, volume, Math.max(1, maxVoices));
  }

  private countWxSfxContexts(): number {
    let total = 0;
    for (const voices of this.sfxPool.values()) {
      total += voices.length;
    }
    return total;
  }

  /** 全局 LRU 回收：优先销毁最久未用的空闲 InnerAudioContext，保证微信 iOS 永不触顶哑音 */
  private evictOldestWxSfxContext(excludeSrc: string): boolean {
    let victim: PooledSfx | null = null;
    let victimPool: PooledSfx[] | null = null;
    let victimIndex = -1;

    // 第一轮：优先回收其他 src 的空闲上下文
    for (const [poolSrc, voices] of this.sfxPool.entries()) {
      if (poolSrc === excludeSrc) continue;
      for (let i = 0; i < voices.length; i += 1) {
        const cand = voices[i]!;
        if (cand.busy) continue;
        if (!victim || cand.lastUsedAt < victim.lastUsedAt) {
          victim = cand;
          victimPool = voices;
          victimIndex = i;
        }
      }
    }
    // 第二轮兜底：若其他池都在播，回收全局最久未用的一路（含忙碌最久者）
    if (!victim) {
      for (const [poolSrc, voices] of this.sfxPool.entries()) {
        if (poolSrc === excludeSrc) continue;
        for (let i = 0; i < voices.length; i += 1) {
          const cand = voices[i]!;
          if (!victim || cand.lastUsedAt < victim.lastUsedAt) {
            victim = cand;
            victimPool = voices;
            victimIndex = i;
          }
        }
      }
    }
    if (!victim || !victimPool || victimIndex < 0) {
      return false;
    }
    if (victim.stopTimer !== null) {
      clearTimeout(victim.stopTimer);
      victim.stopTimer = null;
    }
    if (victim.kickTimer !== null) {
      clearTimeout(victim.kickTimer);
      victim.kickTimer = null;
    }
    try {
      victim.ctx.stop?.();
      victim.ctx.destroy?.();
    } catch {
      // ignore
    }
    victimPool.splice(victimIndex, 1);
    if (victimPool.length === 0) {
      this.sfxPool.delete(victim.src);
    }
    return true;
  }

  private flushPendingAfterInterrupt(): void {
    if (this.interruptFallbackTimer !== null) {
      clearTimeout(this.interruptFallbackTimer);
      this.interruptFallbackTimer = null;
    }
    const now = Date.now();
    const queue = this.pendingAfterInterrupt.splice(0, this.pendingAfterInterrupt.length);
    for (const item of queue) {
      if (now - item.queuedAt <= 1800) {
        try {
          item.fn();
        } catch {
          // ignore
        }
      }
    }
  }

  /**
   * 微信真机仪式感 / 结算 / 失败 / 道具单次音效专用通道：
   * 1. 优先走 wx.createWebAudioContext() 硬件混音（主包 4 支胜负/复活音效启动已预解码进内存，<1ms 零延迟直出，
   *    彻底绕过 iOS AVPlayer 与循环 BGM 抢焦点 / 首播静音顽疾）；
   * 2. 若 WebAudio 不可用或解码异常，无缝回退至 xiaochu2 实证可用的 InnerAudioContext 简洁直播（零 seek(0)）；
   * 3. 若恰好在激励视频广告关闭瞬间（audioInterrupted 尚未恢复），自动暂存至 onAudioInterruptionEnd 后 80ms 补播。
   */
  private playWxOneShotStinger(
    create: () => WxInnerAudioContext,
    src: string,
    maxDurationSec?: number,
    volume = 0.96,
  ): void {
    const isCoreSettlement = SETTLEMENT_STINGER_SRCS.includes(src);
    if (this.audioInterrupted) {
      if (isCoreSettlement) {
        console.log(`[AudioManager] queued ${src} (audioInterrupted=true)`);
      }
      this.pendingAfterInterrupt.push({
        queuedAt: Date.now(),
        fn: () => this.playWxOneShotStinger(create, src, maxDurationSec, volume),
      });
      if (this.interruptFallbackTimer === null) {
        this.interruptFallbackTimer = setTimeout(() => {
          this.interruptFallbackTimer = null;
          this.audioInterrupted = false;
          this.applyWeChatAudioOption();
          this.flushPendingAfterInterrupt();
        }, 320);
      }
      return;
    }

    const wa = this.ensureWxWebAudio();
    if (wa) {
      this.playViaWxWebAudio(wa, create, src, maxDurationSec, volume, isCoreSettlement);
      return;
    }

    this.playWxInnerOneShot(create, src, maxDurationSec, volume, isCoreSettlement);
  }

  private playViaWxWebAudio(
    wa: ReturnType<NonNullable<typeof wx.createWebAudioContext>>,
    createInner: () => WxInnerAudioContext,
    src: string,
    maxDurationSec: number | undefined,
    volume: number,
    logDiag: boolean,
  ): void {
    const startDecoded = (buf: { duration?: number; sampleRate?: number }, fromCache: boolean): void => {
      try {
        this.resumeWxWebAudioIfNeeded();
        const prevStop = this.activeWebAudioStops.get(src);
        if (prevStop) {
          prevStop();
        }
        const source = wa.createBufferSource();
        source.buffer = buf;
        const gain = wa.createGain();
        gain.gain.value = Math.max(0, Math.min(1, volume));
        source.connect(gain);
        gain.connect(wa.destination);

        let stopped = false;
        const stopFn = (): void => {
          if (stopped) return;
          stopped = true;
          if (this.activeWebAudioStops.get(src) === stopFn) {
            this.activeWebAudioStops.delete(src);
          }
          try {
            source.stop?.(0);
          } catch {
            // ignore
          }
        };
        this.activeWebAudioStops.set(src, stopFn);
        source.onended = () => {
          if (this.activeWebAudioStops.get(src) === stopFn) {
            this.activeWebAudioStops.delete(src);
          }
        };
        const runStart = (): void => {
          if (stopped) return;
          try {
            source.start(0);
            if (logDiag) {
              console.log(
                `[AudioManager] stinger play: ${src} engine=webaudio(${fromCache ? 'cached' : 'fresh'}) state=${wa.state ?? 'unknown'} dur=${(buf.duration ?? 0).toFixed(2)}s vol=${volume}`,
              );
            }
          } catch (startErr) {
            console.warn('[AudioManager] WebAudio start() failed, fallback inner:', src, startErr);
            this.playWxInnerOneShot(createInner, src, maxDurationSec, volume, logDiag);
          }
        };
        if (wa.state === 'suspended' && typeof wa.resume === 'function') {
          const p = wa.resume();
          if (p && typeof (p as Promise<void>).then === 'function') {
            void (p as Promise<void>).then(runStart, runStart);
          } else {
            runStart();
          }
        } else {
          runStart();
        }
      } catch (err) {
        console.warn('[AudioManager] WebAudio start failed, fallback inner:', src, err);
        this.playWxInnerOneShot(createInner, src, maxDurationSec, volume, logDiag);
      }
    };

    const cached = this.wxWebAudioBuffers.get(src);
    if (cached) {
      startDecoded(cached, true);
      return;
    }

    void this.loadWxWebAudioBuffer(src)
      .then((buf) => {
        startDecoded(buf, false);
      })
      .catch((err) => {
        console.warn('[AudioManager] WebAudio load/decode failed, fallback inner:', src, err);
        this.playWxInnerOneShot(createInner, src, maxDurationSec, volume, logDiag);
      });
  }

  private playWxInnerOneShot(
    create: () => WxInnerAudioContext,
    src: string,
    maxDurationSec?: number,
    volume = 0.96,
    logDiag = false,
  ): void {
    const prevCleanup = this.activeStingers.get(src);
    if (prevCleanup) {
      prevCleanup();
    }
    while (this.countWxSfxContexts() + this.activeStingers.size >= MAX_WX_SFX_CONTEXTS) {
      if (!this.evictOldestWxSfxContext(src)) break;
    }

    const ctx = create();
    ctx.loop = false;
    ctx.volume = Math.max(0, Math.min(1, volume));
    ctx.obeyMuteSwitch = false;
    ctx.autoplay = false;

    let started = false;
    let cleaned = false;
    let safetyTimer: ReturnType<typeof setTimeout> | null = null;
    let kickTimer: ReturnType<typeof setTimeout> | null = null;

    const clearKick = (): void => {
      if (kickTimer !== null) {
        clearTimeout(kickTimer);
        kickTimer = null;
      }
    };

    const cleanup = (): void => {
      if (cleaned) return;
      cleaned = true;
      clearKick();
      if (safetyTimer !== null) {
        clearTimeout(safetyTimer);
        safetyTimer = null;
      }
      if (this.activeStingers.get(src) === cleanup) {
        this.activeStingers.delete(src);
      }
      try {
        ctx.stop?.();
        ctx.destroy?.();
      } catch {
        // ignore
      }
    };
    this.activeStingers.set(src, cleanup);

    ctx.onPlay?.(() => {
      started = true;
      clearKick();
      if (logDiag) {
        console.log(`[AudioManager] stinger onPlay: ${src} engine=inner`);
      }
    });
    ctx.onCanplay?.(() => {
      if (!started && !cleaned) {
        try {
          ctx.play();
        } catch {
          // ignore
        }
      }
    });
    ctx.onEnded?.(cleanup);
    ctx.onError?.((error) => {
      console.warn('[AudioManager] Stinger SFX failed', src, error);
      cleanup();
    });

    const fallbackMs = maxDurationSec !== undefined
      ? Math.max(250, Math.round(maxDurationSec * 1000))
      : 6500;
    safetyTimer = setTimeout(cleanup, fallbackMs);

    // 对齐 xiaochu2 iOS 实证方案：先设 src 再调 play()，不设 autoplay=true 也不调 seek(0)
    ctx.src = src;
    if (logDiag) {
      console.log(`[AudioManager] stinger play: ${src} engine=inner vol=${volume}`);
    }
    try {
      ctx.play();
    } catch {
      // onCanplay / kickTimer 会接棒
    }
    kickTimer = setTimeout(() => {
      kickTimer = null;
      if (!started && !cleaned) {
        try {
          ctx.play();
        } catch {
          // ignore
        }
      }
    }, 100);
  }

  private playWxSfx(
    create: () => WxInnerAudioContext,
    src: string,
    maxDurationSec?: number,
    volume = 0.88,
    maxVoices = POLY_VOICES_PER_SFX,
  ): void {
    let voices = this.sfxPool.get(src);
    if (!voices) {
      voices = [];
      this.sfxPool.set(src, voices);
    }

    let entry = voices.find((v) => !v.busy);
    let isBrandNew = false;
    if (!entry && voices.length < maxVoices) {
      while (this.countWxSfxContexts() + this.activeStingers.size >= MAX_WX_SFX_CONTEXTS) {
        if (!this.evictOldestWxSfxContext(src)) break;
      }
      const ctx = create();
      ctx.loop = false;
      ctx.volume = Math.max(0, Math.min(1, volume));
      ctx.obeyMuteSwitch = false;
      ctx.autoplay = false;
      const created: PooledSfx = {
        src,
        ctx,
        busy: true,
        hasPlayed: false,
        startedCurrent: false,
        lastUsedAt: Date.now(),
        stopTimer: null,
        kickTimer: null,
      };
      const clearTimers = (): void => {
        if (created.stopTimer !== null) {
          clearTimeout(created.stopTimer);
          created.stopTimer = null;
        }
        if (created.kickTimer !== null) {
          clearTimeout(created.kickTimer);
          created.kickTimer = null;
        }
      };
      ctx.onPlay?.(() => {
        created.hasPlayed = true;
        created.startedCurrent = true;
        if (created.kickTimer !== null) {
          clearTimeout(created.kickTimer);
          created.kickTimer = null;
        }
      });
      ctx.onCanplay?.(() => {
        if (!created.startedCurrent && created.busy) {
          try {
            ctx.play();
          } catch {
            // ignore
          }
        }
      });
      ctx.onEnded?.(() => {
        clearTimers();
        created.busy = false;
        created.startedCurrent = false;
      });
      ctx.onError?.((error) => {
        console.warn('[AudioManager] SFX failed', src, error);
        clearTimers();
        created.busy = false;
        created.startedCurrent = false;
      });
      ctx.src = src;
      voices.push(created);
      entry = created;
      isBrandNew = true;
    }
    if (!entry) {
      const cursor = this.sfxCursor.get(src) ?? 0;
      entry = voices[cursor % voices.length]!;
      this.sfxCursor.set(src, cursor + 1);
    }

    if (entry.stopTimer !== null) {
      clearTimeout(entry.stopTimer);
      entry.stopTimer = null;
    }
    if (entry.kickTimer !== null) {
      clearTimeout(entry.kickTimer);
      entry.kickTimer = null;
    }
    entry.lastUsedAt = Date.now();
    try {
      entry.ctx.volume = Math.max(0, Math.min(1, volume));
      if (isBrandNew) {
        // 对齐 xiaochu2 iOS 实证方案：新建实例直接 play()，绝不调 seek(0)，100ms 兜底防冷解码延迟
        entry.ctx.play();
        const target = entry;
        target.kickTimer = setTimeout(() => {
          target.kickTimer = null;
          if (!target.startedCurrent && target.busy) {
            try {
              target.ctx.play();
            } catch {
              // ignore
            }
          }
        }, 100);
      } else {
        entry.ctx.autoplay = false;
        entry.startedCurrent = false;
        if (entry.busy) {
          entry.ctx.stop?.();
        }
        entry.ctx.play();
        const target = entry;
        target.kickTimer = setTimeout(() => {
          target.kickTimer = null;
          if (!target.startedCurrent && target.busy) {
            try {
              target.ctx.stop?.();
              target.ctx.play();
            } catch {
              // ignore
            }
          }
        }, 80);
      }
      entry.busy = true;
    } catch {
      entry.busy = false;
      return;
    }
    const releaseMs = maxDurationSec !== undefined
      ? Math.max(POOLED_SFX_SAFETY_RELEASE_MS, Math.round(maxDurationSec * 1000))
      : POOLED_SFX_SAFETY_RELEASE_MS;
    const sfxEntry = entry;
    sfxEntry.stopTimer = setTimeout(() => {
      sfxEntry.stopTimer = null;
      if (sfxEntry.kickTimer !== null) {
        clearTimeout(sfxEntry.kickTimer);
        sfxEntry.kickTimer = null;
      }
      sfxEntry.busy = false;
      sfxEntry.startedCurrent = false;
    }, releaseMs);
  }

  private playWebSfx(
    src: string,
    maxDurationSec?: number,
    volume = 0.88,
    maxVoices = POLY_VOICES_PER_SFX,
  ): void {
    let voices = this.webSfxPool.get(src);
    if (!voices) {
      voices = [];
      this.webSfxPool.set(src, voices);
    }
    const cursor = this.sfxCursor.get(src) ?? 0;
    let sfx: HTMLAudioElement;
    if (voices.length < maxVoices) {
      sfx = new Audio(src);
      sfx.preload = 'auto';
      voices.push(sfx);
    } else {
      sfx = voices[cursor % voices.length]!;
      this.sfxCursor.set(src, cursor + 1);
    }
    try {
      sfx.volume = Math.max(0, Math.min(1, volume));
      sfx.currentTime = 0;
      void sfx.play();
    } catch {
      return;
    }
    if (maxDurationSec !== undefined) {
      const node = sfx;
      setTimeout(() => {
        try {
          node.pause();
          node.currentTime = 0;
        } catch {
          // ignore
        }
      }, Math.max(0, maxDurationSec) * 1000);
    }
  }

  private bindFirstGestureReplay(): void {
    if (this.firstGestureBound) {
      return;
    }
    this.firstGestureBound = true;

    const api = typeof wx !== 'undefined' ? wx : null;
    if (api?.onTouchStart) {
      api.onTouchStart(() => {
        this.resumeWxWebAudioIfNeeded();
        this.playBackgroundMusic();
      });
      return;
    }

    const root = typeof globalThis !== 'undefined' ? globalThis : null;
    root?.addEventListener?.('pointerdown', () => this.playBackgroundMusic(), { once: true });
    root?.addEventListener?.('touchstart', () => this.playBackgroundMusic(), { once: true });
  }

  private bindWeChatAudioLifecycle(): void {
    if (this.lifecycleBound) return;
    this.lifecycleBound = true;
    const api = typeof wx !== 'undefined' ? (wx as Record<string, any>) : null;
    if (!api) return;
    const resumeAfterSession = (): void => {
      this.audioInterrupted = false;
      this.applyWeChatAudioOption();
      this.resumeWxWebAudioIfNeeded();
      if (this.musicEnabled) {
        this.playBackgroundMusic();
      }
      if (this.pendingAfterInterrupt.length > 0) {
        setTimeout(() => this.flushPendingAfterInterrupt(), 80);
      }
    };
    try {
      api.onAudioInterruptionBegin?.(() => {
        this.audioInterrupted = true;
        this.pauseBackgroundMusic();
      });
      api.onAudioInterruptionEnd?.(() => {
        resumeAfterSession();
      });
      api.onShow?.(() => {
        resumeAfterSession();
      });
    } catch {
      // ignore unsupported lifecycle hooks
    }
  }

  private switchBackgroundMusic(src: string): void {
    if (this.bgmSrc === src) {
      this.playBackgroundMusic();
      return;
    }
    this.bgmSrc = src;
    if (!this.initialized) {
      if (this.musicEnabled) {
        this.initBackgroundMusic();
      }
      return;
    }
    try {
      if (this.wxBgm) {
        this.bgmPlaying = false;
        this.wxBgm.stop?.();
        this.wxBgm.loop = true;
        this.wxBgm.volume = BGM_BASE_VOLUME;
        this.wxBgm.autoplay = this.musicEnabled;
        // 严禁在更换 src 后立刻调 seek(0)，避免微信 iOS/Android 切曲静音卡死
        this.wxBgm.src = src;
      }
      if (this.webBgm) {
        this.webBgm.pause();
        this.webBgm.src = src;
        this.webBgm.loop = true;
        this.webBgm.volume = BGM_BASE_VOLUME;
        this.webBgm.load();
      }
    } catch {
      // 切换曲目失败不应打断玩法；下一次点击会继续尝试播放当前 src。
    }
    if (this.webBgm) {
      this.playBackgroundMusic();
    }
  }

  reloadSettingsFromPersist(): void {
    const next = this.readSettings();
    const musicChanged = next.musicEnabled !== this.musicEnabled;
    this.musicEnabled = next.musicEnabled;
    this.soundEnabled = next.soundEnabled;
    if (musicChanged) {
      if (this.musicEnabled) {
        this.playBackgroundMusic();
      } else {
        this.pauseBackgroundMusic();
      }
    }
  }

  private readSettings(): UserAudioSettings {
    const stored = PersistService.readJSON<Partial<UserAudioSettings>>(USER_SETTINGS_KEY);
    return {
      musicEnabled: stored?.musicEnabled !== false,
      soundEnabled: stored?.soundEnabled !== false,
    };
  }

  private writeSettings(): void {
    const prev = PersistService.readJSON<Partial<UserAudioSettings>>(USER_SETTINGS_KEY) ?? {};
    PersistService.writeJSON(USER_SETTINGS_KEY, {
      ...prev,
      musicEnabled: this.musicEnabled,
      soundEnabled: this.soundEnabled,
    });
  }
}

const holder: Record<string, any> = typeof GameGlobal !== 'undefined' ? GameGlobal : (globalThis as Record<string, any>);
if (!holder.__hotPotAudioManager) {
  holder.__hotPotAudioManager = new AudioManagerClass();
}

export const AudioManager: AudioManagerClass = holder.__hotPotAudioManager;
