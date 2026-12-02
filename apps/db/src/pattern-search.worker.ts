import { searchCardPattern } from './pattern-search'
import type { SearchResultLimit } from './permutations'

self.onmessage = (event: MessageEvent<{
  pattern: string
  omitInferiorPermutations: boolean
  maxResults: SearchResultLimit
}>) => {
  try {
    const state = searchCardPattern(
      event.data.pattern,
      state => self.postMessage({ state, done: false }),
      5000,
      event.data.omitInferiorPermutations,
      event.data.maxResults,
    )
    self.postMessage({ state, done: true })
  } catch (cause) {
    self.postMessage({ error: cause instanceof Error ? cause.message : '正規表現の探索でエラーが発生しました。' })
  }
}
