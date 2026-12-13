-- 2026北科女籃聖誕交換禮物 Supabase 資料表
-- 請在 Supabase Dashboard -> SQL Editor 貼上並執行此檔案

CREATE TABLE IF NOT EXISTS public.ntut_gift_config (
  id TEXT PRIMARY KEY,
  admin_pin TEXT NOT NULL DEFAULT '2026',
  manual_stage TEXT NOT NULL DEFAULT '1',
  auto_schedule BOOLEAN NOT NULL DEFAULT FALSE,
  stage1_close TEXT NOT NULL DEFAULT '',
  stage2_open TEXT NOT NULL DEFAULT '',
  stage2_close TEXT NOT NULL DEFAULT '',
  reveal_order JSONB NOT NULL DEFAULT '[]'::jsonb,
  reveal_index INTEGER NOT NULL DEFAULT 0,
  reveal_answer_shown BOOLEAN NOT NULL DEFAULT FALSE,
  revealed_ids JSONB NOT NULL DEFAULT '[]'::jsonb,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.ntut_gift_players (
  id TEXT PRIMARY KEY,
  sort_order INTEGER NOT NULL,
  name TEXT NOT NULL,
  gift TEXT NOT NULL DEFAULT '',
  zhuyin TEXT NOT NULL DEFAULT '',
  hint TEXT NOT NULL DEFAULT '',
  wish_locked BOOLEAN NOT NULL DEFAULT FALSE,
  drawn_target_id TEXT NULL,
  drawn_at TIMESTAMPTZ NULL
);

-- 開啟 RLS 保護：禁止前端直接使用公開金鑰偷看禮物或竄改抽籤，僅允許後端 Secret Key 存取
ALTER TABLE public.ntut_gift_config ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ntut_gift_players ENABLE ROW LEVEL SECURITY;
