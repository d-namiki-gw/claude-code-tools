import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { LPDisplay } from './components/LPDisplay';
import { EventLog } from './components/EventLog';
import { LPInputModal } from './components/LPInputModal';
import { SettingsModal } from './components/SettingsModal';
import { PendingEventAlert } from './components/PendingEventAlert';
import { CoinToss } from './components/CoinToss';
import { DiceRoll } from './components/DiceRoll';
import { useGameState } from './hooks/useGameState';
import { useSettings } from './hooks/useSettings';
import { useSpeechRecognition } from './hooks/useSpeechRecognition';
import { useSpeakerIdentification } from './hooks/useSpeakerIdentification';
import { parseLLM, clearLLMHistory } from './utils/llmParser';
import type { LPEvent } from './utils/gameRules';
import type { ParsedEvent } from './utils/eventParser';
import type { PlayerId } from './utils/gameRules';

const PEEK_HEIGHT = 160; // px — log panel visible height in normal mode

function useIsPortrait() {
  const [portrait, setPortrait] = useState(() => window.innerHeight > window.innerWidth);
  useEffect(() => {
    const mq = window.matchMedia('(orientation: portrait)');
    const handler = (e: MediaQueryListEvent) => setPortrait(e.matches);
    mq.addEventListener('change', handler);
    return () => mq.removeEventListener('change', handler);
  }, []);
  return portrait;
}

interface PendingEvent {
  transcript: string;
  parsed: ParsedEvent;
}

export default function App() {
  const isPortrait = useIsPortrait();
  // 縦画面では LP が 50vh に制限されるため、残りをログパネルに開放する
  const peekHeight = isPortrait ? 'calc(50vh - 48px)' : `${PEEK_HEIGHT}px`;
  const { state, setPlayerName, addEvent, addEvents, undo, undoCount, reset, startGame } = useGameState();
  const {
    settings,
    updateSettings,
    apiKeyStatus,
    testConnection,
    createProvider,
    canUseSpeech,
    clearApiKey,
  } = useSettings();
  const {
    isRegistering,
    activeSpeakerId,
    registerProfile,
    startSpeakerPolling,
    stopSpeakerPolling,
    hasProfiles,
  } = useSpeakerIdentification(0.85);

  // 設定から動的にプロバイダーを生成
  const llmProvider = useMemo(() => createProvider(), [createProvider]);

  const activeSpeakerIdRef = useRef(activeSpeakerId);
  useEffect(() => { activeSpeakerIdRef.current = activeSpeakerId; }, [activeSpeakerId]);

  const lastSpeakerIdRef = useRef<number | null>(null);
  useEffect(() => {
    if (activeSpeakerId !== null) {
      lastSpeakerIdRef.current = activeSpeakerId;
    }
  }, [activeSpeakerId]);

  const addEventsRef = useRef(addEvents);
  useEffect(() => { addEventsRef.current = addEvents; }, [addEvents]);

  const undoRef = useRef(undo);
  useEffect(() => { undoRef.current = undo; }, [undo]);

  const startSpeakerPollingRef = useRef(startSpeakerPolling);
  useEffect(() => { startSpeakerPollingRef.current = startSpeakerPolling; }, [startSpeakerPolling]);

  const hasProfilesRef = useRef(hasProfiles);
  useEffect(() => { hasProfilesRef.current = hasProfiles; }, [hasProfiles]);

  const stateRef = useRef(state);
  useEffect(() => { stateRef.current = state; }, [state]);

  const llmProviderRef = useRef(llmProvider);
  useEffect(() => { llmProviderRef.current = llmProvider; }, [llmProvider]);

  const [pendingQueue, setPendingQueue] = useState<PendingEvent[]>([]);
  const pending = pendingQueue[0] ?? null;
  const [isProcessing, setIsProcessing] = useState(false);
  const [queueLength, setQueueLength] = useState(0);
  const [lpInputPlayerId, setLpInputPlayerId] = useState<PlayerId | null>(null);
  const [undoConfirm, setUndoConfirm] = useState<{ event: LPEvent; index: number } | null>(null);
  const [logMode, setLogMode] = useState(false);
  const [coinTossOpen, setCoinTossOpen] = useState(false);
  const [diceRollOpen, setDiceRollOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [resetConfirmOpen, setResetConfirmOpen] = useState(false);
  const touchStartYRef = useRef<number | null>(null);
  const logContentRef = useRef<HTMLDivElement | null>(null);

  // LLM処理キュー
  const transcriptQueueRef = useRef<Array<{ transcript: string; speakerId: number | null }>>([]);
  const isLLMBusyRef = useRef(false);
  const processNextRef = useRef<() => void>(() => {});

  const processNext = useCallback(() => {
    if (isLLMBusyRef.current || transcriptQueueRef.current.length === 0) return;

    const items = transcriptQueueRef.current.splice(0);
    setQueueLength(0);
    isLLMBusyRef.current = true;
    setIsProcessing(true);

    const combinedTranscript = items.map((i) => i.transcript).join('\n');
    const speakerId = [...items].reverse().find((i) => i.speakerId !== null)?.speakerId ?? items[0].speakerId;

    const currentState = stateRef.current;
    const recentEvents = currentState.events.slice(0, 8).map((e) => ({
      type: e.type,
      amount: e.amount,
      playerName: e.playerId !== null ? currentState.players[e.playerId].name : '不明',
      transcript: e.transcript,
    }));

    const provider = llmProviderRef.current;
    if (!provider) {
      isLLMBusyRef.current = false;
      setIsProcessing(false);
      return;
    }

    parseLLM(combinedTranscript, {
      speakerId,
      playerNames: currentState.players.map((p) => p.name) as [string, string],
      playerLP: currentState.players.map((p) => p.lp) as [number, number],
      recentEvents,
    }, provider).then((events) => {
      const undoEvent = events.find((e) => e.type === 'undo');
      if (undoEvent) {
        const count = undoEvent.count ?? 1;
        for (let i = 0; i < count; i++) undoRef.current();
        return;
      }

      const lpEvents = events.filter((e) => e.type !== 'undo');
      const noProfiles = !hasProfilesRef.current;

      if (noProfiles) {
        const newPending = lpEvents.map((e) => ({
          transcript: combinedTranscript,
          parsed: { type: e.type === 'damage' ? 'damage' : e.type === 'heal' ? 'heal' : 'set' as 'damage' | 'heal' | 'set', amount: e.amount },
        }));
        if (newPending.length > 0) setPendingQueue((prev) => [...prev, ...newPending]);
      } else {
        const knownEvents = lpEvents.filter((e) => e.target !== null);
        const unknownEvent = lpEvents.find((e) => e.target === null);

        if (knownEvents.length > 0) {
          addEventsRef.current(
            knownEvents.map((e) => ({ playerId: e.target, type: e.type as 'damage' | 'heal' | 'set' | 'half', amount: e.amount, damageType: e.damageType })),
            combinedTranscript
          );
        }

        if (unknownEvent) {
          setPendingQueue((prev) => [...prev, { transcript: combinedTranscript, parsed: { type: unknownEvent.type === 'damage' ? 'damage' : unknownEvent.type === 'heal' ? 'heal' : 'set', amount: unknownEvent.amount } }]);
        }
      }
    }).finally(() => {
      isLLMBusyRef.current = false;
      const remaining = transcriptQueueRef.current.length;
      setQueueLength(remaining);
      setIsProcessing(remaining > 0);
      processNextRef.current();
    });
  }, []);

  useEffect(() => { processNextRef.current = processNext; }, [processNext]);

  const handleSpeechResult = useCallback(
    ({ transcript, isFinal }: { transcript: string; isFinal: boolean }) => {
      if (!isFinal) return;
      const trimmed = transcript.trim();
      if (trimmed.length < 2) return;

      const speakerId = activeSpeakerIdRef.current ?? lastSpeakerIdRef.current;
      transcriptQueueRef.current.push({ transcript: trimmed, speakerId });
      setQueueLength(transcriptQueueRef.current.length);
      setIsProcessing(true);
      processNextRef.current();
    },
    []
  );

  const { isListening, interimTranscript, isSupported, start: startSTT, stop: stopSTT } =
    useSpeechRecognition({ onResult: handleSpeechResult });

  const start = useCallback(() => { startSTT(); startSpeakerPolling(); }, [startSTT, startSpeakerPolling]);
  const stop = useCallback(() => { stopSTT(); stopSpeakerPolling(); }, [stopSTT, stopSpeakerPolling]);

  // canUseSpeech が true になったとき自動起動、false になったとき停止
  useEffect(() => {
    if (canUseSpeech) startSTT();
    else stopSTT();
  }, [canUseSpeech, startSTT, stopSTT]);

  const handleAssign = useCallback(
    (playerId: PlayerId) => {
      if (!pending) return;
      addEvent(playerId, pending.parsed.type, pending.parsed.amount, pending.transcript, 0);
      setPendingQueue((prev) => prev.slice(1));
    },
    [pending, addEvent]
  );

  const handleEventClick = useCallback((event: LPEvent, index: number) => {
    if (index === 0) return;
    setUndoConfirm({ event, index });
  }, []);

  const handleUndoConfirm = useCallback(() => {
    if (!undoConfirm) return;
    undoCount(undoConfirm.index);
    setUndoConfirm(null);
  }, [undoConfirm, undoCount]);

  // startGame は使わなくなったが reset 内で phase が playing になるため不要
  void startGame;

  const winner = state.players.find(
    (p) => p.lp > 0 && state.players.some((other) => other.lp === 0 && other.id !== p.id)
  );

  const isGameOver = state.players.some((p) => p.lp === 0);

  return (
    <div style={s.root}>
      {/* 設定モーダル */}
      <SettingsModal
        open={settingsOpen}
        onClose={() => setSettingsOpen(false)}
        settings={settings}
        onUpdateSettings={updateSettings}
        apiKeyStatus={apiKeyStatus}
        onTestConnection={testConnection}
        onClearApiKey={clearApiKey}
        playerNames={state.players.map((p) => p.name)}
        onChangeName={setPlayerName}
        onRegisterVoice={registerProfile}
        isRegistering={isRegistering}
      />

      {/* モーダル類 */}
      {coinTossOpen && <CoinToss onClose={() => setCoinTossOpen(false)} />}
      {diceRollOpen && <DiceRoll onClose={() => setDiceRollOpen(false)} />}

      {/* リセット確認ダイアログ */}
      {resetConfirmOpen && (
        <div style={s.confirmOverlay} onClick={() => setResetConfirmOpen(false)}>
          <div style={s.confirmDialog} onClick={e => e.stopPropagation()}>
            <div style={s.confirmTitle}>ゲームをリセット</div>
            <div style={s.confirmBody}>現在のLPとログがすべて消去されます。よろしいですか？</div>
            <div style={s.confirmButtons}>
              <button style={s.confirmCancel} onClick={() => setResetConfirmOpen(false)}>
                キャンセル
              </button>
              <button
                style={s.confirmOk}
                onClick={() => { reset(); clearLLMHistory(); setResetConfirmOpen(false); }}
              >
                リセット
              </button>
            </div>
          </div>
        </div>
      )}

      {pending && (
        <PendingEventAlert
          transcript={pending.transcript}
          parsedEvent={pending.parsed}
          playerNames={state.players.map((p) => p.name)}
          onAssign={handleAssign}
          onDiscard={() => setPendingQueue((prev) => prev.slice(1))}
        />
      )}

      {lpInputPlayerId !== null && (
        <LPInputModal
          playerId={lpInputPlayerId}
          playerName={state.players[lpInputPlayerId].name}
          currentLP={state.players[lpInputPlayerId].lp}
          onSubmit={(playerId, type, amount) => {
            addEvent(playerId, type, amount, '(手動入力)', 1);
            setLpInputPlayerId(null);
          }}
          onClose={() => setLpInputPlayerId(null)}
        />
      )}

      {undoConfirm && (() => {
        const e = undoConfirm.event;

        // 巻き戻し後の両者LP を計算（events[0]〜[index-1] の lpBefore を逆順に適用）
        const lpAfterUndo = Object.fromEntries(state.players.map((p) => [p.id, p.lp]));
        for (let i = 0; i < undoConfirm.index && i < state.events.length; i++) {
          const ev = state.events[i];
          if (ev.playerId !== null) lpAfterUndo[ev.playerId] = ev.lpBefore;
        }

        const playerName = e.playerId !== null ? state.players[e.playerId]?.name : '不明';
        const DAMAGE_TYPE_LABEL: Record<string, string> = { battle: '戦闘', effect: '効果', cost: 'コスト' };
        const typeLabel =
          e.type === 'damage' ? (e.damageType ? DAMAGE_TYPE_LABEL[e.damageType] + 'ダメージ' : 'ダメージ')
          : e.type === 'heal' ? '回復'
          : e.type === 'half' ? 'LP半減'
          : 'LP指定';
        const amountLabel =
          e.type === 'set' ? `→${e.lpAfter.toLocaleString()}`
          : e.type === 'half' ? `-${e.amount.toLocaleString()}`
          : `${e.type === 'damage' ? '-' : '+'}${e.amount.toLocaleString()}`;
        const typeColor =
          e.type === 'damage' ? '#ff4444'
          : e.type === 'heal' ? '#00cc66'
          : e.type === 'half' ? '#ff8800'
          : '#4488ff';
        const time = new Date(e.timestamp).toLocaleTimeString('ja-JP', { hour: '2-digit', minute: '2-digit', second: '2-digit' });

        return (
          <div style={s.dialogOverlay} onClick={() => setUndoConfirm(null)}>
            <div style={s.dialog} onClick={(ev) => ev.stopPropagation()}>
              <div style={s.dialogTitle}>このイベントまで巻き戻しますか？</div>

              <div style={s.dialogEvent}>
                <div style={s.dialogEventTime}>{playerName} · {time}</div>
                <div style={s.dialogEventRow}>
                  <span style={{ ...s.dialogEventAmount, color: typeColor }}>{amountLabel}</span>
                  <span style={{ ...s.dialogEventType, color: typeColor }}>{typeLabel}</span>
                  <span style={s.dialogEventLp}>{e.lpBefore.toLocaleString()}→{e.lpAfter.toLocaleString()}</span>
                </div>
              </div>

              <div style={s.dialogLpPreview}>
                {state.players.map((p) => (
                  <div key={p.id} style={s.dialogLpRow}>
                    <span style={s.dialogLpName}>{p.name}</span>
                    <span style={s.dialogLpArrow}>
                      <span style={s.dialogLpCurrent}>{p.lp.toLocaleString()}</span>
                      {' → '}
                      <span style={{
                        ...s.dialogLpResult,
                        color: lpAfterUndo[p.id] < p.lp ? '#00cc66' : lpAfterUndo[p.id] > p.lp ? '#ffaa00' : '#666',
                      }}>
                        {(lpAfterUndo[p.id] ?? p.lp).toLocaleString()}
                      </span>
                    </span>
                  </div>
                ))}
              </div>
              <div style={s.dialogCount}>{undoConfirm.index} 件のイベントが取り消されます</div>
              <div style={s.dialogActions}>
                <button onClick={() => setUndoConfirm(null)} style={s.dialogCancel}>キャンセル</button>
                <button onClick={handleUndoConfirm} style={s.dialogConfirm}>巻き戻す</button>
              </div>
            </div>
          </div>
        );
      })()}

      {/* 音声認識トランスクリプト オーバーレイ */}
      {(isProcessing || interimTranscript) && (
        <div style={{ ...s.transcriptOverlay, flexDirection: 'column', alignItems: 'flex-start', gap: 2 }}>
          {isProcessing && <span style={s.processing}>⏳ 解析中…{queueLength > 0 ? ` (あと${queueLength}件)` : ''}</span>}
          {interimTranscript && <span style={s.interim}>{interimTranscript}</span>}
        </div>
      )}

      {/* メインコンテンツ（ログパネルより下のレイヤー） */}
      <div style={{ ...s.mainContent, height: `calc(100vh - ${peekHeight})` }}>
        {/* ヘッダー */}
        <div style={s.header}>
          <span style={s.logo}>Duel Keeper</span>
          <div style={s.headerRight}>
            {isGameOver && <span style={s.gameOver}>GAME OVER</span>}
            {isSupported && (
              canUseSpeech ? (
                <div style={s.micBtnWrap} onClick={isListening ? stop : start} title={isListening ? '音声認識を停止' : '音声認識を開始'}>
                  <button style={{ ...s.micBtn, ...(isListening ? s.micBtnActive : {}) }}>🎤</button>
                  {!isListening && <div style={s.micSlash} />}
                </div>
              ) : (
                <div
                  style={{ ...s.micBtnWrap, opacity: 0.4 }}
                  title="設定でAPIキーを登録してください"
                  onClick={() => setSettingsOpen(true)}
                >
                  <button style={s.micBtn}>🎤</button>
                  <div style={s.micSlash} />
                </div>
              )
            )}
            <button
              onClick={() => setDiceRollOpen(true)}
              style={s.resetBtn}
              title="ダイスロール"
            >
              🎲
            </button>
            <button
              onClick={() => setCoinTossOpen(true)}
              style={s.resetBtn}
              title="コイントス"
            >
              🪙
            </button>
            <button
              onClick={() => setResetConfirmOpen(true)}
              style={s.resetBtn}
              title="リセット"
            >
              🔄
            </button>
            <button
              onClick={() => setSettingsOpen(true)}
              style={s.resetBtn}
              title="設定"
            >
              ⚙️
            </button>
          </div>
        </div>

        {/* LP カード + VS */}
        <div style={{ ...s.lpRow, position: 'relative', ...(isPortrait ? { maxHeight: '50vh' } : {}) }}>
          {state.players.map((p) => (
            <div key={p.id} style={s.lpCell}>
              <LPDisplay
                player={p}
                isWinner={winner?.id === p.id}
                isSpeaking={isListening && activeSpeakerId === p.id}
                onClick={() => setLpInputPlayerId(p.id as PlayerId)}
              />
            </div>
          ))}
          <div style={s.vs}>VS</div>
        </div>
      </div>

      {/* ログパネル（スライドアップ） */}
      <div
        style={{
          ...s.logPanel,
          transform: logMode ? 'translateY(0)' : `translateY(calc(100% - ${peekHeight}))`,
        }}
        onWheel={(e) => {
          const atTop = (logContentRef.current?.scrollTop ?? 0) === 0;
          if (!logMode && e.deltaY > 0) setLogMode(true);
          else if (logMode && e.deltaY < 0 && atTop) setLogMode(false);
        }}
        onTouchStart={(e) => { touchStartYRef.current = e.touches[0].clientY; }}
        onTouchEnd={(e) => {
          if (touchStartYRef.current === null) return;
          const delta = e.changedTouches[0].clientY - touchStartYRef.current;
          const atTop = (logContentRef.current?.scrollTop ?? 0) === 0;
          if (!logMode && delta < -30) setLogMode(true);
          else if (logMode && delta > 30 && atTop) setLogMode(false);
          touchStartYRef.current = null;
        }}
      >
        {/* パネル上部バー */}
        <div style={s.logPanelTop} onClick={() => { if (!logMode) setLogMode(true); }}>
          {logMode ? (
            <>
              <button
                style={s.logBackBtn}
                onClick={(e) => { e.stopPropagation(); setLogMode(false); }}
              >
                ←
              </button>
              <span style={s.logCompactLp}>
                {state.players[0].lp.toLocaleString()}
                <span style={s.logVs}> VS </span>
                {state.players[1].lp.toLocaleString()}
              </span>
              <div style={s.logBackBtn} />
            </>
          ) : (
            <span style={s.logLabel}>LOG</span>
          )}
        </div>

        {/* プレイヤー名ヘッダー（スクロール外に固定） */}
        <div style={s.logColHeaders}>
          <div style={s.logColHeader}>{state.players[0].name}</div>
          <div style={{ width: 40, flexShrink: 0 }} />
          <div style={{ ...s.logColHeader, textAlign: 'right' }}>{state.players[1].name}</div>
        </div>

        {/* ログ一覧 */}
        <div ref={logContentRef} style={{ ...s.logContent, overflowY: logMode ? 'auto' : 'hidden' }}>
          <EventLog
            events={state.events}
            playerNames={state.players.map((p) => p.name)}
            onEventClick={logMode ? handleEventClick : undefined}
            hideHeader
          />
        </div>

        {/* ▼ / ▲ トグルボタン */}
        {state.events.length > 0 && (
          <button style={s.logToggleBtn} onClick={() => setLogMode((v) => !v)}>
            {logMode ? '▲' : '▼'}
          </button>
        )}
      </div>
    </div>
  );
}

const s: Record<string, React.CSSProperties> = {
  root: {
    height: '100vh',
    overflow: 'hidden',
    backgroundColor: 'transparent',
    color: '#ede0c4',
    fontFamily: "'Noto Sans JP', 'Helvetica Neue', sans-serif",
    maxWidth: 640,
    margin: '0 auto',
    position: 'relative',
  },

  // ── メインコンテンツ（LP + 音声バー） ──
  mainContent: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: `calc(100vh - ${PEEK_HEIGHT}px)`,
    display: 'flex',
    flexDirection: 'column',
    padding: '0 12px',
  },
  header: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: '10px 0 6px',
    flexShrink: 0,
  },
  logo: {
    fontFamily: "'Cinzel', serif",
    fontSize: 16,
    fontWeight: 900,
    background: 'linear-gradient(135deg, #c8922a, #f0c060, #c8922a)',
    WebkitBackgroundClip: 'text',
    WebkitTextFillColor: 'transparent',
    backgroundClip: 'text',
    letterSpacing: 2,
    textShadow: 'none',
    filter: 'drop-shadow(0 0 8px rgba(200,146,42,0.6))',
  },
  headerRight: {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
  },
  gameOver: {
    fontFamily: "'Cinzel', serif",
    color: '#ff5566',
    fontWeight: 900,
    fontSize: 12,
    letterSpacing: 3,
    textShadow: '0 0 12px rgba(255,85,102,0.7)',
  },
  resetBtn: {
    background: 'rgba(200,146,42,0.08)',
    border: '1px solid rgba(200,146,42,0.28)',
    borderRadius: 8,
    color: 'rgba(200,146,42,0.75)',
    fontSize: 15,
    padding: '4px 8px',
    cursor: 'pointer',
    transition: 'background 0.15s, border-color 0.15s',
  },
  confirmOverlay: {
    position: 'fixed',
    inset: 0,
    backgroundColor: 'rgba(0,0,0,0.65)',
    backdropFilter: 'blur(4px)',
    WebkitBackdropFilter: 'blur(4px)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 500,
  },
  confirmDialog: {
    width: '80%',
    maxWidth: 320,
    backgroundColor: 'rgba(8,8,22,0.97)',
    border: '1px solid rgba(200,146,42,0.3)',
    borderRadius: 16,
    padding: '24px 20px 20px',
    display: 'flex',
    flexDirection: 'column',
    gap: 12,
    boxShadow: '0 8px 40px rgba(0,0,0,0.7)',
  },
  confirmTitle: {
    fontFamily: "'Cinzel', serif",
    fontSize: 14,
    fontWeight: 700,
    color: '#f0c060',
    letterSpacing: 1,
    textAlign: 'center' as const,
  },
  confirmBody: {
    fontFamily: "'Noto Sans JP', sans-serif",
    fontSize: 13,
    color: 'rgba(237,224,196,0.55)',
    lineHeight: 1.6,
    textAlign: 'center' as const,
  },
  confirmButtons: {
    display: 'flex',
    gap: 8,
    marginTop: 4,
  },
  confirmCancel: {
    flex: 1,
    padding: '10px 0',
    borderRadius: 10,
    border: '1px solid rgba(237,224,196,0.15)',
    background: 'rgba(237,224,196,0.05)',
    color: 'rgba(237,224,196,0.45)',
    fontFamily: "'Noto Sans JP', sans-serif",
    fontSize: 13,
    fontWeight: 600,
    cursor: 'pointer',
  },
  confirmOk: {
    flex: 1,
    padding: '10px 0',
    borderRadius: 10,
    border: '1px solid rgba(255,85,102,0.35)',
    background: 'rgba(255,85,102,0.12)',
    color: '#ff5566',
    fontFamily: "'Noto Sans JP', sans-serif",
    fontSize: 13,
    fontWeight: 700,
    cursor: 'pointer',
  },
  lpRow: {
    flex: 1,
    display: 'flex',
    alignItems: 'stretch',
    minHeight: 0,
    marginBottom: 8,
    gap: 28,
  },
  lpCell: {
    flex: 1,
    display: 'flex',
    alignItems: 'stretch',
  },
  vs: {
    position: 'absolute',
    top: '50%',
    left: '50%',
    transform: 'translate(-50%, -50%)',
    width: 32,
    textAlign: 'center',
    fontFamily: "'Cinzel', serif",
    fontSize: 14,
    fontWeight: 900,
    color: '#c8922a',
    letterSpacing: 1,
    textShadow: '0 0 16px rgba(200,146,42,0.9), 0 0 4px rgba(200,146,42,0.6)',
    zIndex: 1,
    pointerEvents: 'none',
  },
  transcriptOverlay: {
    position: 'fixed',
    top: 0,
    left: '50%',
    transform: 'translateX(-50%)',
    maxWidth: 640,
    width: '100%',
    backgroundColor: 'rgba(4,4,14,0.92)',
    borderBottom: '1px solid rgba(200,146,42,0.2)',
    padding: '6px 16px',
    zIndex: 300,
    display: 'flex',
    alignItems: 'center',
    backdropFilter: 'blur(16px)',
    WebkitBackdropFilter: 'blur(16px)',
  },
  micBtnWrap: {
    position: 'relative',
    flexShrink: 0,
    width: 28,
    height: 28,
    cursor: 'pointer',
  },
  micBtn: {
    width: '100%',
    height: '100%',
    borderRadius: '50%',
    border: '1px solid rgba(200,146,42,0.28)',
    backgroundColor: 'rgba(200,146,42,0.08)',
    fontSize: 13,
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    transition: 'all 0.2s',
    padding: 0,
  },
  micBtnActive: {
    border: '1px solid rgba(68,136,255,0.8)',
    backgroundColor: 'rgba(68,136,255,0.15)',
    boxShadow: '0 0 10px rgba(68,136,255,0.45)',
  },
  micSlash: {
    position: 'absolute',
    top: '50%',
    left: '50%',
    width: 2,
    height: '130%',
    backgroundColor: '#ff5566',
    borderRadius: 1,
    transform: 'translate(-50%, -50%) rotate(45deg)',
    pointerEvents: 'none',
  },
  interim: {
    color: 'rgba(237,224,196,0.7)',
    fontSize: 12,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  processing: {
    color: '#f0c060',
    fontSize: 12,
    fontWeight: 600,
  },
  unsupported: {
    color: '#f0c060',
    fontSize: 12,
  },

  // ── ログパネル ──
  logPanel: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: '100%',
    backgroundColor: 'rgba(5, 5, 16, 0.90)',
    backdropFilter: 'blur(24px)',
    WebkitBackdropFilter: 'blur(24px)',
    borderTop: '1px solid rgba(200,146,42,0.3)',
    transition: 'transform 0.35s cubic-bezier(0.4, 0, 0.2, 1)',
    display: 'flex',
    flexDirection: 'column',
    zIndex: 10,
  },
  logPanelTop: {
    display: 'flex',
    alignItems: 'center',
    padding: '0 12px',
    height: 40,
    flexShrink: 0,
    borderBottom: '1px solid rgba(200,146,42,0.12)',
    cursor: 'pointer',
    gap: 12,
  },
  logLabel: {
    fontFamily: "'Cinzel', serif",
    color: 'rgba(200,146,42,0.5)',
    fontSize: 11,
    fontWeight: 700,
    letterSpacing: 3,
    textTransform: 'uppercase' as const,
  },
  logBackBtn: {
    background: 'none',
    border: 'none',
    color: 'rgba(237,224,196,0.55)',
    fontSize: 20,
    cursor: 'pointer',
    padding: '0 4px',
    lineHeight: 1,
  },
  logCompactLp: {
    flex: 1,
    textAlign: 'center',
    fontFamily: "'Bebas Neue', sans-serif",
    fontSize: 18,
    fontWeight: 400,
    letterSpacing: 2,
    color: 'rgba(237,224,196,0.7)',
    fontVariantNumeric: 'tabular-nums',
  },
  logVs: {
    fontFamily: "'Cinzel', serif",
    color: 'rgba(200,146,42,0.55)',
    fontWeight: 900,
    fontSize: 11,
    letterSpacing: 2,
  },
  logColHeaders: {
    display: 'flex',
    alignItems: 'center',
    padding: '4px 20px 4px',
    flexShrink: 0,
    borderBottom: '1px solid rgba(255,255,255,0.05)',
  },
  logColHeader: {
    flex: 1,
    fontSize: 11,
    fontWeight: 700,
    color: 'rgba(200,146,42,0.4)',
    letterSpacing: 0.5,
  },
  logContent: {
    flex: 1,
    padding: '8px 20px 80px',
    minHeight: 0,
  },
  logToggleBtn: {
    position: 'absolute',
    bottom: 16,
    left: '50%',
    transform: 'translateX(-50%)',
    backgroundColor: 'rgba(10,10,28,0.85)',
    border: '1px solid rgba(200,146,42,0.28)',
    borderRadius: 20,
    color: 'rgba(200,146,42,0.65)',
    fontSize: 13,
    padding: '7px 24px',
    cursor: 'pointer',
    zIndex: 11,
    boxShadow: '0 2px 16px rgba(0,0,0,0.7)',
    backdropFilter: 'blur(8px)',
    fontFamily: "'Noto Sans JP', sans-serif",
  },

  // ── undo確認ダイアログ ──
  dialogOverlay: {
    position: 'fixed',
    inset: 0,
    backgroundColor: 'rgba(0,0,0,0.65)',
    backdropFilter: 'blur(4px)',
    WebkitBackdropFilter: 'blur(4px)',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 200,
  },
  dialog: {
    backgroundColor: 'rgba(10,10,28,0.92)',
    backdropFilter: 'blur(20px)',
    WebkitBackdropFilter: 'blur(20px)',
    border: '1px solid rgba(200,146,42,0.28)',
    borderRadius: 18,
    padding: '24px 20px',
    width: '80%',
    maxWidth: 320,
    display: 'flex',
    flexDirection: 'column',
    gap: 12,
    boxShadow: '0 16px 48px rgba(0,0,0,0.8), inset 0 1px 0 rgba(255,255,255,0.06)',
  },
  dialogTitle: {
    fontFamily: "'Noto Sans JP', sans-serif",
    fontSize: 14,
    fontWeight: 700,
    color: '#ede0c4',
    textAlign: 'center',
  },
  dialogEvent: {
    backgroundColor: 'rgba(4,4,14,0.7)',
    borderRadius: 10,
    padding: '10px 14px',
    border: '1px solid rgba(255,255,255,0.06)',
    display: 'flex',
    flexDirection: 'column',
    gap: 4,
  },
  dialogEventTime: {
    fontSize: 10,
    color: 'rgba(237,224,196,0.28)',
    fontVariantNumeric: 'tabular-nums',
    marginBottom: 2,
  },
  dialogEventRow: {
    display: 'flex',
    alignItems: 'baseline',
    gap: 6,
    flexWrap: 'wrap' as const,
  },
  dialogEventType: {
    fontSize: 11,
    fontWeight: 600,
  },
  dialogEventAmount: {
    fontFamily: "'Bebas Neue', sans-serif",
    fontSize: 16,
    fontWeight: 400,
    letterSpacing: 1,
    fontVariantNumeric: 'tabular-nums',
  },
  dialogEventLp: {
    fontSize: 10,
    color: 'rgba(237,224,196,0.3)',
    fontVariantNumeric: 'tabular-nums',
    marginLeft: 'auto',
  },
  dialogLpPreview: {
    backgroundColor: 'rgba(4,4,14,0.7)',
    borderRadius: 10,
    padding: '10px 14px',
    border: '1px solid rgba(255,255,255,0.06)',
    display: 'flex',
    flexDirection: 'column',
    gap: 6,
  },
  dialogLpRow: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  dialogLpName: {
    fontSize: 13,
    fontWeight: 700,
    color: 'rgba(237,224,196,0.6)',
  },
  dialogLpArrow: {
    fontFamily: "'Bebas Neue', sans-serif",
    fontSize: 15,
    letterSpacing: 1,
    fontVariantNumeric: 'tabular-nums',
  },
  dialogLpCurrent: {
    color: 'rgba(237,224,196,0.3)',
  },
  dialogLpResult: {
    fontWeight: 400,
  },
  dialogCount: {
    fontSize: 12,
    color: '#f0a030',
    textAlign: 'center',
    fontWeight: 600,
  },
  dialogActions: {
    display: 'flex',
    gap: 8,
    marginTop: 4,
  },
  dialogCancel: {
    flex: 1,
    padding: '10px 0',
    borderRadius: 10,
    border: '1px solid rgba(237,224,196,0.15)',
    backgroundColor: 'transparent',
    color: 'rgba(237,224,196,0.55)',
    fontFamily: "'Noto Sans JP', sans-serif",
    fontSize: 13,
    cursor: 'pointer',
  },
  dialogConfirm: {
    flex: 2,
    padding: '10px 0',
    borderRadius: 10,
    border: 'none',
    background: 'linear-gradient(135deg, #8b1a2e, #c0294a)',
    color: '#fff',
    fontFamily: "'Noto Sans JP', sans-serif",
    fontSize: 13,
    fontWeight: 700,
    cursor: 'pointer',
    boxShadow: '0 2px 12px rgba(192,41,74,0.5)',
  },
};
