/**
 * 果切无尽 v4（「晴窗夏日鲜果厨房料理台」原创实景构图）响应式布局计算。
 * - 上半 ~61%：清透晴窗小白砖厨房亮墙，无框满铺大颗饱满鲜果（顶部洁净避让胶囊/标题，底部 V 形贴合料理台斜坡）
 * - 下半 ~39%：左右鲜苹果绿搪瓷斜坡 + 暖蜂蜜橡木橱柜 + 宽阔垂直切果槽 + 核桃木砧板解锁 + 陶瓷切果碗
 * - 1:1 等比尺寸：上方鲜果与落入切果槽中的鲜果保持完全一致的大果尺寸（零缩小），无多余底影
 */
export interface FruitSliceLayout {
  width: number;
  height: number;
  safeTop: number;
  compact: boolean;

  // 顶部极简左上悬浮（彻底避让右上微信胶囊与「更多游戏」浮标，且下方预留完整净空避免压果）
  backBtnX: number;
  backBtnY: number;
  coinX: number;
  coinY: number;
  stageBadgeX: number;
  stageBadgeY: number;

  // 上半晴窗厨房无框鲜果区（顶部净空 + 底部有机 V 形底沿）
  fruitTopY: number;
  fruitSidePad: number;
  fruitMinRadius: number;
  fruitMaxRadius: number;
  fruitTargetCount: number;

  // 下半苹果绿斜坡料理台与蜂蜜橡木橱柜
  cliffHeight: number;
  cliffOuterTopY: number;
  cliffInnerTopY: number;
  canyonCenterX: number;
  canyonW: number;
  leftCliffInnerX: number;
  rightCliffInnerX: number;
  leftCliffW: number;
  rightCliffW: number;

  // 垂直切果槽内部堆叠参数（1:1 等比大果，零缩小）
  pipeFruitRadius: number;
  pipeSlotStep: number;
  canyonFloorY: number;

  // 横卡切果槽下段的核桃木解锁砧板 & 最底端陶瓷切果碗
  plankW: number;
  plankH: number;
  plankCenterY: number;
  plankTopY: number;
  basketCenterY: number;
  basketW: number;
  basketH: number;

  // 左右苹果绿斜坡零框融景 HUD
  leftHudX: number;
  leftHudY: number;
  rightHudX: number;
  rightHudY: number;

  // 左右暖木橱柜底端亮绿大胶囊道具钮（主厨切消 / 打乱）
  toolBtnW: number;
  toolBtnH: number;
  toolBtnY: number;
  toolElimX: number;
  toolShuffleX: number;
}

export function computeFruitSliceLayout(
  width: number,
  height: number,
  safeTop: number,
): FruitSliceLayout {
  const aspect = height / Math.max(1, width);
  const compact = aspect < 1.9;
  const cx = Math.round(width / 2);

  // 1. 顶部统一高辨识蓝钮返回键 + 全游戏通用半透明黑色遮罩金币条（远离右上微信胶囊与「更多游戏」）
  const backBtnX = 48;
  const backBtnY = Math.round(safeTop + 32);
  const coinX = 112;
  const coinY = backBtnY;
  const stageBadgeX = Math.round(width * 0.48);
  const stageBadgeY = backBtnY;

  // 2. 鲜绿斜坡料理台与暖木橱柜：收窄切果槽至紧致贴果宽度（仅留 ~10px 侧缝），彻底告别两侧空荡，校准 3→5 格策略挑战！
  const cliffHeight = Math.round(height * (compact ? 0.37 : 0.358));
  const cliffOuterTopY = height - cliffHeight;
  const canyonW = compact ? 110 : 114;
  const leftCliffInnerX = Math.round(cx - canyonW / 2);
  const rightCliffInnerX = Math.round(cx + canyonW / 2);
  const leftCliffW = leftCliffInnerX;
  const rightCliffW = width - rightCliffInnerX;
  // 自然 22° 鲜苹果绿搪瓷斜坡（与 340×714 精灵内口比例 0.165 精确对应）
  const cliffInnerTopY = cliffOuterTopY + Math.round(cliffHeight * 0.165);

  // 3. 切果槽底端双层陶瓷切果碗（后壁在果后，前唇在果前）& 紧贴槽宽的大号 1:1 正方形核桃木解锁箱
  const basketW = canyonW + 38;
  const basketH = compact ? 92 : 96;
  const basketCenterY = height - (compact ? 40 : 42);
  // 解锁后最底层大果底缘轻落于陶瓷碗内腔（前唇下方 ~17px），82% 饱满外露、零穿帮！
  const canyonFloorY = basketCenterY + (compact ? 10 : 12);

  // 1:1 正方形核桃木解锁箱：严密填满底槽；未解锁稳容 3 颗大果（第 4 颗溢出），解锁直降 ~138px 扩容至 5 颗（+2 格救命空间！）
  const plankW = canyonW - 2;
  const plankH = compact ? 118 : 124;
  const plankBottomY = basketCenterY - 2;
  const plankTopY = plankBottomY - plankH;
  const plankCenterY = Math.round(plankTopY + plankH / 2);

  // 4. 饱满 1:1 等比大果：视觉主体紧贴 114px 槽壁，堆叠实打实相切落座（绝不悬浮、绝不缩水！）
  const fruitMinRadius = compact ? 45 : 47;
  const fruitMaxRadius = compact ? 47 : 49;
  const pipeFruitRadius = compact ? 46 : 48;
  const pipeSlotStep = compact ? 76 : 82;

  // 5. 上半晴窗厨房全幅大水果区（顶部完整避开标题/胶囊/更多游戏，大果饱满紧密错落）
  const fruitTopY = Math.round(backBtnY + (compact ? 68 : 76));
  const fruitSidePad = 52;
  const fruitTargetCount = compact ? 52 : 58;

  // 6. 左右苹果绿斜坡融景零框 HUD（稳落斜坡与柜面上沿，避开左抹布）
  const leftHudX = 98;
  const leftHudY = cliffOuterTopY + (compact ? 56 : 64);
  const rightHudX = width - 94;
  const rightHudY = cliffOuterTopY + (compact ? 52 : 60);

  // 7. 底部左右亮绿立体胶囊道具钮（居中稳落暖木柜门，完整让出右下薄荷盆栽与蜂蜜罐！）
  const toolBtnW = compact ? 172 : 188;
  const toolBtnH = compact ? 82 : 90;
  const toolBtnY = height - (compact ? 52 : 62);
  const toolElimX = Math.round(leftCliffW * 0.56);
  const toolShuffleX = Math.round(rightCliffInnerX + rightCliffW * 0.43);

  return {
    width,
    height,
    safeTop,
    compact,
    backBtnX,
    backBtnY,
    coinX,
    coinY,
    stageBadgeX,
    stageBadgeY,
    fruitTopY,
    fruitSidePad,
    fruitMinRadius,
    fruitMaxRadius,
    fruitTargetCount,
    cliffHeight,
    cliffOuterTopY,
    cliffInnerTopY,
    canyonCenterX: cx,
    canyonW,
    leftCliffInnerX,
    rightCliffInnerX,
    leftCliffW,
    rightCliffW,
    pipeFruitRadius,
    pipeSlotStep,
    canyonFloorY,
    plankW,
    plankH,
    plankCenterY,
    plankTopY,
    basketCenterY,
    basketW,
    basketH,
    leftHudX,
    leftHudY,
    rightHudX,
    rightHudY,
    toolBtnW,
    toolBtnH,
    toolBtnY,
    toolElimX,
    toolShuffleX,
  };
}

/**
 * 计算某个 X 坐标处，厨房亮墙水果云的自然下边界 Y（呈 V 形贴合左右料理台斜坡上沿）
 */
export function getSkyFruitMaxYAtX(layout: FruitSliceLayout, x: number): number {
  const cx = layout.canyonCenterX;
  const distNorm = Math.min(1, Math.abs(x - cx) / Math.max(1, cx));
  const slopeY = layout.cliffInnerTopY + (layout.cliffOuterTopY - layout.cliffInnerTopY) * distNorm;
  return slopeY - (layout.compact ? 42 : 50);
}
