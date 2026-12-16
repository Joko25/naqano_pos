const STORAGE_BEST_KEY = "naqano_barista_rush_best_v1";

const INGREDIENTS = {
  espresso: { label: "Espresso", emoji: "☕", color: "#4A2C1D" },
  milk: { label: "Susu", emoji: "🥛", color: "#F6EFE4" },
  ice: { label: "Es Batu", emoji: "🧊", color: "#CBEFFF" },
  matcha: { label: "Matcha", emoji: "🍵", color: "#65A34E" },
  aren: { label: "Gula Aren", emoji: "🍯", color: "#B5651D" },
};

const RECIPES = [
  {
    id: "espresso",
    name: "Espresso Shot",
    ingredients: ["espresso"],
    points: 80,
    minShift: 1,
  },
  {
    id: "iced-americano",
    name: "Iced Americano",
    ingredients: ["espresso", "ice"],
    points: 100,
    minShift: 1,
  },
  {
    id: "hot-latte",
    name: "Artisan Latte",
    ingredients: ["espresso", "milk"],
    points: 110,
    minShift: 1,
  },
  {
    id: "kopi-susu",
    name: "Es Kopi Susu",
    ingredients: ["espresso", "milk", "ice"],
    points: 140,
    minShift: 1,
  },
  {
    id: "kopi-aren",
    name: "Kopi Susu Aren",
    ingredients: ["espresso", "milk", "aren"],
    points: 160,
    minShift: 2,
  },
  {
    id: "iced-matcha",
    name: "Iced Matcha Latte",
    ingredients: ["matcha", "milk", "ice"],
    points: 160,
    minShift: 2,
  },
];

const CUSTOMER_AVATARS = ["👩‍💻", "🧑‍🎨", "👨‍💼", "👩‍🎓", "🧑‍🎤", "🧕", "🧔", "👩‍🍳"];

// Lightweight Web Audio API sound effects (no external audio files needed)
class SoundFX {
  constructor() {
    this.ctx = null;
    this.muted = false;
    this.bgm = new Audio("assets/bgm-lofi.m4a");
    this.bgm.loop = true;
    this.bgm.volume = 0.28;
  }

  startBgm() {
    if (this.muted) return;
    this.bgm.playbackRate = 1.0;
    this.bgm.play().catch(() => {});
  }

  setBgmSpeed(rate) {
    this.bgm.playbackRate = rate;
  }

  stopBgm() {
    this.bgm.pause();
    this.bgm.currentTime = 0;
  }

  setMuted(isMuted) {
    this.muted = isMuted;
    if (isMuted) {
      this.bgm.pause();
    } else if (state.running) {
      this.bgm.play().catch(() => {});
    }
  }

  ensure() {
    if (this.muted) return null;
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx) this.ctx = new AudioCtx();
    }
    if (this.ctx && this.ctx.state === "suspended") {
      this.ctx.resume();
    }
    return this.ctx;
  }

  tone(freq, dur, type = "sine", vol = 0.14, delay = 0) {
    const ctx = this.ensure();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    gain.gain.setValueAtTime(vol, now);
    gain.gain.exponentialRampToValueAtTime(0.001, now + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur);
  }

  pour(stepIndex) {
    this.tone(360 + stepIndex * 90, 0.11, "triangle", 0.14);
  }

  clear() {
    this.tone(240, 0.09, "sine", 0.1);
    this.tone(180, 0.1, "sine", 0.08, 0.06);
  }

  serve(combo) {
    const boost = Math.min(combo, 6) * 35;
    this.tone(523 + boost, 0.12, "triangle", 0.16, 0);
    this.tone(659 + boost, 0.14, "triangle", 0.16, 0.08);
    this.tone(784 + boost, 0.18, "sine", 0.14, 0.16);
  }

  error() {
    this.tone(200, 0.14, "sawtooth", 0.1, 0);
    this.tone(155, 0.18, "sawtooth", 0.1, 0.1);
  }

  finish() {
    [523, 659, 784, 1046].forEach((f, i) => {
      this.tone(f, 0.2, "triangle", 0.16, i * 0.1);
    });
  }
}

const sfx = new SoundFX();

// DOM elements
const els = {
  scoreValue: document.getElementById("scoreValue"),
  comboValue: document.getElementById("comboValue"),
  comboPill: document.getElementById("comboPill"),
  timerValue: document.getElementById("timerValue"),
  timerPill: document.getElementById("timerPill"),
  muteBtn: document.getElementById("muteBtn"),
  levelBadge: document.getElementById("levelBadge"),
  customersGrid: document.getElementById("customersGrid"),
  hostAvatar: document.getElementById("hostAvatar"),
  hostSpeech: document.getElementById("hostSpeech"),
  cupVisual: document.getElementById("cupVisual"),
  cupLayers: document.getElementById("cupLayers"),
  cupIceWrap: document.getElementById("cupIceWrap"),
  cupName: document.getElementById("cupName"),
  cupTags: document.getElementById("cupTags"),
  ingredientsGrid: document.getElementById("ingredientsGrid"),
  clearBtn: document.getElementById("clearBtn"),
  serveBtn: document.getElementById("serveBtn"),
  recipeChips: document.getElementById("recipeChips"),
  bestScoreFooter: document.getElementById("bestScoreFooter"),
  fxLayer: document.getElementById("fxLayer"),
  overlayModal: document.getElementById("overlayModal"),
  startCard: document.getElementById("startCard"),
  gameOverCard: document.getElementById("gameOverCard"),
  startBtn: document.getElementById("startBtn"),
  restartBtn: document.getElementById("restartBtn"),
  startBestScore: document.getElementById("startBestScore"),
  rankBadge: document.getElementById("rankBadge"),
  gameOverMsg: document.getElementById("gameOverMsg"),
  finalScore: document.getElementById("finalScore"),
  finalCups: document.getElementById("finalCups"),
  finalCombo: document.getElementById("finalCombo"),
  finalBest: document.getElementById("finalBest"),
};

// Game state
const state = {
  running: false,
  score: 0,
  bestScore: Number(localStorage.getItem(STORAGE_BEST_KEY) || "0"),
  combo: 1,
  bestCombo: 1,
  cupsServed: 0,
  timeLeft: 60,
  shift: 1,
  cup: [],
  slots: [null, null, null],
  lastTick: 0,
  spawnCooldown: 0,
  rafId: null,
};

function keyOf(list) {
  return [...list].sort().join("+");
}

function findMatchingRecipe(ingList) {
  const k = keyOf(ingList);
  return RECIPES.find((r) => keyOf(r.ingredients) === k) || null;
}

function setHost(message, mood = "explain") {
  els.hostSpeech.innerHTML = message;
  const imgMap = {
    explain: "assets/barista-explain.jpg",
    happy: "assets/barista-coffee.jpg",
    sip: "assets/barista-sipping.jpg",
  };
  els.hostAvatar.src = imgMap[mood] || imgMap.explain;
}

function haptic(pattern) {
  try {
    if (navigator.vibrate) navigator.vibrate(pattern);
  } catch {
    // ignore
  }
}

function triggerCupSquish() {
  if (!els.cupVisual) return;
  els.cupVisual.classList.remove("squish");
  void els.cupVisual.offsetWidth;
  els.cupVisual.classList.add("squish");
}

function triggerHostJoy() {
  const wrap = els.hostAvatar?.parentElement;
  if (!wrap) return;
  wrap.classList.remove("bounce-joy");
  void wrap.offsetWidth;
  wrap.classList.add("bounce-joy");
}

function triggerScreenShake() {
  const shell = document.querySelector(".app-shell");
  if (!shell) return;
  shell.classList.remove("screen-shake");
  void shell.offsetWidth;
  shell.classList.add("screen-shake");
}

function flyIngredientToCup(ing, sourceEl) {
  if (!sourceEl || !els.cupVisual) return;
  const from = sourceEl.getBoundingClientRect();
  const to = els.cupVisual.getBoundingClientRect();

  const el = document.createElement("div");
  el.className = "fly-emoji";
  el.textContent = INGREDIENTS[ing].emoji;
  el.style.left = `${from.left + from.width / 2}px`;
  el.style.top = `${from.top + from.height / 2}px`;
  els.fxLayer.appendChild(el);

  requestAnimationFrame(() => {
    el.style.left = `${to.left + to.width / 2}px`;
    el.style.top = `${to.top + to.height / 2}px`;
    el.style.transform = "translate(-50%, -50%) scale(0.45) rotate(24deg)";
    el.style.opacity = "0.2";
  });

  setTimeout(() => el.remove(), 340);
}

function spawnConfettiBurst(targetEl) {
  const rect = targetEl
    ? targetEl.getBoundingClientRect()
    : { left: window.innerWidth / 2, top: window.innerHeight / 3, width: 0, height: 0 };
  const cx = rect.left + rect.width / 2;
  const cy = rect.top + rect.height / 2;
  const icons = ["✨", "⭐", "☕", "💚", "🎉", "✨"];

  icons.forEach((sym, i) => {
    const p = document.createElement("div");
    p.className = "confetti-particle";
    p.textContent = sym;
    const angle = (i / icons.length) * Math.PI * 2 + Math.random() * 0.5;
    const dist = 48 + Math.random() * 44;
    p.style.left = `${cx}px`;
    p.style.top = `${cy}px`;
    p.style.setProperty("--dx", `${Math.cos(angle) * dist}px`);
    p.style.setProperty("--dy", `${Math.sin(angle) * dist - 22}px`);
    p.style.setProperty("--rot", `${(Math.random() - 0.5) * 160}deg`);
    els.fxLayer.appendChild(p);
    setTimeout(() => p.remove(), 750);
  });
}

function showComboBanner(combo) {
  if (combo < 2) return;
  const div = document.createElement("div");
  div.className = "combo-banner";
  div.textContent = `COMBO x${combo}! 🔥`;
  els.fxLayer.appendChild(div);
  setTimeout(() => div.remove(), 920);
}

function spawnFloatText(text, targetEl, isBad = false) {
  const rect = targetEl
    ? targetEl.getBoundingClientRect()
    : { left: window.innerWidth / 2, top: window.innerHeight / 2, width: 0 };
  const div = document.createElement("div");
  div.className = `float-score${isBad ? " bad" : ""}`;
  div.textContent = text;
  div.style.left = `${rect.left + rect.width / 2}px`;
  div.style.top = `${rect.top + 20}px`;
  els.fxLayer.appendChild(div);
  setTimeout(() => div.remove(), 880);
}

function renderRecipeChips() {
  els.recipeChips.innerHTML = RECIPES.map((r) => {
    const icons = r.ingredients.map((i) => INGREDIENTS[i].emoji).join("+");
    return `<span class="recipe-chip">${r.name}: ${icons}</span>`;
  }).join("");
}

function updateBestDisplays() {
  els.bestScoreFooter.textContent = state.bestScore;
  els.startBestScore.textContent = state.bestScore;
}

function updateHud() {
  els.scoreValue.textContent = state.score;
  els.comboValue.textContent = `x${state.combo}`;
  els.comboPill.classList.toggle("hot", state.combo >= 3);
  els.timerValue.textContent = `${Math.ceil(state.timeLeft)}s`;
  els.timerPill.classList.toggle("urgent", state.timeLeft <= 10 && state.running);

  const shiftLabels = {
    1: "SHIFT 1 • SANTAI",
    2: "SHIFT 2 • RAMAI",
    3: "SHIFT 3 • RUSH HOUR 🔥",
  };
  els.levelBadge.textContent = shiftLabels[state.shift];
}

function renderCup() {
  const matched = findMatchingRecipe(state.cup);
  els.cupLayers.innerHTML = "";
  els.cupIceWrap.innerHTML = "";

  const liquidItems = state.cup.filter((i) => i !== "ice");
  liquidItems.forEach((ing) => {
    const layer = document.createElement("div");
    layer.className = "cup-layer";
    layer.style.backgroundColor = INGREDIENTS[ing].color;
    els.cupLayers.appendChild(layer);
  });

  if (state.cup.includes("ice")) {
    for (let i = 0; i < 3; i++) {
      const cube = document.createElement("div");
      cube.className = "ice-cube";
      els.cupIceWrap.appendChild(cube);
    }
  }

  if (state.cup.length === 0) {
    els.cupName.textContent = "Cangkir Kosong";
    els.cupTags.innerHTML =
      '<span class="empty-hint">Pilih bahan di sebelah →</span>';
  } else {
    els.cupName.textContent = matched ? `✨ ${matched.name}` : "Racikan Custom...";
    els.cupTags.innerHTML = state.cup
      .map(
        (ing) =>
          `<span class="mini-ing">${INGREDIENTS[ing].emoji} ${INGREDIENTS[ing].label}</span>`
      )
      .join("");
  }

  renderCustomers();
}

function renderCustomers() {
  const cupKey = keyOf(state.cup);
  els.customersGrid.innerHTML = state.slots
    .map((cust, idx) => {
      if (!cust) {
        return `<div class="customer-card empty" data-slot="${idx}">
          <span class="slot-key">${idx + 1}</span>
          <span>Menunggu pelanggan...</span>
        </div>`;
      }

      const pct = Math.max(0, Math.min(100, (cust.patience / cust.maxPatience) * 100));
      const barColor =
        pct > 55 ? "#10b981" : pct > 25 ? "#f59e0b" : "#e05a3f";
      const isMatch = state.cup.length > 0 && keyOf(cust.recipe.ingredients) === cupKey;

      const ingPills = cust.recipe.ingredients
        .map(
          (i) =>
            `<span class="mini-ing">${INGREDIENTS[i].emoji} ${INGREDIENTS[i].label}</span>`
        )
        .join("");

      return `<div class="customer-card${isMatch ? " match-ready" : ""}${cust.justSpawned ? " enter-pop" : ""}" data-slot="${idx}">
        <span class="slot-key">${idx + 1}</span>
        ${isMatch ? '<span class="match-tap-pill">TAP!</span>' : ""}
        <div class="customer-avatar">${cust.avatar}</div>
        <div class="order-name">${cust.recipe.name}</div>
        <div class="order-ingredients">${ingPills}</div>
        <div class="patience-track">
          <div class="patience-fill" style="width:${pct}%; background:${barColor};"></div>
        </div>
      </div>`;
    })
    .join("");
}

function spawnCustomer(forceSlot = -1) {
  const emptyIndices = state.slots
    .map((s, i) => (s === null ? i : -1))
    .filter((i) => i !== -1);
  if (emptyIndices.length === 0) return;

  const slotIdx =
    forceSlot >= 0 && state.slots[forceSlot] === null
      ? forceSlot
      : emptyIndices[Math.floor(Math.random() * emptyIndices.length)];

  const available = RECIPES.filter((r) => r.minShift <= state.shift);
  const recipe = available[Math.floor(Math.random() * available.length)];
  const maxPatience = state.shift === 1 ? 18 : state.shift === 2 ? 15 : 12.5;

  state.slots[slotIdx] = {
    avatar: CUSTOMER_AVATARS[Math.floor(Math.random() * CUSTOMER_AVATARS.length)],
    recipe,
    patience: maxPatience,
    maxPatience,
    justSpawned: true,
  };
  renderCustomers();
  setTimeout(() => {
    if (state.slots[slotIdx]) state.slots[slotIdx].justSpawned = false;
  }, 400);
}

function addIngredient(ing, sourceEl = null) {
  if (!state.running) return;
  if (state.cup.length >= 3) {
    sfx.error();
    haptic([35, 25, 35]);
    triggerScreenShake();
    setHost("Gelasnya sudah penuh (maks. 3 bahan)! Tap <strong>Sajikan</strong> atau <strong>Reset</strong>.", "explain");
    return;
  }
  if (state.cup.includes(ing)) {
    sfx.error();
    haptic(25);
    setHost(`${INGREDIENTS[ing].label} sudah ada di gelas! Pilih bahan lainnya ya.`, "explain");
    return;
  }
  state.cup.push(ing);
  sfx.pour(state.cup.length);
  haptic(18);
  flyIngredientToCup(ing, sourceEl || els.ingredientsGrid.querySelector(`[data-ing="${ing}"]`));
  triggerCupSquish();
  renderCup();
}

function clearCup(silent = false) {
  if (!silent && state.cup.length > 0) sfx.clear();
  state.cup = [];
  renderCup();
}

function serveToSlot(slotIdx) {
  if (!state.running) return;
  if (state.cup.length === 0) {
    sfx.error();
    setHost("Cangkir masih kosong! Pilih bahan dulu di bawah ya ☕", "explain");
    return;
  }

  const cupKey = keyOf(state.cup);
  let targetIdx = slotIdx;

  // Smart auto-match if player presses Serve button / Spacebar
  if (targetIdx === -1) {
    targetIdx = state.slots.findIndex(
      (c) => c && keyOf(c.recipe.ingredients) === cupKey
    );
  }

  if (targetIdx === -1 || !state.slots[targetIdx]) {
    sfx.error();
    haptic([40, 30, 40]);
    triggerScreenShake();
    state.combo = 1;
    updateHud();
    setHost("Ups! Racikannya belum cocok dengan pesanan pelanggan mana pun. Coba cek resepnya!", "explain");
    spawnFloatText("Salah Racikan!", els.serveBtn, true);
    clearCup(true);
    return;
  }

  const customer = state.slots[targetIdx];
  const cardEl = els.customersGrid.querySelector(`[data-slot="${targetIdx}"]`);

  if (keyOf(customer.recipe.ingredients) === cupKey) {
    const speedBonus = Math.round((customer.patience / customer.maxPatience) * 40);
    const earned = (customer.recipe.points + speedBonus) * state.combo;
    state.score += earned;
    state.cupsServed += 1;
    state.combo = Math.min(5, state.combo + 1);
    if (state.combo > state.bestCombo) state.bestCombo = state.combo;

    // Shift progression
    if (state.cupsServed >= 10) {
      state.shift = 3;
      sfx.setBgmSpeed(1.08);
    } else if (state.cupsServed >= 4) {
      state.shift = 2;
      sfx.setBgmSpeed(1.03);
    }

    sfx.serve(state.combo);
    haptic(28);
    spawnFloatText(`+${earned}`, cardEl);
    spawnConfettiBurst(cardEl);
    triggerHostJoy();
    if (state.combo >= 3) showComboBanner(state.combo);

    const cheers = [
      `Mantap! <strong>${customer.recipe.name}</strong> meluncur! (+${earned} poin)`,
      `Sempurna! Pelanggan suka banget! <strong>Combo x${state.combo}</strong> 🔥`,
      `Barista andalan NAQANO! Lanjut racik pesanan berikutnya! ☕`,
    ];
    setHost(cheers[state.cupsServed % cheers.length], state.combo >= 3 ? "sip" : "happy");

    state.slots[targetIdx] = null;
    state.spawnCooldown = Math.min(state.spawnCooldown, 0.7);
    clearCup(true);
    updateHud();
  } else {
    sfx.error();
    state.combo = 1;
    updateHud();
    if (cardEl) {
      cardEl.classList.remove("shake");
      void cardEl.offsetWidth;
      cardEl.classList.add("shake");
    }
    spawnFloatText("Salah Pesanan!", cardEl, true);
    setHost(
      `Waduh, pelanggan ini pesan <strong>${customer.recipe.name}</strong>! Yuk racik ulang.`,
      "explain"
    );
    clearCup(true);
  }
}

function endGame() {
  state.running = false;
  if (state.rafId) cancelAnimationFrame(state.rafId);
  sfx.stopBgm();
  sfx.finish();

  if (state.score > state.bestScore) {
    state.bestScore = state.score;
    localStorage.setItem(STORAGE_BEST_KEY, String(state.bestScore));
  }
  updateBestDisplays();

  let rank = "BARISTA MAGANG 🌱";
  let msg = "Lumayan banget buat pemanasan! Yuk coba lagi biar makin ngebut!";
  if (state.score >= 4000) {
    rank = "LEGENDA SEDUHAN NAQANO 👑";
    msg = "Gila keren banget! mbakRista aja sampai takjub lihat kecepatanmu!";
  } else if (state.score >= 2200) {
    rank = "HEAD BARISTA NAQANO ⭐";
    msg = "Keren! Semua pelanggan NAQANO pulang dengan senyum puas!";
  } else if (state.score >= 1100) {
    rank = "BARISTA HANDAL ☕";
    msg = "Mantap! Sedikit lagi bisa tembus gelar Head Barista NAQANO!";
  }

  els.rankBadge.textContent = rank;
  els.gameOverMsg.textContent = msg;
  els.finalScore.textContent = state.score;
  els.finalCups.textContent = state.cupsServed;
  els.finalCombo.textContent = `x${state.bestCombo}`;
  els.finalBest.textContent = state.bestScore;

  // Dynamic point-based reward voucher tiers (from URL ?tiers=CODE:PTS:DISC:TYPE,...)
  const urlTiersRaw = new URLSearchParams(window.location.search).get("tiers") || "";
  let voucherTiers = [
    { code: "BARISTA1", minPoints: 500, discount: 1000, discountType: "fixed" },
    { code: "BARISTA2", minPoints: 1000, discount: 2000, discountType: "fixed" },
    { code: "BARISTA3", minPoints: 2000, discount: 5000, discountType: "fixed" },
  ];
  if (urlTiersRaw) {
    const parsed = urlTiersRaw
      .split(",")
      .map((part) => {
        const [code, pts, disc, type] = part.split(":");
        return {
          code: (code || "").trim().toUpperCase(),
          minPoints: Number(pts || 0),
          discount: Number(disc || 0),
          discountType: type === "percent" ? "percent" : "fixed",
        };
      })
      .filter((t) => t.code && t.discount > 0)
      .sort((a, b) => a.minPoints - b.minPoints);
    if (parsed.length > 0) voucherTiers = parsed;
  }

  const formatTierDiscount = (t) =>
    t.discountType === "percent"
      ? `${t.discount}%`
      : `Rp ${t.discount.toLocaleString("id-ID")}`;

  let voucherBox = document.getElementById("voucherRewardBox");
  if (!voucherBox) {
    voucherBox = document.createElement("div");
    voucherBox.id = "voucherRewardBox";
    voucherBox.style.cssText =
      "width:100%;padding:12px;border-radius:14px;background:rgba(15,118,110,0.08);border:1.5px dashed #0f766e;font-size:13px;font-weight:700;color:#115e59;display:none;flex-direction:column;gap:8px;align-items:center;";
    els.restartBtn.parentElement.insertBefore(voucherBox, els.restartBtn);
  }

  const earnedTier = [...voucherTiers]
    .reverse()
    .find((t) => state.score >= t.minPoints && t.discount > 0);
  const nextTier = voucherTiers.find((t) => state.score < t.minPoints && t.discount > 0);

  if (earnedTier) {
    const discLabel = formatTierDiscount(earnedTier);
    voucherBox.style.display = "flex";
    voucherBox.innerHTML = `
      <div>SELAMAT! Kamu dapat Voucher Diskon ${discLabel}</div>
      <div style="font-family:'JetBrains Mono',monospace;font-size:18px;font-weight:800;letter-spacing:0.08em;color:#0f766e;">${earnedTier.code}</div>
      ${
        nextTier
          ? `<div style="font-size:11px;font-weight:600;color:#4b5563;">Capai ${nextTier.minPoints.toLocaleString("id-ID")} poin untuk voucher ${formatTierDiscount(nextTier)}</div>`
          : ""
      }
      <button type="button" id="claimVoucherBtn" style="border:none;background:#0f766e;color:#fff;padding:8px 14px;border-radius:8px;font-weight:700;font-size:12px;cursor:pointer;">
        Pakai Voucher di Pesanan
      </button>
    `;
    const btn = document.getElementById("claimVoucherBtn");
    if (btn) {
      btn.onclick = () => {
        try {
          navigator.clipboard?.writeText(earnedTier.code);
        } catch {
          // ignore
        }
        window.parent?.postMessage(
          { type: "NAQANO_VOUCHER", code: earnedTier.code, amount: earnedTier.discount },
          "*"
        );
        btn.textContent = `Kode ${earnedTier.code} Dipakai!`;
      };
    }
  } else if (nextTier) {
    voucherBox.style.display = "flex";
    voucherBox.innerHTML = `
      <div style="font-size:12px;color:#4b5563;font-weight:600;">
        Capai <strong>${nextTier.minPoints.toLocaleString("id-ID")} poin</strong> untuk dapat Voucher Diskon <strong>${formatTierDiscount(nextTier)}</strong>!
      </div>
    `;
  } else {
    voucherBox.style.display = "none";
  }

  els.startCard.classList.add("hidden");
  els.gameOverCard.classList.remove("hidden");
  els.overlayModal.classList.remove("hidden");
}

function gameLoop(now) {
  if (!state.running) return;
  const dt = Math.min(0.1, (now - state.lastTick) / 1000);
  state.lastTick = now;

  state.timeLeft -= dt;
  if (state.timeLeft <= 0) {
    state.timeLeft = 0;
    updateHud();
    endGame();
    return;
  }

  // Update customer patience
  let needsRender = false;
  state.slots.forEach((cust, idx) => {
    if (!cust) return;
    cust.patience -= dt;
    if (cust.patience <= 0) {
      state.slots[idx] = null;
      state.combo = 1;
      sfx.error();
      setHost("Yah, ada pelanggan yang keburu pergi! Tetap semangat, lanjut pesanan lain! 💪", "explain");
      needsRender = true;
    } else {
      const cardEl = els.customersGrid.querySelector(`[data-slot="${idx}"] .patience-fill`);
      if (cardEl) {
        const pct = Math.max(0, (cust.patience / cust.maxPatience) * 100);
        cardEl.style.width = `${pct}%`;
        cardEl.style.background =
          pct > 55 ? "#10b981" : pct > 25 ? "#f59e0b" : "#e05a3f";
      }
    }
  });

  // Spawn new customers
  state.spawnCooldown -= dt;
  const activeCount = state.slots.filter(Boolean).length;
  if (activeCount === 0 || (activeCount < 3 && state.spawnCooldown <= 0)) {
    spawnCustomer();
    state.spawnCooldown = state.shift === 1 ? 2.4 : state.shift === 2 ? 1.8 : 1.3;
  } else if (needsRender) {
    renderCustomers();
  }

  updateHud();
  state.rafId = requestAnimationFrame(gameLoop);
}

function startGame() {
  state.running = true;
  state.score = 0;
  state.combo = 1;
  state.bestCombo = 1;
  state.cupsServed = 0;
  state.timeLeft = 60;
  state.shift = 1;
  state.cup = [];
  state.slots = [null, null, null];
  state.spawnCooldown = 1.6;
  state.lastTick = performance.now();

  els.overlayModal.classList.add("hidden");
  sfx.startBgm();
  setHost("Shift dimulai! Racik pesanan pertama secepat mungkin ya! ☕✨", "happy");

  spawnCustomer(0);
  spawnCustomer(1);
  renderCup();
  updateHud();

  state.rafId = requestAnimationFrame(gameLoop);
}

// Event Listeners
els.ingredientsGrid.addEventListener("click", (e) => {
  const btn = e.target.closest("[data-ing]");
  if (!btn) return;
  addIngredient(btn.dataset.ing, btn);
});

els.customersGrid.addEventListener("click", (e) => {
  const card = e.target.closest("[data-slot]");
  if (!card || card.classList.contains("empty")) return;
  serveToSlot(Number(card.dataset.slot));
});

els.clearBtn.addEventListener("click", () => clearCup(false));
els.serveBtn.addEventListener("click", () => serveToSlot(-1));
els.startBtn.addEventListener("click", startGame);
els.restartBtn.addEventListener("click", startGame);

els.muteBtn.addEventListener("click", () => {
  sfx.setMuted(!sfx.muted);
  els.muteBtn.textContent = sfx.muted ? "🔇" : "🔊";
});

window.addEventListener("keydown", (e) => {
  if (!state.running) return;
  const k = e.key.toLowerCase();
  if (k === "q") addIngredient("espresso");
  else if (k === "w") addIngredient("milk");
  else if (k === "e") addIngredient("ice");
  else if (k === "a") addIngredient("matcha");
  else if (k === "s") addIngredient("aren");
  else if (k === "c") clearCup(false);
  else if (k === " ") {
    e.preventDefault();
    serveToSlot(-1);
  } else if (k === "1" || k === "2" || k === "3") {
    serveToSlot(Number(k) - 1);
  }
});

// White-label branding from URL params (?shop=NamaToko)
(function applyWhiteLabel() {
  const params = new URLSearchParams(window.location.search);
  const customShop = params.get("shop");
  if (!customShop) return;
  const titleEl = document.querySelector(".brand-title");
  if (titleEl) titleEl.textContent = `${customShop} Barista Rush`;
  const cupLogo = document.querySelector(".cup-logo-mark");
  if (cupLogo) cupLogo.textContent = customShop.slice(0, 10).toUpperCase();
})();

// Init
renderRecipeChips();
updateBestDisplays();
renderCup();
updateHud();
