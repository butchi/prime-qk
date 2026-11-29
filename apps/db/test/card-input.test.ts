import assert from 'node:assert/strict'
import { test } from 'node:test'
import { enumerateCardSplits, isCardPattern, parseCards, parseCheckerInput, readCheckerUrl } from '../src/card-input.ts'

test('正規表現を整数や通常のカード列と区別する', () => {
  for (const input of ['^[2468]J$', 'A+', '(A|J)3', '[2-9]', '2{3}', 'A{1,}', '.', '(667)~']) {
    assert.equal(isCardPattern(input), true)
  }
  for (const input of ['+13', '-13', '1213', 'QK', '1-2-3']) assert.equal(isCardPattern(input), false)
  for (const input of ['1.5', '1.', '.5', '1.5e3']) assert.equal(isCardPattern(input), false)
})

test('整数とカード列を自動判別し、共有URLの明示形式も維持する', () => {
  for (const input of ['1213', '13', '23', '0013', '+13', ' -13 ', '0']) {
    assert.deepEqual(parseCheckerInput(input), { ranks: [], value: BigInt(input.trim()) })
  }
  for (const input of ['QK', ' qk ', '12-13']) {
    assert.deepEqual(parseCheckerInput(input), { ranks: [12, 13], value: 1213n })
  }
  assert.deepEqual(parseCheckerInput('A23'), { ranks: [1, 2, 3], value: 123n })
  assert.deepEqual(parseCheckerInput('1-3'), { ranks: [1, 3], value: 13n })
  assert.deepEqual(parseCheckerInput('13', 'cards'), { ranks: [13], value: 13n })
  for (const input of ['', '12K', 'Q K', '12--13', '1.5', '1e3', 'AAAAA', '9'.repeat(201)]) {
    assert.throws(() => parseCheckerInput(input), input)
  }
  assert.throws(() => parseCheckerInput('1213', 'cards'))
  assert.throws(() => parseCheckerInput('QK', 'integer'))
})

test('カード文字とランク列を同じ順序付き配列に変換する', () => {
  assert.deepEqual(parseCards(' qk '), [12, 13])
  assert.deepEqual(parseCards('12-13'), [12, 13])
  assert.deepEqual(parseCards('A23'), [1, 2, 3])
  assert.deepEqual(parseCards('1-2-3'), [1, 2, 3])
  assert.deepEqual(parseCards('TJ'), [10, 11])
  assert.deepEqual(parseCards('13'), [13])
  assert.equal(parseCards('AAAA').length, 4)
  assert.equal(parseCards(Array.from({ length: 13 }, (_, i) => Array(4).fill(i + 1).join('-')).join('-')).length, 52)
})

test('曖昧な数列・未対応の文字・デッキ上限超えを拒否する', () => {
  for (const input of ['', '1213', '23', '12K', '01-13', '0', '14', 'X', 'SA', 'Q K', 'AAAAA', '2-2-2-2-2', '12--13']) {
    assert.throws(() => parseCards(input), input)
  }
})

test('整数の数字並びからカード分割候補を列挙する', () => {
  assert.deepEqual(enumerateCardSplits('1213'), {
    splits: [[12, 13], [12, 1, 3], [1, 2, 13], [1, 2, 1, 3]],
    truncated: false,
  })
  // 各ランク4枚までの制約を守り、枚数の少ない順に並べる
  assert.deepEqual(enumerateCardSplits('111111'), {
    splits: [[11, 11, 11], [11, 11, 1, 1], [11, 1, 11, 1], [11, 1, 1, 11], [1, 11, 11, 1],
      [1, 11, 1, 11], [1, 1, 11, 11], [11, 1, 1, 1, 1], [1, 11, 1, 1, 1], [1, 1, 11, 1, 1]],
    truncated: true,
  })
  // 1枚だけの分割（整数判定と同じ）は含めない
  assert.deepEqual(enumerateCardSplits('13'), { splits: [[1, 3]], truncated: false })
  assert.deepEqual(enumerateCardSplits('7'), { splits: [], truncated: false })
  // 0はカードにならないため、10〜13の一部としてのみ分割できる
  assert.deepEqual(enumerateCardSplits('105'), { splits: [[10, 5]], truncated: false })
  for (const value of ['0', '20', '014', '-13', '']) {
    assert.deepEqual(enumerateCardSplits(value), { splits: [], truncated: false }, value)
  }
})

test('判定URLはqだけを受け付け、入力表記を保持する', () => {
  assert.deepEqual(readCheckerUrl(new URLSearchParams('q=QK')), {
    input: 'QK', shouldCheck: true,
  })
  assert.deepEqual(readCheckerUrl(new URLSearchParams('q=+qk+')), {
    input: ' qk ', shouldCheck: true,
  })
  assert.deepEqual(readCheckerUrl(new URLSearchParams()), {
    input: '', shouldCheck: false,
  })
  for (const query of ['q=QK&q=AK', 'sequence=12-13', 'value=1213', 'unknown=QK']) {
    assert.throws(() => readCheckerUrl(new URLSearchParams(query)), query)
  }
})
