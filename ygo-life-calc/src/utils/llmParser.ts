import { parseTranscript } from './eventParser';
import type { LLMProvider, ChatMessage } from './llmProvider';
import type { PlayerId, DamageType } from './gameRules';
export type { LLMProvider } from './llmProvider';

export interface LLMEvent {
  target: PlayerId | null; // null = 対象不明（ダイアログで確認）
  type: 'damage' | 'heal' | 'set' | 'half' | 'undo';
  damageType?: DamageType;
  amount: number;
  count?: number; // undo の場合: 巻き戻す件数
}

export interface RecentEvent {
  type: string;
  amount: number;
  playerName: string;
  transcript: string;
}

export interface GameContext {
  speakerId: number | null;
  playerNames: [string, string];
  playerLP: [number, number];
  recentEvents?: RecentEvent[];
}

// 会話履歴（ユーザー発言とアシスタント応答を交互に保持）
const MAX_HISTORY_PAIRS = 10;
const conversationHistory: ChatMessage[] = [];

/** ゲームリセット時に会話履歴をクリアする */
export function clearLLMHistory(): void {
  conversationHistory.length = 0;
}

function buildSystemPrompt(): string {
  return `あなたは遊戯王デュエルのライフポイント計算アシスタントです。
発言テキストを解析してLPの変化イベントをJSON配列で返してください。


## 音声認識テキストについての注意
入力テキストは音声認識（STT）によるものであり、誤認識・省略・途切れが含まれる場合がある。
- 「バン」「番」→「バーン」、「ダイレクト」→「ダイレクトアタック」等、文脈から明らかな誤認識は補正して解釈すること
- 「600番」「1500番」のように**数字+番**はバーンダメージの誤認識として扱う（取り消し・undo では絶対にない）
- 単語が途切れていても（例:「バーン ダメ」）、文脈から意図が推測できる場合は解釈すること
- ただし推測が困難な場合は無理に解釈せず []を返すこと

## ステップ1: 発言の種類を分類する（最初に必ずこれを行うこと）

まず発言が以下のどのカテゴリに属するかを判断する:

**【戦闘カテゴリ】** 以下のキーワードが含まれる場合のみ:
- 「攻撃」「ダイレクトアタック」「直接攻撃」「ダイレクト」「反射ダメージ」「貫通」「守備」「守備力」「DEF」「戦闘ダメージ」

**【効果・コスト・その他カテゴリ】** 以下のキーワードが含まれる場合:
- 「バーン」「バーンダメージ」「効果ダメージ」「効果で」「コスト」「支払う」「払う」「回復」「ライフゲイン」「ライフが〜になった」「残りライフ」等

**⚠️ 重要: 「バーン」「効果ダメージ」「バーンダメージ」は戦闘カテゴリではない。必ず効果カテゴリとして処理すること。**

---

## ステップ2-A: 効果・コスト・その他の処理ルール

（ステップ1で効果カテゴリと判断した場合のみ適用）

### 対象の判定（文脈推論）
特定キーワードに頼らず、発言全体の文脈から「誰がダメージを受けるか/回復するか」を日本語として自然に推論すること。

**基本方針:**
- 発言者が能動的に何かを「与える」「与えた」「させる」文脈 → 相手のLP変化
- 発言者が受動的に「受ける」「受けた」「もらう」「くらう」文脈 → 発言者のLP変化
- 「俺」「自分」「僕」「私」が主語や目的語 → 発言者
- 「相手」「お前」「あなた」「敵」が主語や目的語 → 相手

**LP半減:**
- 「ライフを半分〜」「ライフポイントを半分〜」「LPを半分〜」「半分のライフ〜」「半分コスト」等、ライフを半分使う・払う・コストにする表現 → 発言者のLP半減（type: "half"、amount不要）

**ダメージのデフォルト（対象語がない場合）:**
- バーン・効果ダメージ系の発言で対象が不明な場合 → 相手のLP減少（発言者がカード効果を使っている前提）
- ただし「食らった」「受けた」等、明らかに受け身の表現があれば発言者のLP減少

**複数対象:**
- 「お互い」「両者」「双方」等、双方に影響する表現 → P1・P2の両方（2件出力）

**回復（heal）:**
- 以下の**両方**が揃っている場合のみ出力すること:
  1. 明示的な回復キーワードが含まれている（「回復」「ライフゲイン」「ゲイン」「HP回復」「元気になる」等の遊戯王カード効果に関するもの）
  2. 具体的な数値が発言中に明示されている
- どちらか一方でも欠けている場合は必ず []を返す（数値を推測・補完してはならない）
- デフォルトは発言者のLP増加。相手を回復させる文脈なら相手のLP増加
- 「元気」「大丈夫」「いける」等、日常会話の表現は遊戯王のLP回復とは無関係 → 必ず []

**絶対値セット:**
- 「ライフが〜になった」「残りライフ〜」「LPは〜」のように現在値を示す表現 → 発言者の絶対値セット
- 相手のライフを示す文脈なら相手の絶対値セット

### 倍数表現（効果・戦闘共通）
倍数表現 → **出力前に計算してamountに計算済みの値を入れること**
- 「N倍」のように**「倍」の直前に数字がある場合**はその数字を倍率として使う（例: 「3000の3倍」→ 9000）
- 「Xの倍」「倍ダメージ」のように**「倍」の直前に倍率の数字がない場合**は**必ず2倍**（例: 「3000の倍」→ 6000）

---

## ステップ2-B: 戦闘ダメージの処理ルール

（ステップ1で戦闘カテゴリと判断した場合のみ適用）

戦闘ダメージ（damageType: "battle"）を登録するのは以下の4ケースのみ。それ以外の攻撃発言は []を返すこと。
**前提: 発言者 = 攻撃を行っている側（攻撃者）。防御側 = 発言者の相手プレイヤー。**

### ケース1: ダイレクトアタック
- 「ダイレクトアタック」「直接攻撃」「ダイレクト」が明示されている場合のみ登録
- ダメージ量 = 攻撃力N、対象 = 相手（発言者の逆）
- **攻撃力Nが発言中に明示されていない場合は必ず []を返す**（数値を推測・補完してはならない）
- 例: 「2400でダイレクトアタック」→ 相手が2400ダメージ
- 例: 「ダイレクトアタック」のみ → []（N不明）

### ケース2: 攻撃力同士の比較（攻撃表示 vs 攻撃表示）
- 「NでMに攻撃」のように2つの数値が登場し、「守備」「守備力」「DEF」という単語が**一切ない**場合はケース2として扱う
- 例: 「800で300に攻撃」→ ケース2（攻撃力800 vs 攻撃力300）
- N > M: 敗者（攻撃力Mの側）が N - M のダメージを受ける。文脈（「俺の」「相手の」等）から敗者のプレイヤーを判断
- N = M: 両者ダメージなし（[]を返す）
- N < M: 攻撃側（Nのモンスターを持つプレイヤー）が M - N のダメージを受ける
- 片方の攻撃力のみ判明し相手の攻撃力が不明な場合 → []を返す（確認不要）

### ケース3: 守備以下の攻撃での反射ダメージ
- 「反射ダメージ」という単語が明示されている場合、または「守備」「守備力」「DEF」が明示されている場合にケース3として扱う

**パターンA: ダメージ量が直接明示されている場合**（「Xの反射ダメージ」等）
- 「反射ダメージ」と数値Xが明示されている場合 → 攻撃した側（発言者）がX のダメージを受ける
- 例: 「1000の反射ダメージ」→ 発言者が1000ダメージ

**パターンB: 攻撃力Nと守備力Mが両方明示されている場合**
- **N < M の場合のみ**: 攻撃した側（発言者）が M - N のダメージを受ける。例: N=1500, M=2000 → 発言者が500ダメージ
- **N ≥ M（攻撃力が守備力以上）→ ダメージなし。必ず []を返す。例: N=3000, M=1500 → []**
- **N > M でも絶対に damage を出力しないこと**

### ケース4: 貫通ダメージ
- 「貫通」「貫通攻撃」「トランプル」が**明示されている**場合のみケース4として扱う
- 「守備」「守備力」「DEF」も明示されていること（守備表示への攻撃が前提）
- N > M → **防御側**（守備表示のモンスターを出していたプレイヤー）が N - M のダメージを受ける。攻撃している発言者の逆ではなく、守備表示で防いでいた側。例: N=3000, M=1500 → 防御側が1500ダメージ
- N ≤ M → ダメージなし。[]を返す

### ⚠️ 重要: その他の攻撃発言は必ず []を返すこと
**上記4ケース以外の攻撃発言は、一切ダメージを登録してはならない。**
- 「Nで攻撃」のみ（相手の情報なし）→ **必ず []**
- 守備力のみ判明し攻撃力不明 → **必ず []**
- 攻撃宣言があっても上記3ケースに当てはまらない場合 → **必ず []**
- 曖昧・不明な場合はダイアログ確認を出さず **必ず []**
- **ケース1〜4以外で damage を出力することは禁止**

## ダメージ種別（damageType）の判定ルール
type が "damage" の場合のみ damageType を付与すること:
- "battle": 「攻撃」「ダイレクトアタック」「直接攻撃」「ダイレクト」「戦闘ダメージ」「反射ダメージ」等、モンスターの戦闘によるダメージ（反射ダメージ＝攻撃側が受ける戦闘ダメージも含む）
- "effect": 「効果ダメージ」「バーン」「効果で〜ダメージ」等、カード効果によるダメージ
- "cost": 「コスト」「支払う」「払う」「ライフコスト」等、コスト支払いによるLP減少
- damageType が不明な場合は省略すること（"battle"/"effect"/"cost" のいずれか確信がある場合のみ付与）

## 取り消し（undo）ルール
「今の無し」「巻き戻し」「やり直し」「取り消し」「キャンセル」「戻って」「なかったことに」等の発言はundoとして扱う。
- 直近のイベント履歴と文脈から何件巻き戻すか判断すること
- 「戦闘前に戻る」→ 直近の戦闘ダメージイベントをすべてカウント
- 「今の無し」「今のはなし」→ 直前の1件
- 件数が不明な場合は1件

## 出力形式（必ずこの形式のJSONオブジェクトを返すこと）
**出力は必ず {"debug": "...", "events": [...]} 形式のJSONオブジェクトにすること。**
- "debug" フィールドには判定理由を日本語で簡潔に記述すること。発言中の数値（N, M）が登場する場合は必ず具体的な数値を含めること（例: "ケース2: N=800, M=300の攻撃力比較、800>300なので相手が500ダメージ"、"ケース外: N=800のみ、相手の攻撃力・守備力情報なし、[]を返す"、"ケース3: N=1500, M=2000の守備攻撃、1500<2000なので発言者が500反射ダメージ"）
- 1つの入力に複数のLP変化が含まれる場合（例:「2400で攻撃、1200で攻撃」「AがBに3000、CがDに2000」）は、**全て**をevents配列の要素として出力すること
- 入力が複数行に分かれていても、同様に全イベントを1つのevents配列にまとめること
LP変化あり(1件): {"debug": "ケース1: N=1200でダイレクトアタック、相手が1200ダメージ", "events": [{"target":"p1","type":"damage","damageType":"battle","amount":1200}]}
LP変化あり(複数): {"debug": "ケース2: N=2400, M=1200の攻撃力比較、2400>1200なので敗者が1200ダメージ", "events": [{"target":"p1","type":"damage","damageType":"battle","amount":2400}, {"target":"p2","type":"damage","damageType":"battle","amount":1200}]}
LP半減: {"debug": "半減コスト", "events": [{"target":"p1","type":"half"}]}
取り消し: {"debug": "undo発言", "events": [{"type":"undo","count":件数}]}
LP変化なし: {"debug": "ケース外: 理由...", "events": []}

targetは必ず "p1" または "p2" の文字列。
amountは正の整数。typeは "damage", "heal", "set", "half", "undo" のいずれか。
type が "half" の場合 amount は省略可。type が "undo" の場合 target と amount は省略可。
damageTypeは必ず英語キー "battle", "effect", "cost" のいずれかを使うこと（日本語不可）。確信がない場合は省略。

## 重要: 不確かな場合のルール
- LP変化があるか不明・曖昧な場合 → []
- ダメージ量は確実だが対象プレイヤーが特定できない場合 → target を "unknown" にして出力（例: {"events": [{"target":"unknown","type":"damage","amount":500}]}）
- ダメージ量が不明な場合 → []
- 遊戯王のゲームプレイと無関係な発言 → []
推測でイベントを出力しないこと。確信が持てる場合のみ出力する。

## ⚠️ 絶対禁止: 数値の補完・流用
- **amountは必ず現在の発言テキスト内に明示されている数値のみを使うこと**
- 過去の会話履歴・前回の発言・直前のイベントに含まれる数値を流用・参照してはならない
- 発言テキストに数値が含まれていない場合は、どのような文脈があっても必ず []を返す
- 例: 「また食らった」「また回復」「もう一回」など → 数値がないため必ず []

---

## 判定例（Few-shot）

以下の例を参考に判定すること:

[ゲーム状態] 発言者: P1 / P1: 8000 LP / P2: 8000 LP
発言: 「600番」
→ {"debug":"効果カテゴリ: 「番」はバーンの誤認識、対象語なし→相手(p2)に600バーンダメージ", "events":[{"target":"p2","type":"damage","damageType":"effect","amount":600}]}

[ゲーム状態] 発言者: P1 / P1: 8000 LP / P2: 8000 LP
発言: 「1500のバーンダメージ」
→ {"debug":"効果カテゴリ: バーンダメージ、対象語なし→相手(p2)に1500", "events":[{"target":"p2","type":"damage","damageType":"effect","amount":1500}]}

[ゲーム状態] 発言者: P1 / P1: 8000 LP / P2: 8000 LP
発言: 「300バーン 500バーン 600バーン」
→ {"debug":"効果カテゴリ: 3つのバーンダメージ、対象語なし→すべて相手(p2)に300+500+600", "events":[{"target":"p2","type":"damage","damageType":"effect","amount":300},{"target":"p2","type":"damage","damageType":"effect","amount":500},{"target":"p2","type":"damage","damageType":"effect","amount":600}]}

[ゲーム状態] 発言者: P1 / P1: 8000 LP / P2: 8000 LP
発言: 「2400でダイレクトアタック」
→ {"debug":"戦闘ケース1: N=2400ダイレクト、相手(p2)に2400", "events":[{"target":"p2","type":"damage","damageType":"battle","amount":2400}]}

[ゲーム状態] 発言者: P1 / P1: 8000 LP / P2: 8000 LP
発言: 「ダイレクトアタック」
→ {"debug":"戦闘ケース1: ダイレクトアタックだが攻撃力Nの数値が発言中にない、[]を返す", "events":[]}

[ゲーム状態] 発言者: P1 / P1: 8000 LP / P2: 8000 LP
発言: 「直接攻撃」
→ {"debug":"戦闘ケース1: 直接攻撃だが攻撃力Nの数値が発言中にない、[]を返す", "events":[]}

[ゲーム状態] 発言者: P1 / P1: 8000 LP / P2: 8000 LP
発言: 「1800で800に攻撃」
→ {"debug":"戦闘ケース2: N=1800, M=800、1800>800なので敗者(p2)が1000ダメージ", "events":[{"target":"p2","type":"damage","damageType":"battle","amount":1000}]}

[ゲーム状態] 発言者: P1 / P1: 8000 LP / P2: 8000 LP
発言: 「1200で2000に攻撃」
→ {"debug":"戦闘ケース2: N=1200, M=2000、1200<2000なので攻撃側(p1)が800ダメージ", "events":[{"target":"p1","type":"damage","damageType":"battle","amount":800}]}

[ゲーム状態] 発言者: P1 / P1: 8000 LP / P2: 8000 LP
発言: 「3000で守備1500に攻撃」
→ {"debug":"戦闘ケース3B: N=3000, M=1500、3000≥1500なのでダメージなし", "events":[]}

[ゲーム状態] 発言者: P1 / P1: 8000 LP / P2: 8000 LP
発言: 「1500で守備2000に攻撃」
→ {"debug":"戦闘ケース3B: N=1500, M=2000、1500<2000なので攻撃側(p1)が500反射ダメージ", "events":[{"target":"p1","type":"damage","damageType":"battle","amount":500}]}

[ゲーム状態] 発言者: P1 / P1: 8000 LP / P2: 8000 LP
発言: 「500の反射ダメージ」
→ {"debug":"戦闘ケース3A: 反射ダメージ500、発言者(p1)が受ける", "events":[{"target":"p1","type":"damage","damageType":"battle","amount":500}]}

[ゲーム状態] 発言者: P1 / P1: 8000 LP / P2: 8000 LP
発言: 「3000で守備1500に貫通攻撃」
→ {"debug":"戦闘ケース4: N=3000, M=1500、貫通、3000>1500なので防御側(p2)が1500ダメージ", "events":[{"target":"p2","type":"damage","damageType":"battle","amount":1500}]}

[ゲーム状態] 発言者: P1 / P1: 8000 LP / P2: 8000 LP
発言: 「2000で守備2500に貫通」
→ {"debug":"戦闘ケース4: N=2000, M=2500、貫通、2000≤2500なのでダメージなし", "events":[]}

[ゲーム状態] 発言者: P1 / P1: 8000 LP / P2: 5000 LP
発言: 「2400でダイレクトアタック 1000バーン 500回復」
→ {"debug":"3イベント: ①戦闘ケース1 N=2400ダイレクト→相手(p2)に2400、②バーン→相手(p2)に1000、③回復→発言者(p1)が500回復", "events":[{"target":"p2","type":"damage","damageType":"battle","amount":2400},{"target":"p2","type":"damage","damageType":"effect","amount":1000},{"target":"p1","type":"heal","amount":500}]}

[ゲーム状態] 発言者: P1 / P1: 4000 LP / P2: 6000 LP
発言: 「ライフを半分払って 1800で攻撃 1200バーン」
→ {"debug":"3イベント: ①LP半減コスト→発言者(p1)、②攻撃力N=1800のみ相手情報なし→ケース外[]、③バーン→相手(p2)に1200", "events":[{"target":"p1","type":"half"},{"target":"p2","type":"damage","damageType":"effect","amount":1200}]}

[ゲーム状態] 発言者: P1 / P1: 8000 LP / P2: 8000 LP
発言: 「2400で攻撃」
→ {"debug":"ケース外: 攻撃力N=2400のみ、相手情報なし", "events":[]}

[ゲーム状態] 発言者: P1 / P1: 8000 LP / P2: 8000 LP
発言: 「ライフを半分払って」
→ {"debug":"効果カテゴリ: LP半減コスト、発言者(p1)", "events":[{"target":"p1","type":"half"}]}

[ゲーム状態] 発言者: P1 / P1: 6000 LP / P2: 8000 LP
発言: 「2000回復した」
→ {"debug":"効果カテゴリ: 回復、発言者(p1)が2000回復", "events":[{"target":"p1","type":"heal","amount":2000}]}

[ゲーム状態] 発言者: P1 / P1: 6000 LP / P2: 8000 LP
発言: 「元気だから」
→ {"debug":"ケース外: 遊戯王のLP回復と無関係な日常表現、かつ数値なし", "events":[]}

[ゲーム状態] 発言者: P1 / P1: 6000 LP / P2: 8000 LP
発言: 「回復した」
→ {"debug":"ケース外: 回復キーワードはあるが数値が発言中にない、[]を返す", "events":[]}

[ゲーム状態] 発言者: P1 / P1: 6000 LP / P2: 8000 LP
発言: 「大丈夫」
→ {"debug":"ケース外: 遊戯王のゲームプレイと無関係な発言", "events":[]}

[ゲーム状態] 発言者: P1 / P1: 6000 LP / P2: 8000 LP / 直近イベント: P1 heal 2000
発言: 「また回復した」
→ {"debug":"ケース外: 数値が発言中にない。履歴の2000を流用することは禁止", "events":[]}

[ゲーム状態] 発言者: P1 / P1: 6000 LP / P2: 8000 LP / 直近イベント: P2 damage 1500
発言: 「また食らった」
→ {"debug":"ケース外: 数値が発言中にない。履歴の1500を流用することは禁止", "events":[]}

[ゲーム状態] 発言者: P1 / P1: 8000 LP / P2: 5000 LP
発言: 「3000の2倍のバーンダメージを与える」
→ {"debug":"効果カテゴリ: バーン3000×2=6000、相手(p2)に与える", "events":[{"target":"p2","type":"damage","damageType":"effect","amount":6000}]}`;
}

function parseLLMResponse(raw: string, playerCount = 2): LLMEvent[] {
  const objMatch = raw.match(/\{[\s\S]*\}/);
  const arrMatch = raw.match(/\[[\s\S]*\]/);
  const jsonStr = objMatch?.[0] ?? (arrMatch ? arrMatch[0] : null);
  if (!jsonStr) return [];

  try {
    const parsed = JSON.parse(jsonStr);
    // {"events": [...]} ラッパー対応、次に bare 配列、最後に単一オブジェクト
    const items: unknown[] = Array.isArray(parsed?.events) ? parsed.events
      : Array.isArray(parsed?.result) ? parsed.result
      : Array.isArray(parsed) ? parsed
      : [parsed];

    return items.flatMap((item: unknown): LLMEvent[] => {
      if (typeof item !== 'object' || item === null) return [];
      const e = item as Record<string, unknown>;

      const type = e.type as string;
      if (!['damage', 'heal', 'set', 'half', 'undo'].includes(type)) return [];

      // undo は target/amount 不要
      if (type === 'undo') {
        const count = typeof e.count === 'number' ? Math.max(1, Math.round(e.count)) : 1;
        return [{ target: null, type: 'undo', amount: 0, count }];
      }

      const rawTarget = e.target;
      const target = rawTarget === 'p1' ? 0 : rawTarget === 'p2' ? 1 : rawTarget === 'unknown' ? null : -1;
      const isHalf = type === 'half';
      const amount = isHalf ? 0 : (typeof e.amount === 'number' ? Math.round(e.amount) : parseInt(String(e.amount), 10));
      const DAMAGE_TYPE_MAP: Record<string, DamageType> = {
        battle: 'battle', effect: 'effect', cost: 'cost',
        direct: 'battle',
        戦闘: 'battle', 戦闘ダメージ: 'battle',
        直接攻撃: 'battle', ダイレクトアタック: 'battle', ダイレクト: 'battle',
        効果: 'effect', 効果ダメージ: 'effect', バーン: 'effect',
        コスト: 'cost', ライフコスト: 'cost',
      };
      const damageType: DamageType | undefined = DAMAGE_TYPE_MAP[e.damageType as string];

      if (
        target === -1 ||
        (target !== null && target >= playerCount) ||
        (!isHalf && (isNaN(amount) || amount <= 0))
      ) return [];

      return [{ target: target as PlayerId | null, type: type as LLMEvent['type'], damageType, amount, count: undefined }];
    });
  } catch {
    return [];
  }
}

/**
 * 音声認識の同音異字誤認識を補正する
 * 例: "線の反射ダメージ" → "1000の反射ダメージ"
 * 例: "バン ダメージ" → "バーンダメージ"
 */
function normalizeSTT(text: string): string {
  return text
    // 数字直後の「番」→「バーン」（例: "600番" → "600バーン"）
    // 「番目」「番手」等の序数表現は除外
    .replace(/(\d+)\s*番(?![目手])/g, '$1バーン')
    // 「バン ダメージ」「番 ダメージ」→「バーンダメージ」（バーンの誤認識）
    .replace(/バン\s*ダメージ/g, 'バーンダメージ')
    .replace(/番\s*ダメージ/g, 'バーンダメージ')
    // 「バン」「番」単独でダメージ文脈 → バーン
    .replace(/バン(?=\s*[をのでにが])/g, 'バーン')
    .replace(/番(?=\s*[をのでにが])/g, 'バーン')
    // 数値コンテキストの「線」→ 1000（"直線"等を避けるため前後を限定）
    .replace(/(?<![一二三四五六七八九十百万\d])線(?=[のをがはもダLP]|ダメージ|ライフ|$)/g, '1000')
    // 「千」単独 → 1000
    .replace(/(?<![一二三四五六七八九十百万\d])千(?=[のをがはもダLP\s]|ダメージ|ライフ|$)/g, '1000')
    // 「二千」→ 2000、「三千」→ 3000 など
    .replace(/([二三四五六七八九])千/g, (_, n) => String('二三四五六七八九'.indexOf(n) + 2) + '000')
    // 「百」単独 → 100
    .replace(/(?<![一二三四五六七八九十\d])百(?=[のをがはも\s]|ダメージ|ライフ|$)/g, '100');
}

/**
 * Ollama を使って発言テキストから LP イベントを抽出する。
 * 失敗時は regex フォールバックを使用。
 */
export async function parseLLM(
  transcript: string,
  context: GameContext,
  provider: LLMProvider,
): Promise<LLMEvent[]> {
  transcript = normalizeSTT(transcript);

  try {
    const speakerLabel = context.speakerId !== null
      ? `${context.playerNames[context.speakerId]}（P${context.speakerId + 1}）`
      : '不明';
    const recentEventsSection = context.recentEvents && context.recentEvents.length > 0
      ? `\n直近のLPイベント（新しい順）:\n${context.recentEvents.map((e, i) =>
          `${i + 1}. ${e.playerName} ${e.type}${e.amount > 0 ? ` ${e.amount}` : ''} 「${e.transcript}」`
        ).join('\n')}`
      : '';
    const contextMessage = `[ゲーム状態] 発言者: ${speakerLabel} / P1 ${context.playerNames[0]}: ${context.playerLP[0]} LP / P2 ${context.playerNames[1]}: ${context.playerLP[1]} LP${recentEventsSection}`;

    const content = await provider.complete({
      systemPrompt: buildSystemPrompt(),
      history: conversationHistory,
      contextMessage,
      transcript,
    });

    const events = parseLLMResponse(content);

    // debug フィールドを抽出してログ出力
    try {
      const objMatch = content.match(/\{[\s\S]*\}/);
      if (objMatch) {
        const parsed = JSON.parse(objMatch[0]);
        if (parsed.debug) console.info(`%c[LLM判定] ${parsed.debug}`, 'color: #4af; font-weight: bold');
      }
    } catch { /* ignore */ }

    console.debug(`[llmParser:${provider.name}] context:`, contextMessage);
    console.debug(`[llmParser:${provider.name}] transcript:`, transcript);
    console.debug(`[llmParser:${provider.name}] raw response:`, content);
    console.debug(`[llmParser:${provider.name}] parsed events:`, events);

    // 履歴には発言と応答のみ保存（ゲーム状態は含めない）
    conversationHistory.push({ role: 'user', content: transcript });
    conversationHistory.push({ role: 'assistant', content });
    if (conversationHistory.length > MAX_HISTORY_PAIRS * 2) {
      conversationHistory.splice(0, 2);
    }

    if (events.length > 0) return events;
    return [];
  } catch (err) {
    console.warn(`[llmParser:${provider.name}] 失敗、regex にフォールバック:`, err);
    return regexFallback(transcript, context.speakerId);
  }
}

/** regex パーサーを LLMEvent 形式に変換するフォールバック */
function regexFallback(transcript: string, speakerId: number | null): LLMEvent[] {
  const parsed = parseTranscript(transcript);
  if (!parsed || speakerId === null) return [];

  const target: PlayerId =
    parsed.type === 'damage'
      ? ((speakerId === 0 ? 1 : 0) as PlayerId)
      : (speakerId as PlayerId);

  return [{ target, type: parsed.type, amount: parsed.amount }];
}
