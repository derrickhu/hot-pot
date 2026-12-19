# Vidu 结算与失败音效 Prompt 与定版记录（`audio1.0`）

- 所属项目：《别捞水果》（`hot-pot`）
- 声学基调：对齐 `melon_spoon_loop.mp3` 的温暖热带果坊木琴/马林巴/钢片琴/尤克里里手绘休闲气质，辅以轻喜剧弱音长号惜败音，兼顾情绪识别度与高频耐听度。
- 原片落盘目录：`/Users/rosa/rosa_games/game_assets/hot-pot/assets/raw/vidu_sfx/`
- 游戏上线压缩产物：`subpackages/gacha_assets/assets/audio/`（44.1kHz mono 96kbps MP3，零静音起头、响度对齐、平滑淡出）

## 最终采用 4 支核心音效（共 4 支线上定版）

### 1. `sfx_level_win.mp3`（标准过关 / 常规结算捷报）
- 原片：`vidu_level_win_v2_raw.wav`（`task_id: 1031689313890361344`，实扣 `10` 积分）
- Prompt:
  > Short crisp casual mobile game level clear victory chime stinger, four fast joyful ascending wooden marimba and glockenspiel notes resolving onto one bright ringing major victory chord with sparkling bell shimmer and tiny pop, complete musical ending with clean natural fade out, no background beat, no loop, no vocals

### 2. `sfx_grand_victory.mp3`（盛大庆典：环球盖戳 / 大师巡回 / 店铺升级 / 破纪录 / 每日首通配方）
- 原片：`vidu_grand_victory_raw.wav`（`task_id: 1031687970647728128`，实扣 `10` 积分）
- Prompt:
  > Grand festive cozy storybook casual game triumph celebration jingle, bright acoustic ukulele strum, joyous climbing marimba and celesta melody building to a radiant triumphant bell chord, festive party popper confetti sparkle and shimmering harp glissando flourish with warm glowing chimes fading out cleanly, polished mobile game audio, no vocals, no crowd, no speech

### 3. `sfx_level_fail.mp3`（挑战失败 / 呆萌惜败唤起复活）
- 原片：`vidu_level_fail_v4a_raw.wav`（`task_id: 1031689701116895232`，实扣 `10` 积分）
- Prompt:
  > Sad muted trombone wah wah wah waaaah comedic fail sound effect, four slow descending cartoon slide notes stepping downward in pitch ending on a funny low wobbling note, classic lighthearted cartoon defeat sound, solo muted brass, clean recording, no crowd, no drums

### 4. `sfx_revive_comeback.mp3`（广告复活 / 逆风翻盘满血焕新）
- 原片：`vidu_revive_comeback_raw.wav`（`task_id: 1031687971025195008`，实扣 `10` 积分）
- Prompt:
  > Uplifting energetic cozy casual game revive power-up chime, bright magical rising harp and glockenspiel shimmer whoosh bursting into a crisp triumphant sparkling major chord with fresh water-drop sparkle and radiant bell overtones fading out cleanly, invigorating second-wind comeback feeling, clean studio game SFX, no vocals, no speech
