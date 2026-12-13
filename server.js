require("dotenv").config();
const express = require("express");
const path = require("path");
const { loadDb, saveDb } = require("./db");
const { toZhuyinInitials } = require("./zhuyinServer");

const app = express();
const PORT = process.env.PORT || 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, "public")));

let db = null;

function getEffectiveStage(data) {
  if (!data.autoSchedule) return data.manualStage;
  if (data.manualStage === "3") return "3";
  const now = Date.now();
  const t1Close = Date.parse(data.stage1Close);
  const t2Open = Date.parse(data.stage2Open);
  const t2Close = Date.parse(data.stage2Close);
  if (!Number.isNaN(t2Close) && now >= t2Close) return "2.5";
  if (!Number.isNaN(t2Open) && now >= t2Open) return "2";
  if (!Number.isNaN(t1Close) && now >= t1Close) return "1.5";
  return "1";
}

// ==================== Derangement Matching ====================
function canCompleteDerangement(remainingDrawers, remainingTargets) {
  if (remainingDrawers.length !== remainingTargets.length) return false;
  if (remainingDrawers.length === 0) return true;

  const matchTargetToDrawer = new Map();

  function dfs(drawerId, visitedTargets) {
    for (const targetId of remainingTargets) {
      if (targetId === drawerId || visitedTargets.has(targetId)) continue;
      visitedTargets.add(targetId);
      const prevDrawer = matchTargetToDrawer.get(targetId);
      if (!prevDrawer || dfs(prevDrawer, visitedTargets)) {
        matchTargetToDrawer.set(targetId, drawerId);
        return true;
      }
    }
    return false;
  }

  for (const drawerId of remainingDrawers) {
    if (!dfs(drawerId, new Set())) return false;
  }
  return true;
}

function pickValidTargetFor(data, drawerId) {
  const drawnTargetIds = new Set(
    data.players.filter((p) => p.drawnTargetId).map((p) => p.drawnTargetId)
  );
  const remainingDrawers = data.players
    .filter((p) => !p.drawnTargetId && p.id !== drawerId)
    .map((p) => p.id);
  const availableTargets = data.players
    .filter((p) => !drawnTargetIds.has(p.id) && p.id !== drawerId)
    .map((p) => p.id);

  const validCandidates = availableTargets.filter((candidateId) => {
    const nextTargets = data.players
      .filter((p) => !drawnTargetIds.has(p.id) && p.id !== candidateId)
      .map((p) => p.id);
    return canCompleteDerangement(remainingDrawers, nextTargets);
  });

  if (validCandidates.length === 0) return null;
  const idx = Math.floor(Math.random() * validCandidates.length);
  return validCandidates[idx];
}

function ensureRevealOrder(data) {
  const drawnPlayers = data.players.filter((p) => p.drawnTargetId);
  const validIds = new Set(drawnPlayers.map((p) => p.id));
  data.revealOrder = (data.revealOrder || []).filter((id) => validIds.has(id));
  for (const p of drawnPlayers) {
    if (!data.revealOrder.includes(p.id)) {
      data.revealOrder.push(p.id);
    }
  }
  if (data.revealIndex >= data.revealOrder.length) {
    data.revealIndex = Math.max(0, data.revealOrder.length - 1);
  }
}

function buildPublicState(data) {
  const stage = getEffectiveStage(data);
  const playerMap = new Map(data.players.map((p) => [p.id, p]));

  const publicPlayers = data.players.map((p) => {
    const target = p.drawnTargetId ? playerMap.get(p.drawnTargetId) : null;
    return {
      id: p.id,
      name: p.name,
      wishLocked: Boolean(p.wishLocked),
      hasDrawn: Boolean(p.drawnTargetId),
      drawnClue: target
        ? { zhuyin: target.zhuyin, hint: target.hint }
        : null
    };
  });

  let stage3 = null;
  if (stage === "3") {
    ensureRevealOrder(data);
    const total = data.revealOrder.length;
    let current = null;
    if (total > 0) {
      const curDrawer = playerMap.get(data.revealOrder[data.revealIndex]);
      const curTarget = curDrawer ? playerMap.get(curDrawer.drawnTargetId) : null;
      current = {
        drawerName: curDrawer ? curDrawer.name : "—",
        zhuyin: curTarget ? curTarget.zhuyin : "—",
        hint: curTarget ? curTarget.hint : "—",
        revealed: Boolean(data.revealAnswerShown),
        wisherName: data.revealAnswerShown && curTarget ? curTarget.name : "？？？",
        gift: data.revealAnswerShown && curTarget ? curTarget.gift : null
      };
    }

    const revealedList = (data.revealedIds || [])
      .map((drawerId) => {
        const drawer = playerMap.get(drawerId);
        const target = drawer ? playerMap.get(drawer.drawnTargetId) : null;
        if (!drawer || !target) return null;
        return {
          drawerName: drawer.name,
          wisherName: target.name,
          gift: target.gift,
          zhuyin: target.zhuyin,
          hint: target.hint
        };
      })
      .filter(Boolean);

    stage3 = {
      total,
      revealIndex: data.revealIndex,
      revealAnswerShown: Boolean(data.revealAnswerShown),
      current,
      revealedList
    };
  }

  return {
    stage,
    autoSchedule: Boolean(data.autoSchedule),
    stage1Close: data.stage1Close,
    stage2Open: data.stage2Open,
    stage2Close: data.stage2Close || "",
    players: publicPlayers,
    stage3
  };
}

function buildAdminState(data) {
  ensureRevealOrder(data);
  return {
    stage: getEffectiveStage(data),
    manualStage: data.manualStage,
    autoSchedule: data.autoSchedule,
    stage1Close: data.stage1Close,
    stage2Open: data.stage2Open,
    stage2Close: data.stage2Close || "",
    players: data.players,
    revealOrder: data.revealOrder,
    revealIndex: data.revealIndex,
    revealAnswerShown: data.revealAnswerShown,
    revealedIds: data.revealedIds
  };
}

function requireAdmin(req, res, next) {
  const pin = req.headers["x-admin-pin"];
  if (!pin || pin !== db.adminPin) {
    return res.status(401).json({ error: "後台密碼錯誤或未登入" });
  }
  next();
}

// ==================== Public APIs ====================
app.get("/api/zhuyin", (req, res) => {
  const text = req.query.text || "";
  res.json({ zhuyin: toZhuyinInitials(text) });
});

app.get("/api/public/state", (req, res) => {
  res.json(buildPublicState(db));
});

app.post("/api/public/wish", async (req, res) => {
  try {
    const stage = getEffectiveStage(db);
    if (stage !== "1") {
      return res.status(400).json({ error: "目前非第一階段，無法填寫許願" });
    }
    const { playerId, gift, zhuyin, hint } = req.body || {};
    const player = db.players.find((p) => p.id === playerId);
    if (!player) return res.status(404).json({ error: "找不到該隊員" });
    if (player.wishLocked) {
      return res.status(409).json({ error: "此隊員已完成許願並鎖定，如需修改請洽主辦人解鎖" });
    }
    const cleanGift = String(gift || "").trim();
    const cleanHint = String(hint || "").trim();
    if (!cleanGift || !cleanHint) {
      return res.status(400).json({ error: "請填寫禮物全名與提示" });
    }
    if (/[a-zA-Z]/.test(cleanGift) || !/[\u4e00-\u9fff]/.test(cleanGift)) {
      return res.status(400).json({ error: "禮物全名請用中文填寫，不能包含英文喔！" });
    }

    player.gift = cleanGift;
    player.zhuyin = String(zhuyin || "").trim() || toZhuyinInitials(cleanGift);
    player.hint = cleanHint;
    player.wishLocked = true;
    await saveDb(db);

    res.json({ ok: true, state: buildPublicState(db) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/public/draw", async (req, res) => {
  try {
    const stage = getEffectiveStage(db);
    if (stage !== "2") {
      return res.status(400).json({ error: "目前尚未開放第二階段抽選" });
    }
    const { playerId } = req.body || {};
    const player = db.players.find((p) => p.id === playerId);
    if (!player) return res.status(404).json({ error: "找不到該隊員" });
    if (player.drawnTargetId) {
      return res.status(409).json({ error: "你已經抽過了，結果已鎖定不可再換！" });
    }

    const missing = db.players.filter((p) => !p.gift || !p.gift.trim()).length;
    if (missing > 0) {
      return res.status(400).json({ error: `尚有 ${missing} 位隊員未完成許願，請主辦人確認名單後再抽選` });
    }

    const targetId = pickValidTargetFor(db, player.id);
    if (!targetId || targetId === player.id) {
      return res.status(500).json({ error: "配對發生異常，請聯繫主辦人" });
    }

    player.drawnTargetId = targetId;
    player.drawnAt = new Date().toISOString();
    ensureRevealOrder(db);
    await saveDb(db);

    res.json({ ok: true, state: buildPublicState(db) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/public/reveal/toggle", async (req, res) => {
  try {
    if (getEffectiveStage(db) !== "3") return res.status(400).json({ error: "目前非第三階段" });
    ensureRevealOrder(db);
    if (db.revealOrder.length === 0) return res.status(400).json({ error: "尚無抽選紀錄可公布" });

    db.revealAnswerShown = !db.revealAnswerShown;
    if (db.revealAnswerShown) {
      const curId = db.revealOrder[db.revealIndex];
      if (!db.revealedIds.includes(curId)) db.revealedIds.push(curId);
    }
    await saveDb(db);
    res.json({ ok: true, state: buildPublicState(db) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/public/reveal/next", async (req, res) => {
  try {
    if (getEffectiveStage(db) !== "3") return res.status(400).json({ error: "目前非第三階段" });
    ensureRevealOrder(db);
    if (db.revealIndex < db.revealOrder.length - 1) {
      db.revealIndex += 1;
      const nextId = db.revealOrder[db.revealIndex];
      db.revealAnswerShown = db.revealedIds.includes(nextId);
      await saveDb(db);
    }
    res.json({ ok: true, state: buildPublicState(db) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/public/reveal/prev", async (req, res) => {
  try {
    if (getEffectiveStage(db) !== "3") return res.status(400).json({ error: "目前非第三階段" });
    ensureRevealOrder(db);
    if (db.revealIndex > 0) {
      db.revealIndex -= 1;
      const prevId = db.revealOrder[db.revealIndex];
      db.revealAnswerShown = db.revealedIds.includes(prevId);
      await saveDb(db);
    }
    res.json({ ok: true, state: buildPublicState(db) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ==================== Admin APIs ====================
app.post("/api/admin/login", (req, res) => {
  const { pin } = req.body || {};
  if (pin !== db.adminPin) return res.status(401).json({ error: "密碼錯誤" });
  res.json({ ok: true });
});

app.get("/api/admin/state", requireAdmin, (req, res) => {
  res.json(buildAdminState(db));
});

app.post("/api/admin/schedule", requireAdmin, async (req, res) => {
  try {
    const { autoSchedule, manualStage, stage1Close, stage2Open, stage2Close } = req.body || {};
    if (typeof autoSchedule === "boolean") db.autoSchedule = autoSchedule;
    if (["1", "1.5", "2", "2.5", "3"].includes(manualStage)) db.manualStage = manualStage;
    if (typeof stage1Close === "string") db.stage1Close = stage1Close;
    if (typeof stage2Open === "string") db.stage2Open = stage2Open;
    if (typeof stage2Close === "string") db.stage2Close = stage2Close;
    if (db.manualStage === "3") ensureRevealOrder(db);
    await saveDb(db);
    res.json({ ok: true, adminState: buildAdminState(db), publicState: buildPublicState(db) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/admin/pin", requireAdmin, async (req, res) => {
  try {
    const clean = String((req.body && req.body.newPin) || "").trim();
    if (clean.length < 4) return res.status(400).json({ error: "新密碼至少需 4 碼" });
    db.adminPin = clean;
    await saveDb(db);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

function clearAllDraws(data) {
  data.players.forEach((p) => {
    p.drawnTargetId = null;
    p.drawnAt = null;
  });
  data.revealOrder = [];
  data.revealIndex = 0;
  data.revealAnswerShown = false;
  data.revealedIds = [];
}

app.post("/api/admin/players/add", requireAdmin, async (req, res) => {
  try {
    const name = String((req.body && req.body.name) || "").trim();
    if (!name) return res.status(400).json({ error: "請輸入隊員名字" });
    db.players.push({
      id: `p_${Date.now()}`,
      name,
      gift: "",
      zhuyin: "",
      hint: "",
      wishLocked: false,
      drawnTargetId: null,
      drawnAt: null
    });
    clearAllDraws(db);
    await saveDb(db);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/admin/players/remove", requireAdmin, async (req, res) => {
  try {
    const { playerId } = req.body || {};
    if (db.players.length <= 2) return res.status(400).json({ error: "至少需保留 2 位隊員" });
    db.players = db.players.filter((p) => p.id !== playerId);
    clearAllDraws(db);
    await saveDb(db);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/admin/players/bulk", requireAdmin, async (req, res) => {
  try {
    const names = Array.isArray(req.body && req.body.names)
      ? req.body.names.map((s) => String(s).trim()).filter(Boolean)
      : [];
    if (names.length < 2) return res.status(400).json({ error: "請至少輸入 2 位隊員名單" });
    db.players = names.map((name, idx) => ({
      id: `p_${Date.now()}_${idx}`,
      name,
      gift: "",
      zhuyin: "",
      hint: "",
      wishLocked: false,
      drawnTargetId: null,
      drawnAt: null
    }));
    clearAllDraws(db);
    await saveDb(db);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/admin/players/unlock-wish", requireAdmin, async (req, res) => {
  try {
    const { playerId } = req.body || {};
    const player = db.players.find((p) => p.id === playerId);
    if (!player) return res.status(404).json({ error: "找不到該隊員" });
    player.wishLocked = false;
    await saveDb(db);
    res.json({ ok: true, adminState: buildAdminState(db), publicState: buildPublicState(db) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/admin/players/move", requireAdmin, async (req, res) => {
  try {
    const { playerId, direction } = req.body || {};
    const idx = db.players.findIndex((p) => p.id === playerId);
    if (idx === -1) return res.status(404).json({ error: "找不到該隊員" });

    const targetIdx = direction === "up" ? idx - 1 : direction === "down" ? idx + 1 : -1;
    if (targetIdx < 0 || targetIdx >= db.players.length) {
      return res.json({ ok: true, adminState: buildAdminState(db), publicState: buildPublicState(db) });
    }

    const temp = db.players[idx];
    db.players[idx] = db.players[targetIdx];
    db.players[targetIdx] = temp;
    await saveDb(db);
    res.json({ ok: true, adminState: buildAdminState(db), publicState: buildPublicState(db) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/admin/players/rename", requireAdmin, async (req, res) => {
  try {
    const { playerId, name } = req.body || {};
    const clean = String(name || "").trim();
    if (!clean) return res.status(400).json({ error: "名字不能為空" });
    const player = db.players.find((p) => p.id === playerId);
    if (!player) return res.status(404).json({ error: "找不到該隊員" });
    player.name = clean;
    await saveDb(db);
    res.json({ ok: true, adminState: buildAdminState(db), publicState: buildPublicState(db) });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/admin/reveal/reset", requireAdmin, async (req, res) => {
  try {
    db.revealIndex = 0;
    db.revealAnswerShown = false;
    db.revealedIds = [];
    await saveDb(db);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post("/api/admin/reset-draws", requireAdmin, async (req, res) => {
  try {
    clearAllDraws(db);
    await saveDb(db);
    res.json({ ok: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

async function start() {
  db = await loadDb();
  app.listen(PORT, () => {
    const storageMode = process.env.SUPABASE_URL ? "Supabase 雲端資料庫" : "本機 JSON";
    console.log(`🎄 2026北科女籃聖誕交換禮物網站已啟動（${storageMode}）：http://localhost:${PORT}`);
  });
}

start().catch((err) => {
  console.error("❌ 啟動失敗：", err.message);
  process.exit(1);
});
