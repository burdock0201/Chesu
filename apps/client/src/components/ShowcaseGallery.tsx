import { BUILT_IN_AUGMENTS, type AugmentTier } from '@chesu/engine';
import React from 'react';
import { MonolithPiece } from './MonolithPiece.js';

interface ShowcaseGalleryProps {
  onExit: () => void;
}

const TIERS: AugmentTier[] = ['SILVER', 'GOLD', 'PRISM'];

export const ShowcaseGallery: React.FC<ShowcaseGalleryProps> = ({ onExit }) => {
  const pieceAugs = BUILT_IN_AUGMENTS.filter((a) => a.scope === 'PIECE');
  const globalAugs = BUILT_IN_AUGMENTS.filter((a) => a.scope === 'GLOBAL');

  return (
    <div className="showcase-page">
      <header className="showcase-header">
        <div>
          <h1 className="showcase-title">Chesu · 24개 증강 모노리스 아트워크 도감</h1>
          <p className="showcase-sub">
            개인 증강 19종 (실버 6 · 골드 8 · 프리즘 5) + 글로벌 5종 — 백/흑 기물 실제 보드 명암 대비 검수
          </p>
        </div>
        <button type="button" className="btn-tactile btn-primary" onClick={onExit}>
          대국으로 돌아가기
        </button>
      </header>

      {TIERS.map((tier) => {
        const items = pieceAugs.filter((a) => a.tier === tier);
        return (
          <section key={tier} className="showcase-section">
            <h2 className={`showcase-tier-heading is-tier-${tier.toLowerCase()}`}>
              {tier} TIER ({items.length})
            </h2>
            <div className="showcase-grid">
              {items.map((def) => {
                const type = def.pieceType ?? 'P';
                return (
                  <div key={def.id} className={`showcase-card is-tier-${tier.toLowerCase()}`}>
                    <div className="showcase-pair">
                      <div className="showcase-sq is-light-sq">
                        <MonolithPiece
                          owner="w"
                          type={type}
                          augmentId={def.id}
                          suicideFuse={def.id === 'pawn-suicide' ? 2 : undefined}
                          isCharged={def.id === 'bishop-edgerunner'}
                        />
                      </div>
                      <div className="showcase-sq is-dark-sq">
                        <MonolithPiece
                          owner="b"
                          type={type}
                          augmentId={def.id}
                          suicideFuse={def.id === 'pawn-suicide' ? 2 : undefined}
                          isCharged={def.id === 'bishop-edgerunner'}
                        />
                      </div>
                    </div>
                    <div className="showcase-meta">
                      <div className="showcase-name-row">
                        <span className="showcase-piece-badge tnum">{type}</span>
                        <strong>{def.name}</strong>
                      </div>
                      <p className="showcase-desc">{def.description}</p>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>
        );
      })}

      <section className="showcase-section">
        <h2 className="showcase-tier-heading">GLOBAL AUGMENTS ({globalAugs.length})</h2>
        <div className="showcase-grid">
          {globalAugs.map((def) => (
            <div key={def.id} className="showcase-card">
              <div className="showcase-pair">
                <div className="showcase-sq is-light-sq">
                  <MonolithPiece
                    owner="w"
                    type={
                      def.id === 'global-friendly-fire'
                        ? 'N'
                        : def.id === 'global-chess960'
                          ? 'R'
                          : 'P'
                    }
                    isMiniBishop={def.id === 'mini-bishop'}
                    augmentId={def.id !== 'mini-bishop' ? def.id : undefined}
                  />
                </div>
                <div className="showcase-sq is-dark-sq">
                  <MonolithPiece
                    owner="b"
                    type={
                      def.id === 'global-friendly-fire'
                        ? 'N'
                        : def.id === 'global-chess960'
                          ? 'R'
                          : 'P'
                    }
                    isMiniBishop={def.id === 'mini-bishop'}
                    augmentId={def.id !== 'mini-bishop' ? def.id : undefined}
                  />
                </div>
              </div>
              <div className="showcase-meta">
                <div className="showcase-name-row">
                  <span className="showcase-piece-badge">GLB</span>
                  <strong>{def.name}</strong>
                </div>
                <p className="showcase-desc">{def.description}</p>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
