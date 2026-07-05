# AGENTS.md

## Project Structure

Two independent packages (no monorepo workspace):

- `frontend/` — Angular 21 SPA, Tailwind CSS 3, Chart.js, Supabase
- `backend-ai/` — NestJS 11 API, Google Gemini AI, Supabase

## Commands

### Frontend (`frontend/`)
```bash
npm install        # install deps
npm run start      # dev server on localhost:4200
npm run build      # production build → dist/
npm run test       # unit tests (Karma/Jasmine)
```

### Backend (`backend-ai/`)
```bash
pnpm install           # install deps
pnpm run start:dev     # dev server on localhost:3000 (watch mode)
pnpm run build         # production build → dist/
pnpm run test          # Jest tests
```

### Supabase (project root)
```bash
supabase start              # start local Supabase stack (requires Docker)
supabase stop               # stop local stack
supabase migration up       # apply pending migrations
supabase db reset           # reset DB + re-apply migrations + seed
supabase gen types typescript --linked  # generate TypeScript types
```

## Environment Setup

- **Backend `.env` required** — copy from `.env.example`:
  `PORT`, `SUPABASE_URL`, `SUPABASE_SERVICE_KEY`, `GEMINI_API_KEY`, `WHATSAPP_PROVIDER`
- **Frontend `src/environments/environment.ts`** must exist:
  `supabase.url`, `supabase.anonKey`, `apiUrl`

## Architecture

```
Channels (WhatsApp, Discord, Web) → ChannelRouter → AiCoreService → Tools → Supabase
```

### Key modules (`backend-ai/src/modules/`):

| Module | Purpose |
|---|---|
| `ai-core/` | Gemini client, prompt builder, quota manager, tool executor |
| `channels/whatsapp/` | Multi-provider WhatsApp (Meta, Demo, Chatmybot) |
| `channels/webchat/` | HTTP adapter for web frontend |
| `channels/discord/` | Discord interactions adapter |
| `channels/channel-router.service.ts` | Rate limiting + routes to AI Core |
| `tools/` | Reusable tools: createExpense, getBalance, getInsights, etc. |
| `supabase/` | Centralized Supabase client |

### Tools (`modules/tools/`):

- `create-expense.tool.ts`, `create-income.tool.ts`
- `get-expenses.tool.ts`, `get-balance.tool.ts`, `get-insights.tool.ts`
- `update-budget.tool.ts`, `check-budget.tool.ts`
- `create-category.tool.ts`, `get-categories.tool.ts`
- `create-subcategory.tool.ts`, `get-subcategories.tool.ts`
- `get-sessions.tool.ts`, `save-session.tool.ts`, `delete-session.tool.ts`
- `phone-lookup.tool.ts`
- `get-debt-insights.tool.ts`, `recommend-debt-strategy.tool.ts`
- `tools.registry.ts` — maps intents → tools

### AI Flow:
1. Channel normalizes message → `ChannelMessage`
2. `ChannelRouter.route()` applies rate limit
3. `AiCoreService.processMessage()`:
   - Deterministic regex (0 AI calls) for obvious patterns
   - Unified prompt (1 AI call) for ambiguous messages
   - Quota manager fallback when Gemini rate limited
   - Executes tools (create expense, query balance, etc.)
   - Returns hardcoded response (token-efficient)
4. Channel formats response for its platform

## Supabase Schema

```
categories      — id, user_id, name, icon, color, type, exclude_from_budget
subcategories   — id, category_id, name
transactions    — id, user_id, amount, description, type, category_id, subcategory_id, source, date
budgets         — id, user_id, category_id, subcategory_id, amount, year, month
debts           — id, user_id, name, total_amount, current_balance, interest_rate, ...
phone_mappings  — phone (PK), user_id, linked_at
whatsapp_sessions — id, user_id, channel, intent, state, pending_data (jsonb)
```

All tables have RLS enabled — policies restrict to `auth.uid()`.

## WhatsApp Providers

Configure via `WHATSAPP_PROVIDER` env var:
- `meta` — Direct Meta Cloud API (graph.facebook.com)
- `chatmybot` — Chatmybot middleware (future)
- `demo` — Local mock (no API keys needed)

## Conventions

- Frontend components: `skipTests: true` by default in angular.json schematics
- Backend tsconfig: `strict: false`, `noImplicitAny: false`
- SCSS for styles, Tailwind utility classes preferred
- Components use `app` prefix
- Spanish language in UI and code comments
- Tools must be stateless — all data from Supabase
- Channels contain zero business logic — only normalize/send
- All Gemini calls go through `AiProviderService` in `ai-core/`
