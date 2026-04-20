import type { LPEvent, DamageType } from '../utils/gameRules';

interface Props {
  events: LPEvent[];
  playerNames: string[];
  onEventClick?: (event: LPEvent, index: number) => void;
  hideHeader?: boolean;
}

const DAMAGE_TYPE_LABEL: Record<DamageType, string> = {
  battle: '戦闘',
  effect: '効果',
  cost: 'コスト',
};

function getTypeLabel(e: LPEvent): string {
  if (e.type === 'damage') return e.damageType ? DAMAGE_TYPE_LABEL[e.damageType] + 'ダメージ' : 'ダメージ';
  if (e.type === 'heal') return '回復';
  if (e.type === 'half') return 'LP半減';
  return 'LP指定';
}

const TYPE_COLOR: Record<LPEvent['type'], string> = {
  damage: '#ff5566',
  heal: '#00d87a',
  set: '#5599ff',
  half: '#f0a030',
};

function EventCard({ e, align, onClick }: { e: LPEvent; align: 'left' | 'right'; onClick?: () => void }) {
  const color = TYPE_COLOR[e.type];
  const amountLabel =
    e.type === 'set' ? `→${e.lpAfter.toLocaleString()}`
    : e.type === 'half' ? `-${e.amount.toLocaleString()}`
    : `${e.type === 'damage' ? '-' : '+'}${e.amount.toLocaleString()}`;
  const time = new Date(e.timestamp).toLocaleTimeString('ja-JP', {
    hour: '2-digit', minute: '2-digit', second: '2-digit',
  });

  return (
    <div
      onClick={onClick}
      style={{
        ...styles.card,
        ...(align === 'right' ? styles.cardRight : styles.cardLeft),
        ...(onClick ? styles.cardClickable : {}),
        borderColor: color + '44',
      }}
    >
      <div style={styles.cardTime}>{time}</div>
      <div style={styles.cardBody}>
        <span style={{ ...styles.cardAmount, color }}>{amountLabel}</span>
        <span style={{ ...styles.cardType, color }}>{getTypeLabel(e)}</span>
        <span style={styles.cardLp}>{e.lpBefore.toLocaleString()}→{e.lpAfter.toLocaleString()}</span>
      </div>
    </div>
  );
}

export function EventLog({ events, playerNames, onEventClick, hideHeader }: Props) {
  if (events.length === 0) {
    return <div style={styles.empty}>イベントがここに表示されます</div>;
  }

  return (
    <div style={styles.container}>
      {!hideHeader && (
        <div style={styles.colHeaders}>
          <div style={styles.colHeader}>{playerNames[0]}</div>
          <div style={styles.centerLine} />
          <div style={{ ...styles.colHeader, textAlign: 'right' }}>{playerNames[1]}</div>
        </div>
      )}

      {/* イベント一覧 */}
      {events.map((e, i) => {
        const clickable = i !== 0 ? () => onEventClick?.(e, i) : undefined;

        if (e.playerId === null) {
          // 対象不明：中央に表示
          return (
            <div key={e.id} style={styles.row}>
              <div style={styles.side} />
              <div style={styles.centerCol}>
                <div
                  onClick={clickable}
                  style={{ ...styles.cardCenter, ...(clickable ? styles.cardClickable : {}) }}
                >
                  <div style={styles.cardTime}>
                    {new Date(e.timestamp).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                  </div>
                  <div style={{ color: TYPE_COLOR[e.type], fontWeight: 700, fontSize: 13 }}>不明 {e.type === 'damage' ? `-${e.amount.toLocaleString()}` : `+${e.amount.toLocaleString()}`}</div>
                </div>
              </div>
              <div style={styles.side} />
            </div>
          );
        }

        const isP1 = e.playerId === 0;
        return (
          <div key={e.id} style={styles.row}>
            <div style={styles.side}>
              {isP1 && <EventCard e={e} align="left" onClick={clickable} />}
            </div>
            <div style={styles.centerCol}>
              <div style={styles.dot} />
            </div>
            <div style={{ ...styles.side, alignItems: 'flex-start' }}>
              {!isP1 && <EventCard e={e} align="right" onClick={clickable} />}
            </div>
          </div>
        );
      })}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    display: 'flex',
    flexDirection: 'column',
    gap: 8,
  },
  empty: {
    color: 'rgba(237,224,196,0.22)',
    textAlign: 'center',
    padding: '24px 0',
    fontSize: 13,
  },
  colHeaders: {
    display: 'flex',
    alignItems: 'center',
    marginBottom: 4,
    gap: 0,
  },
  colHeader: {
    flex: 1,
    fontSize: 11,
    fontWeight: 700,
    color: 'rgba(200,146,42,0.4)',
    letterSpacing: 0.5,
  },
  centerLine: {
    width: 1,
    alignSelf: 'stretch',
    backgroundColor: 'rgba(200,146,42,0.12)',
    flexShrink: 0,
    margin: '0 8px',
  },
  row: {
    display: 'flex',
    alignItems: 'center',
    gap: 0,
    minHeight: 48,
  },
  side: {
    flex: 1,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'flex-end',
  },
  centerCol: {
    width: 40,
    flexShrink: 0,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: {
    width: 5,
    height: 5,
    borderRadius: '50%',
    backgroundColor: 'rgba(200,146,42,0.3)',
    flexShrink: 0,
  },
  card: {
    backgroundColor: 'rgba(10,10,28,0.55)',
    borderRadius: 8,
    padding: '6px 10px',
    border: '1px solid',
    display: 'flex',
    flexDirection: 'column',
    gap: 2,
    width: '100%',
    boxSizing: 'border-box',
  },
  cardLeft: {},
  cardRight: {},
  cardClickable: {
    cursor: 'pointer',
  },
  cardCenter: {
    backgroundColor: 'rgba(10,10,28,0.55)',
    borderRadius: 8,
    padding: '5px 10px',
    border: '1px solid rgba(200,146,42,0.2)',
    textAlign: 'center',
  },
  cardTime: {
    fontSize: 10,
    color: 'rgba(237,224,196,0.25)',
    fontVariantNumeric: 'tabular-nums',
    marginBottom: 2,
  },
  cardBody: {
    display: 'flex',
    alignItems: 'baseline',
    gap: 6,
    flexWrap: 'wrap',
  },
  cardAmount: {
    fontFamily: "'Bebas Neue', sans-serif",
    fontSize: 16,
    fontWeight: 400,
    letterSpacing: 1,
    fontVariantNumeric: 'tabular-nums',
  },
  cardType: {
    fontSize: 11,
    fontWeight: 600,
  },
  cardLp: {
    fontSize: 10,
    color: 'rgba(237,224,196,0.28)',
    fontVariantNumeric: 'tabular-nums',
    marginLeft: 'auto',
  },
};
