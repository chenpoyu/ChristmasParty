/**
 * 輕量 Canvas 粒子引擎：雪花、彩帶、煙火、金色尾跡、閃光。
 * - 只在有粒子或持續效果時跑 rAF；freeze() 會停止迴圈並保留畫面。
 * - 數量上限：雪 ≤120、彩帶 ≤180（設計交接 §6），其他 ≤400。
 */
type Kind = 'snow' | 'confetti' | 'spark' | 'trail' | 'star' | 'shell' | 'flash' | 'coin'
interface P {
  kind: Kind
  x: number
  y: number
  vx: number
  vy: number
  life: number
  max: number
  size: number
  color: string
  rot: number
  vr: number
  twinkle: number
  px?: number
  py?: number
}

const CONFETTI = ['#d4af37', '#f6e27a', '#b3203a', '#1f7a4d', '#fff8e7', '#e04f5f']
const LIMIT: Record<Kind, number> = { snow: 120, confetti: 180, spark: 400, trail: 260, star: 320, shell: 700, flash: 16, coin: 140 }

export class FxEngine {
  private ctx: CanvasRenderingContext2D
  private ps: P[] = []
  /** 診斷用：目前粒子數 */
  get total() {
    return this.ps.length
  }
  private raf = 0
  private last = 0
  private frozen = false
  snowRate = 0
  starsOn = false
  private stars: P[] = []

  constructor(
    private canvas: HTMLCanvasElement,
    readonly w = 1920,
    readonly h = 1080,
  ) {
    canvas.width = w
    canvas.height = h
    this.ctx = canvas.getContext('2d')!
  }

  private count(k: Kind) {
    let n = 0
    for (const p of this.ps) if (p.kind === k) n++
    return n
  }

  private add(p: Partial<P> & { kind: Kind; x: number; y: number }) {
    if (this.count(p.kind) >= LIMIT[p.kind]) return
    this.ps.push({ vx: 0, vy: 0, life: 0, max: 2, size: 4, color: '#fff', rot: 0, vr: 0, twinkle: Math.random() * 6, ...p })
    this.kick()
  }

  setSnow(rate: number) {
    this.snowRate = rate
    if (rate > 0) {
      // 預先鋪滿畫面，避免雪從頂部才開始
      const n = Math.min(LIMIT.snow, Math.round(rate * 7))
      for (let i = this.count('snow'); i < n; i++) this.spawnSnow(Math.random() * this.h)
    }
    this.kick()
  }

  setStars(on: boolean, count = 260) {
    this.starsOn = on
    this.stars = on
      ? Array.from({ length: Math.min(count, LIMIT.star) }, () => ({
          kind: 'star' as Kind,
          x: Math.random() * this.w,
          y: Math.random() * this.h * 0.75,
          vx: 0,
          vy: 0,
          life: 0,
          max: 1e9,
          size: Math.random() < 0.08 ? 2.4 : Math.random() * 1.4 + 0.4,
          color: Math.random() < 0.15 ? '#ffe9a8' : '#ffffff',
          rot: 0,
          vr: 0,
          twinkle: Math.random() * Math.PI * 2,
        }))
      : []
    this.kick()
  }

  private spawnSnow(y = -10) {
    const depth = Math.random()
    this.add({
      kind: 'snow',
      x: Math.random() * this.w,
      y,
      vx: (Math.random() - 0.5) * 20,
      vy: 30 + depth * 70,
      max: 1e9,
      size: 1.2 + depth * 3.4,
      color: `rgba(255,255,255,${0.35 + depth * 0.55})`,
    })
  }

  confetti(x: number, y: number, n = 120, spread = 1) {
    for (let i = 0; i < n; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 0.9 * spread
      const sp = 500 + Math.random() * 700
      this.add({
        kind: 'confetti',
        x,
        y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp,
        max: 3 + Math.random() * 2,
        size: 7 + Math.random() * 8,
        color: CONFETTI[(Math.random() * CONFETTI.length) | 0],
        rot: Math.random() * 6,
        vr: (Math.random() - 0.5) * 14,
      })
    }
  }

  /** 煙火：中心閃光＋球狀分佈的拖尾星火（速度不等，避免空心圓圈），尾段閃爍 */
  firework(x: number, y: number, color = '#f6e27a', n = 90) {
    this.add({ kind: 'flash', x, y, max: 0.35, size: 120, color })
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2
      const sp = 90 + Math.sqrt(Math.random()) * 330
      const tip = Math.random() < 0.22
      this.add({ kind: 'shell', x, y, px: x, py: y, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp - 30, max: 1.3 + Math.random() * 1.0, size: 1.6 + Math.random() * 1.6, color: tip ? '#fffbe8' : color })
    }
  }

  /** 千元大獎金幣雨 */
  coinRain(n = 60) {
    for (let i = 0; i < n; i++)
      this.add({ kind: 'coin', x: Math.random() * this.w, y: -40 - Math.random() * 500, vx: (Math.random() - 0.5) * 60, vy: 260 + Math.random() * 320, max: 6, size: 16 + Math.random() * 12, color: '#f6d365', rot: Math.random() * 6, vr: 4 + Math.random() * 8 })
  }

  sparkle(x: number, y: number, n = 24, radius = 60, color = '#fff3c4') {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2
      const r = Math.random() * radius
      this.add({ kind: 'spark', x: x + Math.cos(a) * r, y: y + Math.sin(a) * r, vx: (Math.random() - 0.5) * 60, vy: -20 - Math.random() * 60, max: 0.6 + Math.random() * 0.9, size: 1.5 + Math.random() * 2.5, color })
    }
  }

  trail(x: number, y: number, n = 4) {
    for (let i = 0; i < n; i++)
      this.add({ kind: 'trail', x: x + (Math.random() - 0.5) * 16, y: y + (Math.random() - 0.5) * 16, vx: -40 - Math.random() * 60, vy: 20 + Math.random() * 50, max: 0.9 + Math.random() * 0.9, size: 1.5 + Math.random() * 3.5, color: Math.random() < 0.7 ? '#f6e27a' : '#fff8e7' })
  }

  clear() {
    this.ps = []
    this.snowRate = 0
    this.setStars(false)
    this.ctx.clearRect(0, 0, this.w, this.h)
  }

  freeze(on: boolean) {
    this.frozen = on
    if (on) cancelAnimationFrame(this.raf)
    else this.kick()
  }

  destroy() {
    cancelAnimationFrame(this.raf)
    this.ps = []
  }

  private inLoop = false
  private kick() {
    if (this.frozen || this.raf || this.inLoop) return
    this.last = performance.now()
    this.raf = requestAnimationFrame(this.loop)
  }

  private loop = (t: number) => {
    this.raf = 0
    if (this.frozen) return
    const dt = Math.max(0, Math.min(0.05, (t - this.last) / 1000))
    this.last = t
    this.inLoop = true
    this.step(dt, t / 1000)
    this.draw(t / 1000)
    this.inLoop = false
    if (this.ps.length || this.snowRate > 0 || this.starsOn) this.raf = requestAnimationFrame(this.loop)
    else this.ctx.clearRect(0, 0, this.w, this.h)
  }

  private step(dt: number, time: number) {
    if (this.snowRate > 0 && Math.random() < this.snowRate * dt) this.spawnSnow()
    const keep: P[] = []
    for (const p of this.ps) {
      p.life += dt
      switch (p.kind) {
        case 'snow':
          p.x += (p.vx + Math.sin(time * 0.8 + p.twinkle) * 18) * dt
          p.y += p.vy * dt
          if (p.y > this.h + 10) {
            if (this.snowRate > 0) {
              p.y = -10
              p.x = Math.random() * this.w
            } else continue
          }
          break
        case 'confetti':
          p.vy += 900 * dt
          p.vx *= 1 - 1.6 * dt
          p.vy *= 1 - 1.2 * dt
          p.x += p.vx * dt + Math.sin(p.life * 6 + p.twinkle) * 30 * dt
          p.y += p.vy * dt
          p.rot += p.vr * dt
          break
        case 'coin':
          p.x += p.vx * dt
          p.y += p.vy * dt
          p.rot += p.vr * dt
          break
        case 'flash':
          break
        case 'shell':
          p.px = p.x
          p.py = p.y
          p.vy += 150 * dt
          p.vx *= 1 - 1.7 * dt
          p.vy *= 1 - 1.7 * dt
          p.x += p.vx * dt
          p.y += p.vy * dt
          break
        default:
          p.vy += (p.kind === 'spark' ? 120 : 30) * dt
          p.vx *= 1 - 1.4 * dt
          p.vy *= 1 - 1.4 * dt
          p.x += p.vx * dt
          p.y += p.vy * dt
      }
      if (p.life < p.max && p.y < this.h + 40) keep.push(p)
    }
    this.ps = keep
  }

  private draw(time: number) {
    const c = this.ctx
    c.clearRect(0, 0, this.w, this.h)
    for (const s of this.stars) {
      const a = 0.45 + 0.55 * Math.abs(Math.sin(time * 1.3 + s.twinkle))
      c.globalAlpha = a
      c.fillStyle = s.color
      c.beginPath()
      c.arc(s.x, s.y, s.size, 0, Math.PI * 2)
      c.fill()
    }
    c.globalAlpha = 1
    c.globalCompositeOperation = 'source-over'
    for (const p of this.ps) {
      if (p.kind === 'snow') {
        c.fillStyle = p.color
        c.beginPath()
        c.arc(p.x, p.y, p.size, 0, Math.PI * 2)
        c.fill()
      } else if (p.kind === 'confetti') {
        const fade = Math.min(1, (p.max - p.life) / 0.6)
        c.globalAlpha = fade
        c.save()
        c.translate(p.x, p.y)
        c.rotate(p.rot)
        c.scale(1, Math.abs(Math.cos(p.life * 8 + p.twinkle)) * 0.8 + 0.2)
        c.fillStyle = p.color
        c.fillRect(-p.size / 2, -p.size / 4, p.size, p.size / 2)
        c.restore()
        c.globalAlpha = 1
      }
    }
    for (const p of this.ps) {
      if (p.kind !== 'coin') continue
      const sx = Math.cos(p.rot)
      c.save()
      c.translate(p.x, p.y)
      c.scale(Math.abs(sx) * 0.9 + 0.1, 1)
      const g = c.createRadialGradient(-p.size * 0.3, -p.size * 0.3, 1, 0, 0, p.size)
      g.addColorStop(0, '#fff6c8')
      g.addColorStop(0.55, sx > 0 ? '#e8c34a' : '#c99a24')
      g.addColorStop(1, '#7a5a10')
      c.fillStyle = g
      c.beginPath()
      c.arc(0, 0, p.size, 0, Math.PI * 2)
      c.fill()
      c.strokeStyle = 'rgba(90,60,8,.8)'
      c.lineWidth = 2
      c.beginPath()
      c.arc(0, 0, p.size * 0.72, 0, Math.PI * 2)
      c.stroke()
      c.restore()
    }
    c.globalCompositeOperation = 'lighter'
    for (const p of this.ps) {
      if (p.kind === 'flash') {
        const k = 1 - p.life / p.max
        c.globalAlpha = k * 0.8
        const g = c.createRadialGradient(p.x, p.y, 0, p.x, p.y, p.size * (1.4 - k * 0.4))
        g.addColorStop(0, '#fffbe8')
        g.addColorStop(0.3, p.color)
        g.addColorStop(1, 'rgba(0,0,0,0)')
        c.fillStyle = g
        c.beginPath()
        c.arc(p.x, p.y, p.size * 1.4, 0, Math.PI * 2)
        c.fill()
        continue
      }
      if (p.kind === 'shell') {
        const k = 1 - p.life / p.max
        if (k < 0.3 && Math.random() < 0.35) continue // 尾段閃爍
        c.globalAlpha = Math.min(1, k * 1.4)
        c.strokeStyle = p.color
        c.lineCap = 'round'
        c.lineWidth = p.size * (0.6 + k)
        c.beginPath()
        c.moveTo(p.x - p.vx * 0.06, p.y - p.vy * 0.06)
        c.lineTo(p.x, p.y)
        c.stroke()
        continue
      }
      if (p.kind !== 'spark' && p.kind !== 'trail') continue
      const k = 1 - p.life / p.max
      c.globalAlpha = Math.max(0, k)
      const r = p.size * (p.kind === 'trail' ? 1 + (1 - k) : 1)
      const g = c.createRadialGradient(p.x, p.y, 0, p.x, p.y, r * 3)
      g.addColorStop(0, p.color)
      g.addColorStop(0.35, p.color)
      g.addColorStop(1, 'rgba(0,0,0,0)')
      c.fillStyle = g
      c.beginPath()
      c.arc(p.x, p.y, r * 3, 0, Math.PI * 2)
      c.fill()
    }
    c.globalAlpha = 1
    c.globalCompositeOperation = 'source-over'
  }
}
