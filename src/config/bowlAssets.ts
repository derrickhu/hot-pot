/**
 * 玩法相关贴图放在微信分包，降低主包体积（主包仅保留首页等）。
 * 路径相对小游戏项目根目录（与 game.json 中 subpackages.bowl_game 一致）。
 */
export const BOWL_IMAGES_ROOT = 'subpackages/bowl_game/assets/images';
export const BOWL_CORE_IMAGES_ROOT = 'subpackages/bowl_core/assets/images';
export const BOWL_THEME_IMAGES_ROOT = 'subpackages/bowl_themes/assets/images/themes';
export const BOWL_BADGE_IMAGES_ROOT = 'subpackages/bowl_badges/assets/images/badges';
export const CATALOG_IMAGES_ROOT = 'subpackages/catalog_assets/assets/images';
export const DAILY_LIMITED_IMAGES_ROOT = 'subpackages/daily_limited/assets/images/daily_limited';
export const DAILY_RECIPE_IMAGES_ROOT = 'subpackages/daily_recipes/assets/images/daily_limited/recipes';
export const FRUIT_SLICE_IMAGES_ROOT = 'subpackages/fruit_slice/assets/images/fruit_slice';
export const GACHA_IMAGES_ROOT = 'subpackages/gacha_assets/assets/images/gacha';

/** 主线 L41+ 扩展包 CDN 根目录（不进微信本地 30MB 包体，按需走 RemoteAssetLoader 落盘缓存） */
export const BOWL_EXPANSION_CDN_ROOT = 'cdn_assets/bowl_expansion';
export const BOWL_EXPANSION_FRUITS_ROOT = `${BOWL_EXPANSION_CDN_ROOT}/fruits`;
export const BOWL_EXPANSION_BADGES_ROOT = `${BOWL_EXPANSION_CDN_ROOT}/badges`;
export const BOWL_CONTAINER_SQUARE_HINOKI_ASSET = `${BOWL_EXPANSION_CDN_ROOT}/containers/square_hinoki_box.png`;
export const BOWL_CONTAINER_DUAL_SPLIT_ASSET = `${BOWL_EXPANSION_CDN_ROOT}/containers/dual_split_bowl.png`;
export const BOWL_PROP_CREAM_CLOUD_ASSET = `${BOWL_EXPANSION_CDN_ROOT}/props/cream_cloud_lid.png`;
