import type { Color } from '@chesu/engine';
import type { PlayerAvatar } from '@chesu/protocol';
import React from 'react';
import { MonolithPiece } from './MonolithPiece.js';

interface AvatarSquareProps {
  avatar?: PlayerAvatar;
  size?: number;
  owner?: Color;
  className?: string;
  alt?: string;
}

export const AvatarSquare: React.FC<AvatarSquareProps> = ({
  avatar,
  size = 40,
  owner = 'w',
  className,
  alt = '프로필 사진',
}) => {
  const isImage = avatar?.kind === 'image' && Boolean(avatar.dataUrl);
  const pieceType = avatar?.pieceType ?? 'P';

  return (
    <div
      className={`chesu-avatar-square${className ? ` ${className}` : ''}`}
      style={{
        width: `${size}px`,
        height: `${size}px`,
      }}
    >
      {isImage ? (
        <img src={avatar!.dataUrl} alt={alt} />
      ) : (
        <MonolithPiece owner={owner} type={pieceType} />
      )}
    </div>
  );
};
