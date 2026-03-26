import type { ParsedEvent } from '../utils/eventParser';
import type { PlayerId } from '../utils/gameRules';

interface Props {
  transcript: string;
  parsedEvent: ParsedEvent;
  playerNames: string[];
  onAssign: (playerId: PlayerId) => void;
  onDiscard: () => void;
}

const TYPE_LABEL: Record<ParsedEvent['type'], string> = {
  damage: 'ダメージ',
  heal: '回復',
  set: 'LP設定',
};

export function PendingEventAlert({
  transcript,
  parsedEvent,
  playerNames,
  onAssign,
  onDiscard,
}: Props) {
  return (
    <div style={styles.overlay}>
      <div style={styles.card}>
        <div style={styles.transcript}>🗣 「{transcript}」</div>
        <div style={styles.event}>
          {TYPE_LABEL[parsedEvent.type]}: <strong>{parsedEvent.amount.toLocaleString()}</strong>
        </div>
        <div style={styles.question}>誰に適用しますか？</div>
        <div style={styles.buttons}>
          {playerNames.map((name, i) => (
            <button
              key={i}
              onClick={() => onAssign(i as PlayerId)}
              style={styles.playerBtn}
            >
              {name}
            </button>
          ))}
          <button onClick={onDiscard} style={styles.discardBtn}>
            無視
          </button>
        </div>
      </div>
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  overlay: {
    position: 'fixed',
    inset: 0,
    backgroundColor: 'rgba(0,0,0,0.65)',
    backdropFilter: 'blur(4px)',
    WebkitBackdropFilter: 'blur(4px)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 100,
  },
  card: {
    backgroundColor: 'rgba(10,10,28,0.92)',
    backdropFilter: 'blur(20px)',
    WebkitBackdropFilter: 'blur(20px)',
    borderRadius: 18,
    padding: 24,
    maxWidth: 360,
    width: '90%',
    border: '1px solid rgba(200,146,42,0.35)',
    boxShadow: '0 16px 48px rgba(0,0,0,0.8), inset 0 1px 0 rgba(255,255,255,0.06)',
    display: 'flex',
    flexDirection: 'column',
    gap: 12,
    textAlign: 'center',
  },
  transcript: {
    color: 'rgba(237,224,196,0.5)',
    fontSize: 13,
    fontStyle: 'italic',
    lineHeight: 1.5,
  },
  event: {
    fontFamily: "'Bebas Neue', sans-serif",
    color: '#ede0c4',
    fontSize: 24,
    letterSpacing: 2,
  },
  question: {
    color: 'rgba(237,224,196,0.45)',
    fontSize: 13,
  },
  buttons: {
    display: 'flex',
    gap: 8,
    justifyContent: 'center',
    flexWrap: 'wrap',
  },
  playerBtn: {
    padding: '10px 20px',
    borderRadius: 24,
    border: '1px solid rgba(200,146,42,0.45)',
    background: 'linear-gradient(135deg, rgba(200,146,42,0.2), rgba(240,192,96,0.25))',
    color: '#f0c060',
    fontFamily: "'Noto Sans JP', sans-serif",
    fontWeight: 700,
    fontSize: 14,
    cursor: 'pointer',
  },
  discardBtn: {
    padding: '10px 16px',
    borderRadius: 24,
    border: '1px solid rgba(237,224,196,0.15)',
    backgroundColor: 'transparent',
    color: 'rgba(237,224,196,0.4)',
    fontFamily: "'Noto Sans JP', sans-serif",
    fontSize: 13,
    cursor: 'pointer',
  },
};
