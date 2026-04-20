# ================================================================
# Stage 1: React アプリのビルド
# ================================================================
FROM node:22-alpine AS builder
WORKDIR /app

COPY package*.json ./
RUN npm ci

COPY . .

# VITE_ 変数はビルド時にバンドルへ埋め込まれるため ARG で受け取る
ARG VITE_LLM_PROVIDER=gemini
ARG VITE_GEMINI_ENDPOINT=/api/llm
ARG VITE_GEMINI_MODEL=gemini-2.0-flash
ARG VITE_OLLAMA_ENDPOINT=http://localhost:11434
ARG VITE_OLLAMA_MODEL=qwen2.5:7b

ENV VITE_LLM_PROVIDER=$VITE_LLM_PROVIDER \
    VITE_GEMINI_ENDPOINT=$VITE_GEMINI_ENDPOINT \
    VITE_GEMINI_MODEL=$VITE_GEMINI_MODEL \
    VITE_OLLAMA_ENDPOINT=$VITE_OLLAMA_ENDPOINT \
    VITE_OLLAMA_MODEL=$VITE_OLLAMA_MODEL

RUN npm run build

# ================================================================
# Stage 2: プロキシサーバー（distを同梱）
# ================================================================
FROM node:22-alpine AS server
WORKDIR /app

# ビルド成果物をコピー
COPY --from=builder /app/dist ./dist

# サーバー依存パッケージだけをインストール（本番のみ）
COPY server/package*.json ./server/
RUN cd server && npm ci --omit=dev

COPY server/ ./server/

ENV NODE_ENV=production \
    PORT=3000

EXPOSE 3000

HEALTHCHECK --interval=30s --timeout=5s --start-period=10s --retries=3 \
  CMD wget -qO- http://localhost:3000/ || exit 1

CMD ["node", "server/index.mjs"]
