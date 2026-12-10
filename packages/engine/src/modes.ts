import {
  BISHOP_BOUNCE_ID,
  BISHOP_EDGERUNNER_ID,
  BISHOP_SWITCH_ID,
  GLOBAL_CHESS960_ID,
  GLOBAL_FRIENDLY_FIRE_ID,
  GLOBAL_MINI_BISHOP_ID,
  GLOBAL_TRUE_EQUALITY_ID,
  GLOBAL_UPRISING_ID,
  KING_LEADERSHIP_ID,
  KING_LOOP_ID,
  KING_NECROMANCER_ID,
  KING_SHOTGUN_ID,
  KNIGHT_BIGFOOT_ID,
  KNIGHT_COWBOY_ID,
  KNIGHT_JUMPER_ID,
  PAWN_ASSASSIN_ID,
  PAWN_EXPRESS_ID,
  PAWN_SPY_ID,
  PAWN_SUICIDE_ID,
  QUEEN_CHARM_ID,
  QUEEN_PRODUCE_ID,
  QUEEN_REGENT_ID,
  ROOK_GAZE_ID,
  ROOK_HORIZON_ID,
} from './augmentIds.js';
import type { Color, GameMode, GameResult, GameState, PieceEntity } from './types.js';

function countPawnsForWinCheck(state: GameState, color: Color): number {
  let count = 0;
  for (const p of Object.values(state.pieces)) {
    if (p.owner === color && p.type === 'P' && (p.square !== null || p.mountedOnPieceId)) {
      count += 1;
    }
  }
  return count;
}

/**
 * Mode 1 win condition:
 * - Standard: capturing the opponent's King ends the match immediately.
 * - Global True Equality: Kings are mortal without ending the match; losing all Pawns loses.
 */
export function kingCaptureWinChecker(state: GameState): GameResult | null {
  if (state.activeGlobalAugments.includes(GLOBAL_TRUE_EQUALITY_ID)) {
    const wPawns = countPawnsForWinCheck(state, 'w');
    const bPawns = countPawnsForWinCheck(state, 'b');
    if (wPawns === 0 && bPawns === 0) {
      return { winner: null, reason: 'PAWNS_ELIMINATED' };
    }
    if (bPawns === 0) {
      return { winner: 'w', reason: 'PAWNS_ELIMINATED' };
    }
    if (wPawns === 0) {
      return { winner: 'b', reason: 'PAWNS_ELIMINATED' };
    }
    return null;
  }

  let whiteKingAlive = false;
  let blackKingAlive = false;

  for (const piece of Object.values(state.pieces)) {
    if (piece.type === 'K' && piece.square !== null) {
      if (piece.owner === 'w') {
        whiteKingAlive = true;
      } else {
        blackKingAlive = true;
      }
    }
  }

  if (!whiteKingAlive && !blackKingAlive) {
    return { winner: null, reason: 'KING_CAPTURED' };
  }
  if (!blackKingAlive) {
    return { winner: 'w', reason: 'KING_CAPTURED' };
  }
  if (!whiteKingAlive) {
    return { winner: 'b', reason: 'KING_CAPTURED' };
  }
  return null;
}

export function findKing(state: GameState, color: 'w' | 'b'): PieceEntity | null {
  for (const piece of Object.values(state.pieces)) {
    if (piece.owner === color && piece.type === 'K' && piece.square !== null) {
      return piece;
    }
  }
  return null;
}

export const CLASSIC_KING_CAPTURE_MODE: GameMode = {
  id: 'classic-king-capture',
  name: 'Chesu Mode 01 — King Capture',
  enforceCheckLegality: false,
  castlingThroughCheckAllowed: true,
  ticketIntervalRounds: 5,
  globalVoteIntervalRounds: 0,
  preMatchFreeDrafts: 1,
  midGameTicketConsumesTurn: true,
  globalAugmentPool: [
    GLOBAL_MINI_BISHOP_ID,
    GLOBAL_UPRISING_ID,
    GLOBAL_FRIENDLY_FIRE_ID,
    GLOBAL_CHESS960_ID,
    GLOBAL_TRUE_EQUALITY_ID,
  ],
  augmentPool: [
    // Silver (6)
    PAWN_SPY_ID,
    PAWN_ASSASSIN_ID,
    PAWN_EXPRESS_ID,
    BISHOP_SWITCH_ID,
    BISHOP_EDGERUNNER_ID,
    KING_LOOP_ID,
    // Gold (8)
    PAWN_SUICIDE_ID,
    KNIGHT_JUMPER_ID,
    BISHOP_BOUNCE_ID,
    ROOK_GAZE_ID,
    ROOK_HORIZON_ID,
    QUEEN_PRODUCE_ID,
    QUEEN_CHARM_ID,
    KING_NECROMANCER_ID,
    // Prism (5)
    KNIGHT_BIGFOOT_ID,
    KNIGHT_COWBOY_ID,
    QUEEN_REGENT_ID,
    KING_SHOTGUN_ID,
    KING_LEADERSHIP_ID,
  ],
  moveFilters: [],
  winCheckers: [kingCaptureWinChecker],
};

export const CLASSIC_STANDARD_MODE: GameMode = {
  id: 'classic-standard',
  name: 'Chesu Mode 02 — Classic Standard',
  enforceCheckLegality: false,
  castlingThroughCheckAllowed: true,
  ticketIntervalRounds: 0,
  globalVoteIntervalRounds: 0,
  preMatchFreeDrafts: 0,
  midGameTicketConsumesTurn: true,
  globalAugmentPool: [],
  augmentPool: [],
  moveFilters: [],
  winCheckers: [kingCaptureWinChecker],
};

const modeRegistry = new Map<string, GameMode>([
  [CLASSIC_KING_CAPTURE_MODE.id, CLASSIC_KING_CAPTURE_MODE],
  [CLASSIC_STANDARD_MODE.id, CLASSIC_STANDARD_MODE],
]);

export function registerGameMode(mode: GameMode): void {
  modeRegistry.set(mode.id, mode);
}

export function getGameMode(modeId: string): GameMode {
  const mode = modeRegistry.get(modeId);
  if (!mode) {
    throw new Error(`Unknown game mode: ${modeId}`);
  }
  return mode;
}

export function listGameModes(): GameMode[] {
  return Array.from(modeRegistry.values());
}
