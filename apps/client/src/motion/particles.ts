interface RingFx {
  kind: 'ring';
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  lineWidth: number;
  life: number;
  maxLife: number;
  delay: number;
  color: string;
}

interface BeamFx {
  kind: 'beam';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  lineWidth: number;
  life: number;
  maxLife: number;
  delay: number;
  color: string;
  coreColor?: string;
  dash?: boolean;
}

interface SparkFx {
  kind: 'spark';
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  life: number;
  maxLife: number;
  delay: number;
  color: string;
  drag: number;
  shape: 'dot' | 'line' | 'diamond';
}

interface PortalSeamFx {
  kind: 'seam';
  x: number;
  y: number;
  height: number;
  dir: -1 | 1;
  life: number;
  maxLife: number;
  delay: number;
  color: string;
}

interface FrameFx {
  kind: 'frame';
  x: number;
  y: number;
  size: number;
  maxSize: number;
  rotation: number;
  spin: number;
  lineWidth: number;
  life: number;
  maxLife: number;
  delay: number;
  color: string;
  dashed?: boolean;
}

type FxItem = RingFx | BeamFx | SparkFx | PortalSeamFx | FrameFx;

/**
 * Tactile geometric 60fps Canvas 2D VFX layer — crisp ink, arcs, tracers, and shockwaves
 * tuned specifically for Chesu's signature augments without blurry AI neon clutter.
 */
export class BoardFxEngine {
  private items: FxItem[] = [];

  get isActive(): boolean {
    return this.items.length > 0;
  }

  spawnKingCaptureRing(x: number, y: number, color = '#D63B30'): void {
    this.items.push({
      kind: 'ring',
      x,
      y,
      radius: 10,
      maxRadius: 46,
      lineWidth: 2.2,
      life: 0,
      maxLife: 0.36,
      delay: 0,
      color,
    });
  }

  spawnAccentRing(x: number, y: number, color = '#559E77'): void {
    this.items.push({
      kind: 'ring',
      x,
      y,
      radius: 8,
      maxRadius: 34,
      lineWidth: 1.8,
      life: 0,
      maxLife: 0.28,
      delay: 0,
      color,
    });
  }

  /** Global decree resolution: crisp board-wide geometric wave, pulse frame, or diamond emblem */
  spawnBoardWave(
    cx: number,
    cy: number,
    boardSize: number,
    color: string,
    style: 'ripple' | 'frame' | 'diamond'
  ): void {
    if (style === 'ripple') {
      this.items.push(
        {
          kind: 'ring',
          x: cx,
          y: cy,
          radius: boardSize * 0.14,
          maxRadius: boardSize * 0.54,
          lineWidth: 2.6,
          life: 0,
          maxLife: 0.44,
          delay: 0,
          color,
        },
        {
          kind: 'ring',
          x: cx,
          y: cy,
          radius: boardSize * 0.08,
          maxRadius: boardSize * 0.4,
          lineWidth: 2,
          life: 0,
          maxLife: 0.4,
          delay: 0.07,
          color: '#FFFFFF',
        }
      );
    } else if (style === 'frame') {
      this.items.push(
        {
          kind: 'frame',
          x: cx,
          y: cy,
          size: boardSize * 0.72,
          maxSize: boardSize * 0.96,
          rotation: 0,
          spin: 0,
          lineWidth: 3,
          life: 0,
          maxLife: 0.44,
          delay: 0,
          color,
        },
        {
          kind: 'frame',
          x: cx,
          y: cy,
          size: boardSize * 0.48,
          maxSize: boardSize * 0.84,
          rotation: 0,
          spin: 0,
          lineWidth: 1.8,
          life: 0,
          maxLife: 0.38,
          delay: 0.05,
          color: '#FFFFFF',
          dashed: true,
        }
      );
    } else {
      this.items.push(
        {
          kind: 'frame',
          x: cx,
          y: cy,
          size: boardSize * 0.18,
          maxSize: boardSize * 0.56,
          rotation: Math.PI / 4,
          spin: 0,
          lineWidth: 2.8,
          life: 0,
          maxLife: 0.44,
          delay: 0,
          color,
        },
        {
          kind: 'ring',
          x: cx,
          y: cy,
          radius: boardSize * 0.08,
          maxRadius: boardSize * 0.36,
          lineWidth: 2,
          life: 0,
          maxLife: 0.36,
          delay: 0.04,
          color: '#FFFFFF',
        }
      );
    }
  }

  /** Edgerunner Charge: 4 inward diagonal speed streaks + staggered emerald surge rings */
  spawnChargeSurge(x: number, y: number, sqSize: number, color = '#49D88D'): void {
    const startR = sqSize * 0.62;
    const speed = sqSize * 2.2;
    for (let i = 0; i < 4; i++) {
      const ang = (Math.PI / 4) + (i * Math.PI) / 2;
      const cos = Math.cos(ang);
      const sin = Math.sin(ang);
      this.items.push({
        kind: 'spark',
        x: x + cos * startR,
        y: y + sin * startR,
        vx: -cos * speed,
        vy: -sin * speed,
        size: sqSize * 0.24,
        life: 0,
        maxLife: 0.24,
        delay: 0,
        color,
        drag: 5,
        shape: 'line',
      });
    }
    this.items.push(
      {
        kind: 'ring',
        x,
        y,
        radius: sqSize * 0.14,
        maxRadius: sqSize * 0.62,
        lineWidth: 2.4,
        life: 0,
        maxLife: 0.34,
        delay: 0,
        color,
      },
      {
        kind: 'ring',
        x,
        y,
        radius: sqSize * 0.1,
        maxRadius: sqSize * 0.46,
        lineWidth: 1.8,
        life: 0,
        maxLife: 0.3,
        delay: 0.06,
        color: '#FFFFFF',
      }
    );
  }

  /** Suicide Pawn Fuse Ignite: sputtering ember sparks + crisp crimson 3x3 dashed footprint frame */
  spawnFuseIgnite(x: number, y: number, sqSize: number): void {
    this.items.push(
      {
        kind: 'frame',
        x,
        y,
        size: sqSize * 0.95,
        maxSize: sqSize * 3,
        rotation: 0,
        spin: 0,
        lineWidth: 2,
        life: 0,
        maxLife: 0.44,
        delay: 0,
        color: '#E55A4F',
        dashed: true,
      },
      {
        kind: 'ring',
        x,
        y,
        radius: 6,
        maxRadius: sqSize * 0.56,
        lineWidth: 2.2,
        life: 0,
        maxLife: 0.32,
        delay: 0,
        color: '#F2B84B',
      }
    );
    for (let i = 0; i < 8; i++) {
      const ang = -Math.PI / 2 + ((i - 3.5) / 4) * 1.1;
      const spd = 75 + (i % 3) * 32;
      this.items.push({
        kind: 'spark',
        x,
        y: y - sqSize * 0.18,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        size: sqSize * (i % 2 === 0 ? 0.065 : 0.09),
        life: 0,
        maxLife: 0.32,
        delay: i * 0.014,
        color: i % 2 === 0 ? '#F2B84B' : '#E55A4F',
        drag: 4,
        shape: i % 2 === 0 ? 'dot' : 'diamond',
      });
    }
  }

  /** Queen Charm: rose-crimson tether + directional stream ticks into pull destination */
  spawnCharmPull(
    queenX: number,
    queenY: number,
    fromX: number,
    fromY: number,
    toX: number,
    toY: number,
    sqSize: number
  ): void {
    this.spawnTether(queenX, queenY, toX, toY, '#D64B7A', false);
    this.items.push(
      {
        kind: 'beam',
        x1: queenX,
        y1: queenY,
        x2: toX,
        y2: toY,
        lineWidth: 2.8,
        life: 0,
        maxLife: 0.3,
        delay: 0,
        color: '#D64B7A',
        coreColor: '#F8B6CD',
      },
      {
        kind: 'ring',
        x: toX,
        y: toY,
        radius: 6,
        maxRadius: sqSize * 0.52,
        lineWidth: 2.2,
        life: 0,
        maxLife: 0.32,
        delay: 0.02,
        color: '#F07FA8',
      }
    );
    const dx = toX - fromX;
    const dy = toY - fromY;
    const d = Math.hypot(dx, dy) || 1;
    const ux = dx / d;
    const uy = dy / d;
    const px = -uy;
    const py = ux;
    for (let i = 0; i < 4; i++) {
      const lat = (i - 1.5) * (sqSize * 0.14);
      this.items.push({
        kind: 'spark',
        x: fromX + px * lat,
        y: fromY + py * lat,
        vx: ux * (sqSize * 2.1),
        vy: uy * (sqSize * 2.1),
        size: sqSize * 0.2,
        life: 0,
        maxLife: 0.24,
        delay: i * 0.015,
        color: '#F07FA8',
        drag: 5,
        shape: 'line',
      });
    }
  }

  /** Pawn Assassin Breakthrough: razor slash beam across victim + perpendicular slice ticks */
  spawnSlashPierce(
    fromX: number,
    fromY: number,
    capX: number,
    capY: number,
    toX: number,
    toY: number,
    sqSize: number
  ): void {
    const dx = toX - fromX;
    const dy = toY - fromY;
    const d = Math.hypot(dx, dy) || 1;
    const ux = dx / d;
    const uy = dy / d;
    const px = -uy;
    const py = ux;
    this.items.push(
      {
        kind: 'beam',
        x1: fromX,
        y1: fromY,
        x2: toX,
        y2: toY,
        lineWidth: 4.5,
        life: 0,
        maxLife: 0.28,
        delay: 0,
        color: '#D63B30',
        coreColor: '#FFFFFF',
      },
      {
        kind: 'ring',
        x: capX,
        y: capY,
        radius: 6,
        maxRadius: sqSize * 0.5,
        lineWidth: 2,
        life: 0,
        maxLife: 0.28,
        delay: 0,
        color: '#E55A4F',
      }
    );
    for (let i = 0; i < 6; i++) {
      const side = i < 3 ? 1 : -1;
      const spread = ((i % 3) - 1) * 0.28;
      const spd = 95 + (i % 3) * 28;
      this.items.push({
        kind: 'spark',
        x: capX,
        y: capY,
        vx: (px * side + ux * spread) * spd,
        vy: (py * side + uy * spread) * spd,
        size: sqSize * 0.2,
        life: 0,
        maxLife: 0.22,
        delay: 0,
        color: i % 2 === 0 ? '#FFFFFF' : '#E55A4F',
        drag: 6,
        shape: 'line',
      });
    }
  }

  /** Pawn Spy Disguise: collapsing rotated emerald diamond veil + subtle motes */
  spawnDisguiseVeil(x: number, y: number, sqSize: number): void {
    this.items.push(
      {
        kind: 'frame',
        x,
        y,
        size: sqSize * 0.88,
        maxSize: sqSize * 0.34,
        rotation: Math.PI / 4,
        spin: Math.PI / 4,
        lineWidth: 2.2,
        life: 0,
        maxLife: 0.36,
        delay: 0,
        color: '#559E77',
      },
      {
        kind: 'ring',
        x,
        y,
        radius: 6,
        maxRadius: sqSize * 0.44,
        lineWidth: 1.8,
        life: 0,
        maxLife: 0.3,
        delay: 0.04,
        color: '#66B089',
      }
    );
    for (let i = 0; i < 6; i++) {
      const ang = (i * Math.PI) / 3;
      this.items.push({
        kind: 'spark',
        x: x + Math.cos(ang) * (sqSize * 0.14),
        y: y + Math.sin(ang) * (sqSize * 0.14),
        vx: Math.cos(ang) * 48,
        vy: Math.sin(ang) * 48,
        size: sqSize * 0.055,
        life: 0,
        maxLife: 0.28,
        delay: 0,
        color: '#66B089',
        drag: 5,
        shape: 'dot',
      });
    }
  }

  /** Knight Cowboy Reload: 6 brass radial cylinder ticks at 60deg intervals + gold lock ring */
  spawnCylinderClick(x: number, y: number, sqSize: number): void {
    this.items.push({
      kind: 'ring',
      x,
      y,
      radius: sqSize * 0.12,
      maxRadius: sqSize * 0.48,
      lineWidth: 2,
      life: 0,
      maxLife: 0.28,
      delay: 0,
      color: '#F3D28B',
    });
    for (let i = 0; i < 6; i++) {
      const ang = (i * Math.PI) / 3;
      const r0 = sqSize * 0.24;
      this.items.push({
        kind: 'spark',
        x: x + Math.cos(ang) * r0,
        y: y + Math.sin(ang) * r0,
        vx: Math.cos(ang) * 62,
        vy: Math.sin(ang) * 62,
        size: sqSize * 0.16,
        life: 0,
        maxLife: 0.22,
        delay: 0,
        color: i % 2 === 0 ? '#FFFFFF' : '#F3D28B',
        drag: 6,
        shape: 'line',
      });
    }
  }

  /** King Leadership Command Handoff: amber link + tactical command frame on ally square */
  spawnCommandPulse(
    fromX: number,
    fromY: number,
    toX: number,
    toY: number,
    sqSize: number
  ): void {
    this.spawnTether(fromX, fromY, toX, toY, '#E0912B', false);
    this.items.push(
      {
        kind: 'frame',
        x: toX,
        y: toY,
        size: sqSize * 0.68,
        maxSize: sqSize * 1.08,
        rotation: 0,
        spin: 0,
        lineWidth: 2.6,
        life: 0,
        maxLife: 0.34,
        delay: 0,
        color: '#E0912B',
      },
      {
        kind: 'ring',
        x: toX,
        y: toY,
        radius: 6,
        maxRadius: sqSize * 0.46,
        lineWidth: 1.8,
        life: 0,
        maxLife: 0.28,
        delay: 0.04,
        color: '#F3D28B',
      }
    );
  }

  /** Pawn Express Emergency Dismount: dashed eject arc + subtle landing ticks */
  spawnDismountArc(
    fromX: number,
    fromY: number,
    toX: number,
    toY: number,
    sqSize: number
  ): void {
    this.spawnTether(fromX, fromY, toX, toY, '#E0912B', true);
    this.items.push({
      kind: 'ring',
      x: toX,
      y: toY,
      radius: 6,
      maxRadius: sqSize * 0.46,
      lineWidth: 2,
      life: 0,
      maxLife: 0.3,
      delay: 0.04,
      color: '#E0912B',
    });
    for (let i = 0; i < 4; i++) {
      const ang = (Math.PI / 4) + (i * Math.PI) / 2;
      this.items.push({
        kind: 'spark',
        x: toX,
        y: toY,
        vx: Math.cos(ang) * 58,
        vy: Math.sin(ang) * 58,
        size: sqSize * 0.14,
        life: 0,
        maxLife: 0.22,
        delay: 0.05,
        color: '#E0912B',
        drag: 6,
        shape: 'line',
      });
    }
  }

  /** Queen Produce Pawn Birth: twin emerald rings + 4 upward birth ticks */
  spawnPawnBirth(x: number, y: number, sqSize: number): void {
    this.items.push(
      {
        kind: 'ring',
        x,
        y,
        radius: 6,
        maxRadius: sqSize * 0.54,
        lineWidth: 2.2,
        life: 0,
        maxLife: 0.34,
        delay: 0,
        color: '#66B089',
      },
      {
        kind: 'ring',
        x,
        y,
        radius: 4,
        maxRadius: sqSize * 0.38,
        lineWidth: 1.8,
        life: 0,
        maxLife: 0.28,
        delay: 0.06,
        color: '#FFFFFF',
      }
    );
    for (let i = 0; i < 4; i++) {
      const offX = (i - 1.5) * (sqSize * 0.16);
      this.items.push({
        kind: 'spark',
        x: x + offX,
        y: y + sqSize * 0.1,
        vx: 0,
        vy: -(68 + (i % 2) * 24),
        size: sqSize * 0.18,
        life: 0,
        maxLife: 0.26,
        delay: i * 0.018,
        color: '#66B089',
        drag: 5,
        shape: 'line',
      });
    }
  }

  /** Over The Horizon & Loop The Board: vertical edge portal seams + speed streaks at both borders */
  spawnWrapPortal(
    exitX: number,
    exitY: number,
    enterX: number,
    enterY: number,
    sqSize: number,
    color = '#49D88D'
  ): void {
    const h = sqSize * 0.88;
    this.items.push(
      { kind: 'seam', x: exitX, y: exitY, height: h, dir: exitX > enterX ? 1 : -1, life: 0, maxLife: 0.34, delay: 0, color },
      { kind: 'seam', x: enterX, y: enterY, height: h, dir: exitX > enterX ? 1 : -1, life: 0, maxLife: 0.38, delay: 0, color }
    );
    const outDir = exitX > enterX ? 1 : -1;
    for (let i = -2; i <= 2; i++) {
      const yOff = i * (sqSize * 0.14);
      this.items.push({
        kind: 'spark',
        x: enterX,
        y: enterY + yOff,
        vx: outDir * (140 + Math.abs(i) * 28),
        vy: 0,
        size: sqSize * 0.24,
        life: 0,
        maxLife: 0.24,
        delay: 0.03,
        color,
        drag: 5,
        shape: 'line',
      });
    }
  }

  /** Cowboy Shot: muzzle star flash, blazing tracer round, spinning brass casing & target shatter */
  spawnCowboyShot(fromX: number, fromY: number, toX: number, toY: number, sqSize: number): void {
    const dx = toX - fromX;
    const dy = toY - fromY;
    const len = Math.hypot(dx, dy) || 1;
    const ux = dx / len;
    const uy = dy / len;

    // Bright tracer streak + white hot core
    this.items.push({
      kind: 'beam',
      x1: fromX + ux * (sqSize * 0.2),
      y1: fromY + uy * (sqSize * 0.2),
      x2: toX,
      y2: toY,
      lineWidth: 4.2,
      life: 0,
      maxLife: 0.2,
      delay: 0,
      color: '#E6A63A',
      coreColor: '#FFF8E8',
    });

    // Brass shell casing arcing sideways from the Cowboy Knight
    const px = -uy;
    const py = ux;
    this.items.push({
      kind: 'spark',
      x: fromX,
      y: fromY,
      vx: px * 75 - ux * 35,
      vy: py * 75 - 85,
      size: 4.5,
      life: 0,
      maxLife: 0.36,
      delay: 0,
      color: '#DBA94C',
      drag: 1.5,
      shape: 'diamond',
    });

    // Muzzle flash star sparks
    for (let i = -1; i <= 1; i++) {
      const a = Math.atan2(uy, ux) + i * 0.42;
      this.items.push({
        kind: 'spark',
        x: fromX + ux * sqSize * 0.24,
        y: fromY + uy * sqSize * 0.24,
        vx: Math.cos(a) * 165,
        vy: Math.sin(a) * 165,
        size: 8,
        life: 0,
        maxLife: 0.14,
        delay: 0,
        color: '#FFF4CE',
        drag: 7,
        shape: 'line',
      });
    }

    // Target impact ring & shatter shards
    this.items.push({
      kind: 'ring',
      x: toX,
      y: toY,
      radius: 8,
      maxRadius: sqSize * 0.62,
      lineWidth: 2.5,
      life: 0,
      maxLife: 0.28,
      delay: 0.04,
      color: '#D63B30',
    });
    for (let i = 0; i < 8; i++) {
      const a = (Math.PI * 2 * i) / 8 + 0.2;
      const spd = 110 + (i % 2) * 55;
      this.items.push({
        kind: 'spark',
        x: toX,
        y: toY,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: 6,
        life: 0,
        maxLife: 0.26,
        delay: 0.04,
        color: i % 2 === 0 ? '#E55A4F' : '#F3D28B',
        drag: 6,
        shape: 'diamond',
      });
    }
  }

  /** Shotgun King: heavy wide buckshot pellet cone + 3-square blast rings */
  spawnShotgunBlast(
    fromX: number,
    fromY: number,
    targets: { x: number; y: number }[],
    sqSize: number
  ): void {
    const main = targets[0];
    if (!main) return;
    const dx = main.x - fromX;
    const dy = main.y - fromY;
    const baseAngle = Math.atan2(dy, dx);
    const dist = Math.hypot(dx, dy) || sqSize;

    // 14 crisp pellet tracers across the cone
    for (let i = 0; i < 14; i++) {
      const spread = ((i - 6.5) / 6.5) * 0.42;
      const a = baseAngle + spread;
      const rLen = dist * (0.85 + (i % 3) * 0.14);
      this.items.push({
        kind: 'beam',
        x1: fromX + Math.cos(a) * (sqSize * 0.2),
        y1: fromY + Math.sin(a) * (sqSize * 0.2),
        x2: fromX + Math.cos(a) * rLen,
        y2: fromY + Math.sin(a) * rLen,
        lineWidth: i % 2 === 0 ? 2.4 : 1.5,
        life: 0,
        maxLife: 0.22,
        delay: (i % 3) * 0.012,
        color: '#E55A4F',
        coreColor: '#FFF2DC',
      });
    }

    for (const t of targets) {
      this.items.push({
        kind: 'ring',
        x: t.x,
        y: t.y,
        radius: 6,
        maxRadius: sqSize * 0.56,
        lineWidth: 2.5,
        life: 0,
        maxLife: 0.32,
        delay: 0.03,
        color: '#D63B30',
      });
    }

    // Muzzle smoke sparks
    for (let i = 0; i < 6; i++) {
      const a = baseAngle + ((i - 2.5) / 3) * 0.5;
      this.items.push({
        kind: 'spark',
        x: fromX + Math.cos(baseAngle) * sqSize * 0.25,
        y: fromY + Math.sin(baseAngle) * sqSize * 0.25,
        vx: Math.cos(a) * 120,
        vy: Math.sin(a) * 120,
        size: 5,
        life: 0,
        maxLife: 0.24,
        delay: 0,
        color: '#DBA94C',
        drag: 6,
        shape: 'dot',
      });
    }
  }

  /** Bigfoot Prism: heavy concentric slam + cardinal cross shockwave spikes */
  spawnBigfootStomp(
    centerX: number,
    centerY: number,
    crossTargets: { x: number; y: number }[],
    sqSize: number
  ): void {
    this.items.push({
      kind: 'ring',
      x: centerX,
      y: centerY,
      radius: sqSize * 0.18,
      maxRadius: sqSize * 1.15,
      lineWidth: 3.2,
      life: 0,
      maxLife: 0.34,
      delay: 0,
      color: '#D68C30',
    });

    for (const dir of [
      [-1, 0],
      [1, 0],
      [0, -1],
      [0, 1],
    ] as const) {
      this.items.push({
        kind: 'beam',
        x1: centerX,
        y1: centerY,
        x2: centerX + dir[0] * sqSize * 1.05,
        y2: centerY + dir[1] * sqSize * 1.05,
        lineWidth: 3.2,
        life: 0,
        maxLife: 0.26,
        delay: 0,
        color: '#D68C30',
        coreColor: '#FFF3DC',
      });
    }

    for (const t of crossTargets) {
      this.items.push({
        kind: 'ring',
        x: t.x,
        y: t.y,
        radius: 6,
        maxRadius: sqSize * 0.56,
        lineWidth: 2.6,
        life: 0,
        maxLife: 0.34,
        delay: 0.02,
        color: '#D63B30',
      });
    }
  }

  /** Suicide Detonation: fiery 3x3 expanding blast wave + radial ember shards */
  spawnSuicideExplosion(centerX: number, centerY: number, sqSize: number): void {
    this.items.push(
      {
        kind: 'ring',
        x: centerX,
        y: centerY,
        radius: sqSize * 0.2,
        maxRadius: sqSize * 1.65,
        lineWidth: 4.5,
        life: 0,
        maxLife: 0.42,
        delay: 0,
        color: '#D63B30',
      },
      {
        kind: 'ring',
        x: centerX,
        y: centerY,
        radius: sqSize * 0.1,
        maxRadius: sqSize * 1.32,
        lineWidth: 2.6,
        life: 0,
        maxLife: 0.34,
        delay: 0.04,
        color: '#F2B84B',
      }
    );
    for (let i = 0; i < 18; i++) {
      const a = (Math.PI * 2 * i) / 18 + (i % 3) * 0.11;
      const spd = 140 + (i % 4) * 55;
      this.items.push({
        kind: 'spark',
        x: centerX,
        y: centerY,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        size: i % 2 === 0 ? 7 : 4.5,
        life: 0,
        maxLife: 0.38,
        delay: 0,
        color: i % 3 === 0 ? '#FFF1C2' : i % 2 === 0 ? '#E6683C' : '#D63B30',
        drag: 4.5,
        shape: i % 2 === 0 ? 'diamond' : 'dot',
      });
    }
  }

  /** Bounce Ricochet: bright spark wedge at the wall vertex */
  spawnBounceRicochet(wallX: number, wallY: number, sqSize: number): void {
    this.items.push({
      kind: 'ring',
      x: wallX,
      y: wallY,
      radius: 4,
      maxRadius: sqSize * 0.48,
      lineWidth: 2.4,
      life: 0,
      maxLife: 0.24,
      delay: 0,
      color: '#DBA94C',
    });
    for (let i = 0; i < 6; i++) {
      const a = (Math.PI * 2 * i) / 6;
      this.items.push({
        kind: 'spark',
        x: wallX,
        y: wallY,
        vx: Math.cos(a) * 115,
        vy: Math.sin(a) * 115,
        size: 5.5,
        life: 0,
        maxLife: 0.2,
        delay: 0,
        color: '#F3D28B',
        drag: 6,
        shape: 'diamond',
      });
    }
  }

  /** LOOK Rook Execution: razor-sharp crimson lock beam from Rook + cross-slice flash */
  spawnGazeExecution(
    fromX: number,
    fromY: number,
    toX: number,
    toY: number,
    sqSize: number
  ): void {
    this.items.push({
      kind: 'beam',
      x1: fromX,
      y1: fromY,
      x2: toX,
      y2: toY,
      lineWidth: 3.2,
      life: 0,
      maxLife: 0.34,
      delay: 0,
      color: '#D63B30',
      coreColor: '#FFD6D2',
    });
    const r = sqSize * 0.34;
    this.items.push(
      {
        kind: 'beam',
        x1: toX - r,
        y1: toY - r,
        x2: toX + r,
        y2: toY + r,
        lineWidth: 2.8,
        life: 0,
        maxLife: 0.3,
        delay: 0.04,
        color: '#D63B30',
        coreColor: '#FFFFFF',
      },
      {
        kind: 'beam',
        x1: toX + r,
        y1: toY - r,
        x2: toX - r,
        y2: toY + r,
        lineWidth: 2.8,
        life: 0,
        maxLife: 0.3,
        delay: 0.04,
        color: '#D63B30',
        coreColor: '#FFFFFF',
      },
      {
        kind: 'ring',
        x: toX,
        y: toY,
        radius: 6,
        maxRadius: sqSize * 0.62,
        lineWidth: 2.5,
        life: 0,
        maxLife: 0.36,
        delay: 0.04,
        color: '#D63B30',
      }
    );
  }

  /** Necromancer: violet soul tether from King + emerald-violet revival pulse */
  spawnNecromance(fromX: number, fromY: number, toX: number, toY: number, sqSize: number): void {
    this.items.push(
      {
        kind: 'beam',
        x1: fromX,
        y1: fromY,
        x2: toX,
        y2: toY,
        lineWidth: 3,
        life: 0,
        maxLife: 0.38,
        delay: 0,
        color: '#8A5CD6',
        coreColor: '#D6F5E3',
      },
      {
        kind: 'ring',
        x: toX,
        y: toY,
        radius: 8,
        maxRadius: sqSize * 0.65,
        lineWidth: 2.6,
        life: 0,
        maxLife: 0.42,
        delay: 0.05,
        color: '#559E77',
      },
      {
        kind: 'ring',
        x: toX,
        y: toY,
        radius: 4,
        maxRadius: sqSize * 0.45,
        lineWidth: 2,
        life: 0,
        maxLife: 0.35,
        delay: 0,
        color: '#8A5CD6',
      }
    );
  }

  /** Queen Charm / Bishop Switch / King Leadership directional link */
  spawnTether(
    fromX: number,
    fromY: number,
    toX: number,
    toY: number,
    color: string,
    dash = true
  ): void {
    this.items.push({
      kind: 'beam',
      x1: fromX,
      y1: fromY,
      x2: toX,
      y2: toY,
      lineWidth: 2.6,
      life: 0,
      maxLife: 0.32,
      delay: 0,
      color,
      coreColor: '#FFFFFF',
      dash,
    });
  }

  /** Queen Regent Coronation & Uprising morph veil */
  spawnCoronation(x: number, y: number, sqSize: number): void {
    this.items.push(
      {
        kind: 'beam',
        x1: x,
        y1: y - sqSize * 0.7,
        x2: x,
        y2: y + sqSize * 0.35,
        lineWidth: 6,
        life: 0,
        maxLife: 0.46,
        delay: 0,
        color: '#DBA94C',
        coreColor: '#FFF9E2',
      },
      {
        kind: 'ring',
        x,
        y,
        radius: 8,
        maxRadius: sqSize * 0.72,
        lineWidth: 2.8,
        life: 0,
        maxLife: 0.45,
        delay: 0,
        color: '#DBA94C',
      },
      {
        kind: 'ring',
        x,
        y,
        radius: 4,
        maxRadius: sqSize * 0.5,
        lineWidth: 2,
        life: 0,
        maxLife: 0.36,
        delay: 0.08,
        color: '#FFFFFF',
      }
    );
  }

  stepAndDraw(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    dt: number
  ): void {
    ctx.clearRect(0, 0, width, height);

    for (let i = this.items.length - 1; i >= 0; i--) {
      const item = this.items[i]!;
      if (item.delay > 0) {
        item.delay = Math.max(0, item.delay - dt);
        continue;
      }
      item.life += dt;
      if (item.life >= item.maxLife) {
        this.items.splice(i, 1);
        continue;
      }
      const t = item.life / item.maxLife;
      const eased = 1 - Math.pow(1 - t, 3);

      ctx.save();
      if (item.kind === 'ring') {
        const r = item.radius + (item.maxRadius - item.radius) * eased;
        ctx.globalAlpha = (1 - t) * 0.78;
        ctx.strokeStyle = item.color;
        ctx.lineWidth = item.lineWidth * (1 - t * 0.4);
        ctx.beginPath();
        ctx.arc(item.x, item.y, r, 0, Math.PI * 2);
        ctx.stroke();
      } else if (item.kind === 'beam') {
        ctx.globalAlpha = (1 - t) * 0.92;
        ctx.lineCap = 'round';
        if (item.dash) ctx.setLineDash([7, 5]);
        ctx.strokeStyle = item.color;
        ctx.lineWidth = item.lineWidth * (1 - t * 0.45);
        ctx.beginPath();
        ctx.moveTo(item.x1, item.y1);
        ctx.lineTo(item.x2, item.y2);
        ctx.stroke();
        if (item.coreColor && !item.dash) {
          ctx.globalAlpha = (1 - t) * 0.85;
          ctx.strokeStyle = item.coreColor;
          ctx.lineWidth = Math.max(1, item.lineWidth * 0.4 * (1 - t * 0.5));
          ctx.beginPath();
          ctx.moveTo(item.x1, item.y1);
          ctx.lineTo(item.x2, item.y2);
          ctx.stroke();
        }
      } else if (item.kind === 'spark') {
        item.x += item.vx * dt;
        item.y += item.vy * dt;
        const damp = Math.exp(-item.drag * dt);
        item.vx *= damp;
        item.vy *= damp;
        ctx.globalAlpha = 1 - t;
        ctx.fillStyle = item.color;
        ctx.strokeStyle = item.color;
        if (item.shape === 'line') {
          const spd = Math.hypot(item.vx, item.vy) || 1;
          ctx.lineWidth = 2.2;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(item.x, item.y);
          ctx.lineTo(
            item.x - (item.vx / spd) * item.size,
            item.y - (item.vy / spd) * item.size
          );
          ctx.stroke();
        } else if (item.shape === 'diamond') {
          const s = item.size * (1 - t * 0.35);
          ctx.translate(item.x, item.y);
          ctx.rotate(t * 5);
          ctx.fillRect(-s / 2, -s / 2, s, s);
        } else {
          ctx.beginPath();
          ctx.arc(item.x, item.y, item.size * (1 - t * 0.4), 0, Math.PI * 2);
          ctx.fill();
        }
      } else if (item.kind === 'seam') {
        ctx.globalAlpha = (1 - t) * 0.9;
        ctx.strokeStyle = item.color;
        ctx.lineWidth = 3.2 * (1 - t * 0.4);
        ctx.lineCap = 'round';
        const half = item.height * 0.5 * (1 - eased * 0.25);
        ctx.beginPath();
        ctx.moveTo(item.x, item.y - half);
        ctx.lineTo(item.x, item.y + half);
        ctx.stroke();
      } else if (item.kind === 'frame') {
        const curSize = item.size + (item.maxSize - item.size) * eased;
        const half = curSize * 0.5;
        ctx.globalAlpha = (1 - t) * 0.88;
        ctx.strokeStyle = item.color;
        ctx.lineWidth = item.lineWidth * (1 - t * 0.35);
        if (item.dashed) ctx.setLineDash([8, 6]);
        ctx.translate(item.x, item.y);
        ctx.rotate(item.rotation + item.spin * eased);
        ctx.strokeRect(-half, -half, curSize, curSize);
      }
      ctx.restore();
    }
  }

  clear(): void {
    this.items = [];
  }
}
