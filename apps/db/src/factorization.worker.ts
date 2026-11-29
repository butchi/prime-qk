import { factorizeChunk, type FactorizationState } from './factorization'

self.onmessage = (event: MessageEvent<{ value: string; state: FactorizationState }>) => {
  try {
    const state = factorizeChunk(BigInt(event.data.value), event.data.state)
    self.postMessage({ state })
  } catch (cause) {
    self.postMessage({ error: cause instanceof Error ? cause.message : '素因数分解でエラーが発生しました。' })
  }
}
