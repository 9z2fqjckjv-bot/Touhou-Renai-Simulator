/**
 * 『東方Project恋愛シミュレーター』フロントエンド制御 (app.js v1.2)
 * 特徴:
 *   - 『キャラステージ演出メーカー』(stage_fx.js) によるプレゼン風拡大縮小・18種モーション・ハイブリッド効果音統合
 *   - 画像・音声 Blob URL の即時 revoke によるメモリリーク完全防止＋アイドル時CPU 0.0%
 *   - 全セーブデータ一覧ロード・任意ターン巻き戻し/分岐再開・ZIP/JSONインポート＆エクスポート
 *   - 会話内容に合わせた毎ターンの動的性格シフト＋UIからの手動変更・固定＋自由会話入力対応
 */

const state = {
  serverUrl: "http://debian.local:8096",
  sessionToken: "",
  user: null,
  catalog: null,
  localConfig: null,
  localAssets: null,

  // 初期設定 (Slide 14-18)
  playerName: "",
  playerKana: "",
  playerGender: "M",
  hideSameGender: true,
  catIdx: 0,
  charIdx: 0,
  selectedChar: null,
  aiMode: "local_llm",
  highPerfMode: true,
  autoTachiePsd: true,
  blinkEnabled: true,
  standaloneMode: false,
  autoBgGeneration: true,
  charColorProfiles: {},
  voiceEnabled: true,
  seEnabled: true,
  seVolume: 0.8,
  bgmEnabled: true,
  bgmVolume: 0.42,
  autoBgmGeneration: true,
  currentBgmMood: "",
  currentBgmId: "",
  currentBgmTitle: "",
  bgmManualLock: "",
  userGeminiKey: "",
  localLlmUrl: "http://127.0.0.1:11434",
  localLlmModel: "",
  localLlmThreads: 4,
  tpuAutoLaunch: true,
  tpuProject: "toho-studio",
  tpuZone: "asia-northeast1-b",
  tpuName: "qwen4-bf16-worker",
  tpuBucket: "tohostudio-qwen4-jobs-toho-studio",
  tpuStatus: null,
  showTranslationOriginal: true,
  localLlmModels: [],
  localLlmOnline: false,
  apiUsageLedger: null,
  sessionApiUsage: {
    calls: 0,
    inputTokens: 0,
    cachedTokens: 0,
    outputTokens: 0,
    thinkingTokens: 0,
    images: 0,
    audioClips: 0,
    costUsd: 0.0,
    lastEvents: [],
  },
  _seenUsageEventIds: new Set(),

  // 購入フロー (Slide 19-24)
  planPage: 1,
  selectedPlan: null,
  selectedVoicePlan: null,
  selectedAutoCharge: null,
  selectedDeposit: null,
  pendingOrderId: "",
  voicePool: null,

  // 性格制御（会話連動 auto / 1つ固定 hybrid / 完全固定 locked）
  personalityMode: "auto",
  pinnedPersonalityIds: [],
  customPersonalityNote: "",
  // 媚薬設定 (-100% 絶望・超高難度 〜 0% 従来どおり 〜 +100% あとひと押しで結婚式)
  aphrodisiacLevel: 0,

  // ゲーム進行・セーブ (Slide 25-32)
  sessionId: "",
  currentScene: null,
  subStep: "narration",
  history: [],
  currentAudioB64: "",
  currentAudioUrl: "",
  audioUnlocked: false,
  inspectingSaveId: "",
  recentAffectionDeltas: [],
  _psdRenderedTurn: null,
  _screenCaptureCanvas: document.createElement("canvas"),
};

const el = (id) => document.getElementById(id);

// 省メモリ効果音＆BGM＆プレゼンステージ演出＆リアルタイム色変え＆PSD立ち絵監督インスタンス
const stageSound = new window.StageSoundEngine({
  enabled: true,
  volume: 0.8,
  localSeEndpoint: "/local/assets/se",
});
const stageBgm = new window.StageBgmEngine(stageSound, {
  enabled: true,
  volume: 0.42,
});
const tachieColorEngine = new window.LiveTachieColorEngine();
const tachiePsdDirector = new window.LiveTachieStudioDirector(tachieColorEngine);
let stagePresenter = null;

function isHighPerfActive() {
  return state.aiMode === "local_llm" && Boolean(state.highPerfMode);
}

const CHAR_DIALOGUE_COLOR_BY_NAME = {
  "博麗霊夢": "#c93b3b",
  "博麗靈夢": "#c93b3b",
  "霧雨魔理沙": "#9a5b00",
  "古明地こいし": "#0d7a52",
  "古明地さとり": "#be185d",
  "火焔猫燐": "#b91c1c",
  "霊烏路空": "#b45309",
  "水橋パルスィ": "#15803d",
  "星熊勇儀": "#b91c1c",
  "黒谷ヤマメ": "#78350f",
  "フランドール": "#be123c",
  "レミリア": "#9f1239",
  "十六夜咲夜": "#1e40af",
  "パチュリー": "#6d28d9",
  "小悪魔": "#881337",
  "紅美鈴": "#166534",
  "チルノ": "#0369a1",
  "大妖精": "#15803d",
  "ルーミア": "#334155",
  "アリス": "#1d4ed8",
  "魂魄妖夢": "#0f766e",
  "魂魄妖忌": "#0f766e",
  "西行寺幽々子": "#be185d",
  "八雲紫": "#6b21a8",
  "八雲藍": "#4338ca",
  "橙": "#c2410c",
  "レティ": "#1e3a8a",
  "リリーホワイト": "#047857",
  "プリズムリバー": "#0369a1",
  "鈴仙": "#7e22ce",
  "八意永琳": "#3730a3",
  "蓬莱山輝夜": "#9d174d",
  "因幡てゐ": "#db2777",
  "藤原妹紅": "#b91c1c",
  "上白沢慧音": "#1d4ed8",
  "ミスティア": "#9d174d",
  "リグル": "#166534",
  "東風谷早苗": "#15803d",
  "八坂神奈子": "#5b21b6",
  "洩矢諏訪子": "#0f766e",
  "河城にとり": "#0284c7",
  "河城みとり": "#0284c7",
  "犬走椛": "#9a3412",
  "射命丸文": "#7f1d1d",
  "姫海棠はたて": "#7e22ce",
  "鍵山雛": "#115e59",
  "聖白蓮": "#6d28d9",
  "寅丸星": "#9a5b00",
  "ナズーリン": "#475569",
  "村紗水蜜": "#0f4c81",
  "多々良小傘": "#0284c7",
  "雲居一輪": "#4338ca",
  "封獣ぬえ": "#581c87",
  "豊聡耳神子": "#6d28d9",
  "物部布都": "#0369a1",
  "幽谷響子": "#047857",
  "二ッ岩マミゾウ": "#78350f",
  "少名針妙丸": "#be123c",
  "鬼人正邪": "#1e3a8a",
  "クラウンピース": "#a21caf",
  "高麗野あうん": "#0d9488",
  "秦こころ": "#be185d",
  "比那名居天子": "#0369a1",
  "伊吹萃香": "#9a5b00",
  "茨木華扇": "#be185d",
  "本居小鈴": "#9a3412",
  "奥野田美宵": "#0f766e",
  "風見幽香": "#15803d",
  "メディスン": "#7e22ce",
  "四季映姫": "#1e3a8a",
  "小野塚小町": "#be123c",
  "依神紫苑": "#1d4ed8",
  "依神女苑": "#9a5b00",
  "蓮子": "#5b21b6",
  "サニーミルク": "#c2410c",
  "ルナチャイルド": "#854d0e",
  "スターサファイア": "#1d4ed8",
};

const FALLBACK_DIALOGUE_PALETTE = [
  "#1e40af", "#0f766e", "#6d28d9", "#15803d", "#0369a1",
  "#9d174d", "#4338ca", "#047857", "#7e22ce", "#9a5b00",
  "#115e59", "#be185d",
];

function resolveCharacterDialogueColor(charObj, speakerName = "", explicitColor = "") {
  if (explicitColor && explicitColor !== "#1e3a8a") return explicitColor;
  if (charObj && charObj.theme_color && charObj.theme_color !== "#1e3a8a") {
    return charObj.theme_color;
  }
  const nm = String(speakerName || charObj?.name || "").normalize("NFKC").trim();
  if (CHAR_DIALOGUE_COLOR_BY_NAME[nm]) return CHAR_DIALOGUE_COLOR_BY_NAME[nm];
  for (const [k, col] of Object.entries(CHAR_DIALOGUE_COLOR_BY_NAME)) {
    if (nm.includes(k) || k.includes(nm)) return col;
  }
  if (explicitColor) return explicitColor;
  if (charObj?.theme_color) return charObj.theme_color;
  let hash = 0;
  for (let i = 0; i < nm.length; i++) hash += nm.charCodeAt(i) * (i + 3);
  return FALLBACK_DIALOGUE_PALETTE[hash % FALLBACK_DIALOGUE_PALETTE.length];
}

function getCharColorProfile(charObj) {
  const cid = (charObj && charObj.char_id) || "default";
  if (!state.charColorProfiles[cid]) {
    state.charColorProfiles[cid] = window.defaultTachieColorProfile();
  }
  return state.charColorProfiles[cid];
}

// Blob URL リーク防止用トラッカー
const blobTracker = {
  preview: "",
  bg: "",
  portrait: "",
  portraitBlink: "",
  audio: "",
  staticBeatUrls: [],
};

function clearStaticBeatBlobUrls() {
  while (blobTracker.staticBeatUrls.length) {
    const u = blobTracker.staticBeatUrls.pop();
    if (u) URL.revokeObjectURL(u);
  }
}

function registerStaticBeatBlobUrl(blob) {
  if (!blob) return "";
  const u = URL.createObjectURL(blob);
  blobTracker.staticBeatUrls.push(u);
  return u;
}

function setTrackedBlobUrl(slot, blob) {
  if (blobTracker[slot]) {
    URL.revokeObjectURL(blobTracker[slot]);
    blobTracker[slot] = "";
  }
  if (!blob) return "";
  blobTracker[slot] = URL.createObjectURL(blob);
  return blobTracker[slot];
}

const LIVE_RUNTIME_STORAGE_KEY = "renai_live_runtime_v1";
const PERSISTABLE_SCREENS = new Set([
  "screen-name",
  "screen-kana",
  "screen-char-select",
  "screen-ai-mode",
  "screen-prompt-plan",
  "screen-autocharge",
  "screen-deposit",
  "screen-confirm",
  "screen-novel",
]);

let _aiBusySeq = 0;
const _activeAiJobs = new Map();
let _pendingApiRetryFn = null;

function beginAiBusy(label = "AI処理中…") {
  const id = ++_aiBusySeq;
  _activeAiJobs.set(id, label);
  syncAiBusyIndicator();
  return id;
}

function endAiBusy(id) {
  _activeAiJobs.delete(id);
  syncAiBusyIndicator();
}

function syncAiBusyIndicator() {
  const wrap = el("ai-busy-indicator");
  const txt = el("ai-busy-text");
  if (!wrap) return;
  if (_activeAiJobs.size === 0) {
    wrap.classList.add("hidden");
    return;
  }
  const latest = Array.from(_activeAiJobs.values()).pop() || "AI処理中…";
  if (txt) txt.textContent = latest;
  wrap.classList.remove("hidden");
}

async function withAiBusy(label, fn) {
  const jobId = beginAiBusy(label);
  try {
    return await fn();
  } finally {
    endAiBusy(jobId);
  }
}

function getActiveScreenId() {
  const active = document.querySelector(".screen.active");
  return active ? active.id : "";
}

function saveRuntimeSnapshot(explicitScreenId = "") {
  try {
    const scr = explicitScreenId || getActiveScreenId();
    if (!PERSISTABLE_SCREENS.has(scr)) return;
    const snap = {
      screenId: scr,
      sessionId: state.sessionId || "",
      subStep: state.subStep || "dialogue",
      playerName: state.playerName || "",
      playerKana: state.playerKana || "",
      playerGender: state.playerGender || "M",
      hideSameGender: Boolean(state.hideSameGender),
      catIdx: state.catIdx || 0,
      charIdx: state.charIdx || 0,
      charId: state.selectedChar?.char_id || "",
      aiMode: state.aiMode || "apikey",
      highPerfMode: Boolean(state.highPerfMode),
      localLlmUrl: state.localLlmUrl || "http://127.0.0.1:11434",
      localLlmModel: state.localLlmModel || "",
      personalityMode: state.personalityMode || "auto",
      pinnedPersonalityIds: state.pinnedPersonalityIds || [],
      customPersonalityNote: state.customPersonalityNote || "",
      aphrodisiacLevel: clampAphrodisiacLevel(state.aphrodisiacLevel),
      sessionApiUsage: state.sessionApiUsage,
      updatedAt: Date.now(),
    };
    sessionStorage.setItem(LIVE_RUNTIME_STORAGE_KEY, JSON.stringify(snap));
  } catch (_e) {}
}

function loadRuntimeSnapshot() {
  try {
    const raw = sessionStorage.getItem(LIVE_RUNTIME_STORAGE_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch (_e) {
    return null;
  }
}

function clearRuntimeSnapshot() {
  try {
    sessionStorage.removeItem(LIVE_RUNTIME_STORAGE_KEY);
  } catch (_e) {}
}

function showScreen(screenId) {
  document.querySelectorAll(".screen").forEach((s) => s.classList.remove("active"));
  const target = el(screenId);
  if (target) target.classList.add("active");
  if (PERSISTABLE_SCREENS.has(screenId)) {
    saveRuntimeSnapshot(screenId);
  }
}

function showLoading(title, sub = "") {
  el("loading-title").textContent = title;
  el("loading-sub").textContent = sub;
  showScreen("screen-loading");
}

function updateApiErrorNetBadge() {
  const badge = el("api-error-net-badge");
  if (!badge) return;
  const online = typeof navigator === "undefined" ? true : navigator.onLine !== false;
  if (online) {
    badge.className = "assets-badge ok";
    badge.textContent = "🟢 ネットワーク接続あり";
  } else {
    badge.className = "assets-badge warn";
    badge.textContent = "🔴 オフライン（接続待機中）";
  }
}

function classifyApiError(err) {
  const rawMsg = String((err && err.message) || err || "不明なエラー");
  const status = Number((err && err.status) || 0);
  const offline = typeof navigator !== "undefined" && navigator.onLine === false;
  const isNetErr =
    offline ||
    Boolean(err && err.isNetworkError) ||
    /Failed to fetch|NetworkError|Load failed|network|ECONNREFUSED|ERR_INTERNET_DISCONNECTED|オフライン|タイムアウト|切断/i.test(rawMsg);

  if (isNetErr) {
    return {
      title: "📡 インターネット・サーバー接続エラー",
      summary:
        "インターネット回線の不調、またはサーバーとの通信が切断されたため処理を完了できませんでした。現在の場面・進行状態はそのまま保持されています。回線が復帰したら「プロンプトを再送信・再実行」を押してください。",
      detail: rawMsg,
    };
  }
  if (status === 429 || /429|quota|RESOURCE_EXHAUSTED|rate limit/i.test(rawMsg)) {
    return {
      title: "⏳ AI APIの利用制限（レート上限）",
      summary:
        "AIモデルのリクエスト上限に達しました。現在の場面はそのまま維持されています。しばらく待ってから「プロンプトを再送信・再実行」を押してください。",
      detail: rawMsg,
    };
  }
  if (status === 401 || status === 403 || /API_KEY_INVALID|API key not valid|認証|Unauthorized/i.test(rawMsg)) {
    return {
      title: "🔑 APIキー・認証エラー",
      summary:
        "APIキーまたは認証セッションの確認が必要です。下の「接続先サーバーURL・Gemini APIキーを確認・変更する」から設定を修正し、場面を切り替えずにそのまま再実行できます。",
      detail: rawMsg,
    };
  }
  return {
    title: "⚠️ AI処理・APIエラーが発生しました",
    summary:
      "AI応答の生成または通信処理中にエラーが発生しました。現在の場面・選択肢はそのまま保持されているため、場面を切り替えずに再送信・再実行できます。",
    detail: rawMsg,
  };
}

function showApiErrorPopup({ actionLabel = "", error = null, retryFn = null } = {}) {
  const modal = el("api-error-modal");
  if (!modal) return;
  const info = classifyApiError(error);
  updateApiErrorNetBadge();
  el("api-error-title").textContent = info.title;
  el("api-error-action-label").textContent = actionLabel ? `対象処理: ${actionLabel}` : "";
  el("api-error-summary").textContent = info.summary;
  el("api-error-detail").textContent = info.detail;

  if (el("input-err-gemini-key")) el("input-err-gemini-key").value = state.userGeminiKey || "";
  if (el("input-err-server-url")) el("input-err-server-url").value = state.serverUrl || "";

  _pendingApiRetryFn = typeof retryFn === "function" ? retryFn : null;
  const retryBtn = el("btn-api-error-retry");
  if (retryBtn) {
    retryBtn.classList.toggle("hidden", !_pendingApiRetryFn);
    retryBtn.disabled = false;
  }
  modal.classList.remove("hidden");
}

function closeApiErrorPopup() {
  const modal = el("api-error-modal");
  if (modal) modal.classList.add("hidden");
}

async function applyInlineErrorConfigIfChanged() {
  const keyInp = el("input-err-gemini-key");
  const srvInp = el("input-err-server-url");
  const patch = {};
  if (keyInp && keyInp.value.trim() !== (state.userGeminiKey || "")) {
    state.userGeminiKey = keyInp.value.trim();
    if (el("input-gemini-key")) el("input-gemini-key").value = state.userGeminiKey;
    patch.user_gemini_api_key = state.userGeminiKey;
  }
  if (srvInp && srvInp.value.trim()) {
    const cleanUrl = srvInp.value.trim().replace(/\/$/, "");
    if (cleanUrl !== state.serverUrl) {
      state.serverUrl = cleanUrl;
      if (el("input-server-url")) el("input-server-url").value = cleanUrl;
      patch.server_url = cleanUrl;
      state.standaloneMode = false;
    }
  }
  if (Object.keys(patch).length > 0) {
    await localPost("/local/config", patch).catch(() => {});
  }
}

async function fetchWithTimeout(url, options = {}, timeoutMs = 60000) {
  const isLocalTarget =
    typeof url === "string" &&
    (url.startsWith("/") || /^https?:\/\/(127\.0\.0\.1|localhost|\[::1\])(?::\d+)?(\/|$)/i.test(url));
  if (!isLocalTarget && typeof navigator !== "undefined" && navigator.onLine === false) {
    const offErr = new Error("インターネット接続がオフラインです（ネットワーク未接続）。");
    offErr.isNetworkError = true;
    throw offErr;
  }
  const ctrl = new AbortController();
  const tid = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    return await fetch(url, { ...options, signal: ctrl.signal });
  } catch (err) {
    if (err && err.name === "AbortError") {
      const tErr = new Error(`通信がタイムアウトしました (${Math.round(timeoutMs / 1000)}秒) — 回線不調または応答遅延の可能性があります。`);
      tErr.isNetworkError = true;
      throw tErr;
    }
    const nErr = new Error(`サーバーまたはネットワークへの接続に失敗しました (${err.message || err})`);
    nErr.isNetworkError = true;
    throw nErr;
  } finally {
    clearTimeout(tid);
  }
}

async function parseApiResponseOrThrow(r) {
  if (!r.ok) {
    let detail = `HTTP ${r.status}`;
    try {
      const data = await r.json();
      detail = data.detail || data.error || data.message || detail;
    } catch (_e) {
      const txt = await r.text().catch(() => "");
      if (txt) detail = `HTTP ${r.status}: ${txt.slice(0, 220)}`;
    }
    const httpErr = new Error(detail);
    httpErr.status = r.status;
    throw httpErr;
  }
  return r.json();
}

async function apiGet(path, timeoutMs = 25000) {
  if (state.standaloneMode && path === "/api/catalog") {
    return localGet("/local/standalone_api/catalog");
  }
  const headers = {};
  if (state.sessionToken) headers["Authorization"] = `Bearer ${state.sessionToken}`;
  const r = await fetchWithTimeout(`${state.serverUrl}${path}`, { headers }, timeoutMs);
  return parseApiResponseOrThrow(r);
}

function getEffectiveUsdJpyRate() {
  return Number(state.apiUsageLedger?.usd_jpy_rate) || 158.0;
}

function getEffectiveBillingTier() {
  return state.apiUsageLedger?.billing_tier === "free_tier" ? "free_tier" : "paid";
}

function formatJpySmart(costUsd, rateOverride = null) {
  const rate = rateOverride || getEffectiveUsdJpyRate();
  const yen = Math.max(0, (Number(costUsd) || 0) * rate);
  if (yen === 0) return "¥0.00";
  if (yen < 0.01) return `¥${yen.toFixed(3)}`;
  if (yen < 100) return `¥${yen.toFixed(2)}`;
  if (yen < 1000) return `¥${yen.toFixed(1)}`;
  return `¥${Math.round(yen).toLocaleString()}`;
}

function formatUsdSmart(costUsd) {
  const u = Math.max(0, Number(costUsd) || 0);
  if (u === 0) return "$0.0000";
  if (u < 0.01) return `$${u.toFixed(5)}`;
  return `$${u.toFixed(4)}`;
}

function resetSessionApiUsageCounter() {
  state.sessionApiUsage = {
    calls: 0,
    inputTokens: 0,
    cachedTokens: 0,
    outputTokens: 0,
    thinkingTokens: 0,
    images: 0,
    audioClips: 0,
    costUsd: 0.0,
    lastEvents: [],
  };
}

function ingestApiUsageFromResponse(data) {
  if (!data || typeof data !== "object") return;
  const usageObj = data.api_usage || data.scene?.api_usage;
  const fxInfo = usageObj?.fx_rate_info || null;
  if (fxInfo && fxInfo.usd_jpy_rate && state.apiUsageLedger && state.apiUsageLedger.rate_mode !== "manual") {
    state.apiUsageLedger.usd_jpy_rate = Number(fxInfo.usd_jpy_rate);
    if (fxInfo.source_label) state.apiUsageLedger.rate_source_label = fxInfo.source_label;
    if (fxInfo.updated_at) state.apiUsageLedger.rate_updated_at = fxInfo.updated_at;
    refreshApiCostHudElements();
  }
  const events = Array.isArray(usageObj?.events) ? usageObj.events : [];
  if (!events.length) return;

  const fresh = [];
  events.forEach((ev) => {
    if (!ev || typeof ev !== "object") return;
    const eid = String(ev.event_id || "");
    if (eid && state._seenUsageEventIds.has(eid)) return;
    if (eid) state._seenUsageEventIds.add(eid);
    fresh.push(ev);

    const s = state.sessionApiUsage;
    s.calls += 1;
    s.inputTokens += Number(ev.input_tokens || 0);
    s.cachedTokens += Number(ev.cached_tokens || 0);
    s.outputTokens += Number(ev.output_tokens || 0);
    s.thinkingTokens += Number(ev.thinking_tokens || 0);
    s.images += Number(ev.images_generated || 0);
    s.audioClips += Number(ev.audio_clips_generated || 0);
    s.costUsd = Number((s.costUsd + Number(ev.cost_usd || 0)).toFixed(8));
  });

  if (!fresh.length) return;
  state.sessionApiUsage.lastEvents = [...fresh.slice().reverse(), ...(state.sessionApiUsage.lastEvents || [])].slice(0, 12);
  refreshApiCostHudElements();
  if (el("api-cost-drawer") && !el("api-cost-drawer").classList.contains("hidden")) {
    renderApiCostDrawer();
  }
  saveRuntimeSnapshot();

  localPost("/local/api_usage/record", { events: fresh, fx_rate_info: fxInfo })
    .then((ledgerSummary) => {
      if (ledgerSummary && ledgerSummary.ok) {
        state.apiUsageLedger = ledgerSummary;
        refreshApiCostHudElements();
        if (el("api-cost-drawer") && !el("api-cost-drawer").classList.contains("hidden")) {
          renderApiCostDrawer();
        }
      }
    })
    .catch(() => {});
}

async function apiPost(path, body, timeoutMs = 95000) {
  let jsonRes;
  if (state.standaloneMode && path.startsWith("/api/")) {
    const localRoute = `/local/standalone_api${path.slice(4)}`;
    const rLocal = await fetchWithTimeout(
      localRoute,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      },
      timeoutMs
    );
    jsonRes = await parseApiResponseOrThrow(rLocal);
  } else {
    const headers = { "Content-Type": "application/json" };
    if (state.sessionToken) headers["Authorization"] = `Bearer ${state.sessionToken}`;
    const r = await fetchWithTimeout(
      `${state.serverUrl}${path}`,
      {
        method: "POST",
        headers,
        body: JSON.stringify(body),
      },
      timeoutMs
    );
    jsonRes = await parseApiResponseOrThrow(r);
  }
  ingestApiUsageFromResponse(jsonRes);
  return jsonRes;
}

async function localGet(path) {
  const r = await fetch(path);
  return r.json();
}

async function localPost(path, body) {
  const r = await fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return r.json();
}

// ==================== ローカルPC素材フォルダ URL ビルダー ====================

function localPortraitUrl(charObj, emotion = "normal", preferBlush = false, wantBlink = false, sway = false) {
  if (!charObj) return "";
  const aliases = Array.isArray(charObj.aliases) ? charObj.aliases.join(",") : (charObj.aliases_csv || "");
  const params = new URLSearchParams({
    char_name: charObj.name || "",
    aliases,
    emotion: emotion || "normal",
    blush: preferBlush ? "1" : "0",
  });
  if (wantBlink) params.set("blink", "1");
  if (sway) params.set("sway", "1");
  return `/local/assets/portrait?${params.toString()}`;
}

function localBackgroundUrl(bgDirective) {
  if (!bgDirective) return `/local/assets/background`;
  const params = new URLSearchParams({
    bg_id: bgDirective.bg_id || "",
    keyword: bgDirective.name || bgDirective.keyword || "",
    time_of_day: bgDirective.time_of_day || "",
  });
  return `/local/assets/background?${params.toString()}`;
}

function populateBgmSelectorOptions() {
  const sel = el("sel-bgm-track");
  if (!sel) return;
  const prevVal = state.bgmManualLock || "";
  sel.innerHTML = "";

  const optAuto = document.createElement("option");
  optAuto.value = "";
  optAuto.textContent = "🤖 AIおまかせ選曲・生成（会話・シーン連動）";
  sel.appendChild(optAuto);

  const localTracks = state.localAssets?.bgm_tracks || [];
  if (localTracks.length > 0) {
    const grpLocal = document.createElement("optgroup");
    grpLocal.label = `📁 PC内・AI保存済みBGM (${localTracks.length}曲)`;
    localTracks.forEach((t) => {
      const opt = document.createElement("option");
      opt.value = `local:${t.bgm_id}`;
      opt.textContent = `${t.is_generated ? "🎼 [AI作曲] " : "🎵 "}${t.name}`;
      grpLocal.appendChild(opt);
    });
    sel.appendChild(grpLocal);
  }

  const builtinCat = window.BUILTIN_BGM_CATALOG || {};
  const grpBuiltin = document.createElement("optgroup");
  grpBuiltin.label = "🏯 内蔵・幻想郷シーンBGM (17曲)";
  Object.entries(builtinCat).forEach(([moodKey, info]) => {
    const opt = document.createElement("option");
    opt.value = `builtin:${moodKey}`;
    opt.textContent = `🎹 ${info.title} (${moodKey})`;
    grpBuiltin.appendChild(opt);
  });
  sel.appendChild(grpBuiltin);

  if (prevVal && Array.from(sel.options).some((o) => o.value === prevVal)) {
    sel.value = prevVal;
  } else {
    sel.value = "";
  }
}

function updateAssetsBadge(summary) {
  state.localAssets = summary;
  stageSound.setLocalSeCatalog(summary?.sound_effects || []);
  populateBgmSelectorOptions();
  const badge = el("assets-detect-badge");
  const pCnt = summary?.portrait_file_count || 0;
  const bCnt = summary?.background_count || 0;
  const seCnt = summary?.se_count || 0;
  const bgmCnt = summary?.bgm_count || 0;
  if (pCnt > 0 || bCnt > 0 || bgmCnt > 0) {
    badge.className = "assets-badge ok";
    badge.textContent = `検出済: 立ち絵 ${pCnt.toLocaleString()}枚 / 背景 ${bCnt.toLocaleString()}枚 / SE 内蔵20種+${seCnt}件 / BGM 内蔵17曲+ローカル${bgmCnt}曲`;
  } else {
    badge.className = "assets-badge warn";
    badge.textContent = "未検出（立ち絵・背景フォルダを指定してください / 内蔵SE20種・BGM17曲は常時有効）";
  }
}

function updateBgmDetailReadout() {
  const detailEl = el("lbl-current-bgm-detail");
  if (!detailEl) return;
  const info = stageBgm.getCurrentInfo ? stageBgm.getCurrentInfo() : {};
  const bd = state.currentScene?.bgm_direction || {};
  if (!state.bgmEnabled) {
    detailEl.textContent = "現在BGM: OFF（ミュート中）";
    return;
  }
  const modeNote = state.bgmManualLock
    ? "📌 手動固定中"
    : (bd.selection_reason || "🤖 AI会話連動");
  const srcTag = info.source === "local_audio"
    ? "所持/保存音源"
    : ((info.source || "").includes("lyria") || (info.source || "").includes("composer") || (info.source || "").includes("poly_synth") ? `AI作曲 (${info.source})` : `内蔵シンセ (${info.lead || bd.lead_instrument || "piano"})`);
  detailEl.textContent = `再生中: 『${info.title || state.currentBgmTitle || bd.bgm_title || "未選択"}』 [${srcTag}] — ${modeNote}`;
}

function updateSeHudButton() {
  const btn = el("btn-toggle-se");
  if (btn) btn.textContent = state.seEnabled ? "🔔 SE:ON" : "🔕 SE:OFF";
  if (el("chk-hud-se-enabled")) el("chk-hud-se-enabled").checked = state.seEnabled;
  if (el("rng-se-volume")) el("rng-se-volume").value = Math.round(state.seVolume * 100);
  stageSound.enabled = state.seEnabled;
  stageSound.masterVolume = state.seVolume;

  const bgmBtn = el("btn-toggle-bgm");
  if (bgmBtn) bgmBtn.textContent = stageBgm.getStatusLabel();
  if (el("chk-hud-bgm-enabled")) el("chk-hud-bgm-enabled").checked = state.bgmEnabled;
  if (el("chk-vd-bgm-enabled")) el("chk-vd-bgm-enabled").checked = state.bgmEnabled;
  if (el("rng-bgm-volume")) el("rng-bgm-volume").value = Math.round(state.bgmVolume * 100);
  if (el("rng-vd-bgm-volume")) el("rng-vd-bgm-volume").value = Math.round(state.bgmVolume * 100);
  if (el("chk-hud-auto-bgm")) el("chk-hud-auto-bgm").checked = state.autoBgmGeneration;
  if (el("chk-vd-auto-bgm-gen")) el("chk-vd-auto-bgm-gen").checked = state.autoBgmGeneration;
  if (el("chk-auto-bgm-gen")) el("chk-auto-bgm-gen").checked = state.autoBgmGeneration;
  updateBgmDetailReadout();
}

// ==================== Slide 11 -> 12 -> 13: 起動検証と初期化 ====================

async function bootSequence() {
  stagePresenter = new window.StagePresenter(
    {
      bgEl: el("novel-bg"),
      screenEl: el("screen-novel"),
      rigEl: el("novel-rig"),
      motionEl: el("novel-motion"),
      swayEl: el("novel-sway"),
      portraitEl: el("novel-portrait"),
      overlayEl: el("novel-fx-overlay"),
      badgeEl: el("novel-stage-badge"),
    },
    stageSound
  );

  const bootSnap = loadRuntimeSnapshot();
  const bootBusyId = bootSnap ? beginAiBusy("画面状態を復元中…") : 0;
  if (!bootSnap) {
    showLoading("検証中…", "プログラム整合性とローカル素材フォルダを確認しています…");
    await new Promise((r) => setTimeout(r, 320));
  }

  const verify = await localGet("/local/verify");
  if (!verify.ok && verify.blocked) {
    el("blocked-reason").textContent = verify.reason;
    showScreen("screen-blocked");
    return;
  }

  const cfg = await localGet("/local/config");
  state.localConfig = cfg;
  if (cfg.api_usage_summary) {
    state.apiUsageLedger = cfg.api_usage_summary;
    refreshApiCostHudElements();
  }
  state.serverUrl = cfg.server_url || state.serverUrl;
  state.sessionToken = cfg.session_token || "";
  state.userGeminiKey = ""; // Gemini APIキー機能は廃止
  state.localLlmUrl = cfg.local_llm_url || "http://127.0.0.1:11434";
  state.localLlmModel = cfg.local_llm_model || "";
  state.localLlmThreads = Number(cfg.local_llm_threads) || 4;
  state.tpuAutoLaunch = cfg.tpu_auto_launch !== false;
  state.tpuProject = cfg.tpu_project || "toho-studio";
  state.tpuZone = cfg.tpu_zone || "asia-northeast1-b";
  state.tpuName = cfg.tpu_name || "qwen4-bf16-worker";
  state.tpuBucket = cfg.tpu_bucket || "tohostudio-qwen4-jobs-toho-studio";
  if (state.aiMode === "apikey") state.aiMode = "local_llm";
  state.showTranslationOriginal = cfg.show_translation_original !== false;
  state.hideSameGender = cfg.hide_same_gender !== false;
  state.highPerfMode = cfg.high_perf_mode !== false;
  state.autoTachiePsd = cfg.auto_tachie_psd !== false;
  state.blinkEnabled = cfg.blink_enabled !== false;
  tachiePsdDirector.setBlinkEnabled(state.blinkEnabled);
  state.voiceEnabled = cfg.voice_enabled !== false;
  state.seEnabled = cfg.se_enabled !== false;
  state.seVolume = typeof cfg.se_volume === "number" ? cfg.se_volume : 0.8;
  state.bgmEnabled = cfg.bgm_enabled !== false;
  state.bgmVolume = typeof cfg.bgm_volume === "number" ? cfg.bgm_volume : 0.42;
  state.autoBgmGeneration = cfg.auto_bgm_generation !== false;
  stageBgm.setVolume(state.bgmVolume);
  stageBgm.enabled = state.bgmEnabled;
  state.autoBgGeneration = cfg.auto_bg_generation !== false;
  state.aphrodisiacLevel = clampAphrodisiacLevel(cfg.aphrodisiac_level ?? 0);
  state.charColorProfiles = cfg.char_color_profiles || {};
  syncAphrodisiacUI();

  if (el("input-server-url")) el("input-server-url").value = state.serverUrl;
  if (el("input-local-llm-url")) el("input-local-llm-url").value = state.localLlmUrl;
  if (el("select-local-llm-threads")) el("select-local-llm-threads").value = String(state.localLlmThreads);
  if (el("sel-hud-local-llm-threads")) el("sel-hud-local-llm-threads").value = String(state.localLlmThreads);
  if (el("chk-local-llm-high-perf")) el("chk-local-llm-high-perf").checked = state.highPerfMode;
  if (el("chk-local-llm-tpu-auto")) el("chk-local-llm-tpu-auto").checked = state.tpuAutoLaunch;
  if (el("chk-hud-tpu-auto")) el("chk-hud-tpu-auto").checked = state.tpuAutoLaunch;
  if (el("chk-local-llm-auto-bgm")) el("chk-local-llm-auto-bgm").checked = state.autoBgmGeneration;
  if (el("chk-hud-show-translation")) el("chk-hud-show-translation").checked = state.showTranslationOriginal;
  if (el("chk-local-llm-bgm-enabled")) el("chk-local-llm-bgm-enabled").checked = state.bgmEnabled;
  refreshLocalLlmModels(state.localLlmUrl).catch(() => {});
  refreshTpuStatus().catch(() => {});
  el("chk-voice-enabled").checked = state.voiceEnabled;
  el("chk-hud-voice-enabled").checked = state.voiceEnabled;
  el("input-assets-root").value = cfg.assets_root_dir || "";
  el("input-portraits-override").value = cfg.portraits_dir_override || "";
  el("input-bgs-override").value = cfg.backgrounds_dir_override || "";
  if (el("input-se-override")) el("input-se-override").value = cfg.se_dir_override || "";
  if (el("input-bgm-override")) el("input-bgm-override").value = cfg.bgm_dir_override || "";
  if (cfg.has_stage_studio) el("btn-open-stage-studio").classList.remove("hidden");

  updateSeHudButton();
  updateAssetsBadge(cfg.assets_summary);

  if (!bootSnap) {
    showLoading("起動中…", "キャラクター・声種・性格・演出カタログを読み込んでいます…");
  }
  try {
    state.catalog = await apiGet("/api/catalog", 15000);
    state.standaloneMode = false;
    state.voicePool = state.catalog.voice_pool || null;
    if (state.sessionToken) {
      const me = await apiGet("/api/auth/me", 6000).catch(() => null);
      if (me && me.user) {
        state.user = me.user;
        state.catalog.monthly_purchase_counts = me.monthly_purchase_counts || {};
      } else {
        state.sessionToken = "";
      }
    }
  } catch (_err) {
    // 外部サーバー未接続環境（GitHub単体ダウンロード実行時等）では内蔵スタンドアロンエンジンへ自動切替
    state.standaloneMode = true;
    state.catalog = await localGet("/local/standalone_api/catalog");
    state.voicePool = state.catalog.voice_pool || null;
    el("auth-status-msg").textContent = "単体起動モードで動作中です。「⚡ APIキー・単体モードで始める」または「📂 セーブデータを読み込む」からすぐに遊べます。";
  }

  setupResumeBanner(cfg);
  try {
    if (bootSnap && (await tryRestoreFromRuntimeSnapshot(bootSnap))) {
      return;
    }
  } finally {
    if (bootBusyId) endAiBusy(bootBusyId);
  }
  showScreen("screen-auth");
}

async function tryRestoreFromRuntimeSnapshot(snap) {
  if (!snap || !snap.screenId) return false;
  state.playerName = snap.playerName || state.playerName;
  state.playerKana = snap.playerKana || state.playerKana;
  state.playerGender = snap.playerGender || state.playerGender || "M";
  if (typeof snap.hideSameGender === "boolean") state.hideSameGender = snap.hideSameGender;
  state.catIdx = Number(snap.catIdx) || 0;
  state.charIdx = Number(snap.charIdx) || 0;
  state.aiMode = snap.aiMode || state.aiMode;
  if (typeof snap.highPerfMode === "boolean") state.highPerfMode = snap.highPerfMode;
  if (snap.localLlmUrl) state.localLlmUrl = snap.localLlmUrl;
  if (snap.localLlmModel) state.localLlmModel = snap.localLlmModel;
  state.personalityMode = snap.personalityMode || "auto";
  state.pinnedPersonalityIds = Array.isArray(snap.pinnedPersonalityIds) ? snap.pinnedPersonalityIds : [];
  state.customPersonalityNote = snap.customPersonalityNote || "";
  if (typeof snap.aphrodisiacLevel === "number") {
    state.aphrodisiacLevel = clampAphrodisiacLevel(snap.aphrodisiacLevel);
    syncAphrodisiacUI();
  }
  if (snap.sessionApiUsage && typeof snap.sessionApiUsage === "object") {
    state.sessionApiUsage = Object.assign(state.sessionApiUsage, snap.sessionApiUsage);
  }

  if (el("input-player-name") && state.playerName) el("input-player-name").value = state.playerName;
  if (el("input-player-kana") && state.playerKana) el("input-player-kana").value = state.playerKana;

  if (snap.charId && state.catalog?.categories) {
    state.catalog.categories.forEach((cat) => {
      (cat.characters || []).forEach((ch) => {
        if (ch.char_id === snap.charId) {
          state.selectedChar = ch;
        }
      });
    });
    focusCharInSelector(snap.charId);
  }

  if (snap.screenId === "screen-novel" && snap.sessionId) {
    const data = await localGet(`/local/saves?session_id=${encodeURIComponent(snap.sessionId)}`).catch(() => null);
    const turns = (data && data.turns) || [];
    if (turns.length > 0) {
      await restoreSessionFromTurns(snap.sessionId, turns, {
        preferredSubStep: snap.subStep || "dialogue",
        skipAutoVoice: true,
      });
      return true;
    }
    // ターン0生成前にリロードされた場合はAI設定画面へ復元
    if (state.selectedChar) {
      openAiModeScreen();
      return true;
    }
  }

  if (snap.screenId === "screen-char-select") {
    await renderCharSelector();
    showScreen("screen-char-select");
    return true;
  }
  if (snap.screenId === "screen-ai-mode") {
    if (!state.selectedChar) await renderCharSelector();
    openAiModeScreen();
    return true;
  }
  if (snap.screenId === "screen-name" || snap.screenId === "screen-kana") {
    showScreen(snap.screenId);
    return true;
  }
  return false;
}

function resetNovelVisualStageState() {
  const player = el("voice-player");
  if (player) {
    try { player.pause(); } catch (_e) {}
  }
  tachiePsdDirector.stopAll(el("novel-portrait"));
  setTrackedBlobUrl("bg", null);
  setTrackedBlobUrl("portrait", null);
  setTrackedBlobUrl("portraitBlink", null);
  clearStaticBeatBlobUrls();
  setTrackedBlobUrl("audio", null);
  if (el("novel-bg")) el("novel-bg").style.backgroundImage = "";
  if (el("novel-portrait")) {
    el("novel-portrait").src = "";
    el("novel-portrait").classList.add("hidden");
  }
  if (el("novel-text-content")) {
    el("novel-text-content").style.removeProperty("--dialogue-color");
  }
  if (el("wedding-banner")) el("wedding-banner").classList.add("hidden");
  state.currentScene = null;
  state.currentBgmMood = "";
  state.currentBgmId = "";
  state.currentBgmTitle = "";
  state._psdRenderedTurn = null;
}

function returnToTitleScreen() {
  closeAllNovelDrawers();
  closeApiErrorPopup();
  resetNovelVisualStageState();
  clearRuntimeSnapshot();
  showScreen("screen-auth");
}

// ローカル素材フォルダ設定イベント
el("btn-browse-assets").onclick = async () => {
  const res = await localPost("/local/assets/pick_folder", { prompt: "立ち絵・背景・効果音が配置された親フォルダを選択" });
  if (res.ok && res.path) {
    el("input-assets-root").value = res.path;
    await applyLocalAssetsConfig();
  }
};

async function applyLocalAssetsConfig() {
  const root = el("input-assets-root").value.trim();
  const pOv = el("input-portraits-override").value.trim();
  const bOv = el("input-bgs-override").value.trim();
  const seOv = el("input-se-override") ? el("input-se-override").value.trim() : "";
  const bgmOv = el("input-bgm-override") ? el("input-bgm-override").value.trim() : "";
  await localPost("/local/config", {
    assets_root_dir: root,
    portraits_dir_override: pOv,
    backgrounds_dir_override: bOv,
    se_dir_override: seOv,
    bgm_dir_override: bgmOv,
  });
  const st = await localGet("/local/assets/status?rescan=1");
  updateAssetsBadge(st);
}

el("btn-save-assets").onclick = applyLocalAssetsConfig;
el("btn-open-assets").onclick = async () => {
  await localPost("/local/assets/open_folder", { path: el("input-assets-root").value.trim() });
};

function setupResumeBanner(cfg) {
  const banner = el("resume-banner");
  const saves = cfg.saved_sessions || [];
  const pending = cfg.pending_purchase;

  if (!saves.length && !pending) {
    banner.classList.add("hidden");
    return;
  }
  banner.classList.remove("hidden");
  const parts = [];
  if (saves.length) {
    const latest = saves[0];
    const pTxt = (latest.active_personality_names || []).length ? ` / 性格:${latest.active_personality_names.join("・")}` : "";
    parts.push(`保存セーブ ${saves.length}件 — 最新: ${latest.char_name} × ${latest.player_name} (会話#${latest.latest_turn}, ♥${latest.affection}% ${latest.relationship_stage}${pTxt})`);
    el("btn-resume-save").classList.remove("hidden");
    el("btn-resume-save").onclick = () => resumeSavedSession(latest.session_id);
    el("btn-resume-all-saves").onclick = () => openSaveLoadModal(latest.session_id);
  } else {
    el("btn-resume-save").classList.add("hidden");
  }

  if (pending && pending.selectedPlan) {
    parts.push("中断された購入確認データがあります");
    el("btn-resume-purchase").classList.remove("hidden");
    el("btn-resume-purchase").onclick = () => resumePendingPurchase(pending);
  }
  el("resume-summary").textContent = parts.join(" / ");
}

// ==================== Slide 13: Google OAuth 認証 ====================

el("btn-save-server").onclick = async () => {
  const url = el("input-server-url").value.trim().replace(/\/$/, "");
  if (!url) return;
  state.serverUrl = url;
  await localPost("/local/config", { server_url: url });
  clearRuntimeSnapshot();
  bootSequence();
};

if (el("btn-local-llm-quick")) {
  el("btn-local-llm-quick").onclick = () => {
    unlockAllAudio();
    state.aiMode = "local_llm";
    refreshLocalLlmModels(state.localLlmUrl).catch(() => {});
    showScreen("screen-name");
    el("input-player-name").focus();
  };
}

el("btn-standalone-quick").onclick = () => {
  unlockAllAudio();
  state.aiMode = "apikey";
  showScreen("screen-name");
  el("input-player-name").focus();
};

el("btn-auth-start").onclick = async () => {
  unlockAllAudio();
  try {
    if (state.user) {
      showScreen("screen-name");
      return;
    }
    el("auth-status-msg").textContent = "ブラウザで認証画面を開いています…";
    const start = await apiPost("/api/auth/start", {});
    const targetUrl = start.dev_auth_url || start.auth_url;
    await localPost("/local/open_external", { url: targetUrl });

    const reqId = start.auth_request_id;
    for (let i = 0; i < 90; i++) {
      await new Promise((r) => setTimeout(r, 1200));
      const poll = await apiGet(`/api/auth/poll?auth_request_id=${encodeURIComponent(reqId)}`);
      if (poll.status === "COMPLETED") {
        state.sessionToken = poll.session_token;
        state.user = poll.user;
        await localPost("/local/config", { session_token: state.sessionToken });
        state.catalog = await apiGet("/api/catalog");
        showScreen("screen-name");
        return;
      }
    }
    el("auth-status-msg").textContent = "認証がタイムアウトしました。もう一度「認証開始」を押してください。";
  } catch (err) {
    el("auth-status-msg").textContent = `認証開始エラー: ${err.message}`;
  }
};

// ==================== Slide 14-16: プレイヤー名・読み方・NG検証 ====================

el("btn-name-next").onclick = () => {
  const nm = el("input-player-name").value.trim();
  if (!nm) return;
  state.playerName = nm;
  showScreen("screen-kana");
  el("input-player-kana").focus();
};

async function submitPlayerKanaValidation() {
  const kn = el("input-player-kana").value.trim();
  if (!kn) return;
  state.playerKana = kn;
  el("name-validation-err").textContent = "";
  saveRuntimeSnapshot("screen-kana");

  try {
    const res = await withAiBusy("プレイヤー名を検証中…", () =>
      apiPost("/api/validate_player", {
        player_name: state.playerName,
        player_kana: state.playerKana,
      })
    );
    if (!res.ok) {
      el("name-validation-err").textContent = res.message;
      setTimeout(() => showScreen("screen-name"), 1800);
      return;
    }
    initCharSelector();
    showScreen("screen-char-select");
  } catch (err) {
    showApiErrorPopup({
      actionLabel: "プレイヤー名・読み方の検証",
      error: err,
      retryFn: () => submitPlayerKanaValidation(),
    });
  }
}

el("btn-kana-next").onclick = submitPlayerKanaValidation;

// ==================== Slide 17: キャラクターと性別選択（同性キャラ自動非表示フィルタ付） ====================

const MALE_CHAR_NAME_HINTS = ["森近霖之助", "魂魄妖忌", "玄爺", "易者", "罪袋", "大ナマズ"];
const NEUTRAL_CHAR_NAME_HINTS = ["ヒソウテンソク", "yuugenmagan", "singyoku", "蟒蛇"];

function resolveCharacterGender(charObj) {
  if (!charObj) return "W";
  if (charObj.char_gender === "M" || charObj.char_gender === "W" || charObj.char_gender === "N") {
    return charObj.char_gender;
  }
  const nm = String(charObj.name || "").normalize("NFKC").trim();
  const low = nm.toLowerCase();
  if (MALE_CHAR_NAME_HINTS.some((k) => nm.includes(k))) return "M";
  if (NEUTRAL_CHAR_NAME_HINTS.some((k) => low.includes(k.toLowerCase()))) return "N";
  return "W";
}

function getVisibleCategoriesForSelector() {
  const rawCats = (state.catalog && state.catalog.categories) || [];
  let totalCount = 0;
  let visibleCount = 0;
  let hiddenCount = 0;
  const filteredCats = [];

  for (const cat of rawCats) {
    const rawChars = cat.characters || [];
    totalCount += rawChars.length;
    const visChars = state.hideSameGender
      ? rawChars.filter((ch) => resolveCharacterGender(ch) !== state.playerGender)
      : rawChars;
    visibleCount += visChars.length;
    hiddenCount += rawChars.length - visChars.length;
    if (visChars.length > 0) {
      filteredCats.push({ category: cat.category, characters: visChars });
    }
  }
  return { categories: filteredCats, totalCount, visibleCount, hiddenCount };
}

function focusCharInSelector(targetCharId) {
  const { categories } = getVisibleCategoriesForSelector();
  if (!categories.length) {
    state.catIdx = 0;
    state.charIdx = 0;
    return false;
  }
  if (targetCharId) {
    for (let ci = 0; ci < categories.length; ci++) {
      const chars = categories[ci].characters || [];
      const chi = chars.findIndex((c) => c.char_id === targetCharId);
      if (chi !== -1) {
        state.catIdx = ci;
        state.charIdx = chi;
        return true;
      }
    }
  }
  state.catIdx = 0;
  state.charIdx = 0;
  return false;
}

function syncHideSameGenderButtonUI(totalCount, hiddenCount) {
  const btn = el("btn-toggle-hide-same-gender");
  const dot = el("icon-hide-same-gender");
  const lbl = el("label-hide-same-gender");
  if (!btn || !lbl) return;

  btn.classList.toggle("active", Boolean(state.hideSameGender));
  btn.setAttribute("aria-pressed", state.hideSameGender ? "true" : "false");
  if (dot) dot.textContent = state.hideSameGender ? "●" : "○";

  if (state.hideSameGender) {
    const sameLbl = state.playerGender === "M" ? "男性キャラ" : "女性キャラ";
    lbl.textContent = `同性キャラ非表示: ON（${sameLbl} ${hiddenCount}名を非表示中）`;
  } else {
    lbl.textContent = `同性キャラ非表示: OFF（全${totalCount}名を表示中）`;
  }
}

function setPlayerGender(gender) {
  const prevCharId = state.selectedChar?.char_id || "";
  state.playerGender = gender === "W" ? "W" : "M";
  focusCharInSelector(prevCharId);
  renderCharSelector();
  saveRuntimeSnapshot();
}

async function toggleHideSameGender() {
  const prevCharId = state.selectedChar?.char_id || "";
  state.hideSameGender = !state.hideSameGender;
  focusCharInSelector(prevCharId);
  await renderCharSelector();
  saveRuntimeSnapshot();
  await localPost("/local/config", { hide_same_gender: state.hideSameGender }).catch(() => {});
}

function initCharSelector() {
  state.catIdx = 0;
  state.charIdx = 0;
  renderCharSelector();
}

async function renderCharSelector() {
  const { categories: cats, totalCount, hiddenCount } = getVisibleCategoriesForSelector();
  syncHideSameGenderButtonUI(totalCount, hiddenCount);
  el("btn-gender-m").classList.toggle("active", state.playerGender === "M");
  el("btn-gender-w").classList.toggle("active", state.playerGender === "W");

  const confirmBtn = el("btn-char-confirm");
  if (!cats.length) {
    state.selectedChar = null;
    el("label-category").textContent = "該当なし";
    el("label-char-name").textContent = "表示対象キャラなし";
    setTrackedBlobUrl("preview", null);
    el("img-char-preview").classList.add("hidden");
    el("char-missing-hint").classList.add("hidden");
    if (confirmBtn) confirmBtn.disabled = true;
    return;
  }
  if (confirmBtn) confirmBtn.disabled = false;

  state.catIdx = ((state.catIdx % cats.length) + cats.length) % cats.length;
  const curCat = cats[state.catIdx];
  const chars = curCat.characters || [];
  state.charIdx = ((state.charIdx % chars.length) + chars.length) % chars.length;
  const ch = chars[state.charIdx];
  state.selectedChar = ch;

  el("label-category").textContent = curCat.category;
  el("label-char-name").textContent = ch.name;

  const pUrl = localPortraitUrl(ch, "normal", false);
  const imgEl = el("img-char-preview");
  const hintEl = el("char-missing-hint");
  const probe = await fetch(pUrl);
  if (probe.status === 200) {
    const isStarter = probe.headers.get("X-Starter-Fallback") === "1";
    const blob = await probe.blob();
    const prof = getCharColorProfile(ch);
    const swappedUrl = await tachieColorEngine.applyRulesToBlob(blob, `prev_${ch.char_id}`, prof);
    imgEl.src = swappedUrl || setTrackedBlobUrl("preview", blob);
    imgEl.style.filter = tachieColorEngine.buildCssFilter(prof, "day");
    imgEl.classList.remove("hidden");
    hintEl.classList.toggle("hidden", !isStarter);
  } else {
    setTrackedBlobUrl("preview", null);
    imgEl.classList.add("hidden");
    hintEl.classList.remove("hidden");
  }
}

el("btn-cat-prev").onclick = () => { state.catIdx--; state.charIdx = 0; renderCharSelector(); saveRuntimeSnapshot(); };
el("btn-cat-next").onclick = () => { state.catIdx++; state.charIdx = 0; renderCharSelector(); saveRuntimeSnapshot(); };
el("btn-char-prev").onclick = () => { state.charIdx--; renderCharSelector(); saveRuntimeSnapshot(); };
el("btn-char-next").onclick = () => { state.charIdx++; renderCharSelector(); saveRuntimeSnapshot(); };
el("btn-gender-m").onclick = () => setPlayerGender("M");
el("btn-gender-w").onclick = () => setPlayerGender("W");
if (el("btn-toggle-hide-same-gender")) {
  el("btn-toggle-hide-same-gender").onclick = toggleHideSameGender;
}
function openAiModeScreen() {
  renderVoiceMeterOnAiScreen();
  if (el("apikey-panel")) el("apikey-panel").classList.toggle("hidden", state.aiMode !== "apikey");
  if (el("local-llm-panel")) el("local-llm-panel").classList.toggle("hidden", state.aiMode !== "local_llm");
  if (state.aiMode === "local_llm") {
    refreshLocalLlmModels(el("input-local-llm-url")?.value.trim() || state.localLlmUrl).catch(() => {});
  }
  showScreen("screen-ai-mode");
}

el("btn-char-confirm").onclick = () => { if (!state.selectedChar) return; openAiModeScreen(); };

window.addEventListener("keydown", (ev) => {
  if (el("api-error-modal") && !el("api-error-modal").classList.contains("hidden")) {
    if (ev.key === "Escape") {
      ev.preventDefault();
      closeApiErrorPopup();
    }
    return;
  }
  if (!el("save-load-modal").classList.contains("hidden")) {
    if (ev.key === "Escape") el("save-load-modal").classList.add("hidden");
    return;
  }
  if (isAnyNovelPanelOpen()) {
    if (ev.key === "Escape") {
      ev.preventDefault();
      closeAllNovelDrawers();
    }
    return;
  }
  const activeTag = document.activeElement ? document.activeElement.tagName : "";
  if (activeTag === "INPUT" || activeTag === "TEXTAREA" || activeTag === "SELECT") {
    return;
  }
  if (el("screen-char-select").classList.contains("active")) {
    if (ev.key === "ArrowLeft") { state.catIdx--; state.charIdx = 0; renderCharSelector(); }
    else if (ev.key === "ArrowRight") { state.catIdx++; state.charIdx = 0; renderCharSelector(); }
    else if (ev.key === "ArrowUp") { state.charIdx--; renderCharSelector(); }
    else if (ev.key === "ArrowDown") { state.charIdx++; renderCharSelector(); }
    else if (ev.key === "m" || ev.key === "M") { setPlayerGender("M"); }
    else if (ev.key === "w" || ev.key === "W") { setPlayerGender("W"); }
    else if (ev.key === "Enter") { openAiModeScreen(); }
  } else if (el("screen-novel").classList.contains("active")) {
    if ((ev.key === "Enter" || ev.key === " ") && !el("novel-textbox").classList.contains("hidden")) {
      ev.preventDefault();
      advanceNovelTextbox();
    }
  }
});

// ==================== Slide 18: AIの導入方法 ＆ AquesTalkボイス設定 ====================

function describeUserVoiceEntitlement(u, pool, scene = null) {
  if (!state.voiceEnabled) return "🔇 ボイスOFF (¥0)";
  const vMode = scene?.voice_engine_mode || "";
  const vSrc = scene?.voice_entitlement?.source || "";
  if (vMode.startsWith("chara_serif_maker")) return "🔊 キャラセリフメーカー連携";
  if (vSrc === "chara_serif_maker_licensed") {
    return vMode === "synth_placeholder" ? "🔊 連携済 (.so配置待ち)" : "🔊 キャラセリフメーカー連携";
  }
  if (pool?.is_goal_reached) return "🎉 今年度目標達成・無料開放中";
  if (!u) return "🔊 ボイス有効";
  const nowIso = new Date().toISOString();
  if (u.voice_pass_until && u.voice_pass_until > nowIso) return `🔊 パス有効 (${u.voice_pass_until.slice(0, 10)}迄)`;
  if ((u.voice_credits || 0) > 0) return `🔊 ボイス枠 残${u.voice_credits}回`;
  if ((u.voice_trial_left || 0) > 0) return `🔊 無料お試し残${u.voice_trial_left}回`;
  return "🔇 ボイス枠0 (テキスト表示)";
}

function renderVoiceMeterOnAiScreen() {
  const pool = state.voicePool || state.catalog?.voice_pool;
  const u = state.user;
  if (pool) {
    el("vm-bar-fill").style.width = `${pool.progress_pct}%`;
    el("vm-status-badge").textContent = pool.is_goal_reached
      ? "🎉 100%達成（全員無料開放中）"
      : `回収率 ${pool.progress_pct}% (¥${pool.collected_yen.toLocaleString()} / ¥${pool.target_yen.toLocaleString()})`;
    el("vm-caption").textContent = pool.is_goal_reached
      ? "今年度のAquesTalk1ライセンス実費は100%回収完了したため、次期更新まで全プレイヤー無料でフルボイスを利用できます（利益0円）。"
      : `AquesTalk1ライセンス実費（初年度税込¥157,300 / 次年度以降¥107,800）の分担メーターです。100%到達後は自動で徴収停止・全員無料開放されます。現在状態: ${describeUserVoiceEntitlement(u, pool)}`;
  }

  const sel = el("select-initial-voice-plan");
  sel.innerHTML = "";
  const optNone = document.createElement("option");
  optNone.value = "";
  optNone.textContent = pool?.is_goal_reached ? "購入不要（全員無料開放中）" : "今は追加しない（無料お試し枠／保有済み枠で開始）";
  sel.appendChild(optNone);

  if (!pool?.is_goal_reached) {
    (state.catalog?.voice_plans || []).forEach((vp) => {
      const opt = document.createElement("option");
      opt.value = vp.id;
      opt.textContent = `${vp.label} — ${vp.desc}`;
      sel.appendChild(opt);
    });
  }
  sel.disabled = !state.voiceEnabled || Boolean(pool?.is_goal_reached);
}

el("chk-voice-enabled").onchange = async (e) => {
  state.voiceEnabled = e.target.checked;
  el("chk-hud-voice-enabled").checked = state.voiceEnabled;
  await localPost("/local/config", { voice_enabled: state.voiceEnabled });
  renderVoiceMeterOnAiScreen();
};

if (el("btn-redeem-voucher")) {
  el("btn-redeem-voucher").onclick = async () => {
    const codeInput = el("input-supporter-voucher");
    const msgEl = el("voucher-redeem-msg");
    const code = (codeInput?.value || "").trim();
    if (!code) {
      msgEl.textContent = "引換コード（THRENAI-...）を入力してください。";
      return;
    }
    msgEl.textContent = "サポーター引換コードを照合しています…";
    try {
      const res = await apiPost("/api/billing/redeem_voucher", { voucher_code: code });
      state.user = res.user;
      state.voicePool = res.voice_pool;
      codeInput.value = "";
      const g = res.grants || {};
      msgEl.textContent = `🎉 引換完了！ プロンプト+${g.prompts || 0}p / 残高+¥${g.deposit_yen || 0} / ボイス特典が反映されました。`;
      renderVoiceMeterOnAiScreen();
    } catch (err) {
      msgEl.textContent = `⚠️ ${err.message}`;
    }
  };
}

function _resolveSelectedVoicePlanObj() {
  if (!state.voiceEnabled) return null;
  const vid = el("select-initial-voice-plan").value;
  if (!vid) return null;
  return (state.catalog?.voice_plans || []).find((v) => v.id === vid) || null;
}

el("btn-mode-purchase").onclick = async () => {
  unlockAllAudio();
  state.aiMode = "purchase";
  state.selectedVoicePlan = _resolveSelectedVoicePlanObj();
  if (state.user && state.user.prompt_balance > 0 && !state.selectedVoicePlan) {
    startNewNovelSession();
    return;
  }
  state.planPage = 1;
  renderPromptPlans();
  showScreen("screen-prompt-plan");
};

function syncApiKeyModeCardsUI() {
  const selVal = document.querySelector('input[name="apikey-perf-mode"]:checked')?.value || "high_perf";
  if (el("card-mode-highperf")) el("card-mode-highperf").classList.toggle("active", selVal === "high_perf");
  if (el("card-mode-standard")) el("card-mode-standard").classList.toggle("active", selVal === "standard");
}

document.querySelectorAll('input[name="apikey-perf-mode"]').forEach((r) => {
  r.onchange = syncApiKeyModeCardsUI;
});

function _formatLocalLlmOptionLabel(m, recommendedName) {
  const parts = [];
  if (m.size_gb) parts.push(`${m.size_gb}GB`);
  if (m.parameter_size) parts.push(m.parameter_size);
  if (m.is_vision) parts.push("👁️Vision");
  if (m.is_thinking) parts.push("🧠思考");
  if (m.name === recommendedName) parts.push("🌟高性能推奨");
  else if (!m.is_vision && m.size_gb <= 6) parts.push("⚡軽量高速");
  const loadedTag = m.is_loaded ? " [常駐中]" : "";
  return `${m.name}${parts.length ? ` (${parts.join("・")})` : ""}${loadedTag}`;
}

function populateLocalLlmModelSelects(recommendedName = "") {
  const selects = [el("select-local-llm-model"), el("sel-hud-local-llm-model")].filter(Boolean);
  const models = state.localLlmModels || [];
  let chosen = state.localLlmModel || "";
  if (models.length && !models.some((m) => m.name === chosen)) {
    chosen = recommendedName || models[0].name;
    state.localLlmModel = chosen;
  }
  selects.forEach((sel) => {
    sel.innerHTML = "";
    if (!models.length) {
      const opt = document.createElement("option");
      opt.value = "";
      opt.textContent = "モデルが見つかりません（Ollama起動確認）";
      sel.appendChild(opt);
      return;
    }
    models.forEach((m) => {
      const opt = document.createElement("option");
      opt.value = m.name;
      opt.textContent = _formatLocalLlmOptionLabel(m, recommendedName);
      if (m.name === chosen) opt.selected = true;
      sel.appendChild(opt);
    });
  });
}

async function refreshLocalLlmModels(baseUrlOverride = "") {
  const url = (baseUrlOverride || state.localLlmUrl || "http://127.0.0.1:11434").trim().replace(/\/$/, "");
  state.localLlmUrl = url;
  const badge = el("local-llm-status-badge");
  const hudLbl = el("lbl-hud-local-llm-status");
  if (badge) {
    badge.className = "assets-badge";
    badge.textContent = "接続確認中…";
  }
  try {
    const data = await localGet(`/local/local_llm/models?base_url=${encodeURIComponent(url)}`);
    if (data && data.ok && Array.isArray(data.models) && data.models.length > 0) {
      state.localLlmOnline = true;
      state.localLlmModels = data.models;
      populateLocalLlmModelSelects(data.recommended_model || data.models[0].name);
      const statusTxt = `🟢 Ollama接続OK (${data.models.length}モデル検出)`;
      if (badge) {
        badge.className = "assets-badge ok";
        badge.textContent = statusTxt;
      }
      if (hudLbl) {
        hudLbl.style.color = "#86efac";
        hudLbl.textContent = `${statusTxt} ・ ${url}`;
      }
      return data;
    }
    state.localLlmOnline = false;
    state.localLlmModels = [];
    populateLocalLlmModelSelects("");
    const errTxt = (data && data.error) || "モデルが未導入またはOllama未起動です";
    if (badge) {
      badge.className = "assets-badge warn";
      badge.textContent = "🔴 ローカルLLM未検出";
    }
    if (hudLbl) {
      hudLbl.style.color = "#fca5a5";
      hudLbl.textContent = `⚠️ ${errTxt}`;
    }
    return data;
  } catch (err) {
    state.localLlmOnline = false;
    state.localLlmModels = [];
    populateLocalLlmModelSelects("");
    if (badge) {
      badge.className = "assets-badge warn";
      badge.textContent = "🔴 接続エラー";
    }
    if (hudLbl) {
      hudLbl.style.color = "#fca5a5";
      hudLbl.textContent = `⚠️ ${err.message || err}`;
    }
    return { ok: false, models: [], error: String(err) };
  }
}

function _renderTpuStatusBadges(info) {
  const st = String(info?.state || "UNKNOWN").toUpperCase();
  const isUp = st === "READY" || st === "STARTING";
  const label = info?.ok
    ? `${isUp ? "🟢" : "⚪"} ${info.tpu_name || state.tpuName} (${info.accelerator_type || "v6e-4"}): ${st}`
    : `🔴 TPU未接続 (${info?.error ? String(info.error).slice(0, 32) : st})`;
  const b1 = el("tpu-status-badge");
  if (b1) {
    b1.className = `assets-badge ${isUp ? "ok" : (info?.ok ? "" : "warn")}`;
    b1.textContent = label;
  }
  const b2 = el("lbl-hud-tpu-status");
  if (b2) {
    b2.style.color = isUp ? "#86efac" : (info?.ok ? "#cbd5e1" : "#fca5a5");
    b2.textContent = label;
  }
  const pill = el("hud-tpu-status-pill");
  if (pill) {
    pill.textContent = info?.ok ? `☁️ TPU: ${st}` : "☁️ TPU: 未接続";
  }
}

async function refreshTpuStatus() {
  try {
    const q = new URLSearchParams({
      project: state.tpuProject || "toho-studio",
      zone: state.tpuZone || "asia-northeast1-b",
      tpu_name: state.tpuName || "qwen4-bf16-worker",
      bucket: state.tpuBucket || "tohostudio-qwen4-jobs-toho-studio",
    });
    const data = await localGet(`/local/tpu/status?${q.toString()}`);
    state.tpuStatus = data;
    _renderTpuStatusBadges(data);
    return data;
  } catch (err) {
    const fail = { ok: false, state: "ERROR", error: String(err?.message || err) };
    state.tpuStatus = fail;
    _renderTpuStatusBadges(fail);
    return fail;
  }
}

async function startCloudTpuFromUi() {
  _renderTpuStatusBadges({ ok: true, state: "STARTING", tpu_name: state.tpuName, accelerator_type: "v6e-4" });
  const res = await localPost("/local/tpu/start", {
    project: state.tpuProject,
    zone: state.tpuZone,
    tpu_name: state.tpuName,
    bucket: state.tpuBucket,
  }).catch((e) => ({ ok: false, error: String(e?.message || e) }));
  await refreshTpuStatus().catch(() => {});
  return res;
}

async function stopCloudTpuFromUi() {
  _renderTpuStatusBadges({ ok: true, state: "STOPPING", tpu_name: state.tpuName, accelerator_type: "v6e-4" });
  const res = await localPost("/local/tpu/stop", {
    project: state.tpuProject,
    zone: state.tpuZone,
    tpu_name: state.tpuName,
  }).catch((e) => ({ ok: false, error: String(e?.message || e) }));
  await refreshTpuStatus().catch(() => {});
  return res;
}

if (el("btn-mode-local-llm")) {
  el("btn-mode-local-llm").onclick = () => {
    state.aiMode = "local_llm";
    if (el("local-llm-panel")) el("local-llm-panel").classList.remove("hidden");
    refreshLocalLlmModels(el("input-local-llm-url")?.value.trim() || state.localLlmUrl).catch(() => {});
    refreshTpuStatus().catch(() => {});
  };
}

if (el("btn-refresh-tpu")) el("btn-refresh-tpu").onclick = () => refreshTpuStatus();
if (el("btn-hud-refresh-tpu")) el("btn-hud-refresh-tpu").onclick = () => refreshTpuStatus();
if (el("btn-start-tpu")) el("btn-start-tpu").onclick = () => startCloudTpuFromUi();
if (el("btn-hud-start-tpu")) el("btn-hud-start-tpu").onclick = () => startCloudTpuFromUi();
if (el("btn-stop-tpu")) el("btn-stop-tpu").onclick = () => stopCloudTpuFromUi();
if (el("btn-hud-stop-tpu")) el("btn-hud-stop-tpu").onclick = () => stopCloudTpuFromUi();
if (el("hud-tpu-status-pill")) {
  el("hud-tpu-status-pill").onclick = () => openNovelSubDrawer("ai-brain-drawer", renderAiMonitorDrawer);
}
async function setTpuAutoLaunchUnified(flag) {
  state.tpuAutoLaunch = Boolean(flag);
  if (el("chk-local-llm-tpu-auto")) el("chk-local-llm-tpu-auto").checked = state.tpuAutoLaunch;
  if (el("chk-hud-tpu-auto")) el("chk-hud-tpu-auto").checked = state.tpuAutoLaunch;
  await localPost("/local/config", { tpu_auto_launch: state.tpuAutoLaunch }).catch(() => {});
}
if (el("chk-local-llm-tpu-auto")) el("chk-local-llm-tpu-auto").onchange = (e) => setTpuAutoLaunchUnified(e.target.checked);
if (el("chk-hud-tpu-auto")) el("chk-hud-tpu-auto").onchange = (e) => setTpuAutoLaunchUnified(e.target.checked);

if (el("btn-refresh-local-llm")) {
  el("btn-refresh-local-llm").onclick = () => {
    refreshLocalLlmModels(el("input-local-llm-url")?.value.trim() || state.localLlmUrl);
  };
}

async function unloadUnusedLocalModels(keepModel = "") {
  let res = null;
  if (!state.standaloneMode) {
    res = await apiPost("/api/local_llm/unload", {
      base_url: state.localLlmUrl,
      keep_model: keepModel,
    }, 10000).catch(() => null);
  }
  if (!res) {
    res = await localPost("/local/local_llm/unload", {
      base_url: state.localLlmUrl,
      keep_model: keepModel,
    }).catch(() => null);
  }
  await refreshLocalLlmModels(state.localLlmUrl).catch(() => {});
  return res;
}

if (el("btn-unload-local-llm")) {
  el("btn-unload-local-llm").onclick = async () => {
    const keepM = el("select-local-llm-model")?.value || state.localLlmModel || "";
    const res = await unloadUnusedLocalModels(keepM);
    const cnt = res?.unloaded?.length || 0;
    const hint = el("local-llm-model-hint");
    if (hint) {
      hint.textContent = cnt > 0
        ? `🧹 未使用モデル (${res.unloaded.join(", ")}) をメモリから解放しました。`
        : "🧹 解放対象の未使用常駐モデルはありませんでした。";
    }
  };
}

if (el("select-local-llm-threads")) {
  el("select-local-llm-threads").onchange = (e) => {
    state.localLlmThreads = Number(e.target.value) || 4;
    if (el("sel-hud-local-llm-threads")) el("sel-hud-local-llm-threads").value = String(state.localLlmThreads);
    localPost("/local/config", { local_llm_threads: state.localLlmThreads }).catch(() => {});
  };
}

if (el("btn-local-llm-start")) {
  el("btn-local-llm-start").onclick = async () => {
    unlockAllAudio();
    state.aiMode = "local_llm";
    const urlVal = (el("input-local-llm-url")?.value.trim() || state.localLlmUrl || "http://127.0.0.1:11434").replace(/\/$/, "");
    state.localLlmUrl = urlVal;
    let modVal = el("select-local-llm-model")?.value || state.localLlmModel || "";
    if (!modVal) {
      const refreshed = await refreshLocalLlmModels(urlVal);
      modVal = el("select-local-llm-model")?.value || refreshed?.recommended_model || "";
    }
    if (!modVal) {
      alert("ローカルLLM（Ollama）に接続できないか、利用可能なモデルが見つかりません。\nOllamaが起動しているか、URL（既定: http://127.0.0.1:11434）をご確認ください。");
      return;
    }
    state.localLlmModel = modVal;
    if (el("select-local-llm-threads")) {
      state.localLlmThreads = Number(el("select-local-llm-threads").value) || 4;
    }
    if (el("chk-local-llm-high-perf")) {
      state.highPerfMode = el("chk-local-llm-high-perf").checked;
    }
    if (el("chk-local-llm-tpu-auto")) {
      state.tpuAutoLaunch = el("chk-local-llm-tpu-auto").checked;
    }
    if (el("chk-local-llm-bgm-enabled")) {
      state.bgmEnabled = el("chk-local-llm-bgm-enabled").checked;
      stageBgm.enabled = state.bgmEnabled;
    }
    if (el("chk-local-llm-auto-bgm")) {
      state.autoBgmGeneration = el("chk-local-llm-auto-bgm").checked;
    }
    state.selectedVoicePlan = _resolveSelectedVoicePlanObj();
    await localPost("/local/config", {
      local_llm_url: state.localLlmUrl,
      local_llm_model: state.localLlmModel,
      local_llm_threads: state.localLlmThreads,
      tpu_auto_launch: state.tpuAutoLaunch,
      high_perf_mode: state.highPerfMode,
      bgm_enabled: state.bgmEnabled,
      auto_bgm_generation: state.autoBgmGeneration,
    });
    // 使わない大型モデルがRAMに残っていたら自動で解放し、選択モデルを事前ロード(プリウォーム)開始
    unloadUnusedLocalModels(state.localLlmModel)
      .then(() => {
        localPost("/local/local_llm/warmup", {
          base_url: state.localLlmUrl,
          model: state.localLlmModel,
          threads: state.localLlmThreads,
        }).catch(() => {});
      })
      .catch(() => {});
    startNewNovelSession();
  };
}

if (el("btn-apikey-start")) {
  el("btn-apikey-start").onclick = async () => {
    state.aiMode = "local_llm";
    startNewNovelSession();
  };
}

// ==================== Slide 19-24: プロンプト購入・決済フロー ====================

function renderPromptPlans() {
  const plans = (state.catalog?.prompt_plans || []).filter((p) => p.page === state.planPage);
  const counts = state.catalog?.monthly_purchase_counts || {};
  const listEl = el("prompt-plan-list");
  listEl.innerHTML = "";

  plans.forEach((p) => {
    const used = counts[p.id] || 0;
    const reachedLimit = p.monthly_limit !== null && used >= p.monthly_limit;
    const btn = document.createElement("button");
    btn.className = "action-btn";
    btn.disabled = reachedLimit;
    btn.textContent = `${p.prompts.toLocaleString()}prompt : ¥${p.price_yen.toLocaleString()}${reachedLimit ? " (今月上限)" : ""}`;
    btn.title = p.tagline;
    btn.onclick = () => {
      state.selectedPlan = p;
      renderAutoChargePlans();
      showScreen("screen-autocharge");
    };
    listEl.appendChild(btn);
  });

  el("label-plan-page").textContent = `${state.planPage} / 3`;
}

el("btn-plan-prev").onclick = () => { state.planPage = state.planPage > 1 ? state.planPage - 1 : 3; renderPromptPlans(); };
el("btn-plan-next").onclick = () => { state.planPage = state.planPage < 3 ? state.planPage + 1 : 1; renderPromptPlans(); };
el("btn-plan-back").onclick = () => showScreen("screen-ai-mode");

function renderAutoChargePlans() {
  const listEl = el("autocharge-list");
  listEl.innerHTML = "";
  (state.catalog?.auto_charge_plans || []).forEach((ac) => {
    const btn = document.createElement("button");
    btn.className = "action-btn";
    btn.textContent = ac.label;
    btn.onclick = () => {
      state.selectedAutoCharge = ac;
      renderDepositOptions();
      showScreen("screen-deposit");
    };
    listEl.appendChild(btn);
  });
}

el("btn-ac-back").onclick = () => showScreen("screen-prompt-plan");

function renderDepositOptions() {
  const listEl = el("deposit-list");
  listEl.innerHTML = "";
  const neededPrompt = state.selectedPlan ? state.selectedPlan.price_yen : 0;
  const neededVoice = state.selectedVoicePlan ? state.selectedVoicePlan.price_yen : 0;
  const needed = neededPrompt + neededVoice;
  const curDep = state.user ? state.user.deposit_yen : 0;

  (state.catalog?.deposit_options || []).forEach((dep) => {
    const btn = document.createElement("button");
    btn.className = "action-btn";
    const enough = (curDep + dep.net_yen) >= needed;
    btn.disabled = !enough;
    btn.textContent = `${dep.gross_yen}円`;
    btn.title = `手数料差引後の追加残高: ¥${dep.net_yen.toLocaleString()}`;
    btn.onclick = () => {
      state.selectedDeposit = dep;
      renderPurchaseConfirmation();
      showScreen("screen-confirm");
    };
    listEl.appendChild(btn);
  });
}

el("btn-dep-back").onclick = () => showScreen(state.selectedPlan ? "screen-autocharge" : "screen-ai-mode");

function renderPurchaseConfirmation() {
  const p = state.selectedPlan;
  const vp = state.selectedVoicePlan;
  const ac = state.selectedAutoCharge || { id: "none", prompts: 0, price_yen: 0 };
  const dep = state.selectedDeposit;
  const totalPlanCost = (p ? p.price_yen : 0) + (vp ? vp.price_yen : 0);
  el("conf-prompt").textContent = p ? `プロンプト数：${p.prompts}p ¥${p.price_yen.toLocaleString()}` : "プロンプト数：購入なし（GeminiAPIキー指定）";
  el("conf-voice-plan").textContent = vp ? `AquesTalkボイス：${vp.label}` : "AquesTalkボイス：追加なし（無料お試し／既存枠）";
  el("conf-autocharge").textContent = ac.id === "none" ? "オートチャージ：なし" : `オートチャージ：${ac.prompts} ¥${ac.price_yen.toLocaleString()}`;
  el("conf-deposit").textContent = `デジポット代金：¥${dep.gross_yen.toLocaleString()}`;
  el("conf-net-note").textContent = `（決済手数料差引後の実質チャージ額: ¥${dep.net_yen.toLocaleString()} / プラン差引後残高目安: ¥${((state.user?.deposit_yen || 0) + dep.net_yen - totalPlanCost).toLocaleString()}）`;
  el("conf-err").textContent = "";
}

el("btn-conf-back").onclick = () => showScreen("screen-deposit");

function resumePendingPurchase(pending) {
  state.playerName = pending.playerName;
  state.playerKana = pending.playerKana;
  state.playerGender = pending.playerGender;
  state.selectedChar = pending.selectedChar;
  state.aiMode = pending.aiMode || "purchase";
  state.selectedPlan = pending.selectedPlan || null;
  state.selectedVoicePlan = pending.selectedVoicePlan || null;
  state.selectedAutoCharge = pending.selectedAutoCharge || { id: "none", prompts: 0, price_yen: 0 };
  state.selectedDeposit = pending.selectedDeposit;
  state.pendingOrderId = pending.pendingOrderId || "";
  renderPurchaseConfirmation();
  showScreen("screen-confirm");
}

el("btn-conf-paypal").onclick = async () => {
  el("conf-err").textContent = "";
  showLoading("セーブ中…", "購入設定データをローカルへ保存しています…");
  await new Promise((r) => setTimeout(r, 300));

  try {
    const chk = await apiPost("/api/billing/create_checkout", {
      gross_yen: state.selectedDeposit.gross_yen,
      initial_plan_id: state.selectedPlan ? state.selectedPlan.id : "",
      initial_voice_plan_id: state.selectedVoicePlan ? state.selectedVoicePlan.id : "",
      auto_charge_plan_id: state.selectedAutoCharge ? state.selectedAutoCharge.id : "none",
    });
    state.pendingOrderId = chk.order.order_id;

    await localPost("/local/config", {
      pending_purchase: {
        playerName: state.playerName,
        playerKana: state.playerKana,
        playerGender: state.playerGender,
        selectedChar: state.selectedChar,
        aiMode: state.aiMode,
        selectedPlan: state.selectedPlan,
        selectedVoicePlan: state.selectedVoicePlan,
        selectedAutoCharge: state.selectedAutoCharge,
        selectedDeposit: state.selectedDeposit,
        pendingOrderId: state.pendingOrderId,
      },
    });

    await localPost("/local/open_external", { url: chk.order.approve_url });

    showLoading("支払いを確認中…", "PayPalでの支払い完了を待機しています…");
    for (let i = 0; i < 75; i++) {
      await new Promise((r) => setTimeout(r, 1500));
      try {
        const ver = await apiPost("/api/billing/verify_order", { order_id: state.pendingOrderId });
        if (ver.ok) {
          state.user = ver.user;
          if (ver.voice_pool) state.voicePool = ver.voice_pool;
          state.selectedVoicePlan = null;
          await localPost("/local/config", { pending_purchase: null });
          await startNewNovelSession();
          return;
        }
      } catch (_waitErr) {}
    }
    showScreen("screen-confirm");
    el("conf-err").textContent = "支払いの完了が確認できませんでした。やり直す場合はもう一度ボタンを押してください。";
  } catch (err) {
    showScreen("screen-confirm");
    el("conf-err").textContent = err.message;
  }
};

// ==================== Slide 25-32: 会話本編・プレゼン演出・SE再生・性格動的シフト ====================

async function applySceneVisualsFromLocalPC(scene, startWithNarration = false) {
  const bgUrl = localBackgroundUrl(scene.background);
  const bgResp = await fetch(bgUrl);
  if (bgResp.status === 200) {
    const bgBlob = await bgResp.blob();
    el("novel-bg").style.backgroundImage = `url("${setTrackedBlobUrl("bg", bgBlob)}")`;
  } else {
    setTrackedBlobUrl("bg", null);
    el("novel-bg").style.backgroundImage = "";
  }

  const pImg = el("novel-portrait");
  tachiePsdDirector.stopAll(pImg);
  setTrackedBlobUrl("portraitBlink", null);
  clearStaticBeatBlobUrls();
  state._psdRenderedTurn = null;
  const visualGenSeq = (state._visualGenSeq = (state._visualGenSeq || 0) + 1);

  const emoKey = scene.emotion || "normal";
  const blushFlag = Boolean(scene.prefer_blush);
  const fallbackTachieDir = scene.tachie_studio_direction || {
    variation: "通常",
    preset: emoKey === "angry" ? "怒り" : (emoKey === "surprised" ? "驚き" : (emoKey === "sad" ? "泣き顔" : (emoKey === "troubled" ? "困り・焦り" : (emoKey === "smug" ? "強気・睨み" : (emoKey === "yandere" ? "病み" : (blushFlag || emoKey === "blush" ? "照れ" : (emoKey === "smile" ? "微笑み" : "通常"))))))),
    narration_eyes: emoKey === "sad" ? "目閉じ" : "普通目",
    narration_mouth: "口閉じ",
    eyes: emoKey === "angry" || emoKey === "surprised" ? "見開き目" : (emoKey === "troubled" || emoKey === "smug" ? "ジト目" : (emoKey === "sad" ? "目閉じ" : "普通目")),
    mouth: emoKey === "smile" || emoKey === "blush" ? "小口笑い" : (emoKey === "angry" ? "むっ" : "小口開け"),
    brow: emoKey === "angry" ? "怒り" : (emoKey === "sad" ? "泣く" : (emoKey === "troubled" || emoKey === "blush" ? "困る" : "普通")),
    manpu_effects: blushFlag ? ["赤面"] : [],
  };

  const baseProf = getCharColorProfile(state.selectedChar);
  const mergedProf = tachiePsdDirector.buildMergedColorProfile(baseProf, fallbackTachieDir);
  const tod = scene.bg_time_of_day || scene.background?.time_of_day || "day";

  const customChars = (state.localAssets && Array.isArray(state.localAssets.custom_portrait_chars))
    ? state.localAssets.custom_portrait_chars
    : [];
  const curCharNorm = String(state.selectedChar?.name || "").normalize("NFKC").trim();
  const hasUserCustomPortrait = Boolean(
    curCharNorm && customChars.some(( nm ) => String(nm).normalize("NFKC").trim() === curCharNorm)
  );

  // 1. 『東方キャラ立絵スタジオ』ライブPSD組替・リアルタイム感情推移・瞬き・口パク合成
  if (!hasUserCustomPortrait && state.autoTachiePsd) {
    const psdFrames = await tachiePsdDirector.renderTurnPortraits(
      state.selectedChar,
      fallbackTachieDir,
      baseProf,
      scene
    );
    if (psdFrames && (psdFrames.dialogueClosedUrl || psdFrames.narrationUrl)) {
      state._psdRenderedTurn = psdFrames;
      if (psdFrames.rawBlob) state._lastRawPortraitBlob = psdFrames.rawBlob;
      pImg.style.filter = tachieColorEngine.buildCssFilter(mergedProf, tod);
      pImg.style.transform = "";
      pImg.dataset.hasLocal = "1";
      tachiePsdDirector.activatePsdConversation(
        pImg,
        startWithNarration ? "narration" : "dialogue",
        emoKey
      );
      return;
    }
  }

  // 2. PNG / カスタム立ち絵 / 内蔵スターターSVG フォールバック（リアルタイム複数表情推移 ＋ 瞬き合成対応）
  const staticSpecs = window.buildClientExpressionTimeline
    ? window.buildClientExpressionTimeline(scene.dialogue || "", fallbackTachieDir, scene)
    : [{ clause_text: scene.dialogue || "", emotion: emoKey, preset: emoKey, manpu_effects: blushFlag ? ["赤面"] : [], motion: "none" }];

  const sdForSway = scene.stage_direction || {};
  const hasSway = [sdForSway.narration_motion, sdForSway.dialogue_motion, sdForSway.idle_motion].some(
    (m) => m === "sway_slow" || m === "hair_body_sway"
  );
  const buildStaticBeatUrls = async (beatEmo, beatBlush, isPrimaryBeat) => {
    const u = localPortraitUrl(state.selectedChar, beatEmo, beatBlush, false, hasSway);
    const r = await fetch(u);
    if (r.status !== 200) return null;
    const rawB = await r.blob();
    if (isPrimaryBeat) state._lastRawPortraitBlob = rawB;
    const ruledB = await tachieColorEngine.applyRulesToNewBlob(rawB, baseProf);
    const oUrl = isPrimaryBeat
      ? setTrackedBlobUrl("portrait", ruledB || rawB)
      : registerStaticBeatBlobUrl(ruledB || rawB);

    let kUrl = "";
    try {
      const br = await fetch(localPortraitUrl(state.selectedChar, beatEmo, beatBlush, true, hasSway));
      if (br.status === 200) {
        const kb = await br.blob();
        const kr = await tachieColorEngine.applyRulesToNewBlob(kb, baseProf);
        kUrl = isPrimaryBeat
          ? setTrackedBlobUrl("portraitBlink", kr || kb)
          : registerStaticBeatBlobUrl(kr || kb);
      } else {
        const patched = await tachiePsdDirector.buildPatchedBlinkBlob(
          state.selectedChar,
          rawB,
          beatEmo,
          beatBlush,
          baseProf,
          hasUserCustomPortrait
        );
        if (patched) {
          kUrl = isPrimaryBeat
            ? setTrackedBlobUrl("portraitBlink", patched)
            : registerStaticBeatBlobUrl(patched);
        }
      }
    } catch (_e) {}
    return { openUrl: oUrl, blinkUrl: kUrl };
  };

  const sp0 = staticSpecs[0] || { emotion: emoKey, manpu_effects: blushFlag ? ["赤面"] : [] };
  const sp0Blush = Boolean(blushFlag || sp0.emotion === "blush" || (sp0.manpu_effects || []).some((m) => /赤面|照/.test(m)));
  const firstStatic = await buildStaticBeatUrls(sp0.emotion || emoKey, sp0Blush, true);
  if (firstStatic && firstStatic.openUrl) {
    const staticBeats = staticSpecs.map((sp, idx) => ({
      openUrl: idx === 0 ? firstStatic.openUrl : "",
      blinkUrl: idx === 0 ? firstStatic.blinkUrl : "",
      emotion: sp.emotion || emoKey,
      preset: sp.preset || sp.emotion || emoKey,
      clauseText: sp.clause_text || "",
      manpu_effects: sp.manpu_effects || [],
      motion: sp.motion || "none",
    }));

    pImg.style.filter = tachieColorEngine.buildCssFilter(mergedProf, tod);
    pImg.style.transform = mergedProf.flipH ? "scaleX(-1)" : "";
    pImg.dataset.hasLocal = "1";
    tachiePsdDirector.activateStaticConversation(pImg, firstStatic.openUrl, firstStatic.blinkUrl, sp0.emotion || emoKey, staticBeats);

    if (staticSpecs.length > 1) {
      const emoCache = new Map([[`${sp0.emotion || emoKey}_${sp0Blush ? 1 : 0}`, firstStatic]]);
      (async () => {
        for (let bi = 1; bi < staticSpecs.length; bi++) {
          if (visualGenSeq !== state._visualGenSeq) return;
          const sp = staticSpecs[bi];
          const bBlush = Boolean(blushFlag || sp.emotion === "blush" || (sp.manpu_effects || []).some((m) => /赤面|照/.test(m)));
          const cKey = `${sp.emotion || emoKey}_${bBlush ? 1 : 0}`;
          let pair = emoCache.get(cKey);
          if (!pair) {
            pair = await buildStaticBeatUrls(sp.emotion || emoKey, bBlush, false).catch(() => null);
            if (pair) emoCache.set(cKey, pair);
          }
          if (visualGenSeq !== state._visualGenSeq) return;
          if (pair && pair.openUrl && staticBeats[bi]) {
            staticBeats[bi].openUrl = pair.openUrl;
            staticBeats[bi].blinkUrl = pair.blinkUrl;
          }
        }
      })();
    }
  } else {
    setTrackedBlobUrl("portrait", null);
    setTrackedBlobUrl("portraitBlink", null);
    pImg.src = "";
    pImg.dataset.hasLocal = "0";
  }
}

let _toastTimer = null;
function showPersonalityToast(message) {
  const toast = el("personality-toast");
  if (!toast || !message) return;
  toast.textContent = `🎭 ${message}`;
  toast.classList.remove("hidden");
  clearTimeout(_toastTimer);
  _toastTimer = setTimeout(() => {
    toast.classList.add("hidden");
  }, 4200);
}

let _affToastTimer = null;
function showAffectionSwingFeedback(scene) {
  const pill = el("hud-char-stage");
  const swingEl = el("affection-swing-toast");
  const delta = Number(scene?.affection_delta || 0);

  if (pill) {
    pill.classList.remove("aff-surge", "aff-plunge");
    void pill.offsetWidth;
    if (delta >= 10) pill.classList.add("aff-surge");
    else if (delta <= -8) pill.classList.add("aff-plunge");
  }

  if (!swingEl || delta === 0) {
    if (swingEl) swingEl.classList.add("hidden");
    return;
  }

  const sign = delta > 0 ? `+${delta}` : String(delta);
  const reason = scene?.affection_reason ? ` — ${scene.affection_reason}` : "";
  if (delta >= 16) {
    swingEl.textContent = `💘 親密度 大急上昇！ ${sign}%${reason}`;
    swingEl.className = "affection-swing-toast up";
  } else if (delta > 0) {
    swingEl.textContent = `💗 親密度 UP ${sign}%${reason}`;
    swingEl.className = "affection-swing-toast up";
  } else if (delta <= -16) {
    swingEl.textContent = `💔 親密度 大暴落… ${sign}%${reason}`;
    swingEl.className = "affection-swing-toast down";
  } else {
    swingEl.textContent = `💧 親密度 DOWN ${sign}%${reason}`;
    swingEl.className = "affection-swing-toast down";
  }

  clearTimeout(_affToastTimer);
  _affToastTimer = setTimeout(() => {
    swingEl.classList.add("hidden");
  }, 4600);
}

async function captureSimulatorScreenSnapshot(selectedChoice, offeredChoices) {
  try {
    const cvs = state._screenCaptureCanvas;
    const isLocalLlm = state.aiMode === "local_llm";
    const w = isLocalLlm ? 480 : 640;
    const h = isLocalLlm ? 270 : 360;
    cvs.width = w;
    cvs.height = h;
    const ctx = cvs.getContext("2d");

    // 1. 背景描画
    ctx.fillStyle = "#0f172a";
    ctx.fillRect(0, 0, w, h);
    if (blobTracker.bg) {
      await new Promise((resolve) => {
        const bi = new Image();
        bi.onload = () => {
          ctx.drawImage(bi, 0, 0, w, h);
          resolve();
        };
        bi.onerror = () => resolve();
        bi.src = blobTracker.bg;
      });
    }

    // 2. 現在の立ち絵をステージ拡大率・オフセット反映で描画
    const pImg = el("novel-portrait");
    if (pImg && pImg.src && pImg.complete && (pImg.naturalWidth || pImg.width)) {
      const sd = state.currentScene?.stage_direction || {};
      const scale = Number(sd.dialogue_scale || 1.0);
      const pw = pImg.naturalWidth || pImg.width || 520;
      const ph = pImg.naturalHeight || pImg.height || 900;
      const drawH = h * 0.92 * scale;
      const drawW = (pw / Math.max(1, ph)) * drawH;
      const dx = (w - drawW) * 0.5 + (Number(sd.offset_x || 0) / 100) * w;
      const dy = h - drawH + (Number(sd.offset_y || 0) / 100) * h;
      ctx.drawImage(pImg, dx, dy, drawW, drawH);
    }

    // 3. HUDステータスバー＆現在のセリフ・選択肢オーバーレイ描画
    ctx.fillStyle = "rgba(15, 23, 42, 0.76)";
    ctx.fillRect(0, 0, w, 28);
    ctx.fillStyle = "#f8fafc";
    ctx.font = "bold 11px sans-serif";
    const sc = state.currentScene || {};
    ctx.fillText(
      `${sc.speaker_name || ""} | ${sc.relationship_stage || ""} (♥${sc.affection ?? 15}%) | 性格:${(sc.active_personality_names || []).join("・") || "原作準拠"}`,
      10,
      18
    );

    ctx.fillStyle = "rgba(15, 23, 42, 0.82)";
    ctx.fillRect(0, h - 98, w, 98);
    ctx.fillStyle = "#fde047";
    ctx.font = "bold 11px sans-serif";
    ctx.fillText(`直前セリフ: ${String(sc.dialogue || "").slice(0, 48)}`, 10, h - 80);

    (offeredChoices || []).slice(0, 4).forEach((ch, idx) => {
      const isPicked = ch === selectedChoice;
      ctx.fillStyle = isPicked ? "#38bdf8" : "#cbd5e1";
      ctx.font = `${isPicked ? "bold " : ""}10.5px sans-serif`;
      ctx.fillText(`${isPicked ? "▶[選択]" : "  [候補]"} ${idx + 1}. ${String(ch).slice(0, 46)}`, 12, h - 62 + idx * 15);
    });

    const dataUrl = cvs.toDataURL("image/jpeg", 0.68);
    return dataUrl.includes(",") ? dataUrl.split(",")[1] : "";
  } catch (_err) {
    return "";
  }
}

function buildUiScreenState(selectedChoice, offeredChoices) {
  const sc = state.currentScene || {};
  return {
    portrait_state: {
      variation: state._psdRenderedTurn?.variation || sc.tachie_studio_direction?.variation || "通常",
      emotion: sc.emotion || "normal",
      prefer_blush: Boolean(sc.prefer_blush),
      tachie_direction: sc.tachie_studio_direction || {},
      distance_preset: sc.stage_direction?.distance_preset || "normal",
      dialogue_scale: sc.stage_direction?.dialogue_scale || 1.0,
      screen_effect: sc.stage_direction?.screen_effect || "none",
    },
    status_hud: {
      turn_index: sc.turn_index || 0,
      affection: sc.affection ?? 15,
      relationship_stage: sc.relationship_stage || "知人",
      aphrodisiac_level: clampAphrodisiacLevel(state.aphrodisiacLevel),
      personality_mode: state.personalityMode,
      active_personality_names: sc.active_personality_names || [],
      bgm_mood: state.currentBgmMood || "calm_shrine",
      voice_enabled: state.voiceEnabled,
    },
    recent_affection_deltas: state.recentAffectionDeltas.slice(-5),
    offered_choices: offeredChoices || [],
    selected_choice: selectedChoice || "",
  };
}

async function triggerAsyncAiBgmGeneration(bgmDir, cacheKey, screenSnapB64 = "", isManual = false) {
  if ((!state.bgmEnabled && !isManual) || !bgmDir) return;
  if (isManual && !state.bgmEnabled) {
    state.bgmEnabled = true;
    stageBgm.enabled = true;
    await localPost("/local/config", { bgm_enabled: true }).catch(() => {});
  }
  const sc = state.currentScene || {};
  const dlgCtx = `${sc.narration || ""} ${sc.dialogue || ""}`.trim();
  try {
    const res = await withAiBusy("シーンに合わせてAI作曲中…", () =>
      apiPost("/api/game/generate_audio", {
        kind: "bgm",
        title: bgmDir.bgm_title || "",
        prompt_en: bgmDir.bgm_prompt_en || "",
        dialogue_context: dlgCtx,
        mood: bgmDir.bgm_mood || "calm_shrine",
        tempo_bpm: bgmDir.tempo_bpm || 96,
        lead_instrument: bgmDir.lead_instrument || "",
        musical_scale: bgmDir.musical_scale || "",
        preferred_model: bgmDir.ai_bgm_model || "lyria-3-clip-preview",
        screen_snapshot_b64: screenSnapB64,
        ai_mode: state.aiMode,
        user_gemini_api_key: state.userGeminiKey,
        local_llm_url: state.localLlmUrl,
        local_llm_model: state.localLlmModel,
      })
    );
    if (res && res.ok && res.audio_base64) {
      const resolvedTitle = res.title || bgmDir.bgm_title || "AI作曲BGM";
      state.currentBgmTitle = resolvedTitle;
      if (sc.bgm_direction) {
        sc.bgm_direction.bgm_title = resolvedTitle;
        sc.bgm_direction.ai_bgm_model = res.used_model || sc.bgm_direction.ai_bgm_model;
      }
      stageBgm.registerAndPlayAiBgmBase64(
        cacheKey,
        bgmDir.bgm_mood || "calm_shrine",
        res.audio_base64,
        res.mime_type || "audio/wav",
        res.used_model || "ai_composer",
        resolvedTitle
      );

      // 生成されたBGMをPCローカルへ自動保存して以降のターンでもAI選曲＆手動選択可能にする
      localPost("/local/assets/save_generated_bgm", {
        name: resolvedTitle,
        mood: bgmDir.bgm_mood || "calm_shrine",
        mime_type: res.mime_type || "audio/wav",
        audio_base64: res.audio_base64,
      })
        .then(async (saved) => {
          if (saved && saved.ok && saved.bgm) {
            state.currentBgmId = saved.bgm.bgm_id || "";
            const st = await localGet("/local/assets/status").catch(() => null);
            if (st && st.ok) updateAssetsBadge(st);
          }
        })
        .catch(() => {});

      updateSeHudButton();
      if (!el("ai-brain-drawer").classList.contains("hidden")) {
        renderAiMonitorDrawer();
      }
    } else if (isManual && res && res.error) {
      throw new Error(res.error);
    }
  } catch (err) {
    if (isManual) {
      showApiErrorPopup({
        actionLabel: `シーン連動BGM『${bgmDir.bgm_title || bgmDir.bgm_mood || "AI作曲"}』の生成`,
        error: err,
        retryFn: () => triggerAsyncAiBgmGeneration(bgmDir, cacheKey, screenSnapB64, isManual),
      });
    } else {
      console.warn("[StageBgm] Background AI BGM skipped, keeping synth BGM:", err?.message || err);
    }
  }
}

function applyManualBgmSelection(lockValue) {
  state.bgmManualLock = lockValue || "";
  if (!state.bgmManualLock) {
    if (state.currentScene) applySceneAudioAndBgm(state.currentScene);
    updateSeHudButton();
    return;
  }
  if (state.bgmManualLock.startsWith("local:")) {
    const bgmId = state.bgmManualLock.slice(6);
    const found = (state.localAssets?.bgm_tracks || []).find((t) => t.bgm_id === bgmId);
    const title = found?.name || "ローカルBGM";
    const mood = found?.mood || state.currentBgmMood || "calm_shrine";
    state.currentBgmId = bgmId;
    state.currentBgmMood = mood;
    state.currentBgmTitle = title;
    stageBgm.playLocalTrack(bgmId, title, mood);
  } else if (state.bgmManualLock.startsWith("builtin:")) {
    const mood = state.bgmManualLock.slice(8);
    const cat = (window.BUILTIN_BGM_CATALOG || {})[mood] || { title: mood, tempo: 96, lead: "piano", scale: "japanese_in_sen" };
    state.currentBgmId = "";
    state.currentBgmMood = mood;
    state.currentBgmTitle = cat.title;
    stageBgm.applyMood(mood, cat.tempo || 96, "", {
      leadInstrument: cat.lead,
      musicalScale: cat.scale,
      title: cat.title,
      forceSynth: true,
    });
  }
  updateSeHudButton();
}

function applySceneAudioAndBgm(scene) {
  if (Array.isArray(scene.custom_se_recipes) && scene.custom_se_recipes.length > 0) {
    stageSound.registerCustomSeRecipes(scene.custom_se_recipes);
  }
  if (state.bgmManualLock) {
    applyManualBgmSelection(state.bgmManualLock);
    return;
  }
  const bgmDir = scene.bgm_direction;
  if (!bgmDir || !bgmDir.bgm_mood) return;

  const action = bgmDir.bgm_action || "select_builtin";
  const curInfo = stageBgm.getCurrentInfo ? stageBgm.getCurrentInfo() : {};
  const isAlreadyPlayingSomething = curInfo.source && curInfo.source !== "none" && curInfo.source !== "stopped";

  if (action === "keep" && isAlreadyPlayingSomething) {
    updateSeHudButton();
    return;
  }

  state.currentBgmMood = bgmDir.bgm_mood;
  state.currentBgmTitle = bgmDir.bgm_title || "";

  if (action === "select_local" && bgmDir.bgm_id) {
    state.currentBgmId = bgmDir.bgm_id;
    stageBgm.playLocalTrack(bgmDir.bgm_id, bgmDir.bgm_title || "所持BGM", bgmDir.bgm_mood);
    updateSeHudButton();
    return;
  }

  state.currentBgmId = "";
  const cacheKey = `${state.selectedChar?.char_id || "ch"}_${bgmDir.bgm_mood}_${bgmDir.bgm_title || ""}`;
  stageBgm.applyMood(bgmDir.bgm_mood, bgmDir.tempo_bpm || 96, cacheKey, {
    leadInstrument: bgmDir.lead_instrument || "",
    musicalScale: bgmDir.musical_scale || "",
    title: bgmDir.bgm_title || "",
  });
  updateSeHudButton();

  const canAiCompose = Boolean(
    state.autoBgmGeneration &&
    (action === "generate_ai_bgm" || bgmDir.should_generate_ai_bgm) &&
    !stageBgm.hasCachedAiBgm(cacheKey)
  );
  if (canAiCompose) {
    triggerAsyncAiBgmGeneration(bgmDir, cacheKey, "", false);
  }
}

async function startNewNovelSession() {
  if (!state.selectedChar) return;
  // 画面を切り替えず、左上の読み込み円マークを表示して開始処理を実行
  try {
    await withAiBusy(`${state.selectedChar.name}との会話を準備中…`, async () => {
      if (state.standaloneMode && state.serverUrl) {
        try {
          const probe = await fetchWithTimeout(`${state.serverUrl}/api/health`, {}, 3500);
          if (probe.ok) {
            state.standaloneMode = false;
          }
        } catch (_e) {}
      }
      if (state.selectedVoicePlan && state.user && state.user.deposit_yen >= state.selectedVoicePlan.price_yen) {
        const vpRes = await apiPost("/api/billing/purchase_voice_plan", { voice_plan_id: state.selectedVoicePlan.id });
        state.user = vpRes.user;
        state.voicePool = vpRes.voice_pool;
        state.selectedVoicePlan = null;
      }

      // 最新ローカル背景一覧が空または古い場合は開始前に再取得して全ロケーション背景を確実に渡す
      if (!state.localAssets || !Array.isArray(state.localAssets.backgrounds) || state.localAssets.backgrounds.length <= 120) {
        const freshAssets = await localGet("/local/assets/status").catch(() => null);
        if (freshAssets && freshAssets.ok) updateAssetsBadge(freshAssets);
      }
      resetNovelVisualStageState();

      const res = await apiPost("/api/game/start", {
        char_id: state.selectedChar.char_id,
        player_name: state.playerName,
        player_kana: state.playerKana,
        player_gender: state.playerGender,
        ai_mode: state.aiMode,
        high_perf_mode: isHighPerfActive(),
        voice_enabled: state.voiceEnabled,
        user_gemini_api_key: state.userGeminiKey,
        local_llm_url: state.localLlmUrl,
        local_llm_model: state.localLlmModel,
        local_llm_threads: state.localLlmThreads,
        tpu_auto_launch: state.tpuAutoLaunch,
        tpu_project: state.tpuProject,
        tpu_zone: state.tpuZone,
        tpu_name: state.tpuName,
        tpu_bucket: state.tpuBucket,
        aphrodisiac_level: clampAphrodisiacLevel(state.aphrodisiacLevel),
        available_backgrounds: state.localAssets?.backgrounds || [],
        available_sound_effects: state.localAssets?.sound_effects || [],
        available_bgm_tracks: state.localAssets?.bgm_tracks || [],
      });

      state.sessionId = `sess_${state.selectedChar.char_id}_${Date.now()}`;
      resetSessionApiUsageCounter();
      state.history = [];
      state.recentAffectionDeltas = [];
      state.currentBgmMood = "";
      state.currentBgmId = "";
      state.currentBgmTitle = "";
      state.bgmManualLock = "";
      state.personalityMode = "auto";
      state.pinnedPersonalityIds = [];
      state.customPersonalityNote = "";

      if (res.user) state.user = res.user;
      if (res.voice_pool) state.voicePool = res.voice_pool;
      closeAllNovelDrawers();
      await presentScene(res.scene, null, true);
    });
  } catch (err) {
    showApiErrorPopup({
      actionLabel: `${state.selectedChar.name}との物語開始`,
      error: err,
      retryFn: () => startNewNovelSession(),
    });
  }
}

function refreshHudPills(scene) {
  if (scene) {
    const d = Number(scene.affection_delta || 0);
    const dTag = d > 0 ? ` ▲+${d}%` : (d < 0 ? ` ▼${d}%` : "");
    el("hud-char-stage").textContent = `${scene.relationship_stage} (♥ ${scene.affection}%${dTag})`;
    const pNames = scene.active_personality_names || [];
    const modeIcon = state.personalityMode === "locked" ? "🔒" : (state.personalityMode === "hybrid" ? "📌" : "🔄");
    el("hud-personality").textContent = pNames.length
      ? `${modeIcon} ${pNames.join("・")}`
      : `${modeIcon} 原作準拠`;
  }

  const aiBtn = el("btn-open-ai-brain");
  const aiSpan = el("hud-ai-brain");
  if (aiBtn && aiSpan) {
    const hpOn = isHighPerfActive();
    aiBtn.classList.toggle("high-perf-on", hpOn || state.aiMode === "local_llm");
    const orch = scene?.ai_orchestration;
    if (state.aiMode === "local_llm") {
      const tCnt = Number(state.localLlmThreads || 4);
      const ecoTag = tCnt <= 2 ? "🌱超エコ" : (tCnt <= 3 ? "🍃エコ" : `${tCnt}T`);
      const hpTag = hpOn ? "🌟高性能" : "標準";
      aiSpan.textContent = `🖥️ ${state.localLlmModel || "Ollama"}・${hpTag}・${ecoTag}`;
    } else if (hpOn && orch && orch.dialogue_model && orch.dialogue_model !== "prologue_canon") {
      const shortModel = String(orch.dialogue_model_label || orch.dialogue_model).replace("Gemini 4 ", "");
      aiSpan.textContent = `${shortModel} [${String(orch.thinking_level || "med").toUpperCase()}]`;
    } else if (hpOn) {
      aiSpan.textContent = "高性能AI: ON";
    } else {
      aiSpan.textContent = "標準AI";
    }
  }

  el("hud-voice-status").textContent = describeUserVoiceEntitlement(state.user, state.voicePool, scene);
  if (state.aiMode === "local_llm") {
    el("hud-balance").textContent = `🖥️ ローカルLLM (${state.localLlmModel || "Ollama"} / ¥0)`;
  } else if (state.aiMode === "purchase" && state.user) {
    el("hud-balance").textContent = `残 ${state.user.prompt_balance}p / ¥${state.user.deposit_yen.toLocaleString()}`;
  } else if (state.user) {
    el("hud-balance").textContent = `APIキー指定 (残高 ¥${state.user.deposit_yen.toLocaleString()})`;
  } else {
    el("hud-balance").textContent = state.userGeminiKey ? "Gemini APIキー利用中" : "ローカルデモモード (¥0)";
  }
  refreshApiCostHudElements();
  syncAphrodisiacUI();
}

function refreshApiCostHudElements() {
  const pill = el("hud-api-cost-pill");
  const fxPill = el("hud-fx-rate-pill");
  const navBadge = el("hud-api-cost-badge");
  const hasKey = Boolean(state.userGeminiKey && state.userGeminiKey.trim());
  const curRate = getEffectiveUsdJpyRate();
  const isManualRate = state.apiUsageLedger?.rate_mode === "manual";
  const rateSrcLbl = state.apiUsageLedger?.rate_source_label || "AI・リアルタイム為替自動取得";
  const rateUpdAt = state.apiUsageLedger?.rate_updated_at || "";

  if (fxPill) {
    fxPill.textContent = `${isManualRate ? "📌" : "🤖"} $1 = ¥${curRate.toFixed(2)}`;
    fxPill.title = `${rateSrcLbl}${rateUpdAt ? ` (${rateUpdAt}更新)` : ""} — クリックで詳細・最新レート取得`;
  }
  const sessUsd = Number(state.sessionApiUsage?.costUsd || 0);
  const monthUsd = Number(state.apiUsageLedger?.this_month?.cost_usd || 0);
  const todayUsd = Number(state.apiUsageLedger?.today?.cost_usd || 0);
  const allUsd = Number(state.apiUsageLedger?.all_time?.cost_usd || 0);
  const isFreeTier = getEffectiveBillingTier() === "free_tier";

  const sessYenStr = formatJpySmart(sessUsd);
  const monthYenStr = formatJpySmart(Math.max(monthUsd, sessUsd));

  if (state.aiMode === "local_llm") {
    if (pill) {
      pill.textContent = "¥0.00 (ローカルLLM)";
      pill.title = `Ubuntu ローカルLLM (${state.localLlmModel || "Ollama"}) 利用中のためAPI課金は発生しません`;
    }
    if (navBadge) navBadge.textContent = "¥0.00 (ローカル)";
    return;
  }

  if (state.aiMode === "purchase") {
    if (pill) {
      pill.textContent = allUsd > 0 ? `APIキー未使用 (累計 ${formatJpySmart(allUsd)})` : "プロンプト購入モード";
      pill.title = "現在はプロンプト購入モードのためAPIキー課金は発生しません（クリックで過去のAPIキー利用履歴を確認）";
    }
    if (navBadge) navBadge.textContent = allUsd > 0 ? `累計 ${formatJpySmart(allUsd)}` : "¥0.00";
    return;
  }

  if (!hasKey) {
    if (pill) {
      pill.textContent = "¥0.00 (APIキー未設定)";
      pill.title = "APIキー未設定（ローカルデモ動作のため課金 ¥0）";
    }
    if (navBadge) navBadge.textContent = "¥0.00";
    return;
  }

  if (isFreeTier) {
    const labelTxt = `無料枠 ¥0 (参考 ${sessYenStr})`;
    if (pill) {
      pill.textContent = labelTxt;
      pill.title = `AI Studio無料枠設定中 — 従量換算参考: 今回 ${sessYenStr} (${formatUsdSmart(sessUsd)}) / 今月 ${monthYenStr}（クリックで詳細）`;
    }
    if (navBadge) navBadge.textContent = `無料枠 (参考${sessYenStr})`;
  } else {
    const labelTxt = `今回 ${sessYenStr} / 今月 ${monthYenStr}`;
    if (pill) {
      pill.textContent = labelTxt;
      pill.title = `今回: ${sessYenStr} (${formatUsdSmart(sessUsd)}) / 本日: ${formatJpySmart(Math.max(todayUsd, sessUsd))} / 今月: ${monthYenStr} / 累計: ${formatJpySmart(Math.max(allUsd, sessUsd))}（クリックで明細を開く）`;
    }
    if (navBadge) navBadge.textContent = `今回 ${sessYenStr}`;
  }
}

async function presentScene(scene, playerChoiceMade, startWithNarration = false) {
  await ensureSceneJapaneseTranslation(scene).catch(() => false);
  state.currentScene = scene;
  if (typeof scene.affection_delta === "number" && scene.turn_index > 0) {
    state.recentAffectionDeltas.push(scene.affection_delta);
  }
  state.currentAudioB64 = scene.audio_wav_base64 || "";
  setAudioBlobFromBase64(state.currentAudioB64);

  const willStartNarration = Boolean(scene.narration && (startWithNarration || scene.narration.length > 0));
  await applySceneVisualsFromLocalPC(scene, willStartNarration);
  applySceneAudioAndBgm(scene);
  refreshHudPills(scene);
  showAffectionSwingFeedback(scene);

  if (scene.personality_changed && scene.personality_shift_reason) {
    showPersonalityToast(scene.personality_shift_reason);
  }
  if (!el("ai-brain-drawer").classList.contains("hidden")) {
    renderAiMonitorDrawer();
  }

  await localPost("/local/save_turn", {
    session_id: state.sessionId,
    turn_index: scene.turn_index,
    player_choice: playerChoiceMade || "",
    setup: {
      char_id: state.selectedChar.char_id,
      player_name: state.playerName,
      player_kana: state.playerKana,
      player_gender: state.playerGender,
      ai_mode: state.aiMode,
      high_perf_mode: state.highPerfMode,
      local_llm_url: state.localLlmUrl,
      local_llm_model: state.localLlmModel,
      aphrodisiac_level: clampAphrodisiacLevel(state.aphrodisiacLevel),
    },
    scene: { ...scene, audio_wav_base64: undefined },
    audio_wav_base64: state.currentAudioB64,
  });

  state.history.push({
    turn_index: scene.turn_index,
    player_choice: playerChoiceMade || "",
    narration: scene.narration,
    dialogue: scene.dialogue,
    affection: scene.affection,
    personality_names: scene.active_personality_names || [],
  });

  el("wedding-banner").classList.add("hidden");
  showScreen("screen-novel");

  stagePresenter.setDirection(scene.stage_direction);

  const pImg = el("novel-portrait");
  const hasPortrait = pImg.dataset.hasLocal === "1";

  if (willStartNarration) {
    state.subStep = "narration";
    if (hasPortrait) {
      pImg.classList.remove("hidden");
      tachiePsdDirector.setConversationPhase(pImg, "narration");
    } else {
      pImg.classList.add("hidden");
    }
    stagePresenter.applyStep("narration", true);
    renderTextbox(scene.narration, false);
  } else {
    state.subStep = "dialogue";
    if (hasPortrait) {
      pImg.classList.remove("hidden");
      tachiePsdDirector.setConversationPhase(pImg, "dialogue", { crossfade: false });
    }
    stagePresenter.applyStep("dialogue", true);
    renderTextbox(scene.dialogue, true);
    await startDialogueVoiceAndExpressionSync();
  }
  saveRuntimeSnapshot("screen-novel");
}

function getCurrentDialogueBeatsForUi() {
  const summary = tachiePsdDirector.getDialogueBeatsSummary ? tachiePsdDirector.getDialogueBeatsSummary() : [];
  if (summary.length >= 2 && summary.every((b) => b.clause_text)) {
    return summary;
  }
  const sc = state.currentScene;
  if (sc && sc.dialogue && window.buildClientExpressionTimeline) {
    return window.buildClientExpressionTimeline(sc.dialogue, sc.tachie_studio_direction || {}, sc);
  }
  return [];
}

function clearDialogueTimelineHighlight() {
  const txt = el("novel-text-content");
  if (!txt) return;
  txt.classList.remove("timeline-playing");
  txt.querySelectorAll(".dlg-beat").forEach((sp) => {
    sp.classList.remove("beat-upcoming", "beat-current", "beat-done");
  });
}

let _readingHighlightEndTimer = null;

function handleRealtimeDialogueBeatChange(beatIdx, beatObj, totalBeats) {
  const txt = el("novel-text-content");
  if (txt && totalBeats >= 2) {
    const spans = txt.querySelectorAll(".dlg-beat");
    if (spans.length === totalBeats) {
      txt.classList.add("timeline-playing");
      spans.forEach((sp, idx) => {
        sp.classList.toggle("beat-done", idx < beatIdx);
        sp.classList.toggle("beat-current", idx === beatIdx);
        sp.classList.toggle("beat-upcoming", idx > beatIdx);
      });
    }
  }
  if (beatIdx > 0 && stagePresenter && typeof stagePresenter.playBeatMicroMotion === "function") {
    stagePresenter.playBeatMicroMotion(beatObj?.motion || "none", beatObj?.preset || beatObj?.emotion || "");
  }
  if (el("ai-brain-drawer") && !el("ai-brain-drawer").classList.contains("hidden")) {
    renderAiMonitorDrawer();
  }
}

async function startDialogueVoiceAndExpressionSync() {
  clearTimeout(_readingHighlightEndTimer);
  const sc = state.currentScene;
  const beats = getCurrentDialogueBeatsForUi();
  const hasAudioCandidate = Boolean(
    state.voiceEnabled && (state.currentAudioUrl || state.currentAudioB64 || sc?.dialogue)
  );
  if (hasAudioCandidate) {
    const played = await playCurrentVoice();
    if (played) return;
  }
  tachiePsdDirector.startReadingExpressionTimeline(handleRealtimeDialogueBeatChange);
  if (beats.length >= 2) {
    const totalReadMs = beats.reduce((acc, b) => acc + Math.max(1150, Math.min(2450, String(b.clause_text || "").length * 95)), 400);
    _readingHighlightEndTimer = setTimeout(() => {
      clearDialogueTimelineHighlight();
    }, totalReadMs);
  }
}

function detectNonJapaneseUiText(text) {
  const inner = String(text || "").trim().replace(/^[「『"'\s]+|[」』"'\s]+$/g, "");
  if (!inner) return false;
  const hira = (inner.match(/[\u3040-\u309f]/g) || []).length;
  const kata = (inner.match(/[\u30a0-\u30ff]/g) || []).length;
  const cjk = (inner.match(/[\u4e00-\u9fff]/g) || []).length;
  // 簡体字・中国語特有の頻出文字（JIS/cp932に存在しない文字のみ）
  if (/[这们说请为对时还过开关倾选项动让给现经样见发问题长头边进么吗吧啦咱别刚虽离论仅马显确实应该须够许简彻极较种终难岂纵尝务宁际类辈态灵艺胜败毁兴强宽远东红爱乐惊吓帮记读带买卖诺跃你]/.test(inner)) {
    return true;
  }
  const safeAscii = new Set(["BGM", "SE", "OK", "NG", "HP", "MP", "AI", "PC", "LLM", "PDF", "PSD", "WAV", "MP3", "URL", "API"]);
  const latinWords = (inner.match(/[A-Za-z]{3,}/g) || []).filter((w) => !safeAscii.has(w.toUpperCase()));
  if (latinWords.length > 0) return true;
  if (cjk >= 2 && (hira + kata) === 0) return true;
  if (cjk >= 4 && hira === 0) return true;
  return false;
}

async function ensureSceneJapaneseTranslation(scene) {
  if (!scene) return false;
  const chList = Array.isArray(scene.choices) ? scene.choices : [];
  const needNar = detectNonJapaneseUiText(scene.narration);
  const needDlg = detectNonJapaneseUiText(scene.dialogue);
  const needChIdx = chList.map((c) => detectNonJapaneseUiText(c));
  if (!needNar && !needDlg && !needChIdx.some(Boolean)) return false;

  const payload = {
    texts: [scene.narration || "", scene.dialogue || "", ...chList],
    char_name: scene.speaker_name || state.selectedChar?.name || "",
    player_name: state.playerName || "",
    force: false,
  };
  let res = null;
  if (!state.standaloneMode) {
    res = await apiPost("/api/translate", payload, 8000).catch(() => null);
  }
  if (!res || !Array.isArray(res.items)) {
    res = await localPost("/local/translate", payload).catch(() => null);
  }
  if (!res || !Array.isArray(res.items) || !res.any_translated) return false;

  const items = res.items;
  const prevInfo = scene.translation_info || {};
  const nextInfo = {
    translated: Boolean(prevInfo.translated),
    engine: res.engine || prevInfo.engine || "google_gtx",
    source_lang: res.source_lang || prevInfo.source_lang || "auto",
    narration_original: prevInfo.narration_original || "",
    dialogue_original: prevInfo.dialogue_original || "",
    choices_original: Array.isArray(prevInfo.choices_original) ? [...prevInfo.choices_original] : chList.map(() => ""),
  };

  let changed = false;
  if (items[0]?.was_translated && items[0].translated) {
    nextInfo.narration_original = nextInfo.narration_original || items[0].original;
    scene.narration = items[0].translated;
    nextInfo.translated = true;
    changed = true;
  }
  if (items[1]?.was_translated && items[1].translated) {
    nextInfo.dialogue_original = nextInfo.dialogue_original || items[1].original;
    scene.dialogue = items[1].translated;
    nextInfo.translated = true;
    changed = true;
  }
  chList.forEach((_, idx) => {
    const it = items[2 + idx];
    if (it?.was_translated && it.translated) {
      nextInfo.choices_original[idx] = nextInfo.choices_original[idx] || it.original;
      scene.choices[idx] = it.translated;
      nextInfo.translated = true;
      changed = true;
    }
  });
  if (changed) {
    scene.translation_info = nextInfo;
  }
  return changed;
}

function renderTextbox(text, isDialogue) {
  clearTimeout(_readingHighlightEndTimer);
  el("novel-choices-wrap").classList.add("hidden");
  const box = el("novel-textbox");
  const txt = el("novel-text-content");
  const sub = el("novel-translation-sub");
  box.classList.remove("hidden");
  txt.classList.remove("timeline-playing");

  const beats = isDialogue ? getCurrentDialogueBeatsForUi() : [];
  if (isDialogue && beats.length >= 2 && beats.map((b) => b.clause_text).join("") === text) {
    txt.innerHTML = "";
    beats.forEach((b, idx) => {
      const sp = document.createElement("span");
      sp.className = `dlg-beat ${idx === 0 ? "beat-current" : "beat-upcoming"}`;
      sp.dataset.beatIdx = String(idx);
      sp.textContent = b.clause_text;
      txt.appendChild(sp);
    });
  } else {
    txt.textContent = text;
  }

  if (sub) {
    const tInfo = state.currentScene?.translation_info;
    const origTxt = isDialogue ? (tInfo?.dialogue_original || "") : (tInfo?.narration_original || "");
    if (state.showTranslationOriginal && origTxt && origTxt !== text) {
      sub.textContent = `🌐 日本語訳（原文: ${origTxt}）`;
      sub.classList.remove("hidden");
    } else {
      sub.textContent = "";
      sub.classList.add("hidden");
    }
  }

  if (isDialogue) {
    const col = resolveCharacterDialogueColor(
      state.selectedChar,
      state.currentScene?.speaker_name || "",
      state.currentScene?.speaker_color || ""
    );
    txt.style.setProperty("--dialogue-color", col);
  } else {
    txt.style.removeProperty("--dialogue-color");
  }
  txt.classList.toggle("is-narration", !isDialogue);
  txt.classList.toggle("is-dialogue", isDialogue);
}

function advanceNovelTextbox() {
  unlockAllAudio();
  const sc = state.currentScene;
  if (!sc) return;

  if (state.subStep === "narration") {
    state.subStep = "dialogue";
    const pImg = el("novel-portrait");
    if (pImg.dataset.hasLocal === "1") {
      pImg.classList.remove("hidden");
      tachiePsdDirector.setConversationPhase(pImg, "dialogue", { crossfade: true });
    }
    stagePresenter.applyStep("dialogue", true);
    renderTextbox(sc.dialogue, true);
    saveRuntimeSnapshot("screen-novel");
    startDialogueVoiceAndExpressionSync();
    return;
  }

  if (state.subStep === "dialogue") {
    clearTimeout(_readingHighlightEndTimer);
    clearDialogueTimelineHighlight();
    const vPlayer = el("voice-player");
    if (!vPlayer || vPlayer.paused || vPlayer.ended) {
      tachiePsdDirector.finishTimelineToFinalBeat(true);
    }
    if (sc.is_wedding_goal) {
      el("wedding-msg").textContent = `${sc.speaker_name}と${state.playerName}は幻想郷で結婚式を挙げ、永遠の絆を結びました！`;
      el("wedding-banner").classList.remove("hidden");
      return;
    }
    state.subStep = "choices";
    el("novel-textbox").classList.add("hidden");
    renderChoices(sc.choices || []);
    saveRuntimeSnapshot("screen-novel");
  }
}

el("novel-textbox").onclick = advanceNovelTextbox;

function renderChoices(choices) {
  const wrapOuter = el("novel-choices-wrap");
  const wrap = el("novel-choices");
  wrap.innerHTML = "";
  wrap.classList.toggle("four-cols", choices.length >= 4);

  const tensionBar = el("choices-tension-bar");
  if (tensionBar) {
    if (isHighPerfActive() && state.aiMode === "local_llm") {
      const curM = (state.localLlmModels || []).find((m) => m.name === state.localLlmModel);
      const visLbl = curM?.is_vision ? "👁️画面読取＆思考自動判定" : "📊UI状態読取＆演出フル連動";
      tensionBar.textContent = `🌟 ローカルLLM 高性能リアリティモード稼働中（${state.localLlmModel || "Ollama"} / ${visLbl} / ¥0）— 選択肢ひとつで親密度が -35%〜+30% 激しく乱高下します`;
    } else {
      tensionBar.textContent = isHighPerfActive()
        ? "🌟 高性能リアリティモード稼働中（画面読取＆Gemini 4自動思考判定 / 自由記述なし）— 選択肢ひとつで親密度が -35%〜+30% 激しく乱高下します"
        : "⚖️ 選択肢のみで進行（自由記述なし）— ヒロインの表情・性格・距離感を読んで選んでください（親密度が乱高下します）";
    }
  }

  const origChoices = state.currentScene?.translation_info?.choices_original || [];
  choices.forEach((chText, idx) => {
    const btn = document.createElement("button");
    btn.className = "choice-btn";
    const mainSpan = document.createElement("span");
    mainSpan.className = "choice-btn-main";
    mainSpan.textContent = chText;
    btn.appendChild(mainSpan);
    const origCh = origChoices[idx] || "";
    if (state.showTranslationOriginal && origCh && origCh !== chText) {
      const subSpan = document.createElement("span");
      subSpan.className = "choice-btn-trans-sub";
      subSpan.textContent = `🌐 原文: ${origCh}`;
      btn.appendChild(subSpan);
    }
    btn.onclick = () => selectChoice(chText);
    wrap.appendChild(btn);
  });

  wrapOuter.classList.remove("hidden");
}

async function selectChoice(choiceText) {
  unlockAllAudio();
  const sc = state.currentScene;
  if (!sc) return;
  const offeredChoices = [...(sc.choices || [])];
  document.querySelectorAll(".choice-btn").forEach((b) => (b.disabled = true));

  const busyMsg = state.aiMode === "local_llm"
    ? `ローカルLLM (${state.localLlmModel || "Ollama"}) が返答を生成中…（初回モデル読込時は1〜2分かかる場合があります）`
    : "AI応答を生成中…";
  const turnTimeoutMs = state.aiMode === "local_llm" ? 420000 : 105000;

  try {
    await withAiBusy(busyMsg, async () => {
      const hpOn = isHighPerfActive();
      let screenSnapshotB64 = "";
      let uiScreenState = {};
      let tachieCaps = {};

      if (hpOn) {
        tachiePsdDirector.ensureEyesOpenForCapture();
        [screenSnapshotB64, tachieCaps] = await Promise.all([
          captureSimulatorScreenSnapshot(choiceText, offeredChoices),
          tachiePsdDirector.getCapabilitiesForChar(state.selectedChar),
        ]);
        uiScreenState = buildUiScreenState(choiceText, offeredChoices);
      }

      const res = await apiPost("/api/game/turn", {
        char_id: state.selectedChar.char_id,
        player_name: state.playerName,
        player_kana: state.playerKana,
        player_gender: state.playerGender,
        turn_index: sc.turn_index + 1,
        selected_choice: choiceText,
        offered_choices: offeredChoices,
        is_free_input: false,
        history: state.history,
        current_affection: sc.affection,
        active_personality_ids: sc.active_personality_ids || [],
        personality_mode: state.personalityMode,
        pinned_personality_ids: state.pinnedPersonalityIds,
        custom_personality_note: state.customPersonalityNote,
        current_bg_id: sc.background ? sc.background.bg_id : "",
        current_bgm_id: state.currentBgmId,
        current_bgm_mood: state.currentBgmMood,
        allow_paid_bg_generation: false,
        auto_bg_generation: state.autoBgGeneration,
        auto_bgm_generation: state.autoBgmGeneration,
        ai_mode: state.aiMode,
        high_perf_mode: hpOn,
        voice_enabled: state.voiceEnabled,
        user_gemini_api_key: state.userGeminiKey,
        local_llm_url: state.localLlmUrl,
        local_llm_model: state.localLlmModel,
        local_llm_threads: state.localLlmThreads,
        tpu_auto_launch: state.tpuAutoLaunch,
        tpu_project: state.tpuProject,
        tpu_zone: state.tpuZone,
        tpu_name: state.tpuName,
        tpu_bucket: state.tpuBucket,
        aphrodisiac_level: clampAphrodisiacLevel(state.aphrodisiacLevel),
        screen_snapshot_b64: screenSnapshotB64,
        ui_screen_state: uiScreenState,
        tachie_capabilities: tachieCaps,
        available_backgrounds: state.localAssets?.backgrounds || [],
        available_sound_effects: state.localAssets?.sound_effects || [],
        available_bgm_tracks: state.localAssets?.bgm_tracks || [],
      }, turnTimeoutMs);
      if (res.user) state.user = res.user;
      if (res.voice_pool) state.voicePool = res.voice_pool;
      if (res.scene.generated_bg_webp_base64) {
        const saved = await localPost("/local/assets/save_generated_bg", {
          bg_id: res.scene.background.bg_id,
          name: res.scene.background.name,
          ext: res.scene.background.ext || "webp",
          image_webp_base64: res.scene.generated_bg_webp_base64,
        });
        if (saved.background) res.scene.background = saved.background;
        const st = await localGet("/local/assets/status");
        updateAssetsBadge(st);
      }
      await presentScene(res.scene, choiceText, Boolean(res.scene.narration));
    });
  } catch (err) {
    document.querySelectorAll(".choice-btn").forEach((b) => (b.disabled = false));
    showApiErrorPopup({
      actionLabel: `選択肢『${choiceText}』のプロンプト送信`,
      error: err,
      retryFn: () => selectChoice(choiceText),
    });
  }
}

function setAudioBlobFromBase64(b64) {
  if (!b64) {
    setTrackedBlobUrl("audio", null);
    state.currentAudioUrl = "";
    return;
  }
  try {
    const bin = atob(b64);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const blob = new Blob([bytes], { type: "audio/wav" });
    state.currentAudioUrl = setTrackedBlobUrl("audio", blob);
  } catch (_e) {
    state.currentAudioUrl = `data:audio/wav;base64,${b64}`;
  }
}

let _unlockAudioProbe = null;
let _voiceSynthInFlight = false;

function unlockAllAudio() {
  stageSound.unlock();
  if (state.audioUnlocked) return;
  state.audioUnlocked = true;
  try {
    // voice-player 本体をミュート・pause すると直後の playCurrentVoice() と競合して再生中断されるため専用ダミー要素でアンロックする
    if (!_unlockAudioProbe) {
      _unlockAudioProbe = new Audio("data:audio/wav;base64,UklGRigAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQQAAAAAAA==");
      _unlockAudioProbe.volume = 0.0;
      _unlockAudioProbe.muted = true;
    }
    const p = _unlockAudioProbe.play();
    if (p && typeof p.then === "function") {
      p.then(() => { _unlockAudioProbe.pause(); }).catch(() => {});
    }
  } catch (_e) {}
}

async function synthesizeCurrentSceneVoiceOnDemand() {
  const sc = state.currentScene;
  if (!sc || !sc.dialogue || _voiceSynthInFlight) return "";
  _voiceSynthInFlight = true;
  try {
    const res = await apiPost("/api/game/synthesize_voice", {
      char_id: state.selectedChar?.char_id || "reimu",
      speaker_name: sc.speaker_name || state.selectedChar?.name || "",
      dialogue: sc.dialogue || "",
      aquestalk_koe: sc.aquestalk_koe || "",
      serif_spd_delta: sc.serif_spd_delta || 0,
      serif_fsc_delta: sc.serif_fsc_delta || 0,
      voice_maker_direction: sc.voice_maker_direction || null,
      player_name: state.playerName || "",
      player_kana: state.playerKana || "",
    }, 30000);
    if (res && res.ok && res.audio_wav_base64) {
      state.currentAudioB64 = res.audio_wav_base64;
      if (res.aquestalk_koe) sc.aquestalk_koe = res.aquestalk_koe;
      if (res.voice_engine_mode) sc.voice_engine_mode = res.voice_engine_mode;
      if (Array.isArray(res.segment_timings) && res.segment_timings.length) {
        sc.voice_maker_direction = Object.assign({}, sc.voice_maker_direction || {}, {
          segment_timings: res.segment_timings,
        });
      }
      setAudioBlobFromBase64(res.audio_wav_base64);
      refreshHudPills(sc);
      return state.currentAudioUrl;
    }
  } catch (err) {
    console.warn("[Voice] On-demand synthesis failed:", err?.message || err);
  } finally {
    _voiceSynthInFlight = false;
  }
  return "";
}

async function playCurrentVoice(customUrl = "") {
  if (!state.voiceEnabled && !customUrl) return false;
  const player = el("voice-player");
  const pImg = el("novel-portrait");
  if (!player) return false;

  if (customUrl) state.currentAudioUrl = customUrl;
  let src = customUrl || state.currentAudioUrl || (state.currentAudioB64 ? `data:audio/wav;base64,${state.currentAudioB64}` : "");
  if (!src && state.voiceEnabled && state.currentScene?.dialogue) {
    src = await synthesizeCurrentSceneVoiceOnDemand();
  }
  if (!src) return false;

  player.onended = null;
  player.onerror = null;
  try {
    player.pause();
  } catch (_e) {}
  player.muted = false;
  player.volume = 1.0;
  player.src = src;
  player.load();

  pImg.classList.add("speaking");
  stageBgm.setDucked(true);
  if (state._psdRenderedTurn && state.autoTachiePsd) {
    tachiePsdDirector.startLipSync(pImg, player);
  }
  const segTimings = state.currentScene?.voice_maker_direction?.segment_timings || null;
  tachiePsdDirector.startAudioSyncedExpressionTimeline(
    pImg,
    player,
    segTimings,
    handleRealtimeDialogueBeatChange
  );

  const finishVoice = (completedNaturally = false) => {
    pImg.classList.remove("speaking");
    stageBgm.setDucked(false);
    tachiePsdDirector.stopLipSync(pImg);
    if (completedNaturally) {
      tachiePsdDirector.finishTimelineToFinalBeat(true);
    }
    clearDialogueTimelineHighlight();
  };
  player.onended = () => finishVoice(true);
  player.onerror = () => {
    console.warn("[Voice] Audio element decode/playback error on src:", src.slice(0, 64));
    finishVoice(false);
  };
  try {
    await player.play();
    return true;
  } catch (err) {
    if (err && err.name === "AbortError") {
      return true;
    }
    console.warn("[Voice] play() rejected:", err?.name, err?.message || err);
    finishVoice(false);
    return false;
  }
}

el("btn-replay-voice").onclick = () => {
  unlockAllAudio();
  if (state.currentScene) {
    if (state.subStep === "dialogue") {
      renderTextbox(state.currentScene.dialogue, true);
    }
    stagePresenter.setDirection(state.currentScene.stage_direction);
    stagePresenter.applyStep("dialogue", true);
  }
  startDialogueVoiceAndExpressionSync();
};

el("btn-toggle-bgm").onclick = async () => {
  unlockAllAudio();
  state.bgmEnabled = !state.bgmEnabled;
  stageBgm.setEnabled(state.bgmEnabled);
  updateSeHudButton();
  await localPost("/local/config", { bgm_enabled: state.bgmEnabled });
};

el("btn-toggle-se").onclick = async () => {
  unlockAllAudio();
  state.seEnabled = !state.seEnabled;
  updateSeHudButton();
  await localPost("/local/config", { se_enabled: state.seEnabled });
};

el("btn-open-stage-studio").onclick = async () => {
  closeAllNovelDrawers();
  await localPost("/local/open_stage_studio", {});
};

el("btn-wedding-restart").onclick = () => {
  resetNovelVisualStageState();
  clearRuntimeSnapshot();
  bootSequence();
};

async function executeAiBackgroundGeneration(title, defaultDesc) {
  const sc = state.currentScene || {};
  const suggestedTitle = sc.background?.keyword || sc.background?.name || "幻想郷の情景";
  try {
    await withAiBusy("背景AI画像を生成中…", async () => {
      const tod = sc.bg_time_of_day || sc.background?.time_of_day || "day";
      const res = await apiPost("/api/game/generate_background", {
        scene_title: suggestedTitle,
        prompt_en: sc.suggest_new_bg_prompt && title === defaultDesc ? sc.suggest_new_bg_prompt : title,
        time_of_day: tod === "any" ? "day" : tod,
        dialogue_context: `${sc.narration || ""} ${sc.dialogue || ""}`.trim(),
        ai_mode: state.aiMode,
        user_gemini_api_key: state.userGeminiKey,
        local_llm_url: state.localLlmUrl,
        local_llm_model: state.localLlmModel,
      });
      if (res.user) {
        state.user = res.user;
        refreshHudPills(state.currentScene);
      }
      if (res.background && res.image_webp_base64) {
        const saved = await localPost("/local/assets/save_generated_bg", {
          bg_id: res.background.bg_id,
          name: res.background.name,
          ext: res.background.ext || "webp",
          image_webp_base64: res.image_webp_base64,
        });
        const bgMeta = saved.background || res.background;
        state.currentScene.background = bgMeta;
        const st = await localGet("/local/assets/status");
        updateAssetsBadge(st);
        await applySceneVisualsFromLocalPC(state.currentScene, state.subStep === "narration");
      }
    });
  } catch (err) {
    showApiErrorPopup({
      actionLabel: `背景AI生成『${title.slice(0, 36)}』`,
      error: err,
      retryFn: () => executeAiBackgroundGeneration(title, defaultDesc),
    });
  }
}

// 会話内容に忠実なAI新規オリジナル背景生成
el("btn-new-bg").onclick = async () => {
  closeAllNovelDrawers();
  const sc = state.currentScene || {};
  const suggestedTitle = sc.background?.keyword || sc.background?.name || "幻想郷の情景";
  const defaultDesc = sc.suggest_new_bg_prompt
    ? `${suggestedTitle} (${sc.suggest_new_bg_prompt.slice(0, 70)})`
    : suggestedTitle;
  const title = prompt(
    "現在の会話内容に合わせて生成したい背景シーンを入力してください（空欄以外のそのままOKで現在の会話場面を忠実にAI生成します）:",
    defaultDesc
  );
  if (!title) return;
  await executeAiBackgroundGeneration(title, defaultDesc);
};

// ==================== 🎭 会話連動＆手動 性格変更ドロワー ====================

function getPersonalitiesCatalogList() {
  return (state.catalog && state.catalog.personalities) || [];
}

function renderPersonalityDrawer() {
  const allP = getPersonalitiesCatalogList();
  const q = (el("input-pers-search").value || "").trim().toLowerCase();

  document.querySelectorAll('input[name="pers-mode"]').forEach((r) => {
    r.checked = r.value === state.personalityMode;
  });
  el("input-custom-pers-note").value = state.customPersonalityNote || "";

  const activeIds = state.personalityMode === "auto"
    ? (state.currentScene?.active_personality_ids || [])
    : state.pinnedPersonalityIds;

  const selectedNames = activeIds
    .map((id) => allP.find((p) => p.id === id)?.name)
    .filter(Boolean);
  const modeLbl = state.personalityMode === "locked" ? "手動固定" : (state.personalityMode === "hybrid" ? "1つ目固定＋会話連動" : "会話連動で自動変化");
  el("pers-selected-bar").textContent = `モード: ${modeLbl} ／ 適用中: ${selectedNames.length ? selectedNames.join("・") : "原作準拠"}`;

  const wrap = el("personality-chip-list");
  wrap.innerHTML = "";
  allP
    .filter((p) => !q || p.name.toLowerCase().includes(q) || (p.kana || "").includes(q) || (p.category || "").toLowerCase().includes(q))
    .forEach((p) => {
      const btn = document.createElement("button");
      const isSel = activeIds.includes(p.id);
      btn.className = `pers-chip${isSel ? " selected" : ""}`;
      btn.innerHTML = `<div>${p.id}. ${p.name}</div><div style="font-size:10px;opacity:.75">${p.category || ""}</div>`;
      btn.title = p.description || p.behavior_pattern || "";
      btn.onclick = () => togglePersonalityChip(p);
      wrap.appendChild(btn);
    });
}

async function togglePersonalityChip(pObj) {
  unlockAllAudio();
  stageSound.playSe("sparkle_twinkle", 0.55);
  let ids = state.personalityMode === "auto"
    ? [...(state.currentScene?.active_personality_ids || [])]
    : [...state.pinnedPersonalityIds];

  if (ids.includes(pObj.id)) {
    ids = ids.filter((x) => x !== pObj.id);
  } else {
    if (ids.length >= 2) ids.shift();
    ids.push(pObj.id);
  }

  // チップを手動クリックした際、autoモードならその性格を初期ベースとしてセットし、hybrid/lockedならピン留めリストも更新
  state.pinnedPersonalityIds = [...ids];
  const allP = getPersonalitiesCatalogList();
  const names = ids.map((id) => allP.find((x) => x.id === id)?.name).filter(Boolean);

  if (state.currentScene) {
    state.currentScene.active_personality_ids = ids;
    state.currentScene.active_personality_names = names;
    refreshHudPills(state.currentScene);
    await persistCurrentPersonalityToSave();
  }
  renderPersonalityDrawer();
}

async function persistCurrentPersonalityToSave() {
  if (!state.sessionId || !state.currentScene) return;
  await localPost("/local/saves/update_personality", {
    session_id: state.sessionId,
    turn_index: state.currentScene.turn_index,
    active_personality_ids: state.currentScene.active_personality_ids || [],
    active_personality_names: state.currentScene.active_personality_names || [],
    personality_mode: state.personalityMode,
    pinned_personality_ids: state.pinnedPersonalityIds,
    custom_personality_note: state.customPersonalityNote,
  });
}

document.querySelectorAll('input[name="pers-mode"]').forEach((radio) => {
  radio.onchange = async (e) => {
    state.personalityMode = e.target.value;
    if (state.personalityMode !== "auto" && !state.pinnedPersonalityIds.length && state.currentScene?.active_personality_ids?.length) {
      state.pinnedPersonalityIds = [...state.currentScene.active_personality_ids];
    }
    refreshHudPills(state.currentScene);
    renderPersonalityDrawer();
    await persistCurrentPersonalityToSave();
  };
});

el("input-custom-pers-note").onchange = async (e) => {
  state.customPersonalityNote = e.target.value.trim();
  await persistCurrentPersonalityToSave();
};
el("input-pers-search").oninput = () => renderPersonalityDrawer();

el("btn-open-personality").onclick = () => {
  openNovelSubDrawer("personality-drawer", renderPersonalityDrawer);
};
el("btn-close-personality").onclick = () => closeAllNovelDrawers();

// ==================== 🧪 媚薬（シチュエーション・難易度調整 -100%〜+100%） ====================

function clampAphrodisiacLevel(val) {
  const n = Math.round(Number(val));
  if (!Number.isFinite(n)) return 0;
  return Math.max(-100, Math.min(100, n));
}

function calcAphrodisiacInitialAffection(level) {
  const lvl = clampAphrodisiacLevel(level);
  if (lvl === 0) return 15;
  if (lvl < 0) return Math.max(0, Math.min(14, Math.round(15 * (1 + lvl / 100))));
  return Math.max(16, Math.min(96, Math.round(15 + 80 * (lvl / 100))));
}

function describeAphrodisiacLevel(level) {
  const lvl = clampAphrodisiacLevel(level);
  const sign = lvl > 0 ? `+${lvl}%` : `${lvl}%`;
  const initAff = calcAphrodisiacInitialAffection(lvl);
  if (lvl <= -70) {
    return {
      level: lvl,
      sign,
      theme: "despair",
      badge: `💔 ${sign} ・ 絶望・修羅場`,
      shortBadge: `💔 ${sign} 絶望`,
      pillText: `💔 ${sign} (絶望・超高難度)`,
      desc: `${sign}：激しい喧嘩・不倫/裏切り疑惑・深い不信など暗い感情が強く強調される超高難度ルート（開始時 親密度 ${initAff}%）。`,
    };
  }
  if (lvl < 0) {
    return {
      level: lvl,
      sign,
      theme: "hard",
      badge: `⛈️ ${sign} ・ 波乱・ハード`,
      shortBadge: `⛈️ ${sign} 波乱`,
      pillText: `⛈️ ${sign} (波乱・ハード)`,
      desc: `${sign}：すれ違い・誤解・疑念や不機嫌さが増し、攻略難易度が高くなるシチュエーション（開始時 親密度 ${initAff}%）。`,
    };
  }
  if (lvl === 0) {
    return {
      level: 0,
      sign: "0%",
      theme: "normal",
      badge: "⚖️ 0% ・ 標準",
      shortBadge: "0% 標準",
      pillText: "⚖️ 0% (従来どおり)",
      desc: "0%：従来どおりの標準バランス（初期親密度 15%）で遊べます。",
    };
  }
  if (lvl < 70) {
    return {
      level: lvl,
      sign,
      theme: "sweet",
      badge: `💗 ${sign} ・ 甘々ブースト`,
      shortBadge: `💗 ${sign} 甘々`,
      pillText: `💗 ${sign} (甘々ブースト)`,
      desc: `${sign}：好意やときめきが増幅され、距離が縮まりやすい甘い恋愛シチュエーション（開始時 親密度 ${initAff}%）。`,
    };
  }
  return {
    level: lvl,
    sign,
    theme: "wedding_cheat",
    badge: `💍 ${sign} ・ 結婚式直前`,
    shortBadge: `💍 ${sign} 結婚式直前`,
    pillText: `💍 ${sign} (結婚式チート)`,
    desc: `${sign}：あとひと押しで結婚式になるチート的シチュエーション！深く愛されプロポーズ待ち状態（開始時 親密度 ${initAff}%）。`,
  };
}

function syncAphrodisiacUI() {
  const info = describeAphrodisiacLevel(state.aphrodisiacLevel);
  const lvlStr = String(info.level);

  ["rng-aph-char", "rng-aph-aimode", "rng-aph-drawer"].forEach((id) => {
    const inp = el(id);
    if (inp && inp.value !== lvlStr) inp.value = lvlStr;
  });
  if (el("inp-aph-drawer-num") && document.activeElement !== el("inp-aph-drawer-num")) {
    el("inp-aph-drawer-num").value = lvlStr;
  }

  ["lbl-aph-char-badge", "lbl-aph-aimode-badge", "lbl-aph-drawer-badge"].forEach((id) => {
    if (el(id)) el(id).textContent = info.badge;
  });
  ["lbl-aph-char-desc", "lbl-aph-aimode-desc", "lbl-aph-drawer-desc"].forEach((id) => {
    if (el(id)) el(id).textContent = info.desc;
  });

  document.querySelectorAll(".aphrodisiac-card").forEach((card) => {
    card.setAttribute("data-aph-theme", info.theme);
  });
  document.querySelectorAll(".aph-preset-btn").forEach((btn) => {
    const v = Number(btn.getAttribute("data-aph-set"));
    btn.classList.toggle("active", v === info.level);
  });

  const pill = el("hud-aphrodisiac-pill");
  if (pill) {
    pill.textContent = info.pillText;
    pill.classList.toggle("aph-neg", info.level < 0);
    pill.classList.toggle("aph-pos", info.level > 0);
  }
  const navBadge = el("hud-aphrodisiac-badge");
  if (navBadge) {
    navBadge.textContent = info.shortBadge;
  }
}

let _aphSaveTimer = null;

function setAphrodisiacLevel(val, opts = {}) {
  const { persist = true, notify = false } = opts;
  const clamped = clampAphrodisiacLevel(val);
  const changed = state.aphrodisiacLevel !== clamped;
  state.aphrodisiacLevel = clamped;
  syncAphrodisiacUI();
  saveRuntimeSnapshot();

  if (persist) {
    clearTimeout(_aphSaveTimer);
    _aphSaveTimer = setTimeout(() => {
      localPost("/local/config", { aphrodisiac_level: state.aphrodisiacLevel }).catch(() => {});
    }, 180);
  }
  if (notify && changed && el("screen-novel")?.classList.contains("active")) {
    const info = describeAphrodisiacLevel(clamped);
    showPersonalityToast(`🧪 媚薬を ${info.badge} に変更しました（次のターンから反映）`);
  }
}

["rng-aph-char", "rng-aph-aimode", "rng-aph-drawer"].forEach((id) => {
  const inp = el(id);
  if (!inp) return;
  inp.oninput = (e) => setAphrodisiacLevel(e.target.value, { persist: true, notify: false });
  inp.onchange = (e) => setAphrodisiacLevel(e.target.value, { persist: true, notify: id === "rng-aph-drawer" });
});

if (el("inp-aph-drawer-num")) {
  el("inp-aph-drawer-num").onchange = (e) => {
    setAphrodisiacLevel(e.target.value, { persist: true, notify: true });
  };
}

if (el("btn-aph-reset-zero")) {
  el("btn-aph-reset-zero").onclick = () => {
    setAphrodisiacLevel(0, { persist: true, notify: true });
  };
}

document.querySelectorAll(".aph-preset-btn").forEach((btn) => {
  btn.onclick = () => {
    const v = Number(btn.getAttribute("data-aph-set"));
    const inNovel = Boolean(el("screen-novel")?.classList.contains("active"));
    setAphrodisiacLevel(v, { persist: true, notify: inNovel });
  };
});

if (el("btn-open-aphrodisiac")) {
  el("btn-open-aphrodisiac").onclick = () => {
    openNovelSubDrawer("aphrodisiac-drawer", syncAphrodisiacUI);
  };
}
if (el("hud-aphrodisiac-pill")) {
  el("hud-aphrodisiac-pill").onclick = () => {
    openNovelSubDrawer("aphrodisiac-drawer", syncAphrodisiacUI);
  };
}
if (el("btn-close-aphrodisiac")) {
  el("btn-close-aphrodisiac").onclick = () => closeAllNovelDrawers();
}
if (el("btn-aph-restart-prologue")) {
  el("btn-aph-restart-prologue").onclick = async () => {
    const info = describeAphrodisiacLevel(state.aphrodisiacLevel);
    const cname = state.selectedChar?.name || "このキャラクター";
    if (!confirm(`現在の媚薬設定（${info.badge}）で、${cname}との物語をプロローグから新しく始めますか？\n（これまでの会話はセーブデータに残ります）`)) {
      return;
    }
    closeAllNovelDrawers();
    await startNewNovelSession();
  };
}

// ==================== 📂 全画面共通 セーブデータ読込・管理モーダル ====================

async function openSaveLoadModal(preselectSessionId = "") {
  unlockAllAudio();
  const modal = el("save-load-modal");
  modal.classList.remove("hidden");
  const data = await localGet("/local/saves");
  const sessions = data.sessions || [];
  const targetSid = preselectSessionId || state.sessionId || (sessions[0] ? sessions[0].session_id : "");
  renderSaveSessionsList(sessions, targetSid);
}

function renderSaveSessionsList(sessions, selectSid = "") {
  const listEl = el("save-sessions-list");
  listEl.innerHTML = "";
  if (!sessions.length) {
    listEl.innerHTML = `<div class="save-item" style="cursor:default;opacity:.8">保存されたセーブデータはまだありません。「外部セーブ読込」から .zip / .json をインポートすることも可能です。</div>`;
    el("save-turns-heading").textContent = "会話ターン詳細";
    el("save-turns-detail-list").innerHTML = "";
    return;
  }

  sessions.forEach((s) => {
    const div = document.createElement("div");
    div.className = `save-item${s.session_id === selectSid ? " save-card-active" : ""}`;
    const pTxt = (s.active_personality_names || []).length ? ` / 🎭 ${s.active_personality_names.join("・")}` : "";
    const dt = (s.updated_at || "").replace("T", " ").slice(0, 16);
    div.innerHTML = `
      <div><strong>${s.char_name || s.char_id}</strong> × プレイヤー: <strong>${s.player_name}</strong></div>
      <div style="font-size:12px;color:#93c5fd;margin-top:2px">会話 #${s.latest_turn} (${s.turn_count || s.latest_turn + 1}ターン) ・ ♥${s.affection}% (${s.relationship_stage})${pTxt}</div>
      ${s.preview_dialogue ? `<div style="font-size:11px;opacity:.82;margin-top:3px">${s.preview_dialogue}</div>` : ""}
      <div style="font-size:11px;opacity:.65;margin-top:2px">保存日時: ${dt}</div>
      <div class="save-item-actions">
        <button class="save-mini-btn" data-act="resume">▶ 最新から再開</button>
        <button class="save-mini-btn alt" data-act="inspect">📜 ターン一覧・巻き戻し</button>
        <button class="save-mini-btn alt" data-act="export">📦 ZIP書出</button>
        <button class="save-mini-btn danger" data-act="delete">🗑 削除</button>
      </div>
    `;

    div.querySelector('[data-act="resume"]').onclick = async (ev) => {
      ev.stopPropagation();
      el("save-load-modal").classList.add("hidden");
      await resumeSavedSession(s.session_id);
    };
    div.querySelector('[data-act="inspect"]').onclick = (ev) => {
      ev.stopPropagation();
      inspectSessionTurns(s.session_id, s.char_name);
      document.querySelectorAll("#save-sessions-list .save-item").forEach((x) => x.classList.remove("save-card-active"));
      div.classList.add("save-card-active");
    };
    div.querySelector('[data-act="export"]').onclick = (ev) => {
      ev.stopPropagation();
      window.open(`/local/saves/export?session_id=${encodeURIComponent(s.session_id)}`, "_blank");
    };
    div.querySelector('[data-act="delete"]').onclick = async (ev) => {
      ev.stopPropagation();
      if (!confirm(`「${s.char_name} × ${s.player_name} (会話#${s.latest_turn})」のセーブデータを削除しますか？`)) return;
      const res = await localPost("/local/saves/delete", { session_id: s.session_id });
      renderSaveSessionsList(res.sessions || [], "");
    };
    div.onclick = () => {
      inspectSessionTurns(s.session_id, s.char_name);
      document.querySelectorAll("#save-sessions-list .save-item").forEach((x) => x.classList.remove("save-card-active"));
      div.classList.add("save-card-active");
    };
    listEl.appendChild(div);
  });

  if (selectSid) {
    const found = sessions.find((x) => x.session_id === selectSid) || sessions[0];
    if (found) inspectSessionTurns(found.session_id, found.char_name);
  }
}

async function inspectSessionTurns(sessionId, charName = "") {
  state.inspectingSaveId = sessionId;
  el("save-turns-heading").textContent = `📜 ${charName || sessionId} の全ターン履歴`;
  const data = await localGet(`/local/saves?session_id=${encodeURIComponent(sessionId)}`);
  const turns = data.turns || [];
  const wrap = el("save-turns-detail-list");
  wrap.innerHTML = "";

  turns.slice().reverse().forEach((t, revIdx) => {
    const isLatest = revIdx === 0;
    const sc = t.scene || {};
    const sd = sc.stage_direction || {};
    const pNames = (sc.active_personality_names || []).join("・");
    const div = document.createElement("div");
    div.className = "save-item";
    div.innerHTML = `
      <div><strong>会話 #${t.turn_index}</strong> (♥${sc.affection}% / ${sc.relationship_stage}${pNames ? ` / 🎭${pNames}` : ""}) <span style="font-size:11px;color:#38bdf8">🎬${Math.round((sd.dialogue_scale || 1) * 100)}%</span></div>
      ${t.player_choice ? `<div style="font-size:11px;color:#fde047;margin:2px 0">あなた: ${t.player_choice}</div>` : ""}
      <div style="margin-top:2px">${sc.dialogue || ""}</div>
      <div class="save-item-actions">
        <button class="save-mini-btn" data-tact="load">${isLatest ? "▶ この最新ターンから再開" : "⏪ ここまで巻き戻して再開"}</button>
        ${!isLatest ? `<button class="save-mini-btn alt" data-tact="branch">🌿 別セーブに分岐して再開</button>` : ""}
        ${t.saved_wav_file ? `<button class="save-mini-btn alt" data-tact="voice">🔊 ボイス試聴</button>` : ""}
      </div>
    `;
    div.querySelector('[data-tact="load"]').onclick = async (ev) => {
      ev.stopPropagation();
      if (!isLatest && !confirm(`会話 #${t.turn_index} 以降のターンを巻き戻して、ここからやり直しますか？（元の履歴を残したい場合は「別セーブに分岐して再開」を選べます）`)) return;
      const rw = await localPost("/local/saves/rewind", { session_id: sessionId, turn_index: t.turn_index, branch: false });
      el("save-load-modal").classList.add("hidden");
      await restoreSessionFromTurns(rw.session_id, rw.turns || []);
    };
    const brBtn = div.querySelector('[data-tact="branch"]');
    if (brBtn) {
      brBtn.onclick = async (ev) => {
        ev.stopPropagation();
        const rw = await localPost("/local/saves/rewind", { session_id: sessionId, turn_index: t.turn_index, branch: true });
        el("save-load-modal").classList.add("hidden");
        await restoreSessionFromTurns(rw.session_id, rw.turns || []);
      };
    }
    const vBtn = div.querySelector('[data-tact="voice"]');
    if (vBtn) {
      vBtn.onclick = (ev) => {
        ev.stopPropagation();
        playCurrentVoice(`/local/save_audio?session_id=${encodeURIComponent(sessionId)}&file=${encodeURIComponent(t.saved_wav_file)}`);
      };
    }
    wrap.appendChild(div);
  });
}

el("input-import-save-file").onchange = (ev) => {
  const file = ev.target.files && ev.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = async () => {
    try {
      const b64 = String(reader.result || "").split(",")[1] || "";
      const res = await localPost("/local/saves/import", { filename: file.name, data_base64: b64 });
      if (!res.ok) throw new Error(res.error || "インポート失敗");
      renderSaveSessionsList(res.sessions || [], res.meta?.session_id || "");
      alert(`セーブデータ「${res.meta?.char_name || file.name}」を読み込みました！`);
    } catch (err) {
      alert(`セーブ読込エラー: ${err.message}`);
    } finally {
      ev.target.value = "";
    }
  };
  reader.readAsDataURL(file);
};

el("btn-open-load-modal-auth").onclick = () => openSaveLoadModal();
el("btn-open-load-modal-char").onclick = () => openSaveLoadModal();
el("btn-open-saves").onclick = () => {
  closeAllNovelDrawers();
  openSaveLoadModal(state.sessionId);
};
el("btn-close-save-modal").onclick = () => el("save-load-modal").classList.add("hidden");

async function resumeSavedSession(sessionId) {
  unlockAllAudio();
  const data = await localGet(`/local/saves?session_id=${encodeURIComponent(sessionId)}`);
  await restoreSessionFromTurns(sessionId, data.turns || []);
}

async function restoreSessionFromTurns(sessionId, turns, options = {}) {
  if (!turns.length) return;
  const last = turns[turns.length - 1];
  state.sessionId = sessionId;
  state.playerName = last.setup?.player_name || "プレイヤー";
  state.playerKana = last.setup?.player_kana || "ぷれいやー";
  state.playerGender = last.setup?.player_gender || "M";
  state.aiMode = last.setup?.ai_mode || "apikey";
  if (typeof last.setup?.high_perf_mode === "boolean") {
    state.highPerfMode = last.setup.high_perf_mode;
  }
  if (last.setup?.local_llm_url) state.localLlmUrl = last.setup.local_llm_url;
  if (last.setup?.local_llm_model) state.localLlmModel = last.setup.local_llm_model;
  state.recentAffectionDeltas = turns
    .map((t) => t.scene?.affection_delta)
    .filter((x) => typeof x === "number");

  let foundChar = null;
  for (const cat of state.catalog?.categories || []) {
    const c = cat.characters.find((x) => x.char_id === last.setup?.char_id);
    if (c) { foundChar = c; break; }
  }
  state.selectedChar = foundChar || {
    char_id: last.setup?.char_id || "reimu",
    name: last.scene?.speaker_name || "博麗霊夢",
    aliases: [last.scene?.speaker_name || "博麗霊夢"],
  };

  state.personalityMode = last.scene?.personality_mode || "auto";
  state.pinnedPersonalityIds = last.scene?.pinned_personality_ids || [];
  state.customPersonalityNote = last.scene?.custom_personality_note || "";
  if (typeof last.scene?.aphrodisiac_level === "number") {
    state.aphrodisiacLevel = clampAphrodisiacLevel(last.scene.aphrodisiac_level);
  } else if (typeof last.setup?.aphrodisiac_level === "number") {
    state.aphrodisiacLevel = clampAphrodisiacLevel(last.setup.aphrodisiac_level);
  }
  syncAphrodisiacUI();

  state.history = turns.map((t) => ({
    turn_index: t.turn_index,
    player_choice: t.player_choice || "",
    narration: t.scene?.narration || "",
    dialogue: t.scene?.dialogue || "",
    personality_names: t.scene?.active_personality_names || [],
  }));

  state.currentScene = last.scene;
  state.currentAudioB64 = "";
  state.currentAudioUrl = "";

  // 過去セーブに中国語・英語が残っていた場合も自動で日本語訳＋原文併記を適用
  await ensureSceneJapaneseTranslation(last.scene).catch(() => false);

  el("wedding-banner").classList.add("hidden");
  showScreen("screen-novel");
  refreshHudPills(last.scene);
  const targetSubStep = options.preferredSubStep || "dialogue";
  const startAsNarration = targetSubStep === "narration" && Boolean(last.scene?.narration);
  await applySceneVisualsFromLocalPC(last.scene, startAsNarration);
  applySceneAudioAndBgm(last.scene);

  if (el("novel-portrait").dataset.hasLocal === "1") {
    el("novel-portrait").classList.remove("hidden");
    tachiePsdDirector.setConversationPhase(
      el("novel-portrait"),
      startAsNarration ? "narration" : "dialogue"
    );
  }

  stagePresenter.setDirection(last.scene.stage_direction);
  if (startAsNarration) {
    state.subStep = "narration";
    stagePresenter.applyStep("narration", false);
    renderTextbox(last.scene.narration, false);
  } else if (targetSubStep === "choices" && !last.scene?.is_wedding_goal && Array.isArray(last.scene?.choices) && last.scene.choices.length) {
    state.subStep = "choices";
    stagePresenter.applyStep("dialogue", false);
    el("novel-textbox").classList.add("hidden");
    renderChoices(last.scene.choices);
  } else {
    state.subStep = "dialogue";
    stagePresenter.applyStep("dialogue", !options.skipAutoVoice);
    renderTextbox(last.scene.dialogue, true);
    if (last.saved_wav_file && !options.skipAutoVoice) {
      await playCurrentVoice(`/local/save_audio?session_id=${encodeURIComponent(sessionId)}&file=${encodeURIComponent(last.saved_wav_file)}`);
    } else if (!options.skipAutoVoice) {
      tachiePsdDirector.startReadingExpressionTimeline(handleRealtimeDialogueBeatChange);
    }
  }
  saveRuntimeSnapshot("screen-novel");
}

// ==================== ゲーム内 AquesTalk1 ボイス・SE設定ドロワー ====================

function renderVoiceDrawer() {
  const pool = state.voicePool || state.catalog?.voice_pool;
  const depYen = state.user ? state.user.deposit_yen : 0;
  el("chk-hud-voice-enabled").checked = state.voiceEnabled;
  populateBgmSelectorOptions();
  updateSeHudButton();
  el("vd-user-entitlement").textContent = `現在状態: ${describeUserVoiceEntitlement(state.user, pool)} / デポジット残高: ¥${depYen.toLocaleString()}`;

  if (pool) {
    el("vd-bar-fill").style.width = `${pool.progress_pct}%`;
    el("vd-pool-text").textContent = pool.is_goal_reached
      ? `🎉 今年度のAquesTalk1ライセンス実費（¥${pool.target_yen.toLocaleString()}）は100%回収達成しました！次期更新まで全プレイヤー無料開放中です。`
      : `今年度AquesTalk1実費回収額: ¥${pool.collected_yen.toLocaleString()} / ¥${pool.target_yen.toLocaleString()} (${pool.progress_pct}%) — 残り ¥${pool.remaining_yen.toLocaleString()} で全員無料開放（利益0円上限ストッパー付）`;
  }

  const listEl = el("vd-plan-buttons");
  listEl.innerHTML = "";
  if (pool?.is_goal_reached) return;

  (state.catalog?.voice_plans || []).forEach((vp) => {
    const div = document.createElement("div");
    div.className = "save-item";
    div.innerHTML = `<strong>${vp.label}</strong><br><span style="opacity:.85">${vp.desc}</span>`;
    div.onclick = async () => {
      if (!state.user) {
        alert("購入にはログインが必要です。");
        return;
      }
      if (state.user.deposit_yen < vp.price_yen) {
        alert(`デポジット残高が不足しています（残高 ¥${state.user.deposit_yen.toLocaleString()} / 必要額 ¥${vp.price_yen.toLocaleString()}）。初期画面からデポジットを追加できます。`);
        return;
      }
      if (!confirm(`デポジット残高から「${vp.label}」を有効化しますか？`)) return;
      try {
        const res = await apiPost("/api/billing/purchase_voice_plan", { voice_plan_id: vp.id });
        state.user = res.user;
        state.voicePool = res.voice_pool;
        refreshHudPills(state.currentScene);
        renderVoiceDrawer();
      } catch (err) {
        alert(err.message);
      }
    };
    listEl.appendChild(div);
  });
}

const NOVEL_PANEL_IDS = ["novel-sidebar", "personality-drawer", "aphrodisiac-drawer", "voice-drawer", "color-custom-drawer", "ai-brain-drawer", "api-cost-drawer"];

function isAnyNovelPanelOpen() {
  return NOVEL_PANEL_IDS.some((id) => el(id) && !el(id).classList.contains("hidden"));
}

function syncNovelCornerButtonAndBackdrop() {
  const anyOpen = isAnyNovelPanelOpen();
  if (el("novel-sidebar-backdrop")) el("novel-sidebar-backdrop").classList.toggle("hidden", !anyOpen);
  if (el("btn-open-novel-sidebar")) el("btn-open-novel-sidebar").classList.toggle("hidden", anyOpen);
}

function closeAllNovelDrawers(exceptId = "") {
  NOVEL_PANEL_IDS.forEach((id) => {
    if (id !== exceptId && el(id)) el(id).classList.add("hidden");
  });
  syncNovelCornerButtonAndBackdrop();
}

function openNovelSidebar() {
  closeAllNovelDrawers("novel-sidebar");
  if (el("novel-sidebar")) el("novel-sidebar").classList.remove("hidden");
  syncNovelCornerButtonAndBackdrop();
}

function openNovelSubDrawer(drawerId, onOpenRender) {
  closeAllNovelDrawers(drawerId);
  const dr = el(drawerId);
  if (dr) {
    dr.classList.remove("hidden");
    if (typeof onOpenRender === "function") onOpenRender();
  }
  syncNovelCornerButtonAndBackdrop();
}

if (el("btn-open-novel-sidebar")) {
  el("btn-open-novel-sidebar").onclick = () => {
    unlockAllAudio();
    refreshApiCostHudElements();
    openNovelSidebar();
  };
}
if (el("btn-close-novel-sidebar")) {
  el("btn-close-novel-sidebar").onclick = () => closeAllNovelDrawers();
}
if (el("novel-sidebar-backdrop")) {
  el("novel-sidebar-backdrop").onclick = () => closeAllNovelDrawers();
}
document.querySelectorAll(".btn-back-to-sidebar").forEach((btn) => {
  btn.onclick = () => openNovelSidebar();
});

function renderAiMonitorDrawer() {
  if (state.aiMode === "apikey") state.aiMode = "local_llm";
  const isLocalLlm = state.aiMode === "local_llm";
  if (el("sel-hud-ai-mode")) {
    el("sel-hud-ai-mode").value = state.aiMode || "local_llm";
  }
  if (el("hud-local-llm-controls")) {
    el("hud-local-llm-controls").classList.toggle("hidden", !isLocalLlm);
  }
  if (el("sel-hud-local-llm-threads")) {
    el("sel-hud-local-llm-threads").value = String(state.localLlmThreads || 4);
  }
  if (el("chk-hud-tpu-auto")) {
    el("chk-hud-tpu-auto").checked = state.tpuAutoLaunch;
  }
  if (isLocalLlm) {
    refreshTpuStatus().catch(() => {});
  }
  if (isLocalLlm && (!state.localLlmModels || !state.localLlmModels.length)) {
    refreshLocalLlmModels(state.localLlmUrl).catch(() => {});
  } else {
    populateLocalLlmModelSelects("");
  }
  const hpChk = el("chk-hud-high-perf");
  if (hpChk) {
    hpChk.checked = isHighPerfActive();
    hpChk.disabled = !isLocalLlm;
  }
  if (el("chk-hud-show-translation")) el("chk-hud-show-translation").checked = state.showTranslationOriginal;
  if (el("chk-hud-auto-psd")) el("chk-hud-auto-psd").checked = state.autoTachiePsd;
  if (el("chk-hud-blink")) el("chk-hud-blink").checked = state.blinkEnabled;
  if (el("chk-hud-auto-bgm")) el("chk-hud-auto-bgm").checked = state.autoBgmGeneration;
  if (el("chk-hud-bgm-enabled")) el("chk-hud-bgm-enabled").checked = state.bgmEnabled;
  if (el("rng-bgm-volume")) el("rng-bgm-volume").value = Math.round(state.bgmVolume * 100);

  const box = el("ai-monitor-readout");
  if (!box) return;
  const sc = state.currentScene || {};
  const orch = sc.ai_orchestration || {};
  const td = sc.tachie_studio_direction || {};
  const vd = sc.voice_maker_direction || {};
  const bd = sc.bgm_direction || {};

  const esc = (s) => String(s || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

  box.innerHTML = `
    ${isLocalLlm
      ? `<div class="ai-mon-card" style="border-color:${isHighPerfActive() ? "#facc15" : "#10b981"};color:${isHighPerfActive() ? "#fef08a" : "#a7f3d0"}">${isHighPerfActive() ? "🌟" : "🖥️"} <strong>Ubuntu ローカルLLM (Ollama) ${isHighPerfActive() ? "高性能リアリティモード" : "標準モード"}稼働中</strong> — モデル: <strong>${esc(state.localLlmModel || "自動選択")}</strong>（API課金 ¥0・上のトグルやプルダウンからいつでも切替可能）</div>`
      : (state.aiMode !== "apikey" || !hasKey ? `<div class="ai-mon-card" style="border-color:#f59e0b;color:#fde68a">⚠️ Gemini APIキーが未設定のため標準モードで動作中です（上のエンジン切替からローカルLLMへ切り替えるか、Gemini APIキーを設定できます）。</div>` : "")
    }
    <div class="ai-mon-card">
      <div class="ai-mon-label">👁️ シミュレーター画面マルチモーダル分析</div>
      <div>${esc(orch.screen_analysis_note || "次の選択肢を選ぶと、画面キャプチャと各ステータスを読み取って分析します。")}</div>
    </div>
    <div class="ai-mon-card">
      <div class="ai-mon-label">🤖 自動選択モデル ＆ 思考回路 (Low / Medium / High)</div>
      <div>対話モデル: <strong>${esc(orch.dialogue_model_label || orch.dialogue_model || "待機中")}</strong> ／ 思考回路: <strong>${esc(String(orch.thinking_level || "medium").toUpperCase())}</strong></div>
      <div style="font-size:11px;opacity:.85">画像モデル: ${esc(orch.image_model || "none")} ／ 音楽・SEモデル: ${esc(orch.bgm_audio_model || stageBgm._currentSource || "builtin")}</div>
      ${orch.router_reason ? `<div style="font-size:11px;color:#cbd5e1;margin-top:2px">判定理由: ${esc(orch.router_reason)}</div>` : ""}
    </div>
    <div class="ai-mon-card">
      <div class="ai-mon-label">👗 『東方キャラ立絵スタジオ』適用パラメータ</div>
      <div>衣装/差分: <strong>${esc(state._psdRenderedTurn?.variation || td.variation || "通常")}</strong> ／ プリセット: <strong>${esc(td.preset || "通常")}</strong></div>
      <div style="font-size:11px">目: [${esc(td.narration_eyes || "-")} → ${esc(td.eyes || "-")}] ／ 口: [${esc(td.mouth || "-")} ⇄ ${esc(td.talking_open_mouth || "-")}] ／ 眉: [${esc(td.brow || "-")}]</div>
      <div style="font-size:11px">漫符/感情: ${esc((td.manpu_effects || []).join("・") || "なし")} ／ 光色フィルター: ${esc(td.live_filter || "normal")} (色温度 ${td.temperature ?? 0}) ／ 瞬き: <strong>${state.blinkEnabled ? "ON" : "OFF"}</strong></div>
      <div style="font-size:11px;margin-top:3px;color:#bae6fd">🎭 会話リアルタイム表情推移: ${
        (tachiePsdDirector.getDialogueBeatsSummary ? tachiePsdDirector.getDialogueBeatsSummary() : [])
          .map((b, i) => `${b.active ? "<strong>▶" : ""}${i + 1}.${esc(b.preset)}[${esc(b.eyes)}]${b.active ? "</strong>" : ""}`)
          .join(" → ") || esc(td.preset || "通常")
      }</div>
    </div>
    <div class="ai-mon-card">
      <div class="ai-mon-label">🎙️ 『キャラボイスメーカー』音響パラメータ</div>
      <div>感情句分割: <strong>${(vd.segments || []).length || 1}区間</strong> ／ 話速補正: ${vd.spd_delta ?? 0} ／ 音程補正: ${vd.fsc_delta ?? 0} ／ 音量補正: ${vd.vol_delta ?? 0}</div>
      <div style="font-size:11px">抑揚(acc): ${vd.acc_delta ?? 0} ／ 棒読み: ${vd.boyomi ? "ON" : "OFF"} ／ 間合い: 前${vd.pause_top_ms ?? 20}ms・後${vd.pause_end_ms ?? 120}ms ／ 効果: <strong>${esc(vd.effect || "none")}</strong></div>
    </div>
    <div class="ai-mon-card">
      <div class="ai-mon-label">🎵 AIシーン連動BGM (${esc(bd.bgm_action || "auto")})</div>
      <div>曲名: <strong>${esc(state.currentBgmTitle || bd.bgm_title || bd.bgm_mood || "標準")}</strong> ／ 楽器: <strong>${esc(bd.lead_instrument || stageBgm._lastLead || "piano")}</strong> (${bd.tempo_bpm || 96}BPM・${esc(bd.musical_scale || "japanese_in_sen")})</div>
      <div style="font-size:11px;color:#cbd5e1">選曲・作曲理由: ${esc(bd.selection_reason || "場面の雰囲気に連動")} ／ 音源: ${esc(stageBgm._currentSource || "builtin")}</div>
    </div>
    <div class="ai-mon-card">
      <div class="ai-mon-label">💴 AI利用料金 ＆ 自動円レート (${state.apiUsageLedger?.rate_mode === "manual" ? "手動固定" : "AI自動取得"})</div>
      <div>今回: <strong>${formatJpySmart(state.sessionApiUsage?.costUsd || 0)}</strong> (${formatUsdSmart(state.sessionApiUsage?.costUsd || 0)}) ／ 今月: <strong>${formatJpySmart(Math.max(state.apiUsageLedger?.this_month?.cost_usd || 0, state.sessionApiUsage?.costUsd || 0))}</strong></div>
      <div style="font-size:11px;color:#fde68a">適用レート: <strong>1 USD = ¥${getEffectiveUsdJpyRate().toFixed(2)}</strong> <span style="color:#cbd5e1">[${esc(state.apiUsageLedger?.rate_source_label || "自動取得")}${state.apiUsageLedger?.rate_updated_at ? ` ・ ${esc(state.apiUsageLedger.rate_updated_at)}` : ""}]</span></div>
    </div>
    <div class="ai-mon-card">
      <div class="ai-mon-label">⚖️ 親密度（好感度）変動</div>
      <div>変動値: <strong>${(sc.affection_delta || 0) >= 0 ? `+${sc.affection_delta || 0}` : sc.affection_delta}%</strong> — ${esc(sc.affection_reason || orch.affection_reason || "初期状態")}</div>
    </div>
  `;
}

el("btn-open-ai-brain").onclick = () => {
  openNovelSubDrawer("ai-brain-drawer", renderAiMonitorDrawer);
};

function renderApiCostDrawer() {
  const box = el("api-cost-readout");
  if (!box) return;
  const ledger = state.apiUsageLedger || {};
  const rate = getEffectiveUsdJpyRate();
  const tier = getEffectiveBillingTier();
  const isFree = tier === "free_tier";
  const hasKey = Boolean(state.userGeminiKey && state.userGeminiKey.trim());

  const isManualRate = ledger.rate_mode === "manual";
  if (el("sel-api-billing-tier")) el("sel-api-billing-tier").value = tier;
  if (el("inp-api-usd-jpy")) el("inp-api-usd-jpy").value = String(rate);
  if (el("lbl-auto-fx-badge")) {
    el("lbl-auto-fx-badge").textContent = `${isManualRate ? "📌 手動固定レート" : "🤖 AI自動円レート"}: 1 USD = ¥${rate.toFixed(2)}`;
  }
  if (el("lbl-auto-fx-meta")) {
    const srcLbl = ledger.rate_source_label || "AI・リアルタイム為替自動取得";
    const updTxt = ledger.rate_updated_at ? ` ・ 更新: ${ledger.rate_updated_at}` : "";
    el("lbl-auto-fx-meta").textContent = `取得元: ${srcLbl}${updTxt}`;
  }

  const sess = state.sessionApiUsage || { calls: 0, inputTokens: 0, outputTokens: 0, thinkingTokens: 0, images: 0, audioClips: 0, costUsd: 0 };
  const todayB = ledger.today || { calls: 0, input_tokens: 0, output_tokens: 0, thinking_tokens: 0, images: 0, audio_clips: 0, cost_usd: 0 };
  const monthB = ledger.this_month || { calls: 0, input_tokens: 0, output_tokens: 0, thinking_tokens: 0, images: 0, audio_clips: 0, cost_usd: 0 };
  const allB = ledger.all_time || { calls: 0, input_tokens: 0, output_tokens: 0, thinking_tokens: 0, images: 0, audio_clips: 0, cost_usd: 0 };

  const dispMain = (usd) => (isFree ? "¥0 (無料枠)" : formatJpySmart(usd, rate));
  const dispSub = (usd, calls) => (
    isFree
      ? `従量換算参考: ${formatJpySmart(usd, rate)} (${formatUsdSmart(usd)}) ・ ${calls}回`
      : `${formatUsdSmart(usd)} ・ API通信 ${calls}回`
  );

  const esc = (s) => String(s || "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const catBadge = (cat) => {
    if (cat === "router") return "🧭 画面分析";
    if (cat === "image") return "🎨 背景画像";
    if (cat === "bgm") return "🎼 AI音楽";
    return "💬 会話・演出";
  };

  const recentList = (sess.lastEvents && sess.lastEvents.length ? sess.lastEvents : (ledger.recent_events || [])).slice(0, 10);
  const byModelList = ledger.by_model || [];

  const statusNotice = state.aiMode === "local_llm"
    ? `<div class="ai-mon-card" style="border-color:#10b981;color:#a7f3d0">🖥️ 現在は<strong>Ubuntu ローカルLLM (${esc(state.localLlmModel || "Ollama")})</strong>でプレイ中のため、API利用料金は <strong>¥0.00</strong> です。</div>`
    : (state.aiMode !== "apikey"
      ? `<div class="ai-mon-card" style="border-color:#38bdf8;color:#bae6fd">ℹ️ 現在は<strong>プロンプト購入モード</strong>でプレイ中のため、あなたのGemini APIキーへの課金は発生していません。</div>`
      : (!hasKey
        ? `<div class="ai-mon-card" style="border-color:#94a3b8;color:#e2e8f0">ℹ️ 現在Gemini APIキーが未設定（ローカルデモモード）のため、API利用料金は <strong>¥0.00</strong> です。</div>`
        : ""));

  const sessTokTotal = (sess.inputTokens || 0) + (sess.outputTokens || 0) + (sess.thinkingTokens || 0);

  box.innerHTML = `
    ${statusNotice}
    <div class="api-cost-summary-grid">
      <div class="api-cost-kpi highlight">
        <div class="api-cost-kpi-title">🎮 今回のプレイ（現セッション）</div>
        <div class="api-cost-kpi-yen">${dispMain(sess.costUsd)}</div>
        <div class="api-cost-kpi-sub">${dispSub(sess.costUsd, sess.calls)}</div>
        <div class="api-cost-kpi-sub">計 ${sessTokTotal.toLocaleString()} tok${sess.images ? ` / 画像${sess.images}枚` : ""}${sess.audioClips ? ` / 音楽${sess.audioClips}曲` : ""}</div>
      </div>
      <div class="api-cost-kpi">
        <div class="api-cost-kpi-title">📅 本日の利用 (${esc(ledger.today_key || "今日")})</div>
        <div class="api-cost-kpi-yen">${dispMain(Math.max(todayB.cost_usd || 0, sess.costUsd))}</div>
        <div class="api-cost-kpi-sub">${dispSub(Math.max(todayB.cost_usd || 0, sess.costUsd), Math.max(todayB.calls || 0, sess.calls))}</div>
      </div>
      <div class="api-cost-kpi">
        <div class="api-cost-kpi-title">🗓️ 今月の利用 (${esc(ledger.month_key || "今月")})</div>
        <div class="api-cost-kpi-yen">${dispMain(Math.max(monthB.cost_usd || 0, sess.costUsd))}</div>
        <div class="api-cost-kpi-sub">${dispSub(Math.max(monthB.cost_usd || 0, sess.costUsd), Math.max(monthB.calls || 0, sess.calls))}</div>
      </div>
      <div class="api-cost-kpi">
        <div class="api-cost-kpi-title">🏛️ 累計利用（全期間）</div>
        <div class="api-cost-kpi-yen">${dispMain(Math.max(allB.cost_usd || 0, sess.costUsd))}</div>
        <div class="api-cost-kpi-sub">${dispSub(Math.max(allB.cost_usd || 0, sess.costUsd), Math.max(allB.calls || 0, sess.calls))}</div>
      </div>
    </div>

    <div class="ai-mon-card">
      <div class="ai-mon-label">⚡ 直近のAPI通信・ターン別料金内訳</div>
      ${recentList.length === 0
        ? `<div style="font-size:12px;color:#94a3b8">まだAPI通信の記録がありません。選択肢を選んで会話を進めるとリアルタイムに計測されます。</div>`
        : recentList.map((ev) => {
            const tm = ev.ts ? new Date(ev.ts * 1000).toLocaleTimeString("ja-JP", { hour: "2-digit", minute: "2-digit", second: "2-digit" }) : "";
            const mediaTxt = `${ev.images_generated ? ` ・ 画像${ev.images_generated}枚` : ""}${ev.audio_clips_generated ? ` ・ 音楽${ev.audio_clips_generated}曲` : ""}`;
            return `
              <div class="api-cost-row-item">
                <div>
                  <div><strong>${catBadge(ev.category)} ${esc(ev.model_label || ev.model)}</strong> <span style="opacity:.7;font-size:10.5px">${esc(tm)}</span></div>
                  <div style="color:#cbd5e1;font-size:11px">入力 ${(ev.input_tokens || 0).toLocaleString()} / 出力 ${(ev.output_tokens || 0).toLocaleString()}${ev.thinking_tokens ? ` / 思考 ${(ev.thinking_tokens || 0).toLocaleString()}` : ""} tok${mediaTxt}${ev.note ? ` — ${esc(ev.note)}` : ""}</div>
                </div>
                <div style="text-align:right;white-space:nowrap">
                  <div style="font-weight:700;color:#fde047">${formatJpySmart(ev.cost_usd, rate)}</div>
                  <div style="font-size:10.5px;color:#94a3b8">${formatUsdSmart(ev.cost_usd)}</div>
                </div>
              </div>
            `;
          }).join("")
      }
    </div>

    <div class="ai-mon-card">
      <div class="ai-mon-label">📊 モデル別の累計トークン・料金集計</div>
      ${byModelList.length === 0
        ? `<div style="font-size:12px;color:#94a3b8">集計データなし</div>`
        : byModelList.map((m) => `
            <div class="api-cost-row-item">
              <div>
                <div><strong>${esc(m.model_label || m.model)}</strong> <span style="color:#38bdf8">(${m.calls || 0}回)</span></div>
                <div style="font-size:11px;color:#cbd5e1">入力 ${(m.input_tokens || 0).toLocaleString()} / 出力 ${(m.output_tokens || 0).toLocaleString()}${m.thinking_tokens ? ` / 思考 ${(m.thinking_tokens || 0).toLocaleString()}` : ""} tok${m.images ? ` / 画像${m.images}枚` : ""}${m.audio_clips ? ` / 音楽${m.audio_clips}曲` : ""}</div>
              </div>
              <div style="text-align:right;white-space:nowrap">
                <div style="font-weight:700;color:#fde68a">${formatJpySmart(m.cost_usd, rate)}</div>
                <div style="font-size:10.5px;color:#94a3b8">${formatUsdSmart(m.cost_usd)}</div>
              </div>
            </div>
          `).join("")
      }
    </div>
    <div style="font-size:11px;color:#94a3b8;line-height:1.45;padding:2px 4px">
      ※ Google Gemini API が応答時に返す実測 <code>usageMetadata</code>（入力・出力・思考トークン数）および画像・音楽生成回数に基づく概算値です。最終的な請求額は Google Cloud / Google AI Studio の請求画面でご確認ください。
    </div>
  `;
}

async function openApiCostDrawerFromMenu() {
  const latest = await localGet("/local/api_usage").catch(() => null);
  if (latest && latest.ok) {
    state.apiUsageLedger = latest;
    refreshApiCostHudElements();
  }
  openNovelSubDrawer("api-cost-drawer", renderApiCostDrawer);
}

if (el("btn-open-api-cost")) {
  el("btn-open-api-cost").onclick = () => openApiCostDrawerFromMenu();
}
if (el("hud-api-cost-pill")) {
  el("hud-api-cost-pill").onclick = () => openApiCostDrawerFromMenu();
}
if (el("hud-fx-rate-pill")) {
  el("hud-fx-rate-pill").onclick = () => openApiCostDrawerFromMenu();
}
if (el("btn-close-api-cost")) {
  el("btn-close-api-cost").onclick = () => closeAllNovelDrawers();
}
if (el("sel-api-billing-tier")) {
  el("sel-api-billing-tier").onchange = async (e) => {
    const res = await localPost("/local/api_usage/settings", { billing_tier: e.target.value }).catch(() => null);
    if (res && res.ok) state.apiUsageLedger = res;
    refreshApiCostHudElements();
    renderApiCostDrawer();
  };
}
if (el("btn-refresh-auto-fx")) {
  el("btn-refresh-auto-fx").onclick = async () => {
    const btn = el("btn-refresh-auto-fx");
    if (btn) {
      btn.disabled = true;
      btn.textContent = "取得中…";
    }
    try {
      await localPost("/local/api_usage/settings", { rate_mode: "auto" }).catch(() => null);
      const res = await localPost("/local/api_usage/refresh_rate", { user_gemini_api_key: state.userGeminiKey || "" }).catch(() => null);
      if (res && res.ok) state.apiUsageLedger = res;
      refreshApiCostHudElements();
      renderApiCostDrawer();
    } finally {
      if (btn) {
        btn.disabled = false;
        btn.textContent = "🔄 最新レート自動取得";
      }
    }
  };
}
if (el("btn-save-usd-jpy")) {
  el("btn-save-usd-jpy").onclick = async () => {
    const val = Number(el("inp-api-usd-jpy")?.value || 158);
    const res = await localPost("/local/api_usage/settings", { rate_mode: "manual", usd_jpy_rate: val }).catch(() => null);
    if (res && res.ok) state.apiUsageLedger = res;
    refreshApiCostHudElements();
    renderApiCostDrawer();
  };
}
if (el("btn-restore-auto-fx")) {
  el("btn-restore-auto-fx").onclick = async () => {
    const res = await localPost("/local/api_usage/settings", { rate_mode: "auto" }).catch(() => null);
    if (res && res.ok) state.apiUsageLedger = res;
    refreshApiCostHudElements();
    renderApiCostDrawer();
  };
}
if (el("btn-reset-session-cost")) {
  el("btn-reset-session-cost").onclick = () => {
    resetSessionApiUsageCounter();
    saveRuntimeSnapshot();
    refreshApiCostHudElements();
    renderApiCostDrawer();
  };
}
if (el("btn-reset-all-cost")) {
  el("btn-reset-all-cost").onclick = async () => {
    if (!confirm("PCに保存されている累計API利用料金・トークン履歴をすべて0にリセットしますか？")) return;
    resetSessionApiUsageCounter();
    const res = await localPost("/local/api_usage/reset", { scope: "all" }).catch(() => null);
    if (res && res.ok) state.apiUsageLedger = res;
    saveRuntimeSnapshot();
    refreshApiCostHudElements();
    renderApiCostDrawer();
  };
}

el("btn-close-ai-brain").onclick = () => closeAllNovelDrawers();

if (el("sel-hud-ai-mode")) {
  el("sel-hud-ai-mode").onchange = async (e) => {
    state.aiMode = e.target.value;
    if (state.aiMode === "local_llm") {
      await refreshLocalLlmModels(state.localLlmUrl);
      await localPost("/local/config", {
        local_llm_url: state.localLlmUrl,
        local_llm_model: state.localLlmModel,
      }).catch(() => {});
    }
    saveRuntimeSnapshot();
    refreshHudPills(state.currentScene);
    renderAiMonitorDrawer();
  };
}

if (el("sel-hud-local-llm-model")) {
  el("sel-hud-local-llm-model").onchange = async (e) => {
    state.localLlmModel = e.target.value;
    if (el("select-local-llm-model")) el("select-local-llm-model").value = state.localLlmModel;
    await localPost("/local/config", { local_llm_model: state.localLlmModel }).catch(() => {});
    // 切り替えた前のモデルを自動アンロードしてメモリ肥大を防止
    unloadUnusedLocalModels(state.localLlmModel).catch(() => {});
    saveRuntimeSnapshot();
    refreshHudPills(state.currentScene);
    renderAiMonitorDrawer();
  };
}

if (el("sel-hud-local-llm-threads")) {
  el("sel-hud-local-llm-threads").onchange = async (e) => {
    state.localLlmThreads = Number(e.target.value) || 4;
    if (el("select-local-llm-threads")) el("select-local-llm-threads").value = String(state.localLlmThreads);
    await localPost("/local/config", { local_llm_threads: state.localLlmThreads }).catch(() => {});
    refreshHudPills(state.currentScene);
    renderAiMonitorDrawer();
  };
}

if (el("btn-hud-unload-local-llm")) {
  el("btn-hud-unload-local-llm").onclick = async () => {
    const res = await unloadUnusedLocalModels(state.localLlmModel);
    const hudLbl = el("lbl-hud-local-llm-status");
    if (hudLbl) {
      const cnt = res?.unloaded?.length || 0;
      hudLbl.style.color = "#86efac";
      hudLbl.textContent = cnt > 0
        ? `🧹 解放完了: ${res.unloaded.join(", ")}`
        : "🧹 未使用の常駐モデルはありません";
    }
  };
}

if (el("btn-hud-refresh-local-llm")) {
  el("btn-hud-refresh-local-llm").onclick = async () => {
    await refreshLocalLlmModels(state.localLlmUrl);
    renderAiMonitorDrawer();
  };
}

if (el("chk-hud-show-translation")) {
  el("chk-hud-show-translation").onchange = async (e) => {
    state.showTranslationOriginal = e.target.checked;
    await localPost("/local/config", { show_translation_original: state.showTranslationOriginal });
    if (state.currentScene) {
      if (state.subStep === "choices") {
        renderChoices(state.currentScene.choices || []);
      } else if (state.subStep === "narration") {
        renderTextbox(state.currentScene.narration || "", false);
      } else {
        renderTextbox(state.currentScene.dialogue || "", true);
      }
    }
  };
}

el("chk-hud-high-perf").onchange = async (e) => {
  state.highPerfMode = e.target.checked;
  await localPost("/local/config", { high_perf_mode: state.highPerfMode });
  refreshHudPills(state.currentScene);
  if (state.subStep === "choices" && state.currentScene) {
    renderChoices(state.currentScene.choices || []);
  }
  renderAiMonitorDrawer();
};

el("chk-hud-auto-psd").onchange = async (e) => {
  state.autoTachiePsd = e.target.checked;
  await localPost("/local/config", { auto_tachie_psd: state.autoTachiePsd });
  if (state.currentScene) {
    await applySceneVisualsFromLocalPC(state.currentScene, state.subStep === "narration");
  }
};

async function setBlinkEnabledState(flag) {
  state.blinkEnabled = Boolean(flag);
  tachiePsdDirector.setBlinkEnabled(state.blinkEnabled);
  if (el("chk-hud-blink")) el("chk-hud-blink").checked = state.blinkEnabled;
  if (el("chk-live-blink")) el("chk-live-blink").checked = state.blinkEnabled;
  await localPost("/local/config", { blink_enabled: state.blinkEnabled });
  if (el("ai-brain-drawer") && !el("ai-brain-drawer").classList.contains("hidden")) {
    renderAiMonitorDrawer();
  }
}

if (el("chk-hud-blink")) {
  el("chk-hud-blink").onchange = (e) => setBlinkEnabledState(e.target.checked);
}
if (el("chk-live-blink")) {
  el("chk-live-blink").onchange = (e) => setBlinkEnabledState(e.target.checked);
}

async function setBgmEnabledUnified(flag) {
  unlockAllAudio();
  state.bgmEnabled = Boolean(flag);
  stageBgm.setEnabled(state.bgmEnabled);
  updateSeHudButton();
  await localPost("/local/config", { bgm_enabled: state.bgmEnabled });
}

async function setBgmVolumeUnified(volRatio) {
  state.bgmVolume = Math.max(0.05, Math.min(1.0, Number(volRatio) || 0.42));
  stageBgm.setVolume(state.bgmVolume);
  updateSeHudButton();
  await localPost("/local/config", { bgm_volume: state.bgmVolume });
}

async function setAutoBgmGenerationUnified(flag) {
  state.autoBgmGeneration = Boolean(flag);
  updateSeHudButton();
  await localPost("/local/config", { auto_bgm_generation: state.autoBgmGeneration });
}

async function composeCurrentSceneBgmManually(triggerBtn) {
  unlockAllAudio();
  const origLabel = triggerBtn ? triggerBtn.textContent : "";
  if (triggerBtn) {
    triggerBtn.disabled = true;
    triggerBtn.textContent = "作曲中…";
  }
  try {
    state.bgmManualLock = "";
    if (el("sel-bgm-track")) el("sel-bgm-track").value = "";
    const sc = state.currentScene || {};
    const bd = Object.assign(
      {
        bgm_mood: state.currentBgmMood || "calm_shrine",
        bgm_title: `${sc.background?.name || sc.speaker_name || "幻想郷"}の旋律`,
        bgm_prompt_en: `Touhou Project anime visual novel instrumental BGM for ${sc.speaker_name || "Gensokyo"} at ${sc.background?.name || "shrine"}, emotional melodic phrasing`,
        tempo_bpm: 98,
        lead_instrument: "piano",
        musical_scale: "japanese_in_sen",
        ai_bgm_model: "lyria-3.5",
      },
      sc.bgm_direction || {}
    );
    const snap = isHighPerfActive() ? await captureSimulatorScreenSnapshot("", sc.choices || []) : "";
    const cacheKey = `${state.selectedChar?.char_id || "ch"}_${bd.bgm_mood}_manual_${Date.now()}`;
    state.currentBgmMood = bd.bgm_mood;
    await triggerAsyncAiBgmGeneration(bd, cacheKey, snap, true);
  } finally {
    if (triggerBtn) {
      triggerBtn.disabled = false;
      triggerBtn.textContent = origLabel;
    }
  }
}

el("chk-hud-bgm-enabled").onchange = (e) => setBgmEnabledUnified(e.target.checked);
if (el("chk-vd-bgm-enabled")) el("chk-vd-bgm-enabled").onchange = (e) => setBgmEnabledUnified(e.target.checked);

el("rng-bgm-volume").oninput = (e) => setBgmVolumeUnified(Number(e.target.value) / 100);
if (el("rng-vd-bgm-volume")) el("rng-vd-bgm-volume").oninput = (e) => setBgmVolumeUnified(Number(e.target.value) / 100);

if (el("chk-hud-auto-bgm")) el("chk-hud-auto-bgm").onchange = (e) => setAutoBgmGenerationUnified(e.target.checked);
if (el("chk-vd-auto-bgm-gen")) el("chk-vd-auto-bgm-gen").onchange = (e) => setAutoBgmGenerationUnified(e.target.checked);

if (el("sel-bgm-track")) {
  el("sel-bgm-track").onchange = (e) => {
    unlockAllAudio();
    applyManualBgmSelection(e.target.value);
  };
}

el("btn-regen-ai-bgm").onclick = () => composeCurrentSceneBgmManually(el("btn-regen-ai-bgm"));
if (el("btn-vd-compose-bgm")) el("btn-vd-compose-bgm").onclick = () => composeCurrentSceneBgmManually(el("btn-vd-compose-bgm"));

el("btn-open-voice-panel").onclick = () => {
  openNovelSubDrawer("voice-drawer", renderVoiceDrawer);
};
el("btn-close-voice-drawer").onclick = () => closeAllNovelDrawers();
el("chk-hud-voice-enabled").onchange = async (e) => {
  state.voiceEnabled = e.target.checked;
  el("chk-voice-enabled").checked = state.voiceEnabled;
  await localPost("/local/config", { voice_enabled: state.voiceEnabled });
  refreshHudPills(state.currentScene);
  renderVoiceDrawer();
};
el("chk-hud-se-enabled").onchange = async (e) => {
  state.seEnabled = e.target.checked;
  updateSeHudButton();
  await localPost("/local/config", { se_enabled: state.seEnabled });
};
el("rng-se-volume").oninput = async (e) => {
  state.seVolume = Number(e.target.value) / 100;
  updateSeHudButton();
  await localPost("/local/config", { se_volume: state.seVolume });
};
el("btn-test-se-hud").onclick = () => {
  unlockAllAudio();
  stageSound.playSe("sparkle_twinkle", 0.85);
};

if (el("btn-sidebar-return-title")) {
  el("btn-sidebar-return-title").onclick = () => {
    if (confirm("現在の場面を終了して初期画面（タイトル）へ戻りますか？（これまでの会話は自動セーブされています）")) {
      returnToTitleScreen();
    }
  };
}

if (el("btn-api-error-close")) {
  el("btn-api-error-close").onclick = () => closeApiErrorPopup();
}
if (el("btn-api-error-retry")) {
  el("btn-api-error-retry").onclick = async () => {
    const fn = _pendingApiRetryFn;
    await applyInlineErrorConfigIfChanged();
    closeApiErrorPopup();
    if (typeof fn === "function") {
      await fn();
    }
  };
}

window.addEventListener("online", () => {
  updateApiErrorNetBadge();
});

window.addEventListener("offline", () => {
  updateApiErrorNetBadge();
  const curScr = getActiveScreenId();
  if (curScr && curScr !== "screen-loading" && curScr !== "screen-blocked") {
    const modal = el("api-error-modal");
    if (modal && modal.classList.contains("hidden")) {
      const offErr = new Error("インターネット接続が切断されました（オフライン状態）。");
      offErr.isNetworkError = true;
      showApiErrorPopup({
        actionLabel: "ネットワーク接続監視",
        error: offErr,
        retryFn: _pendingApiRetryFn,
      });
    }
  }
});

// 低負荷生存通知（ウィンドウ終了後にPythonクライアントを自動終了させ待機メモリ0MBを保つ）
setInterval(() => {
  fetch("/local/ping").catch(() => {});
}, 12000);

window.addEventListener("DOMContentLoaded", bootSequence);

// ==================== 🌸 『東方キャラ立絵スタジオ』モーダル ＆ リアルタイム色変え・スポイト置換制御 ====================

function openFullTachieStudioModal() {
  unlockAllAudio();
  const cname = state.selectedChar?.name || "";
  const modal = el("tachie-studio-modal");
  const iframe = el("tachie-studio-iframe");
  iframe.src = `/tachie_studio/index.html?char_name=${encodeURIComponent(cname)}&t=${Date.now()}`;
  modal.classList.remove("hidden");
}

el("btn-open-tachie-char").onclick = openFullTachieStudioModal;
el("btn-launch-full-tachie-studio").onclick = () => {
  closeAllNovelDrawers();
  openFullTachieStudioModal();
};
el("btn-close-tachie-modal").onclick = () => {
  el("tachie-studio-modal").classList.add("hidden");
  el("tachie-studio-iframe").src = "about:blank";
};

window.addEventListener("message", async (ev) => {
  const d = ev.data || {};
  if (d.type === "renai_tachie_updated") {
    tachieColorEngine.clearCache();
    const st = await localGet("/local/assets/status?rescan=1");
    updateAssetsBadge(st);
    if (el("screen-char-select").classList.contains("active")) {
      await renderCharSelector();
    } else if (state.currentScene) {
      await applySceneVisualsFromLocalPC(state.currentScene);
    }
    showPersonalityToast(`『${d.char_name}』のカスタム立ち絵をゲームへ即時反映しました！`);
  }
});

function syncColorDrawerControls() {
  const prof = getCharColorProfile(state.selectedChar);
  if (el("chk-live-blink")) el("chk-live-blink").checked = state.blinkEnabled;
  el("chk-auto-time-tint").checked = prof.autoTimeTint !== false;
  el("sel-live-filter").value = prof.filter || "normal";
  el("rng-c-hue").value = prof.hue || 0;
  el("lbl-c-hue").textContent = `${prof.hue || 0}°`;
  el("rng-c-sat").value = prof.saturation ?? 100;
  el("lbl-c-sat").textContent = `${prof.saturation ?? 100}%`;
  el("rng-c-bri").value = prof.brightness || 0;
  el("lbl-c-bri").textContent = `${prof.brightness || 0}%`;
  el("rng-c-con").value = prof.contrast || 0;
  el("lbl-c-con").textContent = `${prof.contrast || 0}%`;
  el("rng-c-temp").value = prof.temperature || 0;
  el("lbl-c-temp").textContent = String(prof.temperature || 0);
  renderLiveColorRules();
}

async function applyAndSaveLiveColor(rebuildPixels = false) {
  const prof = getCharColorProfile(state.selectedChar);
  const tod = state.currentScene?.bg_time_of_day || state.currentScene?.background?.time_of_day || "day";
  el("novel-portrait").style.filter = tachieColorEngine.buildCssFilter(prof, tod);
  if (rebuildPixels && state.currentScene) {
    tachieColorEngine.clearCache();
    await applySceneVisualsFromLocalPC(state.currentScene);
  }
  await localPost("/local/config", { char_color_profiles: state.charColorProfiles });
}

function renderLiveColorRules() {
  const prof = getCharColorProfile(state.selectedChar);
  const wrap = el("live-color-rules-list");
  wrap.innerHTML = "";
  (prof.rules || []).forEach((rule, idx) => {
    const row = document.createElement("div");
    row.className = "color-rule-row";
    row.innerHTML = `
      <span>元色</span>
      <input type="color" value="${rule.srcHex}" data-rfield="src" style="width:28px;height:24px;border:none;background:none;cursor:pointer">
      <span>→ 変更色</span>
      <input type="color" value="${rule.dstHex}" data-rfield="dst" style="width:28px;height:24px;border:none;background:none;cursor:pointer">
      <input type="range" min="15" max="110" value="${rule.tolerance || 48}" title="許容範囲" style="flex:1">
      <button class="save-mini-btn danger" style="padding:2px 6px">×</button>
    `;
    const [srcInp, dstInp] = row.querySelectorAll('input[type="color"]');
    const tolInp = row.querySelector('input[type="range"]');
    const delBtn = row.querySelector("button");
    srcInp.onchange = (e) => { rule.srcHex = e.target.value; applyAndSaveLiveColor(true); };
    dstInp.onchange = (e) => { rule.dstHex = e.target.value; applyAndSaveLiveColor(true); };
    tolInp.onchange = (e) => { rule.tolerance = Number(e.target.value); applyAndSaveLiveColor(true); };
    delBtn.onclick = () => {
      prof.rules.splice(idx, 1);
      renderLiveColorRules();
      applyAndSaveLiveColor(true);
    };
    wrap.appendChild(row);
  });
}

el("btn-open-tachie-drawer").onclick = () => {
  openNovelSubDrawer("color-custom-drawer", syncColorDrawerControls);
};
el("btn-close-color-drawer").onclick = () => closeAllNovelDrawers();

el("chk-auto-time-tint").onchange = (e) => {
  getCharColorProfile(state.selectedChar).autoTimeTint = e.target.checked;
  applyAndSaveLiveColor(false);
};
el("sel-live-filter").onchange = (e) => {
  getCharColorProfile(state.selectedChar).filter = e.target.value;
  applyAndSaveLiveColor(false);
};
el("rng-c-hue").oninput = (e) => {
  getCharColorProfile(state.selectedChar).hue = Number(e.target.value);
  el("lbl-c-hue").textContent = `${e.target.value}°`;
  applyAndSaveLiveColor(false);
};
el("rng-c-sat").oninput = (e) => {
  getCharColorProfile(state.selectedChar).saturation = Number(e.target.value);
  el("lbl-c-sat").textContent = `${e.target.value}%`;
  applyAndSaveLiveColor(false);
};
el("rng-c-bri").oninput = (e) => {
  getCharColorProfile(state.selectedChar).brightness = Number(e.target.value);
  el("lbl-c-bri").textContent = `${e.target.value}%`;
  applyAndSaveLiveColor(false);
};
el("rng-c-con").oninput = (e) => {
  getCharColorProfile(state.selectedChar).contrast = Number(e.target.value);
  el("lbl-c-con").textContent = `${e.target.value}%`;
  applyAndSaveLiveColor(false);
};
el("rng-c-temp").oninput = (e) => {
  getCharColorProfile(state.selectedChar).temperature = Number(e.target.value);
  el("lbl-c-temp").textContent = String(e.target.value);
  applyAndSaveLiveColor(false);
};

el("btn-reset-live-color").onclick = () => {
  const cid = state.selectedChar?.char_id || "default";
  state.charColorProfiles[cid] = window.defaultTachieColorProfile();
  syncColorDrawerControls();
  applyAndSaveLiveColor(true);
};

el("btn-pick-sprite-color").onclick = async () => {
  const cvs = el("sprite-eyedropper-canvas");
  if (!cvs.classList.contains("hidden")) {
    cvs.classList.add("hidden");
    return;
  }
  const blob = state._lastRawPortraitBlob;
  if (!blob) return;
  const u = URL.createObjectURL(blob);
  const img = new Image();
  img.onload = () => {
    const scale = Math.min(1, 320 / Math.max(1, img.width));
    cvs.width = Math.round(img.width * scale);
    cvs.height = Math.round(img.height * scale);
    const ctx = cvs.getContext("2d", { willReadFrequently: true });
    ctx.clearRect(0, 0, cvs.width, cvs.height);
    ctx.drawImage(img, 0, 0, cvs.width, cvs.height);
    cvs.classList.remove("hidden");
    URL.revokeObjectURL(u);
  };
  img.src = u;
};

el("sprite-eyedropper-canvas").onclick = (ev) => {
  const cvs = el("sprite-eyedropper-canvas");
  const rect = cvs.getBoundingClientRect();
  const x = Math.floor(((ev.clientX - rect.left) / rect.width) * cvs.width);
  const y = Math.floor(((ev.clientY - rect.top) / rect.height) * cvs.height);
  const ctx = cvs.getContext("2d", { willReadFrequently: true });
  const px = ctx.getImageData(Math.max(0, x), Math.max(0, y), 1, 1).data;
  if (px[3] < 20) return;
  const srcHex = "#" + [px[0], px[1], px[2]].map((v) => v.toString(16).padStart(2, "0")).join("");
  const prof = getCharColorProfile(state.selectedChar);
  prof.rules = prof.rules || [];
  prof.rules.push({ srcHex, dstHex: "#3b82f6", tolerance: 48 });
  cvs.classList.add("hidden");
  renderLiveColorRules();
  applyAndSaveLiveColor(true);
};
