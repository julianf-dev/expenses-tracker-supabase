-- Create tables for expenses-tracker
-- Migration: initial schema

-- Categories
create table if not exists categories (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  icon text default 'label',
  color text default '#6b7280',
  type text check (type in ('income', 'expense')),
  exclude_from_budget boolean default false,
  created_at timestamptz default now()
);

-- Subcategories
create table if not exists subcategories (
  id uuid primary key default gen_random_uuid(),
  category_id uuid not null references categories(id) on delete cascade,
  name text not null,
  created_at timestamptz default now()
);

-- Transactions
create table if not exists transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  amount numeric not null check (amount > 0),
  description text,
  type text not null check (type in ('income', 'expense')),
  category_id uuid references categories(id) on delete set null,
  subcategory_id uuid references subcategories(id) on delete set null,
  source text,
  date timestamptz not null default now(),
  created_at timestamptz default now()
);

-- Budgets
create table if not exists budgets (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  category_id uuid references categories(id) on delete cascade,
  subcategory_id uuid references subcategories(id) on delete set null,
  amount numeric not null check (amount > 0),
  year int,
  month int,
  created_at timestamptz default now(),
  constraint unique_budget_per_month unique (user_id, category_id, subcategory_id, year, month)
);

-- Debts
create table if not exists debts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  total_amount numeric not null check (total_amount > 0),
  current_balance numeric not null check (current_balance >= 0),
  interest_rate numeric default 0,
  minimum_payment numeric default 0,
  suggested_payment numeric default 0,
  priority int default 0,
  created_at timestamptz default now(),
  updated_at timestamptz default now()
);

-- Phone mappings (WhatsApp)
create table if not exists phone_mappings (
  phone text primary key,
  user_id uuid not null unique references auth.users(id) on delete cascade,
  linked_at timestamptz default now()
);

-- WhatsApp sessions
create table if not exists whatsapp_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  channel text not null default 'whatsapp',
  intent text,
  state text,
  pending_data jsonb default '{}',
  query_details jsonb default '{}',
  last_update timestamptz default now()
);

-- Indexes
create index if not exists idx_transactions_user_date on transactions(user_id, date desc);
create index if not exists idx_transactions_category on transactions(user_id, category_id);
create index if not exists idx_categories_user on categories(user_id);
create index if not exists idx_subcategories_category on subcategories(category_id);
create index if not exists idx_budgets_user on budgets(user_id);
create index if not exists idx_debts_user_priority on debts(user_id, priority);
create index if not exists idx_phone_mappings_user on phone_mappings(user_id);
create index if not exists idx_whatsapp_sessions_user on whatsapp_sessions(user_id, channel);

-- Row Level Security
alter table categories enable row level security;
alter table subcategories enable row level security;
alter table transactions enable row level security;
alter table budgets enable row level security;
alter table debts enable row level security;
alter table phone_mappings enable row level security;
alter table whatsapp_sessions enable row level security;

-- RLS policies: users can only see their own data
create policy "Users can manage own categories"
  on categories for all using (user_id = auth.uid());

create policy "Users can manage own subcategories"
  on subcategories for all using (
    category_id in (
      select id from categories where user_id = auth.uid()
    )
  );

create policy "Users can manage own transactions"
  on transactions for all using (user_id = auth.uid());

create policy "Users can manage own budgets"
  on budgets for all using (user_id = auth.uid());

create policy "Users can manage own debts"
  on debts for all using (user_id = auth.uid());

create policy "Users can manage own phone mappings"
  on phone_mappings for all using (user_id = auth.uid());

create policy "Users can manage own whatsapp sessions"
  on whatsapp_sessions for all using (user_id = auth.uid());
