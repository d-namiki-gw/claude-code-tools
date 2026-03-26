import type { Player } from '../utils/gameRules';

interface Props {
  player: Player;
  isWinner?: boolean;
  isSpeaking?: boolean;
  onClick?: () => void;
}

const LP_DANGER = 1000;
const LP_WARN = 3000;

export function LPDisplay({ player, isWinner, isSpeaking, onClick }: Props) {
  const lpColor =
    player.lp === 0
      ? '#555'
      : player.lp <= LP_DANGER
      ? '#ff5566'
      : player.lp <= LP_WARN
      ? '#f0a030'
      : '#00d87a';

  const lpGlow =
    player.lp === 0
      ? 'none'
      : player.lp <= LP_DANGER
      ? '0 0 28px rgba(255,85,102,0.7), 0 0 8px rgba(255,85,102,0.5)'
      : player.lp <= LP_WARN
      ? '0 0 28px rgba(240,160,48,0.7), 0 0 8px rgba(240,160,48,0.5)'
      : '0 0 28px rgba(0,216,122,0.6), 0 0 8px rgba(0,216,122,0.4)';

  const lpStr = player.lp.toLocaleString();
  const lpFontSize =
    lpStr.length <= 6 ? 'clamp(52px, 12vw, 88px)' :
                        'clamp(40px, 10vw, 72px)';

  const barGradient =
    player.lp === 0
      ? '#333'
      : player.lp <= LP_DANGER
      ? 'linear-gradient(90deg, #c02040, #ff5566)'
      : player.lp <= LP_WARN
      ? 'linear-gradient(90deg, #c07010, #f0c040)'
      : 'linear-gradient(90deg, #008844, #00d87a)';

  return (
    <div
      style={{
        ...styles.card,
        ...(isSpeaking ? styles.cardSpeaking : {}),
        ...(onClick ? styles.cardClickable : {}),
      }}
      onClick={onClick}
    >
      {/* inner light sweep */}
      <div style={styles.innerGlow} />

      {isSpeaking && <div style={styles.speakingBadge}>🎙 発話中</div>}
      {isWinner && <div style={styles.winnerBadge}>WIN</div>}
      <div style={styles.name}>{player.name}</div>
      <div
        style={{
          ...styles.lp,
          color: lpColor,
          fontSize: lpFontSize,
          textShadow: lpGlow,
        }}
      >
        {lpStr}
      </div>
      <div style={styles.lpLabel}>LIFE POINTS</div>
      <div style={styles.bar}>
        <div
          style={{
            ...styles.barFill,
            width: `${(player.lp / 8000) * 100}%`,
            background: barGradient,
          }}
        />
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  card: {
    flex: 1,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(10, 10, 28, 0.65)',
    backdropFilter: 'blur(20px)',
    WebkitBackdropFilter: 'blur(20px)',
    borderRadius: 20,
    padding: '16px 12px',
    margin: 8,
    position: 'relative',
    overflow: 'hidden',
    border: '1px solid rgba(200, 146, 42, 0.22)',
    boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.06), 0 8px 32px rgba(0,0,0,0.6)',
    transition: 'border-color 0.25s ease, box-shadow 0.25s ease',
  },
  cardSpeaking: {
    border: '1px solid rgba(68, 136, 255, 0.75)',
    boxShadow: '0 0 0 1px rgba(68,136,255,0.25), 0 0 28px rgba(68,136,255,0.35), inset 0 0 24px rgba(68,136,255,0.08)',
  },
  innerGlow: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: '50%',
    background: 'linear-gradient(180deg, rgba(255,255,255,0.04) 0%, transparent 100%)',
    pointerEvents: 'none',
    borderRadius: '20px 20px 0 0',
  },
  speakingBadge: {
    position: 'absolute',
    top: 8,
    left: 8,
    backgroundColor: 'rgba(68,136,255,0.85)',
    color: '#fff',
    fontFamily: "'Noto Sans JP', sans-serif",
    fontWeight: 700,
    fontSize: 10,
    padding: '2px 8px',
    borderRadius: 6,
    letterSpacing: 0.5,
  },
  winnerBadge: {
    position: 'absolute',
    top: 8,
    right: 8,
    background: 'linear-gradient(135deg, #c8922a, #f0c060)',
    color: '#0a0a1c',
    fontFamily: "'Cinzel', serif",
    fontWeight: 900,
    fontSize: 11,
    padding: '2px 10px',
    borderRadius: 6,
    letterSpacing: 1,
    boxShadow: '0 2px 8px rgba(200,146,42,0.5)',
  },
  name: {
    fontFamily: "'Noto Sans JP', sans-serif",
    fontSize: 15,
    color: 'rgba(237,224,196,0.65)',
    marginBottom: 6,
    fontWeight: 600,
    letterSpacing: 0.5,
  },
  lp: {
    fontFamily: "'Bebas Neue', sans-serif",
    fontWeight: 400,
    fontVariantNumeric: 'tabular-nums',
    letterSpacing: 2,
    lineHeight: 0.92,
  },
  lpLabel: {
    fontFamily: "'Cinzel', serif",
    fontSize: 9,
    color: 'rgba(200,146,42,0.55)',
    marginTop: 6,
    marginBottom: 14,
    letterSpacing: 3,
  },
  bar: {
    width: '100%',
    height: 4,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: 2,
    overflow: 'hidden',
  },
  cardClickable: {
    cursor: 'pointer',
  },
  barFill: {
    height: '100%',
    borderRadius: 2,
    transition: 'width 0.5s ease',
  },
};
