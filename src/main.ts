import '@/core/pixiUnsafeEvalPatch';
import { defaultWxPrivacyGate } from '@gp/publish-sdk';
import { analytics, initAnalytics, setAnalyticsUserId } from '@/analytics';
import { AttributionManager } from '@/analytics/AttributionManager';
import { AudioManager } from '@/core/AudioManager';
import { Game } from '@/core/Game';
import { Platform } from '@/core/PlatformService';
import { PublishHub } from '@/core/PublishHub';
import { SceneManager } from '@/core/SceneManager';
import { LoadingOverlay } from '@/gameobjects/LoadingOverlay';
import {
  getMaxUnlockedBowlBadgeLevelNumber,
  getMaxUnlockedBowlLevelIndex,
  hasBowlProgressRecord,
  markBowlProgressStarted,
  setBowlLevelIndex,
} from '@/game/BowlProgress';
import { CloudSyncManager } from '@/managers/CloudSyncManager';
import { BowlScene } from '@/scenes/BowlScene';
import { CatalogScene } from '@/scenes/CatalogScene';
import { DailyLimitedScene } from '@/scenes/DailyLimitedScene';
import { FruitSliceEndlessScene } from '@/scenes/FruitSliceEndlessScene';
import { GachaScene } from '@/scenes/GachaScene';
import { HomeScene } from '@/scenes/HomeScene';
import { LeaderboardScene } from '@/scenes/LeaderboardScene';
import { MilkTeaTrayDemoScene } from '@/scenes/MilkTeaTrayDemoScene';
import { isFirstLevelTutorialDone } from '@/utils/tutorialState';
import { setupWechatShare } from '@/utils/wechatShare';

async function main(): Promise<void> {
  try {
    const canvas = (typeof GameGlobal !== 'undefined' && GameGlobal.canvas)
      || (typeof globalThis !== 'undefined' && (globalThis as Record<string, any>).canvas);

    if (!canvas) {
      throw new Error('Canvas not found');
    }

    Game.init(canvas);
    setupWechatShare();
    initAnalytics();
    analytics.trackBootMilestone('boot_start', 0);
    AttributionManager.init();
    PublishHub.initLifecycle();

    const loadingOverlay = new LoadingOverlay(Game.logicWidth, Game.logicHeight, Game.safeTop, {
      boot: true,
    });
    Game.stage.addChild(loadingOverlay.container);
    loadingOverlay.setProgress(0.08, '正在加载资源...');
    await loadingOverlay.loadAssets();
    loadingOverlay.setProgress(0.28, '正在初始化账号...');

    CloudSyncManager.prewarm();
    loadingOverlay.setProgress(0.48, '正在同步云端存档...');
    const startupSync = await CloudSyncManager.awaitAuthoritativeStartup();
    console.log(`[CloudSync] startup gate result status=${startupSync.status}, reason=${startupSync.reason}`);

    if (CloudSyncManager.userId) {
      setAnalyticsUserId(CloudSyncManager.userId);
      AttributionManager.bindUser(CloudSyncManager.userId);
      analytics.trackBootMilestone('login_ok');
      // 旁路异步拉取经分 GameManage（远程 GM / 8 位短码 / 版本控），绝不阻塞进游戏
      void PublishHub.syncRemoteManageConfig();
    }

    // session_start 严格在 setAnalyticsUserId 之后触发，杜绝 DAU 双计
    analytics.trackSessionStart('main', startupSync.status, {
      with_user_id: !!CloudSyncManager.userId,
      ...AttributionManager.sessionParams(),
    });
    loadingOverlay.setProgress(0.72, '正在准备夏日果盘...');

    AudioManager.initBackgroundMusic();
    Platform.onHide(() => {
      void CloudSyncManager.flushNow('app-hide');
    });

    const homeScene = new HomeScene();
    const bowlScene = new BowlScene();
    const dailyLimitedScene = new DailyLimitedScene();
    const fruitSliceScene = new FruitSliceEndlessScene();
    const gachaScene = new GachaScene();
    const catalogScene = new CatalogScene();
    const leaderboardScene = new LeaderboardScene();
    const milkTeaTrayDemoScene = new MilkTeaTrayDemoScene();
    SceneManager.register(homeScene);
    SceneManager.register(bowlScene);
    SceneManager.register(dailyLimitedScene);
    SceneManager.register(fruitSliceScene);
    SceneManager.register(gachaScene);
    SceneManager.register(catalogScene);
    SceneManager.register(leaderboardScene);
    SceneManager.register(milkTeaTrayDemoScene);
    // 纯新号首次进入：跳过首页直接进入第 1 关并触发局内双洞新手指引，同时后台预热主城
    const isFirstTimeDirectBowl =
      !hasBowlProgressRecord()
      && getMaxUnlockedBowlLevelIndex() === 0
      && getMaxUnlockedBowlBadgeLevelNumber() === 0
      && !isFirstLevelTutorialDone();

    let enteredDirectBowl = false;
    if (isFirstTimeDirectBowl) {
      try {
        markBowlProgressStarted();
        setBowlLevelIndex(0);
        loadingOverlay.setProgress(0.86, '正在进入第 1 关...');
        await SceneManager.prepare('bowl');
        loadingOverlay.setProgress(1, '开始捞水果');
        analytics.trackBootMilestone('home_ready', undefined, { entry_scene: 'bowl_l1_direct' });
        SceneManager.switchTo('bowl');
        enteredDirectBowl = true;
      } catch (directErr) {
        console.warn('[main] direct L1 boot failed, falling back to home', directErr);
      }
    }

    if (!enteredDirectBowl) {
      loadingOverlay.setProgress(0.88, '正在进入主界面...');
      await SceneManager.prepare('home');
      loadingOverlay.setProgress(1, '开始捞水果');
      analytics.trackBootMilestone('home_ready', undefined, { entry_scene: 'home' });
      SceneManager.switchTo('home');
    }

    await loadingOverlay.fadeOut(280);

    if (enteredDirectBowl) {
      // 玩家在体验第 1 关期间静默预热主城资源，点返回首页 0 等待
      void SceneManager.prepare('home').catch((err) => {
        console.warn('[main] background home prewarm failed', err);
      });
    }

    // 启动揭幕后 1 帧发起微信官方隐私授权预检（已同意静默通过，未同意弹微信官方指引）
    setTimeout(() => {
      void defaultWxPrivacyGate.ensurePrivacy(true);
    }, 32);
  } catch (error) {
    console.error('[main] boot failed', error);
  }
}

main();
