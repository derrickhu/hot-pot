/**
 * 果切无尽（FruitSliceEndlessScene）响应式布局计算（纯数学，无 PIXI 依赖）。
 * 统一适配 19.5:9 全面屏（750×1624）与 9:16 紧凑屏（750×1334），
 * 压低斜案板占地、拉高 8 格真实可视切果玻璃筒，并把道具下沉至底部黄金拇指区。
 */
export interface FruitSliceLayout {
  width: number;
  height: number;
  safeTop: number;
  compact: boolean;

  // 顶部三段 HUD
  hudY: number;
  scoreRowY: number;
  scorePillW: number;
  scorePillH: number;
  progressRowY: number;
  progressTrackLeft: number;
  progressTrackRight: number;
  progressTrackH: number;

  // 上半区暖木鲜果备料架
  rackX: number;
  rackW: number;
  rackTop: number;
  rackBottom: number;
  fruitTopY: number;
  fruitBottomY: number;
  fruitCols: number;
  fruitRows: number;
  fruitMinRadius: number;
  fruitMaxRadius: number;

  // 中央透明切果玻璃筒（与 8 格容量严格对应）
  tubeCenterX: number;
  tubeW: number;
  tubeTopY: number;
  tubeBottomY: number;
  tubeHeight: number;
  pipeSlotStep: number;
  pipeFruitRadius: number;

  // 单格精致绳结木塞 & 底部主厨横刀
  plugW: number;
  plugH: number;
  plugTopY: number;
  plugCenterY: number;
  knifeY: number;
  knifeW: number;

  // 左右紧凑斜导流橡木滑道
  chuteLeftOuterX: number;
  chuteLeftInnerX: number;
  chuteRightInnerX: number;
  chuteRightOuterX: number;
  chuteW: number;
  chuteBaseY: number;
  chuteHeight: number;
  chuteSurfaceOuterY: number;
  chuteSurfaceInnerY: number;

  // 斜滑道下方左右对称工坊铭牌槽（左：必杀刀气充能，右：连切状态 / 特果提示）
  alcoveLeftX: number;
  alcoveRightX: number;
  alcoveY: number;
  alcoveW: number;
  alcoveH: number;

  // 底部黄金拇指道具栏
  dockTop: number;
  dockHeight: number;
  dockCenterY: number;
  toolBtnSize: number;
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

  // 1. 顶部 HUD（Row1 返回+金币+避胶囊胶囊标题，垂直中心严格对齐微信胶囊 safeTop+32；Row2 严格低于胶囊底边 safeTop+64）
  const hudY = Math.round(safeTop + 32);
  const scorePillH = compact ? 38 : 42;
  const scorePillW = compact ? 276 : 292;
  const scoreRowY = hudY + (compact ? 54 : 56);
  const progressRowY = scoreRowY + (compact ? 33 : 38);
  const progressTrackLeft = 30;
  const progressTrackRight = width - 30;
  const progressTrackH = compact ? 19 : 22;

  // 2. 底部黄金拇指道具栏（紧致聚合双钮，消灭中间空档）
  const dockHeight = compact ? 92 : 104;
  const dockBottomPad = compact ? 12 : 22;
  const dockTop = Math.round(height - dockBottomPad - dockHeight);
  const dockCenterY = Math.round(dockTop + dockHeight * 0.5);
  const toolBtnSize = compact ? 74 : 84;
  const toolSpread = compact ? 98 : 112;
  const toolElimX = cx - toolSpread;
  const toolShuffleX = cx + toolSpread;

  // 3. 主厨横刀 & 中央透明切果玻璃筒（完整容纳 8 颗堆叠水果）
  const knifeW = compact ? 186 : 204;
  const knifeY = dockTop - (compact ? 36 : 42);
  const tubeW = compact ? 112 : 120;
  const tubeBottomY = knifeY - (compact ? 22 : 26);
  const pipeSlotStep = compact ? 40 : 46;
  const pipeFruitRadius = compact ? 27 : 30;
  // 8 格空间：7 * step + 2 * radius + 顶部警戒余量
  const tubeHeight = Math.round(pipeSlotStep * 7 + pipeFruitRadius * 2 + (compact ? 38 : 44));
  const tubeTopY = tubeBottomY - tubeHeight;

  // 4. 紧凑单格绳结橡木塞（未解锁时占底部 ~1.6 格，绝不遮挡下方主厨横刀）
  const plugW = Math.round(tubeW * 0.88);
  const plugH = compact ? 62 : 70;
  const plugTopY = tubeBottomY - plugH - 4;
  const plugCenterY = Math.round(plugTopY + plugH * 0.5);

  // 5. 左右紧凑斜导流橡木滑道（高度压至 ~0.13-0.14H，彻底消灭半屏空木板）
  const rackX = 16;
  const rackW = width - rackX * 2;
  const chuteLeftOuterX = rackX;
  const chuteLeftInnerX = Math.round(cx - tubeW * 0.5);
  const chuteRightInnerX = Math.round(cx + tubeW * 0.5);
  const chuteRightOuterX = width - rackX;
  const chuteW = Math.max(120, chuteLeftInnerX - chuteLeftOuterX);
  // 对齐 fruit_slice_chute_left_v2.png 实测比例 440×262 (0.595)，保持无拉伸自然木纹
  const chuteHeight = Math.round(chuteW * 0.595);
  // 滑道内侧最低口精准对接玻璃筒上沿略下方（纹理右缘高约占贴图高度的 41%，左缘高占 100%）
  const chuteSurfaceInnerY = tubeTopY + (compact ? 14 : 18);
  const chuteSurfaceOuterY = chuteSurfaceInnerY - Math.round(chuteHeight * 0.58);
  const chuteBaseY = Math.round(chuteSurfaceOuterY + chuteHeight);

  // 6. 上半区暖木鲜果备料架（底部与斜导流滑道高沿自然衔接）
  const rackTop = progressRowY + (compact ? 20 : 24);
  const rackBottom = Math.max(rackTop + 260, chuteSurfaceOuterY + 26);
  const fruitRows = compact ? 7 : 8;
  const fruitCols = 7;
  const fruitMinRadius = compact ? 33 : 36;
  const fruitMaxRadius = compact ? 37 : 41;
  const fruitTopY = rackTop + fruitMaxRadius + (compact ? 14 : 18);
  const fruitBottomY = rackBottom - fruitMaxRadius - (compact ? 14 : 16);

  // 7. 斜滑道下方左右对称暖木工坊仪表牌（紧贴滑道下缘，浑然一体不孤悬）
  const alcoveTop = chuteBaseY + (compact ? 12 : 16);
  const alcoveBottom = dockTop - (compact ? 12 : 16);
  const alcoveH = Math.max(106, alcoveBottom - alcoveTop);
  const alcoveW = Math.max(180, chuteW - 26);
  const alcoveLeftX = Math.round(chuteLeftOuterX + chuteW * 0.5);
  const alcoveRightX = Math.round(chuteRightInnerX + chuteW * 0.5);
  const alcoveY = Math.round(alcoveTop + Math.min(82, alcoveH * 0.34));

  return {
    width,
    height,
    safeTop,
    compact,
    hudY,
    scoreRowY,
    scorePillW,
    scorePillH,
    progressRowY,
    progressTrackLeft,
    progressTrackRight,
    progressTrackH,
    rackX,
    rackW,
    rackTop,
    rackBottom,
    fruitTopY,
    fruitBottomY,
    fruitCols,
    fruitRows,
    fruitMinRadius,
    fruitMaxRadius,
    tubeCenterX: cx,
    tubeW,
    tubeTopY,
    tubeBottomY,
    tubeHeight,
    pipeSlotStep,
    pipeFruitRadius,
    plugW,
    plugH,
    plugTopY,
    plugCenterY,
    knifeY,
    knifeW,
    chuteLeftOuterX,
    chuteLeftInnerX,
    chuteRightInnerX,
    chuteRightOuterX,
    chuteW,
    chuteBaseY,
    chuteHeight,
    chuteSurfaceOuterY,
    chuteSurfaceInnerY,
    alcoveLeftX,
    alcoveRightX,
    alcoveY,
    alcoveW,
    alcoveH,
    dockTop,
    dockHeight,
    dockCenterY,
    toolBtnSize,
    toolElimX,
    toolShuffleX,
  };
}
