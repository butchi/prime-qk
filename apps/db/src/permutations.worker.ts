import { searchPermutations } from './permutations'
import type { SearchResultLimit } from './permutations'

self.onmessage = (event: MessageEvent<{ ranks: number[]; pattern: string; maxResults: SearchResultLimit }>) => {
  try {
    const state = searchPermutations(
      event.data.ranks,
      state => self.postMessage({ state, done: false }),
      5000,
      event.data.pattern,
      event.data.maxResults,
    )
    self.postMessage({ state, done: true })
  } catch (cause) {
    self.postMessage({ error: cause instanceof Error ? cause.message : '並べ替え探索でエラーが発生しました。' })
  }
}
