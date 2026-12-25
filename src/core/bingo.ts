import type { BingoCard, LineId } from './types'

export const LINE_IDS: LineId[] = ['R1', 'R2', 'R3', 'R4', 'R5', 'C1', 'C2', 'C3', 'C4', 'C5', 'D1', 'D2']

/** 依線 ID 取出 5 個格子座標 [row, col] */
export function lineCells(line: LineId): [number, number][] {
  const k = Number(line.slice(1)) - 1
  const idx = [0, 1, 2, 3, 4]
  switch (line[0]) {
    case 'R':
      return idx.map((c) => [k, c])
    case 'C':
      return idx.map((r) => [r, k])
    default:
      return line === 'D1' ? idx.map((i) => [i, i]) : idx.map((i) => [i, 4 - i])
  }
}

export function lineNumbers(card: BingoCard, line: LineId): number[] {
  return lineCells(line).map(([r, c]) => card.grid[r][c])
}

/** 只用「已公布」號碼求成立的線；絕不傳入 pending 號碼。 */
export function completedLines(card: BingoCard, published: Iterable<number>): LineId[] {
  const set = published instanceof Set ? (published as Set<number>) : new Set(published)
  return LINE_IDS.filter((l) => lineNumbers(card, l).every((n) => set.has(n)))
}

export function lineLabel(line: LineId): string {
  const k = line.slice(1)
  if (line[0] === 'R') return `第 ${k} 橫列`
  if (line[0] === 'C') return `第 ${k} 直行`
  return line === 'D1' ? '左上→右下斜線' : '右上→左下斜線'
}

export function normalizeCardId(input: string): string {
  const digits = input.replace(/\D/g, '')
  return digits ? digits.padStart(2, '0').slice(-2) : ''
}
