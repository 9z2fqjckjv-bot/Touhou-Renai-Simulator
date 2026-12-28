/**
 * 『東方キャラ立絵スタジオ』完全連動 ライブPSDコンポジタ＆リアルタイム感情推移・瞬き・口パク監督エンジン (tachie_live_psd.js)
 * 特徴:
 *   - 会話内容に合わせて『東方キャラ立絵スタジオ』の全機能（PSD衣装・ポーズ差分切替、目・口・眉パーツ個別組替、
 *     漫符・涙・汗・赤面・青ざめ・顔影ON/OFF、部位別色変え、スポイト色置換、水平反転、時間帯・感情フィルター）を自動駆動
 *   - 【リアルタイム表情変化】1つのセリフ（および地の文）の途中でも、発話句ごとの感情変化（驚き→照れ隠し→微笑み 等）を
 *     AquesTalk音声波形の息継ぎ無音区間・マルチセグメント秒数（またはボイスOFF時の読解テンポ）と完全同期して165msクロスフェード切替
 *   - 各感情ビートごとに自然な瞬き（単発＋時折パチパチ2連瞬き）と発話リップシンクが干渉ゼロで協調動作
 *   - 初回ビートのみ即時合成し、2ビート目以降はアイドルフレームで非同期バックグラウンド合成することで表示待ち時間ゼロを実現
 *   - 同時に1キャラ分のPSDのみオンメモリ保持し、同一レイヤー状態フレームの重複合成排除とBlob URL自動revokeでメモリリークを完全防止
 */
(function (global) {
  "use strict";

  const PRESETS_DEF = {
    "通常": { eyes: ["普通目", "普通", "通常"], mouth: ["口閉じ", "閉じ", "普通", "口閉じ笑い"], brow: ["普通", "通常"], effect: [] },
    "笑顔": { eyes: ["笑い目", "笑目", "笑い", "閉じ目(上)", "閉じ目（上）", "目閉じ", "閉じ目(下)"], mouth: ["口閉じ笑い", "小口笑い", "笑い"], brow: ["笑う", "笑い", "余裕", "普通"], effect: [] },
    "大笑い": { eyes: ["笑い目", "笑目", "笑い", "閉じ目(上)", "閉じ目（上）", "目閉じ", "閉じ目(下)"], mouth: ["大口笑い", "大口開け", "ワハハ"], brow: ["笑う", "笑い", "余裕", "普通"], effect: ["うきうき"] },
    "怒り": { eyes: ["見開き目", "見開き", "普通目", "強気"], mouth: ["むっ", "口閉じ(むっ)", "ぐぬぬ", "への字", "食いしばり"], brow: ["怒り", "怒る", "強気"], effect: ["いらっ", "怒り"] },
    "困り・焦り": { eyes: ["普通目", "見開き目", "見開き"], mouth: ["あわわ", "小口開け"], brow: ["困り", "困る", "泣く"], effect: ["汗", "困り"] },
    "泣き顔": { eyes: ["目閉じ", "閉じ目(下)", "閉じ目（下）", "閉じ目", "ジト目", "細目", "見開き目"], mouth: ["あわわ", "への字", "口閉じ"], brow: ["泣く", "困り", "困る"], effect: ["涙"] },
    "驚き": { eyes: ["見開き目", "見開き"], mouth: ["小口開け", "大口開け", "あわわ"], brow: ["驚く", "困り", "困る"], effect: ["気づき"] },
    "ジト目・呆れ": { eyes: ["ジト目", "細目", "呆れ"], mouth: ["口閉じ", "口閉じ(むっ)", "むっ"], brow: ["強気", "余裕", "普通"], effect: ["どんより"] },
    "照れ笑い": { eyes: ["笑い目", "笑目", "笑い", "閉じ目(上)", "閉じ目（上）", "目閉じ", "普通目"], mouth: ["小口笑い", "口閉じ笑い"], brow: ["困り", "困る", "笑う", "普通"], effect: ["赤面", "照れ", "ハート"] },
    "目閉じ・眠り": { eyes: ["目閉じ", "閉じ目(下)", "閉じ目（下）", "閉じ目", "閉目", "眠気", "寝顔"], mouth: ["口閉じ", "口閉じ(むっ)"], brow: ["普通", "余裕"], effect: [] },
    "やられ・青ざめ": { eyes: ["目閉じ", "閉じ目(下)", "閉じ目（下）", "ぐるぐる", "見開き目", "細目(光無)", "普通目(光無)"], mouth: ["あわわ", "への字", "食いしばり"], brow: ["困り", "困る", "泣く"], effect: ["顔影", "青ざめ", "汗"] },
    "強気・睨み": { eyes: ["普通目", "ジト目", "細目"], mouth: ["口閉じ笑い", "にたり", "むっ"], brow: ["強気", "余裕", "怒り", "怒る"], effect: [] },
    "ドヤ顔": { eyes: ["普通目", "ジト目", "細目"], mouth: ["にたり", "口閉じ笑い", "小口笑い"], brow: ["余裕", "強気", "普通"], effect: [] },
    "不機嫌": { eyes: ["細目", "ジト目", "普通目"], mouth: ["むっ", "口閉じ(むっ)", "への字", "口閉じ"], brow: ["怒り", "怒る", "強気"], effect: ["いらっ"] },
    "微笑み": { eyes: ["普通目", "笑い目", "笑い"], mouth: ["口閉じ笑い", "小口笑い"], brow: ["笑う", "普通"], effect: [] },
    "照れ": { eyes: ["普通目", "笑い目", "目閉じ"], mouth: ["小口笑い", "口閉じ笑い", "あわわ"], brow: ["困り", "困る", "普通"], effect: ["赤面", "照れ"] },
    "疑問": { eyes: ["普通目", "見開き目"], mouth: ["小口開け", "口閉じ"], brow: ["普通", "困り"], effect: ["？"] },
    "病み": { eyes: ["見開き目", "細目(光無)", "普通目(光無)"], mouth: ["小口笑い", "にたり", "口閉じ笑い"], brow: ["困り", "普通"], effect: ["顔影", "青ざめ"] },
  };

  const ALREADY_CLOSED_EYE_RE = /目閉じ|閉じ目|閉目|^閉じ$|笑い目|笑目|^笑い$|眠|寝|＞＜|><|ぐるぐる/;
  const BLINK_EYE_CANDIDATES = ["目閉じ", "閉じ目(下)", "閉じ目（下）", "閉じ目", "閉目", "閉じ", "眠気", "眠り", "寝顔"];
  const VALID_BLINK_TARGET_RE = /目閉じ|閉じ目[（(]下[)）]|^閉じ目$|^閉目$|^閉じ$|眠気|眠り|寝顔/;

  const SUB_ENTITY_RE = /(?:^|\/)\s*[!*]*(人形|ちっさいの|上海|蓬莱|傘|オプション|使い魔)(?:\s|\/|$)/;
  const ACCESSORY_ONLY_STEM_RE = /^(帽子|白楼剣.*|.*単品|上海|蓬莱)$/;

  function normStr(s) {
    return String(s || "").normalize("NFKC").trim();
  }

  function cleanLayerName(s) {
    return String(s || "").replace(/^\s*[!*]+/, "").trim();
  }

  function isStarExclusiveName(rawName) {
    return /^\s*\*/.test(String(rawName || ""));
  }

  function isSampleGroupName(rawName) {
    const n = normStr(rawName);
    return n.includes("表情サンプル") || n.includes("サンプル");
  }

  function visibleCharLen(s) {
    return String(s || "").replace(/[\s「」『』（）()…・〜～—―─、。！？!?]/g, "").length;
  }

  /**
   * セリフ文字列を元の文字を一切欠損させずに 1〜maxBeats 個の自然な発話句へ分割する。
   * セーブデータ復元時やオフライン時でもクライアント単体で会話途中の表情変化を駆動可能にする。
   */
  function splitDialogueClausesExact(text, maxBeats = 4) {
    const raw = String(text || "");
    if (raw.trim().length < 10) return raw ? [raw] : [];

    const n = raw.length;
    const closingQuotes = new Set(["」", "』", "）", ")", "】", "〉", "》", '"', "'"]);
    const clauses = [];
    let start = 0;
    let i = 0;

    while (i < n) {
      const ch = raw[i];
      if ("。！？!?".includes(ch)) {
        let j = i + 1;
        while (j < n && "。！？!?…・〜～ ".includes(raw[j])) j++;
        const rem = raw.slice(j);
        const remOnlyClosing = Array.from(rem).every((c) => closingQuotes.has(c) || /\s/.test(c));
        if (visibleCharLen(raw.slice(start, j)) >= 3 && visibleCharLen(rem) >= 4 && !remOnlyClosing) {
          clauses.push(raw.slice(start, j));
          start = j;
          i = j;
          continue;
        }
      }
      if (
        ("…―─".includes(ch) && i + 1 < n && raw[i + 1] === ch) ||
        (ch === "…" && /^…+(?:でも|だけど|けれど|ただ|もっとも|それに|ふふ|あはは)/.test(raw.slice(i)))
      ) {
        let j = i + 1;
        while (j < n && "…―─ ".includes(raw[j])) j++;
        if (visibleCharLen(raw.slice(start, i)) >= 5 && visibleCharLen(raw.slice(j)) >= 4) {
          clauses.push(raw.slice(start, i));
          start = i;
          i = j;
          continue;
        }
      }
      i++;
    }
    if (start < n) clauses.push(raw.slice(start));

    if (clauses.length <= 1 && visibleCharLen(raw) >= 16) {
      clauses.length = 0;
      start = 0;
      for (let k = 0; k < n; k++) {
        if ("、，".includes(raw[k]) && visibleCharLen(raw.slice(start, k + 1)) >= 7 && visibleCharLen(raw.slice(k + 1)) >= 7) {
          clauses.push(raw.slice(start, k + 1));
          start = k + 1;
          if (clauses.length >= 2) break;
        }
      }
      if (start < n) clauses.push(raw.slice(start));
    }

    while (clauses.length > maxBeats) {
      let minIdx = 0;
      let minScore = Infinity;
      for (let k = 0; k < clauses.length - 1; k++) {
        const sc = clauses[k].length + clauses[k + 1].length;
        if (sc < minScore) {
          minScore = sc;
          minIdx = k;
        }
      }
      clauses.splice(minIdx, 2, clauses[minIdx] + clauses[minIdx + 1]);
    }
    return clauses.length ? clauses : [raw];
  }

  function inferClauseBeatClient(clauseText, beatIdx, totalBeats, baseEmotion = "normal", preferBlush = false, affection = 20, delta = 0) {
    const t = String(clauseText || "").trim();
    const hasBlush = Boolean(preferBlush || baseEmotion === "blush");

    if (baseEmotion === "yandere" || /逃がさない|私だけ|一生閉じ込|壊し|絶対に離さ|他の女|他の子.*許さ/.test(t)) {
      return {
        clause_text: clauseText, emotion: "yandere", preset: "病み",
        eyes: "見開き目(光無)", mouth: "小口笑い", talking_open_mouth: "小口開け", brow: "困る",
        manpu_effects: ["顔影", "青ざめ", "赤面"], motion: beatIdx > 0 ? "lean_in" : "none",
      };
    }
    if (/べ、別に|ち、違|な、何よ|恥ずかし|照れ|赤く|ドキドキ|ばか|バカ|見ないで|近すぎ|意識し|顔が熱|う、うるさ|勘違い/.test(t)) {
      const isTsun = /別に|何よ|ばか|バカ|見ないで|うるさ|勘違い/.test(t);
      const isPanic = /っ！|！？|ち、違|な、何/.test(t);
      return {
        clause_text: clauseText, emotion: "blush", preset: "照れ",
        eyes: isTsun ? "ジト目" : (isPanic ? "見開き目" : "普通目"),
        mouth: isTsun ? "むっ" : (isPanic ? "あわわ" : "口閉じ笑い"),
        talking_open_mouth: "小口開け", brow: "困る",
        manpu_effects: isPanic ? ["赤面", "汗"] : ["赤面", "照れ"],
        motion: beatIdx > 0 ? "sway_gentle" : "none",
      };
    }
    if (
      /いい加減に|失礼|勝手な|勝手に|許さない|帰れ|怒る|ムカ|ふざけ|邪魔|無礼|失敬|物騒|生意気|最低|黙れ|何言ってる|ちょ、ちょっと/.test(t) ||
      (baseEmotion === "angry" && /ちょっと|あんた|お前|どういう|ないんじゃ/.test(t))
    ) {
      return {
        clause_text: clauseText, emotion: "angry", preset: "怒り",
        eyes: "見開き目", mouth: "むっ", talking_open_mouth: "小口開け", brow: "怒り",
        manpu_effects: ["いらっ", "怒り"], motion: beatIdx > 0 ? "shake_angry" : "none",
      };
    }
    if (/えっ|わっ|きゃっ|おっと|あれ[、…ぇ！]|まさか|本当！？|本気！？|びっくり|見かけない|！？|\?!/.test(t)) {
      const happy = /わぁ|すご|綺麗|素敵|嬉し/.test(t);
      const eff = happy ? ["気づき", "うきうき"] : ["気づき"];
      if (hasBlush && !eff.includes("赤面")) eff.push("赤面");
      return {
        clause_text: clauseText, emotion: happy ? "smile" : "surprised", preset: happy ? "微笑み" : "驚き",
        eyes: "見開き目", mouth: happy ? "小口笑い" : "小口開け", talking_open_mouth: happy ? "小口笑い" : "大口開け",
        brow: "驚く", manpu_effects: eff, motion: beatIdx > 0 ? "surprised_jolt" : "none",
      };
    }
    if (/ひどい|悲しい|寂しい|泣き|涙|ぐすっ|辛い|見捨て|嫌われ/.test(t)) {
      return {
        clause_text: clauseText, emotion: "sad", preset: "泣き顔",
        eyes: /ぐすっ|涙|泣/.test(t) ? "目閉じ" : "ジト目", mouth: "への字", talking_open_mouth: "あわわ",
        brow: "泣く", manpu_effects: ["涙"], motion: beatIdx > 0 ? "tremble" : "none",
      };
    }
    if (/はぁ…|やれやれ|まったく|呆れ|怪しい|警戒|寝転がって|何者|新手の妖怪|ジロジロ|趣味が悪|距離を置|困った|ため息/.test(t)) {
      const baseEff = /困|何者|警戒/.test(t) ? ["汗"] : ["どんより"];
      return {
        clause_text: clauseText, emotion: "troubled", preset: "ジト目・呆れ",
        eyes: "ジト目", mouth: "口閉じ", talking_open_mouth: "小口開け",
        brow: /困|はぁ|何者/.test(t) ? "困る" : "強気",
        manpu_effects: hasBlush ? ["赤面", baseEff[0]] : baseEff,
        motion: beatIdx > 0 ? "head_tilt" : "none",
      };
    }
    if (/ふふん|当然|任せ|私にかかれ|おもちゃ|遊んで|覚悟|余裕|くっくっ|試して|退屈しない/.test(t)) {
      return {
        clause_text: clauseText, emotion: "smug", preset: "ドヤ顔",
        eyes: /ふふん|くっくっ|おもちゃ/.test(t) ? "ジト目" : "普通目",
        mouth: "口閉じ笑い", talking_open_mouth: "小口笑い", brow: "余裕",
        manpu_effects: hasBlush ? ["赤面"] : [], motion: beatIdx > 0 ? "lean_in" : "none",
      };
    }
    if (/あはは|大好き|愛して|最高よ|最高だ|大歓迎|幸せ|結婚/.test(t) || (delta >= 20 && beatIdx === totalBeats - 1)) {
      return {
        clause_text: clauseText, emotion: "smile", preset: "笑顔",
        eyes: "笑い目", mouth: "小口笑い", talking_open_mouth: "大口笑い", brow: "笑う",
        manpu_effects: (hasBlush || affection >= 70) ? ["赤面", "ハート"] : ["うきうき"],
        motion: beatIdx > 0 ? "double_bounce" : "none",
      };
    }
    if (/ふふ|くすっ|ありがと|嬉しい|素敵|好き|楽しい|よろしく|一緒に|いいわよ|いいよ|歓迎|可愛い|綺麗|お茶|仲良く|安心/.test(t)) {
      const eff = (hasBlush || affection >= 60) ? ["赤面"] : [];
      if (affection >= 78 && /好き|一緒|嬉し/.test(t)) eff.push("ハート");
      return {
        clause_text: clauseText, emotion: hasBlush ? "blush" : "smile", preset: hasBlush ? "照れ" : "微笑み",
        eyes: "普通目", mouth: "小口笑い", talking_open_mouth: "口閉じ笑い", brow: "笑う",
        manpu_effects: eff, motion: beatIdx > 0 ? "nod" : "none",
      };
    }
    if (/[？?]\s*[」』）)]*$|かしら[？?]?|かな[？?]|かい[？?]|なの[？?]|ですか[？?]/.test(t) || (!/[！!]\s*[」』）)]*$/.test(t) && /教えて|聞かせて|どこから|誰/.test(t))) {
      return {
        clause_text: clauseText, emotion: "question", preset: "疑問",
        eyes: "普通目", mouth: "小口開け", talking_open_mouth: "口閉じ", brow: "普通",
        manpu_effects: hasBlush ? ["赤面", "？"] : ["？"], motion: beatIdx > 0 ? "head_tilt" : "none",
      };
    }

    if (baseEmotion === "smile") {
      return {
        clause_text: clauseText, emotion: "smile", preset: "微笑み",
        eyes: "普通目", mouth: beatIdx % 2 === 0 ? "口閉じ笑い" : "小口笑い", talking_open_mouth: "小口笑い",
        brow: "笑う", manpu_effects: hasBlush ? ["赤面"] : [], motion: beatIdx > 0 ? "nod" : "none",
      };
    }
    if (baseEmotion === "blush" || hasBlush) {
      return {
        clause_text: clauseText, emotion: "blush", preset: "照れ",
        eyes: "普通目", mouth: beatIdx === totalBeats - 1 ? "口閉じ笑い" : "小口開け", talking_open_mouth: "小口笑い",
        brow: "困る", manpu_effects: ["赤面", "照れ"], motion: beatIdx > 0 ? "sway_gentle" : "none",
      };
    }
    if (baseEmotion === "angry") {
      return {
        clause_text: clauseText, emotion: "angry", preset: beatIdx === 0 ? "不機嫌" : "怒り",
        eyes: beatIdx === 0 ? "ジト目" : "見開き目", mouth: "むっ", talking_open_mouth: "小口開け",
        brow: "怒り", manpu_effects: ["いらっ"], motion: "none",
      };
    }
    const endWarm = beatIdx === totalBeats - 1 && totalBeats >= 2 && delta >= 0;
    return {
      clause_text: clauseText, emotion: "normal", preset: endWarm ? "微笑み" : "通常",
      eyes: "普通目", mouth: endWarm ? "口閉じ笑い" : "小口開け", talking_open_mouth: "小口開け",
      brow: endWarm ? "笑う" : "普通", manpu_effects: hasBlush ? ["赤面"] : [],
      motion: endWarm ? "nod" : "none",
    };
  }

  function buildClientExpressionTimeline(dialogueText, tachieDir, sceneMeta = {}) {
    const td = tachieDir || {};
    const baseEmotion = sceneMeta.emotion || "normal";
    const preferBlush = Boolean(sceneMeta.prefer_blush);
    const affection = Number(sceneMeta.affection ?? 20);
    const delta = Number(sceneMeta.affection_delta ?? 0);

    const rawTl = Array.isArray(td.expression_timeline) ? td.expression_timeline.filter((x) => x && typeof x === "object") : [];
    const clauses = splitDialogueClausesExact(dialogueText || "", 4);

    let beats = [];
    if (rawTl.length >= 2 && (!clauses.length || rawTl.length === clauses.length)) {
      beats = rawTl.map((b, idx) => {
        const cl = clauses[idx] || b.clause_text || "";
        const inf = inferClauseBeatClient(cl, idx, rawTl.length, baseEmotion, preferBlush, affection, delta);
        return {
          clause_text: cl,
          emotion: b.emotion || inf.emotion,
          preset: b.preset || inf.preset || td.preset || "通常",
          eyes: b.eyes || inf.eyes || td.eyes || "普通目",
          mouth: b.mouth || inf.mouth || td.mouth || "口閉じ",
          talking_open_mouth: b.talking_open_mouth || inf.talking_open_mouth || td.talking_open_mouth || "小口開け",
          brow: b.brow || inf.brow || td.brow || "普通",
          manpu_effects: Array.isArray(b.manpu_effects) ? [...b.manpu_effects] : inf.manpu_effects,
          motion: b.motion || inf.motion || "none",
        };
      });
    } else if (clauses.length >= 2) {
      beats = clauses.map((cl, idx) => inferClauseBeatClient(cl, idx, clauses.length, baseEmotion, preferBlush, affection, delta));
      if (rawTl.length === 1) {
        const r0 = rawTl[0];
        if (r0.eyes) beats[0].eyes = r0.eyes;
        if (r0.mouth) beats[0].mouth = r0.mouth;
        if (r0.brow) beats[0].brow = r0.brow;
        if (r0.preset) beats[0].preset = r0.preset;
      } else if (td.eyes && !rawTl.length && beats.length === 1) {
        beats[0].eyes = td.eyes;
      }
    } else {
      beats = [{
        clause_text: dialogueText || "",
        emotion: baseEmotion,
        preset: td.preset || "通常",
        eyes: td.eyes || "普通目",
        mouth: td.mouth || "口閉じ",
        talking_open_mouth: td.talking_open_mouth || "小口開け",
        brow: td.brow || "普通",
        manpu_effects: Array.isArray(td.manpu_effects) ? [...td.manpu_effects] : (preferBlush ? ["赤面"] : []),
        motion: "none",
      }];
    }

    // 会話途中で一度赤面した頬の赤みは、直後の穏やかな微笑み句でも急激に消えず自然に残るようにする
    let blushedSoFar = preferBlush;
    for (let i = 0; i < beats.length; i++) {
      const effs = Array.isArray(beats[i].manpu_effects) ? [...beats[i].manpu_effects] : [];
      if (effs.some((e) => /赤面|照/.test(e)) || beats[i].emotion === "blush") {
        blushedSoFar = true;
      } else if (blushedSoFar && (beats[i].emotion === "smile" || beats[i].emotion === "normal" || beats[i].emotion === "question")) {
        effs.push("赤面");
      }
      beats[i].manpu_effects = effs;

      if (i > 0) {
        const prev = beats[i - 1];
        const cur = beats[i];
        if (
          cur.eyes === prev.eyes &&
          cur.mouth === prev.mouth &&
          cur.brow === prev.brow &&
          JSON.stringify(cur.manpu_effects) === JSON.stringify(prev.manpu_effects)
        ) {
          if (cur.emotion === "smile" || cur.emotion === "blush") {
            cur.mouth = prev.mouth === "口閉じ笑い" ? "小口笑い" : "口閉じ笑い";
          } else if (cur.emotion === "angry") {
            cur.eyes = prev.eyes === "ジト目" ? "見開き目" : "ジト目";
          } else {
            cur.preset = delta >= 0 ? "微笑み" : "ジト目・呆れ";
            cur.mouth = delta >= 0 ? "口閉じ笑い" : "口閉じ";
            cur.brow = delta >= 0 ? "笑う" : "困る";
          }
        }
      }
    }
    return beats;
  }

  function inferSecondNarrationLook(narrationText, td, baseBeat0) {
    const nt = String(narrationText || "").trim();
    if (visibleCharLen(nt) < 22) return null;
    const secondHalf = nt.slice(Math.floor(nt.length * 0.42));
    if (/頬を赤|赤く染|耳まで赤|照れ|顔を背け|目を逸ら/.test(secondHalf)) {
      return { preset: "照れ", eyes: "ジト目", mouth: "口閉じ", brow: "困る", manpu: ["赤面", "照れ"], emotion: "blush" };
    }
    if (/微笑|頬を緩|目を細め|嬉しそう|にっこり|笑みを/.test(secondHalf)) {
      return { preset: "微笑み", eyes: "普通目", mouth: "口閉じ笑い", brow: "笑う", manpu: (td.manpu_effects || []).includes("赤面") ? ["赤面"] : [], emotion: "smile" };
    }
    if (/目を丸く|目を見開|ハッと|驚い|息を呑|ビクッ/.test(secondHalf)) {
      return { preset: "驚き", eyes: "見開き目", mouth: "小口開け", brow: "驚く", manpu: ["気づき"], emotion: "surprised" };
    }
    if (/ムッと|睨み|眉をひそめ|怒|不機嫌|呆れ/.test(secondHalf)) {
      return { preset: "ジト目・呆れ", eyes: "ジト目", mouth: "むっ", brow: "怒り", manpu: ["いらっ"], emotion: "angry" };
    }
    if (/首をかしげ|不思議そう|覗き込|見つめ/.test(secondHalf)) {
      return { preset: "疑問", eyes: "普通目", mouth: "口閉じ", brow: "普通", manpu: ["？"], emotion: "question" };
    }
    if (baseBeat0 && baseBeat0.eyes && baseBeat0.eyes !== (td.narration_eyes || "普通目")) {
      return null;
    }
    return null;
  }

  function computeSubtleLipMouthPair(rawMouthInput, presetName) {
    const rawMouth = normStr(rawMouthInput || "口閉じ");
    const isSmileTone = /笑/.test(rawMouth) || /笑/.test(normStr(presetName || ""));
    let baseMouth = rawMouth || "口閉じ";
    if (baseMouth === "大口開け") {
      baseMouth = "小口開け";
    } else if (baseMouth === "大口笑い" || baseMouth === "ワハハ") {
      baseMouth = "小口笑い";
    }

    let subtleLipMouth = "小口開け";
    if (isSmileTone) {
      subtleLipMouth = /小口/.test(baseMouth) ? "口閉じ笑い" : "小口笑い";
    } else if (/小口|あわわ/.test(baseMouth)) {
      subtleLipMouth = "口閉じ";
    } else {
      subtleLipMouth = "小口開け";
    }
    return { baseMouth, subtleLipMouth };
  }

  function ensureParentsVisible(node) {
    let curr = node;
    while (curr) {
      curr.hidden = false;
      const parent = curr._parent;
      if (parent && Array.isArray(parent.children) && isStarExclusiveName(curr.name)) {
        parent.children.forEach((sib) => {
          if (sib && sib !== curr && isStarExclusiveName(sib.name)) {
            sib.hidden = true;
          }
        });
      }
      curr = parent;
    }
  }

  function syncEffectParentVisibility(node) {
    let curr = node ? node._parent : null;
    while (curr) {
      if (isSampleGroupName(curr.name)) {
        curr.hidden = true;
      } else if (curr.children && curr.children.length > 0) {
        curr.hidden = !curr.children.some((c) => !c.hidden);
        if (!curr.hidden && curr._parent && Array.isArray(curr._parent.children) && isStarExclusiveName(curr.name)) {
          curr._parent.children.forEach((sib) => {
            if (sib && sib !== curr && isStarExclusiveName(sib.name)) {
              sib.hidden = true;
            }
          });
        }
      }
      curr = curr._parent;
    }
  }

  class LiveTachieStudioDirector {
    constructor(colorEngine) {
      this.colorEngine = colorEngine;
      this._agPsdPromise = null;
      this._psdCatalog = null;
      this._activeRelPath = "";
      this._activeCharKey = "";
      this._activeVariation = "通常";
      this._psd = null;
      this._partGroups = {};
      this._partGroupList = [];
      this._sampleGroups = [];
      this._toggleLayers = [];
      this._workCanvas = document.createElement("canvas");
      this._outCanvas = document.createElement("canvas");
      this._compareCanvas = document.createElement("canvas");

      this._frameUrls = {
        narration: "",
        narrationBlink: "",
        dialogueClosed: "",
        dialogueOpen: "",
        dialogueBlinkClosed: "",
        dialogueBlinkOpen: "",
      };
      this._ownedObjectUrls = new Set();
      this._renderSeq = 0;

      // マルチビート感情推移状態
      this._narrationBeats = [];
      this._dialogueBeats = [];
      this._staticBeats = [];
      this._activeNarrationBeatIdx = 0;
      this._activeBeatIdx = 0;

      this._portraitEl = null;
      this._xfadeEl = null;
      this._xfadeHideTimer = null;
      this._portraitMode = "none"; // "psd" | "static" | "none"
      this._staticOpenUrl = "";
      this._staticBlinkUrl = "";
      this._phase = "dialogue"; // "narration" | "dialogue"
      this._emotionHint = "normal";

      this._lipSyncTimer = null;
      this._lipCloseTimeout = null;
      this._lipOpen = false;
      this._lastLipPulseAt = 0;
      this._wavEnvSrc = "";
      this._wavEnvBins = null;
      this._wavEnvBucketSec = 0.08;

      // リアルタイム表情タイムライン駆動タイマー
      this._timelineAudioInterval = null;
      this._timelineReadingTimers = [];
      this._narrationShiftTimer = null;
      this._onBeatChange = null;

      this._blinkEnabled = true;
      this._blinkClosed = false;
      this._blinkNextTimer = null;
      this._blinkStepTimers = [];

      if (typeof document !== "undefined" && document.addEventListener) {
        document.addEventListener("visibilitychange", () => {
          if (document.hidden) {
            this.stopBlink(true);
          } else if (this._portraitEl && this._canBlinkInCurrentPhase()) {
            this._scheduleNextBlink(true);
          }
        });
      }
    }

    setBlinkEnabled(flag) {
      this._blinkEnabled = Boolean(flag);
      if (!this._blinkEnabled) {
        this.stopBlink(true);
      } else if (this._portraitEl && this._canBlinkInCurrentPhase()) {
        this._scheduleNextBlink(true);
      }
    }

    isBlinkEnabled() {
      return Boolean(this._blinkEnabled);
    }

    getActiveDialogueBeat() {
      if (this._portraitMode === "psd" && this._dialogueBeats.length > 0) {
        return this._dialogueBeats[Math.min(this._activeBeatIdx, this._dialogueBeats.length - 1)] || null;
      }
      if (this._portraitMode === "static" && this._staticBeats.length > 0) {
        return this._staticBeats[Math.min(this._activeBeatIdx, this._staticBeats.length - 1)] || null;
      }
      return null;
    }

    getDialogueBeatsSummary() {
      const src = this._portraitMode === "psd" ? this._dialogueBeats : this._staticBeats;
      return (src || []).map((b, idx) => ({
        index: idx,
        active: idx === this._activeBeatIdx,
        preset: b.preset || b.emotion || "通常",
        eyes: b.eyes || "-",
        mouth: b.mouth || "-",
        manpu: b.manpu_effects || [],
        clause_text: b.clauseText || b.clause_text || "",
      }));
    }

    _currentPsdNarrationBeat() {
      if (!this._narrationBeats.length) return null;
      const idx = Math.min(this._activeNarrationBeatIdx, this._narrationBeats.length - 1);
      for (let k = idx; k >= 0; k--) {
        if (this._narrationBeats[k] && this._narrationBeats[k].ready) return this._narrationBeats[k];
      }
      return null;
    }

    _currentPsdDialogueBeat() {
      if (!this._dialogueBeats.length) return null;
      const idx = Math.min(this._activeBeatIdx, this._dialogueBeats.length - 1);
      for (let k = idx; k >= 0; k--) {
        if (this._dialogueBeats[k] && this._dialogueBeats[k].ready) return this._dialogueBeats[k];
      }
      return null;
    }

    _currentStaticBeat() {
      if (!this._staticBeats.length) return null;
      const idx = Math.min(this._activeBeatIdx, this._staticBeats.length - 1);
      for (let k = idx; k >= 0; k--) {
        if (this._staticBeats[k] && this._staticBeats[k].openUrl) return this._staticBeats[k];
      }
      return null;
    }

    _resolveActiveFrameUrl(forceOpenEyes = false) {
      const eyesClosed = !forceOpenEyes && this._blinkClosed && this._blinkEnabled;
      if (this._portraitMode === "psd") {
        if (this._phase === "narration") {
          const nb = this._currentPsdNarrationBeat();
          if (nb) {
            if (eyesClosed && nb.blinkClosedUrl) return nb.blinkClosedUrl;
            return nb.closedUrl || this._frameUrls.narration || "";
          }
          if (eyesClosed && this._frameUrls.narrationBlink) return this._frameUrls.narrationBlink;
          return this._frameUrls.narration || this._frameUrls.dialogueClosed || "";
        }

        const db = this._currentPsdDialogueBeat();
        if (db) {
          if (eyesClosed) {
            if (this._lipOpen && db.blinkOpenUrl) return db.blinkOpenUrl;
            if (db.blinkClosedUrl) return db.blinkClosedUrl;
          }
          if (this._lipOpen && db.openUrl) return db.openUrl;
          return db.closedUrl || this._frameUrls.dialogueClosed || "";
        }

        if (eyesClosed) {
          if (this._lipOpen && this._frameUrls.dialogueBlinkOpen) return this._frameUrls.dialogueBlinkOpen;
          if (this._frameUrls.dialogueBlinkClosed) return this._frameUrls.dialogueBlinkClosed;
        }
        if (this._lipOpen && this._frameUrls.dialogueOpen) return this._frameUrls.dialogueOpen;
        return this._frameUrls.dialogueClosed || this._frameUrls.narration || "";
      }

      if (this._portraitMode === "static") {
        const sb = this._currentStaticBeat();
        if (sb) {
          if (eyesClosed && sb.blinkUrl) return sb.blinkUrl;
          return sb.openUrl || this._staticOpenUrl || "";
        }
        if (eyesClosed && this._staticBlinkUrl) return this._staticBlinkUrl;
        return this._staticOpenUrl || "";
      }
      return "";
    }

    _syncPortraitFrame(portraitEl = null) {
      const targetEl = portraitEl || this._portraitEl;
      if (!targetEl) return;
      const nextUrl = this._resolveActiveFrameUrl(false);
      if (nextUrl && targetEl.src !== nextUrl) {
        targetEl.src = nextUrl;
      }
    }

    _resolveXfadeElement() {
      if (this._xfadeEl) return this._xfadeEl;
      if (typeof document !== "undefined" && document.getElementById) {
        this._xfadeEl = document.getElementById("novel-portrait-xfade");
      }
      return this._xfadeEl;
    }

    _hideCrossfadeOverlay() {
      if (this._xfadeHideTimer) {
        clearTimeout(this._xfadeHideTimer);
        this._xfadeHideTimer = null;
      }
      const xf = this._resolveXfadeElement();
      if (xf) {
        xf.classList.add("hidden");
        xf.style.opacity = "0";
        xf.removeAttribute("src");
      }
    }

    /**
     * ビート切替時のみ、前の表情フレームを 165ms で滑らかにフェードアウトさせて表情変化を自然につなぐ。
     * 下層のメイン立ち絵は常時不透明(opacity:1)のため体のシルエットが透けることがなく、また drop-shadow 二重化も除去する。
     */
    _triggerExpressionCrossfade(prevUrl, nextUrl) {
      if (!prevUrl || !nextUrl || prevUrl === nextUrl) return;
      const xf = this._resolveXfadeElement();
      const mainEl = this._portraitEl;
      if (!xf || !mainEl || mainEl.classList.contains("hidden")) return;

      if (this._xfadeHideTimer) {
        clearTimeout(this._xfadeHideTimer);
        this._xfadeHideTimer = null;
      }

      const rawFilter = String(mainEl.style.filter || "").replace(/drop-shadow\([^)]*\)\s*/g, "").trim();
      xf.style.filter = rawFilter || "none";
      const mainTf = String(mainEl.style.transform || "").trim();
      xf.style.transform = mainTf ? `translateX(-50%) ${mainTf}` : "translateX(-50%)";

      xf.style.transition = "none";
      xf.src = prevUrl;
      xf.style.opacity = "1";
      xf.classList.remove("hidden");
      void xf.offsetWidth;
      xf.style.transition = "opacity 165ms ease-out";
      xf.style.opacity = "0";

      this._xfadeHideTimer = setTimeout(() => {
        this._xfadeHideTimer = null;
        xf.classList.add("hidden");
        xf.removeAttribute("src");
      }, 180);
    }

    ensureEyesOpenForCapture() {
      this._hideCrossfadeOverlay();
      if (this._blinkClosed) {
        this._blinkClosed = false;
        this._syncPortraitFrame();
      }
    }

    _isNovelStageVisible() {
      if (!this._portraitEl || this._portraitEl.classList.contains("hidden")) return false;
      if (typeof document !== "undefined") {
        if (document.hidden) return false;
        const novelScr = document.getElementById("screen-novel");
        if (novelScr && !novelScr.classList.contains("active")) return false;
      }
      return true;
    }

    _canBlinkInCurrentPhase() {
      if (!this._blinkEnabled || !this._isNovelStageVisible()) return false;
      if (this._portraitMode === "psd") {
        if (this._phase === "narration") {
          const nb = this._currentPsdNarrationBeat();
          if (nb) return Boolean(nb.blinkClosedUrl && nb.closedUrl && nb.blinkClosedUrl !== nb.closedUrl);
          return Boolean(this._frameUrls.narrationBlink && this._frameUrls.narration && this._frameUrls.narrationBlink !== this._frameUrls.narration);
        }
        const db = this._currentPsdDialogueBeat();
        if (db) return Boolean(db.blinkClosedUrl && db.closedUrl && db.blinkClosedUrl !== db.closedUrl);
        return Boolean(this._frameUrls.dialogueBlinkClosed && this._frameUrls.dialogueClosed && this._frameUrls.dialogueBlinkClosed !== this._frameUrls.dialogueClosed);
      }
      if (this._portraitMode === "static") {
        const sb = this._currentStaticBeat();
        if (sb) return Boolean(sb.blinkUrl && sb.openUrl && sb.blinkUrl !== sb.openUrl);
        return Boolean(this._staticBlinkUrl && this._staticOpenUrl && this._staticBlinkUrl !== this._staticOpenUrl);
      }
      return false;
    }

    _clearBlinkTimers() {
      if (this._blinkNextTimer) {
        clearTimeout(this._blinkNextTimer);
        this._blinkNextTimer = null;
      }
      while (this._blinkStepTimers.length) {
        clearTimeout(this._blinkStepTimers.pop());
      }
    }

    stopBlink(restoreOpen = true) {
      this._clearBlinkTimers();
      const wasClosed = this._blinkClosed;
      this._blinkClosed = false;
      if (restoreOpen && wasClosed) {
        this._syncPortraitFrame();
      }
    }

    _computeNextBlinkDelayMs(isInitial = false) {
      const shyOrFlustered =
        this._emotionHint === "blush" ||
        this._emotionHint === "troubled" ||
        this._emotionHint === "surprised";
      if (isInitial) {
        return shyOrFlustered
          ? Math.round(1150 + Math.random() * 1050)
          : Math.round(1450 + Math.random() * 1350);
      }
      return shyOrFlustered
        ? Math.round(2100 + Math.random() * 2200)
        : Math.round(2700 + Math.random() * 2700);
    }

    _scheduleNextBlink(isInitial = false) {
      this._clearBlinkTimers();
      if (!this._canBlinkInCurrentPhase()) return;
      const waitMs = this._computeNextBlinkDelayMs(isInitial);
      this._blinkNextTimer = setTimeout(() => {
        this._blinkNextTimer = null;
        this._triggerBlinkSequence();
      }, waitMs);
    }

    _triggerBlinkSequence() {
      if (!this._canBlinkInCurrentPhase()) {
        this.stopBlink(true);
        return;
      }
      this._blinkClosed = true;
      this._syncPortraitFrame();

      const closeDur1 = Math.round(112 + Math.random() * 26);
      const doubleProb =
        this._emotionHint === "blush" || this._emotionHint === "troubled" || this._emotionHint === "surprised"
          ? 0.28
          : 0.20;
      const doDouble = Math.random() < doubleProb;

      const t1 = setTimeout(() => {
        this._blinkClosed = false;
        this._syncPortraitFrame();
        if (!doDouble || !this._canBlinkInCurrentPhase()) {
          this._scheduleNextBlink(false);
          return;
        }
        const gapMs = Math.round(88 + Math.random() * 24);
        const t2 = setTimeout(() => {
          if (!this._canBlinkInCurrentPhase()) {
            this.stopBlink(true);
            return;
          }
          this._blinkClosed = true;
          this._syncPortraitFrame();
          const closeDur2 = Math.round(106 + Math.random() * 22);
          const t3 = setTimeout(() => {
            this._blinkClosed = false;
            this._syncPortraitFrame();
            this._scheduleNextBlink(false);
          }, closeDur2);
          this._blinkStepTimers.push(t3);
        }, gapMs);
        this._blinkStepTimers.push(t2);
      }, closeDur1);
      this._blinkStepTimers.push(t1);
    }

    stopTimeline() {
      if (this._timelineAudioInterval) {
        clearInterval(this._timelineAudioInterval);
        this._timelineAudioInterval = null;
      }
      while (this._timelineReadingTimers.length) {
        clearTimeout(this._timelineReadingTimers.pop());
      }
      if (this._narrationShiftTimer) {
        clearTimeout(this._narrationShiftTimer);
        this._narrationShiftTimer = null;
      }
    }

    _applyDialogueBeatIndex(idx, { crossfade = true, notify = true } = {}) {
      const beats = this._portraitMode === "psd" ? this._dialogueBeats : this._staticBeats;
      if (!beats || !beats.length) return false;
      const clampedIdx = Math.max(0, Math.min(beats.length - 1, idx));
      const beat = beats[clampedIdx];
      if (!beat || (this._portraitMode === "psd" && !beat.ready)) return false;

      const prevUrl = this._portraitEl ? this._portraitEl.src : "";
      const changed = clampedIdx !== this._activeBeatIdx;
      this._activeBeatIdx = clampedIdx;
      this._emotionHint = beat.emotion || this._emotionHint;
      this._blinkClosed = false;

      if (this._portraitMode === "psd") {
        this._frameUrls.dialogueClosed = beat.closedUrl || this._frameUrls.dialogueClosed;
        this._frameUrls.dialogueOpen = beat.openUrl || beat.closedUrl || this._frameUrls.dialogueOpen;
        this._frameUrls.dialogueBlinkClosed = beat.blinkClosedUrl || "";
        this._frameUrls.dialogueBlinkOpen = beat.blinkOpenUrl || beat.blinkClosedUrl || "";
      } else if (this._portraitMode === "static") {
        this._staticOpenUrl = beat.openUrl || this._staticOpenUrl;
        this._staticBlinkUrl = beat.blinkUrl || "";
      }

      this._syncPortraitFrame();
      const nextUrl = this._portraitEl ? this._portraitEl.src : "";
      if (crossfade && changed && prevUrl && nextUrl && prevUrl !== nextUrl) {
        this._triggerExpressionCrossfade(prevUrl, nextUrl);
      }
      this._scheduleNextBlink(true);

      if (notify && typeof this._onBeatChange === "function") {
        try {
          this._onBeatChange(clampedIdx, beat, beats.length);
        } catch (_cbErr) {}
      }
      return true;
    }

    /**
     * セリフの各ビート切替秒数を算出する。
     * 1) マルチセグメント合成時の実測 start_ms があればミリ秒単位で厳密採用
     * 2) 単一ストリームWAVの場合は句の文字・句読点ウェイト比率から推定し、WAV波形の無音（息継ぎ）谷へ自動スナップ
     */
    _computeAudioSwitchSeconds(beats, totalDurationSec, segmentTimings) {
      const cnt = beats.length;
      if (cnt <= 1 || !(totalDurationSec > 0.25)) return [0];

      if (Array.isArray(segmentTimings) && segmentTimings.length === cnt) {
        return segmentTimings.map((st, idx) => (idx === 0 ? 0 : Math.max(0.15, (Number(st.start_ms) || 0) / 1000)));
      }

      const weights = beats.map((b) => {
        const txt = String(b.clauseText || b.clause_text || "");
        const baseChars = Math.max(2, visibleCharLen(txt));
        const punctBonus = (txt.match(/[。！？!?]/g) || []).length * 3.4 + (txt.match(/[、，…]/g) || []).length * 1.9;
        return baseChars + punctBonus;
      });
      const totalW = weights.reduce((a, b) => a + b, 0) || 1;

      const switchSec = [0];
      let accW = 0;
      for (let i = 0; i < cnt - 1; i++) {
        accW += weights[i];
        let est = totalDurationSec * (accW / totalW);
        // WAVエンベロープから前後 ±0.42秒 以内の最も静かな息継ぎ谷へスナップ
        if (this._wavEnvBins && this._wavEnvBins.length >= 6) {
          const minBin = Math.max(1, Math.floor((est - 0.42) / this._wavEnvBucketSec));
          const maxBin = Math.min(this._wavEnvBins.length - 2, Math.ceil((est + 0.42) / this._wavEnvBucketSec));
          if (maxBin > minBin) {
            let bestBin = Math.round(est / this._wavEnvBucketSec);
            let bestEnergy = Infinity;
            for (let b = minBin; b <= maxBin; b++) {
              const localE = (this._wavEnvBins[b] + this._wavEnvBins[Math.min(this._wavEnvBins.length - 1, b + 1)]) * 0.5;
              const distPenalty = Math.abs(b * this._wavEnvBucketSec - est) * 0.12;
              if (localE + distPenalty < bestEnergy) {
                bestEnergy = localE + distPenalty;
                bestBin = b;
              }
            }
            est = (bestBin + 0.5) * this._wavEnvBucketSec;
          }
        }
        const prevT = switchSec[switchSec.length - 1];
        switchSec.push(Math.min(totalDurationSec - 0.18, Math.max(prevT + 0.32, est)));
      }
      return switchSec;
    }

    /**
     * ボイスOFF時または音声未再生時の読解テンポ連動リアルタイム表情タイムラインを開始
     */
    startReadingExpressionTimeline(onBeatChange = null) {
      this.stopTimeline();
      if (onBeatChange) this._onBeatChange = onBeatChange;
      const beats = this._portraitMode === "psd" ? this._dialogueBeats : this._staticBeats;
      if (!beats || beats.length === 0) return;

      this._applyDialogueBeatIndex(0, { crossfade: false, notify: true });
      if (beats.length <= 1) return;

      let cumulativeMs = 0;
      for (let i = 0; i < beats.length - 1; i++) {
        const clauseLen = Math.max(4, visibleCharLen(beats[i].clauseText || beats[i].clause_text || ""));
        const stepMs = Math.max(1150, Math.min(2450, Math.round(clauseLen * 105)));
        cumulativeMs += stepMs;
        const nextIdx = i + 1;
        const tid = setTimeout(() => {
          if (!this._isNovelStageVisible() || this._phase !== "dialogue") return;
          this._applyDialogueBeatIndex(nextIdx, { crossfade: true, notify: true });
        }, cumulativeMs);
        this._timelineReadingTimers.push(tid);
      }
    }

    /**
     * AquesTalkボイス再生と完全同期して、会話の句が進むごとにリアルタイムで立ち絵の表情を切り替える
     */
    startAudioSyncedExpressionTimeline(portraitEl, audioEl, segmentTimings = null, onBeatChange = null) {
      this.stopTimeline();
      if (portraitEl) this._portraitEl = portraitEl;
      if (onBeatChange) this._onBeatChange = onBeatChange;

      const beats = this._portraitMode === "psd" ? this._dialogueBeats : this._staticBeats;
      if (!beats || !beats.length) return;

      this._applyDialogueBeatIndex(0, { crossfade: false, notify: true });
      if (beats.length <= 1) return;

      if (!audioEl) {
        this.startReadingExpressionTimeline(onBeatChange);
        return;
      }

      const audioSrc = audioEl.currentSrc || audioEl.src || "";
      this._ensureWavEnvelope(audioSrc);

      let switchSec = null;
      let lastEnvApplied = false;
      const startedWaitAt = performance.now();

      this._timelineAudioInterval = setInterval(() => {
        if (!this._isNovelStageVisible() || this._phase !== "dialogue") {
          this.stopTimeline();
          return;
        }
        if (audioEl.ended) {
          this.finishTimelineToFinalBeat(true);
          return;
        }
        if (audioEl.paused) {
          if (performance.now() - startedWaitAt > 900 && Number(audioEl.currentTime || 0) === 0) {
            // 音声再生がブロックまたは空だった場合は読解テンポタイムラインへ自動切替
            this.startReadingExpressionTimeline(this._onBeatChange);
          }
          return;
        }

        const dur = Number(audioEl.duration || 0);
        if (dur > 0.25 && (!switchSec || (!lastEnvApplied && this._wavEnvBins && this._wavEnvSrc === audioSrc))) {
          switchSec = this._computeAudioSwitchSeconds(beats, dur, segmentTimings);
          lastEnvApplied = Boolean(this._wavEnvBins && this._wavEnvSrc === audioSrc);
        }
        if (!switchSec) return;

        const curT = Number(audioEl.currentTime || 0);
        let targetIdx = 0;
        for (let k = 1; k < switchSec.length; k++) {
          if (curT >= switchSec[k] - 0.04) {
            targetIdx = k;
          }
        }
        if (targetIdx !== this._activeBeatIdx) {
          this._applyDialogueBeatIndex(targetIdx, { crossfade: true, notify: true });
        }
      }, 65);
    }

    finishTimelineToFinalBeat(crossfade = true) {
      this.stopTimeline();
      const beats = this._portraitMode === "psd" ? this._dialogueBeats : this._staticBeats;
      if (beats && beats.length > 1 && this._activeBeatIdx < beats.length - 1) {
        this._applyDialogueBeatIndex(beats.length - 1, { crossfade, notify: true });
      }
    }

    _scheduleNarrationSecondBeatIfAny() {
      if (this._narrationShiftTimer) {
        clearTimeout(this._narrationShiftTimer);
        this._narrationShiftTimer = null;
      }
      if (this._portraitMode !== "psd" || this._phase !== "narration" || this._narrationBeats.length < 2) return;
      this._narrationShiftTimer = setTimeout(() => {
        this._narrationShiftTimer = null;
        if (!this._isNovelStageVisible() || this._phase !== "narration") return;
        const nb1 = this._narrationBeats[1];
        if (!nb1 || !nb1.ready) return;
        const prevUrl = this._portraitEl ? this._portraitEl.src : "";
        this._activeNarrationBeatIdx = 1;
        this._emotionHint = nb1.emotion || this._emotionHint;
        this._blinkClosed = false;
        this._syncPortraitFrame();
        const nextUrl = this._portraitEl ? this._portraitEl.src : "";
        if (prevUrl && nextUrl && prevUrl !== nextUrl) {
          this._triggerExpressionCrossfade(prevUrl, nextUrl);
        }
        this._scheduleNextBlink(true);
      }, 1380);
    }

    activatePsdConversation(portraitEl, phase = "dialogue", emotion = "normal") {
      this.stopTimeline();
      this.stopBlink(false);
      this._hideCrossfadeOverlay();
      this._portraitEl = portraitEl;
      this._portraitMode = "psd";
      this._phase = phase === "narration" ? "narration" : "dialogue";
      this._emotionHint = emotion || "normal";
      this._activeNarrationBeatIdx = 0;
      this._activeBeatIdx = 0;
      this._blinkClosed = false;
      this._syncPortraitFrame(portraitEl);
      this._scheduleNextBlink(true);
      if (this._phase === "narration") {
        this._scheduleNarrationSecondBeatIfAny();
      }
    }

    activateStaticConversation(portraitEl, openUrl, blinkUrl = "", emotion = "normal", staticBeats = null) {
      this.stopLipSync(null);
      this.stopTimeline();
      this.stopBlink(false);
      this._hideCrossfadeOverlay();
      this._portraitEl = portraitEl;
      this._portraitMode = "static";
      this._phase = "dialogue";
      this._emotionHint = emotion || "normal";
      this._staticOpenUrl = openUrl || "";
      this._staticBlinkUrl = blinkUrl || "";
      this._staticBeats = Array.isArray(staticBeats) && staticBeats.length
        ? staticBeats
        : [{ openUrl: openUrl || "", blinkUrl: blinkUrl || "", emotion: emotion || "normal", preset: emotion || "normal", clauseText: "" }];
      this._activeBeatIdx = 0;
      this._blinkClosed = false;
      this._syncPortraitFrame(portraitEl);
      this._scheduleNextBlink(true);
    }

    setConversationPhase(portraitEl, phase, { crossfade = true } = {}) {
      if (portraitEl) this._portraitEl = portraitEl;
      const nextPhase = phase === "narration" ? "narration" : "dialogue";
      const wasPhase = this._phase;
      const prevUrl = this._portraitEl ? this._portraitEl.src : "";

      this.stopTimeline();
      this.stopBlink(false);
      this._phase = nextPhase;
      this._blinkClosed = false;

      if (nextPhase === "narration") {
        this._activeNarrationBeatIdx = 0;
        this._syncPortraitFrame(this._portraitEl);
        this._scheduleNextBlink(true);
        this._scheduleNarrationSecondBeatIfAny();
      } else {
        this._activeBeatIdx = 0;
        this._applyDialogueBeatIndex(0, { crossfade: false, notify: false });
        this._syncPortraitFrame(this._portraitEl);
        const nextUrl = this._portraitEl ? this._portraitEl.src : "";
        if (crossfade && wasPhase === "narration" && prevUrl && nextUrl && prevUrl !== nextUrl) {
          this._triggerExpressionCrossfade(prevUrl, nextUrl);
        }
        this._scheduleNextBlink(true);
      }
    }

    stopAll(portraitEl = null) {
      this.stopTimeline();
      this.stopLipSync(portraitEl);
      this.stopBlink(true);
      this._hideCrossfadeOverlay();
      this._portraitMode = "none";
      this._staticOpenUrl = "";
      this._staticBlinkUrl = "";
      this._staticBeats = [];
      this._onBeatChange = null;
      this._portraitEl = null;
    }

    stopLipSync(portraitEl) {
      if (this._lipSyncTimer) {
        clearInterval(this._lipSyncTimer);
        this._lipSyncTimer = null;
      }
      if (this._lipCloseTimeout) {
        clearTimeout(this._lipCloseTimeout);
        this._lipCloseTimeout = null;
      }
      this._lipOpen = false;
      if (portraitEl || this._portraitEl) {
        if (this._portraitMode !== "none") {
          this._syncPortraitFrame(portraitEl || this._portraitEl);
        } else if (portraitEl && this._frameUrls.dialogueClosed) {
          portraitEl.src = this._frameUrls.dialogueClosed;
        }
      }
    }

    async _ensureWavEnvelope(srcUrl) {
      if (!srcUrl) return null;
      if (this._wavEnvSrc === srcUrl && this._wavEnvBins) return this._wavEnvBins;
      try {
        const resp = await fetch(srcUrl);
        if (!resp.ok) return null;
        const buf = await resp.arrayBuffer();
        if (buf.byteLength < 44) return null;
        const dv = new DataView(buf);
        if (dv.getUint32(0, false) !== 0x52494646 || dv.getUint32(8, false) !== 0x57415645) {
          return null;
        }
        let offset = 12;
        let sampleRate = 16000;
        let numChannels = 1;
        let bitsPerSample = 16;
        let audioFormat = 1;
        let dataOffset = 0;
        let dataLen = 0;
        while (offset + 8 <= buf.byteLength) {
          const chunkId = dv.getUint32(offset, false);
          const chunkSize = dv.getUint32(offset + 4, true);
          const bodyStart = offset + 8;
          if (chunkId === 0x666d7420 && bodyStart + 16 <= buf.byteLength) {
            audioFormat = dv.getUint16(bodyStart, true);
            numChannels = Math.max(1, dv.getUint16(bodyStart + 2, true));
            sampleRate = Math.max(4000, dv.getUint32(bodyStart + 4, true));
            bitsPerSample = dv.getUint16(bodyStart + 14, true);
          } else if (chunkId === 0x64617461) {
            dataOffset = bodyStart;
            dataLen = Math.min(chunkSize, buf.byteLength - bodyStart);
            break;
          }
          offset = bodyStart + chunkSize + (chunkSize % 2);
        }
        if (!dataOffset || dataLen <= 0) return null;

        const bytesPerSample = Math.max(1, bitsPerSample >> 3);
        const frameStride = bytesPerSample * numChannels;
        const totalFrames = Math.floor(dataLen / frameStride);
        const framesPerBucket = Math.max(1, Math.round(sampleRate * this._wavEnvBucketSec));
        const bucketCount = Math.max(1, Math.ceil(totalFrames / framesPerBucket));
        const bins = new Float32Array(bucketCount);
        let peak = 0;

        for (let b = 0; b < bucketCount; b++) {
          const startF = b * framesPerBucket;
          const endF = Math.min(totalFrames, startF + framesPerBucket);
          let sumSq = 0;
          let cnt = 0;
          const step = Math.max(1, Math.floor((endF - startF) / 64));
          for (let f = startF; f < endF; f += step) {
            const pos = dataOffset + f * frameStride;
            let s = 0;
            if (audioFormat === 3 && bitsPerSample === 32 && pos + 4 <= buf.byteLength) {
              s = dv.getFloat32(pos, true);
            } else if (bitsPerSample === 16 && pos + 2 <= buf.byteLength) {
              s = dv.getInt16(pos, true) / 32768;
            } else if (bitsPerSample === 8 && pos + 1 <= buf.byteLength) {
              s = (dv.getUint8(pos) - 128) / 128;
            }
            sumSq += s * s;
            cnt++;
          }
          const rms = cnt > 0 ? Math.sqrt(sumSq / cnt) : 0;
          bins[b] = rms;
          if (rms > peak) peak = rms;
        }
        if (peak > 0.001) {
          for (let b = 0; b < bucketCount; b++) {
            bins[b] = bins[b] / peak;
          }
        }
        this._wavEnvSrc = srcUrl;
        this._wavEnvBins = bins;
        return bins;
      } catch (_e) {
        return null;
      }
    }

    startLipSync(portraitEl, audioEl) {
      this.stopLipSync(portraitEl);
      if (!portraitEl) return;

      this._portraitEl = portraitEl;
      if (this._portraitMode === "psd" && this._phase !== "dialogue") {
        this._phase = "dialogue";
      }

      const src = audioEl ? audioEl.currentSrc || audioEl.src || "" : "";
      this._ensureWavEnvelope(src);
      this._lastLipPulseAt = 0;

      // 現在進行中のビートの開口・閉口フレームを参照しながら瞬きとも干渉ゼロで口パク駆動
      this._lipSyncTimer = setInterval(() => {
        if (!audioEl || audioEl.paused || audioEl.ended) {
          this.stopLipSync(portraitEl);
          return;
        }
        const db = this._currentPsdDialogueBeat();
        const closedRef = db ? db.closedUrl : this._frameUrls.dialogueClosed;
        const openRef = db ? db.openUrl : this._frameUrls.dialogueOpen;
        if (!closedRef || !openRef || closedRef === openRef) return;

        const now = performance.now();
        if (now - this._lastLipPulseAt < 780) return;

        const curT = Number(audioEl.currentTime || 0);
        const dur = Number(audioEl.duration || 0);
        if (dur > 0 && curT > dur - 0.16) return;

        if (this._wavEnvBins && this._wavEnvSrc === (audioEl.currentSrc || audioEl.src || "")) {
          const idx = Math.floor(curT / this._wavEnvBucketSec);
          const energy = idx >= 0 && idx < this._wavEnvBins.length ? this._wavEnvBins[idx] : 0;
          if (energy < 0.22) return;
        }

        this._lastLipPulseAt = now;
        this._lipOpen = true;
        this._syncPortraitFrame(portraitEl);
        if (this._lipCloseTimeout) clearTimeout(this._lipCloseTimeout);
        this._lipCloseTimeout = setTimeout(() => {
          this._lipOpen = false;
          this._lipCloseTimeout = null;
          this._syncPortraitFrame(portraitEl);
        }, 150);
      }, 260);
    }

    revokeFrames() {
      this._renderSeq++;
      this.stopTimeline();
      this.stopLipSync(null);
      this.stopBlink(false);
      this._hideCrossfadeOverlay();
      this._narrationBeats = [];
      this._dialogueBeats = [];
      this._ownedObjectUrls.forEach((u) => {
        if (u) URL.revokeObjectURL(u);
      });
      this._ownedObjectUrls.clear();
      Object.keys(this._frameUrls).forEach((k) => {
        this._frameUrls[k] = "";
      });
    }

    async _ensureAgPsd() {
      if (global.agPsd) return global.agPsd;
      if (!this._agPsdPromise) {
        this._agPsdPromise = new Promise((resolve, reject) => {
          const sc = document.createElement("script");
          sc.src = "/tachie_studio/vendor/ag-psd.bundle.js";
          sc.onload = () => resolve(global.agPsd);
          sc.onerror = () => reject(new Error("ag-psd load failed"));
          document.head.appendChild(sc);
        });
      }
      return this._agPsdPromise;
    }

    async _ensureCatalog(force = false) {
      if (this._psdCatalog && !force) return this._psdCatalog;
      try {
        const r = await fetch(force ? "/api/characters?refresh=1" : "/api/characters");
        if (!r.ok) return [];
        const d = await r.json();
        this._psdCatalog = Array.isArray(d.characters) ? d.characters : [];
      } catch (_e) {
        this._psdCatalog = [];
      }
      return this._psdCatalog;
    }

    async _findCharPsdEntries(charObj) {
      if (!charObj) return [];
      const list = await this._ensureCatalog(false);
      if (!list.length) return [];

      const names = [normStr(charObj.name)];
      const rawAliases = Array.isArray(charObj.aliases) ? charObj.aliases : String(charObj.aliases_csv || "").split(",");
      rawAliases.forEach((a) => {
        const na = normStr(a);
        if (na && !names.includes(na)) names.push(na);
      });
      const shortParts = normStr(charObj.name).split(/[・\s]/);
      if (shortParts[0] && shortParts[0].length >= 4) {
        names.push(shortParts[0].slice(-2));
      }

      const exact = [];
      const partial = [];
      for (const item of list) {
        const cn = normStr(item.name);
        if (/ちび/.test(item.variation || "") || /ちび/.test(cn)) continue;
        if (names.some((nm) => nm && cn === nm)) {
          exact.push(item);
        } else if (names.some((nm) => nm.length >= 2 && (cn.includes(nm) || nm.includes(cn)))) {
          partial.push(item);
        }
      }
      const matched = exact.length ? exact : partial;
      const bodyPsds = matched.filter((it) => {
        const stem = normStr(String(it.filename || "").replace(/\.(psd|psb)$/i, ""));
        return !ACCESSORY_ONLY_STEM_RE.test(stem);
      });
      return bodyPsds.length ? bodyPsds : matched;
    }

    async prepareCharacter(charObj, requestedVariation = "通常") {
      const entries = await this._findCharPsdEntries(charObj);
      if (!entries.length) {
        this._psd = null;
        this._activeRelPath = "";
        return false;
      }

      const reqVar = normStr(requestedVariation || "通常");
      let chosen =
        entries.find((e) => normStr(e.variation) === reqVar) ||
        entries.find((e) => normStr(e.variation).includes(reqVar) || reqVar.includes(normStr(e.variation))) ||
        entries.find((e) => normStr(e.variation) === "通常") ||
        entries[0];

      if (this._psd && this._activeRelPath === chosen.rel_path) {
        return true;
      }

      try {
        const agPsd = await this._ensureAgPsd();
        const r = await fetch(`/api/psd_file?path=${encodeURIComponent(chosen.rel_path)}`);
        if (!r.ok) return false;
        const buf = await r.arrayBuffer();
        const psd = agPsd.readPsd(buf, { useImageData: true, skipCompositeImageData: false });

        this._psd = psd;
        this._activeRelPath = chosen.rel_path;
        this._activeCharKey = charObj.char_id || charObj.name || "";
        this._activeVariation = chosen.variation || "通常";
        this._analyzePsdLayers(psd);
        return true;
      } catch (_err) {
        this._psd = null;
        this._activeRelPath = "";
        return false;
      }
    }

    _analyzePsdLayers(psd) {
      this._partGroups = {};
      this._partGroupList = [];
      this._sampleGroups = [];
      this._toggleLayers = [];
      let idSeq = 1;

      const annotateAll = (node, parent = null, pathArr = []) => {
        if (!node) return;
        node._parent = parent;
        node._layerId = `lp_${idSeq++}`;
        node._initialVisible = !node.hidden;
        const curPath = [...pathArr, node.name || ""];
        node._fullPath = curPath.join(" / ");
        if (Array.isArray(node.children)) {
          node.children.forEach((ch) => annotateAll(ch, node, curPath));
        }
      };
      if (Array.isArray(psd.children)) {
        psd.children.forEach((c) => annotateAll(c, null, []));
      }

      const classifyPartKind = (cleanG) => {
        if (/^(目|右目|左目)$/.test(cleanG)) return "eye";
        if (/^口$/.test(cleanG)) return "mouth";
        if (/^眉$/.test(cleanG)) return "brow";
        return "other";
      };

      const registerPartGroup = (node, cleanG, partKind, isSubEntity) => {
        const options = [];
        const managedNodes = [];

        (node.children || []).forEach((ch) => {
          managedNodes.push(ch);
          if (Array.isArray(ch.children) && ch.children.length > 0) {
            const isStarSubPalette = ch.children.every((gc) => isStarExclusiveName(gc.name));
            if (isStarSubPalette) {
              const palName = cleanLayerName(ch.name);
              ch.children.forEach((gc) => {
                managedNodes.push(gc);
                options.push({
                  name: cleanLayerName(gc.name),
                  paletteName: palName,
                  node: gc,
                  initialVisible: Boolean(ch._initialVisible && gc._initialVisible),
                  isPrimaryPalette: Boolean(ch._initialVisible),
                });
              });
            } else {
              options.push({
                name: cleanLayerName(ch.name),
                paletteName: "",
                node: ch,
                initialVisible: Boolean(ch._initialVisible),
                isPrimaryPalette: true,
              });
            }
          } else {
            options.push({
              name: cleanLayerName(ch.name),
              paletteName: "",
              node: ch,
              initialVisible: Boolean(ch._initialVisible),
              isPrimaryPalette: true,
            });
          }
        });

        const grpObj = {
          key: this._partGroups[cleanG] ? `${node._fullPath}` : cleanG,
          name: cleanG,
          partKind,
          isSubEntity,
          node,
          options,
          managedNodes,
        };
        this._partGroupList.push(grpObj);
        if (!this._partGroups[cleanG] || (!isSubEntity && this._partGroups[cleanG].isSubEntity)) {
          this._partGroups[cleanG] = grpObj;
        }
      };

      const walk = (node) => {
        if (!node) return;
        const fp = node._fullPath || "";
        const isSubEntity = SUB_ENTITY_RE.test(fp);

        if (Array.isArray(node.children) && node.children.length > 0) {
          const gName = (node.name || "").trim();
          const cleanG = cleanLayerName(gName);

          if (!node._parent && !node._initialVisible && /^(フォルダ|グループ|下書き|ラフ|未使用)/.test(cleanG)) {
            return;
          }

          if (isSampleGroupName(gName)) {
            this._sampleGroups.push({ node, isSubEntity });
            return;
          }

          const partKind = classifyPartKind(cleanG);
          const hasSubGroups = node.children.some((c) => Array.isArray(c.children) && c.children.length > 0);
          const isFacePartGroup = partKind !== "other" && (gName.startsWith("!") || /^(目|右目|左目|口|眉)$/.test(cleanG));
          const isOtherPartGroup =
            !hasSubGroups &&
            (gName.startsWith("!") || /^(体|服|衣装|ポーズ|前髪|後ろ髪|羽|腕|装飾|頭)$/.test(cleanG));

          if (isFacePartGroup || isOtherPartGroup) {
            registerPartGroup(node, cleanG, partKind, isSubEntity);
          } else {
            node.children.forEach((ch) => walk(ch));
          }
        } else {
          const cleanLeaf = cleanLayerName(node.name);
          if (
            /漫符|感情|マーク|記号|音符|ハート|いらっ|気づき|うきうき|どんより|怒り|涙|汗|顔色|赤面|照れ|青ざめ|顔影|影|こーん|ワイワイ|キラキラ|あせあせ|困り|！|？/.test(fp) &&
            !/^(縁有り|縁無し|武器|羽武器|帽子|尻尾|耳|糸)$/.test(cleanLeaf)
          ) {
            this._toggleLayers.push({ name: cleanLeaf, fullPath: fp, isSubEntity, node });
          }
        }
      };

      if (Array.isArray(psd.children)) {
        psd.children.forEach((c) => walk(c));
      }
    }

    async getCapabilitiesForChar(charObj) {
      const entries = await this._findCharPsdEntries(charObj);
      if (!entries.length) {
        return { has_psd: false, available_variations: ["通常"] };
      }
      await this.prepareCharacter(charObj, this._activeVariation || "通常");
      if (!this._psd) {
        return { has_psd: false, available_variations: ["通常"] };
      }

      const findOpts = (kind) => {
        const grp =
          this._partGroupList.find((g) => g.partKind === kind && !g.isSubEntity) ||
          this._partGroupList.find((g) => g.partKind === kind);
        if (!grp) return [];
        return Array.from(new Set(grp.options.map((o) => o.name).filter(Boolean)));
      };

      const availVars = Array.from(new Set(entries.map((e) => e.variation || "通常")));
      const effNames = Array.from(
        new Set(this._toggleLayers.filter((t) => !t.isSubEntity).map((t) => t.name).filter(Boolean))
      );

      return {
        has_psd: true,
        active_variation: this._activeVariation,
        available_variations: availVars,
        eye_options: findOpts("eye"),
        mouth_options: findOpts("mouth"),
        brow_options: findOpts("brow"),
        toggle_effects: effNames,
      };
    }

    _selectOptionInGroup(grp, candidates, context = {}) {
      if (!grp || !grp.options.length) return null;
      const rawCands = (candidates || []).map((c) => normStr(c)).filter(Boolean);
      const cleanedCands = [];
      rawCands.forEach((nc) => {
        if (!cleanedCands.includes(nc)) cleanedCands.push(nc);
        if (grp.partKind === "eye") {
          if (nc === "笑い目" || nc === "笑い" || nc === "笑目") {
            ["笑い目", "笑目", "笑い", "閉じ目(上)"].forEach((syn) => {
              const ns = normStr(syn);
              if (!cleanedCands.includes(ns)) cleanedCands.push(ns);
            });
          } else if (nc === "目閉じ" || nc === "閉じ目") {
            ["目閉じ", "閉じ目(下)", "閉じ目", "閉目"].forEach((syn) => {
              const ns = normStr(syn);
              if (!cleanedCands.includes(ns)) cleanedCands.push(ns);
            });
          }
        }
      });

      const wantDarkEyes = Boolean(context.hasFaceShadow);
      const selectedEyeNorm = normStr(context.selectedEyeName || "");
      const isSpecialEyeVariant = (opt) => /光無|顔影/.test(opt.name) || /顔影/.test(opt.paletteName || "");

      const scoreOptionForTie = (opt, candNorm) => {
        let score = 0;
        if (opt.isPrimaryPalette) score += 10;
        if (opt.initialVisible) score += 2;
        if (grp.partKind === "eye") {
          const spec = isSpecialEyeVariant(opt);
          const candWantsSpec = /光無|顔影/.test(candNorm);
          if (!candWantsSpec && !wantDarkEyes && spec) score -= 20;
        }
        if (grp.partKind === "brow" && selectedEyeNorm) {
          const m = /[（(]([^）)]+)用[）)]/.exec(normStr(opt.name));
          if (m) {
            const targetEyes = m[1];
            const baseEye = selectedEyeNorm.replace(/[（(].*?[）)]|\d+$/g, "");
            if (baseEye && targetEyes.includes(baseEye)) score += 15;
            else score -= 5;
          }
        }
        return score;
      };

      let matched = null;
      for (const nc of cleanedCands) {
        const exactHits = grp.options.filter((o) => normStr(o.name) === nc);
        if (exactHits.length) {
          exactHits.sort((a, b) => scoreOptionForTie(b, nc) - scoreOptionForTie(a, nc));
          matched = exactHits[0];
          break;
        }
      }

      if (!matched) {
        for (const nc of cleanedCands) {
          const partialHits = grp.options.filter((o) => {
            const no = normStr(o.name);
            if (!no) return false;
            return no.includes(nc) || (no.length >= 2 && nc.includes(no));
          });
          if (partialHits.length) {
            partialHits.sort((a, b) => scoreOptionForTie(b, nc) - scoreOptionForTie(a, nc));
            matched = partialHits[0];
            break;
          }
        }
      }

      if (!matched) {
        matched = grp.options.find((o) => o.initialVisible) || grp.options[0];
      }

      if (matched) {
        grp.managedNodes.forEach((n) => {
          n.hidden = true;
        });
        matched.node.hidden = false;
        ensureParentsVisible(matched.node);
      }
      return matched;
    }

    _findBlinkOptionInEyeGroup(grp, hasFaceShadow = false) {
      if (!grp || !Array.isArray(grp.options) || !grp.options.length) return null;
      const validOpts = grp.options.filter((o) => VALID_BLINK_TARGET_RE.test(normStr(o.name)));
      if (!validOpts.length) return null;

      const scoreOpt = (opt) => {
        let sc = 0;
        if (opt.isPrimaryPalette) sc += 10;
        const spec = /光無|顔影/.test(opt.name) || /顔影/.test(opt.paletteName || "");
        if (!hasFaceShadow && spec) sc -= 20;
        if (hasFaceShadow && spec) sc += 8;
        return sc;
      };

      for (const cand of BLINK_EYE_CANDIDATES) {
        const nc = normStr(cand);
        const exact = validOpts.filter((o) => normStr(o.name) === nc);
        if (exact.length) {
          exact.sort((a, b) => scoreOpt(b) - scoreOpt(a));
          return exact[0];
        }
      }
      for (const cand of BLINK_EYE_CANDIDATES) {
        const nc = normStr(cand);
        const partial = validOpts.filter((o) => normStr(o.name).includes(nc));
        if (partial.length) {
          partial.sort((a, b) => scoreOpt(b) - scoreOpt(a));
          return partial[0];
        }
      }
      validOpts.sort((a, b) => scoreOpt(b) - scoreOpt(a));
      return validOpts[0];
    }

    _applyBlinkEyesOnly(hasFaceShadow = false) {
      if (!this._psd) return false;
      const mainEyeGroups = this._partGroupList.filter((g) => g.partKind === "eye" && !g.isSubEntity);
      const targetEyeGroups = mainEyeGroups.length
        ? mainEyeGroups
        : this._partGroupList.filter((g) => g.partKind === "eye");
      if (!targetEyeGroups.length) return false;

      let appliedAny = false;
      targetEyeGroups.forEach((grp) => {
        const blinkOpt = this._findBlinkOptionInEyeGroup(grp, hasFaceShadow);
        if (!blinkOpt) return;
        grp.managedNodes.forEach((n) => {
          n.hidden = true;
        });
        blinkOpt.node.hidden = false;
        ensureParentsVisible(blinkOpt.node);
        appliedAny = true;
      });
      return appliedAny;
    }

    _applyExpressionState(presetName, eyeHint, mouthHint, browHint, manpuList) {
      if (!this._psd) return { chosenEyeName: "", hasFaceShadow: false, hasSeparatedFace: false };

      const baseP = PRESETS_DEF[presetName] || PRESETS_DEF["通常"];
      const activeEffects = Array.isArray(manpuList)
        ? manpuList.map(normStr).filter(Boolean)
        : (baseP.effect || []).map(normStr).filter(Boolean);
      const hasFaceShadow = activeEffects.some((ef) => ef.includes("顔影") || ef.includes("青ざめ"));

      const mainFaceGroups = this._partGroupList.filter(
        (g) => (g.partKind === "eye" || g.partKind === "mouth" || g.partKind === "brow") && !g.isSubEntity
      );
      const targetFaceGroups = mainFaceGroups.length
        ? mainFaceGroups
        : this._partGroupList.filter((g) => g.partKind === "eye" || g.partKind === "mouth" || g.partKind === "brow");

      if (targetFaceGroups.length > 0) {
        this._sampleGroups.forEach((sg) => {
          if (!sg.isSubEntity || mainFaceGroups.length === 0) {
            sg.node.hidden = true;
            if (Array.isArray(sg.node.children)) {
              sg.node.children.forEach((c) => {
                c.hidden = true;
              });
            }
          }
        });
      } else if (this._sampleGroups.length > 0) {
        const sg = this._sampleGroups[0].node;
        if (Array.isArray(sg.children) && sg.children.length > 0) {
          const sampleCand = normStr(presetName || eyeHint || "普通");
          const hit =
            sg.children.find((c) => normStr(cleanLayerName(c.name)).includes(sampleCand)) ||
            sg.children.find((c) => c._initialVisible) ||
            sg.children[0];
          sg.children.forEach((c) => {
            c.hidden = c !== hit;
          });
          ensureParentsVisible(hit);
        }
      }

      this._sampleGroups.forEach((sg) => {
        if (sg.isSubEntity && !sg.node.hidden && sg.node._parent && Array.isArray(sg.node._parent.children)) {
          const exprSib = sg.node._parent.children.find((s) => s !== sg.node && !s.hidden && isStarExclusiveName(s.name));
          if (exprSib) sg.node.hidden = true;
        }
      });

      let chosenEyeName = "";
      targetFaceGroups
        .filter((g) => g.partKind === "eye")
        .forEach((grp) => {
          const m = this._selectOptionInGroup(
            grp,
            [eyeHint, ...(baseP.eyes || []), "普通目", "普通", "通常"],
            { hasFaceShadow }
          );
          if (m && !chosenEyeName) chosenEyeName = m.name;
        });

      targetFaceGroups
        .filter((g) => g.partKind === "mouth")
        .forEach((grp) => {
          this._selectOptionInGroup(
            grp,
            [mouthHint, ...(baseP.mouth || []), "口閉じ", "閉じ", "口閉じ笑い", "普通"],
            { hasFaceShadow, selectedEyeName: chosenEyeName }
          );
        });

      targetFaceGroups
        .filter((g) => g.partKind === "brow")
        .forEach((grp) => {
          this._selectOptionInGroup(
            grp,
            [browHint, ...(baseP.brow || []), "普通", "通常"],
            { hasFaceShadow, selectedEyeName: chosenEyeName }
          );
        });

      const mainToggles = this._toggleLayers.filter((t) => !t.isSubEntity);
      const touchedInitHiddenParents = new Set();
      mainToggles.forEach((item) => {
        item.node.hidden = true;
        const p = item.node._parent;
        if (p && !p._initialVisible && !touchedInitHiddenParents.has(p)) {
          touchedInitHiddenParents.add(p);
          if (Array.isArray(p.children)) {
            p.children.forEach((ch) => {
              if (!ch.children || ch.children.length === 0) ch.hidden = true;
            });
          }
        }
      });

      const usedStarParentGroups = new Set();
      for (const ef of activeEffects) {
        if (!ef) continue;
        for (const item of mainToggles) {
          const nm = normStr(item.name);
          if (!nm) continue;
          const isMatch =
            nm === ef ||
            (ef.length >= 2 && (nm.includes(ef) || (nm.length >= 2 && ef.includes(nm)))) ||
            (ef.length === 1 && nm.includes(ef));
          if (!isMatch) continue;

          const parent = item.node._parent;
          const starExclusive =
            isStarExclusiveName(item.node.name) ||
            Boolean(parent && /漫符|感情マーク/.test(normStr(parent.name || "")));
          if (starExclusive && parent) {
            if (usedStarParentGroups.has(parent)) continue;
            usedStarParentGroups.add(parent);
          }
          item.node.hidden = false;
        }
      }

      mainToggles.forEach((item) => {
        syncEffectParentVisibility(item.node);
      });

      return {
        chosenEyeName,
        hasFaceShadow,
        hasSeparatedFace: targetFaceGroups.length > 0,
      };
    }

    _computeVisibleLayerSignature(flipH) {
      if (!this._psd) return "";
      const visIds = [];
      const walkVis = (node) => {
        if (!node || node.hidden) return;
        if (node.children && node.children.length > 0) {
          for (let i = 0; i < node.children.length; i++) walkVis(node.children[i]);
        } else {
          visIds.push(node._layerId || node.name || "");
        }
      };
      if (this._psd.children) {
        for (let i = 0; i < this._psd.children.length; i++) walkVis(this._psd.children[i]);
      }
      return `${flipH ? "F1" : "F0"}|${visIds.join(",")}`;
    }

    _drawCurrentPsdToCanvas(targetCanvas) {
      const psd = this._psd;
      if (!psd) return false;
      const w = psd.width;
      const h = psd.height;
      targetCanvas.width = w;
      targetCanvas.height = h;
      const ctx = targetCanvas.getContext("2d");
      ctx.clearRect(0, 0, w, h);

      const drawNode = (node) => {
        if (!node || node.hidden) return;
        if (node.children && node.children.length > 0) {
          for (let i = 0; i < node.children.length; i++) drawNode(node.children[i]);
        } else {
          let lc = node.canvas;
          if (!lc && node.imageData) {
            lc = document.createElement("canvas");
            lc.width = node.imageData.width;
            lc.height = node.imageData.height;
            lc.getContext("2d").putImageData(node.imageData, 0, 0);
            node.canvas = lc;
          }
          if (lc) {
            ctx.save();
            ctx.globalAlpha = node.opacity !== undefined ? node.opacity : 1.0;
            ctx.drawImage(lc, node.left || 0, node.top || 0);
            ctx.restore();
          }
        }
      };

      if (psd.children) {
        for (let i = 0; i < psd.children.length; i++) drawNode(psd.children[i]);
      }
      return true;
    }

    async _renderCurrentPsdToBlob(flipH, userColorProfile) {
      const psd = this._psd;
      if (!psd) return null;
      const w = psd.width;
      const h = psd.height;

      if (!this._drawCurrentPsdToCanvas(this._workCanvas)) return null;

      this._outCanvas.width = w;
      this._outCanvas.height = h;
      const oCtx = this._outCanvas.getContext("2d");
      oCtx.clearRect(0, 0, w, h);
      oCtx.save();
      if (flipH) {
        oCtx.translate(w, 0);
        oCtx.scale(-1, 1);
      }
      oCtx.drawImage(this._workCanvas, 0, 0);
      oCtx.restore();

      const rawBlob = await new Promise((res) => this._outCanvas.toBlob(res, "image/png"));
      if (!rawBlob) return null;

      if (this.colorEngine && userColorProfile && Array.isArray(userColorProfile.rules) && userColorProfile.rules.length > 0) {
        if (typeof this.colorEngine.applyRulesToNewBlob === "function") {
          const ruledBlob = await this.colorEngine.applyRulesToNewBlob(rawBlob, userColorProfile);
          if (ruledBlob) return ruledBlob;
        } else {
          const swappedUrl = await this.colorEngine.applyRulesToBlob(rawBlob, `psd_${Date.now()}_${Math.random()}`, userColorProfile);
          if (swappedUrl) {
            const resp = await fetch(swappedUrl);
            return await resp.blob();
          }
        }
      }
      return rawBlob;
    }

    _registerBlobUrl(blob) {
      if (!blob) return "";
      const url = URL.createObjectURL(blob);
      this._ownedObjectUrls.add(url);
      return url;
    }

    async _renderSingleDialogueBeatEntry(beatSpec, renderDeduplicated) {
      const preset = beatSpec.preset || "通常";
      const eyes = beatSpec.eyes || "普通目";
      const brow = beatSpec.brow || "普通";
      const manpu = beatSpec.manpu_effects || [];
      const { baseMouth, subtleLipMouth } = computeSubtleLipMouthPair(beatSpec.mouth || "口閉じ", preset);

      const closedState = this._applyExpressionState(preset, eyes, baseMouth, brow, manpu);
      const closedEntry = await renderDeduplicated();
      const eyeAlreadyClosed = ALREADY_CLOSED_EYE_RE.test(normStr(closedState.chosenEyeName));

      let blinkClosedUrl = "";
      if (!eyeAlreadyClosed && closedState.hasSeparatedFace && this._applyBlinkEyesOnly(closedState.hasFaceShadow)) {
        const bEntry = await renderDeduplicated();
        blinkClosedUrl = bEntry.url;
      }

      const openState = this._applyExpressionState(preset, eyes, subtleLipMouth, brow, manpu);
      const openEntry = await renderDeduplicated();

      let blinkOpenUrl = "";
      if (!eyeAlreadyClosed && openState.hasSeparatedFace) {
        if (openEntry.url === closedEntry.url) {
          blinkOpenUrl = blinkClosedUrl;
        } else if (this._applyBlinkEyesOnly(openState.hasFaceShadow)) {
          const boEntry = await renderDeduplicated();
          blinkOpenUrl = boEntry.url;
        }
      }

      return {
        clauseText: beatSpec.clause_text || beatSpec.clauseText || "",
        emotion: beatSpec.emotion || "normal",
        preset,
        eyes: closedState.chosenEyeName || eyes,
        mouth: baseMouth,
        brow,
        manpu_effects: manpu,
        motion: beatSpec.motion || "none",
        closedUrl: closedEntry.url,
        openUrl: openEntry.url,
        blinkClosedUrl,
        blinkOpenUrl,
        rawBlob: closedEntry.blob,
        ready: true,
      };
    }

    async renderTurnPortraits(charObj, tachieDir, userColorProfile, sceneMeta = {}) {
      const td = tachieDir || {};
      const ok = await this.prepareCharacter(charObj, td.variation || "通常");
      if (!ok || !this._psd) return null;

      this.revokeFrames();
      const mySeq = this._renderSeq;
      const flipH = Boolean(td.flip_h || (userColorProfile && userColorProfile.flipH));

      const sigCache = new Map();
      const renderDeduplicated = async () => {
        const sig = this._computeVisibleLayerSignature(flipH);
        if (sig && sigCache.has(sig)) return sigCache.get(sig);
        const blob = await this._renderCurrentPsdToBlob(flipH, userColorProfile);
        const url = this._registerBlobUrl(blob);
        const entry = { blob, url };
        if (sig) sigCache.set(sig, entry);
        return entry;
      };

      const timelineSpecs = buildClientExpressionTimeline(sceneMeta.dialogue || "", td, sceneMeta);
      const firstSpec = timelineSpecs[0] || {
        clause_text: sceneMeta.dialogue || "",
        emotion: sceneMeta.emotion || "normal",
        preset: td.preset || "通常",
        eyes: td.eyes || "普通目",
        mouth: td.mouth || "口閉じ",
        brow: td.brow || "普通",
        manpu_effects: td.manpu_effects || [],
        motion: "none",
      };

      // 1. 地の文 初回ビート合成
      const narPreset = td.preset || firstSpec.preset || "通常";
      const narEyes = td.narration_eyes || td.eyes || firstSpec.eyes || "普通目";
      const narMouth = td.narration_mouth || "口閉じ";
      const narBrow = td.brow || firstSpec.brow || "普通";
      const narManpu = td.manpu_effects || firstSpec.manpu_effects || [];

      const narState = this._applyExpressionState(narPreset, narEyes, narMouth, narBrow, narManpu);
      const narEntry = await renderDeduplicated();
      let narBlinkUrl = "";
      if (!ALREADY_CLOSED_EYE_RE.test(normStr(narState.chosenEyeName)) && narState.hasSeparatedFace && this._applyBlinkEyesOnly(narState.hasFaceShadow)) {
        narBlinkUrl = (await renderDeduplicated()).url;
      }

      this._narrationBeats = [{
        closedUrl: narEntry.url,
        blinkClosedUrl: narBlinkUrl,
        emotion: sceneMeta.emotion || "normal",
        ready: true,
      }];
      this._frameUrls.narration = narEntry.url;
      this._frameUrls.narrationBlink = narBlinkUrl;

      // 2. セリフ 初回ビート合成（即時表示用・待ち時間ゼロ）
      const beat0Rendered = await this._renderSingleDialogueBeatEntry(firstSpec, renderDeduplicated);
      this._dialogueBeats = timelineSpecs.map((sp, idx) =>
        idx === 0
          ? beat0Rendered
          : {
              clauseText: sp.clause_text || "",
              emotion: sp.emotion || "normal",
              preset: sp.preset || "通常",
              eyes: sp.eyes || "普通目",
              mouth: sp.mouth || "口閉じ",
              brow: sp.brow || "普通",
              manpu_effects: sp.manpu_effects || [],
              motion: sp.motion || "none",
              closedUrl: "",
              openUrl: "",
              blinkClosedUrl: "",
              blinkOpenUrl: "",
              ready: false,
            }
      );

      this._frameUrls.dialogueClosed = beat0Rendered.closedUrl;
      this._frameUrls.dialogueOpen = beat0Rendered.openUrl;
      this._frameUrls.dialogueBlinkClosed = beat0Rendered.blinkClosedUrl;
      this._frameUrls.dialogueBlinkOpen = beat0Rendered.blinkOpenUrl;

      // 3. 地の文後半シフト ＆ セリフ2ビート目以降を非同期バックグラウンドで順次合成
      const narSecondSpec = inferSecondNarrationLook(sceneMeta.narration || "", td, firstSpec);
      if (narSecondSpec || timelineSpecs.length > 1) {
        (async () => {
          try {
            if (narSecondSpec) {
              await new Promise((r) => setTimeout(r, 12));
              if (mySeq !== this._renderSeq || !this._psd) return;
              const ns2 = this._applyExpressionState(
                narSecondSpec.preset,
                narSecondSpec.eyes,
                narSecondSpec.mouth,
                narSecondSpec.brow,
                narSecondSpec.manpu
              );
              const ne2 = await renderDeduplicated();
              let nb2 = "";
              if (!ALREADY_CLOSED_EYE_RE.test(normStr(ns2.chosenEyeName)) && ns2.hasSeparatedFace && this._applyBlinkEyesOnly(ns2.hasFaceShadow)) {
                nb2 = (await renderDeduplicated()).url;
              }
              if (mySeq !== this._renderSeq) return;
              if (ne2.url && ne2.url !== narEntry.url) {
                this._narrationBeats[1] = {
                  closedUrl: ne2.url,
                  blinkClosedUrl: nb2,
                  emotion: narSecondSpec.emotion || "normal",
                  ready: true,
                };
                if (this._phase === "narration") {
                  this._scheduleNarrationSecondBeatIfAny();
                }
              }
            }

            for (let bi = 1; bi < timelineSpecs.length; bi++) {
              await new Promise((r) => setTimeout(r, 14));
              if (mySeq !== this._renderSeq || !this._psd) return;
              const renderedBeat = await this._renderSingleDialogueBeatEntry(timelineSpecs[bi], renderDeduplicated);
              if (mySeq !== this._renderSeq) return;
              this._dialogueBeats[bi] = renderedBeat;
            }
          } catch (_bgErr) {}
        })();
      }

      return {
        narrationUrl: this._frameUrls.narration,
        narrationBlinkUrl: this._frameUrls.narrationBlink,
        dialogueClosedUrl: this._frameUrls.dialogueClosed,
        dialogueOpenUrl: this._frameUrls.dialogueOpen,
        dialogueBlinkClosedUrl: this._frameUrls.dialogueBlinkClosed,
        dialogueBlinkOpenUrl: this._frameUrls.dialogueBlinkOpen,
        timelineBeats: timelineSpecs,
        rawBlob: beat0Rendered.rawBlob || narEntry.blob,
        variation: this._activeVariation,
      };
    }

    async buildPatchedBlinkBlob(charObj, baseOpenBlob, emotion = "normal", preferBlush = false, userColorProfile = null, isCustomPortrait = false) {
      if (!baseOpenBlob || !charObj) return null;
      const emo = String(emotion || "normal").toLowerCase();
      if (emo === "sad" || (isCustomPortrait && (emo === "smile" || emo === "blush"))) {
        return null;
      }

      const ok = await this.prepareCharacter(charObj, "通常");
      if (!ok || !this._psd) return null;

      const mainEyeGroups = this._partGroupList.filter((g) => g.partKind === "eye" && !g.isSubEntity);
      const targetEyeGroups = mainEyeGroups.length
        ? mainEyeGroups
        : this._partGroupList.filter((g) => g.partKind === "eye");
      if (!targetEyeGroups.length) return null;

      let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
      const scanBounds = (n) => {
        if (!n) return;
        if (Array.isArray(n.children) && n.children.length > 0) {
          n.children.forEach(scanBounds);
          return;
        }
        const lw = n.canvas ? n.canvas.width : (n.imageData ? n.imageData.width : 0);
        const lh = n.canvas ? n.canvas.height : (n.imageData ? n.imageData.height : 0);
        if (lw > 0 && lh > 0) {
          const lx = n.left || 0;
          const ly = n.top || 0;
          if (lx < minX) minX = lx;
          if (ly < minY) minY = ly;
          if (lx + lw > maxX) maxX = lx + lw;
          if (ly + lh > maxY) maxY = ly + lh;
        }
      };
      targetEyeGroups.forEach((g) => scanBounds(g.node));
      if (!Number.isFinite(minX) || maxX <= minX || maxY <= minY) return null;

      const tmpUrl = URL.createObjectURL(baseOpenBlob);
      try {
        const baseImg = await new Promise((resolve, reject) => {
          const im = new Image();
          im.onload = () => resolve(im);
          im.onerror = reject;
          im.src = tmpUrl;
        });

        const w = this._psd.width;
        const h = this._psd.height;
        const iw = baseImg.naturalWidth || baseImg.width;
        const ih = baseImg.naturalHeight || baseImg.height;
        if (iw !== w || ih !== h) return null;

        const eyeHint = emo === "angry" || emo === "surprised" ? "見開き目" : (emo === "troubled" || emo === "smug" ? "ジト目" : "普通目");
        const st = this._applyExpressionState("通常", eyeHint, "口閉じ", "普通", preferBlush ? ["赤面"] : []);
        this._drawCurrentPsdToCanvas(this._compareCanvas);

        if (!this._applyBlinkEyesOnly(st.hasFaceShadow)) return null;
        this._drawCurrentPsdToCanvas(this._workCanvas);

        const bx = Math.max(0, Math.floor(minX - 6));
        const by = Math.max(0, Math.floor(minY - 6));
        const bw = Math.min(w - bx, Math.ceil(maxX - minX + 12));
        const bh = Math.min(h - by, Math.ceil(maxY - minY + 12));
        if (bw <= 0 || bh <= 0) return null;

        this._outCanvas.width = w;
        this._outCanvas.height = h;
        const oCtx = this._outCanvas.getContext("2d", { willReadFrequently: true });
        oCtx.clearRect(0, 0, w, h);
        oCtx.drawImage(baseImg, 0, 0);

        const baseBox = oCtx.getImageData(bx, by, bw, bh);
        const psdOpenBox = this._compareCanvas.getContext("2d", { willReadFrequently: true }).getImageData(bx, by, bw, bh);
        const psdBlinkBox = this._workCanvas.getContext("2d", { willReadFrequently: true }).getImageData(bx, by, bw, bh);

        const bd = baseBox.data;
        const od = psdOpenBox.data;
        const kd = psdBlinkBox.data;

        let diffBaseVsBlink = 0;
        let changedPxCount = 0;
        for (let i = 0; i < od.length; i += 4) {
          const deltaOpenBlink =
            Math.abs(od[i] - kd[i]) +
            Math.abs(od[i + 1] - kd[i + 1]) +
            Math.abs(od[i + 2] - kd[i + 2]) +
            Math.abs(od[i + 3] - kd[i + 3]);
          if (deltaOpenBlink > 10) {
            changedPxCount++;
            diffBaseVsBlink +=
              Math.abs(bd[i] - kd[i]) +
              Math.abs(bd[i + 1] - kd[i + 1]) +
              Math.abs(bd[i + 2] - kd[i + 2]);
          }
        }
        if (changedPxCount < 24 || diffBaseVsBlink / changedPxCount < 14) {
          return null;
        }

        for (let i = 0; i < od.length; i += 4) {
          const deltaOpenBlink =
            Math.abs(od[i] - kd[i]) +
            Math.abs(od[i + 1] - kd[i + 1]) +
            Math.abs(od[i + 2] - kd[i + 2]) +
            Math.abs(od[i + 3] - kd[i + 3]);
          if (deltaOpenBlink > 8) {
            bd[i] = kd[i];
            bd[i + 1] = kd[i + 1];
            bd[i + 2] = kd[i + 2];
            bd[i + 3] = kd[i + 3];
          }
        }
        oCtx.putImageData(baseBox, bx, by);

        const rawPatched = await new Promise((res) => this._outCanvas.toBlob(res, "image/png"));
        if (!rawPatched) return null;

        if (this.colorEngine && userColorProfile && Array.isArray(userColorProfile.rules) && userColorProfile.rules.length > 0) {
          if (typeof this.colorEngine.applyRulesToNewBlob === "function") {
            const ruled = await this.colorEngine.applyRulesToNewBlob(rawPatched, userColorProfile);
            if (ruled) return ruled;
          }
        }
        return rawPatched;
      } catch (_e) {
        return null;
      } finally {
        URL.revokeObjectURL(tmpUrl);
      }
    }

    buildMergedColorProfile(userProfile, tachieDir) {
      const base = Object.assign(global.defaultTachieColorProfile ? global.defaultTachieColorProfile() : {}, userProfile || {});
      if (!tachieDir) return base;
      return {
        ...base,
        filter: base.filter !== "normal" ? base.filter : (tachieDir.live_filter || "normal"),
        hue: (Number(base.hue) || 0) + (Number(tachieDir.hue) || 0),
        saturation: Math.round(((Number(base.saturation) ?? 100) * (Number(tachieDir.saturation) || 100)) / 100),
        brightness: (Number(base.brightness) || 0) + (Number(tachieDir.brightness) || 0),
        contrast: (Number(base.contrast) || 0) + (Number(tachieDir.contrast) || 0),
        temperature: (Number(base.temperature) || 0) + (Number(tachieDir.temperature) || 0),
        flipH: Boolean(base.flipH || tachieDir.flip_h),
      };
    }
  }

  global.LiveTachieStudioDirector = LiveTachieStudioDirector;
  global.buildClientExpressionTimeline = buildClientExpressionTimeline;
})(window);
