export interface ParsedEvent {
  type: 'damage' | 'heal' | 'set';
  amount: number;
}

// 全角数字を半角に変換
function normalizeDigits(text: string): string {
  return text.replace(/[０-９]/g, (c) =>
    String.fromCharCode(c.charCodeAt(0) - 0xFF10 + 0x30)
  );
}

// 漢数字を数値に変換（簡易版）
function kanjiToNumber(text: string): string {
  const kanjiMap: Record<string, number> = {
    '一': 1, '二': 2, '三': 3, '四': 4, '五': 5,
    '六': 6, '七': 7, '八': 8, '九': 9,
    '十': 10, '百': 100, '千': 1000, '万': 10000,
  };
  // 単純な置換（「千」「百」の組み合わせには非対応 — ゲーム中は数字読みが主流）
  return text.replace(/[一二三四五六七八九十百千万]/g, (c) => String(kanjiMap[c] ?? c));
}

function preprocess(text: string): string {
  return kanjiToNumber(normalizeDigits(text));
}

// ダメージパターン
const DAMAGE_PATTERNS: RegExp[] = [
  /(\d+)\s*(?:点|ポイント)?\s*(?:の)?\s*(?:戦闘)?\s*ダメージ/,
  /(\d+)\s*(?:の)?\s*ダメ(?:ージ)?/,
  /(\d+)\s*(?:食らっ|受け|くらっ)/,
  /ダイレクト(?:アタック)?\s*[、，,]?\s*(\d+)/,
  /(\d+)\s*(?:削れ|減っ|へっ)/,
  /ライフ\s*(\d+)\s*(?:減|へ[らっ])/,
  /(\d+)\s*LP\s*(?:ダメ|失|なくなっ|減っ)/,
];

// 回復パターン
const HEAL_PATTERNS: RegExp[] = [
  /(\d+)\s*(?:点|ポイント|LP)?\s*(?:の)?\s*回復/,
  /(\d+)\s*(?:回復|かいふく)/,
  /ライフ\s*(\d+)\s*(?:回復|増え|ふえ)/,
  /(\d+)\s*LP\s*(?:回復|増え)/,
  /(\d+)\s*(?:増え|ふえ)/,
];

// LP絶対値指定パターン（優先度最高）
const SET_PATTERNS: RegExp[] = [
  /ライフ(?:ポイント)?\s*(?:が|は|を)?\s*(\d+)(?:\s*に|\s*になっ|\s*です)/,
  /LP\s*(?:が|は)?\s*(\d+)(?:\s*に|\s*になっ)/,
  /残り\s*(?:ライフ|LP)\s*(\d+)/,
  /(?:ライフ|LP)\s*残り\s*(\d+)/,
];

function matchFirst(patterns: RegExp[], text: string): number | null {
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match) {
      const value = parseInt(match[1], 10);
      if (!isNaN(value) && value > 0) return value;
    }
  }
  return null;
}

/**
 * 発言テキストからLP変化イベントを解析する。
 * 複数イベントが含まれる場合、最初に見つかったものを返す。
 */
export function parseTranscript(raw: string): ParsedEvent | null {
  const text = preprocess(raw);

  // 絶対値指定を最優先
  const setAmount = matchFirst(SET_PATTERNS, text);
  if (setAmount !== null) return { type: 'set', amount: setAmount };

  // ダメージ
  const damageAmount = matchFirst(DAMAGE_PATTERNS, text);
  if (damageAmount !== null) return { type: 'damage', amount: damageAmount };

  // 回復
  const healAmount = matchFirst(HEAL_PATTERNS, text);
  if (healAmount !== null) return { type: 'heal', amount: healAmount };

  return null;
}
