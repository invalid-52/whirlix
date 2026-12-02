import assert from 'node:assert/strict'
import test from 'node:test'
import { THEMES } from '../src/data/themes.js'
import { computeHistoryAnalytics } from '../src/utils/analytics.js'
import { parseCsvText, parseOptionsCsv } from '../src/utils/csv.js'
import {
  chooseDuelWinner,
  createDuelBracket,
  getNextDuelMatch,
  undoDuelChoice,
} from '../src/utils/duel.js'
import { computeMatrixComparison } from '../src/utils/matrix.js'
import { allocateTeams, runProbabilitySimulation } from '../src/utils/modes.js'
import { generateRandomNumbers, rollDice } from '../src/utils/quickTools.js'
import {
  UINT32_RANGE,
  buildDiscreteWeights,
  getEligibleOptions,
  randomBigInt,
  randomInt,
  selectBatchWithoutReplacement,
  selectWeightedIndex,
  shuffleArray,
} from '../src/utils/rng.js'
import { decodeShareFragment, encodeShareFragment, renderResultCardSvg } from '../src/utils/share.js'
import {
  LEGACY_STORAGE_KEY,
  WHIRLIX_STORAGE_KEY,
  clearStoredScope,
  loadStudioState,
  saveStudioState,
} from '../src/utils/storage.js'
import {
  MAX_OPTIONS,
  escapeCsvCell,
  parseBulkInput,
  sanitizeOption,
  sanitizeOptionList,
  validateImportedPayload,
} from '../src/utils/validation.js'
import {
  computeContrastRatio,
  computeSpinTarget,
  computeWedges,
  getContrastInk,
  normalizeAngle,
  resolveWedgeAtRotation,
  truncateLabel,
} from '../src/utils/wheelMath.js'

function makeSequenceRng(values) {
  let idx = 0
  return () => {
    const val = values[idx % values.length]
    idx += 1
    return val >>> 0
  }
}

test('randomInt and randomBigInt perform unbiased rejection sampling across boundaries', () => {
  assert.equal(randomInt(1, () => 0), 0)
  assert.equal(randomInt(6, () => 0), 0)
  assert.equal(randomInt(6, () => 5), 5)

  // Value 0xFFFFFFFF must be rejected for max = 3; next value 7 gives 7 % 3 = 1
  const rng = makeSequenceRng([0xFFFFFFFF, 7])
  assert.equal(randomInt(3, rng), 1)

  const big = randomBigInt(10n, () => 3)
  assert.equal(big, 3n)
})

test('weighted cumulative mapping, zero-weight exclusion, and batch unique picks', () => {
  const options = [
    { id: 'a', text: 'A', enabled: true, weight: 1 },
    { id: 'z', text: 'Zero', enabled: true, weight: 0 },
    { id: 'b', text: 'B', enabled: true, weight: 2 },
    { id: 'c', text: 'C', enabled: true, weight: 7 },
    { id: 'off', text: 'Disabled', enabled: false, weight: 5 },
  ]
  const eligibleWeighted = getEligibleOptions(options, true)
  assert.deepEqual(
    eligibleWeighted.map((o) => o.id),
    ['a', 'b', 'c'],
  )

  const eligibleEqual = getEligibleOptions(options, false)
  assert.deepEqual(
    eligibleEqual.map((o) => o.id),
    ['a', 'z', 'b', 'c'],
  )

  const { units, cumulative, totalUnits } = buildDiscreteWeights(options, true)
  assert.deepEqual(units, [100, 0, 200, 700, 0])
  assert.deepEqual(cumulative, [100, 100, 300, 1000, 1000])
  assert.equal(totalUnits, 1000)

  // Ticket 99 -> A (index 0), ticket 100 must skip 0-weight index 1 and hit B (index 2)!
  assert.equal(selectWeightedIndex(options, true, () => 99).index, 0)
  assert.equal(selectWeightedIndex(options, true, () => 100).index, 2)
  assert.equal(selectWeightedIndex(options, true, () => 300).index, 3)

  // Batch unique picks recompute conditional odds and exhaust cleanly
  const batch = selectBatchWithoutReplacement(eligibleWeighted, true, 3, () => 0)
  assert.equal(batch.length, 3)
  assert.equal(new Set(batch.map((p) => p.option.id)).size, 3)
  assert.equal(batch[0].conditionalProbability, 0.1) // 1 / (1+2+7)
  assert.equal(batch[1].conditionalProbability, 2 / 9) // 2 / (2+7)
  assert.equal(batch[2].conditionalProbability, 1) // 7 / 7
  assert.throws(() => selectBatchWithoutReplacement(eligibleWeighted, true, 4, () => 0))
})

test('exact wheel target math lands inside winning wedge for 2, 64, and unequal weighted choices', () => {
  assert.equal(MAX_OPTIONS, 64)

  const two = [
    { id: '1', text: 'Yes', enabled: true, weight: 1 },
    { id: '2', text: 'No', enabled: true, weight: 1 },
  ]
  const wedges2 = computeWedges(two, false, ['#C4FF62', '#356B62'])
  for (let i = 0; i < 2; i += 1) {
    const target = computeSpinTarget({
      currentRotation: 194.2,
      wedges: wedges2,
      winningIndex: i,
      extraTurns: 5,
      interiorRatio: 0.5,
    })
    assert.equal(resolveWedgeAtRotation(wedges2, target).index, i)
  }

  // 64 choices with uneven + zero weights
  const sixtyFour = Array.from({ length: MAX_OPTIONS }, (_, i) => ({
    id: `opt_${i}`,
    text: `Choice ${i + 1}`,
    enabled: true,
    weight: i === 0 ? 0 : (i % 5) + 0.5,
  }))
  const wedges64 = computeWedges(sixtyFour, true, ['#C4FF62', '#356B62', '#13766C', '#D6B585'])
  assert.equal(wedges64.length, 63) // 0-weight excluded in weighted mode

  for (let i = 0; i < wedges64.length; i += 1) {
    for (const ratio of [0.1, 0.5, 0.9]) {
      const target = computeSpinTarget({
        currentRotation: 123.45,
        wedges: wedges64,
        winningIndex: i,
        extraTurns: 6,
        interiorRatio: ratio,
      })
      assert.equal(resolveWedgeAtRotation(wedges64, target).index, i)
      assert.equal(resolveWedgeAtRotation(wedges64, normalizeAngle(target)).index, i)
    }
  }
})

test('RFC-4180 CSV import handles BOM, quoted commas/newlines, escapes, and row errors', () => {
  const csv =
    '\uFEFFtext,weight,category,emoji\n"Pizza, Margherita",2.5,dinner,🍕\n"Line 1\nLine 2 ""Quoted""",0,notes,\n,1,bad,\nValid Item,abc,misc,'
  const rawParsed = parseCsvText(csv)
  assert.equal(rawParsed.errors.length, 0)

  const parsed = parseOptionsCsv(csv, { maxRows: 64 })
  assert.equal(parsed.items.length, 3)
  assert.equal(parsed.items[0].text, 'Pizza, Margherita')
  assert.equal(parsed.items[0].weight, 2.5)
  assert.equal(parsed.items[1].text, 'Line 1\nLine 2 "Quoted"')
  assert.equal(parsed.items[1].weight, 0)
  assert.equal(parsed.items[2].weight, 1) // invalid 'abc' falls back with diagnostic error
  assert.ok(parsed.errors.length >= 2)
})

test('validation handles duplicates, blank text, Unicode, and malformed weights', () => {
  assert.equal(sanitizeOption('   \n\t  '), null)
  const overlong = '🍕'.repeat(100)
  const sanitized = sanitizeOption({ text: overlong, weight: -10, color: 'javascript:alert(1)' })
  assert.equal(Array.from(sanitized.text).length, 80)
  assert.equal(sanitized.weight, 1)
  assert.equal(sanitized.color, null)
  assert.equal(truncateLabel('🍣🍕🌮🍔', 3), '🍣🍕…')

  // Intentional duplicates kept when dedupe=false, skipped when dedupe=true
  const keepDups = parseBulkInput('Alex\nAlex', { dedupe: false })
  assert.deepEqual(keepDups.items, ['Alex', 'Alex'])
  const dropDups = parseBulkInput('Alex\nalex', { dedupe: true })
  assert.deepEqual(dropDups.items, ['Alex'])

  const list = sanitizeOptionList(['Alpha', 'alpha', 'Beta'], { dedupe: true })
  assert.equal(list.length, 2)
})

test('Decision Duel handles 2, 3, 5, 8, and 64 entrants with explicit byes and undo across rounds', () => {
  for (const count of [2, 3, 5, 8, 64]) {
    const entrants = Array.from({ length: count }, (_, i) => ({ id: `e${i}`, text: `Entrant ${i}` }))
    let bracket = createDuelBracket(entrants)
    // Verify no match ever pairs two empty slots
    for (const match of bracket.rounds[0]) {
      assert.ok(match.slotA !== null)
      if (match.isBye) assert.equal(match.slotB, null)
    }

    let steps = 0
    while (!bracket.winner) {
      const m = getNextDuelMatch(bracket)
      assert.ok(m)
      bracket = chooseDuelWinner(bracket, m.id, 'A')
      steps += 1
      assert.ok(steps <= count)
    }
    assert.equal(steps, count - 1)
    assert.ok(bracket.winner)

    // Undo restores bracket cleanly
    const undone = undoDuelChoice(bracket)
    assert.equal(undone.winner, null)
    assert.equal(undone.decisionLog.length, count - 2)
  }
})

test('Decision Matrix normalizes raw benefit/cost, handles identical values, missing rows, and all-zero weights', () => {
  const alts = [
    { id: 'a1', text: 'Fast Cheap' },
    { id: 'a2', text: 'Slow Expensive' },
    { id: 'a3', text: 'Missing Row' },
  ]
  const crits = [
    { id: 'c_cost', name: 'Price', weight: 50, scaleType: 'raw', direction: 'cost' },
    { id: 'c_flat', name: 'Warranty', weight: 50, scaleType: 'raw', direction: 'benefit' },
  ]
  const cells = {
    a1: { c_cost: 100, c_flat: 2 },
    a2: { c_cost: 200, c_flat: 2 }, // identical warranty -> convention 1.0 (100/100)
    a3: { c_cost: 150, c_flat: '' }, // missing warranty -> flagged incomplete, omitted!
  }

  const res = computeMatrixComparison(alts, crits, cells)
  assert.equal(res.ok, true)
  assert.equal(res.incompleteRows.length, 1)
  assert.equal(res.incompleteRows[0].alternativeId, 'a3')
  assert.equal(res.rows.length, 2)
  // a1 gets 100 on cost + 100 on flat = 100; a2 gets 0 on cost + 100 on flat = 50
  assert.equal(res.rows[0].alternativeId, 'a1')
  assert.equal(res.rows[0].totalScore, 100)
  assert.equal(res.rows[1].totalScore, 50)

  // All zero weights rejected explicitly
  const zeroRes = computeMatrixComparison(
    alts,
    [{ id: 'c1', name: 'X', weight: 0, scaleType: 'preference' }],
    cells,
  )
  assert.equal(zeroRes.ok, false)
})

test('Group Picker and Quick Tools respect bounds, negative inclusive ranges, and unique full population', () => {
  const names = Array.from({ length: 17 }, (_, i) => `Person ${i + 1}`)
  const teams = allocateTeams(names, { mode: 'count', value: 4 })
  assert.equal(teams.length, 4)
  const sizes = teams.map((t) => t.members.length)
  assert.ok(Math.max(...sizes) - Math.min(...sizes) <= 1)
  assert.equal(sizes.reduce((a, b) => a + b, 0), 17)

  const dice = rollDice({ count: 50, sides: 20 })
  assert.equal(dice.rolls.length, 50)
  assert.ok(dice.rolls.every((r) => r >= 1 && r <= 20))

  // Negative to positive full-population unique draw [-5, 4] = 10 integers
  const nums = generateRandomNumbers({ min: '-5', max: '4', count: 10, unique: true })
  assert.equal(nums.ok, true)
  assert.equal(new Set(nums.values).size, 10)
  assert.ok(nums.values.includes('-5'))
  assert.ok(nums.values.includes('4'))

  // Count > range size fails cleanly
  const over = generateRandomNumbers({ min: '1', max: '5', count: 6, unique: true })
  assert.equal(over.ok, false)
})

test('All built-in theme palettes satisfy WCAG AA contrast (>= 4.5:1) for text and primary CTA', () => {
  for (const theme of Object.values(THEMES)) {
    const t = theme.tokens
    const bodyRatio = computeContrastRatio(t.text, t.surface)
    const btnRatio = computeContrastRatio(t.primaryInk || getContrastInk(t.primary), t.primary)
    assert.ok(bodyRatio >= 4.5, `${theme.id} body contrast ${bodyRatio.toFixed(2)} < 4.5`)
    assert.ok(btnRatio >= 4.5, `${theme.id} button contrast ${btnRatio.toFixed(2)} < 4.5`)
  }
})

test('Analytics computes real observed and expected counts only across compatible configurations', () => {
  const empty = computeHistoryAnalytics([])
  assert.equal(empty.totalDecisions, 0)

  const odds = [
    { id: 'p', text: 'Pizza', probability: 0.5 },
    { id: 's', text: 'Sushi', probability: 0.5 },
  ]
  const records = [
    { id: '1', mode: 'wheel', title: 'Dinner', resultId: 'p', resultText: 'Pizza', optionOdds: odds },
    { id: '2', mode: 'wheel', title: 'Dinner', resultId: 'p', resultText: 'Pizza', optionOdds: odds },
    { id: '3', mode: 'wheel', title: 'Dinner', resultId: 's', resultText: 'Sushi', optionOdds: odds },
    { id: '4', mode: 'wheel', title: 'Batch', resultText: 'Batch', isBatch: true, optionOdds: odds },
  ]
  const stats = computeHistoryAnalytics(records)
  assert.equal(stats.totalDecisions, 4)
  assert.equal(stats.excludedBatchCount, 1)
  assert.equal(stats.expectedVsObserved[0].expectedCount, 1.5)
  assert.equal(stats.expectedVsObserved[0].observedCount, 2)
  assert.equal(stats.topOutcomes[0].label, 'Pizza')
})

test('Storage migration preserves legacy key, upgrades v1->v2, handles clear scopes & corrupt JSON', () => {
  function createMemoryStorage(initial = {}) {
    const map = new Map(Object.entries(initial))
    return {
      getItem: (k) => (map.has(k) ? map.get(k) : null),
      setItem: (k, v) => map.set(k, String(v)),
      removeItem: (k) => map.delete(k),
    }
  }

  const legacyItems = ['Espresso', 'Matcha', 'Hojicha']
  const storage = createMemoryStorage({
    [LEGACY_STORAGE_KEY]: JSON.stringify(legacyItems),
  })
  const migrated = loadStudioState(storage)
  assert.equal(migrated.migrated, true)
  assert.equal(migrated.state.schemaVersion, 2)
  assert.equal(storage.getItem(LEGACY_STORAGE_KEY), JSON.stringify(legacyItems))

  const corruptStorage = createMemoryStorage({
    [WHIRLIX_STORAGE_KEY]: '{broken',
    [LEGACY_STORAGE_KEY]: JSON.stringify(legacyItems),
  })
  const fallback = loadStudioState(corruptStorage)
  assert.ok(fallback.warning)
  assert.equal(corruptStorage.getItem(LEGACY_STORAGE_KEY), JSON.stringify(legacyItems))

  const clearedHist = clearStoredScope(
    'history',
    { ...migrated.state, history: [{ id: 'h1', resultText: 'X' }] },
    storage,
  )
  assert.equal(clearedHist.history.length, 0)
  assert.equal(saveStudioState(clearedHist, null).ok, false)
})

test('Sharing SVG escaping, URL fragment privacy, CSV formula injection, and simulation diagnostics', () => {
  const svg = renderResultCardSvg({
    title: 'Test <script>alert(1)</script>',
    winnerText: 'Pizza & "Tacos"',
    probabilityText: '50%',
    modeLabel: 'Spin',
    timestamp: Date.now(),
    tokens: THEMES['kinetic-orbit'].tokens,
  })
  assert.ok(!svg.includes('<script>'))
  assert.ok(svg.includes('&lt;script&gt;'))
  assert.ok(svg.includes('&amp; &quot;Tacos&quot;'))

  const encoded = encodeShareFragment({
    title: 'Shared',
    weightedMode: false,
    options: [
      { text: 'Kyoto', weight: 1, enabled: true },
      { text: 'Lisbon', weight: 2, enabled: true },
    ],
  })
  assert.equal(encoded.ok, true)
  const decoded = decodeShareFragment(encoded.fragment)
  assert.equal(decoded.ok, true)
  assert.equal(decoded.config.options.length, 2)

  assert.equal(escapeCsvCell('=CMD("calc")'), `"'=CMD(""calc"")"`)
  assert.equal(validateImportedPayload('{bad').ok, false)

  let seed = 42
  const lcg = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed
  }
  const sim = runProbabilitySimulation(
    [
      { id: 'a', text: 'A', weight: 1 },
      { id: 'b', text: 'B', weight: 3 },
    ],
    true,
    2000,
    lcg,
  )
  assert.equal(sim.draws, 2000)
  assert.ok(UINT32_RANGE === 4294967296)
  assert.equal(shuffleArray(['a', 'b', 'c'], () => 0).length, 3)
})

test('single-team allocation preserves every participant', () => {
  for (const names of [['A'], ['A', 'B', 'C', 'D']]) {
    const teams = allocateTeams(names, { mode: 'count', value: 1 })
    assert.equal(teams.length, 1)
    assert.deepEqual(teams[0].members.toSorted(), names)
  }
})

test('analytics keeps precise odds and combines reordered options', () => {
  const record = (weights, reversed = false) => {
    const optionOdds = weights.map((probability, index) => ({
      id: String(index), text: String(index), probability,
    }))
    return { title: 'Pool', mode: 'wheel', resultId: '0', optionOdds: reversed ? optionOdds.reverse() : optionOdds }
  }
  const stats = computeHistoryAnalytics([
    record([0.5, 0.5]), record([0.5, 0.5], true), record([0.50001, 0.49999]),
  ])
  assert.deepEqual(stats.compatibleConfigurations.map((config) => config.draws), [2, 1])
})
