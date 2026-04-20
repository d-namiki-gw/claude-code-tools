import { useCallback, useEffect, useRef, useState } from 'react';
import { captureSpectrum, identifySpeaker, recordVoiceProfile } from '../utils/voiceFingerprint';
import type { VoiceProfile } from '../utils/voiceFingerprint';

const FFT_SIZE = 2048;
const POLL_INTERVAL_MS = 150;
// 発話中検出はイベント適用より低い閾値で光らせる
const SPEAKING_THRESHOLD = 0.75;

export interface SpeakerResult {
  playerId: number;
  confidence: number;
}

export function useSpeakerIdentification(threshold = 0.85) {
  const [profiles, setProfiles] = useState<VoiceProfile[]>([]);
  const [isRegistering, setIsRegistering] = useState(false);
  const [activeSpeakerId, setActiveSpeakerId] = useState<number | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const analyserRef = useRef<AnalyserNode | null>(null);
  const pollTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const profilesRef = useRef(profiles);

  useEffect(() => { profilesRef.current = profiles; }, [profiles]);

  // マイクストリームを確保
  const ensureStream = useCallback(async () => {
    if (streamRef.current) return streamRef.current;
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    streamRef.current = stream;

    const ctx = new AudioContext();
    const source = ctx.createMediaStreamSource(stream);
    const analyser = ctx.createAnalyser();
    analyser.fftSize = FFT_SIZE;
    source.connect(analyser);

    audioContextRef.current = ctx;
    analyserRef.current = analyser;
    return stream;
  }, []);

  // 話者プロファイルを登録（4秒間録音）
  const registerProfile = useCallback(
    async (playerId: number): Promise<void> => {
      setIsRegistering(true);
      try {
        await ensureStream();
        const spectrum = await recordVoiceProfile(analyserRef.current!);
        setProfiles((prev) => {
          const filtered = prev.filter((p) => p.playerId !== playerId);
          return [...filtered, { playerId, spectrum }];
        });
      } finally {
        setIsRegistering(false);
      }
    },
    [ensureStream]
  );

  // 現在の音声から話者を推定
  const identify = useCallback((): SpeakerResult | null => {
    if (!analyserRef.current || profiles.length === 0) return null;
    const spectrum = captureSpectrum(analyserRef.current);
    return identifySpeaker(spectrum, profiles, threshold) as SpeakerResult | null;
  }, [profiles, threshold]);

  const clearProfiles = useCallback(() => setProfiles([]), []);

  // リアルタイム話者検出のポーリング開始/停止
  const startSpeakerPolling = useCallback(() => {
    if (pollTimerRef.current) return;
    pollTimerRef.current = setInterval(() => {
      if (!analyserRef.current || profilesRef.current.length === 0) {
        setActiveSpeakerId(null);
        return;
      }
      const spectrum = captureSpectrum(analyserRef.current);
      const result = identifySpeaker(spectrum, profilesRef.current, SPEAKING_THRESHOLD);
      setActiveSpeakerId(result ? result.playerId : null);
    }, POLL_INTERVAL_MS);
  }, []);

  const stopSpeakerPolling = useCallback(() => {
    if (pollTimerRef.current) {
      clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    setActiveSpeakerId(null);
  }, []);

  useEffect(() => {
    return () => {
      if (pollTimerRef.current) clearInterval(pollTimerRef.current);
      streamRef.current?.getTracks().forEach((t) => t.stop());
      audioContextRef.current?.close();
    };
  }, []);

  return {
    profiles,
    isRegistering,
    activeSpeakerId,
    registerProfile,
    identify,
    clearProfiles,
    startSpeakerPolling,
    stopSpeakerPolling,
    hasProfiles: profiles.length > 0,
  };
}
