/**
 * 果切无尽 v3（对标《消个水果》全屏通透实景构图）响应式布局计算。
 * - 上半 ~62%：开放晴空蓝天，无框满铺大颗饱满鲜果（底部呈 V 形呼应下方草坡峡谷）
 * - 下半 ~38%：整幅手绘青草藤蔓石砖悬崖 + 宽阔深邃砖砌垂直峡谷井道 + 木板解锁 + 编织果篮
 * - 全屏零文本框：分数/最高浮雕融于左草坡，下个解锁水果暗剪影+百分比融于右草坡，双亮绿大胶囊钮嵌于左右石墙底端
 */
export interface FruitSliceLayout {
  width: number;
  height: number;
  safeTop: number;
  compact: boolean;

  // 顶部极简左上悬浮（彻底避让右上微信胶囊与「更多游戏」浮标）
  backBtnX: number;
  backBtnY: number;
  coinX: number;
  coinY: number;
  stageBadgeX: number;
  stageBadgeY: number;

  // 上半晴空无框鲜果区（有机 V 形底沿）
  fruitTopY: number;
  fruitSidePad: number;
  fruitMinRadius: number;
  fruitMaxRadius: number;
  fruitTargetCount: number;

  // 下半青草藤蔓石砖悬崖峡谷
  cliffHeight: number;
  cliffOuterTopY: number;
  cliffInnerTopY: number;
  canyonCenterX: number;
  canyonW: number;
  leftCliffInnerX: number;
  rightCliffInnerX: number;
  leftCliffW: number;
  rightCliffW: number;

  // 砖砌峡谷内部堆叠参数（宽阔自然叠放 6–8 颗大果）
  pipeFruitRadius: number;
  pipeSlotStep: number;
  canyonFloorY: number;

  // 横卡峡谷下段的原木解锁板 & 最底端编织野餐果篮
  plankW: number;
  plankH: number;
  plankCenterY: number;
  plankTopY: number;
  basketCenterY: number;
  basketW: number;
  basketH: number;

  // 左右草坡零框融景 HUD
  leftHudX: number;
  leftHudY: number;
  rightHudX: number;
  rightHudY: number;

  // 左右石墙底端亮绿大胶囊道具钮（消除 / 打乱）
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

  // 1. 顶部极简左上操控（完全远离右上微信胶囊与「更多游戏」）
  const backBtnX = 44;
  const backBtnY = Math.round(safeTop + 28);
  const coinX = 104;
  const coinY = backBtnY;
  const stageBadgeX = Math.round(width * 0.43);
  const stageBadgeY = backBtnY;

  // 2. 青草石砖悬崖峡谷（占下半屏 ~38%-39%，完美复刻《消个水果》黄金 62/38 比例）
  const cliffHeight = Math.round(height * (compact ? 0.39 : 0.38));
  const cliffOuterTopY = height - cliffHeight;
  const canyonW = compact ? 134 : 144;
  const leftCliffInnerX = Math.round(cx - canyonW / 2);
  const rightCliffInnerX = Math.round(cx + canyonW / 2);
  const leftCliffW = leftCliffInnerX;
  const rightCliffW = width - rightCliffInnerX;
  // 草坡斜度 ~25°：内口位于悬崖高度约 27% 下沉处
  const cliffInnerTopY = cliffOuterTopY + Math.round(cliffHeight * 0.27);

  // 3. 峡谷底端编织野餐果篮 & 横卡解锁木板
  const basketW = canyonW + 34;
  const basketH = compact ? 64 : 74;
  const basketCenterY = height - Math.round(basketH * 0.44);
  const canyonFloorY = basketCenterY - Math.round(basketH * 0.36);

  const plankW = canyonW + 6;
  const plankH = compact ? 52 : 60;
  // 木板卡在果篮上方约 1.6~2 颗大果高度处，解锁后瞬间释放深井救命空间！
  const plankCenterY = canyonFloorY - (compact ? 66 : 80);
  const plankTopY = Math.round(plankCenterY - plankH / 2);

  // 4. 峡谷内堆叠鲜果尺寸（大果饱满，宽井自然微歪叠放）
  const pipeFruitRadius = compact ? 32 : 36;
  const pipeSlotStep = compact ? 42 : 48;

  // 5. 上半晴空全幅大水果区（无外框，大果饱满紧密错落，还原图二满天鲜果丰盈感）
  const fruitTopY = Math.round(safeTop + (compact ? 42 : 48));
  const fruitSidePad = 46;
  const fruitMinRadius = compact ? 40 : 44;
  const fruitMaxRadius = compact ? 44 : 48;
  const fruitTargetCount = compact ? 62 : 68;

  // 6. 左右草坡融景零框 HUD（紧贴草坡中上段，与图二「剩余174 / 剪影0%」完全对应）
  const leftHudX = 76;
  const leftHudY = cliffOuterTopY + (compact ? 62 : 76);
  const rightHudX = width - 78;
  const rightHudY = cliffOuterTopY + (compact ? 60 : 72);

  // 7. 底部左右亮绿大胶囊道具钮（直接稳落在左右石墙底端，零白底托盘）
  const toolBtnW = compact ? 176 : 194;
  const toolBtnH = compact ? 84 : 94;
  const toolBtnY = height - (compact ? 54 : 66);
  const toolElimX = Math.round(leftCliffW * 0.56);
  const toolShuffleX = Math.round(rightCliffInnerX + rightCliffW * 0.44);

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
 * 计算某个 X 坐标处，天空水果云的自然下边界 Y（呈 V 形紧贴下方左右青草斜坡上沿，还原《消个水果》自然构图！）
 */
export function getSkyFruitMaxYAtX(layout: FruitSliceLayout, x: number): number {
  const cx = layout.canyonCenterX;
  const distNorm = Math.min(1, Math.abs(x - cx) / Math.max(1, cx));
  // 边缘贴近草坡高点上方，中央略低垂呼应峡谷口
  const slopeY = layout.cliffInnerTopY + (layout.cliffOuterTopY - layout.cliffInnerTopY) * distNorm;
  return slopeY - (layout.compact ? 42 : 52);
}
