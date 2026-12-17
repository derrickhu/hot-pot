import * as PIXI from 'pixi.js';
import { GACHA_V2_IMAGES_ROOT } from '@/config/cosmetics';
import type { LegacyOrUniversalToolRewardItem } from '@/config/economy';
import { loadGachaAssetsSubpackage } from '@/utils/loadBowlSubpackage';
import { TextureCache } from '@/utils/TextureCache';

/** 全新夏日绘本风通用资产图标（万能道具券 / 星光果徽 / 超级礼盒 / 3 阶彩蛋） */
export const GACHA_UNIVERSAL_TICKET_ICON_KEY = 'gacha_v2_universal_ticket';
export const GACHA_UNIVERSAL_TICKET_ICON_PATH = `${GACHA_V2_IMAGES_ROOT}/universal_ticket_v2.png`;
export const GACHA_STAR_TOKEN_ICON_KEY = 'gacha_v2_star_token';
export const GACHA_STAR_TOKEN_ICON_PATH = `${GACHA_V2_IMAGES_ROOT}/star_token_v2.png`;
export const GACHA_SUPER_BUNDLE_ICON_KEY = 'gacha_v2_super_bundle';
export const GACHA_SUPER_BUNDLE_ICON_PATH = `${GACHA_V2_IMAGES_ROOT}/super_bundle_v2.png`;
export const GACHA_CAPSULE_R_ICON_KEY = 'gacha_v2_capsule_r';
export const GACHA_CAPSULE_R_ICON_PATH = `${GACHA_V2_IMAGES_ROOT}/capsule_r_v2.png`;
export const GACHA_CAPSULE_SR_ICON_KEY = 'gacha_v2_capsule_sr';
export const GACHA_CAPSULE_SR_ICON_PATH = `${GACHA_V2_IMAGES_ROOT}/capsule_sr_v2.png`;
export const GACHA_CAPSULE_SSR_ICON_KEY = 'gacha_v2_capsule_ssr';
export const GACHA_CAPSULE_SSR_ICON_PATH = `${GACHA_V2_IMAGES_ROOT}/capsule_ssr_v2.png`;

export async function preloadGachaRewardIconTextures(): Promise<void> {
  await loadGachaAssetsSubpackage();
  await Promise.all([
    TextureCache.load(GACHA_UNIVERSAL_TICKET_ICON_KEY, GACHA_UNIVERSAL_TICKET_ICON_PATH),
    TextureCache.load(GACHA_STAR_TOKEN_ICON_KEY, GACHA_STAR_TOKEN_ICON_PATH),
    TextureCache.load(GACHA_SUPER_BUNDLE_ICON_KEY, GACHA_SUPER_BUNDLE_ICON_PATH),
  ]);
}

export function getBundleRewardIconTexture(
  _rewards?: LegacyOrUniversalToolRewardItem[],
): PIXI.Texture | null {
  const superTex = TextureCache.get(GACHA_SUPER_BUNDLE_ICON_KEY);
  return superTex && superTex.width > 4 ? superTex : null;
}

export function getRewardItemShortLabel(
  item: LegacyOrUniversalToolRewardItem | { kind: 'starTokens'; count: number } | { kind: 'coins'; count: number },
): string {
  if (item.kind === 'universalTicket') return '万能道具券';
  if (item.kind === 'starTokens') return '星光果徽';
  if (item.kind === 'coins') return '金币';
  if (item.kind === 'bowlTool') {
    if (item.tool === 'addDish') return '加菜碟';
    return item.tool === 'remove' ? '移除' : '打乱';
  }
  return item.tool === 'eliminate' ? '消除' : '打乱';
}

export function createRewardIconNode(
  item:
    | LegacyOrUniversalToolRewardItem
    | { kind: 'coins'; count: number }
    | { kind: 'starTokens'; count: number },
  size: number,
  coinIconBuilder?: () => PIXI.Container,
): PIXI.Container {
  const root = new PIXI.Container();
  let tex: PIXI.Texture | null = null;
  if (item.kind === 'universalTicket' || item.kind === 'bowlTool' || item.kind === 'fruitSliceTool') {
    tex = TextureCache.get(GACHA_UNIVERSAL_TICKET_ICON_KEY) ?? null;
  } else if (item.kind === 'starTokens') {
    tex = TextureCache.get(GACHA_STAR_TOKEN_ICON_KEY) ?? null;
  }
  if (item.kind === 'coins' && coinIconBuilder) {
    const coin = coinIconBuilder();
    const bounds = coin.getLocalBounds();
    const scale = size / Math.max(bounds.width, bounds.height, 1);
    coin.scale.set(scale);
    root.addChild(coin);
    return root;
  }
  if (tex && tex !== PIXI.Texture.EMPTY) {
    const sp = new PIXI.Sprite(tex);
    sp.anchor.set(0.5);
    const scale = size / Math.max(tex.width, tex.height);
    sp.scale.set(scale);
    root.addChild(sp);
    return root;
  }
  const fallback = new PIXI.Text(
    item.kind === 'coins' ? '币' : item.kind === 'starTokens' ? '★' : '券',
    {
      fontSize: Math.round(size * 0.42),
      fill: 0xfff06a,
      fontWeight: '900',
      stroke: 0xa83a16,
      strokeThickness: 5,
      lineJoin: 'round',
    },
  );
  fallback.anchor.set(0.5);
  fallback.resolution = 2;
  root.addChild(fallback);
  return root;
}
