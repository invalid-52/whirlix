import { shuffleArray } from './rng.js'

/**
 * Create a single-elimination preference tournament bracket.
 * Uses next power of two slots; byes advance automatically without recording a user preference
 * and two empty slots are never paired against each other.
 * @param {Array<{ id: string, text: string, description?: string }>} alternatives
 * @param {{ randomizeOrder?: boolean }} [opts]
 * @param {() => number} [nextUint32]
 */
export function createDuelBracket(alternatives, { randomizeOrder = false } = {}, nextUint32) {
  const clean = (alternatives || []).filter((a) => a && a.text && String(a.text).trim())
  if (clean.length < 2) {
    throw new RangeError('Decision Duel requires at least 2 alternatives.')
  }

  const ordered = randomizeOrder ? shuffleArray(clean, nextUint32) : [...clean]
  const n = ordered.length
  let bracketSize = 2
  while (bracketSize < n) bracketSize *= 2
  const totalRounds = Math.log2(bracketSize)

  // Spread byes evenly across first-round matches so no match pairs two byes!
  // Standard seeding: first `byeCount` matches get 1 entrant + BYE; remaining matches get 2 entrants.
  const firstRoundMatchCount = bracketSize / 2
  const byeCount = bracketSize - n

  const rounds = []
  const round1 = []
  let cursor = 0
  for (let m = 0; m < firstRoundMatchCount; m += 1) {
    const a = ordered[cursor++] || null
    const isByeMatch = m < byeCount
    const b = isByeMatch ? null : ordered[cursor++] || null
    const autoWinner = isByeMatch && a ? a : null

    round1.push({
      id: `r1_m${m + 1}`,
      roundIndex: 0,
      matchIndex: m,
      slotA: a,
      slotB: b,
      winnerId: autoWinner ? autoWinner.id : null,
      isBye: isByeMatch,
      chosenByUser: false,
    })
  }
  rounds.push(round1)

  // Build subsequent rounds
  for (let r = 1; r < totalRounds; r += 1) {
    const count = bracketSize / 2 ** (r + 1)
    const prevRound = rounds[r - 1]
    const roundMatches = []
    for (let m = 0; m < count; m += 1) {
      const leftSource = prevRound[m * 2]
      const rightSource = prevRound[m * 2 + 1]
      const slotA = leftSource?.winnerId
        ? leftSource.slotA?.id === leftSource.winnerId
          ? leftSource.slotA
          : leftSource.slotB
        : null
      const slotB = rightSource?.winnerId
        ? rightSource.slotA?.id === rightSource.winnerId
          ? rightSource.slotA
          : rightSource.slotB
        : null

      roundMatches.push({
        id: `r${r + 1}_m${m + 1}`,
        roundIndex: r,
        matchIndex: m,
        slotA,
        slotB,
        winnerId: null,
        isBye: false,
        chosenByUser: false,
      })
    }
    rounds.push(roundMatches)
  }

  return {
    id: `duel_${Date.now().toString(36)}`,
    randomized: Boolean(randomizeOrder),
    entrants: ordered,
    bracketSize,
    totalRounds,
    rounds,
    decisionLog: [],
    winner: null,
  }
}

function getWinnerEntrant(match) {
  if (!match || !match.winnerId) return null
  if (match.slotA?.id === match.winnerId) return match.slotA
  if (match.slotB?.id === match.winnerId) return match.slotB
  return null
}

/**
 * Find the next unresolved user matchup (both slots filled, no winner yet).
 */
export function getNextDuelMatch(bracket) {
  if (!bracket || !Array.isArray(bracket.rounds)) return null
  for (let r = 0; r < bracket.rounds.length; r += 1) {
    for (let m = 0; m < bracket.rounds[r].length; m += 1) {
      const match = bracket.rounds[r][m]
      if (!match.winnerId && match.slotA && match.slotB) {
        return match
      }
    }
  }
  return null
}

/**
 * Record an explicit user choice for a duel matchup and propagate into the next round.
 * Idempotent guard: ignores clicks on already-decided or invalid matches.
 */
export function chooseDuelWinner(bracket, matchId, side) {
  if (!bracket || bracket.winner) return bracket
  const targetMatch = getNextDuelMatch(bracket)
  if (!targetMatch || targetMatch.id !== matchId) return bracket

  const chosen = side === 'A' ? targetMatch.slotA : side === 'B' ? targetMatch.slotB : null
  const opponent = side === 'A' ? targetMatch.slotB : targetMatch.slotA
  if (!chosen || !opponent) return bracket

  const rounds = bracket.rounds.map((r) => r.map((m) => ({ ...m })))
  const match = rounds[targetMatch.roundIndex][targetMatch.matchIndex]
  match.winnerId = chosen.id
  match.chosenByUser = true

  // Propagate forward if not final
  if (targetMatch.roundIndex + 1 < rounds.length) {
    const nextMatchIdx = Math.floor(targetMatch.matchIndex / 2)
    const nextMatch = rounds[targetMatch.roundIndex + 1][nextMatchIdx]
    if (targetMatch.matchIndex % 2 === 0) {
      nextMatch.slotA = chosen
    } else {
      nextMatch.slotB = chosen
    }
  }

  const finalRound = rounds[rounds.length - 1]
  const finalWinner = getWinnerEntrant(finalRound[0])

  const logEntry = {
    matchId: match.id,
    round: targetMatch.roundIndex + 1,
    winnerId: chosen.id,
    winnerText: chosen.text,
    loserId: opponent.id,
    loserText: opponent.text,
  }

  return {
    ...bracket,
    rounds,
    decisionLog: [...bracket.decisionLog, logEntry],
    winner: finalWinner,
  }
}

/**
 * Undo the most recent user preference decision, clearing the chosen winner
 * and any dependent downstream slots/decisions cleanly.
 */
export function undoDuelChoice(bracket) {
  if (!bracket || bracket.decisionLog.length === 0) return bracket
  const remainingLog = bracket.decisionLog.slice(0, -1)

  // Replay remaining decisions on fresh rounds cloned from round 0 slots
  const freshRounds = bracket.rounds.map((r, rIdx) =>
    r.map((m) => ({
      ...m,
      slotA: rIdx === 0 ? m.slotA : null,
      slotB: rIdx === 0 ? m.slotB : null,
      winnerId: rIdx === 0 && m.isBye ? m.slotA?.id || null : null,
      chosenByUser: false,
    })),
  )

  // Propagate Round 1 auto-byes into Round 2
  if (freshRounds.length > 1) {
    for (let m = 0; m < freshRounds[0].length; m += 1) {
      const r1Match = freshRounds[0][m]
      if (r1Match.isBye && r1Match.winnerId) {
        const nextMatch = freshRounds[1][Math.floor(m / 2)]
        if (m % 2 === 0) nextMatch.slotA = r1Match.slotA
        else nextMatch.slotB = r1Match.slotA
      }
    }
  }

  let rebuilt = {
    ...bracket,
    rounds: freshRounds,
    decisionLog: [],
    winner: null,
  }

  for (const entry of remainingLog) {
    const current = getNextDuelMatch(rebuilt)
    if (!current || current.id !== entry.matchId) break
    const side = current.slotA?.id === entry.winnerId ? 'A' : 'B'
    rebuilt = chooseDuelWinner(rebuilt, current.id, side)
  }

  return rebuilt
}

export function getDuelProgress(bracket) {
  if (!bracket) return { completedUserMatches: 0, totalUserMatches: 0 }
  const totalUserMatches = bracket.entrants.length - 1
  return {
    completedUserMatches: bracket.decisionLog.length,
    totalUserMatches,
  }
}

export function getRoundLabel(roundIndex, totalRounds) {
  const remainingFromEnd = totalRounds - roundIndex
  if (remainingFromEnd === 1) return 'Final'
  if (remainingFromEnd === 2) return 'Semifinals'
  if (remainingFromEnd === 3) return 'Quarterfinals'
  return `Round ${roundIndex + 1}`
}
