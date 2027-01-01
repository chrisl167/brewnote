import { useEffect, useMemo, useRef, useState } from 'react'
import { parsePourSteps, fmtClock, fmtShort } from '../utils/pour'
import { buildStepSpeech, DONE_SPEECH } from '../utils/speech'

// 提示音音色预设：每套给"换段 / 临末 3 秒 / 结束"三组音
const PRESETS = {
  double: { name: '清脆双音', step: [[880, 0, 0.13], [1320, 0.16, 0.16]], warn: [[640, 0, 0.09]], done: [[660, 0, 0.13], [880, 0.18, 0.13], [1100, 0.36, 0.34]] },
  soft: { name: '柔和单音', step: [[720, 0, 0.26]], warn: [[520, 0, 0.14]], done: [[600, 0, 0.2], [900, 0.3, 0.42]] },
  low: { name: '沉稳低音', step: [[392, 0, 0.22], [523, 0.22, 0.26]], warn: [[330, 0, 0.16]], done: [[349, 0, 0.2], [440, 0.24, 0.22], [523, 0.48, 0.4]] },
  bright: { name: '明亮三连', step: [[1046, 0, 0.1], [1318, 0.12, 0.1], [1568, 0.24, 0.18]], warn: [[784, 0, 0.08]], done: [[1046, 0, 0.1], [1318, 0.16, 0.1], [1568, 0.32, 0.3]] },
}

// 震动强度：1 弱 / 2 中 / 3 强（vibrate 只认模式，用时长模拟强弱）
const VIBE = {
  1: { step: 30, warn: 15, done: [50, 40, 50] },
  2: { step: 70, warn: 35, done: [90, 60, 90, 60, 140] },
  3: { step: 160, warn: 80, done: [200, 70, 200, 70, 300] },
}

// 语音语速档位
const VOICE_RATES = [
  { v: 0.9, label: '慢一点 0.9×' },
  { v: 1.05, label: '标准 1.05×' },
  { v: 1.2, label: '快一点 1.2×' },
]

// 挑选系统中文音色（优先普通话 zh-CN）
function pickChineseVoice(voices) {
  if (!voices || !voices.length) return null
  const zh = voices.filter((v) => /^zh[-_]/i.test(v.lang || ''))
  if (!zh.length) return null
  return (
    zh.find((v) => /^zh[-_]CN/i.test(v.lang) && /Xiaoxiao|Yunxi|Ting|Huihui|Mei|Google|普通话/i.test(v.name)) ||
    zh.find((v) => /^zh[-_]CN/i.test(v.lang)) ||
    zh[0]
  )
}

// 语音默认开启：只有用户亲手点过开关（独立存 bn_guide_voice）才记住关/开；没点过一律默认开
function initialVoiceOn() {
  try { return localStorage.getItem('bn_guide_voice') !== '0' } catch { return true }
}

// 冲煮引导：全屏 step-by-step + 同步计时器 + 换段提示音 + 语音播报（可盲冲）
export default function Guide({ recipe, onClose, origin }) {
  const { steps, total } = useMemo(
    () => parsePourSteps(recipe.pour_steps, recipe.target_seconds),
    [recipe]
  )

  const [running, setRunning] = useState(false)
  const [elapsed, setElapsed] = useState(0)
  const [muted, setMuted] = useState(false)
  const [full, setFull] = useState(false)
  const [jumpKey, setJumpKey] = useState(0)
  const [showList, setShowList] = useState(false) // 步骤明细默认收起，冲的时候只看当前这一步
  const [showSet, setShowSet] = useState(false) // 提示音设置面板
  const [vol, setVol] = useState(0.6) // 默认偏响一点，厨房环境 35% 基本听不见
  const [preset, setPreset] = useState('double')
  const [vibe, setVibe] = useState(true)
  const [vibeLevel, setVibeLevel] = useState(2)
  const [voice, setVoice] = useState(initialVoiceOn) // 语音自动播报开关（默认开，独立记忆）
  const [voiceRate, setVoiceRate] = useState(1.05)
  const [speaking, setSpeaking] = useState(false)
  const [closing, setClosing] = useState(false)
  const listRef = useRef(null)
  const wrapRef = useRef(null)
  const closeTimer = useRef(null)
  const closingRef = useRef(false)
  const synthOK = typeof window !== 'undefined' && 'speechSynthesis' in window && typeof window.SpeechSynthesisUtterance !== 'undefined'

  const elapsedRef = useRef(0)
  const baseRef = useRef(0)
  const lastIdx = useRef(-1)
  const warnedIdx = useRef(-1)
  const doneFired = useRef(false)
  const voiceRef = useRef(voice)
  const rateRef = useRef(1.05)
  const zhVoiceRef = useRef(null)
  const utterRef = useRef(null)
  const seqRef = useRef(0) // 每次重置 +1，用来区分新一轮冲煮里的同名步骤
  const lastSpeakKeyRef = useRef('')
  const doneSpokenRef = useRef(false)
  const scrubbingRef = useRef(false) // 手指正在拖进度条：暂停计时跳字覆盖、提示音与自动朗读
  const scrubRangeRef = useRef([0, 1]) // 本次拖动对应的时间区间（秒）
  const barRectRef = useRef(null) // 本次拖动的进度条宽度基准
  const lastScrubEndRef = useRef(0) // 刚松手拖动完，吞掉随后的合成 click 防误触空白退出

  useEffect(() => {
    elapsedRef.current = elapsed
  }, [elapsed])
  useEffect(() => { voiceRef.current = voice }, [voice])
  useEffect(() => { rateRef.current = voiceRate }, [voiceRate])

  // —— 提示音偏好：读一次，改了就存 ——
  useEffect(() => {
    try {
      const raw = localStorage.getItem('bn_guide_audio')
      if (!raw) return
      const d = JSON.parse(raw)
      if (typeof d.vol === 'number') setVol(Math.min(1, Math.max(0, d.vol)))
      // v2：默认音量 35% → 60%，老配置如果还压在低位就抬起来，免得升级后照样听不见
      if (d.v !== 2 && typeof d.vol === 'number' && d.vol <= 0.4) setVol(0.6)
      if (d.preset && PRESETS[d.preset]) setPreset(d.preset)
      if (typeof d.vibe === 'boolean') setVibe(d.vibe)
      if ([1, 2, 3].includes(d.vibeLevel)) setVibeLevel(d.vibeLevel)
      if (typeof d.muted === 'boolean') setMuted(d.muted)
      if ([0.9, 1.05, 1.2].includes(d.voiceRate)) setVoiceRate(d.voiceRate)
    } catch { /* 忽略坏数据 */ }
  }, [])

  useEffect(() => {
    try {
      localStorage.setItem('bn_guide_audio', JSON.stringify({ v: 2, vol, preset, vibe, vibeLevel, muted, voiceRate }))
    } catch { /* 隐私模式下写不进去就算了 */ }
  }, [vol, preset, vibe, vibeLevel, muted, voiceRate])

  // 预加载中文音色（部分手机首次 getVoices 为空，等 voiceschanged 或开口前再取一次）
  useEffect(() => {
    if (!synthOK) return undefined
    const load = () => { zhVoiceRef.current = pickChineseVoice(window.speechSynthesis.getVoices?.() || []) }
    load()
    window.speechSynthesis.addEventListener?.('voiceschanged', load)
    return () => window.speechSynthesis.removeEventListener?.('voiceschanged', load)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // 退出页面时清理关闭定时器并强制停止语音，防止「人走了它还在念」
  useEffect(() => () => {
    clearTimeout(closeTimer.current)
    try { window.speechSynthesis?.cancel() } catch { /* noop */ }
  }, [])

  // —— 计时 ——
  useEffect(() => {
    if (!running) return
    const anchor = performance.now()
    const base = baseRef.current
    const id = setInterval(() => {
      if (scrubbingRef.current) return
      setElapsed(base + (performance.now() - anchor) / 1000)
    }, 100)
    return () => clearInterval(id)
  }, [running, jumpKey])

  // —— 声音（WebAudio 现场合成，不依赖音频文件）——
  const ac = useRef(null)
  function audio() {
    if (!ac.current) {
      const AC = window.AudioContext || window.webkitAudioContext
      if (!AC) return null
      ac.current = new AC()
    }
    if (ac.current.state === 'suspended') ac.current.resume()
    return ac.current
  }
  function tone(freq, delay = 0, dur = 0.13, gain = 1) {
    const c = audio()
    if (!c) return
    const peak = Math.max(0.0002, vol * gain)
    const o = c.createOscillator()
    const g = c.createGain()
    o.type = 'sine'
    o.frequency.value = freq
    o.connect(g)
    g.connect(c.destination)
    const t = c.currentTime + delay
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(peak, t + 0.015)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    o.start(t)
    o.stop(t + dur + 0.03)
  }
  function play(seq, gain = 1) {
    seq.forEach(([f, d, dur]) => tone(f, d, dur, gain))
  }
  function buzz(kind) {
    if (!vibe) return
    navigator.vibrate?.(VIBE[vibeLevel][kind])
  }
  const cueStep = () => { play(PRESETS[preset].step); buzz('step') }
  const cueWarn = () => { play(PRESETS[preset].warn, 0.8); buzz('warn') }
  const cueDone = () => { play(PRESETS[preset].done); buzz('done') }
  function preview(k = preset) {
    audio()
    play(PRESETS[k].step)
    buzz('step')
  }

  // —— 语音播报（浏览器自带 speechSynthesis，免费、无需后端）——
  function stopSpeak() {
    if (!synthOK) return
    try { window.speechSynthesis.cancel() } catch { /* noop */ }
    setSpeaking(false)
  }
  function speakText(text) {
    if (!synthOK || !text) return
    const s = window.speechSynthesis
    try {
      s.cancel() // 清掉排队队列，防止上一段没念完导致语音越落越后
      if (!zhVoiceRef.current) zhVoiceRef.current = pickChineseVoice(s.getVoices?.() || [])
      const u = new window.SpeechSynthesisUtterance(text)
      u.lang = zhVoiceRef.current?.lang || 'zh-CN'
      if (zhVoiceRef.current) u.voice = zhVoiceRef.current
      u.rate = rateRef.current
      u.pitch = 1
      u.volume = 1 // 语音给满音量，厨房/水流声里听得清；提示音音量仍由滑块管
      utterRef.current = u // 持引用防浏览器 GC 回收 utterance 导致半路断句
      u.onstart = () => { if (utterRef.current === u) setSpeaking(true) }
      u.onend = () => { if (utterRef.current === u) setSpeaking(false) }
      u.onerror = () => { if (utterRef.current === u) setSpeaking(false) }
      s.speak(u)
    } catch { setSpeaking(false) }
  }
  function speakStepNow(step, i) {
    if (!step) return
    lastSpeakKeyRef.current = `${seqRef.current}:${i}`
    speakText(buildStepSpeech(step, i))
  }

  const idx = steps.findIndex((s) => elapsed < s.end)
  const cur = idx === -1 ? null : steps[idx]
  const doneAll = elapsed >= total || idx === -1

  // 换段提示音
  useEffect(() => {
    if (!running || scrubbingRef.current) return
    if (idx === -1) return
    if (lastIdx.current === -1) {
      lastIdx.current = idx
      return
    }
    if (idx !== lastIdx.current) {
      lastIdx.current = idx
      if (!muted) cueStep()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idx, running])

  // 段末最后 3 秒轻提示
  const tick = Math.floor(elapsed)
  useEffect(() => {
    if (!running || !cur || scrubbingRef.current) return
    const remain = cur.end - elapsed
    if (remain > 0 && remain <= 3 && warnedIdx.current !== idx) {
      warnedIdx.current = idx
      // 开语音时段末 3 秒不再「叮」一声打断话音，保留轻段首音即可
      if (!muted && !(voiceRef.current && synthOK)) cueWarn()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick, running])

  // 计时自然走到下一段时自动播报（手动开始/跳步已在点击回调里播过并登记 key，不会重念）
  useEffect(() => {
    if (!running || !voiceRef.current || !cur || doneAll || scrubbingRef.current) return
    const key = `${seqRef.current}:${idx}`
    if (lastSpeakKeyRef.current === key) return
    lastSpeakKeyRef.current = key
    // 少于 4 秒的压缩片段（如冲前准备行）自动跳过朗读，避免和下一段抢话
    if (cur.end - cur.start < 4) return
    speakText(buildStepSpeech(cur, idx))
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [idx, running])

  // 结束
  useEffect(() => {
    if (!doneAll || doneFired.current || scrubbingRef.current) return
    doneFired.current = true
    setRunning(false)
    if (!muted) cueDone()
    if (voiceRef.current && !doneSpokenRef.current) {
      doneSpokenRef.current = true
      speakText(DONE_SPEECH)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [doneAll])

  // 全屏 + 屏幕常亮
  useEffect(() => {
    const on = () => setFull(!!document.fullscreenElement)
    document.addEventListener('fullscreenchange', on)
    return () => document.removeEventListener('fullscreenchange', on)
  }, [])

  useEffect(() => {
    let lock = null
    if (running && 'wakeLock' in navigator) {
      navigator.wakeLock.request('screen').then((l) => { lock = l }).catch(() => {})
    }
    return () => { try { lock?.release() } catch { /* noop */ } }
  }, [running])

  // 展开步骤明细时滚到当前这一步
  useEffect(() => {
    if (!showList) return
    const el = listRef.current?.querySelector('.g-item.on')
    el?.scrollIntoView({ block: 'nearest' })
  }, [showList, idx])

  function toggleFull() {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {})
    } else {
      document.exitFullscreen?.().catch(() => {})
    }
  }

  // 统一关闭入口（✕ / 已结束 / 冲完点空白）：先播约 480ms 收回原按钮位置的收起动画，再通知父组件卸载
  function handleClose() {
    if (closingRef.current) return
    closingRef.current = true
    setClosing(true)
    stopSpeak()
    if (running) {
      baseRef.current = elapsedRef.current
      setRunning(false)
    }
    const el = wrapRef.current
    if (el) {
      const rect = el.getBoundingClientRect()
      if (origin && origin.width > 0) {
        const dx = (origin.left + origin.width / 2) - (rect.left + rect.width / 2)
        const dy = (origin.top + origin.height / 2) - (rect.top + rect.height / 2)
        const s = Math.min(0.5, Math.max(0.12, origin.width / Math.max(1, rect.width)))
        el.style.transform = `translate3d(${dx.toFixed(1)}px, ${dy.toFixed(1)}px, 0) scale(${s.toFixed(3)})`
        el.style.borderRadius = '28px'
      } else {
        // 没有来源坐标时向中心轻微内缩收起
        el.style.transform = 'translate3d(0px, 0px, 0) scale(0.82)'
        el.style.borderRadius = '28px'
      }
    }
    closeTimer.current = setTimeout(() => { onClose?.() }, 490)
  }

  // 冲完了之后点屏幕空白处（非按钮、非面板、非进度条）也走收起动画退出
  function onWrapClick(e) {
    if (!doneAll || closingRef.current || scrubbingRef.current) return
    if (Date.now() - lastScrubEndRef.current < 350) return
    const t = e.target
    if (t && typeof t.closest === 'function' && t.closest('button, a, input, .g-set, .g-list, .g-bar, .g-ring')) return
    handleClose()
  }

  // —— 进度条手指拖动（像视频进度条：按住左右拉，松手从新时间继续计时）——
  function timeFromClientX(clientX, range) {
    const rect = barRectRef.current
    if (!rect || rect.width <= 0) return range[0]
    const rawRatio = (clientX - rect.left) / rect.width
    const snapped = rawRatio <= 0.005 ? 0 : rawRatio >= 0.995 ? 1 : rawRatio // 两端各 0.5% 吸附，推到头必达起点/终点
    const ratio = Math.max(0, Math.min(1, snapped))
    return range[0] + (range[1] - range[0]) * ratio
  }

  function applyScrubAt(clientX) {
    const t = timeFromClientX(clientX, scrubRangeRef.current)
    baseRef.current = t
    elapsedRef.current = t
    warnedIdx.current = -1
    doneFired.current = false
    doneSpokenRef.current = false
    setElapsed(t)
  }

  function startScrub(kind, e) {
    if (closingRef.current) return
    if (e.pointerType === 'mouse' && e.button !== 0) return
    e.stopPropagation()
    scrubbingRef.current = true
    stopSpeak()
    barRectRef.current = e.currentTarget.getBoundingClientRect()
    if (kind === 'seg' && cur) {
      // 本段条：拖到头前留 0.05s 余量，停在「本段最后 1 秒」附近而不直接跳进下一段
      scrubRangeRef.current = [cur.start, Math.max(cur.start, cur.end - 0.05)]
    } else {
      scrubRangeRef.current = [0, total]
    }
    try { e.currentTarget.setPointerCapture(e.pointerId) } catch { /* noop */ }
    applyScrubAt(e.clientX)
  }

  function moveScrub(e) {
    if (!scrubbingRef.current) return
    e.stopPropagation()
    applyScrubAt(e.clientX)
  }

  function endScrub(e) {
    if (!scrubbingRef.current) return
    e.stopPropagation()
    applyScrubAt(e.clientX)
    scrubbingRef.current = false
    lastScrubEndRef.current = Date.now()
    try { e.currentTarget.releasePointerCapture?.(e.pointerId) } catch { /* noop */ }
    const t = baseRef.current
    // 重启计时区间基准（正在跑就接着新时间跑，暂停就停在新时间）
    setJumpKey((k) => k + 1)
    const targetIdx = steps.findIndex((s) => t < s.end)
    const realIdx = targetIdx === -1 ? steps.length - 1 : targetIdx
    lastIdx.current = targetIdx === -1 ? -1 : realIdx
    lastSpeakKeyRef.current = `${seqRef.current}:${realIdx}`
    const step = steps[realIdx]
    if (t >= total) {
      doneFired.current = true
      doneSpokenRef.current = true
      setRunning(false)
      if (voiceRef.current) speakText(DONE_SPEECH)
      else if (!muted) cueDone()
    } else if (running && voiceRef.current && step) {
      if (step.end - step.start < 4) speakText('继续')
      else speakStepNow(step, realIdx)
    }
  }

  const seekProps = (kind) => ({
    onPointerDown: (e) => startScrub(kind, e),
    onPointerMove: moveScrub,
    onPointerUp: endScrub,
    onPointerCancel: endScrub,
  })

  function toggleVoice() {
    const next = !voice
    setVoice(next)
    voiceRef.current = next
    try { localStorage.setItem('bn_guide_voice', next ? '1' : '0') } catch { /* noop */ }
    if (!next) { stopSpeak(); return }
    // 打开语音立即给语音反馈，同时完成浏览器「点击解锁语音」
    if (doneAll) speakText(DONE_SPEECH)
    else if (cur && cur.end - cur.start < 4) speakText('语音播报已开')
    else if (cur) speakStepNow(cur, idx)
  }

  function reread() {
    if (doneAll) { speakText(DONE_SPEECH); return }
    if (cur) speakStepNow(cur, idx)
  }

  function toggle() {
    // 冲煮结束后主按钮显示「已结束」，点它播收起动画关闭冲煮界面
    if (doneAll) {
      handleClose()
      return
    }
    if (running) {
      baseRef.current = elapsedRef.current
      setRunning(false)
      stopSpeak() // 暂停立刻停止语音
    } else {
      audio() // 必须由点击触发，解锁音频
      if (lastIdx.current === -1) lastIdx.current = idx
      setRunning(true)
      // 在点击手势内同步发声，解锁手机 TTS 权限，恢复计时也会重读本段
      if (voiceRef.current && cur) {
        if (cur.end - cur.start < 4) {
          // 当前只是极短过渡/准备槽（<4秒）：只播短词解锁语音，下一段到点自动念完整指令不被掐断
          lastSpeakKeyRef.current = `${seqRef.current}:${idx}`
          speakText('开始')
        } else {
          speakStepNow(cur, idx)
        }
      }
    }
  }

  function goTo(i) {
    const s = steps[i]
    if (!s) return
    // 横屏时列表是底部浮层，选完就收起，露出计时区
    if (window.matchMedia('(orientation: landscape)').matches) setShowList(false)
    baseRef.current = s.start
    setElapsed(s.start)
    warnedIdx.current = -1
    lastIdx.current = i
    doneSpokenRef.current = false
    setJumpKey((k) => k + 1)
    setRunning(false)
    if (voiceRef.current) speakStepNow(s, i)
    else stopSpeak()
  }

  function reset() {
    baseRef.current = 0
    setElapsed(0)
    warnedIdx.current = -1
    lastIdx.current = -1
    doneFired.current = false
    doneSpokenRef.current = false
    seqRef.current += 1
    lastSpeakKeyRef.current = ''
    stopSpeak()
    setJumpKey((k) => k + 1)
    setRunning(false)
  }

  // 最后一步点「下步」：直接跳到总目标末尾进入「冲完了」，方便测试结束态或接着退出，不再卡在最后一步
  function nextStep() {
    if (doneAll) return
    if (idx < steps.length - 1) {
      goTo(idx + 1)
      return
    }
    stopSpeak()
    baseRef.current = total
    elapsedRef.current = total
    warnedIdx.current = -1
    lastIdx.current = -1
    doneFired.current = false
    doneSpokenRef.current = false
    setElapsed(total)
    setJumpKey((k) => k + 1)
    setRunning(false)
  }

  const pct = Math.min(100, (elapsed / total) * 100)
  const remain = cur ? Math.max(0, cur.end - elapsed) : 0

  return (
    <div ref={wrapRef} className={`g-wrap${closing ? ' g-wrap--closing' : ''}`} onClick={onWrapClick}>
      <div className="g-head">
        <button className="g-ico" onClick={toggleFull} title="全屏">{full ? '⤡' : '⤢'}</button>
        <div className="g-title">
          <b>{recipe.name}</b>
          <div className="g-params">
            {recipe.dose_g ? <span>{recipe.dose_g}g 粉</span> : null}
            {recipe.water_g ? <span>{recipe.water_g}g 水</span> : null}
            {recipe.water_temp ? <span>{recipe.water_temp}℃</span> : null}
            {recipe.grind_setting ? <span>{recipe.grind_setting}</span> : null}
          </div>
        </div>
        <button
          className={`g-ico ${showSet ? 'g-ico--on' : ''}`}
          onClick={() => setShowSet(!showSet)}
          title="提示音设置"
        >{muted ? '🔇' : '🔔'}</button>
        <button className="g-ico" onClick={handleClose} title="退出">✕</button>
      </div>

      {showSet && (
        <div className="g-set">
          <div className="g-set-row">
            <span className="g-set-l">音量</span>
            <input
              type="range" min="0" max="100" step="5"
              value={Math.round(vol * 100)}
              onChange={(e) => setVol(Number(e.target.value) / 100)}
              onPointerUp={() => { if (!muted) preview() }}
            />
            <b className="g-set-v">{Math.round(vol * 100)}%</b>
          </div>

          <div className="g-set-row g-set-grid">
            {Object.entries(PRESETS).map(([k, v]) => (
              <button
                key={k}
                className={`g-chip ${preset === k ? 'on' : ''}`}
                onClick={() => { setPreset(k); preview(k) }}
              >{v.name}</button>
            ))}
          </div>

          <div className="g-set-row g-set-sub">
            <span className="g-set-l">语速</span>
            {VOICE_RATES.map((r) => (
              <button
                key={r.v}
                type="button"
                className={`g-chip g-chip--sm ${voiceRate === r.v ? 'on' : ''}`}
                onClick={() => { setVoiceRate(r.v); rateRef.current = r.v; if (cur) speakStepNow(cur, idx) }}
                disabled={!synthOK}
              >{r.label}</button>
            ))}
            <button
              type="button"
              className="g-chip g-chip--sm"
              onClick={() => { if (cur) speakStepNow(cur, idx); else speakText(DONE_SPEECH) }}
              disabled={!synthOK}
            >试听语音</button>
          </div>

          <div className="g-set-row g-set-sub">
            <span className="g-set-l">震动</span>
            {[1, 2, 3].map((n) => (
              <button
                key={n}
                className={`g-chip g-chip--sm ${vibe && vibeLevel === n ? 'on' : ''}`}
                onClick={() => { setVibeLevel(n); setVibe(true); buzz('step') }}
              >{['弱', '中', '强'][n - 1]}</button>
            ))}
            <button
              className={`g-chip g-chip--sm ${vibe ? '' : 'on'}`}
              onClick={() => setVibe(!vibe)}
            >{vibe ? '关震动' : '震动已关'}</button>
            <button
              className={`g-chip g-chip--sm ${muted ? '' : 'on'}`}
              onClick={() => setMuted(!muted)}
            >{muted ? '声音已关' : '声音开'}</button>
            <button className="g-chip g-chip--sm" onClick={() => preview()}>试听</button>
          </div>
        </div>
      )}

      <div
        className="g-seek g-seek--total"
        {...seekProps('total')}
        role="slider"
        aria-label="总进度（可拖动）"
        aria-valuemin={0}
        aria-valuemax={Math.round(total)}
        aria-valuenow={Math.round(elapsed)}
        title="按住左右拖动调整冲煮进度"
      >
        <div className="g-bar"><i style={{ width: `${pct}%` }} /></div>
      </div>

      <div className={"g-body" + (showList ? " g-body--dim" : "")}>
        <div className="g-left">
          <div className="g-clock">{fmtShort(elapsed)}</div>
          <div className="g-of">总目标 {fmtClock(total)}</div>
          {doneAll ? (
            <div className="g-done">
              <div className="g-done-t">冲完了</div>
              <div className="g-done-s">用时 {fmtClock(elapsed)}</div>
            </div>
          ) : (
            <>
              <div className="g-stepno">第 {idx + 1} / {steps.length} 步 · {cur?.label}</div>
              <div className="g-text">{cur?.text}</div>
              {cur?.target ? <div className="g-target">注到 {cur.target}g</div> : null}
              <div className="g-voice-bar">
                <button
                  type="button"
                  className={`g-voice-btn ${voice && synthOK ? 'on' : ''}`}
                  onClick={toggleVoice}
                  disabled={!synthOK}
                  title="开启后，计时中每到新一段自动语音朗读"
                >
                  {synthOK ? (voice ? '🔊 语音播报：开' : '🔈 语音播报：关') : '⚠ 当前浏览器不支持语音'}
                  {speaking ? <i className="g-voice-dot" /> : null}
                </button>
                <button
                  type="button"
                  className="g-reread-btn"
                  onClick={reread}
                  disabled={!synthOK}
                  title="手动重听当前步骤（语音开关关着也能点）"
                >↻ 重读本段</button>
              </div>
            </>
          )}
        </div>

        <div className="g-right">
          {!doneAll && (
            <>
              <div className="g-remain" data-low={remain <= 3 ? '1' : '0'}>{Math.ceil(remain)}</div>
              <div className="g-remain-l">本段还剩（秒）</div>
              <div
                className="g-seek g-seek--seg"
                {...seekProps('seg')}
                role="slider"
                aria-label="本段进度（可拖动）"
                aria-valuemin={0}
                aria-valuemax={Math.round(cur.end - cur.start)}
                aria-valuenow={Math.round(cur.end - remain)}
                title="按住左右拖动调整本段秒数"
              >
                <div className="g-ring">
                  <i style={{ width: `${Math.min(100, (1 - remain / Math.max(1, cur.end - cur.start)) * 100)}%` }} />
                </div>
              </div>
            </>
          )}
          <div className="g-ctrl">
            <button onClick={() => goTo(Math.max(0, idx - 1))} disabled={idx <= 0}>上步</button>
            <button className="g-main" onClick={toggle}>{running ? '暂停' : doneAll ? '已结束' : '开始'}</button>
            <button onClick={nextStep} disabled={doneAll}>下步</button>
          </div>
        </div>
      </div>

      <div className="g-foot">
        <button className="g-steps" onClick={() => setShowList(!showList)}>
          {showList ? '收起步骤 ▴' : `全部 ${steps.length} 步 ▾`}
        </button>
        <button className="g-reset2" onClick={reset}>重置</button>
      </div>

      {showList && (
        <div className="g-list" ref={listRef}>
          {steps.map((s, i) => (
            <button
              key={i}
              className={`g-item ${i === idx ? 'on' : ''}`}
              onClick={() => goTo(i)}
            >
              <span className="g-item-n">{i + 1}</span>
              <span className="g-item-t">{s.label}</span>
              <span className="g-item-x">{s.text}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
