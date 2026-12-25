/**
 * 投影端唯一音訊輸出。全部音效以 Web Audio 原創合成（無授權風險）。
 * - master → 壓縮器 → 輸出，避免多音效疊加刺耳。
 * - BGM 同時最多一條，切換時淡入淡出。
 * - 緊停：hardStop() 立即靜音並清除排程。
 * - Gate 2：每個 cue 有相對音量（設計交接 §5）與最短重觸發間隔，避免同一音效重複疊加；
 *   噪音來源共用一段預先產生的緩衝，長時間運行不累積記憶體。
 */
export type Cue =
  | 'transition'
  | 'bingo-roll'
  | 'bingo-reveal'
  | 'winner'
  | 'decode'
  | 'tick'
  | 'right'
  | 'wrong'
  | 'mystery'
  | 'santa'
  | 'gift-open'
  | 'grand-prize'
  | 'lottery'
  | 'drumroll'
  | 'test'
export type BgmName = 'dining' | 'closing' | 'standby'

const N = (semi: number) => 440 * Math.pow(2, (semi - 9) / 12) // semi=0 → C4

/** 相對音量（設計交接 §5 Audio Cue Sheet；母音量另控） */
const CUE_GAIN: Record<Cue, number> = {
  transition: 0.6, 'bingo-roll': 0.7, 'bingo-reveal': 0.85, winner: 0.85, decode: 0.7, tick: 0.65, right: 0.8, wrong: 0.8,
  mystery: 0.75, santa: 0.85, 'gift-open': 0.85, 'grand-prize': 1, lottery: 0.7, drumroll: 0.7, test: 0.7,
}
/** 同一 cue 最短重觸發間隔（秒），避免連續操作時疊加 */
const CUE_GAP: Record<Cue, number> = {
  transition: 0.6, 'bingo-roll': 0.8, 'bingo-reveal': 0.6, winner: 2.5, decode: 0.8, tick: 0.45, right: 0.6, wrong: 0.6,
  mystery: 2.5, santa: 2.5, 'gift-open': 1.5, 'grand-prize': 5, lottery: 2, drumroll: 3, test: 0.8,
}

export class AudioEngine {
  ctx: BaseAudioContext | null = null
  private offline = false
  private master!: GainNode
  private sfx!: GainNode
  private bgmBus!: GainNode
  private nodes = new Set<AudioScheduledSourceNode>()
  private bgmStop: (() => void) | null = null
  private bgmName: string | null = null
  private bgmTimer: number | undefined
  private fileAudio: HTMLAudioElement | null = null
  private out!: GainNode
  private noiseBuf: AudioBuffer | null = null
  private lastCue = new Map<Cue, number>()
  muted = false
  volume = 0.8

  /** ctx 可注入 OfflineAudioContext（僅供音量曲線量測；正式只用即時 AudioContext） */
  constructor(ctx?: BaseAudioContext) {
    try {
      this.offline = !!ctx
      this.ctx = ctx ?? new AudioContext({ latencyHint: 'interactive' })
      const comp = this.ctx.createDynamicsCompressor()
      comp.threshold.value = -14
      comp.ratio.value = 4
      this.master = this.ctx.createGain()
      this.sfx = this.ctx.createGain()
      this.bgmBus = this.ctx.createGain()
      this.out = this.sfx
      this.sfx.connect(this.master)
      this.bgmBus.connect(this.master)
      this.master.connect(comp).connect(this.ctx.destination)
      this.applyVolume()
    } catch {
      this.ctx = null
    }
  }

  /** 診斷用：目前仍在播放或排程中的音源節點數 */
  get activeNodes() {
    return this.nodes.size
  }

  get status(): 'running' | 'suspended' | 'muted' | 'unsupported' {
    if (!this.ctx) return 'unsupported'
    if (this.muted) return 'muted'
    return this.ctx.state === 'running' ? 'running' : 'suspended'
  }
  private get ready() {
    return !!this.ctx && (this.offline || this.ctx.state === 'running')
  }

  async unlock() {
    if (this.ctx instanceof AudioContext && this.ctx.state !== 'running') await this.ctx.resume().catch(() => {})
  }

  setVolume(master: number, muted: boolean) {
    this.volume = master
    this.muted = muted
    this.applyVolume()
  }
  private applyVolume() {
    if (!this.ctx) return
    const v = this.muted ? 0 : this.volume * 0.9
    this.master.gain.setTargetAtTime(v, this.ctx.currentTime, 0.05)
    if (this.fileAudio) this.fileAudio.volume = this.muted ? 0 : Math.min(1, this.volume * 0.5)
  }

  hardStop() {
    this.stopBgm(0.05)
    for (const n of this.nodes) {
      try {
        n.stop()
      } catch {
        /* already stopped */
      }
    }
    this.nodes.clear()
  }

  // ---------- 合成基本單元 ----------
  private tone(freq: number, t: number, dur: number, opts: { type?: OscillatorType; gain?: number; attack?: number; bus?: AudioNode; detune?: number; to?: number; sustain?: boolean } = {}) {
    const c = this.ctx!
    const o = c.createOscillator()
    const g = c.createGain()
    o.type = opts.type ?? 'sine'
    o.frequency.setValueAtTime(freq, t)
    if (opts.to) o.frequency.exponentialRampToValueAtTime(opts.to, t + dur)
    if (opts.detune) o.detune.value = opts.detune
    const peak = opts.gain ?? 0.2
    const a = opts.attack ?? 0.005
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(peak, t + a)
    if (opts.sustain) g.gain.setValueAtTime(peak, Math.max(t + a, t + dur - 0.8))
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    o.connect(g).connect(opts.bus ?? this.out)
    o.start(t)
    o.stop(t + dur + 0.05)
    this.track(o)
  }
  /** 鐘聲：基頻＋非整數泛音 */
  private bell(freq: number, t: number, dur = 2.2, gain = 0.12, bus?: AudioNode) {
    ;[1, 2.01, 2.76, 4.07, 5.43].forEach((m, i) => this.tone(freq * m, t, dur / (1 + i * 0.6), { gain: gain / (1 + i * 1.3), bus }))
  }
  private noise(t: number, dur: number, opts: { gain?: number; freq?: number; q?: number; type?: BiquadFilterType; sweepTo?: number; bus?: AudioNode } = {}) {
    const c = this.ctx!
    if (!this.noiseBuf) {
      const len = c.sampleRate * 4
      this.noiseBuf = c.createBuffer(1, len, c.sampleRate)
      const d = this.noiseBuf.getChannelData(0)
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1
    }
    const src = c.createBufferSource()
    src.buffer = this.noiseBuf
    src.loop = dur > 3.5
    const f = c.createBiquadFilter()
    f.type = opts.type ?? 'bandpass'
    f.frequency.setValueAtTime(opts.freq ?? 2000, t)
    if (opts.sweepTo) f.frequency.exponentialRampToValueAtTime(opts.sweepTo, t + dur)
    f.Q.value = opts.q ?? 1
    const g = c.createGain()
    g.gain.setValueAtTime(0.0001, t)
    g.gain.exponentialRampToValueAtTime(opts.gain ?? 0.2, t + Math.min(0.03, dur / 4))
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur)
    src.connect(f).connect(g).connect(opts.bus ?? this.out)
    src.start(t, Math.random() * 0.4)
    src.stop(t + dur + 0.05)
    this.track(src)
  }
  private track(n: AudioScheduledSourceNode) {
    this.nodes.add(n)
    n.onended = () => this.nodes.delete(n)
  }
  private chord(semis: number[], t: number, dur: number, gain = 0.06, type: OscillatorType = 'triangle') {
    semis.forEach((s) => {
      this.tone(N(s), t, dur, { type, gain, attack: 0.02 })
      this.tone(N(s), t, dur, { type: 'sine', gain: gain * 0.6, attack: 0.02, detune: 7 })
    })
  }
  private jingle(t: number, dur: number, gain = 0.06) {
    for (let x = 0; x < dur; x += 0.07 + Math.random() * 0.05) this.noise(t + x, 0.09, { gain, freq: 6500 + Math.random() * 2500, q: 6 })
  }

  play(cue: Cue) {
    if (!this.ready) return
    const t = this.ctx!.currentTime + 0.02
    const prev = this.lastCue.get(cue)
    if (prev !== undefined && t - prev < CUE_GAP[cue]) return
    this.lastCue.set(cue, t)
    const bus = this.ctx!.createGain()
    bus.gain.value = CUE_GAIN[cue]
    bus.connect(this.sfx)
    window.setTimeout(() => bus.disconnect(), 9000)
    this.out = bus
    try {
      this.cue(cue, t)
    } finally {
      this.out = this.sfx
    }
  }

  private cue(cue: Cue, t: number) {
    switch (cue) {
      case 'test':
        this.bell(N(12), t)
        this.bell(N(19), t + 0.25)
        break
      case 'transition':
        this.noise(t, 0.8, { gain: 0.14, freq: 400, sweepTo: 4000, q: 0.7 })
        this.bell(N(24), t + 0.35, 1.2, 0.07)
        break
      case 'bingo-roll':
        // 球體在玻璃內翻滾的喀啦聲＋上行低音
        for (let x = 0; x < 1.7; x += 0.045) this.noise(t + x, 0.05, { gain: 0.1 + 0.14 * (x / 1.7), freq: 1800 + Math.random() * 1600, q: 3 })
        this.tone(N(-12), t, 1.8, { type: 'triangle', gain: 0.1, to: N(0), sustain: true })
        break
      case 'bingo-reveal':
        this.chord([12, 16, 19, 24], t, 1.2, 0.05)
        this.bell(N(24), t, 1.6, 0.1)
        break
      case 'winner':
        ;[0, 4, 7, 12].forEach((s, i) => this.tone(N(s + 12), t + i * 0.12, 0.5, { type: 'sawtooth', gain: 0.04 }))
        this.chord([12, 16, 19, 24], t + 0.5, 2.6, 0.06)
        this.jingle(t + 0.4, 1.6, 0.04)
        break
      case 'decode':
        ;[19, 24, 28, 31].forEach((s, i) => this.bell(N(s), t + i * 0.09, 1.0, 0.07))
        break
      case 'tick':
        this.tone(N(29), t, 0.12, { type: 'triangle', gain: 0.16 })
        this.tone(N(41), t, 0.05, { type: 'sine', gain: 0.05 })
        break
      case 'right':
        this.tone(N(16), t, 0.25, { type: 'triangle', gain: 0.12 })
        this.tone(N(23), t + 0.14, 0.6, { type: 'triangle', gain: 0.12 })
        this.bell(N(28), t + 0.14, 1.2, 0.06)
        break
      case 'wrong':
        // 柔和下行兩音（不使用刺耳蜂鳴）
        this.tone(N(4), t, 0.25, { type: 'triangle', gain: 0.14 })
        this.tone(N(-2), t + 0.2, 0.55, { type: 'triangle', gain: 0.14 })
        this.tone(N(-14), t + 0.2, 0.55, { type: 'sine', gain: 0.1 })
        break
      case 'mystery':
        this.tone(N(-24), t, 3.2, { type: 'sine', gain: 0.18, attack: 0.6 })
        this.tone(N(-17), t + 0.4, 2.8, { type: 'triangle', gain: 0.05, attack: 0.8 })
        this.noise(t, 3, { gain: 0.03, freq: 600, q: 0.5, sweepTo: 300 })
        this.bell(N(19), t + 1.6, 2.5, 0.05)
        break
      case 'santa':
        this.jingle(t, 2.4, 0.1)
        ;[7, 7, 7, 7, 7, 7, 7, 10, 3, 5, 7].forEach((s, i) => this.bell(N(s + 12), t + 0.2 + i * 0.18, 0.7, 0.08))
        break
      case 'gift-open':
        this.noise(t, 0.7, { gain: 0.1, freq: 300, sweepTo: 6000, q: 0.8 })
        ;[24, 28, 31, 36].forEach((s, i) => this.bell(N(s), t + 0.45 + i * 0.07, 1.4, 0.06))
        this.jingle(t + 0.5, 1.2, 0.035)
        break
      case 'grand-prize':
        this.noise(t, 1.2, { gain: 0.12, freq: 200, sweepTo: 2000, q: 0.6, type: 'lowpass' })
        ;[0, 4, 7, 12, 16, 19, 24].forEach((s, i) => this.tone(N(s), t + i * 0.08, 0.6, { type: 'sawtooth', gain: 0.035 }))
        this.chord([0, 7, 12, 16, 19, 24], t + 0.7, 4.5, 0.05)
        ;[0.8, 1.5, 2.3].forEach((x) => this.noise(t + x, 1.2, { gain: 0.05, freq: 7000, q: 0.5, type: 'highpass' }))
        this.jingle(t + 0.8, 3, 0.04)
        break
      case 'drumroll':
        // 小鼓滾奏 4 秒漸強，最後一記重音（主持人隨後確認得主）
        for (let x = 0; x < 4; x += 0.055) this.noise(t + x, 0.07, { gain: 0.02 + 0.07 * (x / 4), freq: 1800, q: 0.9 })
        this.tone(N(-24), t, 4, { type: 'sine', gain: 0.06, attack: 2.5, sustain: true })
        this.noise(t + 4, 0.4, { gain: 0.12, freq: 1500, q: 0.6 })
        this.tone(N(-29), t + 4, 0.6, { type: 'sine', gain: 0.22, to: N(-36) })
        break
      case 'lottery':
        for (let i = 0; i < 16; i++) this.tone(N(19 + (i % 4) * 2), t + i * (0.06 + i * 0.012), 0.1, { type: 'triangle', gain: 0.13 })
        break
    }
  }

  /** 福袋 3-2-1 倒數：三聲木質提示音＋第四拍上行（offset 為已經過秒數） */
  countdown3(offset = 0) {
    if (!this.ready) return
    const t0 = this.ctx!.currentTime + 0.02 - offset
    const bus = this.ctx!.createGain()
    bus.gain.value = 0.65
    bus.connect(this.sfx)
    window.setTimeout(() => bus.disconnect(), 6000)
    ;[0, 1, 2].forEach((s) => {
      if (t0 + s < this.ctx!.currentTime) return
      this.tone(N(17), t0 + s, 0.16, { type: 'triangle', gain: 0.16, bus })
      this.tone(N(29), t0 + s, 0.08, { type: 'sine', gain: 0.06, bus })
    })
    if (t0 + 3 >= this.ctx!.currentTime) this.tone(N(24), t0 + 3, 0.5, { type: 'triangle', gain: 0.12, bus, to: N(31) })
  }

  /**
   * 20 秒開場配樂：逐步堆疊到高潮（Pad 漸強 → 雪橇鈴 → 豎琴與鐘 → 鼓點與上行 riser → 15s 全奏高潮 → 18.5s 收束）。
   * 從 offset 秒開始（晚開或重整時只排程尚未到的段落）。
   */
  playOpening(offset = 0) {
    if (!this.ready) return
    const c = this.ctx!
    const t0 = c.currentTime + 0.05 - offset
    const at = (s: number) => Math.max(c.currentTime + 0.01, t0 + s)
    const after = (s: number) => t0 + s >= c.currentTime
    const bus = c.createGain()
    bus.gain.value = 0.85
    bus.connect(this.sfx)
    window.setTimeout(() => bus.disconnect(), (24 - offset) * 1000)
    this.out = bus
    try {
      // 長 Pad：0→15s 漸強，15s 達高峰，20s 收束（整段只建立一次）
      if (offset < 14) {
        const pad = c.createGain()
        const lp = c.createBiquadFilter()
        lp.type = 'lowpass'
        lp.frequency.setValueAtTime(500, at(0))
        lp.frequency.exponentialRampToValueAtTime(3200, at(15))
        pad.gain.setValueAtTime(0.0001, at(0))
        pad.gain.exponentialRampToValueAtTime(0.5, at(3))
        pad.gain.linearRampToValueAtTime(1, at(15))
        pad.gain.setTargetAtTime(0.0001, at(18.6), 0.6)
        lp.connect(pad).connect(bus)
        const seq: [number, number[]][] = [[0, [-12, -5, 0, 4]], [7, [-7, 0, 4, 9]], [11.5, [-5, 2, 7, 11]], [15, [-12, 0, 7, 12, 16]]]
        seq.forEach(([s, ch], i) => {
          const end = i < seq.length - 1 ? seq[i + 1][0] + 1.2 : 20
          const from = Math.max(s, offset)
          if (end - from < 0.5) return
          ch.forEach((n) => {
            this.tone(N(n), at(from), end - from, { type: 'sawtooth', gain: 0.022, attack: 0.6, bus: lp, detune: -6, sustain: true })
            this.tone(N(n), at(from), end - from, { type: 'sawtooth', gain: 0.022, attack: 0.6, bus: lp, detune: 6, sustain: true })
          })
        })
      }
      // 0–3s：風鈴
      if (after(0)) for (let i = 0; i < 8; i++) this.bell(N(24 + [0, 4, 7, 11, 12, 7, 4, 2][i]), at(0.4 + i * 0.32), 1.6, 0.03)
      // 3–7s：雪橇鈴聲由遠而近再遠去
      if (after(3)) {
        for (let x = 0; x < 3.8; x += 0.08 + Math.random() * 0.04) {
          const k = Math.sin((x / 3.8) * Math.PI)
          this.noise(at(3 + x), 0.09, { gain: 0.02 + 0.08 * k, freq: 6500 + Math.random() * 2500, q: 6 })
        }
        this.noise(at(3), 3.8, { gain: 0.06, freq: 400, sweepTo: 5000, q: 0.6 })
      }
      // 7–11.5s：點燈，豎琴上行＋鐘聲，低音脈動開始
      if (after(7)) {
        for (let i = 0; i < 14; i++) this.tone(N(12 + [0, 2, 4, 7, 9][i % 5] + 12 * Math.floor(i / 5)), at(7.2 + i * 0.08), 1.4, { type: 'triangle', gain: 0.045 })
        this.bell(N(12), at(8.6), 2.6, 0.09)
        this.bell(N(19), at(9.6), 2.6, 0.07)
        this.bell(N(24), at(10.6), 2.6, 0.06)
        for (let i = 0; i < 8; i++) this.tone(N(-24), at(7.6 + i * 0.5), 0.4, { type: 'sine', gain: 0.07 })
      }
      // 11.5–15s：禮物光柱鼓點（三聲重拍）＋加速脈動＋上行 riser
      if (after(11.5)) {
        ;[12.1, 12.85, 13.6].forEach((x) => {
          this.tone(N(-24), at(x), 0.5, { type: 'sine', gain: 0.28, to: N(-33) })
          this.noise(at(x), 0.25, { gain: 0.07, freq: 1400, q: 0.8 })
          this.bell(N(28), at(x + 0.02), 1.0, 0.035)
        })
        for (let i = 0; i < 12; i++) this.tone(N(-12), at(11.6 + i * 0.25), 0.18, { type: 'triangle', gain: 0.03 + i * 0.004 })
        this.noise(at(13.4), 1.6, { gain: 0.07, freq: 300, sweepTo: 8000, q: 1.2 })
        this.tone(N(-12), at(13.4), 1.6, { type: 'sawtooth', gain: 0.02, to: N(12), attack: 0.4 })
      }
      // 15–18.5s：高潮——定音鼓＋銅管和弦＋鈸聲＋鐘
      if (after(15)) {
        this.tone(N(-29), at(15), 1.2, { type: 'sine', gain: 0.32, to: N(-36) })
        this.noise(at(15), 2.2, { gain: 0.07, freq: 6000, q: 0.4, type: 'highpass' })
        ;[0, 4, 7, 12, 16].forEach((s, i) => this.tone(N(s + 12), at(15 + i * 0.09), 0.7, { type: 'sawtooth', gain: 0.03 }))
        this.chord([0, 7, 12, 16, 19, 24], at(15.4), 4.4, 0.045)
        this.jingle(at(15.5), 2.6, 0.035)
        this.bell(N(24), at(16), 3, 0.08)
        this.bell(N(31), at(16.9), 2.6, 0.05)
      }
      // 18.5–20s：收束——單一鐘聲與鐘琴尾音
      if (after(18.5)) {
        this.bell(N(19), at(18.6), 2.4, 0.06)
        ;[24, 28, 31, 36].forEach((s, i) => this.bell(N(s), at(18.8 + i * 0.12), 1.4, 0.03))
      }
    } finally {
      this.out = this.sfx
    }
  }

  startBgm(name: BgmName, mode: 'synth' | 'off' | 'file') {
    const key = `${name}:${mode}`
    if (this.bgmName === key) return
    this.stopBgm(1.2)
    this.bgmName = key
    if (mode === 'off' || !this.ctx) return
    if (mode === 'file') {
      const a = new Audio(`assets/audio/${name}.mp3`)
      a.loop = true
      a.volume = this.muted ? 0 : Math.min(1, this.volume * 0.5)
      a.onerror = () => {
        if (this.bgmName === key) {
          this.bgmName = null
          this.startBgm(name, 'synth')
        }
      }
      a.play().catch(() => a.onerror?.(new Event('error')))
      this.fileAudio = a
      this.bgmStop = () => {
        a.pause()
        this.fileAudio = null
      }
      return
    }
    // 原創環境音（溫暖柔和）：低通濾波的電鋼琴式七和弦＋柔和低音＋偶發鐘琴；閉幕更慢、更明亮
    const c = this.ctx
    const bus = c.createGain()
    const warm = c.createBiquadFilter()
    warm.type = 'lowpass'
    warm.frequency.value = name === 'closing' ? 2600 : 1900
    warm.Q.value = 0.4
    bus.gain.setValueAtTime(0.0001, c.currentTime)
    bus.gain.exponentialRampToValueAtTime(name === 'closing' ? 0.5 : 0.35, c.currentTime + 2)
    warm.connect(bus).connect(this.bgmBus)
    const prog =
      name === 'closing'
        ? [[0, 4, 7, 11], [-3, 0, 4, 7], [-7, -3, 0, 4], [-5, -1, 2, 7]]
        : [[2, 5, 9, 12], [-5, -1, 2, 5], [0, 4, 7, 11], [-3, 0, 4, 7]]
    const penta = [12, 14, 16, 19, 21, 24, 26, 28]
    const barSec = name === 'closing' ? 4.8 : 4
    let bar = 0
    const schedule = () => {
      if (!this.ctx) return
      const t = this.ctx.currentTime + 0.1
      const ch = prog[bar % prog.length]
      // 電鋼琴式和弦：正弦＋輕微泛音，緩起音、長釋放
      ch.forEach((s, i) => {
        this.tone(N(s), t + i * 0.03, barSec * 0.95, { type: 'sine', gain: 0.03, attack: 0.04, bus: warm, sustain: true })
        this.tone(N(s + 12), t + i * 0.03, barSec * 0.5, { type: 'sine', gain: 0.008, attack: 0.02, bus: warm })
      })
      // 柔和低音：根音＋五度
      this.tone(N(ch[0] - 24), t, barSec * 0.45, { type: 'triangle', gain: 0.05, attack: 0.05, bus: warm })
      this.tone(N(ch[0] - 17), t + barSec / 2, barSec * 0.45, { type: 'triangle', gain: 0.04, attack: 0.05, bus: warm })
      for (let i = 0; i < 2; i++) if (Math.random() < 0.7) this.bell(N(penta[(Math.random() * penta.length) | 0]), t + 0.8 + i * (barSec / 2) + Math.random() * 0.4, 2.2, 0.025, warm)
      bar++
    }
    schedule()
    this.bgmTimer = window.setInterval(schedule, barSec * 1000)
    this.bgmStop = () => {
      window.clearInterval(this.bgmTimer)
      const now = c.currentTime
      bus.gain.cancelScheduledValues(now)
      bus.gain.setValueAtTime(bus.gain.value, now)
      bus.gain.exponentialRampToValueAtTime(0.0001, now + 1.2)
      setTimeout(() => bus.disconnect(), 1500)
    }
  }

  stopBgm(_fade = 1.2) {
    this.bgmStop?.()
    this.bgmStop = null
    this.bgmName = null
  }
}
