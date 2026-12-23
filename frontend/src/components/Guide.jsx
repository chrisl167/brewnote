import { useEffect, useMemo, useRef, useState } from 'react'
import { parsePourSteps, fmtClock, fmtShort } from '../utils/pour'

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

  const elapsedRef = useRef(0)
  const baseRef = useRef(0)
  const lastIdx = useRef(-1)
  const warnedIdx = useRef(-1)
  const doneFired = useRef(false)

  useEffect(() => {
    elapsedRef.current = elapsed
  }, [elapsed])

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
  function tone(freq, delay = 0, dur = 0.13, vol = 0.3) {
    const c = audio()
    if (!c) return
    const o = c.createOscillator()
    const g = c.createGain()
    o.type = 'sine'
    o.frequency.value = freq
    o.connect(g)
    g.connect(c.destination)
    const t = c.currentTime + delay
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(vol, t + 0.015)
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    o.start(t)
    o.stop(t + dur + 0.03)
  }
  const cueStep = () => {
    tone(880)
    tone(1320, 0.16, 0.16)
    navigator.vibrate?.(70)
  }
  const cueWarn = () => {
    tone(640, 0, 0.09, 0.22)
    navigator.vibrate?.(35)
  }
  const cueDone = () => {
    tone(660)
    tone(880, 0.18)
    tone(1100, 0.36, 0.34)
    navigator.vibrate?.([90, 60, 90, 60, 140])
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

  function toggleFull() {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen?.().catch(() => {})
    } else {
      document.exitFullscreen?.().catch(() => {})
    }
  }

  function toggle() {
    if (doneAll) return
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
        <button className="g-ico" onClick={() => setMuted(!muted)} title="提示音">{muted ? '🔇' : '🔔'}</button>
        <button className="g-ico" onClick={onClose} title="退出">✕</button>
      </div>

      <div className="g-bar"><i style={{ width: `${pct}%` }} /></div>

      <div className="g-body">
        <div className="g-left">
          <div className="g-clock">{fmtShort(elapsed)}</div>
          <div className="g-of">总目标 {fmtClock(total)}</div>
          {doneAll ? (
            <div className="g-done">
              <div className="g-done-t">冲完了</div>
              <div className="g-done-s">用时 {fmtClock(elapsed)}</div>
              <button className="g-reset" onClick={reset}>重新开始</button>
            </div>
          ) : (
            <>
              <div className="g-stepno">第 {idx + 1} / {steps.length} 步</div>
              <div className="g-label">{cur?.label}</div>
              <div className="g-text">{cur?.text}</div>
              {cur?.target ? <div className="g-target">注到 {cur.target}g</div> : null}
            </>
          )}
        </div>

        <div className="g-right">
          {!doneAll && (
            <>
              <div className="g-remain" data-low={remain <= 3 ? '1' : '0'}>{Math.ceil(remain)}</div>
              <div className="g-remain-l">本段剩余秒</div>
              <div className="g-ring">
                <i style={{ width: `${Math.min(100, (1 - remain / Math.max(1, cur.end - cur.start)) * 100)}%` }} />
              </div>
            </>
          )}
          <div className="g-ctrl">
            <button onClick={() => goTo(Math.max(0, idx - 1))} disabled={idx <= 0}>上一步</button>
            <button className="g-main" onClick={toggle}>{running ? '暂停' : doneAll ? '已结束' : '开始'}</button>
            <button onClick={() => goTo(Math.min(steps.length - 1, idx + 1))} disabled={doneAll}>下一步</button>
          </div>
          <div className="g-mini">
            <button onClick={reset}>重置</button>
            <span>{muted ? '提示音已关' : '换段会响 + 震动'}</span>
          </div>
        </div>
      </div>

      <div className="g-list">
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
    </div>
  )
}
