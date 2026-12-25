import { applyCommand } from '@/core/reducer'
import { EVENT_DATA, secureRandomInt } from '@/core/runtime'
import { createInitialState } from '@/core/state'
import type { ApplyContext, CommandInput, EventData, EventState, GameKey } from '@/core/types'

let seq = 0
export class Harness {
  state: EventState
  now = 1_000_000
  randomInt: (n: number) => number = secureRandomInt
  constructor(
    mode: 'live' | 'rehearsal' = 'rehearsal',
    readonly data: EventData = EVENT_DATA,
  ) {
    this.state = createInitialState(mode, 'test-session', this.now, data)
  }
  ctx(): ApplyContext {
    return { now: this.now, randomInt: this.randomInt, newId: (p) => `${p}-${++seq}`, data: this.data }
  }
  // ---- Gate 2.1：名冊與計分 ----
  /** 新增名冊並回傳 participantId */
  roster(...names: string[]): string[] {
    return names.map((n) => {
      this.ok({ type: 'ROSTER_ADD', name: n })
      return this.state.roster.at(-1)!.participantId
    })
  }
  pid(name: string): string {
    const p = this.state.roster.find((x) => x.name === name && !x.removed)
    if (!p) throw new Error(`名冊沒有 ${name}`)
    return p.participantId
  }
  /** 出題（若不是目前題目）後判定 */
  judge(game: GameKey, qid: string, name: string, correct: boolean, id?: string) {
    if (this.state.qa[game].currentId !== qid) this.ok({ type: 'QA_SELECT', game, questionId: qid })
    return this.ok({ type: 'QA_JUDGE', game, correct, participantId: this.pid(name) }, id)
  }
  settle(game: GameKey) {
    this.ok({ type: 'CONTEST_SETTLE', game })
    return this.state.contest[game].settlements.at(-1)!
  }
  confirm(game: GameKey) {
    const st = this.state.contest[game].settlements.find((x) => x.status === 'pending')!
    return this.ok({ type: 'CONTEST_CONFIRM', game, settlementId: st.settlementId })
  }
  /** 成功時更新 state 並回傳；失敗回傳錯誤字串 */
  try(cmd: CommandInput, id = `c-${++seq}`): string | null {
    const r = applyCommand(this.state, { ...cmd, id } as never, this.ctx())
    if (!r.ok) return r.error
    this.state = r.state
    return null
  }
  ok(cmd: CommandInput, id?: string) {
    const err = this.try(cmd, id)
    if (err) throw new Error(`預期成功卻失敗：${cmd.type} → ${err}`)
    return this.state
  }
  fail(cmd: CommandInput): string {
    const err = this.try(cmd)
    if (!err) throw new Error(`預期失敗卻成功：${cmd.type}`)
    return err
  }
  goto(scene: EventState['scene']) {
    return this.ok({ type: 'SCENE_GOTO', scene })
  }
  /** 抽一球並揭曉 */
  draw(): number {
    this.ok({ type: 'BINGO_DRAW' })
    const p = this.state.bingo.pending!
    this.ok({ type: 'BINGO_REVEAL', drawId: p.drawId })
    return p.number
  }
  /** 依序強制抽出指定號碼（測試用 rng） */
  drawSpecific(n: number) {
    const used = new Set(this.state.bingo.drawn.map((d) => d.number))
    const remaining: number[] = []
    for (let i = 1; i <= 50; i++) if (!used.has(i)) remaining.push(i)
    const idx = remaining.indexOf(n)
    if (idx < 0) throw new Error(`${n} 已抽過`)
    const prev = this.randomInt
    this.randomInt = () => idx
    try {
      this.draw()
    } finally {
      this.randomInt = prev
    }
  }
}

export const card = (id: string) => EVENT_DATA.cardSet.cards.find((c) => c.cardId === id)!
