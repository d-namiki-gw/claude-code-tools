/**
 * Web Audio API を使ったシンプルな声紋抽出・照合ユーティリティ。
 * 周波数ビン（FFT）の平均スペクトルをプロファイルとして保存し、
 * コサイン類似度で話者を推定する。
 * 精度は70〜80%程度（環境依存）。
 */

const SAMPLE_DURATION_MS = 4000;
const SAMPLE_INTERVAL_MS = 100;

export interface VoiceProfile {
  playerId: number;
  spectrum: Float32Array; // 正規化済み平均スペクトル
}

/** 既存の AnalyserNode から一定時間サンプリングして平均スペクトルを返す */
export async function recordVoiceProfile(
  analyser: AnalyserNode,
  durationMs = SAMPLE_DURATION_MS
): Promise<Float32Array> {
  const binCount = analyser.frequencyBinCount;
  const accum = new Float32Array(binCount);
  let sampleCount = 0;

  return new Promise((resolve) => {
    const interval = setInterval(() => {
      const data = new Float32Array(binCount);
      analyser.getFloatFrequencyData(data);
      // dBFS → linear (power) に変換して加算
      for (let i = 0; i < binCount; i++) {
        accum[i] += Math.pow(10, data[i] / 20);
      }
      sampleCount++;
    }, SAMPLE_INTERVAL_MS);

    setTimeout(() => {
      clearInterval(interval);

      if (sampleCount === 0) {
        resolve(new Float32Array(binCount));
        return;
      }
      // 平均して正規化
      const avg = accum.map((v) => v / sampleCount);
      const norm = normalize(avg);
      resolve(norm);
    }, durationMs);
  });
}

/** 現在の音声フレームのスペクトルをスナップショットとして取得 */
export function captureSpectrum(analyser: AnalyserNode): Float32Array {
  const data = new Float32Array(analyser.frequencyBinCount);
  analyser.getFloatFrequencyData(data);
  const linear = data.map((v) => Math.pow(10, v / 20));
  return normalize(linear);
}

/** コサイン類似度（0〜1）を返す */
export function cosineSimilarity(a: Float32Array, b: Float32Array): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (denom === 0) return 0;
  return dot / denom;
}

/**
 * プロファイル群から最も類似する話者を返す。
 * 最大類似度が threshold 未満の場合は null（不明）を返す。
 */
export function identifySpeaker(
  spectrum: Float32Array,
  profiles: VoiceProfile[],
  threshold = 0.85
): { playerId: number; confidence: number } | null {
  let best: { playerId: number; confidence: number } | null = null;

  for (const profile of profiles) {
    const sim = cosineSimilarity(spectrum, profile.spectrum);
    if (!best || sim > best.confidence) {
      best = { playerId: profile.playerId, confidence: sim };
    }
  }

  if (!best || best.confidence < threshold) return null;
  return best;
}

function normalize(arr: Float32Array): Float32Array {
  let max = 0;
  for (const v of arr) if (v > max) max = v;
  if (max === 0) return arr;
  return arr.map((v) => v / max);
}
