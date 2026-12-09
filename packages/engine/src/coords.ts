import type { Color, Square } from './types.js';

export const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
export const RANKS = ['1', '2', '3', '4', '5', '6', '7', '8'] as const;

export function fileOf(sq: Square): number {
  return sq & 7;
}

export function rankOf(sq: Square): number {
  return sq >> 3;
}

export function makeSquare(file: number, rank: number): Square {
  return rank * 8 + file;
}

export function inBounds(file: number, rank: number): boolean {
  return file >= 0 && file < 8 && rank >= 0 && rank < 8;
}

export function squareToAlgebraic(sq: Square): string {
  const f = FILES[fileOf(sq)] ?? 'a';
  const r = RANKS[rankOf(sq)] ?? '1';
  return `${f}${r}`;
}

export function algebraicToSquare(coord: string): Square {
  if (coord.length !== 2) {
    throw new Error(`Invalid algebraic square: ${coord}`);
  }
  const file = FILES.indexOf(coord[0] as (typeof FILES)[number]);
  const rank = RANKS.indexOf(coord[1] as (typeof RANKS)[number]);
  if (file < 0 || rank < 0) {
    throw new Error(`Invalid algebraic square: ${coord}`);
  }
  return makeSquare(file, rank);
}

export function opponentOf(color: Color): Color {
  return color === 'w' ? 'b' : 'w';
}
