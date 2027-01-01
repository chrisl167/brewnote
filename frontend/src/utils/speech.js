// 把冲煮步骤转成适合中文语音朗读的短句（不照念 →、0′38″、箭头后的重复克数）

/** 0~9999 整数与小数转中文数字，避免 TTS 把数字+字母/单位混读 */
export function cnNumber(n) {
  const num = Number(n)
  if (!Number.isFinite(num)) return String(n ?? '')
  if (!Number.isInteger(num)) {
    const [i, dec] = String(num).split('.')
    const digitMap = '零一二三四五六七八九'
    return cnNumber(Number(i)) + '点' + dec.split('').map((ch) => digitMap[Number(ch)] || ch).join('')
  }
  if (num === 0) return '零'
  if (num < 0 || num > 9999) return String(num)
  const digits = '零一二三四五六七八九'
  const units = ['', '十', '百', '千']
  const s = String(num)
  let out = ''
  let zeroPending = false
  for (let k = 0; k < s.length; k++) {
    const d = Number(s[k])
    const pos = s.length - 1 - k
    if (d === 0) { zeroPending = true; continue }
    if (zeroPending && out) out += '零'
    zeroPending = false
    // 13 → 十三（比 一十三 更口语）
    if (d === 1 && pos === 1 && out === '') out += units[pos]
    else out += digits[d] + units[pos]
  }
  return out
}

const REST_RE = /(静置|一滴不加|不用加水|不加水|不要加水|严禁加水)/

/** 是否为只等待不加水的段（注意「加到40g停水」是注水段，不能误判） */
export function isRestStep(step) {
  return REST_RE.test(String(step?.text || ''))
}

/** 清洗注水段正文：去箭头尾巴、清时钟时间符号、单位与数字口语化 */
function cleanPourDetail(text, target) {
  let s = String(text || '')
  // 去掉「→ 72g」这类箭头尾巴（若前面正文没带克数，下面会用 target 补回来）
  s = s.replace(/→.*$/g, '').trim()
  // 时钟时间写法（如 计时到 0′38″ / 等到 1:10）转成口语「到点」，防止念出英文符号
  s = s.replace(/(?:计时)?到\s*\d+\s*['′:：]\s*\d{1,2}\s*["″]?/g, '到点')
  s = s.replace(/\d+\s*['′:：]\s*\d{1,2}\s*["″]?/g, '')

  // 正文里自带的「第二段：」前缀与外面统一加的「第 N 步」重复，剥掉正文内编号
  s = s.replace(/^第[一二三四五六七八九十0-9]+[段步]\s*[，,：:]?\s*/, '')
  s = s.replace(/克\s*\/\s*s\b/gi, '克每秒').replace(/\/\s*s\b/gi, '每秒')
  s = s.replace(/(\d+(?:\.\d+)?)\s*cm\b/gi, '$1厘米').replace(/(\d+(?:\.\d+)?)\s*ml\b/gi, '$1毫升')

  s = s.replace(/[\s，,。；;：:、\-—~～]+$/g, '')
  const hasGram = /\d+(?:\.\d+)?\s*(?:g\b|克)/i.test(s)
  // 收尾撤杯 / 滴落 / 已停水的段只是沿用上一段累计克数，绝不能再报「加到 X 克停水」
  const isEndOrStop = /(撤杯|滴完|滴滤|等滴|轻摇|摇匀|停水|滴落)/.test(s)
  if (target != null && !hasGram && !isEndOrStop) {
    s += (s ? '，' : '') + `加到 ${target} g 停水`
  }

  // 克数统一 → 「四十克」（带 g 或 克 都归一，避免重复成「克克」）
  s = s.replace(/(\d+(?:\.\d+)?)\s*(?:g\b|克)/gi, (_, m) => `${cnNumber(Number(m))}克`)
  // 秒/温度/圈/次等单位前的数字中文化
  s = s.replace(/(\d+(?:\.\d+)?)\s*(秒|℃|度|圈|次|分钟)/g, (_, m, u) => `${cnNumber(Number(m))}${u === '℃' ? '摄氏度' : u}`)
  // 剩余裸数字也中文化，然后去掉所有半角空格
  s = s.replace(/\d+(?:\.\d+)?/g, (m) => cnNumber(Number(m)))
  s = s.replace(/\s+/g, '')
  // 冒号换逗号停顿更自然，收敛连续标点
  s = s.replace(/[：:]/g, '，').replace(/，{2,}/g, '，').replace(/^[，,]+|[，,]+$/g, '')
  return s
}

/**
 * 生成某一步的播报文案
 * @param {{text:string, start:number, end:number, target:number|null}} step
 * @param {number} index 从 0 开始的步序号
 */
export function buildStepSpeech(step, index) {
  if (!step) return ''
  const ordinal = `第${cnNumber(index + 1)}步`
  if (isRestStep(step)) {
    const label = /闷蒸/.test(String(step.text || '')) ? '闷蒸静置' : '静置'
    const dur = Math.max(1, Math.round((Number(step.end) || 0) - (Number(step.start) || 0)))
    return `${ordinal}，${label}，不用加水，等${cnNumber(dur)}秒`
  }
  const detail = cleanPourDetail(step.text, step.target)
  return detail ? `${ordinal}，${detail}` : `${ordinal}，按配方操作`
}

export const DONE_SPEECH = '冲完了，可以撤杯了'
