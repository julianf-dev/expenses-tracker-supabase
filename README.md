# ExpenseTracker

> AI-powered personal finance tracker with multi-channel assistants (WhatsApp, Discord, Web)

[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](https://opensource.org/licenses/MIT)

## Overview

ExpenseTracker is a full-stack web application for personal finance management, featuring an AI assistant that helps users track expenses, manage budgets, and gain financial insights through natural conversation across multiple platforms.

### Key Features

- **AI Assistant** — Register expenses and query balances using natural language
- **Multi-Channel** — Access via WhatsApp, Discord, or web chat interface
- **Dashboard** — Interactive charts with monthly/annual views
- **Budget Management** — Set goals and track compliance with visual comparisons
- **Category System** — Custom categories and subcategories with icons and colors
- **Multi-Language** — Full support for English and Spanish (i18n)
- **Responsive Design** — Works seamlessly on desktop and mobile

## Architecture

### Multi-Channel AI Agent Pattern

```
WhatsApp  │  Discord  │  WebChat (Angular)
         │           │
         ▼           ▼           ▼
     ChannelRouter (rate limiting)
                    ▼
               AiCoreService
         ┌──────────────┐    ┌──────────────────┐
         │    Gemini     │    │   ToolExecutor   │
         │   Intent      │    │                  │
         │  Classifier   │    │  createExpense   │
         └──────────────┘    │  getBalance      │
                             │  getInsights     │
                             │  updateBudget    │
                             └──────────────────┘
                    ▼
               Supabase
    transactions │ categories │ budgets │ debts
```

### Design Principles

1. **Channels are thin adapters** — WhatsApp, Discord, and WebChat contain zero business logic.
2. **Centralized AI processing** — All intelligence flows through `AiCoreService`.
3. **Stateless tools** — Each tool reads/writes directly to Supabase. No shared state between tools.
4. **Multi-turn conversations** — Stateful flows with session persistence.

## Tech Stack

| Layer | Technology | Purpose |
|-------|------------|---------|
| **Frontend** | Angular 21 | SPA framework with standalone components |
| **Styling** | Tailwind CSS 3 | Utility-first CSS framework |
| **Charts** | Chart.js 4 | Interactive financial visualizations |
| **i18n** | Transloco | Multi-language support (EN/ES) |
| **Backend** | NestJS 11 | Modular Node.js framework for AI |
| **AI** | Google Gemini | Intent classification & data extraction |
| **Database** | Supabase (PostgreSQL) | Relational database with RLS |
| **Auth** | Supabase Auth | Email/password authentication |

## Project Structure

```
expenses-tracker/
├── frontend/                          # Angular 21 SPA
│   ├── src/
│   │   ├── app/
│   │   │   ├── core/                  # Singleton services, models, layout
│   │   │   │   ├── components/layout/ # Sidebar + header shell
│   │   │   │   ├── models/            # TypeScript interfaces
│   │   │   │   └── services/          # AuthService, SupabaseStorageService
│   │   │   ├── features/              # Lazy-loaded feature modules
│   │   │   │   ├── auth/              # Login, register, forgot/reset password
│   │   │   │   ├── budget/            # Budget goals & comparisons
│   │   │   │   ├── categories/        # Category management
│   │   │   │   ├── chat/              # AI assistant chat UI
│   │   │   │   ├── dashboard/         # Charts & financial overview
│   │   │   │   ├── landing/           # Public marketing page
│   │   │   │   ├── debts/             # Debt management & projections
│   │   │   │   └── transactions/      # Expense/income forms & lists
│   │   │   └── shared/                # Reusable UI components
│   │   ├── assets/i18n/               # Translation files (en.json, es.json)
│   │   └── environments/              # Supabase config
│   └── public/                        # Static assets
│
├── backend-ai/                        # NestJS 11 AI API
│   └── src/
│       ├── modules/
│       │   ├── ai-core/               # Gemini client, prompt builder, quota
│       │   ├── channels/              # WhatsApp, Discord, WebChat adapters
│       │   ├── tools/                 # Reusable tool functions
│       │   └── supabase/              # Supabase client module
│       ├── common/                    # Guards, types, utilities
│       └── app.module.ts
│
└── supabase/                          # Supabase config
    └── migrations/                    # Database migrations (SQL)
```

## Getting Started

### Prerequisites

- Node.js 20+
- pnpm (`npm install -g pnpm`)

### Frontend Setup

```bash
cd frontend
npm install
npm run start
# → http://localhost:4200
```

### Backend Setup

```bash
cd backend-ai
pnpm install
cp .env.example .env
# Edit .env with your credentials:
#   SUPABASE_URL, SUPABASE_SERVICE_KEY, GEMINI_API_KEY
pnpm run start:dev
# → http://localhost:3000
```

### Supabase Setup

```bash
# Start local stack (requires Docker)
supabase start

# Apply migrations
supabase migration up

# Generate TypeScript types
supabase gen types typescript --linked
```

## API Endpoints

| Method | Endpoint | Auth | Description |
|--------|----------|------|-------------|
| `POST` | `/chat/message` | Supabase JWT | Send message to AI assistant |
| `GET` | `/whatsapp/webhook` | None | WhatsApp webhook verification |
| `POST` | `/whatsapp/webhook` | None | Receive WhatsApp messages |
| `POST` | `/discord/interactions` | None | Handle Discord slash commands |

## Database Schema (Supabase)

```
categories      — id, user_id, name, icon, color, type, exclude_from_budget
subcategories   — id, category_id, name
transactions    — id, user_id, amount, description, type, category_id, subcategory_id, source, date
budgets         — id, user_id, category_id, subcategory_id, amount, year, month
debts           — id, user_id, name, total_amount, current_balance, interest_rate, ...
phone_mappings  — phone (PK), user_id, linked_at
whatsapp_sessions — id, user_id, channel, intent, state, pending_data (jsonb)
```

## Development

**Frontend:**
```bash
npm run start        # Dev server on localhost:4200
npm run build        # Production build → dist/
npm run test         # Unit tests (Karma/Jasmine)
```

**Backend:**
```bash
pnpm run start:dev   # Dev server on localhost:3000 (watch mode)
pnpm run build       # Production build → dist/
pnpm run test        # Jest tests
```

### Code Conventions

- Components use `app` prefix
- SCSS for styles, Tailwind utility classes preferred
- Standalone components (no NgModules)
- Spanish language in UI and code comments
- Lazy loading for all feature routes
- Tools must be stateless — all data from Supabase

## Deployment

### Frontend

```bash
cd frontend
npm run build
# Deploy dist/ to your hosting provider (Vercel, Netlify, etc.)
```

### Backend

```bash
cd backend-ai
pnpm run build
# Deploy dist/ to any Node.js hosting (Render, Railway, Google Cloud Run, etc.)
```

## Environment Variables

### Backend (`.env`)

| Variable | Description | Required |
|----------|-------------|----------|
| `PORT` | Server port (default: 3000) | No |
| `SUPABASE_URL` | Supabase project URL | Yes |
| `SUPABASE_SERVICE_KEY` | Supabase service_role key | Yes |
| `GEMINI_API_KEY` | Google Gemini AI API key | Yes |
| `WHATSAPP_PROVIDER` | `meta`, `chatmybot`, or `demo` | No |

### Frontend (`environment.ts`)

| Variable | Description | Required |
|----------|-------------|----------|
| `supabase.url` | Supabase project URL | Yes |
| `supabase.anonKey` | Supabase anon public key | Yes |
| `apiUrl` | Backend API URL | Yes |

## Security Notes

- Supabase anon key is safe for client-side use (RLS enforces permissions)
- Service role key is server-side only — never expose to clients
- Backend verifies Supabase JWT tokens via service role
- Rate limiting: 30 requests per minute per user on AI endpoints
- RLS policies restrict data access to authenticated user's own records

## License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.
