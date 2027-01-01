// 配方页「冰 / 热 / 奶」标签筛选：冰与热互斥，奶独立叠加

/** 从名称与分段文案判断配方的冰/热与是否奶咖 */
export function recipeTags(r) {
  const name = String(r?.name || '')
  const steps = String(r?.pour_steps || '')
  // 名称含「冰」（冰冲/冰奶咖/冰欧蕾），或分段里明确有下壶加冰/冰块，归为冰；其余常规手冲/热奶咖归为热
  const ice = /冰/.test(name) || /下壶.{0,15}\d+\s*g?\s*冰|冰块/.test(steps)
  const milk = /奶|拿铁|欧蕾/.test(name)
  return { ice, hot: !ice, milk }
}

/**
 * 组合语义（可叠加）：
 *  - 单选冰/热：冰黑咖 / 热黑咖（不含奶）
 *  - 单选奶：全部奶咖
 *  - 冰+奶 / 热+奶：冰奶咖 / 热奶咖
 */
export function matchRecipeTags(r, sel) {
  if (!sel || (!sel.ice && !sel.hot && !sel.milk)) return true
  const t = recipeTags(r)
  if (sel.milk) {
    if (!t.milk) return false
    if (sel.ice && !t.ice) return false
    if (sel.hot && !t.hot) return false
    return true
  }
  // 未选奶、选了冰或热 → 纯黑咖对应温度
  if (!t.milk) return sel.ice ? t.ice : t.hot
  return false
}

/** 切换某个标签；冰、热互斥（点开一个自动取消另一个），奶独立切换 */
export function toggleTagSel(cur, key) {
  const next = { ice: !!cur?.ice, hot: !!cur?.hot, milk: !!cur?.milk }
  next[key] = !next[key]
  if (key === 'ice' && next.ice) next.hot = false
  if (key === 'hot' && next.hot) next.ice = false
  return next
}

export function filterLabel(sel) {
  if (sel.ice && sel.milk) return '冰 + 奶（冰奶咖）'
  if (sel.hot && sel.milk) return '热 + 奶（热奶咖）'
  if (sel.ice) return '冰（冰手冲 / 冰黑咖）'
  if (sel.hot) return '热（热手冲 / 热黑咖）'
  if (sel.milk) return '奶（全部奶咖）'
  return ''
}
