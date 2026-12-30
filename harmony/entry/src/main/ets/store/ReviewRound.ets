import { ReadingSpot, rateSpot, reviewDay } from './ReadingSpots'

// The queue is a snapshot. A successful grade changes the saved due date but must
// not remove an item from the active round or change the reader's position.
export interface ReviewRound {
  cards: ReadingSpot[]
  next: number
  missed: ReadingSpot[]
  skipped: number
}

export function startRound(cards: ReadingSpot[]): ReviewRound {
  return { cards: cards.slice(), next: 0, missed: [], skipped: 0 }
}

export async function answerCard(round: ReviewRound, remembered: boolean | null,
  save: (spot: ReadingSpot) => Promise<boolean>, today: number = reviewDay()): Promise<ReviewRound> {
  const card = round.cards[round.next]
  if (!card) return round
  let missed = round.missed
  if (remembered !== null) {
    const rated = rateSpot(card, remembered, today)
    if (rated !== card && !(await save(rated))) return round
    if (!remembered) missed = missed.concat([rated])
  }
  return {
    cards: round.cards, next: round.next + 1, missed: missed,
    skipped: round.skipped + (remembered === null ? 1 : 0)
  }
}
