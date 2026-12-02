<script setup lang="ts">
import { ref, computed, onMounted, onUnmounted } from 'vue'
import { catalogEntries, formatCards, catalogScopeDescription } from '@prime-qk/catalog'
import { enumerateCardSplits, isCardPattern, parseCheckerInput, readCheckerUrl } from './card-input'
import type { PrimalityResult } from './primality'
import type { FactorizationState } from './factorization'
import PermutationResults from './PermutationResults.vue'
import PatternResults from './PatternResults.vue'

const input = ref('')
const cards = ref<number[]>([])
const value = ref('')
const result = ref<PrimalityResult | null>(null)
const factorization = ref<FactorizationState | null>(null)
const factoring = ref(false)
const factorizationError = ref('')
const pattern = ref('')
const patternSearchId = ref(0)
const error = ref('')
const running = ref(false)
// 整数として判定したとき、同じ数字並びになるカード分割候補を提示する
const cardSplits = computed(() =>
  result.value && !cards.value.length ? enumerateCardSplits(value.value) : { splits: [], truncated: false })
let worker: Worker | undefined
let factorizationWorker: Worker | undefined
let timeout: ReturnType<typeof setTimeout> | undefined

function stop() {
  worker?.terminate()
  worker = undefined
  factorizationWorker?.terminate()
  factorizationWorker = undefined
  clearTimeout(timeout)
  running.value = false
  factoring.value = false
}

function check(updateUrl = true, format?: 'integer' | 'cards') {
  stop()
  error.value = ''
  result.value = null
  factorization.value = null
  factorizationError.value = ''
  cards.value = []
  pattern.value = ''
  try {
    if (format === undefined && isCardPattern(input.value)) {
      if (updateUrl) window.history.pushState(null, '', `/?${new URLSearchParams({ q: input.value })}`)
      pattern.value = input.value.trim()
      patternSearchId.value++
      return
    }
    const { ranks, value: parsed } = parseCheckerInput(input.value, format)
    cards.value = ranks
    value.value = String(parsed)
    if (updateUrl) {
      const params = new URLSearchParams({ q: input.value })
      window.history.pushState(null, '', `/?${params}`)
    }
    running.value = true
    timeout = setTimeout(() => {
      stop()
      error.value = '判定未完了：計算時間が5秒を超えたため打ち切りました。'
    }, 5000)
    worker = new Worker(new URL('./primality.worker.ts', import.meta.url), { type: 'module' })
    worker.onmessage = (event: MessageEvent<{ value: string; result: PrimalityResult } | { error: string }>) => {
      stop()
      if ('error' in event.data) error.value = event.data.error
      else {
        value.value = event.data.value
        result.value = event.data.result
      }
    }
    worker.onerror = event => {
      event.preventDefault()
      stop()
      error.value = '判定処理を実行できませんでした。再度お試しください。'
    }
    worker.onmessageerror = () => {
      stop()
      error.value = '判定結果を読み取れませんでした。再度お試しください。'
    }
    worker.postMessage(value.value)
  } catch (cause) {
    stop()
    error.value = cause instanceof Error ? cause.message : '判定を開始できませんでした。'
  }
}

function startFactorization() {
  if (factoring.value || result.value?.kind !== 'composite') return
  const state = factorization.value ?? {
    factors: [],
    pending: [value.value],
    attempts: 0,
  }
  factorizationError.value = ''
  factoring.value = true
  try {
    factorizationWorker = new Worker(new URL('./factorization.worker.ts', import.meta.url), { type: 'module' })
    factorizationWorker.onmessage = (event: MessageEvent<{ state: FactorizationState } | { error: string }>) => {
      factorizationWorker?.terminate()
      factorizationWorker = undefined
      factoring.value = false
      if ('error' in event.data) factorizationError.value = event.data.error
      else factorization.value = event.data.state
    }
    factorizationWorker.onerror = event => {
      event.preventDefault()
      factorizationWorker?.terminate()
      factorizationWorker = undefined
      factoring.value = false
      factorizationError.value = '素因数分解を実行できませんでした。再度お試しください。'
    }
    factorizationWorker.onmessageerror = () => {
      factorizationWorker?.terminate()
      factorizationWorker = undefined
      factoring.value = false
      factorizationError.value = '素因数分解の結果を読み取れませんでした。再度お試しください。'
    }
    factorizationWorker.postMessage({ value: value.value, state })
  } catch (cause) {
    factorizationWorker?.terminate()
    factorizationWorker = undefined
    factoring.value = false
    factorizationError.value = cause instanceof Error ? cause.message : '素因数分解を開始できませんでした。'
  }
}

function restore() {
  stop()
  error.value = ''
  result.value = null
  pattern.value = ''
  let state: ReturnType<typeof readCheckerUrl>
  try {
    state = readCheckerUrl(new URLSearchParams(window.location.search))
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : 'URLの判定条件が不正です。'
    return
  }
  input.value = state.input
  if (state.shouldCheck) check(false)
}

function cancel() {
  stop()
  error.value = '判定未完了：計算を中止しました。'
}

onMounted(() => {
  restore()
  window.addEventListener('popstate', restore)
})
onUnmounted(() => {
  stop()
  window.removeEventListener('popstate', restore)
})
</script>

<template>
  <main class="checker">
    <header>
      <h1><a class="site-title" href="/">QKサーチ</a></h1>
      <p class="tagline">素数大富豪の数を検索・判定</p>
    </header>
    <div class="checker-input">
      <form @submit.prevent="check()">
        <label>
          <span class="visually-hidden">判定する数・カード列・正規表現</span>
          <input v-model="input" type="text" placeholder="数・カード列・正規表現（例：1213、QK、^(A37)~$）" aria-describedby="input-help" />
        </label>
        <div class="actions">
          <button type="submit">判定する</button>
          <button v-if="running" type="button" class="secondary" @click="cancel">中止</button>
        </div>
        <nav aria-label="検索"><a href="/numbers">数の一覧・検索へ</a></nav>
        <details class="help">
          <summary>使い方</summary>
          <p id="input-help">数字だけなら整数、QK・A23・12-13などはカード列として判定します。^[2468]J$ や ^(A37)~$ のような正規表現はカード列を生成して検索します。手札や場に対する合法手は判定しません。</p>
          <p>整数は半角数字で最大200桁（先頭ゼロを含む、符号・前後の空白は除く）。先頭の +・- は使用できます。小数・指数表記は使用できません。1213や13はカードに分割しませんが、判定結果からカード分割候補を選んで判定し直せます。</p>
          <p>カード列はQK・A23 または 12-13・1-2-3。A=1、T=10、J=11、Q=12、K=13（小文字も可）。数字のみの複数枚はハイフンで区切ります。ジョーカーなし・各ランク4枚まで、最大52枚。スート・空白区切りは対象外です。</p>
          <p>正規表現は200文字以内で、A・1・2〜9・T・J・Q・K、任意のカード1枚を表す .、[TJQK]、[2-9]、()、|、?、*、+、{n}、{n,m}、^、$ を使用できます。(A37)~ はA・3・7の並べ替えを表し、素数の例として317・173・137を検索できます。シャッフル対象にはカード記号だけを指定してください。大文字で入力し、*は0〜4回、+は1〜4回、{n}・{n,m}は0〜52回の範囲で繰り返します。{n,}は使用できません。^・$を省略しても式全体から生成した列だけを検索し、並べ替えません。検索結果では、同じカード構成の素数・素数候補のうち、数値が最大の並びだけを表示する設定も選べます。各ランク4枚まで、最大52枚・5秒です。検索結果の表示上限は100・1,000・10,000件から選べます。</p>
        </details>
      </form>
      <p v-if="running" role="status">計算中です（最大5秒）…</p>
      <p v-if="error" role="alert" class="error">{{ error }}</p>
    </div>
    <PatternResults v-if="pattern" :key="patternSearchId" :pattern="pattern" />
    <section v-if="result" aria-labelledby="result-heading" aria-live="polite">
      <h2 id="result-heading">判定結果</h2>
      <p class="checked-number">{{ value }}</p>
      <p v-if="cards.length">{{ formatCards(cards) }}（{{ cards.length }}枚{{ value.length }}桁）</p>
      <h3 v-if="result.kind === 'prime'">素数です</h3>
      <h3 v-else-if="result.kind === 'composite'">合成数です</h3>
      <h3 v-else-if="result.kind === 'neither'">素数でも合成数でもありません</h3>
      <h3 v-else>素数候補です</h3>
      <p v-if="result.kind === 'probable-prime'">Miller–Rabin検査を通りましたが、素数であることは証明していません。</p>
      <p v-if="result.kind === 'composite' && result.divisor">約数：{{ result.divisor }}</p>
      <div v-if="result.kind === 'composite'" class="factorization">
        <button v-if="factoring || !factorization || factorization.pending.length" type="button" :disabled="factoring" @click="startFactorization">
          {{ factoring ? '素因数分解中…' : factorization ? 'さらに5分間探索' : '素因数分解' }}
        </button>
        <p v-if="factoring" role="status">Web Workerで探索中です（最大5分）。この画面を離れてもサーバーには送信されません。</p>
        <p v-if="factorizationError" role="alert" class="error">{{ factorizationError }}</p>
        <template v-if="factorization">
          <p v-if="factorization.factors.length">
            {{ factorization.factors.map(factor => `${factor.value}${factor.exponent > 1 ? `^${factor.exponent}` : ''}`).join(' × ') }}
          </p>
          <p v-if="factorization.factors.some(factor => factor.kind === 'probable-prime')" class="help">
            64ビット以上の因子は素数候補であり、素数とは証明されていません。
          </p>
          <p v-if="factorization.pending.length" role="status">
            5分で分解できなかった数：{{ factorization.pending.join('、') }}。続行すると、これらの数の探索を続けます。
          </p>
          <p v-else role="status">分解完了。各因子の積は入力値と一致します。</p>
        </template>
      </div>
      <p v-if="result.kind === 'neither'">素数・合成数は、ここでは2以上の正の整数を対象にしています。</p>
      <details v-if="result.kind !== 'neither'" class="help">
        <summary>判定情報</summary>
        <p v-if="result.kind === 'probable-prime'">固定底：{{ result.bases.join(', ') }}。ランダムな底を用いた検査ではないため、誤判定確率の数値は付けていません。</p>
        <p v-else-if="result.kind === 'prime' && result.method === 'trial-division'">試し割りによる判定です。</p>
        <p v-else-if="result.kind === 'prime'">2^64未満で保証された7底のMiller–Rabinによる判定です。</p>
        <p v-else>小さい約数、またはMiller–Rabin検査の不合格により合成数と判定しました。</p>
      </details>
      <p v-if="catalogEntries.some(entry => entry.value === value)"><a :href="`/numbers/${value}`">この数のカード表現を見る</a></p>
      <p v-else class="help">現在のカタログには未収録です。{{ catalogScopeDescription }}の収録範囲です。5〜6枚は限定収録であり、未収録は素数の不存在を意味しません。</p>
      <p v-if="!value.startsWith('-')"><a :href="`/numbers?exact=${value}`">この数をカタログで検索する</a></p>
      <div v-if="cardSplits.splits.length" class="card-splits">
        <h3>カード列として判定し直す</h3>
        <p class="help">同じ数字並びになるカード分割です。カード列として判定すると、並べ替えの素数探索もできます。</p>
        <ul>
          <li v-for="split in cardSplits.splits" :key="split.join('-')">
            <a :href="`/?q=${split.join('-')}`">{{ formatCards(split) }}</a>（{{ split.length }}枚）
          </li>
        </ul>
        <p v-if="cardSplits.truncated" class="help">分割候補が多いため、一部のみ表示しています。</p>
      </div>
      <PermutationResults v-if="cards.length" :key="cards.join('-')" :ranks="cards" :value="value" />
    </section>
  </main>
</template>

<style scoped>
:global(body:has(.checker)) {
  background: #fff;
}

.checker {
  max-width: 680px;
  min-height: 100svh;
  padding-top: clamp(48px, 16vh, 160px);
}

header {
  text-align: center;
  margin: 0 0 32px;
}

h1 {
  color: #0f766e;
  margin-bottom: 4px;
}

.tagline {
  color: #475569;
  font-size: 0.9rem;
}

input {
  border-color: #cbd5e1;
  border-radius: 28px;
  padding: 12px 20px;
  font-weight: 400;
}

.actions {
  justify-content: center;
  margin: 24px 0 16px;
}

nav,
summary {
  text-align: center;
  font-size: 0.9rem;
}

.checker-input .help {
  margin-top: 24px;
}

.checker-input .help p {
  margin-top: 16px;
}

section {
  border: 0;
  border-top: 1px solid #e2e8f0;
  border-radius: 0;
  padding: 24px 0;
}

.visually-hidden {
  position: absolute;
  width: 1px;
  height: 1px;
  padding: 0;
  margin: -1px;
  overflow: hidden;
  clip-path: inset(50%);
  white-space: nowrap;
}
</style>
