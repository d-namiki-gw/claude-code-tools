import { useState } from 'react';
import type { PlayerId } from '../utils/gameRules';

type EventType = 'damage' | 'heal' | 'set' | 'half';

interface Props {
  playerId: PlayerId;
  playerName: string;
  currentLP: number;
  onSubmit: (playerId: PlayerId, type: EventType, amount: number) => void;
  onClose: () => void;
}

export function LPInputModal({ playerId, playerName, currentLP, onSubmit, onClose }: Props) {
  const [input, setInput] = useState('');

  const handleKey = (key: string) => {
    if (key === '00') {
      setInput((v) => (v === '' ? '' : v + '00'));
    } else if (key === '000') {
      setInput((v) => (v === '' || v.length + 3 > 7 ? v : v + '000'));
    } else {
      if (input.length >= 7) return;
      setInput((v) => (v === '0' ? key : v + key));
    }
  };

  const apply = (type: 'damage' | 'heal' | 'set') => {
    const n = parseInt(input, 10);
    if (!isNaN(n) && n > 0) {
      onSubmit(playerId, type, n);
      onClose();
    }
  };

  const hasInput = input !== '' && input !== '0';

  // 5列グリッド: 左列=ショートカット、中3列=テンキー、右列=アクション
  // 行 1: [1/2   ] [7] [8] [9] [セット  ]
  // 行 2: [LP=100] [4] [5] [6] [回復    ]
  // 行 3: [CLR   ] [1] [2] [3] [ダメージ]
  // 行 4: [空    ] [0] [00][000] [⌫     ]
  type GridCell = React.ReactNode;
  const rows: [GridCell, string, string, string, GridCell][] = [
    [
      <button key="lp100" onClick={() => { onSubmit(playerId, 'set', 100); onClose(); }} style={{ ...styles.cell, ...styles.shortcutLp100 }}>LP=100</button>,
      '7', '8', '9',
      <button key="set" onClick={() => apply('set')} disabled={!hasInput} style={{ ...styles.cell, ...styles.actionSet, opacity: hasInput ? 1 : 0.35 }}>セット</button>,
    ],
    [
      <button key="half" onClick={() => { onSubmit(playerId, 'half', 0); onClose(); }} style={{ ...styles.cell, ...styles.shortcutHalf }}>1/2</button>,
      '4', '5', '6',
      <button key="heal" onClick={() => apply('heal')} disabled={!hasInput} style={{ ...styles.cell, ...styles.actionHeal, opacity: hasInput ? 1 : 0.35 }}>回復</button>,
    ],
    [
      <button key="clr" onClick={() => setInput('')} style={{ ...styles.cell, ...styles.shortcutClear }}>CLR</button>,
      '1', '2', '3',
      <button key="damage" onClick={() => apply('damage')} disabled={!hasInput} style={{ ...styles.cell, ...styles.actionDamage, opacity: hasInput ? 1 : 0.35 }}>ダメージ</button>,
    ],
    [
      <div key="spacer" style={styles.cellSpacer} />,
      '0', '00', '000',
      <button key="back" onClick={() => setInput((v) => v.slice(0, -1))} style={{ ...styles.cell, ...styles.keyBack }}>⌫</button>,
    ],
  ];

  return (
    <div style={styles.overlay} onClick={onClose}>
      <div style={styles.modal} onClick={(e) => e.stopPropagation()}>

        {/* ヘッダー: 左上に閉じるボタン */}
        <div style={styles.header}>
          <button onClick={onClose} style={styles.closeBtn}>✕</button>
          <div style={styles.playerName}>
            {playerName}
            <span style={styles.currentLP}>{currentLP.toLocaleString()} LP</span>
          </div>
        </div>

        <div style={styles.display}>
          {input ? Number(input).toLocaleString() : <span style={styles.placeholder}>0</span>}
        </div>

        <div style={styles.grid}>
          {rows.map((row, ri) =>
            row.map((cell, ci) =>
              typeof cell === 'string' ? (
                <button
                  key={`${ri}-${ci}`}
                  onClick={() => handleKey(cell)}
                  style={{ ...styles.cell, ...styles.keyNum }}
                >
                  {cell}
                </button>
              ) : cell
            )
          )}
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
    alignItems: 'flex-end',
    justifyContent: 'center',
    zIndex: 100,
  },
  modal: {
    width: '100%',
    maxWidth: 480,
    backgroundColor: 'rgba(8,8,22,0.96)',
    backdropFilter: 'blur(24px)',
    WebkitBackdropFilter: 'blur(24px)',
    borderRadius: '20px 20px 0 0',
    borderTop: '1px solid rgba(200,146,42,0.3)',
    padding: '16px 16px 32px',
    display: 'flex',
    flexDirection: 'column',
    gap: 10,
  },
  header: {
    display: 'flex',
    alignItems: 'center',
    gap: 10,
  },
  closeBtn: {
    padding: '6px 10px',
    borderRadius: 8,
    border: '1px solid rgba(237,224,196,0.15)',
    backgroundColor: 'transparent',
    color: 'rgba(237,224,196,0.4)',
    fontSize: 14,
    cursor: 'pointer',
    flexShrink: 0,
  },
  playerName: {
    flex: 1,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    fontFamily: "'Noto Sans JP', sans-serif",
    fontSize: 15,
    fontWeight: 700,
    color: 'rgba(237,224,196,0.65)',
    letterSpacing: 1,
  },
  currentLP: {
    fontFamily: "'Bebas Neue', sans-serif",
    fontSize: 16,
    fontWeight: 400,
    letterSpacing: 1,
    color: 'rgba(237,224,196,0.3)',
    fontVariantNumeric: 'tabular-nums',
  },
  display: {
    fontFamily: "'Bebas Neue', sans-serif",
    textAlign: 'center',
    fontSize: 56,
    fontWeight: 400,
    fontVariantNumeric: 'tabular-nums',
    letterSpacing: 3,
    color: '#f0c060',
    textShadow: '0 0 20px rgba(240,192,96,0.5)',
    minHeight: 60,
    lineHeight: '60px',
  },
  placeholder: {
    color: 'rgba(237,224,196,0.15)',
  },
  grid: {
    display: 'grid',
    gridTemplateColumns: 'repeat(5, 1fr)',
    gap: 6,
  },
  cell: {
    padding: '14px 0',
    borderRadius: 10,
    border: 'none',
    fontFamily: "'Noto Sans JP', sans-serif",
    fontSize: 16,
    fontWeight: 600,
    cursor: 'pointer',
    lineHeight: 1.25,
    fontVariantNumeric: 'tabular-nums',
  },
  cellSpacer: {
    borderRadius: 10,
  },
  keyNum: {
    backgroundColor: 'rgba(20,20,48,0.8)',
    color: '#ede0c4',
    border: '1px solid rgba(255,255,255,0.07)',
  },
  keyBack: {
    backgroundColor: 'rgba(40,10,10,0.8)',
    color: '#ff8888',
    border: '1px solid rgba(255,85,102,0.2)',
  },
  shortcutHalf: {
    border: '1px solid rgba(240,160,48,0.4)',
    backgroundColor: 'rgba(240,160,48,0.1)',
    color: '#f0a030',
  },
  shortcutLp100: {
    border: '1px solid rgba(68,136,255,0.4)',
    backgroundColor: 'rgba(68,136,255,0.1)',
    color: 'rgba(100,160,255,0.9)',
    fontSize: 11,
  },
  shortcutClear: {
    border: '1px solid rgba(237,224,196,0.15)',
    backgroundColor: 'rgba(237,224,196,0.05)',
    color: 'rgba(237,224,196,0.4)',
  },
  actionSet: {
    background: 'linear-gradient(135deg, rgba(34,68,136,0.9), rgba(50,100,200,0.9))',
    color: '#fff',
    fontSize: 13,
    border: '1px solid rgba(68,136,255,0.4)',
  },
  actionHeal: {
    background: 'linear-gradient(135deg, rgba(0,100,60,0.9), rgba(0,180,100,0.9))',
    color: '#fff',
    fontSize: 13,
    border: '1px solid rgba(0,200,100,0.3)',
  },
  actionDamage: {
    background: 'linear-gradient(135deg, rgba(120,20,40,0.9), rgba(192,41,74,0.9))',
    color: '#fff',
    fontSize: 13,
    border: '1px solid rgba(255,85,102,0.3)',
  },
};
