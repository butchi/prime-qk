export type CardPatternNode =
  | { kind: 'card'; ranks: string[]; literal: boolean }
  | { kind: 'sequence'; nodes: CardPatternNode[] }
  | { kind: 'choice'; nodes: CardPatternNode[] }
  | { kind: 'repeat'; node: CardPatternNode; min: number; max: number }
  | { kind: 'shuffle'; ranks: string[] }

export interface ParsedCardPattern {
  root: CardPatternNode
  anchoredStart: boolean
  anchoredEnd: boolean
}

export interface CardPatternMatcher {
  test(value: string): boolean
}

const cardSymbols = 'A23456789TJQK'

export function readCardQuantifier(pattern: string, index: number): { min: number; max: number; length: number } | undefined {
  const token = pattern[index]
  if (token === '?') return { min: 0, max: 1, length: 1 }
  if (token === '*') return { min: 0, max: 4, length: 1 }
  if (token === '+') return { min: 1, max: 4, length: 1 }
  if (token !== '{') return undefined

  const match = /^\{(\d+)(?:,(\d+))?\}/.exec(pattern.slice(index))
  if (!match) throw new Error('繰り返し回数は {n} または {n,m} で指定してください。{n,} は使用できません。')
  const min = Number(match[1])
  const max = match[2] === undefined ? min : Number(match[2])
  if (min > max || max > 52) throw new Error('繰り返し回数は0〜52で、最小回数を最大回数以下にしてください。')
  return { min, max, length: match[0].length }
}

export function parseCardPattern(pattern: string): ParsedCardPattern {
  const anchoredStart = pattern.startsWith('^')
  const anchoredEnd = pattern.endsWith('$')
  const text = pattern.slice(anchoredStart ? 1 : 0, anchoredEnd ? -1 : undefined)
  let index = 0

  function choice(): CardPatternNode {
    const nodes = [sequence()]
    while (text[index] === '|') {
      index++
      nodes.push(sequence())
    }
    return nodes.length === 1 ? nodes[0]! : { kind: 'choice', nodes }
  }

  function readClass(): CardPatternNode {
    const ranks: string[] = []
    while (index < text.length && text[index] !== ']') {
      const first = text[index++]!
      if (text[index] === '-') {
        index++
        const last = text[index++]!
        if (!/^[2-9]$/.test(first) || !/^[2-9]$/.test(last) || Number(first) >= Number(last)) {
          throw new Error('文字クラスの範囲は [2-9] の形式だけ使用できます。')
        }
        for (let rank = Number(first); rank <= Number(last); rank++) ranks.push(String(rank))
      } else {
        if (!isCardSymbol(first)) throw new Error('文字クラスには A・2〜9・T・J・Q・K を指定してください。')
        ranks.push(normalizeCardSymbol(first))
      }
    }
    if (text[index] !== ']') throw new Error('文字クラスの ] がありません。')
    if (!ranks.length) throw new Error('文字クラスにはカード記号を指定してください。')
    index++
    return { kind: 'card', ranks: [...new Set(ranks)], literal: false }
  }

  function shuffle(node: CardPatternNode): CardPatternNode {
    const ranks: string[] = []
    function collect(current: CardPatternNode): void {
      if (current.kind === 'card' && current.literal) {
        ranks.push(current.ranks[0]!)
        return
      }
      if (current.kind === 'sequence') {
        for (const child of current.nodes) collect(child)
        return
      }
      throw new Error('シャッフル対象の括弧内にはカード記号だけを指定してください。')
    }
    collect(node)
    if (!ranks.length) throw new Error('シャッフル対象にはカード記号を指定してください。')
    if (ranks.length > 52) throw new Error('シャッフル対象は52枚以内にしてください。')
    return { kind: 'shuffle', ranks }
  }

  function sequence(): CardPatternNode {
    const nodes: CardPatternNode[] = []
    while (index < text.length && text[index] !== ')' && text[index] !== '|') {
      let node: CardPatternNode
      const token = text[index++]!
      if (token === '(') {
        node = choice()
        if (text[index] !== ')') throw new Error('括弧の対応が不正です。')
        index++
        if (text[index] === '~') {
          index++
          node = shuffle(node)
        }
      } else if (token === '[') {
        node = readClass()
      } else if (token === '.') {
        node = { kind: 'card', ranks: [...cardSymbols], literal: false }
      } else if (isCardSymbol(token)) {
        node = { kind: 'card', ranks: [normalizeCardSymbol(token)], literal: true }
      } else if (token === '~') {
        throw new Error('~ はカード記号だけで構成した括弧グループの直後に指定してください。')
      } else {
        throw new Error('カード記号、., (), |, ^, $, ?, *, +, {n}, {n,m} と文字クラスを使用できます。シャッフルは (A37)~ の形式です。')
      }

      const quantifier = readCardQuantifier(text, index)
      if (quantifier) {
        index += quantifier.length
        node = { kind: 'repeat', node, min: quantifier.min, max: quantifier.max }
      }
      nodes.push(node)
    }
    return { kind: 'sequence', nodes }
  }

  const root = choice()
  if (index !== text.length) throw new Error('括弧または選択記号の位置が不正です。')
  return { root, anchoredStart, anchoredEnd }
}

function isCardSymbol(token: string): boolean {
  return /^[1A2-9TJQK]$/.test(token)
}

function normalizeCardSymbol(token: string): string {
  return token === '1' ? 'A' : token
}

export function createCardPatternMatcher(pattern: ParsedCardPattern): CardPatternMatcher {
  return {
    test(value: string): boolean {
      const cache = new Map<CardPatternNode, Map<number, Set<number>>>()

      function match(node: CardPatternNode, start: number): Set<number> {
        let positions = cache.get(node)
        if (!positions) {
          positions = new Map()
          cache.set(node, positions)
        }
        const cached = positions.get(start)
        if (cached) return cached

        const ends = new Set<number>()
        positions.set(start, ends)
        if (node.kind === 'card') {
          if (node.ranks.includes(value[start]!)) ends.add(start + 1)
        } else if (node.kind === 'shuffle') {
          const part = value.slice(start, start + node.ranks.length)
          if (part.length === node.ranks.length) {
            const counts = new Map<string, number>()
            for (const rank of node.ranks) counts.set(rank, (counts.get(rank) ?? 0) + 1)
            for (const rank of part) {
              const count = counts.get(rank) ?? 0
              if (!count) break
              counts.set(rank, count - 1)
            }
            if ([...counts.values()].every(count => count === 0)) ends.add(start + node.ranks.length)
          }
        } else if (node.kind === 'choice') {
          for (const child of node.nodes) {
            for (const end of match(child, start)) ends.add(end)
          }
        } else if (node.kind === 'sequence') {
          let current = new Set([start])
          for (const child of node.nodes) {
            const next = new Set<number>()
            for (const position of current) {
              for (const end of match(child, position)) next.add(end)
            }
            current = next
            if (!current.size) break
          }
          for (const end of current) ends.add(end)
        } else {
          let current = new Set([start])
          if (node.min === 0) ends.add(start)
          for (let count = 1; count <= node.max; count++) {
            const next = new Set<number>()
            for (const position of current) {
              for (const end of match(node.node, position)) next.add(end)
            }
            current = next
            if (count >= node.min) {
              for (const end of current) ends.add(end)
            }
            if (!current.size) break
          }
        }
        return ends
      }

      const starts = pattern.anchoredStart
        ? [0]
        : Array.from({ length: value.length + 1 }, (_, index) => index)
      for (const start of starts) {
        const ends = match(pattern.root, start)
        if (pattern.anchoredEnd ? ends.has(value.length) : ends.size > 0) return true
      }
      return false
    },
  }
}
