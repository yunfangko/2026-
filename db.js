const fs = require("fs");
const path = require("path");
const { createClient } = require("@supabase/supabase-js");

const DATA_DIR = path.join(__dirname, "data");
const DB_FILE = path.join(DATA_DIR, "db.json");

const DEFAULT_PLAYERS_20 = [
  "1號 小宇", "2號 佩琪", "3號 怡君", "4號 佳穎", "5號 思妤",
  "6號 雅婷", "7號 郁庭", "8號 詩涵", "9號 芷若", "10號 昱均",
  "11號 欣怡", "12號 冠妤", "13號 婉婷", "14號 子晴", "15號 采潔",
  "16號 芸熙", "17號 孟潔", "18號 家瑜", "19號 沛慈", "20號 敏華"
];

function toLocalInputValue(date) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function createInitialDb() {
  const now = new Date();
  const s1Close = new Date(now.getTime() + 3 * 24 * 60 * 60 * 1000);
  const s2Open = new Date(now.getTime() + 4 * 24 * 60 * 60 * 1000);
  const s2Close = new Date(now.getTime() + 6 * 24 * 60 * 60 * 1000);

  return {
    adminPin: process.env.ADMIN_PIN || "2026",
    manualStage: "1",
    autoSchedule: false,
    stage1Close: toLocalInputValue(s1Close),
    stage2Open: toLocalInputValue(s2Open),
    stage2Close: toLocalInputValue(s2Close),
    players: DEFAULT_PLAYERS_20.map((name, idx) => ({
      id: `p_${idx + 1}`,
      name,
      gift: "",
      zhuyin: "",
      hint: "",
      wishLocked: false,
      drawnTargetId: null,
      drawnAt: null
    })),
    revealOrder: [],
    revealIndex: 0,
    revealAnswerShown: false,
    revealedIds: []
  };
}

function getSupabaseClient() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SECRET_KEY;
  if (!url || !key) return null;
  return createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false }
  });
}

async function loadDb() {
  const supabase = getSupabaseClient();
  if (supabase) {
    const { data: cfg, error: cfgErr } = await supabase
      .from("ntut_gift_config")
      .select("*")
      .eq("id", "main")
      .maybeSingle();

    if (cfgErr) {
      throw new Error(`Supabase 讀取設定失敗（請確認已執行 supabase_schema.sql）：${cfgErr.message}`);
    }

    const { data: rows, error: plErr } = await supabase
      .from("ntut_gift_players")
      .select("*")
      .order("sort_order", { ascending: true });

    if (plErr) {
      throw new Error(`Supabase 讀取名單失敗：${plErr.message}`);
    }

    if (!cfg) {
      const init = createInitialDb();
      await saveDb(init);
      return init;
    }

    return {
      adminPin: cfg.admin_pin || process.env.ADMIN_PIN || "2026",
      manualStage: cfg.manual_stage || "1",
      autoSchedule: Boolean(cfg.auto_schedule),
      stage1Close: cfg.stage1_close || "",
      stage2Open: cfg.stage2_open || "",
      stage2Close: cfg.stage2_close || "",
      players: (rows || []).map((r) => ({
        id: r.id,
        name: r.name,
        gift: r.gift || "",
        zhuyin: r.zhuyin || "",
        hint: r.hint || "",
        wishLocked: Boolean(r.wish_locked),
        drawnTargetId: r.drawn_target_id || null,
        drawnAt: r.drawn_at || null
      })),
      revealOrder: Array.isArray(cfg.reveal_order) ? cfg.reveal_order : [],
      revealIndex: Number(cfg.reveal_index || 0),
      revealAnswerShown: Boolean(cfg.reveal_answer_shown),
      revealedIds: Array.isArray(cfg.revealed_ids) ? cfg.revealed_ids : []
    };
  }

  // Fallback: local JSON file
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  if (!fs.existsSync(DB_FILE)) {
    const init = createInitialDb();
    await saveDb(init);
    return init;
  }
  try {
    const parsed = JSON.parse(fs.readFileSync(DB_FILE, "utf8"));
    return parsed && Array.isArray(parsed.players) ? parsed : createInitialDb();
  } catch {
    return createInitialDb();
  }
}

async function saveDb(data) {
  const supabase = getSupabaseClient();
  if (supabase) {
    const { error: cfgErr } = await supabase.from("ntut_gift_config").upsert({
      id: "main",
      admin_pin: data.adminPin,
      manual_stage: data.manualStage,
      auto_schedule: Boolean(data.autoSchedule),
      stage1_close: data.stage1Close || "",
      stage2_open: data.stage2Open || "",
      stage2_close: data.stage2Close || "",
      reveal_order: data.revealOrder || [],
      reveal_index: data.revealIndex || 0,
      reveal_answer_shown: Boolean(data.revealAnswerShown),
      revealed_ids: data.revealedIds || [],
      updated_at: new Date().toISOString()
    });
    if (cfgErr) throw new Error(`Supabase 寫入設定失敗：${cfgErr.message}`);

    const playerRows = data.players.map((p, idx) => ({
      id: p.id,
      sort_order: idx,
      name: p.name,
      gift: p.gift || "",
      zhuyin: p.zhuyin || "",
      hint: p.hint || "",
      wish_locked: Boolean(p.wishLocked),
      drawn_target_id: p.drawnTargetId || null,
      drawn_at: p.drawnAt || null
    }));

    if (playerRows.length > 0) {
      const { error: plErr } = await supabase.from("ntut_gift_players").upsert(playerRows);
      if (plErr) throw new Error(`Supabase 寫入名單失敗：${plErr.message}`);
    }

    // Remove deleted players if any
    const { data: existingIds } = await supabase.from("ntut_gift_players").select("id");
    if (existingIds) {
      const keep = new Set(data.players.map((p) => p.id));
      const toDelete = existingIds.map((r) => r.id).filter((id) => !keep.has(id));
      if (toDelete.length > 0) {
        await supabase.from("ntut_gift_players").delete().in("id", toDelete);
      }
    }
    return;
  }

  // Fallback: local JSON file
  if (!fs.existsSync(DATA_DIR)) fs.mkdirSync(DATA_DIR, { recursive: true });
  const tmpFile = `${DB_FILE}.tmp`;
  fs.writeFileSync(tmpFile, JSON.stringify(data, null, 2), "utf8");
  fs.renameSync(tmpFile, DB_FILE);
}

module.exports = {
  loadDb,
  saveDb,
  createInitialDb
};
