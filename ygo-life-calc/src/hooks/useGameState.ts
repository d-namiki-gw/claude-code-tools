import { useCallback, useReducer } from 'react';
import { INITIAL_LP, PLAYER_COUNT, applyEvent } from '../utils/gameRules';
import type { Player, LPEvent, PlayerId, DamageType } from '../utils/gameRules';

interface GameState {
  players: Player[];
  events: LPEvent[];
  phase: 'setup' | 'playing';
}

type Action =
  | { type: 'SET_NAME'; playerId: PlayerId; name: string }
  | { type: 'ADD_EVENT'; event: LPEvent }
  | { type: 'ADD_EVENTS'; events: LPEvent[] }
  | { type: 'UNDO' }
  | { type: 'RESET' }
  | { type: 'START_GAME' };

function initialPlayers(): Player[] {
  return Array.from({ length: PLAYER_COUNT }, (_, i) => ({
    id: i as PlayerId,
    name: `プレイヤー${i + 1}`,
    lp: INITIAL_LP,
  }));
}

function reducer(state: GameState, action: Action): GameState {
  switch (action.type) {
    case 'SET_NAME':
      return {
        ...state,
        players: state.players.map((p) =>
          p.id === action.playerId ? { ...p, name: action.name } : p
        ),
      };

    case 'ADD_EVENT': {
      const e = action.event;
      const players = state.players.map((p) =>
        p.id === e.playerId ? { ...p, lp: e.lpAfter } : p
      );
      return { ...state, players, events: [e, ...state.events] };
    }

    case 'ADD_EVENTS': {
      // 複数イベントを順番に適用（2件目は1件目適用後のLPを参照）
      let players = state.players;
      const newEvents: LPEvent[] = [];
      for (const e of action.events) {
        players = players.map((p) =>
          p.id === e.playerId ? { ...p, lp: e.lpAfter } : p
        );
        newEvents.push(e);
      }
      return { ...state, players, events: [...newEvents.reverse(), ...state.events] };
    }

    case 'UNDO': {
      if (state.events.length === 0) return state;
      const [last, ...rest] = state.events;
      if (last.playerId === null) return { ...state, events: rest };
      const players = state.players.map((p) =>
        p.id === last.playerId ? { ...p, lp: last.lpBefore } : p
      );
      return { ...state, players, events: rest };
    }

    case 'RESET':
      return { players: initialPlayers(), events: [], phase: 'playing' };

    case 'START_GAME':
      return { ...state, phase: 'playing' };

    default:
      return state;
  }
}

export function useGameState() {
  const [state, dispatch] = useReducer(reducer, {
    players: initialPlayers(),
    events: [],
    phase: 'playing',
  });

  const setPlayerName = useCallback(
    (playerId: PlayerId, name: string) =>
      dispatch({ type: 'SET_NAME', playerId, name }),
    []
  );

  const addEvent = useCallback(
    (
      playerId: PlayerId | null,
      type: LPEvent['type'],
      amount: number,
      transcript: string,
      speakerConfidence: number,
      damageType?: DamageType
    ) => {
      const player = playerId !== null
        ? state.players.find((p) => p.id === playerId)
        : null;
      const lpBefore = player?.lp ?? INITIAL_LP;
      const lpAfter = player
        ? applyEvent(lpBefore, { type, amount })
        : lpBefore;
      // half の場合は実際の支払い量をログに記録
      const storedAmount = type === 'half' ? lpBefore - lpAfter : amount;

      const event: LPEvent = {
        id: `${Date.now()}-${Math.random()}`,
        timestamp: Date.now(),
        playerId,
        type,
        damageType,
        amount: storedAmount,
        lpBefore,
        lpAfter,
        transcript,
        speakerConfidence,
      };
      dispatch({ type: 'ADD_EVENT', event });
    },
    [state.players]
  );

  /**
   * LLM 等が返す複数イベントを一括適用する。
   * 各イベントの lpBefore/lpAfter を前のイベント適用後の LP から計算する。
   */
  const addEvents = useCallback(
    (
      items: Array<{ playerId: PlayerId | null; type: LPEvent['type']; amount: number; damageType?: DamageType }>,
      transcript: string
    ) => {
      // 現在の LP を手元で更新しながら各イベントを構築
      const lpMap: Record<number, number> = Object.fromEntries(
        state.players.map((p) => [p.id, p.lp])
      );

      const events: LPEvent[] = items.map(({ playerId, type, amount, damageType }) => {
        const lpBefore = playerId !== null ? (lpMap[playerId] ?? INITIAL_LP) : INITIAL_LP;
        const lpAfter = playerId !== null
          ? applyEvent(lpBefore, { type, amount })
          : lpBefore;
        if (playerId !== null) lpMap[playerId] = lpAfter;
        const storedAmount = type === 'half' ? lpBefore - lpAfter : amount;

        return {
          id: `${Date.now()}-${Math.random()}`,
          timestamp: Date.now(),
          playerId,
          type,
          damageType,
          amount: storedAmount,
          lpBefore,
          lpAfter,
          transcript,
          speakerConfidence: 1,
        };
      });

      dispatch({ type: 'ADD_EVENTS', events });
    },
    [state.players]
  );

  const undo = useCallback(() => dispatch({ type: 'UNDO' }), []);
  const undoCount = useCallback((n: number) => {
    for (let i = 0; i < n; i++) dispatch({ type: 'UNDO' });
  }, []);
  const reset = useCallback(() => dispatch({ type: 'RESET' }), []);
  const startGame = useCallback(() => dispatch({ type: 'START_GAME' }), []);

  return { state, setPlayerName, addEvent, addEvents, undo, undoCount, reset, startGame };
}
