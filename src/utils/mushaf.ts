import {
  MUSHAF_START_PAGE,
  PORTIONS_PER_THUMN,
  THUMNS_PER_HIZB,
  TOTAL_HIZBS,
} from '../constants/quran';
import type { MemorizationPosition, PortionNumber } from '../types/common';

export function assertValidHizb(hizb: number): void {
  if (!Number.isInteger(hizb) || hizb < 1 || hizb > TOTAL_HIZBS) {
    throw new Error(`Invalid hizb number: ${hizb}. Expected integer 1..${TOTAL_HIZBS}.`);
  }
}

export function assertValidThumn(thumn: number): void {
  if (!Number.isInteger(thumn) || thumn < 1 || thumn > THUMNS_PER_HIZB) {
    throw new Error(`Invalid thumn number: ${thumn}. Expected integer 1..${THUMNS_PER_HIZB}.`);
  }
}

export function assertValidPortion(portion: number): asserts portion is PortionNumber {
  if (!Number.isInteger(portion) || portion < 1 || portion > PORTIONS_PER_THUMN) {
    throw new Error(
      `Invalid portion number: ${portion}. Expected integer 1..${PORTIONS_PER_THUMN}.`,
    );
  }
}

export function calculateMushafPage(hizbNumber: number, thumnNumber: number): number {
  assertValidHizb(hizbNumber);
  assertValidThumn(thumnNumber);
  return MUSHAF_START_PAGE + (hizbNumber - 1) * THUMNS_PER_HIZB + (thumnNumber - 1);
}

export function buildPosition(
  hizb: number,
  thumn: number,
  portion: number,
): MemorizationPosition {
  assertValidHizb(hizb);
  assertValidThumn(thumn);
  assertValidPortion(portion);
  return {
    hizb,
    thumn,
    portion,
    page: calculateMushafPage(hizb, thumn),
  };
}

/**
 * Advances a memorization position by one portion.
 * Returns null when completing the final portion of the Quran (60, 8, 3).
 */
export function getNextMemorizationTask(
  position: Pick<MemorizationPosition, 'hizb' | 'thumn' | 'portion'>,
): MemorizationPosition | null {
  assertValidHizb(position.hizb);
  assertValidThumn(position.thumn);
  assertValidPortion(position.portion);

  if (position.portion < PORTIONS_PER_THUMN) {
    return buildPosition(position.hizb, position.thumn, position.portion + 1);
  }
  if (position.thumn < THUMNS_PER_HIZB) {
    return buildPosition(position.hizb, position.thumn + 1, 1);
  }
  if (position.hizb < TOTAL_HIZBS) {
    return buildPosition(position.hizb + 1, 1, 1);
  }
  return null;
}

/**
 * Linear index 0..1439 for comparing two memorization positions.
 */
export function positionToOrdinal(
  position: Pick<MemorizationPosition, 'hizb' | 'thumn' | 'portion'>,
): number {
  assertValidHizb(position.hizb);
  assertValidThumn(position.thumn);
  assertValidPortion(position.portion);
  return (
    (position.hizb - 1) * THUMNS_PER_HIZB * PORTIONS_PER_THUMN +
    (position.thumn - 1) * PORTIONS_PER_THUMN +
    (position.portion - 1)
  );
}

export function getPortionArabicLabel(portion: PortionNumber): string {
  switch (portion) {
    case 1:
      return 'الجزء الأول';
    case 2:
      return 'الجزء الثاني';
    case 3:
      return 'الجزء الثالث';
  }
}
