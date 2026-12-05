# NEXORA — International Super Social Network

**Slogan:** ONE WORLD. ONE PLATFORM.

NEXORA é uma plataforma social internacional full-stack construída em React, TypeScript, Express, WebSockets, WebRTC, Firebase Firestore/Auth e Gemini AI (`@google/genai`).

## Arquitetura do Sistema

- **Frontend (`src/`)**: React 19 + TypeScript + Tailwind CSS v4 (modo Escuro/Claro + multilingue PT/EN/ES/FR).
- **Backend (`server.ts` & `src/server/`)**:
  - `src/server/auth.ts`: Verificação de tokens Firebase ID (`verifyIdToken`) e gestão de sessões revogáveis.
  - `src/server/realtime.ts`: Servidor WebSocket (`/ws`) para presença online real, chat em direto, contadores de sala e sinalização WebRTC (chamadas de áudio e vídeo peer-to-peer).
  - `src/server/ai.ts`: Integração server-side com `@google/genai` (`gemini-4-hydrogen`) para assistente NEXORA AI, tradução, geração de legendas, resumo de vídeos e pesquisa inteligente.
  - `src/server/uploads.ts`: Upload real de imagens, vídeos, áudio/voz e documentos com validação estrita de MIME e proteção contra path traversal.
  - `src/server/payments.ts`: Integração Stripe Checkout preparada (exige `STRIPE_SECRET_KEY` para pagamentos reais com cartão).
- **Base de Dados & Segurança (`firebase-blueprint.json` & `firestore.rules`)**:
  - Coleções separadas para perfis públicos e PII privada (`users/{uid}/private/info`).
  - Regras validadas com `@firebase/eslint-plugin-security-rules`.

## Instalação e Execução Local

1. Instale as dependências:
   ```bash
   npm install
   ```
2. Configure as variáveis de ambiente (ver `.env.example`):
   - `GEMINI_API_KEY`: Chave da API Gemini (obrigatória para NEXORA AI).
   - `STRIPE_SECRET_KEY` e `STRIPE_WEBHOOK_SECRET`: Opcionais, necessários para ativar checkout real com cartão no Marketplace e levantamentos na Carteira.
3. Inicie o servidor full-stack (Express + WebSockets + Vite):
   ```bash
   npm run dev
   ```
4. Execute os testes e validações:
   ```bash
   npm test
   npm run lint
   npx eslint firestore.rules
   npm run build
   ```
