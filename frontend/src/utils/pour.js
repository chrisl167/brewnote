// 把配方里的分段文本解析成「冲煮引导」能用的步骤数组
// 支持：0'30" / 0'30"–1'05" / 1:05-1:30 / 45s 这类写法，容错优先

const DASH = /[-–—~～]/

/** 从 i 位置尝试读一个时间，返回 [秒数, 新位置] */
function readTime(s, i) {
  const m = /^(\d+)\s*['′:：]\s*(\d{1,2})?\s*["″”]?/.exec(s.slice(i))
  if (m) return [Number(m[1]) * 60 + Number(m[2] || 0), i + m[0].length]
  const sec = /^(\d+)\s*(?:s|秒)/i.exec(s.slice(i))
  if (sec) return [Number(sec[1]), i + sec[0].length]
  return null
}

const skipSpace = (s, i) => {
  while (i < s.length && /\s/.test(s[i])) i++
  return i
}

export function fmtClock(sec) {
  const s = Math.max(0, Math.round(sec))
  const m = Math.floor(s / 60)
  return `${m}'${String(s % 60).padStart(2, '0')}"`
}

export function fmtShort(sec) {
  const s = Math.max(0, Math.round(sec))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

/** 行内最后一个 「数字 g」 当作该段累计注水量 */
function pickTarget(text) {
  const all = [...String(text).matchAll(/(\d+(?:\.\d+)?)\s*g\b/gi)]
  if (!all.length) return null
  return Number(all[all.length - 1][1])
}

/**
 * @param {string} text  pour_steps 原文（一行一段）
 * @param {number} total recipe.target_seconds
 * @returns {{steps: {start:number,end:number,text:string,target:number|null,label:string}[], total:number}}
 */
export function parsePourSteps(text, total) {
  const lines = String(text || '')
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean)

  const steps = []
  for (const line of lines) {
    let i = skipSpace(line, 0)
    const t1 = readTime(line, i)
    if (!t1) {
      steps.push({ start: null, end: null, text: line, target: pickTarget(line), label: '' })
      continue
    }
    const start = t1[0]
    i = skipSpace(line, t1[1])
    let end = null
    if (DASH.test(line[i] || '')) {
      i = skipSpace(line, i + 1)
      const t2 = readTime(line, i)
      if (t2) {
        end = t2[0]
        i = skipSpace(line, t2[1])
      }
    }
    const rest = line.slice(i).trim() || line
    steps.push({ start, end, text: rest, target: pickTarget(rest), label: '' })
  }

  // 补齐起止时间：没写结束的用下一步起点，最后一步用目标总时长
  const fallbackEnd = Number(total) || 180
  for (let k = 0; k < steps.length; k++) {
    const s = steps[k]
    if (s.start == null) s.start = k === 0 ? 0 : steps[k - 1].end ?? 0
    if (s.end == null) s.end = steps[k + 1]?.start ?? fallbackEnd
    if (s.end <= s.start) s.end = s.start + 1
    s.label = `${fmtClock(s.start)}–${fmtClock(s.end)}`
  }

  const lastEnd = steps.length ? steps[steps.length - 1].end : 0
  return { steps, total: Number(total) || lastEnd || 180 }
}
