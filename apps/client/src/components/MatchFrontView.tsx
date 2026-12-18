import {
  getAugment,
  GLOBAL_CHESS960_ID,
  GLOBAL_FRIENDLY_FIRE_ID,
  GLOBAL_MINI_BISHOP_ID,
  GLOBAL_TRUE_EQUALITY_ID,
  GLOBAL_UPRISING_ID,
  hasGlobalAugment,
  type Color,
  type GameState,
  type PieceType,
} from '@chesu/engine';
import type { AvatarPieceType, PlayerAvatar, PlayerProfile } from '@chesu/protocol';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { sfx } from '../audio/sfx.js';
import { prefersReducedMotion } from '../motion/spring.js';
import { MonolithPiece } from './MonolithPiece.js';

export interface OpponentMoveSignal {
  seq: number;
  side: 'left' | 'right';
  pieceType: PieceType;
}

export interface FrontSpeechBubble {
  id: string;
  text: string;
  senderName: string;
}

interface MatchFrontViewProps {
  active: boolean;
  state: GameState;
  flipped: boolean;
  isOnline: boolean;
  localSeat: Color | null;
  opponentConnected: boolean;
  opponentProfile: PlayerProfile | null;
  voteDeadlineAtMs: number | null;
  wakeNonce: number;
  opponentLastMove: OpponentMoveSignal | null;
  frontSpeechMessage: FrontSpeechBubble | null;
  onVote: (actor: Color, agree: boolean) => void;
  onVoteTimeout: () => void;
  onVoteResolvedLookDown: () => void;
  onLookDown: () => void;
  onSendChat: (text: string) => void;
}

interface ReachState {
  active: boolean;
  side: 'left' | 'right';
  startMs: number;
  durationMs: number;
  movedSoundPlayed: boolean;
  pieceType: PieceType;
}

interface ReachPose {
  active: boolean;
  dir: -1 | 1;
  liftU: number;
  reachU: number;
  tapY: number;
  pinch: number;
  carryingPiece: boolean;
  wristLag: number;
  armAlpha: number;
  scaleFactor: number;
  headTurn: number;
  torsoLean: number;
}

const IDLE_REACH_POSE: ReachPose = {
  active: false,
  dir: 1,
  liftU: 0,
  reachU: 0,
  tapY: 0,
  pinch: 0.25,
  carryingPiece: false,
  wristLag: 0,
  armAlpha: 0,
  scaleFactor: 0.72,
  headTurn: 0,
  torsoLean: 0,
};

function computeReachPose(nowMs: number, r: ReachState, onPlacePiece: () => void): ReachPose {
  if (!r.active) return IDLE_REACH_POSE;
  const elapsed = nowMs - r.startMs;
  if (elapsed >= r.durationMs) {
    r.active = false;
    return IDLE_REACH_POSE;
  }

  const dir: -1 | 1 = r.side === 'left' ? -1 : 1;
  let reachU = 0;
  let liftU = 0;
  let tapY = 0;
  let pinch = 0.25;
  let carryingPiece = false;
  let wristLag = 0;
  let armAlpha = 1;
  let headTurn = 0;
  let torsoLean = 0;

  if (elapsed < 220) {
    const u = elapsed / 220;
    const e = u * u * (3 - 2 * u);
    armAlpha = e;
    liftU = e * 0.35;
    reachU = e * 0.12;
    torsoLean = e * 0.24;
    headTurn = dir * e * 0.5;
    pinch = 0.32 + e * 0.54;
    carryingPiece = u > 0.45;
    wristLag = -0.06 * e;
  } else if (elapsed < 640) {
    const u = (elapsed - 220) / 420;
    const e = 1 - Math.pow(1 - u, 3);
    reachU = 0.12 + 0.88 * e;
    liftU = 0.35 + 0.65 * Math.sin(u * Math.PI * 0.78);
    torsoLean = 0.24 + 0.76 * e;
    headTurn = dir * (0.5 + 0.5 * e);
    tapY = -22 * Math.sin(u * Math.PI * 0.88);
    pinch = 0.86;
    carryingPiece = true;
    wristLag = -0.16 * (1 - u);
  } else if (elapsed < 860) {
    const u = (elapsed - 640) / 220;
    reachU = 1;
    torsoLean = 1;
    headTurn = dir;
    if (u < 0.32) {
      const d = u / 0.32;
      const ed = d * d * (3 - 2 * d);
      tapY = -2 + ed * 7;
      liftU = 0.28 * (1 - ed);
      pinch = 0.86;
      carryingPiece = true;
      wristLag = 0.04 * ed;
    } else {
      const rel = (u - 0.32) / 0.68;
      const er = 1 - Math.pow(1 - rel, 2);
      tapY = 5 - er * 9;
      liftU = er * 0.18;
      pinch = 0.86 - er * 0.64;
      carryingPiece = false;
      wristLag = 0.04 + er * 0.08;
    }
    if (elapsed >= 690 && !r.movedSoundPlayed) {
      r.movedSoundPlayed = true;
      onPlacePiece();
    }
  } else {
    const u = (elapsed - 860) / 460;
    const eR = u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2;
    reachU = 1 - eR;
    torsoLean = 1 - eR;
    headTurn = dir * (1 - eR);
    liftU = 0.28 * Math.sin(u * Math.PI);
    tapY = -12 * Math.sin(u * Math.PI);
    pinch = 0.24;
    carryingPiece = false;
    wristLag = 0.16 * Math.sin(u * Math.PI);
    armAlpha = u > 0.72 ? Math.max(0, 1 - (u - 0.72) / 0.28) : 1;
  }

  return {
    active: true,
    dir,
    liftU,
    reachU,
    tapY,
    pinch,
    carryingPiece,
    wristLag,
    armAlpha,
    scaleFactor: 0.72 + 0.43 * reachU,
    headTurn,
    torsoLean,
  };
}

function drawPortraitPieceSilhouette(ctx: CanvasRenderingContext2D, piece: AvatarPieceType): void {
  ctx.fillStyle = '#333136';
  ctx.strokeStyle = '#d4cbb8';
  ctx.lineWidth = 1.5;
  ctx.lineJoin = 'round';
  ctx.beginPath();

  if (piece === 'P') {
    ctx.arc(0, -8, 6.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(-8, 15);
    ctx.quadraticCurveTo(-5, 3, -4, -1);
    ctx.lineTo(4, -1);
    ctx.quadraticCurveTo(5, 3, 8, 15);
    ctx.closePath();
  } else if (piece === 'R') {
    ctx.moveTo(-10, 15);
    ctx.lineTo(-8, -6);
    ctx.lineTo(-10, -6);
    ctx.lineTo(-10, -14);
    ctx.lineTo(-5, -14);
    ctx.lineTo(-5, -10);
    ctx.lineTo(-2, -10);
    ctx.lineTo(-2, -14);
    ctx.lineTo(2, -14);
    ctx.lineTo(2, -10);
    ctx.lineTo(5, -10);
    ctx.lineTo(5, -14);
    ctx.lineTo(10, -14);
    ctx.lineTo(10, -6);
    ctx.lineTo(8, -6);
    ctx.lineTo(10, 15);
    ctx.closePath();
  } else if (piece === 'B') {
    ctx.moveTo(-9, 15);
    ctx.quadraticCurveTo(-8, 2, -5, -4);
    ctx.quadraticCurveTo(0, -14, 0, -15);
    ctx.quadraticCurveTo(0, -14, 5, -4);
    ctx.quadraticCurveTo(8, 2, 9, 15);
    ctx.closePath();
  } else if (piece === 'Q') {
    ctx.moveTo(-10, 15);
    ctx.lineTo(-12, -8);
    ctx.lineTo(-5, -1);
    ctx.lineTo(-2, -13);
    ctx.lineTo(0, -15);
    ctx.lineTo(2, -13);
    ctx.lineTo(5, -1);
    ctx.lineTo(12, -8);
    ctx.lineTo(10, 15);
    ctx.closePath();
  } else if (piece === 'K') {
    ctx.moveTo(-9, 15);
    ctx.lineTo(-9, -2);
    ctx.lineTo(-4, -8);
    ctx.lineTo(4, -8);
    ctx.lineTo(9, -2);
    ctx.lineTo(9, 15);
    ctx.closePath();
  } else {
    // Knight default
    ctx.moveTo(-10, 15);
    ctx.lineTo(-7, -1);
    ctx.lineTo(-12, -5);
    ctx.lineTo(-5, -14);
    ctx.lineTo(5, -13);
    ctx.lineTo(10, -2);
    ctx.lineTo(4, 3);
    ctx.lineTo(9, 15);
    ctx.closePath();
  }

  ctx.fill();
  ctx.stroke();

  if (piece === 'K') {
    ctx.beginPath();
    ctx.moveTo(0, -15);
    ctx.lineTo(0, -8);
    ctx.moveTo(-3.5, -12);
    ctx.lineTo(3.5, -12);
    ctx.stroke();
  }

  ctx.fillStyle = '#252326';
  ctx.fillRect(-13, 15, 26, 4);
}

function drawTapedPortrait(
  ctx: CanvasRenderingContext2D,
  lightBiasX: number,
  avatar: PlayerAvatar | undefined,
  loadedImage: HTMLImageElement | null
): void {
  ctx.save();
  ctx.rotate(-0.044);

  // Soft cast shadow onto grey face cheekbones
  ctx.fillStyle = 'rgba(4, 4, 6, 0.58)';
  ctx.beginPath();
  ctx.moveTo(-36, -34);
  ctx.lineTo(40, -35);
  ctx.lineTo(38, 43);
  ctx.lineTo(-34, 42);
  ctx.closePath();
  ctx.fill();

  // Slightly curved trapezoidal warm paper conforming over face
  ctx.beginPath();
  ctx.moveTo(-38, -37);
  ctx.lineTo(38, -38);
  ctx.quadraticCurveTo(40, 0, 36, 39);
  ctx.lineTo(-36, 38);
  ctx.quadraticCurveTo(-40, 0, -38, -37);
  ctx.closePath();

  const paperGrad = ctx.createLinearGradient(0, -38, 0, 39);
  paperGrad.addColorStop(0, '#e8dec9');
  paperGrad.addColorStop(0.55, '#cfc3ad');
  paperGrad.addColorStop(1, '#a99c87');
  ctx.fillStyle = paperGrad;
  ctx.fill();

  // Subtle cylindrical paper edge shading
  const curlGrad = ctx.createLinearGradient(-39, 0, 39, 0);
  curlGrad.addColorStop(0, 'rgba(18, 14, 10, 0.24)');
  curlGrad.addColorStop(0.22 + lightBiasX * 0.002, 'rgba(255, 248, 232, 0.06)');
  curlGrad.addColorStop(0.55 + lightBiasX * 0.002, 'rgba(255, 248, 232, 0.12)');
  curlGrad.addColorStop(1, 'rgba(18, 14, 10, 0.28)');
  ctx.fillStyle = curlGrad;
  ctx.fill();

  // Enlarged 1x1 portrait photo leaving a slim outer paper border
  ctx.fillStyle = '#1b1a1d';
  ctx.fillRect(-33, -32, 66, 66);

  ctx.save();
  ctx.beginPath();
  ctx.rect(-33, -32, 66, 66);
  ctx.clip();
  if (avatar?.kind === 'image' && loadedImage && loadedImage.complete && loadedImage.naturalWidth > 0) {
    const minSide = Math.min(loadedImage.naturalWidth, loadedImage.naturalHeight);
    const sx = (loadedImage.naturalWidth - minSide) / 2;
    const sy = (loadedImage.naturalHeight - minSide) / 2;
    ctx.drawImage(loadedImage, sx, sy, minSide, minSide, -33, -32, 66, 66);
  } else {
    ctx.translate(0, 1);
    ctx.scale(1.48, 1.48);
    drawPortraitPieceSilhouette(
      ctx,
      avatar?.kind === 'piece' && avatar.pieceType ? avatar.pieceType : 'N'
    );
  }
  ctx.restore();

  ctx.strokeStyle = 'rgba(32, 28, 24, 0.36)';
  ctx.lineWidth = 0.9;
  ctx.strokeRect(-33, -32, 66, 66);

  // One translucent torn masking tape strip holding top edge onto forehead
  ctx.save();
  ctx.translate(1, -37);
  ctx.rotate(-0.1);

  ctx.fillStyle = 'rgba(4, 4, 6, 0.34)';
  ctx.fillRect(-15, 2, 30, 10);

  ctx.beginPath();
  ctx.moveTo(-15, -5);
  ctx.lineTo(15, -5);
  ctx.lineTo(14, -1.5);
  ctx.lineTo(16, 1);
  ctx.lineTo(14, 3.5);
  ctx.lineTo(15, 6);
  ctx.lineTo(-15, 6);
  ctx.lineTo(-14, 2.5);
  ctx.lineTo(-16, 0);
  ctx.lineTo(-14, -2.5);
  ctx.closePath();
  const tapeGrad = ctx.createLinearGradient(0, -5, 0, 6);
  tapeGrad.addColorStop(0, 'rgba(236, 222, 186, 0.76)');
  tapeGrad.addColorStop(1, 'rgba(196, 179, 142, 0.62)');
  ctx.fillStyle = tapeGrad;
  ctx.fill();
  ctx.restore();

  ctx.restore();
}

function drawOpponentBack(
  cv: HTMLCanvasElement,
  w: number,
  h: number,
  nowMs: number,
  pose: ReachPose,
  lampOn: boolean,
  oppDisconnected: boolean,
  panX: number,
  panY: number,
  avatar: PlayerAvatar | undefined,
  loadedImage: HTMLImageElement | null
): void {
  const ctx = cv.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, w, h);

  const alpha = !lampOn ? 0.03 : oppDisconnected ? 0.38 : 1;
  if (alpha <= 0.03) return;

  const tableY = Math.round(h * 0.54);
  const figScale = Math.max(0.84, Math.min(1.16, h / 780));
  const cx = w * 0.5 - panX * 14;
  const tSec = nowMs * 0.001;
  const oppBreath = Math.sin(tSec * 1.25 + 1.1) * 2.2;
  const lampPhase = Math.sin(tSec * ((Math.PI * 2) / 5.8));
  const lightBiasX = lampPhase * 22;

  const scaleBody = figScale * (1 + pose.torsoLean * 0.045);
  const shiftX = pose.headTurn * 6 * figScale;
  const shiftY = -panY * 7 + oppBreath + pose.torsoLean * 10 * figScale;

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.translate(cx + shiftX, tableY + shiftY);
  ctx.scale(scaleBody, scaleBody);

  // 1. Resting & active upper arms emerging behind shoulders
  ([-1, 1] as const).forEach((sideDir) => {
    const isReachingSide = pose.active && pose.dir === sideDir;
    const shoulderX = sideDir * 112;
    const shoulderY = isReachingSide ? -65 - pose.liftU * 4 : -66;
    const lowerX = isReachingSide ? sideDir * 130 : sideDir * 144;
    const lowerY = isReachingSide ? 18 : 26;

    ctx.beginPath();
    ctx.moveTo(shoulderX - sideDir * 18, shoulderY);
    ctx.quadraticCurveTo(shoulderX + sideDir * 24, shoulderY + 12, lowerX + sideDir * 17, lowerY);
    ctx.lineTo(lowerX - sideDir * 17, lowerY + 6);
    ctx.quadraticCurveTo(shoulderX - sideDir * 12, shoulderY + 34, shoulderX - sideDir * 18, shoulderY);
    ctx.closePath();

    const armGrad = ctx.createLinearGradient(0, shoulderY, 0, lowerY + 12);
    armGrad.addColorStop(0, isReachingSide ? '#5c5750' : '#514e4a');
    armGrad.addColorStop(0.55, isReachingSide ? '#37373c' : '#2b2c31');
    armGrad.addColorStop(1, isReachingSide ? '#222328' : '#101115');
    ctx.fillStyle = armGrad;
    ctx.fill();
  });

  // 2. Sculptural Chiaroscuro Torso & Broad Sloped Shoulders
  ctx.beginPath();
  ctx.moveTo(-152, 28);
  ctx.quadraticCurveTo(-148, -56, -112, -74);
  ctx.quadraticCurveTo(-68, -94, -24, -104);
  ctx.lineTo(24, -104);
  ctx.quadraticCurveTo(68, -94, 112, -74);
  ctx.quadraticCurveTo(148, -56, 152, 28);
  ctx.closePath();

  const torsoGrad = ctx.createRadialGradient(lightBiasX * 0.45, -104, 14, 0, -34, 195);
  torsoGrad.addColorStop(0, pose.active ? '#7e7568' : '#716a60');
  torsoGrad.addColorStop(0.45, '#424348');
  torsoGrad.addColorStop(0.82, '#1a1b20');
  torsoGrad.addColorStop(1, '#090a0c');
  ctx.fillStyle = torsoGrad;
  ctx.fill();

  const cleftGrad = ctx.createLinearGradient(0, -104, 0, -48);
  cleftGrad.addColorStop(0, 'rgba(6, 6, 8, 0.56)');
  cleftGrad.addColorStop(1, 'rgba(6, 6, 8, 0)');
  ctx.fillStyle = cleftGrad;
  ctx.beginPath();
  ctx.moveTo(-26, -104);
  ctx.quadraticCurveTo(0, -68, 26, -104);
  ctx.closePath();
  ctx.fill();

  const rimGrad = ctx.createLinearGradient(-115, -72, 115, -72);
  rimGrad.addColorStop(0, 'rgba(255, 222, 152, 0)');
  rimGrad.addColorStop(0.28, 'rgba(255, 222, 152, 0.24)');
  rimGrad.addColorStop(0.5 + lampPhase * 0.14, 'rgba(255, 232, 174, 0.36)');
  rimGrad.addColorStop(0.72, 'rgba(255, 222, 152, 0.24)');
  rimGrad.addColorStop(1, 'rgba(255, 222, 152, 0)');
  ctx.strokeStyle = rimGrad;
  ctx.lineWidth = 3.2;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-116, -71);
  ctx.quadraticCurveTo(-52, -96, -24, -103);
  ctx.moveTo(24, -103);
  ctx.quadraticCurveTo(52, -96, 116, -71);
  ctx.stroke();

  // 3. Recessed Neck Column
  const neckGrad = ctx.createLinearGradient(0, -134, 0, -96);
  neckGrad.addColorStop(0, '#141418');
  neckGrad.addColorStop(0.55, '#3b3a3e');
  neckGrad.addColorStop(1, '#4b494d');
  ctx.fillStyle = neckGrad;
  ctx.beginPath();
  ctx.moveTo(-20, -132);
  ctx.lineTo(20, -132);
  ctx.quadraticCurveTo(23, -108, 26, -96);
  ctx.quadraticCurveTo(0, -90, -26, -96);
  ctx.quadraticCurveTo(-23, -108, -20, -132);
  ctx.closePath();
  ctx.fill();

  // 4. Sculpted Cranial Head
  ctx.save();
  ctx.translate(0, -166);
  ctx.rotate(pose.headTurn * 0.068 + lampPhase * 0.008);

  ctx.beginPath();
  ctx.moveTo(0, -54);
  ctx.bezierCurveTo(34, -54, 44, -26, 41, 4);
  ctx.bezierCurveTo(38, 28, 22, 48, 0, 51);
  ctx.bezierCurveTo(-22, 48, -38, 28, -41, 4);
  ctx.bezierCurveTo(-44, -26, -34, -54, 0, -54);
  ctx.closePath();

  const headGrad = ctx.createRadialGradient(lightBiasX * 0.35, -36, 8, 0, -6, 68);
  headGrad.addColorStop(0, '#857c6f');
  headGrad.addColorStop(0.48, '#4e4d52');
  headGrad.addColorStop(0.86, '#1f2025');
  headGrad.addColorStop(1, '#101115');
  ctx.fillStyle = headGrad;
  ctx.fill();

  ctx.strokeStyle = 'rgba(255, 226, 158, 0.34)';
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.arc(0, -10, 42, -Math.PI * 0.78, -Math.PI * 0.22);
  ctx.stroke();

  const jawShade = ctx.createLinearGradient(0, 22, 0, 52);
  jawShade.addColorStop(0, 'rgba(6, 6, 8, 0)');
  jawShade.addColorStop(1, 'rgba(6, 6, 8, 0.62)');
  ctx.fillStyle = jawShade;
  ctx.fill();

  ctx.translate(0, 4);
  drawTapedPortrait(ctx, lightBiasX, avatar, loadedImage);

  ctx.restore();
  ctx.restore();
}

function drawCurledFinger(
  ctx: CanvasRenderingContext2D,
  x0: number,
  y0: number,
  cx: number,
  cy: number,
  x1: number,
  y1: number,
  w0: number,
  w1: number,
  cTop: string,
  cBot: string
): void {
  const t0x = cx - x0;
  const t0y = cy - y0;
  const l0 = Math.max(1, Math.hypot(t0x, t0y));
  const n0x = -t0y / l0;
  const n0y = t0x / l0;

  const tmx = x1 - x0;
  const tmy = y1 - y0;
  const lm = Math.max(1, Math.hypot(tmx, tmy));
  const nmx = -tmy / lm;
  const nmy = tmx / lm;

  const t1x = x1 - cx;
  const t1y = y1 - cy;
  const l1 = Math.max(1, Math.hypot(t1x, t1y));
  const n1x = -t1y / l1;
  const n1y = t1x / l1;

  const a0x = x0 + n0x * w0;
  const a0y = y0 + n0y * w0;
  const amx = 0.25 * x0 + 0.5 * cx + 0.25 * x1 + nmx * ((w0 + w1) * 0.54);
  const amy = 0.25 * y0 + 0.5 * cy + 0.25 * y1 + nmy * ((w0 + w1) * 0.54);
  const a1x = x1 + n1x * w1;
  const a1y = y1 + n1y * w1;

  const b0x = x0 - n0x * w0;
  const b0y = y0 - n0y * w0;
  const bmx = 0.25 * x0 + 0.5 * cx + 0.25 * x1 - nmx * ((w0 + w1) * 0.54);
  const bmy = 0.25 * y0 + 0.5 * cy + 0.25 * y1 - nmy * ((w0 + w1) * 0.54);
  const b1x = x1 - n1x * w1;
  const b1y = y1 - n1y * w1;

  const acx = 2 * amx - 0.5 * (a0x + a1x);
  const acy = 2 * amy - 0.5 * (a0y + a1y);
  const bcx = 2 * bmx - 0.5 * (b0x + b1x);
  const bcy = 2 * bmy - 0.5 * (b0y + b1y);

  const g = ctx.createLinearGradient(x0, y0, x1, y1);
  g.addColorStop(0, cTop);
  g.addColorStop(0.55, '#46454b');
  g.addColorStop(1, cBot);
  ctx.fillStyle = g;

  ctx.beginPath();
  ctx.moveTo(a0x, a0y);
  ctx.quadraticCurveTo(acx, acy, a1x, a1y);
  ctx.arc(x1, y1, w1, Math.atan2(n1y, n1x), Math.atan2(-n1y, -n1x), true);
  ctx.quadraticCurveTo(bcx, bcy, b0x, b0y);
  ctx.closePath();
  ctx.fill();
}

function drawHeldChessPiece(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  topRimColor: string
): void {
  ctx.save();
  ctx.translate(x, y);

  ctx.fillStyle = '#0c0d10';
  ctx.beginPath();
  ctx.ellipse(0, 4.5, 7.2, 3.1, 0, 0, Math.PI * 2);
  ctx.fill();

  const pg = ctx.createLinearGradient(-4, -13, 5, 4);
  pg.addColorStop(0, '#3e3d42');
  pg.addColorStop(0.55, '#191a1f');
  pg.addColorStop(1, '#0b0c0f');
  ctx.fillStyle = pg;
  ctx.beginPath();
  ctx.moveTo(-6.2, 3.8);
  ctx.quadraticCurveTo(-4.8, 0.5, -2.9, -4.8);
  ctx.lineTo(-3.4, -7.2);
  ctx.quadraticCurveTo(-4.8, -10.5, 0, -13.2);
  ctx.quadraticCurveTo(4.8, -10.5, 3.4, -7.2);
  ctx.lineTo(2.9, -4.8);
  ctx.quadraticCurveTo(4.8, 0.5, 6.2, 3.8);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = topRimColor;
  ctx.lineWidth = 0.9;
  ctx.beginPath();
  ctx.arc(0, -10.2, 2.7, -Math.PI * 0.85, -Math.PI * 0.15);
  ctx.stroke();

  ctx.restore();
}

function drawSculptedHand(
  ctx: CanvasRenderingContext2D,
  wx: number,
  wy: number,
  dir: -1 | 1,
  S: number,
  pinch: number,
  lightNorm: number,
  carryingPiece: boolean,
  wristLag: number
): void {
  const medial = -dir;
  const lateral = dir;
  const openSpread = 1 - pinch;

  ctx.save();
  ctx.translate(wx, wy);
  ctx.rotate(dir * 0.08 + wristLag * dir * 0.55);
  ctx.scale(S, S);

  const lit = lightNorm > 0.35;
  const topC = lit ? '#8e8170' : '#656059';
  const botC = '#18191e';

  if (carryingPiece) {
    drawHeldChessPiece(
      ctx,
      medial * 2.4,
      24.5,
      lit ? 'rgba(255, 224, 168, 0.32)' : 'rgba(210, 200, 182, 0.18)'
    );
  }

  drawCurledFinger(
    ctx,
    lateral * 11.2,
    10.2,
    lateral * 11.8,
    17.5,
    lateral * (8.6 + openSpread * 1.4),
    23.0,
    3.5,
    2.3,
    '#404046',
    '#141519'
  );
  drawCurledFinger(
    ctx,
    lateral * 6.4,
    12.2,
    lateral * 6.8,
    20.5,
    lateral * (4.4 + openSpread * 1.3),
    27.5,
    4.0,
    2.5,
    '#58565b',
    '#17181c'
  );

  const domeGrad = ctx.createLinearGradient(medial * 11, -3, lateral * 11, 12);
  domeGrad.addColorStop(0, lit ? '#8e8170' : '#656059');
  domeGrad.addColorStop(0.48, lit ? '#6c645b' : '#4a494e');
  domeGrad.addColorStop(1, botC);
  ctx.fillStyle = domeGrad;
  ctx.beginPath();
  ctx.moveTo(medial * 9.8, -5.0);
  ctx.quadraticCurveTo(0, -6.5, lateral * 9.8, -4.5);
  ctx.quadraticCurveTo(lateral * 11.4, 2.5, lateral * 11.8, 10.8);
  ctx.quadraticCurveTo(lateral * 6.0, 14.2, 0, 14.5);
  ctx.quadraticCurveTo(medial * 6.8, 14.0, medial * 11.6, 10.2);
  ctx.quadraticCurveTo(medial * 11.0, 2.0, medial * 9.8, -5.0);
  ctx.closePath();
  ctx.fill();

  const knuckleHighlight = ctx.createLinearGradient(medial * 11, 8, lateral * 11, 12);
  knuckleHighlight.addColorStop(0, 'rgba(255, 224, 166, 0.24)');
  knuckleHighlight.addColorStop(0.45, 'rgba(255, 224, 166, 0.18)');
  knuckleHighlight.addColorStop(1, 'rgba(255, 224, 166, 0.04)');
  ctx.strokeStyle = knuckleHighlight;
  ctx.lineWidth = 2.1;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(medial * 8.5, 10.5);
  ctx.quadraticCurveTo(0, 13.2, lateral * 10.5, 10.2);
  ctx.stroke();

  const underKnuckle = ctx.createLinearGradient(0, 11, 0, 18);
  underKnuckle.addColorStop(0, 'rgba(8, 8, 10, 0.34)');
  underKnuckle.addColorStop(1, 'rgba(8, 8, 10, 0)');
  ctx.fillStyle = underKnuckle;
  ctx.beginPath();
  ctx.ellipse(0, 14, 11.5, 3.8, 0, 0, Math.PI * 2);
  ctx.fill();

  drawCurledFinger(
    ctx,
    lateral * 1.4,
    13.2,
    lateral * 0.4,
    22.8,
    medial * (1.2 - openSpread * 1.2),
    30.8 - openSpread * 2.2,
    4.4,
    2.7,
    topC,
    '#18191e'
  );
  drawCurledFinger(
    ctx,
    medial * 5.6,
    12.2,
    medial * (6.2 + openSpread * 1.5),
    21.8,
    medial * (4.1 - openSpread * 2.4),
    28.8 - openSpread * 1.8,
    4.2,
    2.6,
    lit ? '#968976' : '#6b655e',
    '#1a1b20'
  );
  drawCurledFinger(
    ctx,
    medial * 10.6,
    3.2,
    medial * 14.5,
    13.5,
    medial * (6.8 + openSpread * 4.4),
    23.6,
    4.8,
    2.8,
    topC,
    '#191a20'
  );

  ctx.restore();
}

function unitNorm(dx: number, dy: number): { x: number; y: number } {
  const len = Math.max(1, Math.hypot(dx, dy));
  return { x: -dy / len, y: dx / len };
}

function drawOpponentHand(
  cv: HTMLCanvasElement,
  scratch: HTMLCanvasElement,
  w: number,
  h: number,
  dpr: number,
  pose: ReachPose,
  lampOn: boolean,
  isVoting: boolean,
  oppDisconnected: boolean,
  panX: number,
  panY: number,
  visionEl: HTMLDivElement | null,
  boardEl: HTMLDivElement | null
): void {
  const ctx = cv.getContext('2d');
  if (!ctx) return;
  ctx.clearRect(0, 0, w, h);

  if (!lampOn || !pose.active || pose.armAlpha <= 0.01) return;

  const tableY = Math.round(h * 0.54);
  const horizonY = tableY - panY * 11;
  const figScale = Math.max(0.84, Math.min(1.16, h / 780));
  const oppCx = w * 0.5 - panX * 14;
  const tblCx = w * 0.5 - panX * 20;
  const tSec = performance.now() * 0.001;
  const oppBreath = Math.sin(tSec * 1.25 + 1.1) * 2.2;
  const scaleBody = figScale * (1 + pose.torsoLean * 0.045);
  const oppShiftX = pose.headTurn * 6 * figScale;
  const oppShiftY = -panY * 7 + oppBreath + pose.torsoLean * 10 * figScale;
  const dir = pose.dir;

  const shoulderX = oppCx + oppShiftX + dir * 114 * scaleBody;
  const shoulderY = tableY + oppShiftY - 56 * scaleBody;
  const elbowX = oppCx + oppShiftX + dir * (135 - 8 * pose.reachU) * scaleBody;
  const elbowY = horizonY + 8 * figScale - 16 * pose.liftU * figScale;
  const restX = oppCx + oppShiftX + dir * 124 * scaleBody;
  const restY = horizonY + 2;

  let targetX = tblCx + dir * (isVoting ? 88 : 78) * figScale;
  let targetY = horizonY + (isVoting ? 132 : 114) * figScale;
  if (!isVoting && visionEl && boardEl) {
    const vRect = visionEl.getBoundingClientRect();
    const bRect = boardEl.getBoundingClientRect();
    if (vRect.width > 0 && bRect.width > 0) {
      const sx = w / vRect.width;
      const sy = h / vRect.height;
      targetX = (bRect.left - vRect.left) * sx + bRect.width * sx * (dir < 0 ? 0.27 : 0.73);
      targetY = (bRect.top - vRect.top) * sy + bRect.height * sy * 0.56;
    }
  }

  const handScale = pose.scaleFactor * figScale;
  const wristTargetX = targetX - dir * 2 * figScale;
  const wristTargetY = targetY - 26 * handScale;
  const wx = restX + (wristTargetX - restX) * pose.reachU;
  const wy = restY + (wristTargetY - restY) * pose.reachU + pose.tapY * figScale;

  // Grounded contact shadow clipped onto tabletop surface
  ctx.save();
  ctx.globalAlpha = (oppDisconnected ? 0.38 : 1) * pose.armAlpha;
  ctx.beginPath();
  ctx.rect(0, horizonY, w, h - horizonY);
  ctx.clip();

  const clearance = Math.max(2, -pose.tapY + pose.liftU * 24);
  const contactAlpha = Math.max(0.14, 0.54 - clearance * 0.011);
  const fingerShadowY = restY + (targetY - restY) * pose.reachU + 6 * figScale;
  const shadowBlurScale = 1 + clearance * 0.016;
  ctx.fillStyle = `rgba(4, 2, 1, ${(contactAlpha * 0.65).toFixed(3)})`;
  ctx.beginPath();
  ctx.ellipse(
    wx + dir * 2,
    fingerShadowY,
    21 * handScale * shadowBlurScale,
    8.5 * handScale * shadowBlurScale,
    dir * 0.1,
    0,
    Math.PI * 2
  );
  ctx.fill();

  ctx.fillStyle = `rgba(4, 2, 1, ${(contactAlpha * 0.9).toFixed(3)})`;
  ctx.beginPath();
  ctx.ellipse(wx + dir * 1, fingerShadowY, 11 * handScale, 4.5 * handScale, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  if (scratch.width !== cv.width || scratch.height !== cv.height) {
    scratch.width = cv.width;
    scratch.height = cv.height;
  }
  const sctx = scratch.getContext('2d');
  if (!sctx) return;
  sctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  sctx.clearRect(0, 0, w, h);

  const handRot = dir * 0.08 + pose.wristLag * dir * 0.55;
  const wxEnd = wx - Math.sin(handRot) * 6 * handScale;
  const wyEnd = wy + Math.cos(handRot) * 6 * handScale;

  const rShoulder = 22 * scaleBody;
  const rElbow = 15.0 * figScale * (0.88 + 0.12 * pose.scaleFactor);
  const rWrist = 9.9 * handScale;
  const steps = 18;
  const outerPts: Array<{ x: number; y: number }> = [];
  const innerPts: Array<{ x: number; y: number }> = [];

  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const mt = 1 - t;
    const px = mt * mt * shoulderX + 2 * mt * t * elbowX + t * t * wxEnd;
    const py = mt * mt * shoulderY + 2 * mt * t * elbowY + t * t * wyEnd;
    const tx = 2 * mt * (elbowX - shoulderX) + 2 * t * (wxEnd - elbowX);
    const ty = 2 * mt * (elbowY - shoulderY) + 2 * t * (wyEnd - elbowY);
    const n = unitNorm(tx, ty);
    const rad = mt * mt * rShoulder + 2 * mt * t * rElbow + t * t * rWrist;
    outerPts.push({ x: px + n.x * rad, y: py + n.y * rad });
    innerPts.push({ x: px - n.x * rad, y: py - n.y * rad });
  }

  sctx.save();
  sctx.beginPath();
  sctx.moveTo(outerPts[0]!.x, outerPts[0]!.y);
  for (let i = 1; i < outerPts.length; i++) {
    sctx.lineTo(outerPts[i]!.x, outerPts[i]!.y);
  }
  for (let i = innerPts.length - 1; i >= 0; i--) {
    sctx.lineTo(innerPts[i]!.x, innerPts[i]!.y);
  }
  sctx.closePath();

  const longGrad = sctx.createLinearGradient(shoulderX, shoulderY, wx, wy);
  longGrad.addColorStop(0, '#5a554f');
  longGrad.addColorStop(0.32, '#3a3a40');
  longGrad.addColorStop(0.68, pose.reachU > 0.35 ? '#615a52' : '#4a494e');
  longGrad.addColorStop(1, pose.reachU > 0.35 ? '#7b7063' : '#525055');
  sctx.fillStyle = longGrad;
  sctx.fill();

  sctx.clip();
  const elbowNorm = unitNorm(wxEnd - shoulderX, wyEnd - shoulderY);
  const medialSign = dir > 0 ? 1 : -1;
  const transGrad = sctx.createLinearGradient(
    elbowX + elbowNorm.x * rElbow * medialSign,
    elbowY + elbowNorm.y * rElbow * medialSign,
    elbowX - elbowNorm.x * rElbow * medialSign,
    elbowY - elbowNorm.y * rElbow * medialSign
  );
  transGrad.addColorStop(0, 'rgba(255, 224, 168, 0.22)');
  transGrad.addColorStop(0.45, 'rgba(40, 40, 46, 0)');
  transGrad.addColorStop(1, 'rgba(8, 8, 11, 0.60)');
  sctx.fillStyle = transGrad;
  sctx.fillRect(0, 0, w, h);
  sctx.restore();

  drawSculptedHand(
    sctx,
    wx,
    wy,
    dir,
    handScale,
    pose.pinch,
    pose.reachU,
    pose.carryingPiece,
    pose.wristLag
  );

  sctx.save();
  sctx.globalCompositeOperation = 'destination-out';
  const fGrad = sctx.createLinearGradient(0, shoulderY - 26, 0, horizonY + 8);
  fGrad.addColorStop(0, 'rgba(0, 0, 0, 1)');
  fGrad.addColorStop(0.45, 'rgba(0, 0, 0, 0.82)');
  fGrad.addColorStop(0.82, 'rgba(0, 0, 0, 0.18)');
  fGrad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  sctx.fillStyle = fGrad;
  sctx.fillRect(0, 0, w, horizonY + 12);
  sctx.restore();

  ctx.save();
  ctx.globalAlpha = (oppDisconnected ? 0.38 : 1) * pose.armAlpha;
  ctx.drawImage(scratch, 0, 0, w, h);
  ctx.restore();
}

export const MatchFrontView: React.FC<MatchFrontViewProps> = ({
  active,
  state,
  flipped,
  isOnline,
  localSeat,
  opponentConnected,
  opponentProfile,
  voteDeadlineAtMs,
  wakeNonce,
  opponentLastMove,
  frontSpeechMessage,
  onVote,
  onVoteTimeout,
  onVoteResolvedLookDown,
  onLookDown,
  onSendChat,
}) => {
  const [lampOn, setLampOn] = useState(false);
  const [eyelidState, setEyelidState] = useState<'closed' | 'opening' | 'open'>('open');
  const [drowsy, setDrowsy] = useState(false);
  const [sheetDealt, setSheetDealt] = useState(false);
  const [voteOutcome, setVoteOutcome] = useState<'idle' | 'accepted' | 'rejected'>('idle');
  const [remainingSec, setRemainingSec] = useState<number>(20);
  const [chatText, setChatText] = useState('');

  const visionRef = useRef<HTMLDivElement | null>(null);
  const camInnerRef = useRef<HTMLDivElement | null>(null);
  const bgPlaneRef = useRef<HTMLDivElement | null>(null);
  const tblPlaneRef = useRef<HTMLDivElement | null>(null);
  const backCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const handCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const miniBoardRef = useRef<HTMLDivElement | null>(null);
  const scratchCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const canvasMetricsRef = useRef<{ w: number; h: number; dpr: number }>({ w: 1280, h: 760, dpr: 1 });

  const panRef = useRef({ x: 0, y: 0, tx: 0, ty: 0 });
  const reachRef = useRef<ReachState>({
    active: false,
    side: 'right',
    startMs: 0,
    durationMs: 1320,
    movedSoundPlayed: false,
    pieceType: 'P',
  });
  const loadedAvatarImgRef = useRef<HTMLImageElement | null>(null);
  const loadedAvatarSrcRef = useRef<string | null>(null);
  const lastWakeNonceRef = useRef<number>(-1);
  const prevVoteAugIdRef = useRef<string | null>(null);
  const timeoutFiredRef = useRef(false);
  const lastTickSecRef = useRef<number | null>(null);

  const onVoteTimeoutRef = useRef(onVoteTimeout);
  onVoteTimeoutRef.current = onVoteTimeout;
  const onVoteResolvedLookDownRef = useRef(onVoteResolvedLookDown);
  onVoteResolvedLookDownRef.current = onVoteResolvedLookDown;

  const isVoting = state.phase === 'GLOBAL_VOTE' && state.globalVote !== null;

  // Preload custom image avatar if present
  useEffect(() => {
    const avatar = opponentProfile?.avatar;
    if (avatar?.kind === 'image' && avatar.dataUrl) {
      if (loadedAvatarSrcRef.current === avatar.dataUrl) return;
      loadedAvatarSrcRef.current = avatar.dataUrl;
      const img = new Image();
      img.src = avatar.dataUrl;
      loadedAvatarImgRef.current = img;
    } else {
      loadedAvatarSrcRef.current = null;
      loadedAvatarImgRef.current = null;
    }
  }, [opponentProfile?.avatar]);

  const statePhaseRef = useRef(state.phase);
  statePhaseRef.current = state.phase;

  // Wake-up eyelid & tungsten ceiling lamp sequence on each new match / rematch
  useEffect(() => {
    if (wakeNonce <= 0 || lastWakeNonceRef.current === wakeNonce) return;
    const prevNonce = lastWakeNonceRef.current;
    lastWakeNonceRef.current = wakeNonce;

    let wakeCompleted = false;
    const timers: ReturnType<typeof setTimeout>[] = [];
    const reduced = prefersReducedMotion();
    timeoutFiredRef.current = false;
    lastTickSecRef.current = null;
    setVoteOutcome('idle');

    if (reduced) {
      wakeCompleted = true;
      setEyelidState('open');
      setDrowsy(false);
      setLampOn(true);
      setSheetDealt(statePhaseRef.current === 'GLOBAL_VOTE');
      sfx.playLampSwitch(true);
      if (statePhaseRef.current !== 'GLOBAL_VOTE') {
        timers.push(setTimeout(() => onVoteResolvedLookDownRef.current(), 650));
      }
      return () => {
        timers.forEach(clearTimeout);
      };
    }

    setEyelidState('closed');
    setDrowsy(true);
    setLampOn(false);
    setSheetDealt(false);

    timers.push(
      setTimeout(() => {
        setEyelidState('open');
      }, 130)
    );
    timers.push(
      setTimeout(() => {
        wakeCompleted = true;
        setLampOn(true);
        setDrowsy(false);
        sfx.playLampSwitch(true);
      }, 640)
    );

    if (statePhaseRef.current === 'GLOBAL_VOTE') {
      timers.push(
        setTimeout(() => {
          setSheetDealt(true);
          sfx.playCardSnap(0);
        }, 780)
      );
    }

    if (statePhaseRef.current !== 'GLOBAL_VOTE') {
      timers.push(
        setTimeout(() => {
          onVoteResolvedLookDownRef.current();
        }, 1650)
      );
    }

    return () => {
      timers.forEach(clearTimeout);
      if (!wakeCompleted) {
        lastWakeNonceRef.current = prevNonce;
      }
    };
  }, [wakeNonce]);

  // Safety reveal when raising camera mid-match via Look-Up (^)
  useEffect(() => {
    if (!active || wakeNonce <= 0) return;
    if (lastWakeNonceRef.current === wakeNonce && voteOutcome === 'idle' && state.phase !== 'GLOBAL_VOTE') {
      setEyelidState('open');
      setDrowsy(false);
      setLampOn(true);
    }
  }, [active, state.phase, voteOutcome, wakeNonce]);

  // Global Vote countdown timer (20s)
  useEffect(() => {
    if (!isVoting) {
      timeoutFiredRef.current = false;
      return;
    }
    const deadline = voteDeadlineAtMs ?? Date.now() + 20_000;
    const update = () => {
      const rem = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
      setRemainingSec(rem);
      if (rem > 0 && rem <= 5 && lastTickSecRef.current !== rem) {
        lastTickSecRef.current = rem;
        sfx.playVoteTick(true);
      }
      if (rem <= 0 && !timeoutFiredRef.current) {
        timeoutFiredRef.current = true;
        onVoteTimeoutRef.current();
      }
    };
    update();
    const id = window.setInterval(update, 250);
    return () => window.clearInterval(id);
  }, [isVoting, voteDeadlineAtMs]);

  // Observe Global Vote resolution -> golden sweep ('선택됨') -> lamp off -> dark beat -> look down
  useEffect(() => {
    const curVoteAugId = state.phase === 'GLOBAL_VOTE' && state.globalVote ? state.globalVote.augmentId : null;
    const prevVoteAugId = prevVoteAugIdRef.current;
    prevVoteAugIdRef.current = curVoteAugId;

    if (!prevVoteAugId || curVoteAugId !== null || !active) {
      return;
    }

    const accepted = hasGlobalAugment(state, prevVoteAugId);
    const timers: ReturnType<typeof setTimeout>[] = [];

    if (accepted) {
      setVoteOutcome('accepted');
      sfx.playGlobalConsent();
      timers.push(
        setTimeout(() => {
          setLampOn(false);
          sfx.playLampSwitch(false);
        }, 1150)
      );
      timers.push(
        setTimeout(() => {
          setVoteOutcome('idle');
          onVoteResolvedLookDownRef.current();
          setTimeout(() => setLampOn(true), 240);
        }, 1680)
      );
    } else {
      setVoteOutcome('rejected');
      timers.push(
        setTimeout(() => {
          setLampOn(false);
          sfx.playLampSwitch(false);
        }, 420)
      );
      timers.push(
        setTimeout(() => {
          setVoteOutcome('idle');
          onVoteResolvedLookDownRef.current();
          setTimeout(() => setLampOn(true), 240);
        }, 880)
      );
    }

    return () => {
      timers.forEach(clearTimeout);
    };
  }, [active, state]);

  // Trigger opponent arm reach when move sequence increments
  const lastMoveSeqRef = useRef<number>(0);
  useEffect(() => {
    if (!opponentLastMove || opponentLastMove.seq === lastMoveSeqRef.current) return;
    lastMoveSeqRef.current = opponentLastMove.seq;
    if (!active) return;
    reachRef.current = {
      active: true,
      side: opponentLastMove.side,
      startMs: performance.now(),
      durationMs: 1320,
      movedSoundPlayed: false,
      pieceType: opponentLastMove.pieceType,
    };
  }, [active, opponentLastMove]);

  // Damped mouse parallax & opponent HiDPI rAF canvas loop
  useEffect(() => {
    if (!active) return;

    const handlePointerMove = (e: MouseEvent) => {
      const nx = (e.clientX / Math.max(1, window.innerWidth) - 0.5) * 2;
      const ny = (e.clientY / Math.max(1, window.innerHeight) - 0.5) * 2;
      panRef.current.tx = Math.max(-1, Math.min(1, nx));
      panRef.current.ty = Math.max(-1, Math.min(1, ny));
    };
    window.addEventListener('mousemove', handlePointerMove, { passive: true });

    const resizeCanvases = () => {
      const vision = visionRef.current;
      const back = backCanvasRef.current;
      const hand = handCanvasRef.current;
      if (!vision || !back || !hand) return;
      const w = Math.max(320, vision.clientWidth);
      const h = Math.max(240, vision.clientHeight);
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvasMetricsRef.current = { w, h, dpr };

      for (const cv of [back, hand]) {
        const targetW = Math.round(w * dpr);
        const targetH = Math.round(h * dpr);
        if (cv.width !== targetW || cv.height !== targetH) {
          cv.width = targetW;
          cv.height = targetH;
        }
        const ctx = cv.getContext('2d');
        if (ctx) ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      }
    };
    resizeCanvases();
    window.addEventListener('resize', resizeCanvases);

    if (!scratchCanvasRef.current) {
      scratchCanvasRef.current = document.createElement('canvas');
    }

    const reduced = prefersReducedMotion();
    let rafId = 0;

    const tick = (now: number) => {
      const vision = visionRef.current;
      const back = backCanvasRef.current;
      const hand = handCanvasRef.current;
      if (!vision || !back || !hand) return;

      const { w, h, dpr } = canvasMetricsRef.current;
      if (vision.clientWidth > 0 && (vision.clientWidth !== w || vision.clientHeight !== h)) {
        resizeCanvases();
      }

      const pan = panRef.current;
      if (reduced) {
        pan.x = 0;
        pan.y = 0;
      } else {
        pan.x += (pan.tx - pan.x) * 0.065;
        pan.y += (pan.ty - pan.y) * 0.065;
      }

      const t = now * 0.001;
      const breathY = reduced ? 0 : Math.sin(t * 1.48) * 3.2 + Math.sin(t * 0.74) * 1.0;
      const breathRot = reduced ? 0 : Math.sin(t * 1.48 + 0.5) * 0.22;

      if (camInnerRef.current) {
        camInnerRef.current.style.transform = `translate3d(0, ${breathY.toFixed(2)}px, 0) rotate(${breathRot.toFixed(3)}deg)`;
      }
      if (bgPlaneRef.current) {
        bgPlaneRef.current.style.transform = `translate3d(${(pan.x * -8).toFixed(2)}px, ${(pan.y * -5).toFixed(2)}px, 0) scale(1.04)`;
      }
      if (tblPlaneRef.current) {
        tblPlaneRef.current.style.transform = `translate3d(${(pan.x * -20).toFixed(2)}px, ${(pan.y * -11).toFixed(2)}px, 0)`;
      }

      const pose = computeReachPose(now, reachRef.current, () => {
        sfx.playMove(reachRef.current.pieceType, false);
      });

      const metrics = canvasMetricsRef.current;
      drawOpponentBack(
        back,
        metrics.w,
        metrics.h,
        now,
        pose,
        lampOn,
        isOnline && !opponentConnected,
        pan.x,
        pan.y,
        opponentProfile?.avatar,
        loadedAvatarImgRef.current
      );
      if (scratchCanvasRef.current) {
        drawOpponentHand(
          hand,
          scratchCanvasRef.current,
          metrics.w,
          metrics.h,
          metrics.dpr,
          pose,
          lampOn,
          isVoting || voteOutcome !== 'idle',
          isOnline && !opponentConnected,
          pan.x,
          pan.y,
          visionRef.current,
          miniBoardRef.current
        );
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      window.removeEventListener('mousemove', handlePointerMove);
      window.removeEventListener('resize', resizeCanvases);
    };
  }, [active, isOnline, isVoting, lampOn, opponentConnected, opponentProfile?.avatar, voteOutcome]);

  // Live 64-square foreshortened proxy board
  const miniSquares = useMemo(() => {
    const cells: Array<{ key: string; isLight: boolean; owner: Color | null }> = [];
    for (let row = 0; row < 8; row++) {
      for (let col = 0; col < 8; col++) {
        const rank = flipped ? row : 7 - row;
        const file = flipped ? 7 - col : col;
        const sq = rank * 8 + file;
        const pid = state.board[sq];
        const piece = pid ? state.pieces[pid] : undefined;
        cells.push({
          key: `${row}-${col}`,
          isLight: (file + rank) % 2 === 1,
          owner: piece ? piece.owner : null,
        });
      }
    }
    return cells;
  }, [state.board, state.pieces, flipped]);

  const voteAugId = state.globalVote?.augmentId ?? null;
  const voteDef = voteAugId ? getAugment(voteAugId) : undefined;
  const renderVotePiece = () => {
    if (!voteAugId) return null;
    if (voteAugId === GLOBAL_UPRISING_ID) return <MonolithPiece owner="w" type="P" augmentId={GLOBAL_UPRISING_ID} />;
    if (voteAugId === GLOBAL_FRIENDLY_FIRE_ID) return <MonolithPiece owner="w" type="N" augmentId={GLOBAL_FRIENDLY_FIRE_ID} />;
    if (voteAugId === GLOBAL_CHESS960_ID) return <MonolithPiece owner="w" type="R" augmentId={GLOBAL_CHESS960_ID} />;
    if (voteAugId === GLOBAL_TRUE_EQUALITY_ID) return <MonolithPiece owner="w" type="P" augmentId={GLOBAL_TRUE_EQUALITY_ID} />;
    return <MonolithPiece owner="w" type="P" isMiniBishop={voteAugId === GLOBAL_MINI_BISHOP_ID} />;
  };

  const wVote = state.globalVote?.votes.w ?? null;
  const bVote = state.globalVote?.votes.b ?? null;
  const activeLocalVoter: Color | null = !state.globalVote
    ? null
    : isOnline
      ? localSeat
      : wVote === null
        ? 'w'
        : bVote === null
          ? 'b'
          : null;
  const mySeatVal = activeLocalVoter ? state.globalVote?.votes[activeLocalVoter] ?? null : null;
  const canCastVote = Boolean(
    isVoting &&
      voteOutcome === 'idle' &&
      sheetDealt &&
      activeLocalVoter &&
      mySeatVal === null
  );

  const stampLabel = (val: boolean | null) =>
    val === true ? '동의' : val === false ? '반대' : '대기 중';
  const stampCls = (val: boolean | null) =>
    `ink-stamp${val === true ? ' yes' : val === false ? ' no' : ''}`;

  return (
    <div
      className={`front-layer${active ? ' active-view' : ' pitched-in'}`}
      aria-hidden={!active}
    >
      <div ref={camInnerRef} className="front-camera-inner">
        <div className={`vote-room${lampOn ? ' lamp-on' : ''}`}>
          <div
            ref={visionRef}
            className={`vote-vision-layer${drowsy ? ' drowsy' : ''}`}
          >
            {/* Ceiling Swaying Pendant & Radial Beam */}
            <div ref={bgPlaneRef} className="parallax-plane" aria-hidden="true">
              <div className="lamp-rig">
                <div className="lamp-cord" />
                <div className="lamp-shade" />
                <div className="lamp-bulb" />
              </div>
              <div className="lamp-cone" />
            </div>

            {/* Opponent Torso & Cranium Canvas (Occluded by tabletop horizon) */}
            <canvas ref={backCanvasRef} className="opp-back-canvas" />

            {/* Opponent Side Speech Bubble */}
            {frontSpeechMessage && active && (
              <div
                id="oppSpeechBox"
                className="opp-speech-box visible"
                role="status"
              >
                <span className="opp-speech-author">{frontSpeechMessage.senderName}</span>
                <span className="opp-speech-text">{frontSpeechMessage.text}</span>
              </div>
            )}

            {/* Walnut Tabletop Plane (Bottom 46%) + Foreshortened 3-Part Desk + 3D Vote Sheet */}
            <div ref={tblPlaneRef} className="vote-desk-surface">
              <div className="vote-desk-light-pool" />

              <div
                id="miniDeskProxy"
                className={`mini-desk-proxy${isVoting || voteOutcome !== 'idle' ? ' hidden-during-vote' : ''}`}
              >
                <div className="mini-desk-plane">
                  <div className="mini-proxy-book" aria-hidden="true" />
                  <button
                    type="button"
                    className="mini-proxy-board-wrap"
                    onClick={onLookDown}
                    title="책상 내려다보기 (S)"
                  >
                    <div ref={miniBoardRef} id="miniProxyBoard" className="mini-proxy-board">
                      {miniSquares.map((cell) => (
                        <div
                          key={cell.key}
                          className={cell.isLight ? 'mini-sq-l' : 'mini-sq-d'}
                        >
                          {cell.owner && (
                            <div className={cell.owner === 'w' ? 'mini-dot-w' : 'mini-dot-b'} />
                          )}
                        </div>
                      ))}
                    </div>
                  </button>
                  <div className="mini-proxy-deck-col" aria-hidden="true">
                    <div className="mini-proxy-deck" />
                  </div>
                </div>
              </div>

              {(isVoting || voteOutcome !== 'idle') && (
                <div id="voteSheetStage" className="vote-sheet-stage">
                  <div
                    className={`vote-sheet-wrap${sheetDealt || voteOutcome !== 'idle' ? ' dealt' : ''}${
                      voteOutcome === 'accepted' ? ' consented' : ''
                    }`}
                  >
                    <div className="vote-sheet">
                      <div className="vote-sheet-head">
                        <span className="vote-sheet-kind">글로벌 증강</span>
                        <span
                          className={`vote-sheet-timer tnum${remainingSec <= 5 ? ' urgent' : ''}`}
                        >
                          {remainingSec}초
                        </span>
                      </div>

                      <div className="vote-sheet-body">
                        <div className="vote-sheet-emblem">{renderVotePiece()}</div>
                        <div>
                          <h2 className="vote-sheet-title">{voteDef?.name ?? voteAugId}</h2>
                          <p className="vote-sheet-desc">{voteDef?.description ?? ''}</p>
                        </div>
                      </div>

                      <div
                        className={`consent-seal${voteOutcome !== 'idle' ? ' visible' : ''}${
                          voteOutcome === 'rejected' ? ' is-no' : ''
                        }`}
                      >
                        {voteOutcome === 'rejected' ? '부결됨' : '선택됨'}
                      </div>

                      <div className="vote-sheet-stamps">
                        <span className="sheet-stamp-box">
                          {isOnline
                            ? localSeat === 'w'
                              ? '내 선택'
                              : '상대 선택'
                            : '백 선택'}
                          <span className={stampCls(wVote)}>{stampLabel(wVote)}</span>
                        </span>
                        <span className="sheet-stamp-box">
                          {isOnline
                            ? localSeat === 'b'
                              ? '내 선택'
                              : '상대 선택'
                            : '흑 선택'}
                          <span className={stampCls(bVote)}>{stampLabel(bVote)}</span>
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className={`vote-sheet-actions${canCastVote ? ' ready' : ''}`}>
                    <button
                      type="button"
                      className="vote-btn agree"
                      disabled={!canCastVote}
                      onClick={() => {
                        if (!activeLocalVoter) return;
                        sfx.playCardSelect();
                        onVote(activeLocalVoter, true);
                      }}
                    >
                      {!isOnline && activeLocalVoter
                        ? `${activeLocalVoter === 'w' ? '백' : '흑'} 동의`
                        : '동의'}
                    </button>
                    <button
                      type="button"
                      className="vote-btn disagree"
                      disabled={!canCastVote}
                      onClick={() => {
                        if (!activeLocalVoter) return;
                        sfx.playCardSelect();
                        onVote(activeLocalVoter, false);
                      }}
                    >
                      {!isOnline && activeLocalVoter
                        ? `${activeLocalVoter === 'w' ? '백' : '흑'} 반대`
                        : '반대'}
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Foreground Opponent Arm + Hand Canvas */}
            <canvas ref={handCanvasRef} className="opp-hand-canvas" />
          </div>
        </div>
      </div>

      {/* Soft Feathered Eyelid Shutters */}
      <div
        className={`eyelid-top is-${eyelidState}`}
        aria-hidden="true"
      />
      <div
        className={`eyelid-bottom is-${eyelidState}`}
        aria-hidden="true"
      />

      {/* Front Quick Chat + Look-Down Chevron */}
      {active && !isVoting && voteOutcome === 'idle' && (
        <>
          <form
            id="frontChatForm"
            className="front-chat-bar"
            onSubmit={(ev) => {
              ev.preventDefault();
              const trimmed = chatText.trim();
              if (!trimmed) return;
              onSendChat(trimmed);
              setChatText('');
            }}
          >
            <input
              type="text"
              className="front-chat-input"
              maxLength={160}
              placeholder="채팅 입력"
              value={chatText}
              onChange={(e) => setChatText(e.target.value)}
            />
            <button type="submit" className="front-chat-send">
              전송
            </button>
          </form>

          <button
            type="button"
            id="btnLookDown"
            className="look-chevron-btn bottom"
            aria-label="체스판 보기"
            title="책상 내려다보기 (S)"
            onClick={onLookDown}
          >
            <svg viewBox="0 0 20 12" width="20" height="12" aria-hidden="true">
              <path
                d="M2 2L10 10L18 2"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
          </button>
        </>
      )}
    </div>
  );
};
