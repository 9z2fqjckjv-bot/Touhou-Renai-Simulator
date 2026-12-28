/**
 * 『キャラステージ演出メーカー』超省リソース 演出＆ハイブリッド効果音エンジン (stage_fx.js)
 * 設計方針:
 *   - 外部ライブラリ依存ゼロ、メモリ常駐ほぼゼロ（単一AudioContext＋0.6秒共有ノイズバッファ約100KBのみ）
 *   - 再生完了したAudioNodeは即座にdisconnectしてGC解放、CSSアニメーションは有限回数完了後にクラス除去（アイドル時CPU 0.0%）
 *   - PCローカル効果音フォルダ (/local/assets/se) と内蔵Web AudioシンセSE（全20種）のハイブリッド再生に対応
 */
(function (global) {
  "use strict";

  const MOTION_LABELS = {
    none: "静止",
    slide_in_left: "左スライド登場",
    slide_in_right: "右スライド登場",
    fade_zoom_in: "フェード登場",
    float_in: "舞い降り登場",
    step_closer: "歩み寄り",
    step_back: "後ずさり",
    nod: "頷き",
    head_tilt: "小首かしげ",
    jump_happy: "喜びジャンプ",
    double_bounce: "2回バウンス",
    tremble: "震え",
    shake_angry: "怒り揺れ",
    sway_gentle: "甘え揺れ",
    sway_slow: "髪・全身ゆる揺れ",
    hair_body_sway: "髪・全身ゆる揺れ",
    lean_in: "覗き込み",
    hug_surge: "抱きつき",
    surprised_jolt: "ビクッ驚き",
    spin_turn: "華麗ターン",
  };

  class StageSoundEngine {
    constructor(options = {}) {
      this.enabled = options.enabled !== false;
      this.masterVolume = typeof options.volume === "number" ? options.volume : 0.8;
      this.localSeEndpoint = options.localSeEndpoint || "/local/assets/se";
      this.localSeIds = new Set();
      this.customRecipes = new Map();
      this._ctx = null;
      this._noiseBuf = null;
      this._timers = [];
      this._localAudioPool = [new Audio(), new Audio()];
      this._poolIdx = 0;
    }

    registerCustomSeRecipes(recipes) {
      (recipes || []).forEach((r) => {
        if (r && r.se_id) {
          this.customRecipes.set(r.se_id, r);
        }
      });
    }

    setLocalSeCatalog(list) {
      this.localSeIds.clear();
      (list || []).forEach((item) => {
        if (item && item.se_id) this.localSeIds.add(item.se_id);
      });
    }

    unlock() {
      const ctx = this._ensureCtx();
      if (ctx && ctx.state === "suspended") {
        ctx.resume().catch(() => {});
      }
    }

    clearPendingCues() {
      while (this._timers.length) {
        clearTimeout(this._timers.pop());
      }
    }

    playCuesForStep(cues, stepName) {
      this.clearPendingCues();
      if (!this.enabled || !Array.isArray(cues)) return;
      cues.forEach((cue) => {
        if (!cue || !cue.se_id) return;
        const trig = cue.trigger || "dialogue";
        if (trig !== stepName && trig !== "both") return;
        const delay = Math.max(0, Math.min(2500, Number(cue.delay_ms) || 0));
        const vol = Math.max(0.05, Math.min(1.0, Number(cue.volume) || 0.72));
        const tid = setTimeout(() => {
          this.playSe(cue.se_id, vol, cue.keyword || "");
        }, delay);
        this._timers.push(tid);
      });
    }

    playSe(seId, volume = 0.75, keyword = "") {
      if (!this.enabled || !seId) return;
      const effVol = Math.max(0.02, Math.min(1.0, volume * this.masterVolume));

      // 1. ローカル効果音フォルダ内に一致するSEがある場合はローカル音声ファイルを直接再生
      if (this.localSeIds.has(seId) || seId.startsWith("lse_")) {
        const audio = this._localAudioPool[this._poolIdx % this._localAudioPool.length];
        this._poolIdx++;
        const params = new URLSearchParams({ se_id: seId, keyword: keyword || "" });
        audio.pause();
        audio.volume = effVol;
        audio.src = `${this.localSeEndpoint}?${params.toString()}`;
        audio.play().catch(() => {
          this._synthBuiltin(seId, effVol);
        });
        return;
      }

      // 1.5 AI生成カスタム波形レシピ (cse_*) がある場合はリアルタイム合成再生
      if (this.customRecipes.has(seId)) {
        this._synthCustomRecipe(this.customRecipes.get(seId), effVol);
        return;
      }

      // 2. 内蔵プロシージャルWeb Audioシンセ再生（ディスク・メモリ負荷ゼロ）
      this._synthBuiltin(seId, effVol);
    }

    _synthCustomRecipe(rcp, v) {
      const ctx = this._ensureCtx();
      if (!ctx || !rcp) return;
      const now = ctx.currentTime + 0.01;
      const dur = Math.max(0.05, Math.min(1.8, (Number(rcp.duration_ms) || 260) / 1000));
      const rep = Math.max(1, Math.min(6, Number(rcp.repeat_count) || 1));
      const gap = Math.max(0.04, Math.min(0.7, (Number(rcp.repeat_gap_ms) || 120) / 1000));
      const f0 = Math.max(40, Math.min(3400, Number(rcp.freq_start) || 520));
      const f1 = Math.max(30, Math.min(3600, Number(rcp.freq_end) || 780));
      const wt = rcp.wave_type || "sine";

      for (let i = 0; i < rep; i++) {
        const t = now + i * gap;
        if (wt === "noise_bandpass") {
          this._noiseBurst(ctx, t, dur, "bandpass", f0, 1.5, 0.24 * v);
        } else {
          this._tone(ctx, t, dur, wt, f0, f1, 0.24 * v);
        }
      }
    }

    _ensureCtx() {
      if (!this._ctx) {
        const AC = global.AudioContext || global.webkitAudioContext;
        if (!AC) return null;
        this._ctx = new AC();
      }
      if (this._ctx.state === "suspended") {
        this._ctx.resume().catch(() => {});
      }
      return this._ctx;
    }

    _getNoiseBuffer(ctx) {
      if (this._noiseBuf) return this._noiseBuf;
      const len = Math.floor(ctx.sampleRate * 0.65);
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const ch = buf.getChannelData(0);
      for (let i = 0; i < len; i++) {
        ch[i] = Math.random() * 2 - 1;
      }
      this._noiseBuf = buf;
      return buf;
    }

    _noiseBurst(ctx, t0, dur, filterType, freq, q, gainPeak) {
      const src = ctx.createBufferSource();
      src.buffer = this._getNoiseBuffer(ctx);
      src.loop = dur > 0.6;
      const flt = ctx.createBiquadFilter();
      flt.type = filterType;
      flt.frequency.setValueAtTime(freq, t0);
      flt.Q.setValueAtTime(q, t0);
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(gainPeak, t0 + Math.min(0.03, dur * 0.25));
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      src.connect(flt);
      flt.connect(g);
      g.connect(ctx.destination);
      src.start(t0);
      src.stop(t0 + dur + 0.02);
      src.onended = () => {
        src.disconnect();
        flt.disconnect();
        g.disconnect();
      };
    }

    _tone(ctx, t0, dur, type, fStart, fEnd, gainPeak) {
      const osc = ctx.createOscillator();
      osc.type = type;
      osc.frequency.setValueAtTime(fStart, t0);
      if (fEnd && fEnd !== fStart) {
        osc.frequency.exponentialRampToValueAtTime(Math.max(20, fEnd), t0 + dur);
      }
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.linearRampToValueAtTime(gainPeak, t0 + Math.min(0.018, dur * 0.2));
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
      osc.connect(g);
      g.connect(ctx.destination);
      osc.start(t0);
      osc.stop(t0 + dur + 0.02);
      osc.onended = () => {
        osc.disconnect();
        g.disconnect();
      };
    }

    _synthBuiltin(seId, v) {
      const ctx = this._ensureCtx();
      if (!ctx) return;
      const now = ctx.currentTime + 0.01;

      switch (seId) {
        case "footsteps_walk":
          [0, 0.28, 0.56].forEach((dt, i) => {
            this._tone(ctx, now + dt, 0.075, "triangle", i % 2 ? 155 : 140, 58, 0.26 * v);
            this._noiseBurst(ctx, now + dt, 0.055, "bandpass", 900, 1.8, 0.16 * v);
          });
          break;

        case "footsteps_run":
          [0, 0.14, 0.28, 0.42].forEach((dt, i) => {
            this._tone(ctx, now + dt, 0.06, "triangle", i % 2 ? 185 : 165, 65, 0.28 * v);
            this._noiseBurst(ctx, now + dt, 0.045, "bandpass", 1150, 1.6, 0.18 * v);
          });
          break;

        case "cloth_rustle":
          this._noiseBurst(ctx, now, 0.26, "bandpass", 2100, 1.1, 0.22 * v);
          this._noiseBurst(ctx, now + 0.09, 0.20, "bandpass", 1500, 1.4, 0.16 * v);
          break;

        case "hug_embrace":
          this._noiseBurst(ctx, now, 0.34, "bandpass", 1750, 0.9, 0.28 * v);
          this._tone(ctx, now + 0.04, 0.24, "sine", 130, 52, 0.32 * v);
          this._noiseBurst(ctx, now + 0.18, 0.26, "lowpass", 1100, 1.0, 0.18 * v);
          break;

        case "heartbeat":
          [0, 0.62].forEach((beat) => {
            this._tone(ctx, now + beat, 0.14, "sine", 78, 38, 0.44 * v);
            this._tone(ctx, now + beat + 0.17, 0.12, "sine", 66, 34, 0.32 * v);
          });
          break;

        case "heartbeat_fast":
          [0, 0.38, 0.76].forEach((beat) => {
            this._tone(ctx, now + beat, 0.11, "sine", 88, 42, 0.45 * v);
            this._tone(ctx, now + beat + 0.13, 0.10, "sine", 74, 38, 0.34 * v);
          });
          break;

        case "sparkle_twinkle":
          [587.3, 784.0, 1046.5, 1318.5, 1568.0].forEach((f, idx) => {
            this._tone(ctx, now + idx * 0.065, 0.34, "sine", f, f * 1.01, 0.17 * v);
          });
          break;

        case "blush_pop":
          this._tone(ctx, now, 0.16, "sine", 340, 690, 0.24 * v);
          this._tone(ctx, now + 0.11, 0.20, "sine", 520, 880, 0.18 * v);
          break;

        case "question_pon":
          this._tone(ctx, now, 0.22, "sine", 392, 622, 0.26 * v);
          break;

        case "surprised_biku":
          this._tone(ctx, now, 0.14, "triangle", 320, 980, 0.28 * v);
          this._tone(ctx, now + 0.08, 0.18, "sine", 980, 1320, 0.20 * v);
          break;

        case "angry_boom":
          this._tone(ctx, now, 0.28, "sawtooth", 125, 46, 0.24 * v);
          this._noiseBurst(ctx, now, 0.15, "lowpass", 420, 1.5, 0.24 * v);
          break;

        case "slap_tsukkomi":
          this._noiseBurst(ctx, now, 0.09, "bandpass", 2400, 0.8, 0.38 * v);
          this._tone(ctx, now, 0.08, "triangle", 260, 75, 0.32 * v);
          break;

        case "dark_yandere":
          this._tone(ctx, now, 0.95, "sine", 65.4, 58.0, 0.30 * v);
          this._tone(ctx, now + 0.03, 0.90, "triangle", 92.5, 87.3, 0.16 * v);
          break;

        case "sigh_soft":
          this._noiseBurst(ctx, now, 0.55, "bandpass", 950, 1.6, 0.14 * v);
          break;

        case "door_knock":
          [0, 0.19].forEach((dt) => {
            this._tone(ctx, now + dt, 0.075, "triangle", 210, 88, 0.36 * v);
            this._noiseBurst(ctx, now + dt, 0.04, "bandpass", 700, 2.2, 0.18 * v);
          });
          break;

        case "door_open":
          this._noiseBurst(ctx, now, 0.06, "highpass", 1800, 1.5, 0.20 * v);
          this._tone(ctx, now + 0.07, 0.38, "sawtooth", 190, 255, 0.09 * v);
          break;

        case "tea_pour":
          [0, 0.13, 0.26, 0.39, 0.52].forEach((dt, idx) => {
            this._tone(ctx, now + dt, 0.085, "sine", 420 + idx * 42, 610 + idx * 45, 0.15 * v);
          });
          this._noiseBurst(ctx, now, 0.58, "bandpass", 1600, 1.4, 0.10 * v);
          break;

        case "wind_breeze":
          this._noiseBurst(ctx, now, 0.85, "bandpass", 620, 1.9, 0.15 * v);
          break;

        case "magic_chime":
          [659.3, 880.0, 1174.7, 1568.0, 2093.0].forEach((f, i) => {
            this._tone(ctx, now + i * 0.055, 0.48, "sine", f, f * 1.005, 0.15 * v);
          });
          break;

        case "wedding_bell":
          [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
            this._tone(ctx, now + i * 0.22, 0.75, "sine", f, f, 0.24 * v);
            this._tone(ctx, now + i * 0.22, 0.45, "triangle", f * 2, f * 2, 0.08 * v);
          });
          break;

        default:
          this._noiseBurst(ctx, now, 0.18, "bandpass", 1800, 1.2, 0.18 * v);
          break;
      }
    }
  }

  class StagePresenter {
    constructor(elements, soundEngine) {
      this.bgEl = elements.bgEl;
      this.screenEl = elements.screenEl;
      this.rigEl = elements.rigEl;
      this.motionEl = elements.motionEl;
      this.swayEl = elements.swayEl || null;
      this.portraitEl = elements.portraitEl;
      this.overlayEl = elements.overlayEl;
      this.badgeEl = elements.badgeEl || null;
      this.sound = soundEngine;
      this._currentDir = null;
      this._activeMotionClass = "";
      this._activeSwayClass = "";
      this._rigTimer = null;

      if (this.motionEl) {
        this.motionEl.addEventListener("animationend", () => {
          if (this._activeMotionClass) {
            this.motionEl.classList.remove(this._activeMotionClass);
            this._activeMotionClass = "";
          }
        });
      }
      if (this.swayEl) {
        this.swayEl.addEventListener("animationend", () => {
          if (this._activeSwayClass) {
            this.swayEl.classList.remove(this._activeSwayClass);
            this._activeSwayClass = "";
          }
        });
      }
      if (this.screenEl) {
        this.screenEl.addEventListener("animationend", () => {
          this.screenEl.classList.remove("stage-screen-shake");
        });
      }
    }

    setDirection(stageDir) {
      this._currentDir = stageDir || {
        distance_preset: "normal",
        narration_scale: 1.0,
        dialogue_scale: 1.0,
        offset_x: 0,
        offset_y: 0,
        origin_y_pct: 55,
        narration_motion: "none",
        dialogue_motion: "nod",
        idle_motion: "none",
        transition_ms: 600,
        screen_effect: "none",
        bg_zoom: 1.02,
        bg_blur_px: 0,
        se_cues: [],
      };
    }

    applyStep(stepName, playSe = true) {
      const d = this._currentDir;
      if (!d || !this.rigEl) return;

      const isDiag = stepName === "dialogue";
      const scale = isDiag ? (d.dialogue_scale ?? 1.0) : (d.narration_scale ?? 1.0);
      const rawMotion = isDiag ? (d.dialogue_motion || "none") : (d.narration_motion || "none");
      const motion = rawMotion === "hair_body_sway" ? "sway_slow" : rawMotion;
      const idleMotion = d.idle_motion === "hair_body_sway" ? "sway_slow" : (d.idle_motion || "none");
      const offX = Number(d.offset_x) || 0;
      // スケールに応じた自然なYオフセット補間
      const baseOffY = Number(d.offset_y) || 0;
      const offY = scale > 1.04 ? baseOffY * ((scale - 1.0) / Math.max(0.08, (d.dialogue_scale || scale) - 1.0 || 0.2)) : baseOffY;
      const clampedOffY = Math.max(-12, Math.min(20, Number.isFinite(offY) ? offY : 0));
      const originY = d.origin_y_pct ?? (scale > 1.1 ? 24 : 55);
      const transMs = d.transition_ms ?? 620;

      // 1. カメラ拡大縮小・XY移動（プレゼンソフトのマジックムーブ補間）
      this.rigEl.classList.add("animating");
      this.rigEl.style.setProperty("--stage-origin-y", `${originY}%`);
      this.rigEl.style.setProperty("--stage-scale", String(scale));
      this.rigEl.style.setProperty("--stage-off-x", `${offX}vw`);
      this.rigEl.style.setProperty("--stage-off-y", `${clampedOffY.toFixed(2)}vh`);
      this.rigEl.style.setProperty("--stage-trans-ms", `${transMs}ms`);
      clearTimeout(this._rigTimer);
      this._rigTimer = setTimeout(() => {
        if (this.rigEl) this.rigEl.classList.remove("animating");
      }, transMs + 80);

      // 2. 背景の被写界深度（至近距離時の微細ズーム＆背景ボケ）
      if (this.bgEl) {
        const bgZ = isDiag ? (d.bg_zoom ?? 1.02) : Math.max(1.0, ((d.bg_zoom ?? 1.02) + 1.0) * 0.5);
        const bgBlur = isDiag ? (d.bg_blur_px ?? 0) : Math.max(0, (d.bg_blur_px ?? 0) * 0.5);
        this.bgEl.style.setProperty("--bg-zoom", String(bgZ.toFixed(3)));
        this.bgEl.style.setProperty("--bg-blur", `${bgBlur.toFixed(1)}px`);
      }

      // 3. 有限回数モーション発火
      if (this.motionEl) {
        if (this._activeMotionClass) {
          this.motionEl.classList.remove(this._activeMotionClass);
          this._activeMotionClass = "";
        }
        if (motion && motion !== "none") {
          void this.motionEl.offsetWidth; // 軽量リフローで同一モーション連続再生にも対応
          const cls = `mot-${motion}`;
          this._activeMotionClass = cls;
          this.motionEl.classList.add(cls);
        }
      }

      // 3.5 髪・全身のゆる揺れレイヤー（他モーションと干渉せず合成可能）
      if (this.swayEl) {
        if (this._activeSwayClass) {
          this.swayEl.classList.remove(this._activeSwayClass);
          this._activeSwayClass = "";
        }
        if (idleMotion === "sway_slow" && motion !== "sway_slow") {
          void this.swayEl.offsetWidth;
          this._activeSwayClass = "sway-active-slow";
          this.swayEl.classList.add(this._activeSwayClass);
        }
      }

      // 4. 画面エフェクト
      const fx = d.screen_effect || "none";
      if (this.overlayEl) {
        this.overlayEl.className = "stage-fx-overlay";
        if (fx && fx !== "none" && fx !== "screen_shake") {
          this.overlayEl.classList.add(`fx-${fx}`);
        }
      }
      if (fx === "screen_shake" && this.screenEl && isDiag) {
        this.screenEl.classList.remove("stage-screen-shake");
        void this.screenEl.offsetWidth;
        this.screenEl.classList.add("stage-screen-shake");
      }

      // 5. 効果音タイムライン再生
      if (playSe && this.sound) {
        this.sound.playCuesForStep(d.se_cues || [], stepName);
      }

      // 6. 演出ステータスバッジ更新
      if (this.badgeEl) {
        const pct = Math.round(scale * 100);
        const motLabel = MOTION_LABELS[motion] || motion;
        const idleTxt = (idleMotion === "sway_slow" && motion !== "sway_slow") ? " ＋ ゆる揺れ" : "";
        const seList = (d.se_cues || [])
          .filter((c) => (c.trigger || "dialogue") === stepName || c.trigger === "both")
          .map((c) => c.se_id);
        const seTxt = seList.length ? ` / 🔔 ${seList.join(", ")}` : "";
        this.badgeEl.textContent = `🎬 ${pct}% ・ ${motLabel}${idleTxt}${seTxt}`;
      }
    }

    playBeatMicroMotion(motionName, exprLabel = "") {
      const d = this._currentDir;
      if (motionName && motionName !== "none" && this.motionEl && MOTION_LABELS[motionName]) {
        if (this._activeMotionClass) {
          this.motionEl.classList.remove(this._activeMotionClass);
          this._activeMotionClass = "";
        }
        void this.motionEl.offsetWidth;
        const cls = `mot-${motionName}`;
        this._activeMotionClass = cls;
        this.motionEl.classList.add(cls);
      }
      if (this.badgeEl && d) {
        const scale = d.dialogue_scale ?? 1.0;
        const pct = Math.round(scale * 100);
        const mot = (motionName && motionName !== "none") ? motionName : (d.dialogue_motion || "none");
        const motLabel = MOTION_LABELS[mot] || mot;
        const exprTxt = exprLabel ? ` / 😊 ${exprLabel}` : "";
        this.badgeEl.textContent = `🎬 ${pct}% ・ ${motLabel}${exprTxt}`;
      }
    }
  }

  const BUILTIN_BGM_CATALOG = {
    calm_shrine: { title: "博麗神社の昼下がり", lead: "flute", scale: "japanese_in_sen", tempo: 92 },
    moriya_wind: { title: "風祝の社と山の風", lead: "flute", scale: "major_pentatonic", tempo: 106 },
    magic_forest: { title: "魔法の森の散策", lead: "musicbox", scale: "lydian_dream", tempo: 102 },
    scarlet_tea: { title: "紅魔館の優雅な午後", lead: "strings", scale: "waltz_warm", tempo: 114 },
    bamboo_eternity: { title: "迷いの竹林と永遠亭", lead: "piano", scale: "japanese_in_sen", tempo: 88 },
    sakura_netherworld: { title: "白玉楼の桜吹雪", lead: "koto", scale: "japanese_in_sen", tempo: 90 },
    subterranean_hearth: { title: "地霊殿の静かな灯火", lead: "musicbox", scale: "minor_dramatic", tempo: 86 },
    human_village: { title: "人里の賑わいと茶屋", lead: "piano", scale: "major_pentatonic", tempo: 116 },
    lively_banter: { title: "弾む会話とおてんば日和", lead: "zun_brass", scale: "major_pentatonic", tempo: 128 },
    sunset_nostalgia: { title: "茜色の縁側と帰り道", lead: "piano", scale: "waltz_warm", tempo: 84 },
    moonlight_mystery: { title: "月光と幻想の夜", lead: "musicbox", scale: "lydian_dream", tempo: 82 },
    sweet_romance: { title: "寄り添う二つの影", lead: "piano", scale: "waltz_warm", tempo: 90 },
    shy_heartbeat: { title: "急接近と高鳴る鼓動", lead: "musicbox", scale: "lydian_dream", tempo: 108 },
    tense_argument: { title: "張り詰めた空気とすれ違い", lead: "strings", scale: "minor_dramatic", tempo: 132 },
    dark_yandere: { title: "閉ざされた瞳の執着", lead: "musicbox", scale: "harmonic_yandere", tempo: 76 },
    climax_confession: { title: "想いが溢れる瞬間", lead: "zun_brass", scale: "waltz_warm", tempo: 98 },
    happy_wedding: { title: "幻想郷の祝福ベル", lead: "zun_brass", scale: "major_pentatonic", tempo: 112 },
  };

  const SCALE_MIDI_TABLE = {
    japanese_in_sen: [62, 63, 67, 69, 72, 74, 75, 79],
    major_pentatonic: [60, 62, 64, 67, 69, 72, 74, 76],
    lydian_dream: [60, 62, 64, 66, 67, 69, 71, 72],
    minor_dramatic: [57, 59, 60, 62, 64, 65, 67, 69],
    harmonic_yandere: [57, 59, 60, 62, 64, 65, 68, 69],
    waltz_warm: [60, 62, 64, 65, 67, 69, 71, 72],
  };

  const MOOD_PATTERNS = {
    calm_shrine: [0, 2, 3, 4, 3, 2, 1, 0, 2, 3, 5, 4, 3, 2, 1, 0],
    moriya_wind: [0, 2, 4, 5, 7, 5, 4, 2, 3, 4, 6, 5, 4, 2, 1, 0],
    magic_forest: [4, 2, 3, 5, 4, 1, 2, 0, 4, 5, 7, 6, 4, 3, 1, 0],
    scarlet_tea: [0, 2, 4, 5, 4, 2, 3, 5, 7, 6, 4, 2],
    bamboo_eternity: [4, 3, 2, 0, 1, 2, 3, 4, 5, 4, 2, 1, 0, 2, 1, 0],
    sakura_netherworld: [0, 1, 3, 4, 5, 4, 3, 1, 2, 3, 5, 7, 5, 4, 3, 0],
    subterranean_hearth: [0, 2, 4, 3, 2, 1, 0, 2, 4, 5, 4, 2, 1, 2, 0, 0],
    human_village: [0, 2, 4, 2, 3, 5, 4, 2, 4, 5, 7, 5, 4, 2, 1, 0],
    lively_banter: [0, 2, 4, 7, 5, 4, 2, 4, 5, 7, 6, 4, 5, 3, 2, 0],
    sunset_nostalgia: [4, 2, 0, 2, 3, 5, 4, 2, 3, 1, 0, 2],
    moonlight_mystery: [4, 6, 7, 6, 4, 3, 2, 4, 5, 7, 6, 4, 3, 2, 1, 0],
    sweet_romance: [0, 2, 4, 6, 5, 4, 2, 3, 4, 5, 7, 4],
    shy_heartbeat: [2, 4, 5, 4, 6, 5, 4, 2, 3, 5, 7, 6, 5, 4, 2, 0],
    tense_argument: [0, 2, 3, 5, 4, 2, 1, 0, 2, 4, 6, 5, 4, 3, 1, 0],
    dark_yandere: [0, 1, 4, 3, 1, 0, 6, 5, 4, 1, 3, 2, 1, 0, 6, 0],
    climax_confession: [0, 2, 4, 7, 6, 5, 4, 5, 7, 6, 4, 2],
    happy_wedding: [0, 2, 4, 7, 5, 7, 6, 4, 5, 4, 2, 4, 5, 7, 6, 7],
  };

  function midiToFreq(midi) {
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  class StageBgmEngine {
    constructor(soundEngine, options = {}) {
      this.sound = soundEngine;
      this.enabled = options.enabled !== false;
      this.volume = typeof options.volume === "number" ? options.volume : 0.42;
      this._ducked = false;
      this._currentMood = "";
      this._currentBgmId = "";
      this._currentTitle = "";
      this._currentCacheKey = "";
      this._currentSource = "none";
      this._lastTempo = 96;
      this._lastLead = "piano";
      this._lastScale = "japanese_in_sen";
      this._audioEl = new Audio();
      this._audioEl.loop = true;
      this._aiCache = new Map(); // cacheKey -> { url, model, title }
      this._arpTimer = null;
      this._fadeTimer = null;
      this._arpStep = 0;
    }

    _effectiveVolume() {
      const base = Math.max(0.0, Math.min(1.0, this.volume));
      return this._ducked ? base * 0.34 : base;
    }

    _clearFadeTimer() {
      if (this._fadeTimer) {
        clearInterval(this._fadeTimer);
        this._fadeTimer = null;
      }
    }

    _stopSynthTimer() {
      if (this._arpTimer) {
        clearInterval(this._arpTimer);
        this._arpTimer = null;
      }
    }

    _playAudioElementWithFadeIn(targetSrc) {
      this._stopSynthTimer();
      this._clearFadeTimer();
      if (targetSrc && this._audioEl.src !== targetSrc) {
        this._audioEl.src = targetSrc;
      }
      const targetVol = this._effectiveVolume();
      this._audioEl.volume = Math.min(0.03, targetVol);
      this._audioEl.play().catch(() => {});
      let step = 0;
      const steps = 6;
      this._fadeTimer = setInterval(() => {
        step++;
        const ratio = Math.min(1, step / steps);
        this._audioEl.volume = this._effectiveVolume() * ratio;
        if (step >= steps) {
          this._clearFadeTimer();
        }
      }, 50);
    }

    setEnabled(flag) {
      this.enabled = Boolean(flag);
      if (!this.enabled) {
        this.stopAll();
        return;
      }
      if (this._currentBgmId) {
        this.playLocalTrack(this._currentBgmId, this._currentTitle, this._currentMood);
      } else if (this._currentCacheKey && this._aiCache.has(this._currentCacheKey)) {
        this.playCachedAiBgm(this._currentCacheKey, this._currentMood, this._currentTitle);
      } else if (this._currentMood) {
        this.applyMood(this._currentMood, this._lastTempo || 96, this._currentCacheKey, {
          leadInstrument: this._lastLead,
          musicalScale: this._lastScale,
          title: this._currentTitle,
        });
      }
    }

    setVolume(vol) {
      this.volume = Math.max(0.02, Math.min(1.0, Number(vol) || 0.42));
      this._clearFadeTimer();
      this._audioEl.volume = this._effectiveVolume();
    }

    setDucked(isDucked) {
      this._ducked = Boolean(isDucked);
      if (!this._fadeTimer) {
        this._audioEl.volume = this._effectiveVolume();
      }
    }

    stopAll() {
      this._stopSynthTimer();
      this._clearFadeTimer();
      try {
        this._audioEl.pause();
      } catch (_e) {}
      this._currentSource = "stopped";
    }

    hasCachedAiBgm(cacheKey) {
      return Boolean(cacheKey && this._aiCache.has(cacheKey));
    }

    playLocalTrack(bgmId, title = "", mood = "") {
      if (!bgmId) return false;
      const targetUrl = `${window.location.origin}/local/assets/bgm?bgm_id=${encodeURIComponent(bgmId)}`;
      const samePlaying = (
        this._currentSource === "local_audio" &&
        this._currentBgmId === bgmId &&
        !this._audioEl.paused
      );
      this._currentBgmId = bgmId;
      if (mood) this._currentMood = mood;
      this._currentTitle = title || this._currentTitle || "ローカルBGM";
      this._currentSource = "local_audio";
      if (!this.enabled) return true;
      if (samePlaying) {
        this._audioEl.volume = this._effectiveVolume();
        return true;
      }
      this._playAudioElementWithFadeIn(targetUrl);
      return true;
    }

    playCachedAiBgm(cacheKey, mood, title = "") {
      const item = this._aiCache.get(cacheKey);
      if (!item) return false;
      this._currentBgmId = "";
      this._currentCacheKey = cacheKey;
      this._currentMood = mood || this._currentMood || "calm_shrine";
      this._currentTitle = title || item.title || BUILTIN_BGM_CATALOG[this._currentMood]?.title || "AI作曲BGM";
      this._currentSource = item.model || "ai_composer";
      if (!this.enabled) return true;
      if (this._audioEl.src === item.url && !this._audioEl.paused) {
        this._audioEl.volume = this._effectiveVolume();
        return true;
      }
      this._playAudioElementWithFadeIn(item.url);
      return true;
    }

    registerAndPlayAiBgmBase64(cacheKey, mood, b64, mimeType = "audio/wav", usedModel = "lyria-3-clip-preview", title = "") {
      if (!b64) return false;
      try {
        const bin = atob(b64);
        const bytes = new Uint8Array(bin.length);
        for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
        const blob = new Blob([bytes], { type: mimeType || "audio/wav" });
        const url = URL.createObjectURL(blob);

        if (this._aiCache.has(cacheKey)) {
          URL.revokeObjectURL(this._aiCache.get(cacheKey).url);
        }
        this._aiCache.set(cacheKey, { url, model: usedModel, title: title || "" });
        while (this._aiCache.size > 7) {
          const oldestKey = this._aiCache.keys().next().value;
          URL.revokeObjectURL(this._aiCache.get(oldestKey).url);
          this._aiCache.delete(oldestKey);
        }

        if (this.enabled) {
          return this.playCachedAiBgm(cacheKey, mood, title);
        }
        return true;
      } catch (_err) {
        return false;
      }
    }

    _playLeadInstrumentNote(ctx, now, durSec, lead, freq, vol) {
      if (!this.sound) return;
      if (lead === "zun_brass") {
        this.sound._tone(ctx, now, durSec * 1.05, "sawtooth", freq, freq * 1.003, vol * 0.62);
        this.sound._tone(ctx, now, durSec * 1.05, "triangle", freq * 2, freq * 2, vol * 0.24);
      } else if (lead === "koto") {
        this.sound._tone(ctx, now, durSec * 0.9, "triangle", freq, freq * 0.998, vol * 0.95);
        this.sound._tone(ctx, now, durSec * 0.45, "sine", freq * 3, freq * 3, vol * 0.3);
      } else if (lead === "flute") {
        this.sound._tone(ctx, now, durSec * 1.25, "sine", freq * 0.996, freq * 1.002, vol * 0.92);
        this.sound._tone(ctx, now, durSec * 1.1, "triangle", freq * 2, freq * 2, vol * 0.16);
      } else if (lead === "strings") {
        this.sound._tone(ctx, now, durSec * 1.4, "triangle", freq, freq * 1.002, vol * 0.78);
        this.sound._tone(ctx, now, durSec * 1.35, "sine", freq * 1.5, freq * 1.5, vol * 0.22);
      } else if (lead === "musicbox") {
        this.sound._tone(ctx, now, durSec * 1.15, "sine", freq * 2, freq * 2, vol * 0.58);
        this.sound._tone(ctx, now, durSec * 1.3, "sine", freq, freq, vol * 0.55);
      } else {
        // piano
        this.sound._tone(ctx, now, durSec * 1.2, "triangle", freq, freq, vol * 0.75);
        this.sound._tone(ctx, now, durSec * 0.7, "sine", freq * 2, freq * 2, vol * 0.28);
      }
    }

    applyMood(mood, tempoBpm = 96, cacheKey = "", options = {}) {
      const resolvedMood = BUILTIN_BGM_CATALOG[mood] ? mood : "calm_shrine";
      const cat = BUILTIN_BGM_CATALOG[resolvedMood];
      const lead = options.leadInstrument || cat.lead || "piano";
      const scaleName = SCALE_MIDI_TABLE[options.musicalScale] ? options.musicalScale : cat.scale;
      const bpm = Math.max(60, Math.min(172, Number(tempoBpm) || cat.tempo || 96));

      this._currentBgmId = "";
      this._currentCacheKey = cacheKey || "";
      this._currentTitle = options.title || cat.title;

      if (!options.forceSynth && cacheKey && this._aiCache.has(cacheKey)) {
        this._currentMood = resolvedMood;
        this._lastTempo = bpm;
        this._lastLead = lead;
        this._lastScale = scaleName;
        this.playCachedAiBgm(cacheKey, resolvedMood, this._currentTitle);
        return;
      }

      const alreadySameSynth = (
        this._currentSource.startsWith("builtin_synth") &&
        this._currentMood === resolvedMood &&
        this._lastLead === lead &&
        this._lastScale === scaleName &&
        Boolean(this._arpTimer)
      );

      this._currentMood = resolvedMood;
      this._lastTempo = bpm;
      this._lastLead = lead;
      this._lastScale = scaleName;
      this._currentSource = `builtin_synth:${lead}`;

      if (!this.enabled) return;
      if (alreadySameSynth) return;

      this._clearFadeTimer();
      try {
        this._audioEl.pause();
      } catch (_e) {}
      this._stopSynthTimer();

      const midis = SCALE_MIDI_TABLE[scaleName] || SCALE_MIDI_TABLE.japanese_in_sen;
      const pattern = MOOD_PATTERNS[resolvedMood] || MOOD_PATTERNS.calm_shrine;
      const isWaltz = scaleName === "waltz_warm" || resolvedMood === "scarlet_tea";
      const stepMs = Math.max(210, Math.min(680, Math.round((60000 / bpm) * 0.5)));
      const stepSec = stepMs / 1000;
      this._arpStep = 0;

      this._arpTimer = setInterval(() => {
        if (!this.enabled || !this.sound) return;
        const ctx = this.sound._ensureCtx();
        if (!ctx || ctx.state !== "running") return;

        const stepIdx = this._arpStep++;
        const deg = pattern[stepIdx % pattern.length] % midis.length;
        const melMidi = midis[deg];
        const v = this._effectiveVolume() * 0.22;
        const now = ctx.currentTime + 0.012;

        this._playLeadInstrumentNote(ctx, now, stepSec, lead, midiToFreq(melMidi), v);

        const barLen = isWaltz ? 3 : 4;
        if (stepIdx % barLen === 0) {
          const chordRootIdx = Math.floor(stepIdx / barLen) % 4;
          const rootDeg = [0, 3, 4, 0][chordRootIdx];
          const bassMidi = midis[rootDeg % midis.length] - 24;
          const chordM1 = midis[rootDeg % midis.length] - 12;
          const chordM2 = midis[(rootDeg + 2) % midis.length] - 12;
          this.sound._tone(ctx, now, stepSec * barLen * 0.95, "sine", midiToFreq(bassMidi), midiToFreq(bassMidi), v * 0.72);
          this.sound._tone(ctx, now, stepSec * barLen * 0.85, "sine", midiToFreq(chordM1), midiToFreq(chordM1), v * 0.42);
          this.sound._tone(ctx, now, stepSec * barLen * 0.85, "sine", midiToFreq(chordM2), midiToFreq(chordM2), v * 0.36);
        }
      }, stepMs);
    }

    getCurrentInfo() {
      return {
        enabled: this.enabled,
        mood: this._currentMood,
        bgmId: this._currentBgmId,
        title: this._currentTitle,
        source: this._currentSource,
        lead: this._lastLead,
        tempo: this._lastTempo,
      };
    }

    getStatusLabel() {
      if (!this.enabled) return "🎵 BGM:OFF";
      const rawTitle = this._currentTitle || BUILTIN_BGM_CATALOG[this._currentMood]?.title || "ON";
      const shortTitle = rawTitle.length > 9 ? `${rawTitle.slice(0, 9)}…` : rawTitle;
      if (this._currentSource === "local_audio") return `🎵 ${shortTitle}`;
      if (this._currentSource.includes("lyria") || this._currentSource.includes("composer") || this._currentSource.includes("poly_synth")) {
        return `🎼 ${shortTitle}`;
      }
      return `🎵 ${shortTitle}`;
    }
  }

  global.BUILTIN_BGM_CATALOG = BUILTIN_BGM_CATALOG;
  global.StageSoundEngine = StageSoundEngine;
  global.StageBgmEngine = StageBgmEngine;
  global.StagePresenter = StagePresenter;
  global.STAGE_MOTION_LABELS = MOTION_LABELS;
})(window);
