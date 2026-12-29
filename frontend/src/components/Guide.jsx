import { useEffect, useMemo, useRef, useState } from 'react'
import { parsePourSteps, fmtClock, fmtShort } from '../utils/pour'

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

// 冲煮引导：全屏 step-by-step + 同步计时器 + 换段提示音
export default function Guide({ recipe, onClose }) {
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
  const listRef = useRef(null)

  const elapsedRef = useRef(0)
  const baseRef = useRef(0)
  const lastIdx = useRef(-1)
  const warnedIdx = useRef(-1)
  const doneFired = useRef(false)

  useEffect(() => {
    elapsedRef.current = elapsed
  }, [elapsed])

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
    } catch { /* 忽略坏数据 */ }
  }, [])

  useEffect(() => {
    try {
      localStorage.setItem('bn_guide_audio', JSON.stringify({ v: 2, vol, preset, vibe, vibeLevel, muted }))
    } catch { /* 隐私模式下写不进去就算了 */ }
  }, [vol, preset, vibe, vibeLevel, muted])

  // —— 计时 ——
  useEffect(() => {
    if (!running) return
    const anchor = performance.now()
    const base = baseRef.current
    const id = setInterval(() => {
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

  const idx = steps.findIndex((s) => elapsed < s.end)
  const cur = idx === -1 ? null : steps[idx]
  const doneAll = elapsed >= total || idx === -1

  // 换段提示音
  useEffect(() => {
    if (!running) return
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
    if (!running || !cur) return
    const remain = cur.end - elapsed
    if (remain > 0 && remain <= 3 && warnedIdx.current !== idx) {
      warnedIdx.current = idx
      if (!muted) cueWarn()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tick, running])

  // 结束
  useEffect(() => {
    if (!doneAll || doneFired.current) return
    doneFired.current = true
    setRunning(false)
    if (!muted) cueDone()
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

  function toggle() {
    // 冲煮结束后主按钮显示「已结束」，点它直接关闭冲煮界面
    if (doneAll) {
      onClose?.()
      return
    }
    if (running) {
      baseRef.current = elapsedRef.current
      setRunning(false)
    } else {
      audio() // 必须由点击触发，解锁音频
      if (lastIdx.current === -1) lastIdx.current = idx
      setRunning(true)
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
    setJumpKey((k) => k + 1)
    setRunning(false)
  }

  function reset() {
    baseRef.current = 0
    setElapsed(0)
    warnedIdx.current = -1
    lastIdx.current = -1
    doneFired.current = false
    setJumpKey((k) => k + 1)
    setRunning(false)
  }

  const pct = Math.min(100, (elapsed / total) * 100)
  const remain = cur ? Math.max(0, cur.end - elapsed) : 0

  return (
    <div className="g-wrap">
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
        <button className="g-ico" onClick={onClose} title="退出">✕</button>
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

      <div className="g-bar"><i style={{ width: `${pct}%` }} /></div>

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
            </>
          )}
        </div>

        <div className="g-right">
          {!doneAll && (
            <>
              <div className="g-remain" data-low={remain <= 3 ? '1' : '0'}>{Math.ceil(remain)}</div>
              <div className="g-remain-l">本段还剩（秒）</div>
              <div className="g-ring">
                <i style={{ width: `${Math.min(100, (1 - remain / Math.max(1, cur.end - cur.start)) * 100)}%` }} />
              </div>
            </>
          )}
          <div className="g-ctrl">
            <button onClick={() => goTo(Math.max(0, idx - 1))} disabled={idx <= 0}>上步</button>
            <button className="g-main" onClick={toggle}>{running ? '暂停' : doneAll ? '已结束' : '开始'}</button>
            <button onClick={() => goTo(Math.min(steps.length - 1, idx + 1))} disabled={doneAll}>下步</button>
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
