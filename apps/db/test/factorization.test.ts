import assert from 'node:assert/strict'
import { test } from 'node:test'
import { factorizeChunk } from '../src/factorization.ts'

function factorProduct(factors: { value: string; exponent: number }[]): bigint {
  return factors.reduce((product, factor) => product * BigInt(factor.value) ** BigInt(factor.exponent), 1n)
}

test('大きな合成数をPollardのρ法で分解する', () => {
  const value = 1009n * 1013n
  const result = factorizeChunk(value, undefined, 5000)
  assert.deepEqual(result.pending, [])
  assert.equal(factorProduct(result.factors), value)
  assert.deepEqual(result.factors.map(factor => [factor.value, factor.kind, factor.exponent]), [
    ['1009', 'prime', 1],
    ['1013', 'prime', 1],
  ])
})

test('平方数と大きな素数候補の重複を扱う', () => {
  const probablePrime = 2n ** 127n - 1n
  const value = probablePrime * probablePrime
  const result = factorizeChunk(value, undefined, 5000)
  assert.deepEqual(result.pending, [])
  assert.equal(factorProduct(result.factors), value)
  assert.deepEqual(result.factors, [{
    value: String(probablePrime),
    kind: 'probable-prime',
    exponent: 2,
  }])
})

test('大きな半素数を分解し、未証明の因子を素数候補として示す', () => {
  const probablePrime = 2n ** 127n - 1n
  const value = probablePrime * 1009n
  const result = factorizeChunk(value, undefined, 5000)
  assert.deepEqual(result.pending, [])
  assert.equal(factorProduct(result.factors), value)
  assert.deepEqual(result.factors.map(factor => [factor.value, factor.kind]), [
    ['1009', 'prime'],
    [String(probablePrime), 'probable-prime'],
  ])
})

test('時間切れ後の保留状態から続行できる', () => {
  const value = 1009n * 1013n
  const timedOut = factorizeChunk(value, undefined, 0)
  assert.deepEqual(timedOut.factors, [])
  assert.deepEqual(timedOut.pending, [String(value)])

  const continued = factorizeChunk(value, timedOut, 5000)
  assert.deepEqual(continued.pending, [])
  assert.equal(factorProduct(continued.factors), value)
})

test('2未満の入力を拒否する', () => {
  assert.throws(() => factorizeChunk(1n), /2以上/)
})
