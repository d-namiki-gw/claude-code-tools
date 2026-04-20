# Duel Keeper — エージェント向け開発ガイド

遊戯王デュエル用ライフポイント計算アプリ。音声認識 + LLM によるリアルタイム LP 記録が中心機能。

---

## 技術スタック

| 項目 | 内容 |
|------|------|
| フレームワーク | React 19 + TypeScript (Vite) |
| スタイル | インラインスタイル（CSS-in-JS ライブラリなし）|
| 状態管理 | `useReducer` / `useState`（Zustand 等は不使用）|
| STT | Web Speech API（Chrome/Edge のみ、HTTPS 必須）|
| 話者識別 | Web Audio API（FFT スペクトル + コサイン類似度）|
| LLM | ブラウザから直接 API 呼び出し（サーバーレス）|
| デプロイ | Vercel（静的サイト）|

---

## ディレクトリ構成

```
src/
├── App.tsx                        # ルートコンポーネント・全体レイアウト
├── components/
│   ├── LPDisplay.tsx              # LP カード表示
│   ├── EventLog.tsx               # イベント履歴ログ
│   ├── SettingsModal.tsx          # 設定モーダル（LLM設定 / プレイヤー設定タブ）
│   ├── PendingEventAlert.tsx      # 話者不明時の確認ダイアログ
│   ├── LPInputModal.tsx           # 手動 LP 入力モーダル
│   ├── CoinToss.tsx               # コイントス
│   ├── DiceRoll.tsx               # ダイスロール
│   └── ManualInput.tsx            # 手動入力フォールバック
├── hooks/
│   ├── useGameState.ts            # ゲーム状態（LP・イベントログ）
│   ├── useSettings.ts             # LLM 設定・API キー管理（localStorage）
│   ├── useSpeechRecognition.ts    # Web Speech API ラッパー
│   └── useSpeakerIdentification.ts # 声紋照合フック
└── utils/
    ├── gameRules.ts               # 型定義・LP 計算関数
    ├── eventParser.ts             # regex ベース LP パーサー（fallback 用）
    ├── llmParser.ts               # LLM 呼び出し・プロンプト・レスポンス解析
    ├── llmProvider.ts             # LLM プロバイダー実装クラス群
    └── voiceFingerprint.ts        # FFT スペクトル抽出・コサイン類似度照合
```

---

## 主要データフロー

```
マイク音声
  └─► Web Speech API (useSpeechRecognition)
        └─► onResult(transcript, isFinal)
              └─► transcriptQueue に push
                    └─► processNext() → parseLLM()
                          ├─► LLMProvider.complete()   // API 呼び出し
                          │     └─► parseLLMResponse() // JSON 解析
                          └─► fallback: parseTranscript() (regex)

声紋 (useSpeakerIdentification)
  └─► ensureStream() → AudioContext + AnalyserNode 作成（共有）
        ├─► registerProfile(): recordVoiceProfile(analyser) // 同一 analyser を使用
        └─► startSpeakerPolling(): captureSpectrum(analyser) → identifySpeaker()
```

**重要**: 声紋登録（`recordVoiceProfile`）とリアルタイム識別（`captureSpectrum`）は**必ず同じ `AnalyserNode`** を使うこと。別々の `AudioContext` を作ると精度が著しく低下する。

---

## LLM プロバイダー

`src/utils/llmProvider.ts` に実装。`LLMProvider` インターフェースを実装する。

| クラス | ProviderType | 備考 |
|--------|-------------|------|
| `GeminiDirectProvider` | `'gemini'` | `responseMimeType: 'application/json'` を使用。Gemma モデルは非対応 |
| `OpenAIProvider` | `'openai'` | `response_format: { type: 'json_object' }` |
| `ClaudeProvider` | `'claude'` | `anthropic-dangerous-allow-browser: true` ヘッダー必須 |
| `OpenRouterProvider` | `'openrouter'` | OpenAI 互換 API |
| `OllamaProvider` | `'ollama'` | 開発環境のみ表示（`IS_DEV` フラグ）|

### デフォルトモデル（`useSettings.ts` の `DEFAULT_MODELS`）

```typescript
gemini: 'gemini-2.5-flash'     // 2.0-flash は 2026-03 現在 RPM=0
openai: 'gpt-4o-mini'
claude: 'claude-haiku-4-5-20251001'
openrouter: 'google/gemini-2.0-flash-001'
ollama: 'qwen2.5:7b'
```

### 設定の永続化

`localStorage` キー `ygo-lp-settings` に JSON 保存。起動時に保存済みキーがあれば自動疎通確認を実行。

---

## LLM プロンプト設計（`llmParser.ts`）

`buildSystemPrompt()` が詳細な Few-shot プロンプトを生成。主要ルール：

- **ステップ1**: 発言を「戦闘カテゴリ」か「効果・コストカテゴリ」に分類
- **ステップ2-A**: 効果カテゴリ処理（バーン・回復・LP セット・半減）
- **ステップ2-B**: 戦闘ダメージ処理（ケース1〜4のみ。それ以外は `[]`）
- **出力形式**: `{"debug": "...", "events": [...]}` の JSON オブジェクト
- `target`: `"p1"` / `"p2"` / `"unknown"`（不明時）
- `type`: `"damage"` / `"heal"` / `"set"` / `"half"` / `"undo"`

**絶対禁止**: 発言テキストに数値がない場合の補完・過去履歴からの流用。

### STT 正規化 (`normalizeSTT`)

音声認識の誤認識を補正してから LLM に渡す：
- `"600番"` → `"600バーン"`
- `"千"` → `"1000"`、`"二千"` → `"2000"` 等

### 会話履歴

`MAX_HISTORY_PAIRS = 10` ペア保持。ゲームリセット時は `clearLLMHistory()` で消去。

---

## ゲーム状態管理（`useGameState.ts`）

`useReducer` で管理。主要アクション：

- `SET_NAME`: プレイヤー名変更
- `ADD_EVENT` / `ADD_EVENTS`: LP イベント追加（`lpBefore` / `lpAfter` を自動計算）
- `UNDO`: 最新イベント1件取り消し
- `RESET`: LP・ログを初期値にリセット（`phase: 'playing'` に遷移）

`LPEvent.type` は `'damage' | 'heal' | 'set' | 'half'`。
`'half'` は LP を `Math.floor(lp / 2)` に設定し、実際の減少量を `amount` に記録。

---

## 話者識別（`useSpeakerIdentification.ts` / `voiceFingerprint.ts`）

精度 70〜80%（環境依存）。

- **登録**: `registerProfile(playerId)` → `ensureStream()` → `recordVoiceProfile(analyserRef.current)` で 4 秒間サンプリング
- **識別**: `startSpeakerPolling()` が 150ms 間隔で `captureSpectrum` + `identifySpeaker` を実行
- **閾値**: ポーリング `SPEAKING_THRESHOLD = 0.75`、イベント適用 `threshold = 0.85`
- **プロファイル**: `Float32Array`（FFT binCount = 1024 の正規化済み平均スペクトル）

---

## レイアウト（App.tsx）

```
┌──────────────────────────────┐
│  Header (logo + ボタン群)     │
│  LP カード × 2 (flex)        │  ← mainContent: height = 100vh - peekHeight
├──────────────────────────────┤
│  LOG パネル（スライドアップ）  │  ← logPanel: position absolute, bottom:0
└──────────────────────────────┘
```

**縦画面対応**:
- `useIsPortrait()` でオリエンテーション検出
- 縦画面: LP エリアは `maxHeight: 50vh`、ログペーク高 = `calc(50vh - 48px)`
- 横画面: LP エリア制限なし、ログペーク高 = `160px`（`PEEK_HEIGHT` 定数）

**ピンチズーム禁止**: `index.html` の viewport に `user-scalable=no, maximum-scale=1.0`

---

## 設定モーダル（SettingsModal.tsx）

2タブ構成：

| タブ | 内容 |
|------|------|
| LLM設定 | プロバイダー選択（リスト形式）・API キー入力・モデル指定・疎通確認 |
| プレイヤー設定 | プレイヤー名入力・声紋登録（LLM 利用時のみ表示）|

プロバイダーが `'none'` の場合: 声紋登録セクション非表示、`canUseSpeech = false`（マイクボタン無効化）。

---

## 開発コマンド

```bash
npm run dev      # 開発サーバー起動（http://localhost:5173）
npm run build    # TypeScript コンパイル + Vite ビルド
npm run lint     # ESLint
npm run preview  # ビルド結果のプレビュー
```

---

## デプロイ（Vercel）

Vercel は Vite を自動検出するため `vite.config.ts` の変更不要。
GitHub リポジトリ連携で自動デプロイ可能。

---

## 既知の制限・注意事項

- Web Speech API は **Chrome / Edge のみ**（Firefox 非対応）
- HTTPS 環境でのみ動作（`localhost` は例外）
- Gemini API の無料プランはレート制限が厳しい（特に 2.0-flash）
- `GeminiDirectProvider` の `responseMimeType: 'application/json'` は Gemma モデル非対応
- 声紋識別精度は同一デバイス・同一マイクで 70〜80%程度

---

## 今後の開発候補

- [ ] iOS Safari 対応（Web Speech API 非対応のため代替 STT 検討）
- [ ] LP 上限 8000 以外への変更設定（マスタールール切り替え）
- [ ] デュエル履歴の保存・エクスポート
- [ ] Discord Activity 対応（`@discord/embedded-app-sdk` 追加、参加者自動マッピング）
- [ ] PWA 化（オフライン対応、ホーム画面追加）
