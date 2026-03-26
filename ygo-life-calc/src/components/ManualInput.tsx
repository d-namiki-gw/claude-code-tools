import { useState } from 'react';
import type { PlayerId } from '../utils/gameRules';

interface Props {
  playerNames: string[];
  onSubmit: (playerId: PlayerId, type: 'damage' | 'heal' | 'set', amount: number) => void;
}

type EventType = 'damage' | 'heal' | 'set';

const TYPE_LABELS: Record<EventType, string> = {
  damage: 'ダメージ',
  heal: '回復',
  set: 'LP指定',
};

export function ManualInput({ playerNames, onSubmit }: Props) {
  const [amount, setAmount] = useState('');
  const [type, setType] = useState<EventType>('damage');
  const [playerId, setPlayerId] = useState<PlayerId>(0);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const n = parseInt(amount, 10);
    if (!isNaN(n) && n > 0) {
      onSubmit(playerId, type, n);
      setAmount('');
    }
  };

  return (
    <form onSubmit={handleSubmit} style={styles.form}>
      <select
        value={playerId}
        onChange={(e) => setPlayerId(Number(e.target.value) as PlayerId)}
        style={styles.select}
      >
        {playerNames.map((name, i) => (
          <option key={i} value={i}>{name}</option>
        ))}
      </select>
      <select
        value={type}
        onChange={(e) => setType(e.target.value as EventType)}
        style={styles.select}
      >
        {(Object.keys(TYPE_LABELS) as EventType[]).map((t) => (
          <option key={t} value={t}>{TYPE_LABELS[t]}</option>
        ))}
      </select>
      <input
        type="number"
        value={amount}
        onChange={(e) => setAmount(e.target.value)}
        placeholder="数値"
        min={1}
        style={styles.input}
      />
      <button type="submit" style={styles.button}>
        適用
      </button>
    </form>
  );
}

const styles: Record<string, React.CSSProperties> = {
  form: {
    display: 'flex',
    gap: 8,
    alignItems: 'center',
    flexWrap: 'wrap',
  },
  select: {
    padding: '6px 10px',
    borderRadius: 8,
    border: '1px solid #2d2d4e',
    backgroundColor: '#1a1a2e',
    color: '#ccc',
    fontSize: 13,
    cursor: 'pointer',
  },
  input: {
    padding: '6px 10px',
    borderRadius: 8,
    border: '1px solid #2d2d4e',
    backgroundColor: '#1a1a2e',
    color: '#fff',
    fontSize: 14,
    width: 90,
    fontVariantNumeric: 'tabular-nums',
  },
  button: {
    padding: '6px 16px',
    borderRadius: 8,
    border: 'none',
    backgroundColor: '#4488ff',
    color: '#fff',
    fontWeight: 700,
    fontSize: 13,
    cursor: 'pointer',
  },
};
