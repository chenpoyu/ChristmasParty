<script setup lang="ts">
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
/**
 * 程式繪製抽球機：金屬底座（SVG）＋透明玻璃球（SVG 漸層與高光）＋內部 Canvas 球體碰撞。
 * 球位於玻璃高光之下，呈現透明玻璃效果；rolling 時攪拌加速。
 */
const props = defineProps<{ rolling: boolean; frozen?: boolean; fast?: boolean }>()
const canvas = ref<HTMLCanvasElement | null>(null)
const R = 230
const colors = [
  ['#fff6c8', '#e8c34a', '#7a5a10'],
  ['#ffb3bd', '#d0283f', '#5a0a17'],
  ['#b9f5d2', '#22935a', '#063a20'],
]
interface B { x: number; y: number; vx: number; vy: number; c: string[]; r: number; a: number; tilt: number }
let balls: B[] = []
let raf = 0
let last = 0
onMounted(() => {
  const c = canvas.value!
  c.width = R * 2
  c.height = R * 2
  balls = Array.from({ length: 30 }, (_, i) => ({
    x: R + (Math.random() - 0.5) * 200,
    y: R + 80 + Math.random() * 100,
    vx: 0,
    vy: 0,
    c: colors[i % 3],
    r: 26,
    a: Math.random() * 6.28,
    tilt: Math.random() * 6.28,
  }))
  last = performance.now()
  raf = requestAnimationFrame(loop)
})
onBeforeUnmount(() => cancelAnimationFrame(raf))
watch(
  () => props.frozen,
  (f) => {
    if (f) cancelAnimationFrame(raf)
    else {
      last = performance.now()
      raf = requestAnimationFrame(loop)
    }
  },
)
function loop(t: number) {
  const dt = Math.min(0.033, (t - last) / 1000)
  last = t
  const ctx = canvas.value?.getContext('2d')
  if (!ctx) return
  const stir = props.rolling ? (props.fast ? 3400 : 2600) : 0
  for (const b of balls) {
    b.vy += 900 * dt
    if (stir) {
      // 底部氣流把球往上吹並帶旋轉
      const dx = b.x - R
      const dy = b.y - R
      b.vx += (-dy * 4 + (Math.random() - 0.5) * stir) * dt
      b.vy += (dx * 4 - stir * 0.9 * (b.y > R ? 1 : 0.3) + (Math.random() - 0.5) * stir) * dt
    }
    b.vx *= 0.995
    b.x += b.vx * dt
    b.y += b.vy * dt
    // 滾動：依切向速度累積轉角，使號碼面隨之轉動
    b.a += (b.vx / b.r) * dt
    b.tilt += (b.vy / b.r) * dt * 0.5
    const dx = b.x - R
    const dy = b.y - R
    const d = Math.hypot(dx, dy)
    const lim = R - b.r - 6
    if (d > lim) {
      const nx = dx / d
      const ny = dy / d
      b.x = R + nx * lim
      b.y = R + ny * lim
      const dot = b.vx * nx + b.vy * ny
      b.vx -= 1.7 * dot * nx
      b.vy -= 1.7 * dot * ny
      b.vx *= 0.9
      b.vy *= 0.9
    }
  }
  for (let i = 0; i < balls.length; i++)
    for (let j = i + 1; j < balls.length; j++) {
      const a = balls[i]
      const b = balls[j]
      const dx = b.x - a.x
      const dy = b.y - a.y
      const d = Math.hypot(dx, dy) || 1
      const min = a.r + b.r
      if (d < min) {
        const o = (min - d) / 2
        const nx = dx / d
        const ny = dy / d
        a.x -= nx * o
        a.y -= ny * o
        b.x += nx * o
        b.y += ny * o
        const p = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny
        if (p > 0) {
          a.vx -= p * nx * 0.9
          a.vy -= p * ny * 0.9
          b.vx += p * nx * 0.9
          b.vy += p * ny * 0.9
        }
      }
    }
  ctx.clearRect(0, 0, R * 2, R * 2)
  // 球堆底部陰影
  const sh = ctx.createRadialGradient(R, R * 1.75, 10, R, R * 1.75, R * 0.9)
  sh.addColorStop(0, 'rgba(0,0,0,.45)')
  sh.addColorStop(1, 'rgba(0,0,0,0)')
  ctx.fillStyle = sh
  ctx.fillRect(0, 0, R * 2, R * 2)
  balls.sort((p, q) => p.y - q.y)
  for (const b of balls) {
    const g = ctx.createRadialGradient(b.x - b.r * 0.35, b.y - b.r * 0.4, b.r * 0.1, b.x, b.y, b.r)
    g.addColorStop(0, b.c[0])
    g.addColorStop(0.45, b.c[1])
    g.addColorStop(1, b.c[2])
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2)
    ctx.fill()
    // 號碼白圈：隨轉角在球面上移動並壓扁，呈現滾動
    const ox = Math.sin(b.a) * b.r * 0.5
    const oy = Math.sin(b.tilt) * b.r * 0.3
    const face = Math.cos(b.a) * Math.cos(b.tilt)
    if (face > -0.2) {
      ctx.save()
      ctx.translate(b.x + ox, b.y + oy)
      ctx.scale(Math.max(0.25, Math.abs(Math.cos(b.a))), Math.max(0.35, Math.abs(Math.cos(b.tilt))))
      ctx.globalAlpha = Math.min(1, 0.3 + face)
      ctx.fillStyle = '#fffdf4'
      ctx.beginPath()
      ctx.arc(0, 0, b.r * 0.4, 0, Math.PI * 2)
      ctx.fill()
      ctx.restore()
      ctx.globalAlpha = 1
    }
    // 鏡面高光
    ctx.fillStyle = 'rgba(255,255,255,.55)'
    ctx.beginPath()
    ctx.ellipse(b.x - b.r * 0.38, b.y - b.r * 0.45, b.r * 0.22, b.r * 0.12, -0.6, 0, Math.PI * 2)
    ctx.fill()
  }
  raf = requestAnimationFrame(loop)
}
</script>

<template>
  <div :class="['machine', { rolling }]">
    <svg class="base" viewBox="0 0 520 700">
      <defs>
        <linearGradient id="metal" x1="0" x2="1"><stop offset="0" stop-color="#5c430c" /><stop offset=".25" stop-color="#f6e27a" /><stop offset=".5" stop-color="#b8901f" /><stop offset=".75" stop-color="#fff3b8" /><stop offset="1" stop-color="#5c430c" /></linearGradient>
        <linearGradient id="pine" x1="0" x2="1"><stop offset="0" stop-color="#052a1b" /><stop offset=".5" stop-color="#14603f" /><stop offset="1" stop-color="#041d12" /></linearGradient>
      </defs>
      <ellipse cx="260" cy="680" rx="210" ry="18" fill="#000" opacity=".5" />
      <path d="M90 560 L 430 560 L 400 670 L 120 670 Z" fill="url(#pine)" stroke="url(#metal)" stroke-width="6" />
      <rect x="70" y="540" width="380" height="30" rx="8" fill="url(#metal)" />
      <rect x="215" y="480" width="90" height="70" fill="url(#metal)" />
      <path d="M300 520 L 420 520 L 440 548 L 300 548 Z" fill="url(#metal)" />
      <ellipse cx="260" cy="250" rx="246" ry="246" fill="none" stroke="url(#metal)" stroke-width="14" />
      <ellipse cx="260" cy="250" rx="246" ry="40" fill="none" stroke="url(#metal)" stroke-width="5" opacity=".7" />
      <circle cx="260" cy="10" r="16" fill="url(#metal)" />
      <rect class="sheen" x="70" y="540" width="60" height="30" fill="#fff" opacity=".0" />
      <!-- 出球口 -->
      <path d="M40 470 Q 10 470 6 500 L 6 540 L 56 540 L 56 505 Q 58 490 80 488 Z" fill="url(#metal)" />
      <ellipse cx="31" cy="540" rx="25" ry="8" fill="#05140d" stroke="url(#metal)" stroke-width="3" />
    </svg>
    <div class="globe"><canvas ref="canvas" /></div>
    <svg class="glass-svg" viewBox="0 0 520 520">
      <defs>
        <radialGradient id="glassG" cx=".5" cy=".5" r=".5"><stop offset=".7" stop-color="#bfe8ff" stop-opacity="0" /><stop offset=".95" stop-color="#d9f2ff" stop-opacity=".22" /><stop offset="1" stop-color="#ffffff" stop-opacity=".45" /></radialGradient>
        <linearGradient id="rimG" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".9" /><stop offset=".3" stop-color="#fff" stop-opacity="0" /><stop offset=".7" stop-color="#fff" stop-opacity="0" /><stop offset="1" stop-color="#fff" stop-opacity=".5" /></linearGradient>
        <linearGradient id="hl" x1="0" x2="1" y1="0" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".75" /><stop offset="1" stop-color="#fff" stop-opacity="0" /></linearGradient>
      </defs>
      <circle cx="260" cy="250" r="236" fill="url(#glassG)" />
      <!-- 舞台燈在玻璃上的窗格反射 -->
      <path d="M150 110 Q 190 80 236 70 L 246 130 Q 210 138 180 160 Z" fill="#fff" opacity=".16" />
      <path d="M110 120 C 150 60, 230 40, 300 46" stroke="url(#hl)" stroke-width="22" fill="none" stroke-linecap="round" />
      <path d="M70 300 C 80 380, 130 440, 200 470" stroke="#fff" stroke-opacity=".22" stroke-width="6" fill="none" stroke-linecap="round" />
      <path d="M440 170 C 470 230, 470 300, 450 350" stroke="#fff" stroke-opacity=".3" stroke-width="5" fill="none" stroke-linecap="round" />
      <ellipse cx="380" cy="360" rx="30" ry="12" fill="#fff" opacity=".18" transform="rotate(-40 380 360)" />
      <circle cx="260" cy="250" r="236" fill="none" stroke="url(#rimG)" stroke-width="4" class="rim" />
    </svg>
  </div>
</template>

<style scoped>
.machine { position: relative; width: 520px; height: 700px; }
.base { position: absolute; inset: 0; width: 100%; height: 100%; }
.globe { position: absolute; left: 30px; top: 20px; width: 460px; height: 460px; border-radius: 50%; overflow: hidden; background: radial-gradient(circle at 50% 60%, rgba(20, 60, 50, 0.35), rgba(5, 10, 20, 0.15)); }
.globe canvas { width: 100%; height: 100%; display: block; }
.glass-svg { position: absolute; left: 0; top: 0; width: 520px; height: 520px; pointer-events: none; }
.rolling .globe { animation: shake .12s linear infinite; }
.rim { animation: rim 6s linear infinite; transform-origin: 260px 250px; }
.rolling .rim { animation-duration: 1.2s; }
@keyframes rim { to { transform: rotate(360deg); } }
.sheen { animation: sheen 5s ease-in-out infinite; }
@keyframes sheen { 0%, 70% { opacity: 0; transform: translateX(0); } 80% { opacity: .5; } 100% { opacity: 0; transform: translateX(320px); } }
@keyframes shake { 0% { transform: translate(0, 0); } 50% { transform: translate(1px, -1px); } 100% { transform: translate(-1px, 1px); } }
</style>
