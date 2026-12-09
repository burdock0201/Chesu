import { listAugments } from './augments.js';
import { getGameMode } from './modes.js';

function fnv1a32(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/**
 * Deterministic ruleset fingerprint shared by client and server during HELLO handshake.
 */
export function computeRulesetHash(modeId = 'classic-king-capture'): string {
  const mode = getGameMode(modeId);
  const augments = listAugments().map(
    (a) => `${a.id}@${a.version}:${a.scope}:${a.tier ?? '*'}:${a.pieceType ?? '*'}`
  );
  const payload = JSON.stringify({
    mode: {
      id: mode.id,
      enforceCheckLegality: mode.enforceCheckLegality,
      castlingThroughCheckAllowed: mode.castlingThroughCheckAllowed,
      ticketIntervalRounds: mode.ticketIntervalRounds,
      globalVoteIntervalRounds: mode.globalVoteIntervalRounds,
      preMatchFreeDrafts: mode.preMatchFreeDrafts,
      midGameTicketConsumesTurn: mode.midGameTicketConsumesTurn,
      globalAugmentPool: mode.globalAugmentPool,
      augmentPool: mode.augmentPool,
    },
    augments,
  });
  return `chesu-${fnv1a32(payload)}`;
}
