import { parseCards } from './card-input'
import { parseCardPattern } from './card-pattern'
import type { PermutationMatch, PermutationSearch } from './permutations'
import { validateSearchResultLimit } from './permutations'
import type { SearchResultLimit } from './permutations'
import type { CardPatternNode } from './card-pattern'
import { checkPrimality } from './primality'

export function searchCardPattern(
  pattern: string,
  progress: (state: PermutationSearch) => void = () => {},
  maxMilliseconds = 5000,
  omitInferiorPermutations = false,
  maxResults: SearchResultLimit = 100,
): PermutationSearch {
  if (!pattern) throw new Error('正規表現を入力してください。')
  if (pattern.length > 200) throw new Error('正規表現は200文字以内にしてください。')
  validateSearchResultLimit(maxResults)
  const root = parseCardPattern(pattern).root
  const started = performance.now()
  const found = new Map<string, PermutationMatch>()
  const seen = new Set<string>()
  let checked = 0
  let reason: PermutationSearch['reason'] = 'complete'
  const snapshot = (): PermutationSearch => {
    const bestResultValueByCards = new Map<string, string>()
    for (const item of found.values()) {
      for (const ranks of item.representations) {
        const key = [...ranks].sort((a, b) => a - b).join(',')
        const bestValue = bestResultValueByCards.get(key)
        if (bestValue === undefined || BigInt(item.value) > BigInt(bestValue)) {
          bestResultValueByCards.set(key, item.value)
        }
      }
    }
    const matches = [...found.values()].flatMap(item => {
      const representations = omitInferiorPermutations
        ? item.representations.filter(ranks =>
          bestResultValueByCards.get([...ranks].sort((a, b) => a - b).join(',')) === item.value)
        : item.representations
      return representations.length ? [{ ...item, representations }] : []
    })
    return {
      matches: matches.sort((a, b) => BigInt(a.value) > BigInt(b.value) ? -1 : 1).slice(0, maxResults),
      checked,
      reason,
    }
  }

  function* expandShuffle(ranks: string[], prefix: string): Generator<string> {
    if (prefix.length + ranks.length > 52) return
    const remaining = new Map<string, number>()
    const prefixCounts = new Map<string, number>()
    for (const rank of ranks) remaining.set(rank, (remaining.get(rank) ?? 0) + 1)
    for (const rank of prefix) prefixCounts.set(rank, (prefixCounts.get(rank) ?? 0) + 1)
    const order = [...remaining.keys()]

    function* visit(partial: string): Generator<string> {
      if (reason !== 'complete') return
      if (performance.now() - started >= maxMilliseconds) {
        reason = 'timeout'
        return
      }
      if (partial.length === ranks.length) {
        yield prefix + partial
        return
      }
      for (const rank of order) {
        const available = remaining.get(rank)!
        const used = (prefixCounts.get(rank) ?? 0) + [...partial].filter(card => card === rank).length
        if (!available || used >= 4) continue
        remaining.set(rank, available - 1)
        yield* visit(partial + rank)
        remaining.set(rank, available)
      }
    }

    yield* visit('')
  }

  function* expand(node: CardPatternNode, prefix: string): Generator<string> {
    if (reason !== 'complete') return
    if (performance.now() - started >= maxMilliseconds) {
      reason = 'timeout'
      return
    }
    if (node.kind === 'card') {
      if (prefix.length >= 52) return
      for (const rank of node.ranks) {
        if ([...prefix].filter(card => card === rank).length < 4) yield prefix + rank
      }
    } else if (node.kind === 'shuffle') {
      yield* expandShuffle(node.ranks, prefix)
    } else if (node.kind === 'choice') {
      for (const child of node.nodes) yield* expand(child, prefix)
    } else if (node.kind === 'sequence') {
      yield* expandSequence(node.nodes, 0, prefix)
    } else {
      yield* expandRepeat(node.node, node.min, node.max, 0, prefix)
    }
  }

  function* expandSequence(nodes: CardPatternNode[], index: number, prefix: string): Generator<string> {
    if (index === nodes.length) {
      yield prefix
      return
    }
    for (const next of expand(nodes[index]!, prefix)) yield* expandSequence(nodes, index + 1, next)
  }

  function* expandRepeat(node: CardPatternNode, min: number, max: number, count: number, prefix: string): Generator<string> {
    if (count >= min) yield prefix
    if (count < max) {
      for (const next of expand(node, prefix)) yield* expandRepeat(node, min, max, count + 1, next)
    }
  }

  for (const cards of expand(root, '')) {
    if (!cards || seen.has(cards)) continue
    seen.add(cards)
    const ranks = [...cards].map(card => parseCards(card)[0]!)
    const value = ranks.join('')
    checked++
    const existing = found.get(value)
    if (existing) {
      existing.representations.push(ranks)
    } else {
      const result = checkPrimality(BigInt(value))
      if (result.kind !== 'prime' && result.kind !== 'probable-prime') continue
      found.set(value, { value, representations: [ranks], result })
    }
    if (found.size > maxResults) reason = 'limit'
    if (checked % 100 === 0 || reason !== 'complete') progress(snapshot())
    if (reason !== 'complete') break
  }
  return snapshot()
}
