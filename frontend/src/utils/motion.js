// 参考本机 oil-motion-effect 技能包里的 motion-kit.js（MIT License）整理：
// 物理弹簧 linear() 曲线（支持非零松手初速度、零过冲）与系统「减少动态效果」检测。

const SETTLE = 0.005;

/**
 * response 秒、bounce 0–0.9；velocity 为起步时朝目标方向的相对速度（每秒走几个全程）。
 * bounce=0 时为临界阻尼：不弹跳、不回头，适合大图这类大面积画幅收尾。
 */
export function spring(response, bounce = 0, velocity = 0) {
  const omega = (2 * Math.PI) / response;
  const zeta = 1 - bounce;
  const x = (t) => {
    if (zeta >= 1) return 1 - Math.exp(-omega * t) * (1 + (omega - velocity) * t);
    const wd = omega * Math.sqrt(1 - zeta * zeta);
    return 1 - Math.exp(-zeta * omega * t) * (Math.cos(wd * t) + ((zeta * omega - velocity) / wd) * Math.sin(wd * t));
  };
  let duration = 0;
  for (let t = 4; t >= 0; t -= 0.001) if (Math.abs(1 - x(t)) > SETTLE) { duration = t + 0.001; break; }
  const n = Math.min(40, Math.max(12, Math.round((duration * 1000) / 16)));
  const pts = [];
  for (let i = 0; i <= n; i++) pts.push(i === n ? 1 : Number(x((duration * i) / n).toFixed(4)));
  return { easing: `linear(${pts.join(', ')})`, duration: Math.round(duration * 1000), points: pts };
}

/** 大图收缩用的均匀减速曲线：起步顺畅、中段持续推进、尾段柔落。 */

export const reducedMotion = () =>
  typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
