import { checkPrimality } from './primality'

export interface FactorizationFactor {
  value: string
  kind: 'prime' | 'probable-prime'
  exponent: number
}

export interface FactorizationState {
  factors: FactorizationFactor[]
  pending: string[]
  attempts: number
}

export const FACTORIZATION_CHUNK_MILLISECONDS = 5 * 60 * 1000

const smallPrimes = [2n, 3n, 5n, 7n, 11n, 13n, 17n, 19n, 23n, 29n, 31n, 37n]

function gcd(left: bigint, right: bigint): bigint {
  while (right !== 0n) [left, right] = [right, left % right]
  return left
}

function integerSqrt(value: bigint): bigint {
  let estimate = value
  let next = (estimate + 1n) >> 1n
  while (next < estimate) {
    estimate = next
    next = (estimate + value / estimate) >> 1n
  }
  return estimate
}

function seed(attempt: number, salt: bigint): bigint {
  let value = BigInt(attempt) + salt + 0x9e3779b97f4a7c15n
  value = (value ^ (value >> 30n)) * 0xbf58476d1ce4e5b9n
  value = (value ^ (value >> 27n)) * 0x94d049bb133111ebn
  return value ^ (value >> 31n)
}

function pollardBrent(value: bigint, attempt: number, deadline: number): bigint | undefined {
  const ySeed = seed(attempt, value)
  let y = ySeed % (value - 1n) + 1n
  const c = seed(attempt, value >> 1n) % (value - 1n) + 1n
  const batchSize = 128n
  let divisor = 1n
  let radius = 1n
  let x = 0n
  let savedY = 0n

  const step = (current: bigint) => (current * current + c) % value
  while (divisor === 1n) {
    if (performance.now() >= deadline) return undefined
    x = y
    for (let index = 0n; index < radius; index++) {
      y = step(y)
      if (index % batchSize === 0n && performance.now() >= deadline) return undefined
    }

    let offset = 0n
    while (offset < radius && divisor === 1n) {
      savedY = y
      let product = 1n
      const count = batchSize < radius - offset ? batchSize : radius - offset
      for (let index = 0n; index < count; index++) {
        y = step(y)
        const difference = x > y ? x - y : y - x
        product = product * difference % value
      }
      divisor = gcd(product, value)
      offset += count
      if (performance.now() >= deadline) return undefined
    }
    radius *= 2n
  }

  if (divisor === value) {
    do {
      if (performance.now() >= deadline) return undefined
      savedY = step(savedY)
      const difference = x > savedY ? x - savedY : savedY - x
      divisor = gcd(difference, value)
    } while (divisor === 1n)
  }
  return divisor === value ? undefined : divisor
}

function addFactor(factors: FactorizationFactor[], value: bigint, kind: FactorizationFactor['kind']): void {
  const text = String(value)
  const existing = factors.find(factor => factor.value === text)
  if (existing) existing.exponent++
  else factors.push({ value: text, kind, exponent: 1 })
}

export function factorizeChunk(
  input: bigint,
  state: FactorizationState = { factors: [], pending: [String(input)], attempts: 0 },
  maxMilliseconds = FACTORIZATION_CHUNK_MILLISECONDS,
): FactorizationState {
  if (input < 2n) throw new Error('素因数分解は2以上の整数が対象です。')
  const deadline = performance.now() + maxMilliseconds
  const factors = state.factors.map(factor => ({ ...factor }))
  const pending = [...state.pending]
  let attempts = state.attempts

  while (pending.length && performance.now() < deadline) {
    const text = pending.pop()!
    const value = BigInt(text)
    const primality = checkPrimality(value)
    if (primality.kind === 'prime' || primality.kind === 'probable-prime') {
      addFactor(factors, value, primality.kind)
      continue
    }

    const smallFactor = smallPrimes.find(prime => value % prime === 0n)
    if (smallFactor) {
      pending.push(String(smallFactor), String(value / smallFactor))
      continue
    }

    const root = integerSqrt(value)
    if (root * root === value) {
      pending.push(String(root), String(root))
      continue
    }

    let divisor: bigint | undefined
    while (!divisor && performance.now() < deadline) {
      divisor = pollardBrent(value, attempts++, deadline)
    }
    if (divisor) pending.push(String(divisor), String(value / divisor))
    else pending.push(text)
  }

  factors.sort((left, right) => BigInt(left.value) < BigInt(right.value) ? -1 : 1)
  return { factors, pending, attempts }
}
