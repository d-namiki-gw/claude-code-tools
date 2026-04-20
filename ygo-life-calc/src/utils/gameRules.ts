export const INITIAL_LP = 8000;
export const MIN_LP = 0;
export const PLAYER_COUNT = 2;

export type PlayerId = 0 | 1;

export interface Player {
  id: PlayerId;
  name: string;
  lp: number;
}

export type DamageType = 'battle' | 'effect' | 'cost';

export interface LPEvent {
  id: string;
  timestamp: number;
  playerId: PlayerId | null; // null = 不明
  type: 'damage' | 'heal' | 'set' | 'half';
  damageType?: DamageType; // damage の場合のみ: 戦闘/効果/コスト
  amount: number;
  lpBefore: number;
  lpAfter: number;
  transcript: string;
  speakerConfidence: number; // 0〜1
}

export function clampLP(lp: number): number {
  return Math.max(MIN_LP, lp);
}

export function applyEvent(
  currentLP: number,
  event: Pick<LPEvent, 'type' | 'amount'>
): number {
  switch (event.type) {
    case 'damage':
      return clampLP(currentLP - event.amount);
    case 'heal':
      return currentLP + event.amount;
    case 'set':
      return clampLP(event.amount);
    case 'half':
      return Math.floor(currentLP / 2); // 切り上げて払う = 残りは切り捨て
  }
}
