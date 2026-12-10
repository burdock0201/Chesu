export interface PlayerProfileData {
  id: string;
  rating: number;
  wins: number;
  losses: number;
  draws: number;
}

const PROFILE_STORAGE_KEY = 'chesu_profile_v1';

function generateDefaultId(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let suffix = '';
  for (let i = 0; i < 4; i++) {
    suffix += chars[Math.floor(Math.random() * chars.length)] ?? 'X';
  }
  return `CHESU_${suffix}`;
}

export function sanitizeProfileId(raw: string): string {
  const cleaned = raw.replace(/\s+/g, '_').replace(/[^A-Za-z0-9가-힣_-]/g, '');
  return cleaned.slice(0, 16);
}

export function loadPlayerProfile(): PlayerProfileData {
  const fallback: PlayerProfileData = {
    id: generateDefaultId(),
    rating: 1200,
    wins: 0,
    losses: 0,
    draws: 0,
  };

  try {
    const raw = window.localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) {
      savePlayerProfile(fallback);
      return fallback;
    }
    const parsed = JSON.parse(raw) as Partial<PlayerProfileData>;
    const id = typeof parsed.id === 'string' && parsed.id.trim().length > 0
      ? parsed.id.trim().slice(0, 16)
      : fallback.id;
    const rating =
      typeof parsed.rating === 'number' && Number.isFinite(parsed.rating)
        ? Math.max(100, Math.min(4000, Math.round(parsed.rating)))
        : 1200;
    const wins = typeof parsed.wins === 'number' && parsed.wins >= 0 ? Math.floor(parsed.wins) : 0;
    const losses = typeof parsed.losses === 'number' && parsed.losses >= 0 ? Math.floor(parsed.losses) : 0;
    const draws = typeof parsed.draws === 'number' && parsed.draws >= 0 ? Math.floor(parsed.draws) : 0;
    return { id, rating, wins, losses, draws };
  } catch {
    return fallback;
  }
}

export function savePlayerProfile(profile: PlayerProfileData): void {
  try {
    window.localStorage.setItem(PROFILE_STORAGE_KEY, JSON.stringify(profile));
  } catch {}
}

export function applyEloOutcome(
  profile: PlayerProfileData,
  opponentRating: number,
  outcome: 'win' | 'loss' | 'draw'
): PlayerProfileData {
  const expected = 1 / (1 + Math.pow(10, (opponentRating - profile.rating) / 400));
  const score = outcome === 'win' ? 1 : outcome === 'draw' ? 0.5 : 0;
  const k = 24;
  const nextRating = Math.max(100, Math.round(profile.rating + k * (score - expected)));
  return {
    id: profile.id,
    rating: nextRating,
    wins: profile.wins + (outcome === 'win' ? 1 : 0),
    losses: profile.losses + (outcome === 'loss' ? 1 : 0),
    draws: profile.draws + (outcome === 'draw' ? 1 : 0),
  };
}
