interface Props {
  isListening: boolean;
  isSupported: boolean;
  interimTranscript: string;
  isProcessing?: boolean;
  onStart: () => void;
  onStop: () => void;
}

export function SpeechControls({
  isListening,
  isSupported,
  interimTranscript,
  isProcessing,
  onStart,
  onStop,
}: Props) {
  if (!isSupported) {
    return (
      <div style={styles.unsupported}>
        ⚠️ このブラウザは音声認識に対応していません。<br />
        Chrome または Edge をお使いください。
      </div>
    );
  }

  return (
    <div style={styles.container}>
      <button
        onClick={isListening ? onStop : onStart}
        style={{ ...styles.button, ...(isListening ? styles.buttonActive : {}) }}
      >
        {isListening ? '⏹ 停止' : '🎤 認識開始'}
      </button>
      {isListening && (
        <div style={styles.pulse}>
          <span style={styles.dot} />
          認識中
        </div>
      )}
      {isProcessing && (
        <div style={styles.processing}>⏳ 解析中…</div>
      )}
      {!isProcessing && interimTranscript && (
        <div style={styles.interim}>
          🗣 {interimTranscript}
        </div>
      )}
    </div>
  );
}

const styles: Record<string, React.CSSProperties> = {
  container: {
    display: 'flex',
    alignItems: 'center',
    gap: 12,
    flexWrap: 'wrap',
  },
  button: {
    padding: '10px 20px',
    borderRadius: 24,
    border: '2px solid #4488ff',
    backgroundColor: 'transparent',
    color: '#4488ff',
    fontSize: 15,
    fontWeight: 700,
    cursor: 'pointer',
    transition: 'all 0.2s',
  },
  buttonActive: {
    backgroundColor: '#4488ff22',
    borderColor: '#ff4444',
    color: '#ff4444',
  },
  pulse: {
    display: 'flex',
    alignItems: 'center',
    gap: 6,
    color: '#ff4444',
    fontSize: 13,
    fontWeight: 600,
  },
  dot: {
    display: 'inline-block',
    width: 8,
    height: 8,
    borderRadius: '50%',
    backgroundColor: '#ff4444',
    animation: 'pulse 1s infinite',
  },
  interim: {
    flex: 1,
    color: '#aaa',
    fontSize: 14,
    fontStyle: 'italic',
    minWidth: 0,
    overflow: 'hidden',
    textOverflow: 'ellipsis',
    whiteSpace: 'nowrap',
  },
  processing: {
    color: '#ffaa00',
    fontSize: 13,
    fontWeight: 600,
  },
  unsupported: {
    color: '#ffaa00',
    fontSize: 13,
    padding: '12px 16px',
    backgroundColor: '#2a1a00',
    borderRadius: 8,
    lineHeight: 1.6,
  },
};
