import { useCallback, useEffect, useRef, useState } from 'react';

export interface SpeechResult {
  transcript: string;
  isFinal: boolean;
}

export interface UseSpeechRecognitionOptions {
  lang?: string;
  onResult?: (result: SpeechResult) => void;
  onError?: (error: string) => void;
}

export function useSpeechRecognition({
  lang = 'ja-JP',
  onResult,
  onError,
}: UseSpeechRecognitionOptions = {}) {
  const [isListening, setIsListening] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState('');
  const [isSupported, setIsSupported] = useState(true);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const recognitionRef = useRef<any>(null);
  const onResultRef = useRef(onResult);
  const onErrorRef = useRef(onError);

  useEffect(() => { onResultRef.current = onResult; }, [onResult]);
  useEffect(() => { onErrorRef.current = onError; }, [onError]);

  useEffect(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const SR: any =
      (window as unknown as Record<string, unknown>).SpeechRecognition ||
      (window as unknown as Record<string, unknown>).webkitSpeechRecognition;

    if (!SR) {
      setIsSupported(false);
      return;
    }

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const recognition: any = new SR();
    recognition.lang = lang;
    recognition.continuous = true;
    recognition.interimResults = true;

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    recognition.onresult = (event: any) => {
      let interim = '';
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i];
        const text = result[0].transcript;
        if (result.isFinal) {
          onResultRef.current?.({ transcript: text.trim(), isFinal: true });
          interim = '';
        } else {
          interim += text;
        }
      }
      setInterimTranscript(interim);
    };

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    recognition.onerror = (event: any) => {
      // network エラーは再起動して続行
      if (event.error !== 'no-speech') {
        onErrorRef.current?.(event.error);
      }
    };

    recognition.onend = () => {
      // isListening が true のままなら自動再起動（continuous の保険）
      if (recognitionRef.current === recognition) {
        setIsListening((prev) => {
          if (prev) {
            try { recognition.start(); } catch { /* ignore */ }
          }
          return prev;
        });
      }
    };

    recognitionRef.current = recognition;
    return () => {
      recognition.onend = null;
      recognition.onresult = null;
      recognition.onerror = null;
      try { recognition.stop(); } catch { /* ignore */ }
      recognitionRef.current = null;
    };
  }, [lang]);

  const start = useCallback(() => {
    if (!recognitionRef.current) return;
    try {
      recognitionRef.current.start();
      setIsListening(true);
      setInterimTranscript('');
    } catch { /* already started */ }
  }, []);

  const stop = useCallback(() => {
    if (!recognitionRef.current) return;
    try {
      recognitionRef.current.stop();
    } catch { /* ignore */ }
    setIsListening(false);
    setInterimTranscript('');
  }, []);

  return { isListening, interimTranscript, isSupported, start, stop };
}
