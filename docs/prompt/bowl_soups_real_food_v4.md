# 真实食物色手绘汤底 v4（日系手绘美食水彩/水粉风，Built-in Model）

## 设计目标（针对用户实机反馈）
1. **100% 真实可食用食物配色**：彻底告别荧光绿/洁厕灵青/紫药水/荧光橙塑料玻璃球。每一种汤底都严格锚定真实饮品与甜品实物的自然色相、柔和饱和度与奶油/茶汤层次，让高饱和鲜果在汤面自然跳脱、充满食欲。
2. **2D 日系手绘水彩水粉美食风**：与游戏内粗墨线手绘水果、日系瓷盘、浅色瓷砖台面 100% 统一；90° 严格正俯视平面液面，柔和平涂水粉笔触 + 细腻纸纹，彻底摒弃 3D 玻璃球高光与人工泳池焦散网格。
3. **8 款独立手绘汤底（零模板改色克隆）**：拆成 2 张 2×2 宫格图（奶昔/牛乳系 4 款 + 果茶/椰芒/烤奶系 4 款），全部使用 Antigravity 内置生图模型生成，严禁调用 Vertex。

---

## 8 款真实食物汤底色板与名称对齐
| Key | 新中文名 | 真实食物锚点 |
| --- | --- | --- |
| `milk` | 香草椰奶酸奶汤 | 北海道鲜奶 / 椰奶西米露乳白底，暖象牙奶白 + 柔和香草淡米旋纹 |
| `berry_tomato` | 草莓蜜桃红汤 | 鲜捣草莓果泥 + 蜜桃红茶，自然温润草莓珊瑚红 + 淡桃粉果沫 |
| `matcha` | 宇治抹茶牛乳汤 | 京都宇治石磨抹茶拿铁，温润低饱和茶青橄榄绿 + 绵密牛奶拉花旋纹 |
| `mango_coconut` | 杨枝甘露椰芒汤 | 港式熟芒果泥 + 椰浆，自然熟芒金杏黄 + 丝滑淡奶白椰浆带 |
| `taro_purple` | 香芋牛乳甜汤 | 台式蒸荔浦芋泥鲜奶，温润低饱和灰调芋泥淡紫米色 + 牛奶旋纹 |
| `cocoa` | 浓醇可可烤奶汤 | 焦糖烤奶茶 / 热可可拿铁，温润牛奶巧克力与焦糖烤茶棕 + 奶泡旋纹 |
| `avocado_yogurt` | 牛油果酸奶捞 | 成熟牛油果泥 + 希腊酸奶，柔润黄油淡开心果奶绿 + 酸奶乳白旋纹 |
| `pomegranate_soda` | 洛神红石榴果茶 | 冰镇洛神花红石榴山楂茶，自然温润酒红石榴茶色 + 中心透亮玫瑰琥珀茶色 |

---

## Sheet A Prompt（2×2 宫格：4 款牛乳/酸奶系真实甜品汤底）
- 输出路径：`/Users/rosa/rosa_games/game_assets/hot-pot/assets/soups_real_food_v4/raw/soups_sheet_a_creamy.png`
- 比例：`1:1`

```text
2D Japanese cafe food illustration texture sheet on a pure solid flat white background (#FFFFFF), arranged in a clean, evenly spaced 2x2 grid with wide pure white margins separating four identical-sized perfect circular top-down liquid soup discs. STRICT 90-degree flat orthographic overhead top-down view (zero perspective tilt, pure circular flat liquid surfaces only, completely empty inside with pure liquid only). Art style: Studio Ghibli and Japanese artisanal dessert cookbook hand-painted gouache and watercolor food illustration, soft natural daylight, delicate warm painterly brushwork, subtle fine cold-press paper grain, authentic natural culinary food colors with appetizing calm low-to-medium saturation, soft gentle matte-satin creamy liquid surface.

Top-left circle: Authentic chilled coconut milk and Japanese Hokkaido vanilla yogurt dessert soup. Warm creamy ivory milk white (the exact natural color of real fresh cream and vanilla bean yogurt) gently swirled with soft pale warm-oatmeal and light buttercream ribbons, delicate soft cream-beige shading near the circular edge, tiny gentle natural milk-foam micro-bubbles.

Top-right circle: Authentic Kyoto Uji ceremonial matcha latte blended with steamed whole milk. Real earthy, muted, warm olive-sage Japanese matcha tea-leaf green (the authentic calm organic green of real stone-ground Uji matcha powder whisked with milk) gently marbled with creamy warm ivory steamed milk swirls and delicate velvety matcha milk micro-foam, soft deeper tea-green warmth near the outer rim.

Bottom-left circle: Authentic Taiwanese fresh steamed taro milk dessert soup. Real natural muted dusty pale taro-lilac and warm lavender-beige cream (the authentic soft desaturated grayish-lilac color of real boiled taro mashed with fresh milk) gently swirled with warm creamy milk-white ribbons and ultra-fine natural taro puree speckles, soft muted mauve-cream depth near the circular edge.

Bottom-right circle: Authentic ripe Hass avocado blended smooth with thick Greek yogurt. Real natural soft buttery pale pastel pistachio-avocado cream (the authentic gentle warm yellow-tinted creamy green of real mashed ripe avocado mixed with white yogurt) gently marbled with creamy pale ivory yogurt swirls and smooth velvety puree brushwork, soft warm ripe-avocado depth near the outer edge.

STRICT CONSTRAINTS: Pure liquid surface circles ONLY. NO bowls, NO ceramic rims, NO fruits, NO leaves, NO spoons, NO grid lines, NO borders, NO shadows on the white background, NO 3D glass orb glare, NO neon colors, NO text, NO labels, NO numbers, NO watermarks.
```

---

## Sheet B Prompt（2×2 宫格：4 款果茶/椰芒/烤奶系真实甜品汤底）
- 输出路径：`/Users/rosa/rosa_games/game_assets/hot-pot/assets/soups_real_food_v4/raw/soups_sheet_b_tea_dessert.png`
- 比例：`1:1`

```text
2D Japanese cafe food illustration texture sheet on a pure solid flat white background (#FFFFFF), arranged in a clean, evenly spaced 2x2 grid with wide pure white margins separating four identical-sized perfect circular top-down liquid soup discs. STRICT 90-degree flat orthographic overhead top-down view (zero perspective tilt, pure circular flat liquid surfaces only, completely empty inside with pure liquid only). Art style: Studio Ghibli and Japanese artisanal dessert cookbook hand-painted gouache and watercolor food illustration, soft natural daylight, delicate warm painterly brushwork, subtle fine cold-press paper grain, authentic natural culinary food colors with appetizing calm natural saturation, silky painterly liquid surface.

Top-left circle: Authentic fresh crushed strawberry and ripe white-peach fruit dessert soup. Real natural warm homemade strawberry-compote coral-red and soft warm peach-rose (the natural culinary tone of real ripe mashed strawberries blended with iced peach tea) grading smoothly from cozy deeper berry-crimson near the circular rim to warm luminous rose-peach in the center, with gentle soft creamy-blush puree swirls and subtle delicate watercolor shimmer.

Top-right circle: Authentic Hong Kong mango coconut dessert soup (Yangzhi Ganlu). Real natural ripe Alphonso mango puree warm golden-apricot yellow (the appetizing warm golden-yellow of real blended ripe mango flesh) gently marbled with silky pale ivory coconut-milk cream ribbons, warm deeper honey-mango shading near the circular edge, smooth creamy hand-painted gouache texture.

Bottom-left circle: Authentic Taiwanese roasted brown-sugar milk tea and silky Belgian hot cocoa. Real cozy warm milk-chocolate caramel and toasted hojicha milk-tea amber-brown (the authentic appetizing warm tan-brown of real roasted milk tea and cocoa cream) gently marbled with creamy steamed milk-foam ribbons, warm rich roasted-cocoa shading near the outer edge, smooth velvety cafe drink texture.

Bottom-right circle: Authentic chilled brewed roselle hibiscus and fresh pomegranate ruby fruit tea. Real natural steeped garnet-cranberry and warm plum-berry tea color (the authentic culinary color of real steeped hibiscus and hawthorn fruit tea in a porcelain bowl) grading smoothly from rich translucent deep ruby-plum near the outer edge to luminous warm rose-amber translucent tea in the center, with delicate hand-painted watercolor tea sheen and tiny natural gentle tea bubbles.

STRICT CONSTRAINTS: Pure liquid surface circles ONLY. NO bowls, NO ceramic rims, NO fruits, NO leaves, NO spoons, NO grid lines, NO borders, NO shadows on the white background, NO 3D glass orb glare, NO neon colors, NO text, NO labels, NO numbers, NO watermarks.
```
