const CLEAR_SHARE_TITLES = [
  '羊驼店长翻着白眼就出单了！这排单思路你服不服？',
  '6杯鲜果茶丝滑全清！羊驼老板：有手就行，你来试试',
  '这波排单连羊驼都嚼着薄荷叶点头，敢来抄作业吗',
  '果茶店爆单轻松拿捏！脑子转得快就是这么惬意～',
] as const;

const LEVEL_UP_SHARE_TITLES = [
  '果茶店升星啦！羊驼老板甩杯庆祝，快来围观新菜单',
  '新店长段位达成！排单节奏彻底起飞，来切磋一局',
  '果茶店又升级了！羊驼嘴角比AK还难压，不服来战',
] as const;

/** 格子「江湖急救」分享解锁：呼应呆蛙慌张出汗 + 六角恐龙举 SOS 牌的搞笑反差画面。 */
const CELL_UNLOCK_SHARE_TITLES = [
  '救命！果茶店爆单了，呆蛙急出汗恐龙还在笑😭快来搭把手',
  '格子锁死摆不下了！呆蛙在线求代班，点进来救场',
  '店员一个慌一个傻…果茶店濒临倒闭，速来支援一杯！',
  '江湖救急！托盘堆成山，急需聪明好友帮我开个格',
] as const;

function pickFrom<T extends readonly string[]>(arr: T): string {
  const i = Math.floor(Math.random() * arr.length);
  return arr[i] ?? arr[0];
}

export function pickMilkTeaShopClearShareTitle(levelUps: number): string {
  return levelUps > 0 ? pickFrom(LEVEL_UP_SHARE_TITLES) : pickFrom(CLEAR_SHARE_TITLES);
}

export function pickMilkTeaShopCellUnlockShareTitle(): string {
  return pickFrom(CELL_UNLOCK_SHARE_TITLES);
}
