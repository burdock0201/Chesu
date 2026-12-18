import type { AvatarPieceType, PlayerAvatar } from '@chesu/protocol';

export const AVATAR_PIECES: readonly AvatarPieceType[] = ['P', 'N', 'B', 'R', 'Q', 'K'];

export interface PlayerProfileData {
  id: string;
  rating: number;
  wins: number;
  losses: number;
  draws: number;
  avatar: PlayerAvatar;
  profileCreated: boolean;
}

const PROFILE_STORAGE_KEY = 'chesu_profile_v1';

export function randomPieceAvatar(exclude?: AvatarPieceType): PlayerAvatar {
  const pool = exclude ? AVATAR_PIECES.filter((p) => p !== exclude) : AVATAR_PIECES;
  const pick = pool[Math.floor(Math.random() * pool.length)] ?? 'P';
  return { kind: 'piece', pieceType: pick };
}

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

function normalizeAvatar(raw: unknown): PlayerAvatar {
  if (raw && typeof raw === 'object') {
    const obj = raw as Partial<PlayerAvatar>;
    if (
      obj.kind === 'image' &&
      typeof obj.dataUrl === 'string' &&
      obj.dataUrl.length <= 65_536 &&
      /^data:image\/(webp|jpeg|png);base64,[A-Za-z0-9+/=]+$/.test(obj.dataUrl)
    ) {
      return { kind: 'image', dataUrl: obj.dataUrl };
    }
    if (obj.pieceType && AVATAR_PIECES.includes(obj.pieceType)) {
      return { kind: 'piece', pieceType: obj.pieceType };
    }
  }
  return randomPieceAvatar();
}

export function loadPlayerProfile(): PlayerProfileData {
  const fallback: PlayerProfileData = {
    id: generateDefaultId(),
    rating: 1200,
    wins: 0,
    losses: 0,
    draws: 0,
    avatar: randomPieceAvatar(),
    profileCreated: false,
  };

  try {
    const raw = window.localStorage.getItem(PROFILE_STORAGE_KEY);
    if (!raw) {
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
    const avatar = normalizeAvatar(parsed.avatar);
    const profileCreated =
      typeof parsed.profileCreated === 'boolean' ? parsed.profileCreated : true;
    return { id, rating, wins, losses, draws, avatar, profileCreated };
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
    ...profile,
    rating: nextRating,
    wins: profile.wins + (outcome === 'win' ? 1 : 0),
    losses: profile.losses + (outcome === 'loss' ? 1 : 0),
    draws: profile.draws + (outcome === 'draw' ? 1 : 0),
  };
}

export function cropImageToSquareDataUrl(file: File, size = 160): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error('이미지를 읽을 수 없습니다.'));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error('지원하지 않는 이미지 형식입니다.'));
      img.onload = () => {
        const minSide = Math.min(img.width, img.height);
        const sx = Math.floor((img.width - minSide) / 2);
        const sy = Math.floor((img.height - minSide) / 2);
        const canvas = document.createElement('canvas');
        canvas.width = size;
        canvas.height = size;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          reject(new Error('캔버스를 초기화할 수 없습니다.'));
          return;
        }
        ctx.drawImage(img, sx, sy, minSide, minSide, 0, 0, size, size);
        let url = canvas.toDataURL('image/webp', 0.84);
        if (!url.startsWith('data:image/webp') || url.length > 62_000) {
          url = canvas.toDataURL('image/jpeg', 0.8);
        }
        if (url.length > 64_000) {
          url = canvas.toDataURL('image/jpeg', 0.62);
        }
        resolve(url);
      };
      img.src = String(reader.result);
    };
    reader.readAsDataURL(file);
  });
}
