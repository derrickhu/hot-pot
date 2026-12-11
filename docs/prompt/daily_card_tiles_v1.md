# Daily Limited 3D Ceramic Mahjong Card Tile Sprite Sheet Prompt (v1)

- Target Asset: `subpackages/daily_limited/assets/images/daily_limited/daily_card_tiles_v1.png` (`640×176`, 4 cells of `160×176`: `[0: Normal, 1: Target Gold, 2: Buried Stack, 3: Frozen Ice]`)
- Master Raw Archive: `/Users/rosa/rosa_games/game_assets/hot-pot/assets/raw/daily_card_tile_master_v1_raw.jpg`
- Purpose: Replace flat procedural `PIXI.Graphics.drawRoundedRect` double-bordered cards with high-craft 3D glazed ceramic mahjong tiles featuring a single unified espresso-olive outer outline, convex glossy porcelain bevels, and a chunky curved 3D lower slab (inspired by 砖了个砖 & 羊了个羊).

## Master Tile Prompt

```text
Generate ONE single blank 2D/2.5D game mahjong / tile-match block icon (empty face, NO fruit or symbol inside!) matching a cozy hand-painted Japanese storybook casual puzzle game (similar to Tile Match / Brick Match / Sheep-a-Sheep 羊了个羊 / 砖了个砖, styled to harmonize with warm watercolor fruits and an oak wooden board):
- Shape: Strictly straight upright vertical rounded-rectangle 3D chunky ceramic mahjong tile (aspect ratio roughly 76:82, centered cleanly on pure solid white #FFFFFF background, 1:1 square canvas filling ~72% height).
- 3D Structure:
  - ONE single clean, continuous warm dark olive-brown outer ink outline (#3d2e14) wrapping the ENTIRE outer silhouette of the 3D tile. CRITICAL: NO black line cutting horizontally across the bottom between the white face and the green base!
  - Top Face (~84% height): Plump, slightly convex, glossy warm ivory-cream porcelain surface (#FFFDF0 transitioning smoothly to soft warm cream #F5F2D6) with a crisp bright pure-white top-left glossy ceramic bevel highlight and soft subtle glaze sheen.
  - 3D Front Bottom Thickness Wall (~16% height): Chunky, solid, sculptural 3D fresh leaf-green / pistachio-olive beveled base (#9CD450 top bevel shoulder shading smoothly into rich #76B330 front wall and #5B9120 underside), wrapping seamlessly around the bottom rounded corners inside the single outer ink line.
- Style: Crisp, clean, tactile 3D glossy casual puzzle tile with subtle warm hand-painted storybook polish — smooth, appetizing, chunky, ZERO flat vector double-lines, ZERO shadow outside the tile, ZERO symbols, ZERO text, ZERO props, pure solid #FFFFFF background.
```
