(function () {
  let view = "front"; // 'front' | 'admin'
  let adminPin = sessionStorage.getItem("ntut_admin_pin") || "";
  let publicState = null;
  let lastPublicJson = "";
  let adminState = null;
  let selectedDrawPlayerId = null;
  let activeWishPlayerId = null;
  let zhuyinTimer = null;

  function showToast(msg) {
    const el = document.getElementById("toast");
    el.textContent = msg;
    el.classList.remove("is-hidden");
    clearTimeout(showToast._timer);
    showToast._timer = setTimeout(() => el.classList.add("is-hidden"), 2800);
  }

  async function apiGet(url, withAdmin = false) {
    const headers = {};
    if (withAdmin && adminPin) headers["x-admin-pin"] = adminPin;
    const res = await fetch(url, { headers });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "請求失敗");
    return data;
  }

  async function apiPost(url, body = {}, withAdmin = false) {
    const headers = { "Content-Type": "application/json" };
    if (withAdmin && adminPin) headers["x-admin-pin"] = adminPin;
    const res = await fetch(url, {
      method: "POST",
      headers,
      body: JSON.stringify(body)
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || "請求失敗");
    return data;
  }

  async function refreshPublic(forceRender = false) {
    try {
      const next = await apiGet("/api/public/state");
      const nextJson = JSON.stringify(next);
      if (!forceRender && nextJson === lastPublicJson) return;
      lastPublicJson = nextJson;
      publicState = next;
      render();
    } catch (err) {
      showToast(err.message);
    }
  }

  async function refreshAdmin() {
    if (!adminPin) {
      adminState = null;
      render();
      return;
    }
    try {
      adminState = await apiGet("/api/admin/state", true);
      render();
    } catch {
      adminPin = "";
      sessionStorage.removeItem("ntut_admin_pin");
      adminState = null;
      render();
    }
  }

  function escapeHtml(str) {
    return String(str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function formatDateDisplay(val) {
    if (!val) return "未設定";
    return val.replace("T", " ");
  }

  // ==================== Rendering ====================
  function render() {
    if (!publicState) return;
    const stage = publicState.stage;

    document.getElementById("headerCount").textContent = publicState.players.length;
    const stageNames = {
      "1": "第一階段：許願填寫",
      "1.5": "過渡鎖定：等待抽選",
      "2": "第二階段：線上抽選",
      "2.5": "過渡鎖定：抽選已截止",
      "3": "第三階段：當天公布"
    };
    document.getElementById("headerStagePill").textContent = stageNames[stage] || "";

    document.getElementById("btnViewFront").classList.toggle("is-active", view === "front");
    document.getElementById("btnViewAdmin").classList.toggle("is-active", view === "admin");

    document.getElementById("frontendView").classList.toggle("is-hidden", view !== "front");
    document.getElementById("adminView").classList.toggle("is-hidden", view !== "admin");

    if (view === "front") {
      renderFrontend(stage);
    } else {
      renderAdmin();
    }
  }

  function renderFrontend(stage) {
    const bannerConfig = {
      "1": {
        tag: "STAGE 1 · 聖誕許願登記",
        title: "找到你的名字，填下想收到的聖誕禮物！",
        desc: "點擊下方屬於你的方塊，輸入禮物全名（系統立即產生注音）與提示。送出後即鎖定，其他隊員看不到你寫的內容喔！"
      },
      "1.5": {
        tag: "STAGE 1 CLOSED · 準備抽選",
        title: "第一階段已截止，禮物清單已鎖定！",
        desc: "主辦人正在確認名單，即將開放第二階段線上聖誕抽選。"
      },
      "2": {
        tag: "STAGE 2 · 聖誕線上抽選",
        title: "抽出你的交換禮物對象！",
        desc: "每人限抽 1 次，保證不抽到自己、不重複、全員皆配對。抽出後顯示注音與提示並立即鎖定！"
      },
      "2.5": {
        tag: "STAGE 2 CLOSED · 等待當天開獎",
        title: "第二階段抽選已截止，敬請期待聖誕開獎！",
        desc: "所有抽選配對已鎖定完成，請準備好你的禮物，等待當天第三階段大揭曉！"
      },
      "3": {
        tag: "STAGE 3 · 當天開獎公布",
        title: "2026北科女籃聖誕交換禮物大揭曉！",
        desc: "先看注音與提示一起猜猜看，再直接按下方按鈕一個一個公布誰抽到誰！"
      }
    };

    const info = bannerConfig[stage];
    document.getElementById("frontStageTag").textContent = info.tag;
    document.getElementById("frontStageTitle").textContent = info.title;
    document.getElementById("frontStageDesc").textContent = info.desc;
    document.getElementById("frontScheduleInfo").innerHTML =
      `<div>Stage 1 截止：<strong>${formatDateDisplay(publicState.stage1Close)}</strong></div>` +
      `<div>Stage 2 開放：<strong>${formatDateDisplay(publicState.stage2Open)}</strong></div>` +
      `<div>Stage 2 截止：<strong>${formatDateDisplay(publicState.stage2Close)}</strong></div>`;

    document.getElementById("frontStage1").classList.toggle("is-hidden", stage !== "1");
    document.getElementById("frontStageLocked").classList.toggle("is-hidden", stage !== "1.5" && stage !== "2.5");
    document.getElementById("frontStage2").classList.toggle("is-hidden", stage !== "2");
    document.getElementById("frontStage3").classList.toggle("is-hidden", stage !== "3");

    if (stage === "1") renderFrontStage1();
    if (stage === "1.5") {
      document.querySelector("#frontStageLocked h3").textContent = "第一階段許願已截止，準備進入抽選！";
      document.querySelector("#frontStageLocked p").textContent = "所有禮物清單已鎖定，請等待主辦人開放第二階段聖誕抽選。";
      document.getElementById("lockedScheduleDetail").textContent =
        `預計開放抽選時間：${formatDateDisplay(publicState.stage2Open)}`;
    }
    if (stage === "2.5") {
      document.querySelector("#frontStageLocked h3").textContent = "第二階段抽選已截止，準備當天開獎！";
      document.querySelector("#frontStageLocked p").textContent = "所有交換禮物配對已鎖定，請帶著你的禮物期待第三階段當天揭曉！";
      document.getElementById("lockedScheduleDetail").textContent =
        `第二階段截止時間：${formatDateDisplay(publicState.stage2Close)}`;
    }
    if (stage === "2") renderFrontStage2();
    if (stage === "3") renderFrontStage3();
  }

  function renderFrontStage1() {
    const players = publicState.players;
    const filledCount = players.filter((p) => p.wishLocked).length;
    document.getElementById("frontWishProgress").textContent = `${filledCount} / ${players.length}`;

    const grid = document.getElementById("frontNameGrid");
    grid.innerHTML = "";

    players.forEach((p, idx) => {
      const isLocked = Boolean(p.wishLocked);
      const btn = document.createElement("button");
      btn.className = `name-block${isLocked ? " is-filled" : ""}`;
      btn.type = "button";
      btn.innerHTML = `
        <span class="name-block__num">#${String(idx + 1).padStart(2, "0")}</span>
        <span class="name-block__name">${escapeHtml(p.name)}</span>
        <span class="name-block__status">${isLocked ? "🔒 已完成許願（已鎖定）" : "點擊填寫願望 →"}</span>
      `;
      btn.addEventListener("click", () => {
        if (isLocked) {
          showToast(`🔒 ${p.name} 已完成許願並鎖定，如需修改請洽主辦人後台解鎖！`);
          return;
        }
        openWishModal(p.id, p.name);
      });
      grid.appendChild(btn);
    });
  }

  function renderFrontStage2() {
    const players = publicState.players;
    const playerGrid = document.getElementById("drawPlayerGrid");
    playerGrid.innerHTML = "";

    players.forEach((p) => {
      const btn = document.createElement("button");
      btn.type = "button";
      const isSelected = selectedDrawPlayerId === p.id;
      const isDrawn = Boolean(p.hasDrawn);
      btn.className = `draw-player-btn${isSelected ? " is-selected" : ""}${isDrawn ? " is-drawn" : ""}`;
      btn.innerHTML = `
        <span>${escapeHtml(p.name)}</span>
        <span class="draw-player-btn__tag">${isDrawn ? "🔒 已抽選" : "尚未抽選"}</span>
      `;
      btn.addEventListener("click", () => {
        selectedDrawPlayerId = p.id;
        render();
      });
      playerGrid.appendChild(btn);
    });

    const emptyEl = document.getElementById("drawEmptyState");
    const readyEl = document.getElementById("drawReadyState");
    const resultEl = document.getElementById("drawResultState");

    const selected = players.find((p) => p.id === selectedDrawPlayerId);
    if (!selected) {
      emptyEl.classList.remove("is-hidden");
      readyEl.classList.add("is-hidden");
      resultEl.classList.add("is-hidden");
      return;
    }

    emptyEl.classList.add("is-hidden");
    if (selected.hasDrawn && selected.drawnClue) {
      readyEl.classList.add("is-hidden");
      resultEl.classList.remove("is-hidden");
      document.getElementById("drawResultPlayer").textContent = selected.name;
      document.getElementById("drawResultZhuyin").textContent =
        selected.drawnClue.zhuyin ? selected.drawnClue.zhuyin.split("").join(" ") : "—";
      document.getElementById("drawResultHint").textContent =
        selected.drawnClue.hint || "（無提示）";
    } else {
      readyEl.classList.remove("is-hidden");
      resultEl.classList.add("is-hidden");
      const remainingPool = players.filter((p) => !p.hasDrawn).length;
      document.getElementById("drawCurrentName").textContent = selected.name;
      document.getElementById("drawPoolCount").textContent = remainingPool;
    }
  }

  function renderFrontStage3() {
    const s3 = publicState.stage3;
    const orderEl = document.getElementById("frontRevealOrder");
    const statusPill = document.getElementById("frontRevealStatusPill");
    const drawerEl = document.getElementById("frontRevealDrawer");
    const wisherEl = document.getElementById("frontRevealWisher");
    const zhuyinEl = document.getElementById("frontRevealZhuyin");
    const hintEl = document.getElementById("frontRevealHint");
    const answerBox = document.getElementById("frontRevealAnswerBox");
    const giftNameEl = document.getElementById("frontRevealGiftName");
    const toggleBtn = document.getElementById("btnFrontRevealToggle");

    if (!s3 || s3.total === 0 || !s3.current) {
      orderEl.textContent = "尚無抽選紀錄";
      statusPill.textContent = "請先完成第二階段抽選";
      statusPill.classList.remove("is-revealed");
      drawerEl.textContent = "—";
      wisherEl.textContent = "—";
      zhuyinEl.textContent = "—";
      hintEl.textContent = "—";
      answerBox.classList.add("is-hidden");
      toggleBtn.textContent = "✨ 揭曉答案（人名＋禮物全名）";
    } else {
      const cur = s3.current;
      orderEl.textContent = `第 ${s3.revealIndex + 1} / ${s3.total} 組`;
      drawerEl.textContent = cur.drawerName;
      zhuyinEl.textContent = cur.zhuyin ? cur.zhuyin.split("").join(" ") : "—";
      hintEl.textContent = cur.hint || "—";

      if (cur.revealed) {
        statusPill.textContent = "🎄 已揭曉答案！";
        statusPill.classList.add("is-revealed");
        wisherEl.textContent = cur.wisherName;
        giftNameEl.textContent = cur.gift || "（未填寫）";
        answerBox.classList.remove("is-hidden");
        toggleBtn.textContent = "🙈 隱藏答案（回到猜謎）";
      } else {
        statusPill.textContent = "猜謎時間：先看看注音與提示！";
        statusPill.classList.remove("is-revealed");
        wisherEl.textContent = "？？？";
        answerBox.classList.add("is-hidden");
        toggleBtn.textContent = "✨ 揭曉答案（人名＋禮物全名）";
      }
    }

    const revealedList = (s3 && s3.revealedList) || [];
    document.getElementById("revealedCountText").textContent =
      `${revealedList.length} / ${publicState.players.length} 已揭曉`;
    const revealedGrid = document.getElementById("frontRevealedGrid");
    revealedGrid.innerHTML = "";
    revealedList.forEach((item, i) => {
      const card = document.createElement("div");
      card.className = "revealed-item";
      card.innerHTML = `
        <div class="revealed-item__top">#${i + 1} ${escapeHtml(item.drawerName)} ➔ ${escapeHtml(item.wisherName)}</div>
        <div class="revealed-item__gift">${escapeHtml(item.gift || "（未填寫）")}</div>
        <div class="revealed-item__meta">注音：${escapeHtml(item.zhuyin)} ｜ 提示：${escapeHtml(item.hint)}</div>
      `;
      revealedGrid.appendChild(card);
    });
  }

  function renderAdmin() {
    const loginCard = document.getElementById("adminLoginCard");
    const dashboard = document.getElementById("adminDashboard");
    const isAuthed = Boolean(adminPin && adminState);

    loginCard.classList.toggle("is-hidden", isAuthed);
    dashboard.classList.toggle("is-hidden", !isAuthed);
    if (!isAuthed) return;

    document.getElementById("chkAutoSchedule").checked = adminState.autoSchedule;
    document.getElementById("inputStage1Close").value = adminState.stage1Close;
    document.getElementById("inputStage2Open").value = adminState.stage2Open;
    document.getElementById("inputStage2Close").value = adminState.stage2Close || "";
    document.getElementById("selectManualStage").value = adminState.manualStage;
    document.getElementById("selectManualStage").disabled =
      adminState.autoSchedule && adminState.stage !== "3";

    document.getElementById("adminPlayerCount").textContent = adminState.players.length;
    document.getElementById("textareaBulkRoster").value = adminState.players
      .map((p) => p.name)
      .join("\n");

    const chipsEl = document.getElementById("adminRosterChips");
    chipsEl.innerHTML = "";
    adminState.players.forEach((p) => {
      const chip = document.createElement("span");
      chip.className = "roster-chip";
      chip.innerHTML = `${escapeHtml(p.name)} <button type="button" title="移除">×</button>`;
      chip.querySelector("button").addEventListener("click", async () => {
        try {
          await apiPost("/api/admin/players/remove", { playerId: p.id }, true);
          await refreshPublic();
          await refreshAdmin();
        } catch (err) {
          showToast(err.message);
        }
      });
      chipsEl.appendChild(chip);
    });

    const presenterStatus = document.getElementById("adminPresenterStatus");
    if (!adminState.revealOrder || adminState.revealOrder.length === 0) {
      presenterStatus.textContent = "目前尚無抽選紀錄（需等全員完成第二階段抽選）";
    } else {
      const curDrawer = adminState.players.find(
        (p) => p.id === adminState.revealOrder[adminState.revealIndex]
      );
      const curTarget = curDrawer
        ? adminState.players.find((p) => p.id === curDrawer.drawnTargetId)
        : null;
      presenterStatus.textContent = `目前序列：第 ${adminState.revealIndex + 1} / ${adminState.revealOrder.length} 組｜${curDrawer ? curDrawer.name : ""} → ${adminState.revealAnswerShown && curTarget ? `${curTarget.name}（${curTarget.gift}）` : "尚未揭曉（猜謎中）"}`;
    }

    const wishedCount = adminState.players.filter((p) => p.wishLocked).length;
    const drawnCount = adminState.players.filter((p) => Boolean(p.drawnTargetId)).length;
    document.getElementById("adminStatsSummary").innerHTML = `
      <span class="stat-badge">已許願鎖定：${wishedCount} / ${adminState.players.length}</span>
      <span class="stat-badge">已抽選：${drawnCount} / ${adminState.players.length}</span>
      <span class="stat-badge">已公布：${adminState.revealedIds.length} / ${adminState.players.length}</span>
    `;

    const tbody = document.getElementById("adminTableBody");
    tbody.innerHTML = "";
    adminState.players.forEach((p, idx) => {
      const target = p.drawnTargetId
        ? adminState.players.find((x) => x.id === p.drawnTargetId)
        : null;
      const isRevealed = adminState.revealedIds.includes(p.id);
      const tr = document.createElement("tr");
      tr.innerHTML = `
        <td>
          <div class="order-cell">
            <span>${idx + 1}</span>
            <button type="button" class="mini-icon-btn move-up-btn" title="往上移" ${idx === 0 ? "disabled" : ""}>▲</button>
            <button type="button" class="mini-icon-btn move-down-btn" title="往下移" ${idx === adminState.players.length - 1 ? "disabled" : ""}>▼</button>
          </div>
        </td>
        <td>
          <strong>${escapeHtml(p.name)}</strong>
          <button type="button" class="mini-icon-btn rename-btn" title="修改名字（保留許願與抽籤紀錄）">✏️</button>
        </td>
        <td>${p.gift ? escapeHtml(p.gift) : '<span class="pill-wait">未填寫</span>'}</td>
        <td><code>${p.zhuyin ? escapeHtml(p.zhuyin) : "—"}</code></td>
        <td>${p.hint ? escapeHtml(p.hint) : "—"}</td>
        <td>${
          p.wishLocked
            ? '<span class="pill-ok">🔒 已鎖定</span><button type="button" class="unlock-btn">🔓 解鎖</button>'
            : '<span class="pill-wait">未鎖定</span>'
        }</td>
        <td>${target ? `<span class="pill-ok">🔒 抽到 ${escapeHtml(target.name)}</span>` : '<span class="pill-wait">未抽選</span>'}</td>
        <td>${isRevealed ? '<span class="pill-ok">已公布</span>' : '<span class="pill-wait">未公布</span>'}</td>
      `;
      tr.querySelector(".move-up-btn").addEventListener("click", async () => {
        try {
          const res = await apiPost("/api/admin/players/move", { playerId: p.id, direction: "up" }, true);
          if (res.adminState) adminState = res.adminState;
          if (res.publicState) { publicState = res.publicState; lastPublicJson = JSON.stringify(publicState); }
          render();
        } catch (err) {
          showToast(err.message);
        }
      });
      tr.querySelector(".move-down-btn").addEventListener("click", async () => {
        try {
          const res = await apiPost("/api/admin/players/move", { playerId: p.id, direction: "down" }, true);
          if (res.adminState) adminState = res.adminState;
          if (res.publicState) { publicState = res.publicState; lastPublicJson = JSON.stringify(publicState); }
          render();
        } catch (err) {
          showToast(err.message);
        }
      });
      tr.querySelector(".rename-btn").addEventListener("click", async () => {
        const nextName = prompt("輸入新的隊員名字（不會影響已填寫的許願與抽籤）：", p.name);
        if (!nextName || nextName.trim() === p.name) return;
        try {
          const res = await apiPost("/api/admin/players/rename", { playerId: p.id, name: nextName.trim() }, true);
          if (res.adminState) adminState = res.adminState;
          if (res.publicState) { publicState = res.publicState; lastPublicJson = JSON.stringify(publicState); }
          render();
          showToast(`已改名為：${nextName.trim()}`);
        } catch (err) {
          showToast(err.message);
        }
      });
      const unlockBtn = tr.querySelector(".unlock-btn");
      if (unlockBtn) {
        unlockBtn.addEventListener("click", async () => {
          try {
            const res = await apiPost("/api/admin/players/unlock-wish", { playerId: p.id }, true);
            if (res.adminState) adminState = res.adminState;
            if (res.publicState) { publicState = res.publicState; lastPublicJson = JSON.stringify(publicState); }
            render();
            showToast(`🔓 已解鎖 ${p.name} 的許願卡片`);
          } catch (err) {
            showToast(err.message);
          }
        });
      }
      tbody.appendChild(tr);
    });
  }

  // ==================== Modal ====================
  function isHintValidChinese(hint) {
    if (!hint) return false;
    if (/[a-zA-Z]/.test(hint)) return false;
    return /[\u4e00-\u9fff]/.test(hint);
  }

  function validateHintLive() {
    const input = document.getElementById("modalHintInput");
    const errEl = document.getElementById("modalHintError");
    const val = input.value.trim();
    const hasEnglish = /[a-zA-Z]/.test(val);
    const invalid = hasEnglish || (val.length > 0 && !/[\u4e00-\u9fff]/.test(val));
    input.classList.toggle("is-invalid", invalid);
    errEl.classList.toggle("is-hidden", !invalid);
    return !invalid && val.length > 0;
  }

  function openWishModal(playerId, playerName) {
    activeWishPlayerId = playerId;
    document.getElementById("modalPlayerName").textContent = playerName;
    document.getElementById("modalGiftInput").value = "";
    document.getElementById("modalZhuyinInput").value = "";
    document.getElementById("modalHintInput").value = "";
    document.getElementById("modalHintInput").classList.remove("is-invalid");
    document.getElementById("modalHintError").classList.add("is-hidden");
    document.getElementById("wishModal").classList.remove("is-hidden");
    document.getElementById("modalGiftInput").focus();
  }

  function closeWishModal() {
    activeWishPlayerId = null;
    document.getElementById("wishModal").classList.add("is-hidden");
  }

  // ==================== Snowfall ====================
  function initSnowfall() {
    const canvas = document.getElementById("snowCanvas");
    if (!canvas) return;
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      canvas.style.display = "none";
      return;
    }
    const ctx = canvas.getContext("2d");
    let width = (canvas.width = window.innerWidth);
    let height = (canvas.height = window.innerHeight);

    const flakes = Array.from({ length: 28 }, () => ({
      x: Math.random() * width,
      y: Math.random() * height,
      r: Math.random() * 2.4 + 1.2,
      vy: Math.random() * 1.1 + 0.55,
      vx: Math.random() * 0.5 - 0.25,
      alpha: Math.random() * 0.5 + 0.28
    }));

    window.addEventListener("resize", () => {
      width = canvas.width = window.innerWidth;
      height = canvas.height = window.innerHeight;
    });

    let lastTime = 0;
    function tick(now) {
      requestAnimationFrame(tick);
      if (document.hidden || now - lastTime < 33) return; // ~30fps cap & pause when hidden
      lastTime = now;

      ctx.clearRect(0, 0, width, height);
      ctx.fillStyle = "rgba(255, 255, 255, 0.72)";
      ctx.beginPath();
      for (const f of flakes) {
        f.y += f.vy;
        f.x += f.vx;
        if (f.y > height + 6) {
          f.y = -6;
          f.x = Math.random() * width;
        }
        if (f.x > width + 6) f.x = -6;
        if (f.x < -6) f.x = width + 6;
        ctx.moveTo(f.x + f.r, f.y);
        ctx.arc(f.x, f.y, f.r, 0, Math.PI * 2);
      }
      ctx.fill();
    }
    requestAnimationFrame(tick);
  }

  // ==================== Event Bindings ====================
  document.getElementById("btnViewFront").addEventListener("click", () => {
    view = "front";
    refreshPublic(true);
  });

  document.getElementById("btnViewAdmin").addEventListener("click", () => {
    view = "admin";
    refreshAdmin();
  });

  document.getElementById("btnAdminLogin").addEventListener("click", async () => {
    const pin = document.getElementById("inputAdminPin").value.trim();
    if (!pin) return;
    try {
      await apiPost("/api/admin/login", { pin });
      adminPin = pin;
      sessionStorage.setItem("ntut_admin_pin", pin);
      document.getElementById("inputAdminPin").value = "";
      await refreshAdmin();
      showToast("🎄 歡迎進入主辦人後台！");
    } catch (err) {
      showToast(err.message);
    }
  });

  document.getElementById("modalGiftInput").addEventListener("input", (e) => {
    const val = e.target.value;
    clearTimeout(zhuyinTimer);
    zhuyinTimer = setTimeout(async () => {
      try {
        const data = await apiGet(`/api/zhuyin?text=${encodeURIComponent(val)}`);
        document.getElementById("modalZhuyinInput").value = data.zhuyin || "";
      } catch {
        // ignore transient typing error
      }
    }, 100);
  });

  document.getElementById("modalHintInput").addEventListener("input", validateHintLive);

  document.getElementById("btnCloseModal").addEventListener("click", closeWishModal);
  document.getElementById("btnCancelModal").addEventListener("click", closeWishModal);

  document.getElementById("btnSaveWish").addEventListener("click", async () => {
    if (!activeWishPlayerId) return;
    const gift = document.getElementById("modalGiftInput").value.trim();
    const zhuyin = document.getElementById("modalZhuyinInput").value.trim();
    const hint = document.getElementById("modalHintInput").value.trim();
    if (!gift) return showToast("請輸入想收到的禮物全名！");
    if (!hint) return showToast("請輸入提示（例如：生活用品）！");
    if (!isHintValidChinese(hint)) {
      validateHintLive();
      return showToast("⚠️ 提示請用中文填寫，不能包含英文喔！");
    }

    try {
      const res = await apiPost("/api/public/wish", {
        playerId: activeWishPlayerId,
        gift,
        zhuyin,
        hint
      });
      publicState = res.state;
      closeWishModal();
      render();
      showToast("🔒 已儲存並鎖定你的聖誕許願卡片！");
    } catch (err) {
      showToast(err.message);
    }
  });

  document.getElementById("btnExecuteDraw").addEventListener("click", async () => {
    if (!selectedDrawPlayerId) return;
    try {
      const res = await apiPost("/api/public/draw", { playerId: selectedDrawPlayerId });
      publicState = res.state;
      render();
      showToast("🎄 抽選完成並已鎖定！");
    } catch (err) {
      showToast(err.message);
    }
  });

  async function revealAction(endpoint) {
    try {
      const res = await apiPost(`/api/public/reveal/${endpoint}`);
      publicState = res.state;
      if (view === "admin") await refreshAdmin();
      else render();
    } catch (err) {
      showToast(err.message);
    }
  }

  document.getElementById("btnFrontRevealToggle").addEventListener("click", () => revealAction("toggle"));
  document.getElementById("btnFrontRevealNext").addEventListener("click", () => revealAction("next"));
  document.getElementById("btnFrontRevealPrev").addEventListener("click", () => revealAction("prev"));

  document.getElementById("btnRevealToggleAnswer").addEventListener("click", () => revealAction("toggle"));
  document.getElementById("btnRevealNext").addEventListener("click", () => revealAction("next"));
  document.getElementById("btnRevealPrev").addEventListener("click", () => revealAction("prev"));

  // Admin Schedule & Actions
  async function saveSchedule() {
    try {
      const res = await apiPost(
        "/api/admin/schedule",
        {
          autoSchedule: document.getElementById("chkAutoSchedule").checked,
          manualStage: document.getElementById("selectManualStage").value,
          stage1Close: document.getElementById("inputStage1Close").value,
          stage2Open: document.getElementById("inputStage2Open").value,
          stage2Close: document.getElementById("inputStage2Close").value
        },
        true
      );
      if (res.adminState) adminState = res.adminState;
      if (res.publicState) { publicState = res.publicState; lastPublicJson = JSON.stringify(publicState); }
      render();
      showToast("已更新階段設定");
    } catch (err) {
      showToast(err.message);
    }
  }

  document.getElementById("chkAutoSchedule").addEventListener("change", saveSchedule);
  document.getElementById("selectManualStage").addEventListener("change", saveSchedule);
  document.getElementById("inputStage1Close").addEventListener("change", saveSchedule);
  document.getElementById("inputStage2Open").addEventListener("change", saveSchedule);
  document.getElementById("inputStage2Close").addEventListener("change", saveSchedule);

  document.getElementById("btnChangePin").addEventListener("click", async () => {
    const newPin = document.getElementById("inputNewPin").value.trim();
    try {
      await apiPost("/api/admin/pin", { newPin }, true);
      adminPin = newPin;
      sessionStorage.setItem("ntut_admin_pin", newPin);
      document.getElementById("inputNewPin").value = "";
      showToast("後台密碼已更新！");
    } catch (err) {
      showToast(err.message);
    }
  });

  document.getElementById("btnAddPlayer").addEventListener("click", async () => {
    const input = document.getElementById("inputNewPlayer");
    const name = input.value.trim();
    if (!name) return;
    try {
      await apiPost("/api/admin/players/add", { name }, true);
      input.value = "";
      await refreshPublic();
      await refreshAdmin();
      showToast(`已新增隊員：${name}`);
    } catch (err) {
      showToast(err.message);
    }
  });

  document.getElementById("btnApplyBulkRoster").addEventListener("click", async () => {
    const names = document
      .getElementById("textareaBulkRoster")
      .value.split(/\r?\n/)
      .map((s) => s.trim())
      .filter(Boolean);
    try {
      await apiPost("/api/admin/players/bulk", { names }, true);
      await refreshPublic();
      await refreshAdmin();
      showToast(`已套用 ${names.length} 人名單`);
    } catch (err) {
      showToast(err.message);
    }
  });

  document.getElementById("btnRevealAllReset").addEventListener("click", async () => {
    try {
      await apiPost("/api/admin/reveal/reset", {}, true);
      await refreshPublic();
      await refreshAdmin();
      showToast("已重置公布進度到第 1 組");
    } catch (err) {
      showToast(err.message);
    }
  });

  document.getElementById("btnResetDraws").addEventListener("click", async () => {
    if (!confirm("確定要清空第二階段所有抽籤紀錄嗎？")) return;
    try {
      await apiPost("/api/admin/reset-draws", {}, true);
      await refreshPublic();
      await refreshAdmin();
      showToast("已重置第二階段所有抽籤紀錄");
    } catch (err) {
      showToast(err.message);
    }
  });

  initSnowfall();
  refreshPublic(true);
  // Keep multiple teammates in sync every 10 seconds when tab is visible
  setInterval(() => {
    if (!document.hidden && view === "front" && !activeWishPlayerId) {
      refreshPublic(false);
    }
  }, 10000);
})();
