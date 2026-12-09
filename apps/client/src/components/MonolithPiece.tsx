import type { Color, PieceType } from '@chesu/engine';
import React, { useEffect, useRef, useState } from 'react';

interface MonolithPieceProps {
  owner: Color;
  type: PieceType;
  augmentId?: string;
  augmentLevel?: 1 | 2;
  augmentColor?: string;
  disguiseType?: PieceType;
  disguiseTurnsLeft?: number;
  isMiniBishop?: boolean;
  riderType?: PieceType;
  suicideFuse?: number | null;
  isCharged?: boolean;
  cooldownLeft?: number;
  className?: string;
}

interface GeometryProps {
  type: PieceType;
  left: string;
  right: string;
  cap: string;
  augmentId?: string;
  isDisguised?: boolean;
  isMiniBishop?: boolean;
  isContour?: boolean;
}

const PieceGeometry: React.FC<GeometryProps> = ({
  type,
  left,
  right,
  cap,
  augmentId,
  isDisguised,
  isMiniBishop,
  isContour,
}) => {
  const sL: React.CSSProperties = isContour ? { fill: left, stroke: left } : { fill: left };
  const sR: React.CSSProperties = isContour ? { fill: right, stroke: right } : { fill: right };
  const sC: React.CSSProperties = isContour ? { fill: cap, stroke: cap } : { fill: cap };
  const cls = isContour ? 'm-contour' : 'm-plane';

  const activeAug = isDisguised ? undefined : augmentId;

  // --- PAWN SCULPTURES ---
  if (type === 'P') {
    if (activeAug === 'pawn-assassin') {
      return (
        <>
          {/* Cloak shoulders & pointed stealth hood */}
          <path className={cls} d="M18 53L24 30.5H32V53Z" style={sL} />
          <path className={cls} d="M32 10L21.5 23L25 30.5H32Z" style={sL} />
          <path className={cls} d="M32 30.5H40L46 53H32Z" style={sR} />
          <path className={cls} d="M32 10L42.5 23L39 30.5H32Z" style={sR} />
          <polygon className={cls} points="32,10 35,15.5 32,18 29,15.5" style={sC} />
        </>
      );
    }

    if (activeAug === 'pawn-spy') {
      return (
        <>
          {/* Trench-coat upturned collar flanking Pawn */}
          <path className={cls} d="M19.5 53L25.5 31L20 27.5L26 24.5H32V53Z" style={sL} />
          <path className={cls} d="M32 14.5A7.8 7.8 0 0 0 32 30Z" style={sL} />
          <path className={cls} d="M32 24.5H38L44 27.5L38.5 31L44.5 53H32Z" style={sR} />
          <path className={cls} d="M32 14.5A7.8 7.8 0 0 1 32 30Z" style={sR} />
        </>
      );
    }

    if (activeAug === 'pawn-suicide') {
      return (
        <>
          {/* Heavy riveted iron bomb body + thick curved top cap */}
          <path className={cls} d="M18 53L23.5 35.5H32V53Z" style={sL} />
          <rect className={cls} x="22.5" y="32" width="9.5" height="4.2" rx="1" style={sL} />
          <path className={cls} d="M32 15A10 10 0 0 0 32 34Z" style={sL} />
          <path className={cls} d="M32 35.5H40.5L46 53H32Z" style={sR} />
          <rect className={cls} x="32" y="32" width="9.5" height="4.2" rx="1" style={sR} />
          <path className={cls} d="M32 15A10 10 0 0 1 32 34Z" style={sR} />
          {/* Bomb fuse nozzle */}
          <polygon className={cls} points="29.5,12 34.5,12 33.5,16 30.5,16" style={sC} />
        </>
      );
    }

    if (activeAug === 'pawn-express') {
      return (
        <>
          {/* Winged chariot saddle base */}
          <path className={cls} d="M16.5 53L22.5 34.5L15 32.5L26 29.5H32V53Z" style={sL} />
          <path className={cls} d="M32 14.5A7.8 7.8 0 0 0 32 30Z" style={sL} />
          <path className={cls} d="M32 29.5H38L49 32.5L41.5 34.5L47.5 53H32Z" style={sR} />
          <path className={cls} d="M32 14.5A7.8 7.8 0 0 1 32 30Z" style={sR} />
        </>
      );
    }

    if (activeAug === 'global-uprising') {
      return (
        <>
          {/* Crowned rebel Pawn ascending above the royal rim */}
          <path className={cls} d="M16 53L24 30.5L19 25.5L27 25.5V53Z" style={sL} />
          <path className={cls} d="M32 16A7 7 0 0 0 32 29Z" style={sL} />
          <path className={cls} d="M23 15L25.5 9L29 12.5L32 7.5V16H24Z" style={sL} />
          <path className={cls} d="M32 25.5H37L45 25.5L40 30.5L48 53H32Z" style={sR} />
          <path className={cls} d="M32 16A7 7 0 0 1 32 29Z" style={sR} />
          <path className={cls} d="M32 7.5L35 12.5L38.5 9L41 15L40 16H32Z" style={sR} />
        </>
      );
    }

    if (activeAug === 'global-true-equality') {
      return (
        <>
          {/* Sovereign Pawn bearing the royal King cross and wide regent shoulders */}
          <path className={cls} d="M16 53L22.5 31L18.5 29H32V53Z" style={sL} />
          <path className={cls} d="M32 16.5A6.8 6.8 0 0 0 32 29.5Z" style={sL} />
          <path className={cls} d="M30.2 7H32V16.5H30.2Z M26.5 9.8H32V12.6H26.5Z" style={sL} />
          <path className={cls} d="M32 29H45.5L41.5 31L48 53H32Z" style={sR} />
          <path className={cls} d="M32 16.5A6.8 6.8 0 0 1 32 29.5Z" style={sR} />
          <path className={cls} d="M32 7H33.8V16.5H32Z M32 9.8H37.5V12.6H32Z" style={sR} />
        </>
      );
    }

    if (isMiniBishop) {
      return (
        <>
          <path className={cls} d="M20 53L26.5 30H32V53Z" style={sL} />
          <path className={cls} d="M32 15.5C26 20 25 25.5 27 30H32Z" style={sL} />
          <path className={cls} d="M32 11.5A2.5 2.5 0 0 0 32 16Z" style={sL} />
          <path className={cls} d="M32 30H37.5L44 53H32Z" style={sR} />
          <path className={cls} d="M32 15.5C38 20 39 25.5 37 30H32Z" style={sR} />
          <path className={cls} d="M32 11.5A2.5 2.5 0 0 1 32 16Z" style={sR} />
        </>
      );
    }

    return (
      <>
        <path className={cls} d="M20 53L27 29.5H32V53Z" style={sL} />
        <path className={cls} d="M32 14.5A8 8 0 0 0 32 30.5Z" style={sL} />
        <path className={cls} d="M32 29.5H37L44 53H32Z" style={sR} />
        <path className={cls} d="M32 14.5A8 8 0 0 1 32 30.5Z" style={sR} />
      </>
    );
  }

  // --- KNIGHT SCULPTURES ---
  if (type === 'N') {
    if (activeAug === 'knight-bigfoot') {
      return (
        <>
          {/* Heavy oversized armored boot base & cleats */}
          <path
            className={cls}
            d="M12.5 53L15.5 42H21.5L26.5 28.5L15 27.5L16 22.5L26 14.5L27 9.5L32 13.5V53Z"
            style={sL}
          />
          <path
            className={cls}
            d="M32 13.5C40 14.5 45 22.5 45 34.5L44 42H48.5L51.5 53H32Z"
            style={sR}
          />
          <polygon className={cls} points="27,9.5 32,13.5 26,14.5" style={sC} />
        </>
      );
    }

    if (activeAug === 'knight-jumper') {
      return (
        <>
          {/* Swept leap ear-wings + triple spring-coil pedestal tiers */}
          <path
            className={cls}
            d="M17 53L19.5 47H23L20.5 42.5H24.5L22.5 38H27L27 28.5L15 27.5L16 22.5L25 14L23 8L32 12.5V53Z"
            style={sL}
          />
          <path
            className={cls}
            d="M32 12.5C40.5 13.5 46 21.5 45.5 34L42 38H45L42.5 42.5H46L44 47H47L48 53H32Z"
            style={sR}
          />
          <polygon className={cls} points="23,8 32,12.5 25,14" style={sC} />
        </>
      );
    }

    if (activeAug === 'knight-cowboy') {
      return (
        <>
          {/* Wide-brimmed Stetson cowboy hat perched cleanly over Knight profile */}
          <path
            className={cls}
            d="M19 53L27 29.5L15.5 28.5L16.5 23.5L24.5 19.5L13 18.5L14 16L24.5 15.5L26 9.5L32 12V53Z"
            style={sL}
          />
          <path
            className={cls}
            d="M32 12L38 9.5L39.5 15.5L50 16L51 18.5L41.5 19.5C44.5 23.5 45.5 29.5 45 36.5L44 53H32Z"
            style={sR}
          />
          <polygon className={cls} points="26,9.5 32,12 38,9.5 35,14 29,14" style={sC} />
        </>
      );
    }

    if (activeAug === 'global-friendly-fire') {
      return (
        <>
          {/* Cleaved Knight silhouette with exposed diagonal fracture channel */}
          <path
            className={cls}
            d="M19 53L26 32L15 28L16 22.5L26 14.5L27 9.5L32 13.5V35.5L23.5 39L32 41.5V53Z"
            style={sL}
          />
          <path
            className={cls}
            d="M32 13.5C40 14.5 45 22.5 45 34.5L32 39V35.5C37 33.5 38 25 32 20.5Z"
            style={sR}
          />
          <path className={cls} d="M32 41.5L44.5 37L44 53H32Z" style={sR} />
          <polygon className={cls} points="27,9.5 32,13.5 26,14.5" style={sC} />
        </>
      );
    }

    return (
      <>
        <path
          className={cls}
          d="M19 53L27 28.5L15 27.5L16 22.5L26 14.5L27 9.5L32 13.5V53Z"
          style={sL}
        />
        <path className={cls} d="M32 13.5C40 14.5 45 22.5 45 34.5L44 53H32Z" style={sR} />
        <polygon className={cls} points="27,9.5 32,13.5 26,14.5" style={sC} />
      </>
    );
  }

  // --- BISHOP SCULPTURES ---
  if (type === 'B') {
    if (activeAug === 'bishop-switch') {
      return (
        <>
          {/* Janus twin-phase offset halves */}
          <path className={cls} d="M18.5 53C19.5 33 23 19.5 31.2 10.5V53Z" style={sL} />
          <path className={cls} d="M31.2 7A2.6 2.6 0 0 0 31.2 12Z" style={sL} />
          <path className={cls} d="M32.8 14.5C41 23 44.5 35.5 45.5 53H32.8Z" style={sR} />
          <path className={cls} d="M32.8 10.8A2.6 2.6 0 0 1 32.8 15.8Z" style={sR} />
        </>
      );
    }

    if (activeAug === 'bishop-edgerunner') {
      return (
        <>
          {/* Swept-back cyber-blade fins */}
          <path
            className={cls}
            d="M17.5 53L21 37L14.5 33L22.5 27.5L17 22.5L32 10V53Z"
            style={sL}
          />
          <path className={cls} d="M32 7A2.6 2.6 0 0 0 32 12Z" style={sL} />
          <path
            className={cls}
            d="M32 10L47 22.5L41.5 27.5L49.5 33L43 37L46.5 53H32Z"
            style={sR}
          />
          <path className={cls} d="M32 7A2.6 2.6 0 0 1 32 12Z" style={sR} />
        </>
      );
    }

    if (activeAug === 'bishop-bounce') {
      return (
        <>
          {/* Faceted crystal dome + twin elastic shock-bumper rings at base */}
          <path className={cls} d="M22 42L20 26L32 12V42Z" style={sL} />
          <path className={cls} d="M16 47H32V42H17.5Z M15 53H32V48H16Z" style={sL} />
          <path className={cls} d="M32 8.5L35 12L32 14L29 12Z" style={sC} />
          <path className={cls} d="M32 12L44 26L42 42H32Z" style={sR} />
          <path className={cls} d="M32 42H46.5L48 47H32Z M32 48H48L49 53H32Z" style={sR} />
        </>
      );
    }

    return (
      <>
        <path className={cls} d="M19 53C20 34.5 23 21.5 32 12.5V53Z" style={sL} />
        <path className={cls} d="M32 8.5A3 3 0 0 0 32 14Z" style={sL} />
        <path className={cls} d="M32 12.5C41 21.5 44 34.5 45 53H32Z" style={sR} />
        <path className={cls} d="M32 8.5A3 3 0 0 1 32 14Z" style={sR} />
      </>
    );
  }

  // --- ROOK SCULPTURES ---
  if (type === 'R') {
    if (activeAug === 'rook-horizon') {
      return (
        <>
          {/* Curved lighthouse dome + flared horizon eaves */}
          <path
            className={cls}
            d="M17 53L20.5 26L15 21.5H20.5C21.5 14 26.5 10.5 32 10.5V53Z"
            style={sL}
          />
          <path
            className={cls}
            d="M32 10.5C37.5 10.5 42.5 14 43.5 21.5H49L43.5 26L47 53H32Z"
            style={sR}
          />
          <circle className={cls} cx="32" cy="9.5" r="2.6" style={sC} />
        </>
      );
    }

    if (activeAug === 'global-chess960') {
      return (
        <>
          {/* Asymmetric Rook battlement + King royal spire hybrid */}
          <path
            className={cls}
            d="M17.5 53L20.5 24H17V13.5H23V18H28.5V13.5H32V53Z"
            style={sL}
          />
          <path
            className={cls}
            d="M32 18L39.5 14L47 18.5L43.5 24L46.5 53H32Z"
            style={sR}
          />
          <path className={cls} d="M35.5 8H38.5V16.5H35.5Z M33 10.8H41V13.5H33Z" style={sR} />
        </>
      );
    }

    return (
      <>
        <path className={cls} d="M18 53L21 23H18V13.5H23.5V18H29V13.5H32V53Z" style={sL} />
        <path className={cls} d="M32 13.5H35V18H40.5V13.5H46V23H43L46 53H32Z" style={sR} />
      </>
    );
  }

  // --- QUEEN SCULPTURES ---
  if (type === 'Q') {
    if (activeAug === 'queen-produce') {
      return (
        <>
          {/* Royal cradle mantle with flared skirt */}
          <path className={cls} d="M15.5 53L13.5 20.5L24 29L32 13V53Z" style={sL} />
          <path className={cls} d="M32 13L40 29L50.5 20.5L48.5 53H32Z" style={sR} />
          <polygon className={cls} points="32,9.5 35,13 32,16.5 29,13" style={sC} />
        </>
      );
    }

    if (activeAug === 'queen-charm') {
      return (
        <>
          {/* Flared mantle wings + graceful twin-horn heart tiara */}
          <path
            className={cls}
            d="M15 53C15.5 40 18.5 32 14 17.5L24 27L32 15.5V53Z"
            style={sL}
          />
          <path
            className={cls}
            d="M32 15.5L40 27L50 17.5C45.5 32 48.5 40 49 53H32Z"
            style={sR}
          />
          <polygon className={cls} points="32,11.5 35,15.5 32,19 29,15.5" style={sC} />
        </>
      );
    }

    if (activeAug === 'queen-regent') {
      return (
        <>
          {/* Queen crown with sovereign King's cross finial + royal shoulder pauldrons */}
          <path
            className={cls}
            d="M15.5 53L18.5 41L13.5 21L23.5 28L29.5 18.5H32V53Z"
            style={sL}
          />
          <path className={cls} d="M30.3 6.5H32V19H30.3Z M26.5 10H32V13.2H26.5Z" style={sL} />
          <path
            className={cls}
            d="M32 18.5H34.5L40.5 28L50.5 21L45.5 41L48.5 53H32Z"
            style={sR}
          />
          <path className={cls} d="M32 6.5H33.7V19H32Z M32 10H37.5V13.2H32Z" style={sR} />
        </>
      );
    }

    return (
      <>
        <path className={cls} d="M18 53L14 20.5L24 29.5L32 13.5V53Z" style={sL} />
        <path className={cls} d="M32 13.5L40 29.5L50 20.5L46 53H32Z" style={sR} />
        <polygon className={cls} points="32,10 35,13.5 32,17 29,13.5" style={sC} />
      </>
    );
  }

  // --- KING SCULPTURES ---
  if (activeAug === 'king-loop') {
    return (
      <>
        <path className={cls} d="M17.5 53L20 45L18 24.5L25.5 21L32 24.5V53Z" style={sL} />
        <path className={cls} d="M30 8.5H32V22.5H30Z M26 12.5H32V16H26Z" style={sL} />
        <path className={cls} d="M32 24.5L38.5 21L46 24.5L44 45L46.5 53H32Z" style={sR} />
        <path className={cls} d="M32 8.5H34V22.5H32Z M32 12.5H38V16H32Z" style={sR} />
        {/* Wrap portal crescents flanking King */}
        <path className={cls} d="M13 24C9.5 30 9.5 39 13 45H15.5C12.5 39 12.5 30 15.5 24Z" style={sL} />
        <path className={cls} d="M51 24C54.5 30 54.5 39 51 45H48.5C51.5 39 51.5 30 48.5 24Z" style={sR} />
      </>
    );
  }

  if (activeAug === 'king-necromancer') {
    return (
      <>
        {/* Hooded funerary shoulders + crescent-scythe finial */}
        <path className={cls} d="M15.5 53L18.5 44L14.5 23L25 18.5L32 23.5V53Z" style={sL} />
        <path className={cls} d="M25 10.5C28.5 6.5 34.5 7 37.5 11C33 10.5 30 13 30 22H28V14Z" style={sL} />
        <path className={cls} d="M32 23.5L39 18.5L49.5 23L45.5 44L48.5 53H32Z" style={sR} />
        <path className={cls} d="M32 9.5H34V22H32Z" style={sR} />
      </>
    );
  }

  if (activeAug === 'king-shotgun') {
    return (
      <>
        {/* Hunter crown rim + double barrel shotgun jutting diagonally */}
        <path className={cls} d="M16 53L19 45L17 23.5L25 20.5L32 24.5V53Z" style={sL} />
        <path className={cls} d="M30 9.5H32V22.5H30Z M26.5 13H32V16.2H26.5Z" style={sL} />
        <path className={cls} d="M32 24.5L39 20.5L47 23.5L45 45L48 53H32Z" style={sR} />
        <path className={cls} d="M32 9.5H34V22.5H32Z M32 13H37.5V16.2H32Z" style={sR} />
        <polygon className={cls} points="13,38 51,23 52.5,27 14.5,42" style={sC} />
      </>
    );
  }

  if (activeAug === 'king-leadership') {
    return (
      <>
        {/* Commander King + flowing battle pennant streaming on left */}
        <path
          className={cls}
          d="M16.5 53L19.5 45L17.5 23.5L25.5 20.5L32 24.5V53Z"
          style={sL}
        />
        <path className={cls} d="M18 16L8.5 19.5L13.5 23.5L8.5 27.5L18.5 30Z" style={sL} />
        <path className={cls} d="M30 8.5H32V22.5H30Z M26 12.5H32V16H26Z" style={sL} />
        <path className={cls} d="M32 24.5L39 20.5L47 23.5L45 45L48 53H32Z" style={sR} />
        <path className={cls} d="M32 8.5H34V22.5H32Z M32 12.5H38V16H32Z" style={sR} />
      </>
    );
  }

  return (
    <>
      <path className={cls} d="M16 53L19 45L17 23.5L25 20.5L32 24.5V53Z" style={sL} />
      <path className={cls} d="M30 8.5H32V22.5H30Z M26 12.5H32V16H26Z" style={sL} />
      <path className={cls} d="M32 24.5L39 20.5L47 23.5L45 45L48 53H32Z" style={sR} />
      <path className={cls} d="M32 8.5H34V22.5H32Z M32 12.5H38V16H32Z" style={sR} />
    </>
  );
};

const ExpressMountGeometry: React.FC<{
  left: string;
  right: string;
  isContour?: boolean;
}> = ({ left, right, isContour }) => {
  const sL: React.CSSProperties = isContour ? { fill: left, stroke: left } : { fill: left };
  const sR: React.CSSProperties = isContour ? { fill: right, stroke: right } : { fill: right };
  const cls = isContour ? 'm-contour' : 'm-plane';

  return (
    <>
      <path className={cls} d="M17 53L23.5 34.5H32V53Z" style={sL} />
      <path className={cls} d="M32 34.5H40.5L47 53H32Z" style={sR} />
      <rect className={cls} x="21.5" y="32" width="10.5" height="3.2" rx="1" style={sL} />
      <rect className={cls} x="32" y="32" width="10.5" height="3.2" rx="1" style={sR} />
    </>
  );
};

function getSunglassesY(type: PieceType): number {
  switch (type) {
    case 'P':
      return 19;
    case 'N':
      return 17;
    case 'B':
      return 20;
    case 'R':
      return 25;
    case 'Q':
      return 26;
    case 'K':
      return 27;
  }
}

function getPalette(visualOwner: Color) {
  if (visualOwner === 'w') {
    return {
      leftFill: '#FDFBF5',
      rightFill: '#D6CEBE',
      capHighlight: '#FFFFFF',
      outerContour: '#2C2824',
      innerContour: '#2C2824',
      outerWidth: 3.1,
      innerWidth: 2.3,
      motifColor: '#2A2723',
      accentColor: '#2E6B4F',
      cleftColor: '#3A3631',
      dangerColor: '#D63B30',
      goldColor: '#B88428',
    };
  }
  return {
    leftFill: '#44413C',
    rightFill: '#201E1C',
    capHighlight: '#5C5850',
    outerContour: '#141311',
    innerContour: '#DDD6C7',
    outerWidth: 4.3,
    innerWidth: 2.3,
    motifColor: '#EAE4D8',
    accentColor: '#66B089',
    cleftColor: '#DDD6C7',
    dangerColor: '#E55A4F',
    goldColor: '#DBA94C',
  };
}

export const MonolithPiece: React.FC<MonolithPieceProps> = ({
  owner,
  type,
  augmentId,
  disguiseType,
  disguiseTurnsLeft,
  isMiniBishop,
  riderType,
  suicideFuse,
  isCharged,
  cooldownLeft,
  className,
}) => {
  const displayType: PieceType = disguiseType ?? type;
  const isDisguised = Boolean(disguiseType);

  const targetVisualOwner: Color = isDisguised ? (owner === 'w' ? 'b' : 'w') : owner;
  const [visualOwner, setVisualOwner] = useState<Color>(targetVisualOwner);
  const prevDisguisedRef = useRef<boolean>(isDisguised);

  useEffect(() => {
    if (prevDisguisedRef.current === isDisguised) {
      setVisualOwner(targetVisualOwner);
      return;
    }
    const startOwner: Color = prevDisguisedRef.current ? (owner === 'w' ? 'b' : 'w') : owner;
    prevDisguisedRef.current = isDisguised;
    setVisualOwner(startOwner);

    let r1 = 0;
    let r2 = 0;
    r1 = requestAnimationFrame(() => {
      r2 = requestAnimationFrame(() => {
        setVisualOwner(targetVisualOwner);
      });
    });
    return () => {
      cancelAnimationFrame(r1);
      cancelAnimationFrame(r2);
    };
  }, [isDisguised, owner, targetVisualOwner]);

  const pal = getPalette(visualOwner);
  const trueOwnerBorder = owner === 'w' ? '#FDFBF5' : '#1E1C1A';
  const activeAug = isDisguised ? undefined : augmentId;
  const isSpy = augmentId === 'pawn-spy';
  const isMountedExpress = type === 'P' && !isDisguised && Boolean(riderType);
  const glassesY = getSunglassesY(displayType);

  return (
    <svg
      viewBox="0 0 64 64"
      className={className ? `piece-monolith ${className}` : 'piece-monolith'}
      width="100%"
      height="100%"
      shapeRendering="geometricPrecision"
      aria-hidden="true"
    >
      {isMountedExpress && riderType ? (
        <>
          <g strokeWidth={pal.outerWidth} strokeLinejoin="round" strokeLinecap="round">
            <ExpressMountGeometry left={pal.outerContour} right={pal.outerContour} isContour />
            <g transform="translate(11.5, -1.5) scale(0.64)">
              <PieceGeometry type={riderType} left={pal.outerContour} right={pal.outerContour} cap={pal.outerContour} isContour />
            </g>
          </g>
          <g strokeWidth={pal.innerWidth} strokeLinejoin="round" strokeLinecap="round">
            <ExpressMountGeometry left={pal.innerContour} right={pal.innerContour} isContour />
            <g transform="translate(11.5, -1.5) scale(0.64)">
              <PieceGeometry type={riderType} left={pal.innerContour} right={pal.innerContour} cap={pal.innerContour} isContour />
            </g>
          </g>
          <g stroke="none">
            <ExpressMountGeometry left={pal.leftFill} right={pal.rightFill} />
            <g transform="translate(11.5, -1.5) scale(0.64)">
              <PieceGeometry type={riderType} left={pal.leftFill} right={pal.rightFill} cap={pal.capHighlight} />
            </g>
          </g>
          <g>
            <path className="m-plane" d="M15.5 36.5L23.5 34L22.5 40.5L15 39Z" style={{ fill: pal.accentColor }} />
            <path className="m-plane" d="M48.5 36.5L40.5 34L41.5 40.5L49 39Z" style={{ fill: pal.accentColor }} />
            <circle className="m-plane" cx="32" cy="43.5" r="2.6" style={{ fill: pal.accentColor }} />
          </g>
        </>
      ) : (
        <>
          {/* Outer dark contour */}
          <g strokeWidth={pal.outerWidth} strokeLinejoin="round" strokeLinecap="round">
            <PieceGeometry
              type={displayType}
              left={pal.outerContour}
              right={pal.outerContour}
              cap={pal.outerContour}
              augmentId={augmentId}
              isDisguised={isDisguised}
              isMiniBishop={!isDisguised && isMiniBishop}
              isContour
            />
          </g>

          {/* Inner opposite-tone rim */}
          <g strokeWidth={pal.innerWidth} strokeLinejoin="round" strokeLinecap="round">
            <PieceGeometry
              type={displayType}
              left={pal.innerContour}
              right={pal.innerContour}
              cap={pal.innerContour}
              augmentId={augmentId}
              isDisguised={isDisguised}
              isMiniBishop={!isDisguised && isMiniBishop}
              isContour
            />
          </g>

          {/* Two-tone foreground planes */}
          <g stroke="none">
            <PieceGeometry
              type={displayType}
              left={pal.leftFill}
              right={pal.rightFill}
              cap={pal.capHighlight}
              augmentId={augmentId}
              isDisguised={isDisguised}
              isMiniBishop={!isDisguised && isMiniBishop}
            />
          </g>

          {/* --- BESPOKE SCULPTURAL SURFACE DETAILS --- */}

          {/* Global Mini Bishop miter cleft */}
          {displayType === 'P' && !isDisguised && isMiniBishop && !activeAug && (
            <path
              className="m-contour"
              d="M33.5 19.5L37.5 23.5"
              strokeWidth="1.9"
              strokeLinecap="round"
              style={{ stroke: pal.cleftColor }}
            />
          )}

          {/* Pawn Spy: dark sunglasses + coat buttons */}
          {isSpy && (
            <g>
              <rect x="22.5" y={glassesY} width="8.5" height="5.2" rx="1.2" fill="#141517" stroke={visualOwner === 'b' ? '#D8D1C4' : '#141517'} strokeWidth="0.9" />
              <rect x="33" y={glassesY} width="8.5" height="5.2" rx="1.2" fill="#141517" stroke={visualOwner === 'b' ? '#D8D1C4' : '#141517'} strokeWidth="0.9" />
              <line x1="31" y1={glassesY + 1.8} x2="33" y2={glassesY + 1.8} stroke={visualOwner === 'b' ? '#D8D1C4' : '#141517'} strokeWidth="1.5" />
              <line x1="24.5" y1={glassesY + 1.5} x2="27" y2={glassesY + 3.7} stroke="rgba(255,255,255,0.45)" strokeWidth="1" strokeLinecap="round" />
              <line x1="35" y1={glassesY + 1.5} x2="37.5" y2={glassesY + 3.7} stroke="rgba(255,255,255,0.45)" strokeWidth="1" strokeLinecap="round" />
            </g>
          )}

          {/* Pawn Assassin: dark stealth mask & twin sheath edge */}
          {displayType === 'P' && activeAug === 'pawn-assassin' && (
            <g>
              <polygon points="24.5,24 32,27 39.5,24 38,29.5 26,29.5" fill={pal.cleftColor} />
              <path d="M29 26.2L31 27M35 26.2L33 27" stroke={pal.accentColor} strokeWidth="1.4" strokeLinecap="round" />
            </g>
          )}

          {/* Pawn Express (empty saddle): side wing trim */}
          {displayType === 'P' && activeAug === 'pawn-express' && (
            <g>
              <path d="M22.5 34.5H41.5" stroke={pal.accentColor} strokeWidth="2.2" strokeLinecap="round" />
              <circle cx="32" cy="41.5" r="2.3" fill={pal.accentColor} />
            </g>
          )}

          {/* Pawn Suicide: curved burning fuse wick & iron rivets (or any ignited uprising pawn!) */}
          {(activeAug === 'pawn-suicide' || (typeof suicideFuse === 'number' && suicideFuse > 0)) && (
            <g>
              <path
                d="M32 12 Q38 6.5 44 10.5"
                fill="none"
                stroke={pal.outerContour}
                strokeWidth="2.4"
                strokeLinecap="round"
              />
              <circle
                cx="44.5"
                cy="10.8"
                r={suicideFuse ? 3.8 : 2.3}
                fill={suicideFuse ? pal.dangerColor : pal.goldColor}
              />
              {displayType === 'P' && (
                <>
                  <circle cx="26.5" cy="34" r="1.1" fill={pal.cleftColor} />
                  <circle cx="37.5" cy="34" r="1.1" fill={pal.cleftColor} />
                  <circle cx="32" cy="24.5" r="3.4" fill="none" stroke={pal.cleftColor} strokeWidth="1.5" opacity="0.55" />
                </>
              )}
            </g>
          )}

          {/* Global Uprising: golden crown gem & ascending rebellion chevron */}
          {displayType === 'P' && activeAug === 'global-uprising' && (
            <g>
              <polygon points="32,12 34.5,14.8 32,17.2 29.5,14.8" fill={pal.goldColor} />
              <path
                d="M25.5 42L32 35.5L38.5 42"
                fill="none"
                stroke={pal.goldColor}
                strokeWidth="2.3"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
              <path
                d="M27.5 47.5L32 43L36.5 47.5"
                fill="none"
                stroke={pal.cleftColor}
                strokeWidth="1.6"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </g>
          )}

          {/* Global True Equality: balanced sovereign scales & golden medallion */}
          {displayType === 'P' && activeAug === 'global-true-equality' && (
            <g>
              <line x1="23.5" y1="36" x2="40.5" y2="36" stroke={pal.goldColor} strokeWidth="2.1" strokeLinecap="round" />
              <line x1="25.5" y1="36" x2="25.5" y2="41.5" stroke={pal.goldColor} strokeWidth="1.5" strokeLinecap="round" />
              <line x1="38.5" y1="36" x2="38.5" y2="41.5" stroke={pal.goldColor} strokeWidth="1.5" strokeLinecap="round" />
              <circle cx="25.5" cy="43" r="2.1" fill={pal.goldColor} />
              <circle cx="38.5" cy="43" r="2.1" fill={pal.goldColor} />
              <circle cx="32" cy="36" r="2.3" fill={pal.accentColor} />
            </g>
          )}

          {/* Global Friendly Fire: glowing crimson fracture seam & crossfire X */}
          {displayType === 'N' && activeAug === 'global-friendly-fire' && (
            <g>
              <line x1="22" y1="39.5" x2="43.5" y2="31.5" stroke={pal.dangerColor} strokeWidth="2.4" strokeLinecap="round" />
              <line x1="27" y1="21" x2="35" y2="27" stroke={pal.dangerColor} strokeWidth="1.8" strokeLinecap="round" />
              <line x1="35" y1="21" x2="27" y2="27" stroke={pal.dangerColor} strokeWidth="1.8" strokeLinecap="round" />
            </g>
          )}

          {/* Global Chess960: opposing shuffle swap arcs across asymmetrical Rook/King tower */}
          {displayType === 'R' && activeAug === 'global-chess960' && (
            <g>
              <path d="M23.5 34.5Q32 28.5 40.5 34.5" fill="none" stroke={pal.accentColor} strokeWidth="2.1" strokeLinecap="round" />
              <polygon points="41.5,35.5 36.8,35.6 39.8,31.4" fill={pal.accentColor} />
              <path d="M40.5 43.5Q32 49.5 23.5 43.5" fill="none" stroke={pal.goldColor} strokeWidth="2.1" strokeLinecap="round" />
              <polygon points="22.5,42.5 27.2,42.4 24.2,46.6" fill={pal.goldColor} />
            </g>
          )}

          {/* Bishop Switch: opposing phase split line across center */}
          {displayType === 'B' && activeAug === 'bishop-switch' && (
            <line
              x1="32"
              y1="11"
              x2="32"
              y2="51"
              stroke={pal.accentColor}
              strokeWidth="1.8"
              strokeDasharray="3 2.5"
            />
          )}

          {/* Bishop Edgerunner: cyber aero visor slit (glows bright when charged) */}
          {displayType === 'B' && activeAug === 'bishop-edgerunner' && (
            <g>
              <path
                d="M25 26L32 22.5L39 26"
                fill="none"
                stroke={isCharged ? '#49D88D' : pal.accentColor}
                strokeWidth={isCharged ? '2.8' : '2'}
                strokeLinecap="round"
              />
              <path
                d="M23.5 34L32 30L40.5 34"
                fill="none"
                stroke={isCharged ? '#49D88D' : pal.cleftColor}
                strokeWidth="1.6"
                strokeLinecap="round"
              />
            </g>
          )}

          {/* Bishop Bounce: crystal cleft + twin spring rubber rings */}
          {displayType === 'B' && activeAug === 'bishop-bounce' && (
            <g>
              <path d="M16.5 44.5H47.5M15.5 50.5H48.5" stroke={pal.accentColor} strokeWidth="1.6" strokeLinecap="round" />
            </g>
          )}

          {/* Knight Bigfoot: oversized armored boot cleats */}
          {displayType === 'N' && activeAug === 'knight-bigfoot' && (
            <g>
              <rect x="14.5" y="48.5" width="7" height="3.2" rx="0.8" fill={pal.accentColor} />
              <rect x="24" y="48.5" width="7" height="3.2" rx="0.8" fill={pal.accentColor} />
              <rect x="33.5" y="48.5" width="7" height="3.2" rx="0.8" fill={pal.accentColor} />
              <rect x="43" y="48.5" width="6.5" height="3.2" rx="0.8" fill={pal.accentColor} />
              <line x1="21.5" y1="42" x2="44" y2="42" stroke={pal.cleftColor} strokeWidth="1.5" />
            </g>
          )}

          {/* Knight Jumper: helical spring bands & brow wing */}
          {displayType === 'N' && activeAug === 'knight-jumper' && (
            <g>
              <path d="M22.5 40.5H42.5 M20.5 45H44.5 M18.5 49.5H46" stroke={pal.accentColor} strokeWidth="1.7" strokeLinecap="round" />
            </g>
          )}

          {/* Knight Cowboy: hat band + knotted bandana */}
          {displayType === 'N' && activeAug === 'knight-cowboy' && (
            <g>
              <line x1="24" y1="15.5" x2="40" y2="15.5" stroke={pal.accentColor} strokeWidth="2.1" strokeLinecap="round" />
              <polygon points="27,29 37,29 32,37" fill={pal.accentColor} stroke={pal.cleftColor} strokeWidth="0.9" />
            </g>
          )}

          {/* Rook LOOK: sculpted brow + horizontal () almond eye + circular pupil */}
          {displayType === 'R' && activeAug === 'rook-gaze' && (
            <g>
              <path
                d="M21 28Q32 23.5 43 28"
                fill="none"
                stroke={visualOwner === 'w' ? '#221F1C' : '#DDD6C7'}
                strokeWidth="1.4"
                strokeLinecap="round"
              />
              <path
                className="m-plane"
                d="M22 36 Q32 26 42 36 Q32 46 22 36 Z"
                style={{
                  fill: visualOwner === 'w' ? '#221F1C' : '#F3EEE4',
                  stroke: visualOwner === 'w' ? '#221F1C' : '#141311',
                }}
                strokeWidth="1.2"
                strokeLinejoin="round"
              />
              <circle
                className="m-plane"
                cx="32"
                cy="36"
                r="3.7"
                style={{
                  fill: visualOwner === 'w' ? '#FDFBF5' : '#1D1B18',
                }}
              />
            </g>
          )}

          {/* Rook Over The Horizon: lighthouse beacon window & curved horizon band */}
          {displayType === 'R' && activeAug === 'rook-horizon' && (
            <g>
              <rect x="27" y="15" width="10" height="5" rx="2" fill={pal.accentColor} />
              <path d="M19.5 34Q32 39 44.5 34" fill="none" stroke={pal.cleftColor} strokeWidth="1.8" strokeLinecap="round" />
              <path d="M19 41Q32 46 45 41" fill="none" stroke={pal.accentColor} strokeWidth="1.8" strokeLinecap="round" />
            </g>
          )}

          {/* Queen Produce (출산): recessed cradle alcove framing a miniature Pawn silhouette */}
          {displayType === 'Q' && activeAug === 'queen-produce' && (
            <g>
              <path
                d="M24 51V39A8 8 0 0 1 40 39V51Z"
                fill={visualOwner === 'w' ? '#36322D' : '#161513'}
                stroke={pal.cleftColor}
                strokeWidth="1.1"
              />
              <circle cx="32" cy="38" r="3" fill={pal.leftFill} />
              <path d="M27.5 50.5L30 41.5H34L36.5 50.5Z" fill={pal.leftFill} />
            </g>
          )}

          {/* Queen Charm: sculpted allure crest on chest */}
          {displayType === 'Q' && activeAug === 'queen-charm' && (
            <g>
              <path
                d="M32 45C32 45 25.5 40.5 25.5 36.2A3.4 3.4 0 0 1 32 34.8A3.4 3.4 0 0 1 38.5 36.2C38.5 40.5 32 45 32 45Z"
                fill={pal.dangerColor}
                stroke={pal.cleftColor}
                strokeWidth="0.9"
              />
            </g>
          )}

          {/* Queen Regent (Queen's Never Cry): royal collar jewel */}
          {displayType === 'Q' && activeAug === 'queen-regent' && (
            <g>
              <polygon points="32,29 36.5,35 32,41 27.5,35" fill={pal.goldColor} stroke={pal.cleftColor} strokeWidth="1" />
            </g>
          )}

          {/* King Loop: subtle portal rim gleam */}
          {displayType === 'K' && activeAug === 'king-loop' && (
            <g>
              <circle cx="32" cy="35" r="3.4" fill="none" stroke={pal.accentColor} strokeWidth="1.9" />
            </g>
          )}

          {/* King Necromancer: glowing skull-rune sigil on chest */}
          {displayType === 'K' && activeAug === 'king-necromancer' && (
            <g>
              <circle cx="32" cy="35" r="4.5" fill={pal.cleftColor} />
              <circle cx="30.2" cy="34.5" r="1.1" fill={pal.accentColor} />
              <circle cx="33.8" cy="34.5" r="1.1" fill={pal.accentColor} />
              <line x1="30.5" y1="38" x2="33.5" y2="38" stroke={pal.leftFill} strokeWidth="1.1" />
            </g>
          )}

          {/* King Shotgun: double barrel & walnut stock contrast overlay */}
          {displayType === 'K' && activeAug === 'king-shotgun' && (
            <g>
              <line x1="14" y1="39.5" x2="50.5" y2="25" stroke="#22201E" strokeWidth="3.6" strokeLinecap="round" />
              <line x1="27" y1="34.3" x2="51" y2="24.8" stroke="#6F747C" strokeWidth="2.1" strokeLinecap="round" />
              <line x1="13.5" y1="39.7" x2="25.5" y2="34.9" stroke="#9B6A42" strokeWidth="3" strokeLinecap="round" />
            </g>
          )}

          {/* King Leadership: pennant stripe */}
          {displayType === 'K' && activeAug === 'king-leadership' && (
            <g>
              <polygon points="16.5,19 11,21 15,23.5 11,26 17,28" fill={pal.accentColor} />
            </g>
          )}

          {/* Status Badges: Suicide active fuse countdown / Cooldown / Spy disguise turns */}
          {typeof suicideFuse === 'number' && suicideFuse > 0 && (
            <g>
              <circle cx="50" cy="14" r="9.2" fill={pal.dangerColor} stroke={trueOwnerBorder} strokeWidth="2.2" />
              <text x="50" y="17.6" textAnchor="middle" fontSize="10.5" fontWeight="700" fill="#FFFFFF" fontFamily="var(--font-mono)">
                {suicideFuse}
              </text>
            </g>
          )}

          {typeof cooldownLeft === 'number' && cooldownLeft > 0 && !(typeof suicideFuse === 'number' && suicideFuse > 0) && !isDisguised && (
            <g>
              <circle cx="50" cy="50" r="8.5" fill="#464A52" stroke={trueOwnerBorder} strokeWidth="1.8" />
              <text x="50" y="53.4" textAnchor="middle" fontSize="9.8" fontWeight="700" fill="#FFFFFF" fontFamily="var(--font-mono)">
                {cooldownLeft}
              </text>
            </g>
          )}

          {isDisguised && typeof disguiseTurnsLeft === 'number' && (
            <g>
              <circle cx="50" cy="14" r="9.2" fill={pal.accentColor} stroke={trueOwnerBorder} strokeWidth="2.2" />
              <text x="50" y="17.6" textAnchor="middle" fontSize="10.5" fontWeight="700" fill="#FFFFFF" fontFamily="var(--font-mono)">
                {disguiseTurnsLeft}
              </text>
            </g>
          )}
        </>
      )}
    </svg>
  );
};
