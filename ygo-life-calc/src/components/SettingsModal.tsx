import { useState } from 'react';
import type { Settings, ProviderType, ApiKeyStatus } from '../hooks/useSettings';
import { DEFAULT_MODELS, IS_DEV } from '../hooks/useSettings';
import type { PlayerId } from '../utils/gameRules';

// 声紋登録用の台詞リスト
const VOICE_QUOTES: { line: string; from: string }[][] = [
  [
    { line: 'ブラック・マジシャン を召喚', from: '武藤遊戯' },
    { line: 'オシリスの天空竜 を召喚', from: '武藤遊戯' },
    { line: 'E・HERO フレイムウィングマン を召喚', from: '遊城十代' },
  ],
  [
    { line: '青眼の白龍 を召喚', from: '海馬瀬戸' },
    { line: 'オベリスクの巨神兵 を召喚', from: '海馬瀬戸' },
    { line: 'アームド・ドラゴン Lv7 を召喚', from: '万丈目準' },
  ],
];
const RECORD_DURATION_MS = 4000;

function getRandomQuote(id: number) {
  const pool = VOICE_QUOTES[id] ?? VOICE_QUOTES[0];
  return pool[Math.floor(Math.random() * pool.length)];
}

// プロバイダープリセット定義
interface ProviderPreset {
  value: ProviderType;
  label: string;
  icon: string;
  desc: string;
  noConfig?: boolean; // APIキー/モデル設定不要
  apiKeyField?: keyof Settings;
  modelField?: keyof Settings;
  modelPlaceholder?: string;
  apiKeyPlaceholder?: string;
  apiKeyLink?: string;
  devOnly?: boolean;
}

const PRESETS: ProviderPreset[] = [
  {
    value: 'none',
    label: '利用しない',
    icon: '—',
    desc: '手動操作のみ（音声認識オフ）',
    noConfig: true,
  },
  {
    value: 'gemini',
    label: 'Gemini',
    icon: '✦',
    desc: 'Google Gemini API',
    apiKeyField: 'geminiApiKey',
    modelField: 'geminiModel',
    modelPlaceholder: DEFAULT_MODELS.gemini,
    apiKeyPlaceholder: 'AIzaSy...',
    apiKeyLink: 'https://aistudio.google.com/apikey',
  },
  {
    value: 'openai',
    label: 'ChatGPT',
    icon: '⬡',
    desc: 'OpenAI API',
    apiKeyField: 'openaiApiKey',
    modelField: 'openaiModel',
    modelPlaceholder: DEFAULT_MODELS.openai,
    apiKeyPlaceholder: 'sk-...',
    apiKeyLink: 'https://platform.openai.com/api-keys',
  },
  {
    value: 'claude',
    label: 'Claude',
    icon: '◈',
    desc: 'Anthropic API',
    apiKeyField: 'claudeApiKey',
    modelField: 'claudeModel',
    modelPlaceholder: DEFAULT_MODELS.claude,
    apiKeyPlaceholder: 'sk-ant-...',
    apiKeyLink: 'https://console.anthropic.com/settings/keys',
  },
  {
    value: 'openrouter',
    label: 'OpenRouter',
    icon: '⇄',
    desc: 'マルチモデルゲートウェイ',
    apiKeyField: 'openrouterApiKey',
    modelField: 'openrouterModel',
    modelPlaceholder: DEFAULT_MODELS.openrouter,
    apiKeyPlaceholder: 'sk-or-...',
    apiKeyLink: 'https://openrouter.ai/keys',
  },
  {
    value: 'ollama',
    label: 'Ollama',
    icon: '⬢',
    desc: 'ローカル実行（開発用）',
    apiKeyField: 'ollamaEndpoint' as keyof Settings,
    modelField: 'ollamaModel',
    modelPlaceholder: DEFAULT_MODELS.ollama,
    apiKeyPlaceholder: 'http://localhost:11434',
    devOnly: true,
  },
];

const VISIBLE_PRESETS = IS_DEV ? PRESETS : PRESETS.filter(p => !p.devOnly);

const STATUS_BADGE: Record<ApiKeyStatus, { label: string; color: string; bg: string }> = {
  unchecked: { label: '未確認', color: 'rgba(237,224,196,0.45)', bg: 'rgba(237,224,196,0.07)' },
  checking:  { label: '確認中…', color: '#f0c060', bg: 'rgba(240,192,96,0.12)' },
  ok:        { label: '接続OK ✓', color: '#00d87a', bg: 'rgba(0,216,122,0.12)' },
  error:     { label: '接続失敗 ✗', color: '#ff5566', bg: 'rgba(255,85,102,0.12)' },
};

interface Props {
  open: boolean;
  onClose: () => void;
  settings: Settings;
  onUpdateSettings: (patch: Partial<Settings>) => void;
  apiKeyStatus: ApiKeyStatus;
  onTestConnection: () => void;
  onClearApiKey: () => void;
  playerNames: string[];
  onChangeName: (id: PlayerId, name: string) => void;
  onRegisterVoice: (id: PlayerId) => Promise<void>;
  isRegistering: boolean;
}

export function SettingsModal({
  open,
  onClose,
  settings,
  onUpdateSettings,
  apiKeyStatus,
  onTestConnection,
  onClearApiKey,
  playerNames,
  onChangeName,
  onRegisterVoice,
  isRegistering,
}: Props) {
  const [tab, setTab] = useState<'llm' | 'player'>('llm');
  const [registering, setRegistering] = useState<number | null>(null);
  const [countdown, setCountdown] = useState(0);
  const [activeQuote, setActiveQuote] = useState<{ line: string; from: string } | null>(null);
  const [doneQuotes, setDoneQuotes] = useState<Record<number, { line: string; from: string }>>({});
  const [showApiKey, setShowApiKey] = useState(false);

  const handleRegister = async (id: PlayerId) => {
    const quote = getRandomQuote(id);
    setActiveQuote(quote);
    setRegistering(id);
    let count = Math.ceil(RECORD_DURATION_MS / 1000);
    setCountdown(count);
    const timer = setInterval(() => {
      count--;
      setCountdown(count);
      if (count === 0) clearInterval(timer);
    }, 1000);
    await onRegisterVoice(id);
    clearInterval(timer);
    setDoneQuotes(prev => ({ ...prev, [id]: quote }));
    setRegistering(null);
    setCountdown(0);
    setActiveQuote(null);
  };

  const preset = VISIBLE_PRESETS.find(p => p.value === settings.providerType) ?? VISIBLE_PRESETS[0];
  const badge = STATUS_BADGE[apiKeyStatus];
  const showConfig = !preset.noConfig;

  const apiKeyValue = preset.apiKeyField
    ? (settings[preset.apiKeyField] as string)
    : '';
  const modelValue = preset.modelField
    ? (settings[preset.modelField] as string)
    : '';

  const handleApiKeyChange = (val: string) => {
    if (preset.apiKeyField) {
      onUpdateSettings({ [preset.apiKeyField]: val } as Partial<Settings>);
    }
  };
  const handleModelChange = (val: string) => {
    if (preset.modelField) {
      onUpdateSettings({ [preset.modelField]: val } as Partial<Settings>);
    }
  };

  return (
    <div
      style={{ ...s.overlay, opacity: open ? 1 : 0, pointerEvents: open ? 'auto' : 'none' }}
      onClick={onClose}
    >
      <div
        style={{ ...s.sheet, transform: open ? 'translateY(0)' : 'translateY(100%)' }}
        onClick={e => e.stopPropagation()}
      >
        {/* ヘッダー */}
        <div style={s.header}>
          <span style={s.title}>SETTINGS</span>
          <button style={s.closeBtn} onClick={onClose}>✕</button>
        </div>

        {/* タブバー */}
        <div style={s.tabBar}>
          {(['llm', 'player'] as const).map(t => (
            <button
              key={t}
              style={{ ...s.tabBtn, ...(tab === t ? s.tabBtnActive : {}) }}
              onClick={() => setTab(t)}
            >
              {t === 'llm' ? 'LLM設定' : 'プレイヤー設定'}
              {tab === t && <span style={s.tabUnderline} />}
            </button>
          ))}
        </div>

        <div style={s.body}>
          {tab === 'llm' && (
            <div style={s.section}>
              {/* プリセット選択（リスト形式） */}
              <div style={s.presetList}>
                {VISIBLE_PRESETS.map(p => {
                  const active = settings.providerType === p.value;
                  return (
                    <button
                      key={p.value}
                      style={{ ...s.presetRow, ...(active ? s.presetRowActive : {}) }}
                      onClick={() => onUpdateSettings({ providerType: p.value })}
                    >
                      <span style={{ ...s.presetIcon, ...(active ? s.presetIconActive : {}) }}>{p.icon}</span>
                      <span style={s.presetTexts}>
                        <span style={{ ...s.presetLabel, ...(active ? s.presetLabelActive : {}) }}>{p.label}</span>
                        <span style={s.presetDesc}>{p.desc}</span>
                      </span>
                      <span style={{ ...s.presetCheck, opacity: active ? 1 : 0 }}>✓</span>
                    </button>
                  );
                })}
              </div>

              {showConfig && (
                <>
                  {/* APIキー入力 */}
                  <div style={s.fieldLabel}>
                    {settings.providerType === 'ollama' ? 'エンドポイント' : 'APIキー'}
                    {preset.apiKeyLink && (
                      <a
                        href={preset.apiKeyLink}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={s.fieldLink}
                      >
                        取得する →
                      </a>
                    )}
                  </div>
                  <div style={s.inputRow}>
                    <input
                      type={showApiKey || settings.providerType === 'ollama' ? 'text' : 'password'}
                      value={apiKeyValue}
                      onChange={e => handleApiKeyChange(e.target.value)}
                      placeholder={preset.apiKeyPlaceholder}
                      style={{ ...s.input, flex: 1, fontFamily: apiKeyValue ? 'monospace' : 'inherit' }}
                      autoComplete="off"
                      spellCheck={false}
                    />
                    {settings.providerType !== 'ollama' && (
                      <>
                        <button
                          style={s.eyeBtn}
                          onClick={() => setShowApiKey(v => !v)}
                          title={showApiKey ? '隠す' : '表示'}
                        >
                          {showApiKey ? '🙈' : '👁'}
                        </button>
                        {apiKeyValue && (
                          <button
                            style={s.clearBtn}
                            onClick={onClearApiKey}
                            title="APIキーを削除"
                          >
                            🗑
                          </button>
                        )}
                      </>
                    )}
                  </div>

                  {/* モデル */}
                  <div style={s.fieldLabel}>モデル</div>
                  <input
                    type="text"
                    value={modelValue}
                    onChange={e => handleModelChange(e.target.value)}
                    placeholder={preset.modelPlaceholder}
                    style={s.input}
                  />

                  {/* 疎通確認 */}
                  <div style={s.testRow}>
                    <button
                      style={{ ...s.testBtn, opacity: apiKeyStatus === 'checking' ? 0.6 : 1 }}
                      onClick={onTestConnection}
                      disabled={apiKeyStatus === 'checking'}
                    >
                      {apiKeyStatus === 'checking' ? '確認中…' : '疎通確認'}
                    </button>
                    <span style={{ ...s.statusBadge, color: badge.color, backgroundColor: badge.bg }}>
                      {badge.label}
                    </span>
                  </div>
                </>
              )}
            </div>
          )}

          {tab === 'player' && (
            <>
              {/* ─── プレイヤー名 ─── */}
              <div style={s.section}>
                <div style={s.sectionLabel}>プレイヤー名</div>
                {([0, 1] as PlayerId[]).map(id => (
                  <div key={id} style={s.playerRow}>
                    <span style={s.playerLabel}>P{id + 1}</span>
                    <input
                      type="text"
                      value={playerNames[id]}
                      onChange={e => onChangeName(id, e.target.value)}
                      placeholder={`プレイヤー${id + 1}`}
                      style={{ ...s.input, flex: 1 }}
                    />
                  </div>
                ))}
              </div>

              {/* ─── 声紋登録 ─── */}
              {settings.providerType !== 'none' && (
                <div style={s.section}>
                  <div style={s.sectionLabel}>声紋登録（任意）</div>
                  <div style={s.voiceNote}>登録すると発言者を自動判別します（精度70〜80%）</div>
                  {([0, 1] as PlayerId[]).map(id => (
                    <div key={id} style={s.voiceEntry}>
                      <span style={s.voicePlayerLabel}>{playerNames[id] || `プレイヤー${id + 1}`}</span>
                      {registering === id && activeQuote ? (
                        <div style={s.quoteBox}>
                          <span style={s.recordingBadge}>🔴 録音中 {countdown}s</span>
                          <div style={s.quoteLine}>「{activeQuote.line}」</div>
                          <div style={s.quoteFrom}>― {activeQuote.from}</div>
                        </div>
                      ) : doneQuotes[id] ? (
                        <div style={s.quoteDone}>
                          <span style={s.doneBadge}>✅ 登録済み</span>
                          <button style={s.reregBtn} onClick={() => handleRegister(id)} disabled={isRegistering}>
                            再登録
                          </button>
                        </div>
                      ) : (
                        <button style={s.voiceBtn} onClick={() => handleRegister(id)} disabled={isRegistering}>
                          🎙 声紋を登録
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </>
          )}

          <div style={{ height: 32 }} />
        </div>
      </div>
    </div>
  );
}

const s: Record<string, React.CSSProperties> = {
  overlay: {
    position: 'fixed',
    inset: 0,
    backgroundColor: 'rgba(0,0,0,0.6)',
    backdropFilter: 'blur(4px)',
    WebkitBackdropFilter: 'blur(4px)',
    zIndex: 400,
    display: 'flex',
    alignItems: 'flex-end',
    justifyContent: 'center',
    transition: 'opacity 0.25s',
  },
  sheet: {
    width: '100%',
    maxWidth: 640,
    maxHeight: '92dvh',
    backgroundColor: 'rgba(6,6,18,0.97)',
    backdropFilter: 'blur(24px)',
    WebkitBackdropFilter: 'blur(24px)',
    borderRadius: '20px 20px 0 0',
    borderTop: '1px solid rgba(200,146,42,0.35)',
    display: 'flex',
    flexDirection: 'column',
    transition: 'transform 0.3s cubic-bezier(0.4,0,0.2,1)',
    boxShadow: '0 -8px 48px rgba(0,0,0,0.7)',
  },
  header: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '16px 20px 12px',
    borderBottom: '1px solid rgba(200,146,42,0.12)',
    flexShrink: 0,
  },
  title: {
    fontFamily: "'Cinzel', serif",
    fontSize: 14,
    fontWeight: 900,
    background: 'linear-gradient(135deg, #c8922a, #f0c060)',
    WebkitBackgroundClip: 'text',
    WebkitTextFillColor: 'transparent',
    backgroundClip: 'text',
    letterSpacing: 4,
  },
  closeBtn: {
    background: 'none',
    border: '1px solid rgba(237,224,196,0.15)',
    borderRadius: 8,
    color: 'rgba(237,224,196,0.45)',
    fontSize: 14,
    padding: '4px 10px',
    cursor: 'pointer',
  },
  tabBar: {
    display: 'flex',
    borderBottom: '1px solid rgba(200,146,42,0.12)',
    flexShrink: 0,
  },
  tabBtn: {
    flex: 1,
    position: 'relative' as const,
    padding: '10px 0',
    background: 'none',
    border: 'none',
    fontFamily: "'Noto Sans JP', sans-serif",
    fontSize: 13,
    fontWeight: 600,
    color: 'rgba(237,224,196,0.35)',
    cursor: 'pointer',
    letterSpacing: 0.5,
  },
  tabBtnActive: {
    color: '#f0c060',
  },
  tabUnderline: {
    position: 'absolute' as const,
    bottom: -1,
    left: '20%',
    right: '20%',
    height: 2,
    borderRadius: 2,
    background: 'linear-gradient(90deg, #c8922a, #f0c060)',
    display: 'block',
  },
  body: {
    overflowY: 'auto',
    flex: 1,
    padding: '14px 16px',
    display: 'flex',
    flexDirection: 'column',
    gap: 10,
  },
  section: {
    backgroundColor: 'rgba(10,10,28,0.55)',
    border: '1px solid rgba(200,146,42,0.14)',
    borderRadius: 14,
    padding: '14px 16px',
    display: 'flex',
    flexDirection: 'column',
    gap: 10,
  },
  sectionLabel: {
    fontFamily: "'Cinzel', serif",
    fontSize: 10,
    fontWeight: 700,
    color: 'rgba(200,146,42,0.6)',
    letterSpacing: 2.5,
    textTransform: 'uppercase' as const,
  },
  // プロバイダー選択リスト
  presetList: {
    display: 'flex',
    flexDirection: 'column' as const,
    gap: 4,
  },
  presetRow: {
    display: 'flex',
    alignItems: 'center',
    gap: 12,
    padding: '10px 12px',
    borderRadius: 10,
    border: '1px solid rgba(200,146,42,0.12)',
    backgroundColor: 'rgba(10,10,28,0.35)',
    cursor: 'pointer',
    transition: 'background 0.15s, border-color 0.15s',
    textAlign: 'left' as const,
    width: '100%',
  },
  presetRowActive: {
    backgroundColor: 'rgba(200,146,42,0.12)',
    border: '1px solid rgba(200,146,42,0.45)',
    boxShadow: '0 0 10px rgba(200,146,42,0.1)',
  },
  presetIcon: {
    fontSize: 18,
    color: 'rgba(240,192,96,0.55)',
    lineHeight: 1,
    width: 22,
    textAlign: 'center' as const,
    flexShrink: 0,
  },
  presetIconActive: {
    color: 'rgba(240,192,96,0.9)',
  },
  presetTexts: {
    display: 'flex',
    flexDirection: 'column' as const,
    gap: 1,
    flex: 1,
  },
  presetLabel: {
    fontFamily: "'Cinzel', serif",
    fontSize: 12,
    fontWeight: 700,
    color: 'rgba(237,224,196,0.55)',
    letterSpacing: 0.5,
  },
  presetLabelActive: {
    color: '#f0c060',
  },
  presetDesc: {
    fontSize: 10,
    color: 'rgba(237,224,196,0.28)',
    lineHeight: 1.3,
  },
  presetCheck: {
    color: '#f0c060',
    fontSize: 14,
    fontWeight: 700,
    flexShrink: 0,
    transition: 'opacity 0.15s',
  },
  fieldLabel: {
    fontSize: 11,
    color: 'rgba(200,146,42,0.55)',
    letterSpacing: 0.5,
    display: 'flex',
    alignItems: 'center',
    gap: 8,
    marginBottom: -4,
  },
  fieldLink: {
    fontSize: 10,
    color: 'rgba(100,160,255,0.7)',
    textDecoration: 'none',
    marginLeft: 'auto',
  },
  inputRow: {
    display: 'flex',
    gap: 6,
    alignItems: 'center',
  },
  input: {
    padding: '9px 12px',
    borderRadius: 8,
    border: '1px solid rgba(200,146,42,0.2)',
    backgroundColor: 'rgba(4,4,14,0.65)',
    color: '#ede0c4',
    fontFamily: "'Noto Sans JP', sans-serif",
    fontSize: 13,
    width: '100%',
    boxSizing: 'border-box' as const,
  },
  eyeBtn: {
    background: 'rgba(200,146,42,0.07)',
    border: '1px solid rgba(200,146,42,0.2)',
    borderRadius: 8,
    fontSize: 15,
    padding: '7px 10px',
    cursor: 'pointer',
    flexShrink: 0,
  },
  clearBtn: {
    background: 'rgba(255,85,102,0.07)',
    border: '1px solid rgba(255,85,102,0.2)',
    borderRadius: 8,
    fontSize: 15,
    padding: '7px 10px',
    cursor: 'pointer',
    flexShrink: 0,
  },
  testRow: {
    display: 'flex',
    alignItems: 'center',
    gap: 10,
  },
  testBtn: {
    padding: '8px 18px',
    borderRadius: 8,
    border: '1px solid rgba(200,146,42,0.35)',
    background: 'rgba(200,146,42,0.1)',
    color: '#f0c060',
    fontFamily: "'Noto Sans JP', sans-serif",
    fontSize: 13,
    fontWeight: 600,
    cursor: 'pointer',
  },
  statusBadge: {
    fontSize: 12,
    fontWeight: 600,
    padding: '4px 10px',
    borderRadius: 6,
    fontFamily: "'Noto Sans JP', sans-serif",
  },
  playerRow: {
    display: 'flex',
    alignItems: 'center',
    gap: 10,
  },
  playerLabel: {
    fontFamily: "'Cinzel', serif",
    fontSize: 11,
    fontWeight: 700,
    color: 'rgba(200,146,42,0.6)',
    letterSpacing: 1,
    width: 24,
    flexShrink: 0,
  },
  voiceNote: {
    fontSize: 11,
    color: 'rgba(237,224,196,0.28)',
    lineHeight: 1.6,
    marginTop: -4,
  },
  voiceEntry: {
    display: 'flex',
    alignItems: 'center',
    gap: 10,
    flexWrap: 'wrap' as const,
  },
  voicePlayerLabel: {
    fontFamily: "'Noto Sans JP', sans-serif",
    fontSize: 13,
    fontWeight: 700,
    color: 'rgba(237,224,196,0.55)',
    width: 90,
    flexShrink: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap' as const,
  },
  voiceBtn: {
    padding: '7px 14px',
    borderRadius: 8,
    border: '1px solid rgba(68,136,255,0.35)',
    backgroundColor: 'rgba(68,136,255,0.07)',
    color: 'rgba(100,160,255,0.85)',
    fontFamily: "'Noto Sans JP', sans-serif",
    fontSize: 12,
    fontWeight: 600,
    cursor: 'pointer',
    flex: 1,
  },
  quoteBox: {
    flex: 1,
    backgroundColor: 'rgba(4,4,14,0.7)',
    border: '1px solid rgba(255,85,102,0.5)',
    borderRadius: 8,
    padding: '8px 12px',
    display: 'flex',
    flexDirection: 'column',
    gap: 4,
  },
  recordingBadge: {
    color: '#ff5566',
    fontSize: 11,
    fontWeight: 900,
  },
  quoteLine: {
    fontFamily: "'Noto Sans JP', sans-serif",
    color: '#f0c060',
    fontSize: 13,
    fontWeight: 700,
    lineHeight: 1.5,
  },
  quoteFrom: {
    color: 'rgba(237,224,196,0.3)',
    fontSize: 10,
    textAlign: 'right' as const,
  },
  quoteDone: {
    flex: 1,
    display: 'flex',
    alignItems: 'center',
    gap: 10,
  },
  doneBadge: {
    color: '#00d87a',
    fontSize: 12,
    fontWeight: 700,
  },
  reregBtn: {
    padding: '4px 10px',
    borderRadius: 6,
    border: '1px solid rgba(237,224,196,0.18)',
    backgroundColor: 'transparent',
    color: 'rgba(237,224,196,0.4)',
    fontFamily: "'Noto Sans JP', sans-serif",
    fontSize: 11,
    cursor: 'pointer',
  },
};
