#!/usr/bin/env python3
"""
『東方Project恋愛シミュレーター』単体即実行用エンジン＆初期スターターSVGリソース生成器 (standalone_engine.py)
目的:
  - GitHub からダウンロードした利用者が `pip install` や外部サーバー構築なし（Python 3 標準ライブラリのみ）で
    即座に起動・プレイできるよう、スタンドアロン Gemini 4 対話・マルチモーダル画面解析・自動モデル＆思考回路判定・
    『東方キャラ立絵スタジオ』PSD連動・『キャラセリフメーカー』連携（同PC導入時）・16:9背景生成・BGM/SE生成を提供する。
  - AquesTalk ライブラリ本体・ライセンスキー・外部著作物画像は一切含まないクリーン実装。
"""

import io
import os
import re
import sys
import json
import time
import html
import math
import uuid
import wave
import array
import struct
import base64
import unicodedata
import urllib.request
import urllib.error
import urllib.parse
from typing import Any, Dict, List, Optional, Tuple

CLIENT_DIR = os.path.abspath(os.path.dirname(__file__))
CATALOG_JSON = os.path.join(CLIENT_DIR, "data", "standalone_catalog.json")
GEMINI_API_BASE = "https://generativelanguage.googleapis.com/v1beta"
DEFAULT_LOCAL_LLM_URL = os.environ.get("LOCAL_LLM_URL", "http://127.0.0.1:11434").rstrip("/")

# 同PC内に『キャラセリフメーカー』が存在する場合はフル機能ボイス合成を直接利用（未導入時は無音/クリーン動作）
_LOCAL_SERIF_MAKER_DIR = os.path.abspath(os.path.join(CLIENT_DIR, "..", "..", "キャラセリフメーカー"))
if os.path.isdir(_LOCAL_SERIF_MAKER_DIR) and _LOCAL_SERIF_MAKER_DIR not in sys.path:
    sys.path.insert(0, _LOCAL_SERIF_MAKER_DIR)

_CATALOG_CACHE: Optional[Dict[str, Any]] = None


BUILTIN_BGM_CATALOG: Dict[str, Dict[str, Any]] = {
    "calm_shrine": {"title": "博麗神社の昼下がり", "lead": "flute", "scale": "japanese_in_sen", "tempo": 92, "tags": "神社 境内 縁側 穏やか 日常 霊夢"},
    "moriya_wind": {"title": "風祝の社と山の風", "lead": "flute", "scale": "major_pentatonic", "tempo": 106, "tags": "守矢神社 妖怪の山 風 早苗 神奈子 諏訪子 爽やか"},
    "magic_forest": {"title": "魔法の森の散策", "lead": "musicbox", "scale": "lydian_dream", "tempo": 102, "tags": "魔法の森 森 キノコ 魔理沙 アリス 神秘"},
    "scarlet_tea": {"title": "紅魔館の優雅な午後", "lead": "strings", "scale": "waltz_warm", "tempo": 114, "tags": "紅魔館 洋館 書斎 大図書館 紅茶 レミリア フラン 咲夜 パチュリー"},
    "bamboo_eternity": {"title": "迷いの竹林と永遠亭", "lead": "piano", "scale": "japanese_in_sen", "tempo": 88, "tags": "永遠亭 竹林 月 輝夜 永琳 鈴仙 てゐ 静寂"},
    "sakura_netherworld": {"title": "白玉楼の桜吹雪", "lead": "koto", "scale": "japanese_in_sen", "tempo": 90, "tags": "白玉楼 冥界 桜 春 幽々子 妖夢 雅"},
    "subterranean_hearth": {"title": "地霊殿の静かな灯火", "lead": "musicbox", "scale": "minor_dramatic", "tempo": 86, "tags": "地霊殿 地底 薔薇 さとり こいし 燐 空"},
    "human_village": {"title": "人里の賑わいと茶屋", "lead": "piano", "scale": "major_pentatonic", "tempo": 116, "tags": "人里 街 茶屋 鈴奈庵 鯨呑亭 屋台 買い物 日常"},
    "lively_banter": {"title": "弾む会話とおてんば日和", "lead": "zun_brass", "scale": "major_pentatonic", "tempo": 128, "tags": "楽しい コメディ 掛け合い 妖精 チルノ 元気"},
    "sunset_nostalgia": {"title": "茜色の縁側と帰り道", "lead": "piano", "scale": "waltz_warm", "tempo": 84, "tags": "夕暮れ 黄昏 茜 郷愁 切ない 相談 帰り道"},
    "moonlight_mystery": {"title": "月光と幻想の夜", "lead": "musicbox", "scale": "lydian_dream", "tempo": 82, "tags": "夜 月 星 湖 スキマ 紫 神秘 静かな夜"},
    "sweet_romance": {"title": "寄り添う二つの影", "lead": "piano", "scale": "waltz_warm", "tempo": 90, "tags": "恋愛 甘い 好意 デート 優しい 微笑み"},
    "shy_heartbeat": {"title": "急接近と高鳴る鼓動", "lead": "musicbox", "scale": "lydian_dream", "tempo": 108, "tags": "照れ 赤面 ドキドキ 至近距離 手繋ぎ 動揺"},
    "tense_argument": {"title": "張り詰めた空気とすれ違い", "lead": "strings", "scale": "minor_dramatic", "tempo": 132, "tags": "怒り 口論 警戒 反発 地雷 緊迫"},
    "dark_yandere": {"title": "閉ざされた瞳の執着", "lead": "musicbox", "scale": "harmonic_yandere", "tempo": 76, "tags": "病み ヤンデレ 執着 狂気 嫉妬 闇"},
    "climax_confession": {"title": "想いが溢れる瞬間", "lead": "zun_brass", "scale": "waltz_warm", "tempo": 98, "tags": "告白 プロポーズ クライマックス 感動 涙 愛"},
    "happy_wedding": {"title": "幻想郷の祝福ベル", "lead": "zun_brass", "scale": "major_pentatonic", "tempo": 112, "tags": "結婚式 ウェディング ゴール 永遠 祝福 幸せ"},
}

BGM_LEAD_INSTRUMENTS = ("piano", "flute", "koto", "strings", "musicbox", "zun_brass")


def infer_default_bgm_mood_for_scene(
    char_name: str = "",
    bg_keyword: str = "",
    bg_tod: str = "day",
    emotion: str = "normal",
    affection: int = 15,
    delta: int = 0,
    is_wedding: bool = False,
) -> str:
    if is_wedding:
        return "happy_wedding"
    if emotion == "yandere":
        return "dark_yandere"
    if delta <= -14 or emotion == "angry":
        return "tense_argument"
    if affection >= 82 and emotion in ("blush", "smile") and delta >= 10:
        return "climax_confession"
    if emotion == "blush" or (affection >= 55 and delta >= 12):
        return "shy_heartbeat" if delta >= 15 else "sweet_romance"
    if affection >= 58 and emotion == "smile":
        return "sweet_romance"
    if bg_tod == "evening":
        return "sunset_nostalgia"

    loc = f"{char_name} {bg_keyword}"
    if any(k in loc for k in ("紅魔", "レミリア", "フラン", "咲夜", "パチュリー", "小悪魔", "美鈴", "書斎", "大図書館")):
        return "scarlet_tea"
    if any(k in loc for k in ("地霊殿", "地底", "さとり", "こいし", "燐", "空", "パルスィ", "勇儀")):
        return "subterranean_hearth"
    if any(k in loc for k in ("白玉楼", "冥界", "桜", "幽々子", "妖夢")):
        return "sakura_netherworld"
    if any(k in loc for k in ("永遠亭", "竹林", "輝夜", "永琳", "鈴仙", "てゐ")):
        return "bamboo_eternity"
    if any(k in loc for k in ("守矢", "妖怪の山", "早苗", "神奈子", "諏訪子", "文", "椛", "にとり")):
        return "moriya_wind"
    if any(k in loc for k in ("魔法の森", "魔理沙", "アリス", "成美")):
        return "magic_forest"
    if any(k in loc for k in ("人里", "鈴奈庵", "鯨呑亭", "茶屋", "小鈴", "美宵", "慧音", "妹紅")):
        return "human_village"
    if bg_tod == "night" or any(k in loc for k in ("月", "夜", "スキマ", "紫")):
        return "moonlight_mystery"
    if emotion == "smile":
        return "lively_banter"
    return "calm_shrine"


def match_client_bgm_track(
    available_bgm_tracks: List[Dict[str, Any]],
    bgm_id: str = "",
    keyword: str = "",
    mood: str = "",
    scene_context: str = "",
) -> Tuple[Optional[Dict[str, Any]], int]:
    if not available_bgm_tracks:
        return None, 0
    if bgm_id:
        for t in available_bgm_tracks:
            if str(t.get("bgm_id") or "") == bgm_id:
                return t, 100

    kw = (keyword or "").strip()
    ctx = f"{kw} {scene_context or ''}".strip()
    best_t: Optional[Dict[str, Any]] = None
    best_sc = 0
    for t in available_bgm_tracks:
        nm = str(t.get("name") or "")
        tags = str(t.get("tags") or "")
        tmood = str(t.get("mood") or "")
        sc = 0
        if kw and kw == nm:
            sc += 95
        elif kw and (kw in nm or nm in kw):
            sc += 58
        elif kw and kw in tags:
            sc += 34
        if mood and tmood == mood:
            sc += 28
        for w in ("博麗", "守矢", "紅魔", "地霊殿", "白玉楼", "永遠亭", "魔法の森", "人里", "夕", "夜", "恋", "告白", "結婚"):
            if w in ctx and (w in nm or w in tags):
                sc += 20
        if sc > best_sc:
            best_sc = sc
            best_t = t

    if best_t is not None and best_sc >= 32:
        return best_t, best_sc
    return None, 0


def build_default_symbolic_score(mood: str = "calm_shrine", tempo_bpm: int = 96, lead_instrument: str = "", musical_scale: str = "") -> Dict[str, Any]:
    cat = BUILTIN_BGM_CATALOG.get(mood, BUILTIN_BGM_CATALOG["calm_shrine"])
    lead = lead_instrument if lead_instrument in BGM_LEAD_INSTRUMENTS else cat["lead"]
    scale_name = musical_scale or cat["scale"]
    bpm = max(62, min(172, int(tempo_bpm or cat["tempo"])))

    scale_midis = {
        "japanese_in_sen": [62, 63, 67, 69, 72, 74, 75, 79],
        "major_pentatonic": [60, 62, 64, 67, 69, 72, 74, 76],
        "lydian_dream": [60, 62, 64, 66, 67, 69, 71, 72],
        "minor_dramatic": [57, 59, 60, 62, 64, 65, 67, 69],
        "harmonic_yandere": [57, 59, 60, 62, 64, 65, 68, 69],
        "waltz_warm": [60, 62, 64, 65, 67, 69, 71, 72],
    }
    sc = scale_midis.get(scale_name, scale_midis["japanese_in_sen"])
    seed_shift = sum(ord(c) for c in mood) % 3
    patterns = [
        [0, 2, 4, 5, 4, 2, 3, 1, 2, 4, 6, 7, 5, 4, 2, 0],
        [4, 5, 7, 5, 4, 2, 1, 2, 3, 4, 5, 6, 4, 3, 1, 0],
        [0, 3, 4, 6, 5, 3, 2, 4, 5, 7, 6, 4, 3, 2, 1, 0],
    ]
    pat = patterns[seed_shift]
    is_waltz = scale_name == "waltz_warm" or mood == "scarlet_tea"
    melody = []
    for idx, deg in enumerate(pat):
        dur_b = 1.5 if (is_waltz and idx % 3 == 0) else (0.75 if is_waltz else (1.5 if idx % 4 == 3 else 0.85))
        melody.append({"midi": sc[deg % len(sc)], "beats": dur_b, "vel": 0.82 if idx % 2 == 0 else 0.68})

    chords = [
        {"midis": [sc[0] - 12, sc[2] - 12, sc[4] - 12], "beats": 3.0 if is_waltz else 4.0},
        {"midis": [sc[3] - 12, sc[5] - 12, sc[0]], "beats": 3.0 if is_waltz else 4.0},
        {"midis": [sc[4] - 12, sc[6] - 12, sc[1]], "beats": 3.0 if is_waltz else 4.0},
        {"midis": [sc[0] - 12, sc[2] - 12, sc[4] - 12], "beats": 3.0 if is_waltz else 4.0},
    ]
    bass = [
        {"midi": sc[0] - 24, "beats": 1.5 if is_waltz else 2.0},
        {"midi": sc[4] - 24, "beats": 1.5 if is_waltz else 2.0},
        {"midi": sc[3] - 24, "beats": 1.5 if is_waltz else 2.0},
        {"midi": sc[4] - 24, "beats": 1.5 if is_waltz else 2.0},
        {"midi": sc[4] - 24, "beats": 1.5 if is_waltz else 2.0},
        {"midi": sc[1] - 24, "beats": 1.5 if is_waltz else 2.0},
        {"midi": sc[0] - 24, "beats": 1.5 if is_waltz else 2.0},
        {"midi": sc[0] - 24, "beats": 1.5 if is_waltz else 2.0},
    ]
    return {
        "tempo_bpm": bpm,
        "lead_instrument": lead,
        "melody": melody,
        "chords": chords,
        "bass": bass,
    }


def render_symbolic_score_to_stereo_wav(score: Dict[str, Any], target_duration_sec: float = 13.5) -> bytes:
    """
    AI作曲またはシーンプリセットのマルチパート楽譜JSON (melody / chords / bass / lead_instrument) から、
    24kHz ステレオ PCM16・シームレスループ対応・残響付きの東方風インストゥルメンタルWAVを高速合成する。
    """
    sr = 24000
    bpm = max(58, min(178, int(score.get("tempo_bpm") or 96)))
    sec_per_beat = 60.0 / bpm
    lead = str(score.get("lead_instrument") or "piano").strip()
    if lead not in BGM_LEAD_INSTRUMENTS:
        lead = "piano"

    melody = [m for m in (score.get("melody") or []) if isinstance(m, dict)][:40]
    chords = [c for c in (score.get("chords") or []) if isinstance(c, dict)][:16]
    bass = [b for b in (score.get("bass") or []) if isinstance(b, dict)][:32]
    if not melody:
        fallback = build_default_symbolic_score("calm_shrine", bpm, lead)
        melody, chords, bass = fallback["melody"], fallback["chords"], fallback["bass"]

    mel_beats = sum(max(0.25, min(6.0, float(n.get("beats") or 1.0))) for n in melody) or 16.0
    cycle_sec = max(4.0, min(22.0, mel_beats * sec_per_beat))
    repeats = max(1, int(round(target_duration_sec / cycle_sec)))
    total_sec = min(22.0, cycle_sec * repeats)
    total_frames = int(sr * total_sec)

    # 高速単一周期ウェーブテーブル (2048サンプル)
    wt_size = 2048
    two_pi = 2.0 * math.pi
    harmonics_map = {
        "piano": [(1, 1.0), (2, 0.42), (3, 0.18), (4, 0.08)],
        "flute": [(1, 1.0), (2, 0.18), (3, 0.09)],
        "koto": [(1, 1.0), (2, 0.55), (3, 0.36), (5, 0.16)],
        "strings": [(1, 1.0), (2, 0.48), (3, 0.31), (4, 0.19), (5, 0.10)],
        "musicbox": [(1, 1.0), (3, 0.28), (5, 0.14)],
        "zun_brass": [(1, 1.0), (2, 0.68), (3, 0.52), (4, 0.34), (5, 0.20)],
        "pad": [(1, 1.0), (2, 0.26), (3, 0.10)],
        "bass": [(1, 1.0), (2, 0.35), (3, 0.12)],
    }

    wavetables: Dict[str, List[float]] = {}
    for t_name in set([lead, "pad", "bass"]):
        harms = harmonics_map.get(t_name, harmonics_map["piano"])
        tbl = [0.0] * wt_size
        peak = 0.001
        for i in range(wt_size):
            ph = two_pi * (i / wt_size)
            v = sum(amp * math.sin(h_idx * ph) for h_idx, amp in harms)
            tbl[i] = v
            if abs(v) > peak:
                peak = abs(v)
        wavetables[t_name] = [x / peak for x in tbl]

    note_cache: Dict[Tuple[str, int, int], List[float]] = {}

    def get_note_wave(timbre: str, midi_num: int, dur_frames: int) -> List[float]:
        q_frames = max(120, (dur_frames // 120) * 120)
        ckey = (timbre, midi_num, q_frames)
        if ckey in note_cache:
            return note_cache[ckey]
        freq = 440.0 * (2.0 ** ((midi_num - 69) / 12.0))
        step = (freq * wt_size) / sr
        tbl = wavetables[timbre]
        out = [0.0] * q_frames
        att = max(16, int(sr * (0.045 if timbre in ("strings", "flute", "pad") else (0.018 if timbre == "zun_brass" else 0.006))))
        decay_rate = 1.1 if timbre in ("strings", "flute", "pad") else (1.8 if timbre == "zun_brass" else (4.2 if timbre in ("koto", "musicbox") else 2.6))
        use_vib = timbre in ("flute", "strings", "zun_brass")
        ph_f = 0.0
        for i in range(q_frames):
            env = (i / att) if i < att else math.exp(-decay_rate * ((i - att) / max(1, q_frames)))
            if i > q_frames - 180:
                env *= max(0.0, (q_frames - i) / 180.0)
            vib = (1.0 + 0.0035 * math.sin(two_pi * 5.4 * (i / sr))) if (use_vib and i > sr * 0.08) else 1.0
            out[i] = env * tbl[int(ph_f) & (wt_size - 1)]
            ph_f += step * vib
        if len(note_cache) < 160:
            note_cache[ckey] = out
        return out

    left_buf = [0.0] * total_frames
    right_buf = [0.0] * total_frames

    def mix_mono(wave_arr: List[float], start_idx: int, gain_l: float, gain_r: float) -> None:
        if start_idx >= total_frames:
            return
        end_idx = min(total_frames, start_idx + len(wave_arr))
        for k in range(start_idx, end_idx):
            w_v = wave_arr[k - start_idx]
            left_buf[k] += w_v * gain_l
            right_buf[k] += w_v * gain_r

    for rep in range(repeats):
        base_f = int(rep * cycle_sec * sr)
        # 1. メロディパート
        cur_b = 0.0
        for idx_n, n_item in enumerate(melody):
            dur_b = max(0.25, min(6.0, float(n_item.get("beats") or 1.0)))
            midi_v = int(n_item.get("midi") or 0)
            vel = max(0.15, min(1.0, float(n_item.get("vel") or 0.78)))
            if 36 <= midi_v <= 96:
                st_f = base_f + int(cur_b * sec_per_beat * sr)
                ln_f = int(dur_b * sec_per_beat * sr * (1.18 if lead in ("piano", "musicbox", "koto") else 0.98))
                nw = get_note_wave(lead, midi_v, ln_f)
                pan = 0.56 if idx_n % 2 == 0 else 0.44
                mix_mono(nw, st_f, 0.34 * vel * pan, 0.34 * vel * (1.0 - pan))
            cur_b += dur_b

        # 2. コードパッド（和音伴奏）
        if chords:
            ch_total_b = sum(max(0.5, float(c.get("beats") or 4.0)) for c in chords) or mel_beats
            scale_ch = mel_beats / ch_total_b
            cur_cb = 0.0
            for c_item in chords:
                cb = max(0.5, float(c_item.get("beats") or 4.0)) * scale_ch
                st_f = base_f + int(cur_cb * sec_per_beat * sr)
                ln_f = int(cb * sec_per_beat * sr * 1.05)
                midis = [int(x) for x in (c_item.get("midis") or []) if 36 <= int(x) <= 84][:4]
                for m_i, cm in enumerate(midis):
                    cw = get_note_wave("pad", cm, ln_f)
                    gl = 0.11 if m_i % 2 == 0 else 0.07
                    gr = 0.07 if m_i % 2 == 0 else 0.11
                    mix_mono(cw, st_f, gl, gr)
                cur_cb += cb

        # 3. ベースライン
        if bass:
            bs_total_b = sum(max(0.5, float(b.get("beats") or 2.0)) for b in bass) or mel_beats
            scale_bs = mel_beats / bs_total_b
            cur_bb = 0.0
            for b_item in bass:
                bb = max(0.5, float(b_item.get("beats") or 2.0)) * scale_bs
                bm = int(b_item.get("midi") or 0)
                if 28 <= bm <= 64:
                    st_f = base_f + int(cur_bb * sec_per_beat * sr)
                    ln_f = int(bb * sec_per_beat * sr * 0.95)
                    bw = get_note_wave("bass", bm, ln_f)
                    mix_mono(bw, st_f, 0.16, 0.16)
                cur_bb += bb

    # 軽量ステレオディレイ残響 ＋ ループ境界フェードでクリックノイズを完全防止
    d1 = int(sr * 0.19)
    d2 = int(sr * 0.31)
    fade_n = min(int(sr * 0.06), total_frames // 8)
    pcm = array.array("h", [0]) * (total_frames * 2)

    for i in range(total_frames):
        lv = left_buf[i] + (right_buf[i - d1] * 0.22 if i >= d1 else 0.0) + (left_buf[i - d2] * 0.12 if i >= d2 else 0.0)
        rv = right_buf[i] + (left_buf[i - d1] * 0.22 if i >= d1 else 0.0) + (right_buf[i - d2] * 0.12 if i >= d2 else 0.0)
        if i < fade_n:
            f_in = i / max(1, fade_n)
            lv *= f_in
            rv *= f_in
        elif i >= total_frames - fade_n:
            f_out = (total_frames - 1 - i) / max(1, fade_n)
            lv *= f_out
            rv *= f_out
        li = int(max(-32767.0, min(32767.0, lv * 30000.0)))
        ri = int(max(-32767.0, min(32767.0, rv * 30000.0)))
        pcm[i * 2] = li
        pcm[i * 2 + 1] = ri

    buf = io.BytesIO()
    with wave.open(buf, "wb") as wf:
        wf.setnchannels(2)
        wf.setsampwidth(2)
        wf.setframerate(sr)
        wf.writeframes(pcm.tobytes())
    return buf.getvalue()



# ==================== Gemini API 従量課金単価テーブル (USD) ＆ 実測トークン料金計算 ====================
# 100万トークンあたり単価 (input_per_1m, cached_per_1m, output_per_1m [思考トークン含む]) およびメディア生成単価
API_MODEL_PRICING_USD: Dict[str, Dict[str, Any]] = {
    "gemini-decision-1": {
        "label": "Gemini Decision 1 (画面ルーター)",
        "input_per_1m": 0.10,
        "cached_per_1m": 0.025,
        "output_per_1m": 0.00,
    },
    "gemini-4-hydrogen": {
        "label": "Gemini 4 Hydrogen",
        "input_per_1m": 0.15,
        "cached_per_1m": 0.0375,
        "output_per_1m": 0.60,
    },
    "gemini-4-argon": {
        "label": "Gemini 4 Argon",
        "input_per_1m": 0.30,
        "cached_per_1m": 0.075,
        "output_per_1m": 2.50,
    },
    "gemini-4-neon": {
        "label": "Gemini 4 Neon",
        "input_per_1m": 1.25,
        "cached_per_1m": 0.3125,
        "output_per_1m": 10.00,
        "long_ctx_threshold": 200000,
        "long_input_per_1m": 2.50,
        "long_output_per_1m": 15.00,
    },
    "gemini-4-carbon": {
        "label": "Gemini 4 Carbon",
        "input_per_1m": 2.00,
        "cached_per_1m": 0.50,
        "output_per_1m": 12.00,
        "long_ctx_threshold": 200000,
        "long_input_per_1m": 4.00,
        "long_output_per_1m": 18.00,
    },
    "gemini-3.8-flash": {
        "label": "Gemini 3.8 Flash",
        "input_per_1m": 0.30,
        "cached_per_1m": 0.075,
        "output_per_1m": 2.50,
    },
    "gemini-3.5-flash-lite": {
        "label": "Gemini 3.5 Flash-Lite",
        "input_per_1m": 0.10,
        "cached_per_1m": 0.025,
        "output_per_1m": 0.40,
    },
    "gemini-3.1-flash-lite": {
        "label": "Gemini 3.1 Flash-Lite",
        "input_per_1m": 0.10,
        "cached_per_1m": 0.025,
        "output_per_1m": 0.40,
    },
    "gemini-nano-banana-2.1": {
        "label": "Nano Banana 2.1 (背景画像)",
        "input_per_1m": 0.30,
        "cached_per_1m": 0.075,
        "output_per_1m": 2.50,
        "per_image_usd": 0.039,
    },
    "gemini-3.1-flash-lite-image": {
        "label": "Nano Banana 2 Lite (背景画像)",
        "input_per_1m": 0.10,
        "cached_per_1m": 0.025,
        "output_per_1m": 0.40,
        "per_image_usd": 0.020,
    },
    "gemini-3-pro-image": {
        "label": "Nano Banana Pro (高精細背景)",
        "input_per_1m": 1.25,
        "cached_per_1m": 0.3125,
        "output_per_1m": 10.00,
        "per_image_usd": 0.134,
    },
    "lyria-3-clip-preview": {
        "label": "Lyria 3 Clip (AI音楽)",
        "input_per_1m": 0.15,
        "output_per_1m": 0.0,
        "per_audio_clip_usd": 0.040,
    },
    "lyria-3.5": {
        "label": "Lyria 3.5 (高音質AI音楽)",
        "input_per_1m": 0.30,
        "output_per_1m": 0.0,
        "per_audio_clip_usd": 0.060,
    },
}


def _estimate_tokens_from_text(txt: str, has_image: bool = False) -> int:
    if not txt and not has_image:
        return 0
    # 日本語・JSON混在テキストの標準トークン換算 + 画像1枚あたり258トークン
    ascii_cnt = sum(1 for c in (txt or "") if ord(c) < 128)
    non_ascii_cnt = max(0, len(txt or "") - ascii_cnt)
    est = int(ascii_cnt / 3.8 + non_ascii_cnt * 0.85)
    if has_image:
        est += 258
    return max(1, est)


def extract_gemini_usage_counts(
    resp_json: Any,
    fallback_in_text: str = "",
    fallback_out_text: str = "",
    has_image: bool = False,
) -> Dict[str, int]:
    data = resp_json if isinstance(resp_json, dict) else {}
    um = (
        data.get("usageMetadata")
        or data.get("usage")
        or (data.get("interaction") or {}).get("usage")
        or {}
    )
    prompt_tok = int(
        um.get("promptTokenCount")
        or um.get("input_tokens")
        or um.get("inputTokens")
        or 0
    )
    cached_tok = int(
        um.get("cachedContentTokenCount")
        or um.get("cached_tokens")
        or um.get("cachedTokens")
        or 0
    )
    cand_tok = int(
        um.get("candidatesTokenCount")
        or um.get("output_tokens")
        or um.get("outputTokens")
        or 0
    )
    thought_tok = int(
        um.get("thoughtsTokenCount")
        or um.get("thought_tokens")
        or um.get("thinkingTokens")
        or 0
    )
    total_tok = int(um.get("totalTokenCount") or um.get("total_tokens") or 0)

    if prompt_tok <= 0 and (fallback_in_text or has_image):
        prompt_tok = _estimate_tokens_from_text(fallback_in_text, has_image=has_image)
    if cand_tok <= 0 and fallback_out_text:
        cand_tok = _estimate_tokens_from_text(fallback_out_text, has_image=False)
    if total_tok > prompt_tok + cand_tok + thought_tok and thought_tok == 0 and cand_tok > 0:
        thought_tok = max(0, total_tok - prompt_tok - cand_tok)

    return {
        "input_tokens": max(0, prompt_tok),
        "cached_tokens": max(0, min(prompt_tok, cached_tok)),
        "output_tokens": max(0, cand_tok),
        "thinking_tokens": max(0, thought_tok),
    }


def build_api_usage_event(
    category: str,
    model_id: str,
    usage_counts: Optional[Dict[str, int]] = None,
    images_generated: int = 0,
    audio_clips_generated: int = 0,
    note: str = "",
) -> Dict[str, Any]:
    clean_model = str(model_id or "").split("+")[0].strip()
    spec = API_MODEL_PRICING_USD.get(clean_model) or API_MODEL_PRICING_USD["gemini-4-hydrogen"]
    uc = usage_counts or {}
    in_tok = max(0, int(uc.get("input_tokens") or 0))
    cached_tok = max(0, min(in_tok, int(uc.get("cached_tokens") or 0)))
    uncached_in_tok = max(0, in_tok - cached_tok)
    out_tok = max(0, int(uc.get("output_tokens") or 0))
    think_tok = max(0, int(uc.get("thinking_tokens") or 0))
    imgs = max(0, int(images_generated or 0))
    clips = max(0, int(audio_clips_generated or 0))

    in_rate = float(spec.get("input_per_1m", 0.15))
    out_rate = float(spec.get("output_per_1m", 0.60))
    cached_rate = float(spec.get("cached_per_1m", in_rate * 0.25))
    long_th = int(spec.get("long_ctx_threshold") or 0)
    if long_th and in_tok > long_th:
        in_rate = float(spec.get("long_input_per_1m", in_rate * 2.0))
        out_rate = float(spec.get("long_output_per_1m", out_rate * 1.5))

    # 画像専用モデルでレスポンスの candidatesTokenCount に画像トークンが含まれる場合の二重計上を防止
    billable_out_tok = 0 if (imgs > 0 and spec.get("per_image_usd")) else (out_tok + think_tok)

    cost_usd = (
        (uncached_in_tok / 1_000_000.0) * in_rate
        + (cached_tok / 1_000_000.0) * cached_rate
        + (billable_out_tok / 1_000_000.0) * out_rate
        + imgs * float(spec.get("per_image_usd") or 0.0)
        + clips * float(spec.get("per_audio_clip_usd") or 0.0)
    )

    return {
        "event_id": "uev_" + uuid.uuid4().hex[:12],
        "ts": int(time.time()),
        "category": category,
        "model": clean_model,
        "model_label": str(spec.get("label") or clean_model),
        "input_tokens": in_tok,
        "cached_tokens": cached_tok,
        "output_tokens": out_tok,
        "thinking_tokens": think_tok,
        "images_generated": imgs,
        "audio_clips_generated": clips,
        "cost_usd": round(cost_usd, 8),
        "note": str(note or "")[:64],
    }



# ==================== 自動円レート (USD/JPY) 取得・AIフォールバック機構 ====================
_FX_CACHE_STATE: Dict[str, Any] = {
    "usd_jpy_rate": 158.0,
    "source": "init_default",
    "source_label": "初期基準レート（自動取得待機中）",
    "updated_ts": 0,
    "updated_at": "",
}


def get_cached_fx_rate_info() -> Dict[str, Any]:
    return {
        "usd_jpy_rate": float(_FX_CACHE_STATE.get("usd_jpy_rate") or 158.0),
        "source": str(_FX_CACHE_STATE.get("source") or "init_default"),
        "source_label": str(_FX_CACHE_STATE.get("source_label") or "自動取得"),
        "updated_ts": int(_FX_CACHE_STATE.get("updated_ts") or 0),
        "updated_at": str(_FX_CACHE_STATE.get("updated_at") or ""),
    }


def fetch_live_usd_jpy_sync(api_key: str = "", force_refresh: bool = False) -> Dict[str, Any]:
    """
    1) 公開リアルタイム為替API (ECB Frankfurter / Open ER-API) から最新の USD/JPY レートを自動取得（30分キャッシュ・API課金ゼロ）
    2) 外部為替API到達不可時は Gemini AI (Google検索グラウンディングまたは最新知識) により USD/JPY レートを自動推定
    """
    import urllib.request as _ureq

    now_ts = int(time.time())
    if not force_refresh and _FX_CACHE_STATE["updated_ts"] > 0 and (now_ts - int(_FX_CACHE_STATE["updated_ts"])) < 1800:
        return get_cached_fx_rate_info()

    fx_sources = [
        ("ecb_frankfurter", "AI・リアルタイム為替自動取得 (ECB基準)", "https://api.frankfurter.dev/v1/latest?base=USD&symbols=JPY"),
        ("open_er_api", "AI・リアルタイム為替自動取得 (市場レート)", "https://open.er-api.com/v6/latest/USD"),
    ]
    for src_id, src_lbl, url in fx_sources:
        try:
            req = _ureq.Request(url, headers={"User-Agent": "TouhouRenaiSimulator/1.5"})
            with _ureq.urlopen(req, timeout=3.5) as resp:
                data = json.loads(resp.read().decode("utf-8"))
            jpy_val = float((data.get("rates") or {}).get("JPY") or 0.0)
            if 70.0 <= jpy_val <= 350.0:
                _FX_CACHE_STATE.update({
                    "usd_jpy_rate": round(jpy_val, 2),
                    "source": src_id,
                    "source_label": src_lbl,
                    "updated_ts": now_ts,
                    "updated_at": time.strftime("%Y-%m-%d %H:%M", time.localtime(now_ts)),
                })
                return get_cached_fx_rate_info()
        except Exception:
            continue

    key = (api_key or os.environ.get("GEMINI_API_KEY", "")).strip()
    if key:
        prompt_fx = (
            "現在の米ドル円（1 USD あたりの日本円 JPY）の最新為替レートを数値で返してください。"
            'JSON形式のみで出力: {"usd_jpy_rate": 158.5}'
        )
        for m_id in ("gemini-4-hydrogen", "gemini-3.5-flash-lite"):
            try:
                payload = {
                    "contents": [{"role": "user", "parts": [{"text": prompt_fx}]}],
                    "generationConfig": {
                        "temperature": 0.1,
                        "maxOutputTokens": 128,
                        "responseMimeType": "application/json",
                    },
                }
                req = _ureq.Request(
                    f"{GEMINI_API_BASE}/models/{m_id}:generateContent?key={key}",
                    data=json.dumps(payload).encode("utf-8"),
                    headers={"Content-Type": "application/json"},
                    method="POST",
                )
                with _ureq.urlopen(req, timeout=5.0) as resp:
                    rj = json.loads(resp.read().decode("utf-8"))
                parts = ((rj.get("candidates") or [{}])[0].get("content") or {}).get("parts") or []
                txt = [p["text"] for p in parts if isinstance(p.get("text"), str) and not p.get("thought")][-1]
                parsed = json.loads(txt.strip().strip("`").removeprefix("json").strip())
                jpy_ai = float(parsed.get("usd_jpy_rate") or 0.0)
                if 70.0 <= jpy_ai <= 350.0:
                    _FX_CACHE_STATE.update({
                        "usd_jpy_rate": round(jpy_ai, 2),
                        "source": f"gemini_ai:{m_id}",
                        "source_label": f"AI自動算出レート ({m_id})",
                        "updated_ts": now_ts,
                        "updated_at": time.strftime("%Y-%m-%d %H:%M", time.localtime(now_ts)),
                    })
                    return get_cached_fx_rate_info()
            except Exception:
                continue

    if _FX_CACHE_STATE["updated_ts"] == 0:
        _FX_CACHE_STATE["updated_ts"] = now_ts - 1500
        _FX_CACHE_STATE["updated_at"] = time.strftime("%Y-%m-%d %H:%M", time.localtime(now_ts))
    return get_cached_fx_rate_info()


def summarize_api_usage_events(events: List[Dict[str, Any]]) -> Dict[str, Any]:
    valid = [e for e in (events or []) if isinstance(e, dict)]
    fx = fetch_live_usd_jpy_sync(force_refresh=False)
    total_usd = round(sum(float(e.get("cost_usd") or 0.0) for e in valid), 8)
    return {
        "events": valid,
        "call_count": len(valid),
        "total_input_tokens": sum(int(e.get("input_tokens") or 0) for e in valid),
        "total_cached_tokens": sum(int(e.get("cached_tokens") or 0) for e in valid),
        "total_output_tokens": sum(int(e.get("output_tokens") or 0) for e in valid),
        "total_thinking_tokens": sum(int(e.get("thinking_tokens") or 0) for e in valid),
        "total_images": sum(int(e.get("images_generated") or 0) for e in valid),
        "total_audio_clips": sum(int(e.get("audio_clips_generated") or 0) for e in valid),
        "total_cost_usd": total_usd,
        "total_cost_jpy": round(total_usd * float(fx["usd_jpy_rate"]), 5),
        "fx_rate_info": fx,
    }


MODEL_LABELS = {
    "gemini-4-carbon": "Gemini 4 Carbon",
    "gemini-4-neon": "Gemini 4 Neon",
    "gemini-4-argon": "Gemini 4 Argon",
    "gemini-4-hydrogen": "Gemini 4 Hydrogen",
}


def load_standalone_catalog() -> Dict[str, Any]:
    global _CATALOG_CACHE
    if _CATALOG_CACHE is not None:
        return _CATALOG_CACHE
    if os.path.isfile(CATALOG_JSON):
        with open(CATALOG_JSON, "r", encoding="utf-8") as f:
            _CATALOG_CACHE = json.load(f)
            return _CATALOG_CACHE
    _CATALOG_CACHE = {"categories": [], "personalities": [], "stage_catalog": {}}
    return _CATALOG_CACHE


def find_char_in_catalog(char_id: str) -> Dict[str, Any]:
    cat = load_standalone_catalog()
    for grp in cat.get("categories", []):
        for ch in grp.get("characters", []):
            if ch.get("char_id") == char_id:
                return ch
    return {
        "char_id": char_id or "reimu",
        "name": "博麗霊夢",
        "kana": "はくれいれいむ",
        "category": "主人公",
        "default_bg_keyword": "博麗神社",
        "canon_profile": "博麗神社の巫女。裏表がなくマイペースだが面倒見が良い。",
    }



# ==================== 会話途中のリアルタイム表情変化タイムライン解析 ====================

def split_dialogue_clauses_exact(text: str, max_beats: int = 4) -> List[str]:
    """
    セリフ文字列を元の文字を一切欠損させずに 1〜max_beats 個の自然な発話句へ分割する。
    `"".join(result) == text` が常に保証される。
    """
    raw = str(text or "")
    if len(raw.strip()) < 10:
        return [raw] if raw else []

    n = len(raw)
    closing_quotes = set("」』）)】〉》")

    def _visible_len(s: str) -> int:
        return len(re.sub(r"[\s「」『』（）()…・〜～—―─、。！？!?]", "", s))

    clauses: List[str] = []
    start = 0
    i = 0
    while i < n:
        ch = raw[i]
        # 1) 句点・感嘆符・疑問符での自然な区切り
        if ch in "。！？!?":
            j = i + 1
            while j < n and raw[j] in "。！？!?…・〜～ ":
                j += 1
            rem = raw[j:]
            if _visible_len(raw[start:j]) >= 3 and _visible_len(rem) >= 4 and not all(c in closing_quotes or c.isspace() for c in rem):
                clauses.append(raw[start:j])
                start = j
                i = j
                continue
        # 2) 三点リーダー連続 (……) やダッシュ (――) による感情の溜め・転換区切り
        if (ch in "…―─" and i + 1 < n and raw[i + 1] == ch) or (ch == "…" and re.match(r"…+(?:でも|だけど|けれど|ただ|もっとも|それに|ふふ|あはは)", raw[i:])):
            j = i + 2
            while j < n and raw[j] in "…―─ ":
                j += 1
            # 先頭直後の「……あら」は次句と結合し、句の途中の「……べ、別に」で区切る
            if _visible_len(raw[start:i]) >= 5 and _visible_len(raw[j:]) >= 4:
                clauses.append(raw[start:i])
                start = i
                i = j
                continue
        i += 1

    if start < n:
        clauses.append(raw[start:])

    # 文末記号が1つだけで長文の場合は読点「、」で最大3句に分割
    if len(clauses) <= 1 and _visible_len(raw) >= 16:
        clauses = []
        start = 0
        for idx_c, ch in enumerate(raw):
            if ch in "、，" and _visible_len(raw[start : idx_c + 1]) >= 7 and _visible_len(raw[idx_c + 1 :]) >= 7:
                clauses.append(raw[start : idx_c + 1])
                start = idx_c + 1
                if len(clauses) >= 2:
                    break
        if start < n:
            clauses.append(raw[start:])

    # 句が多すぎる場合は短い隣接句を結合して max_beats 以下に収める
    while len(clauses) > max_beats:
        shortest_i = min(range(len(clauses) - 1), key=lambda k: len(clauses[k]) + len(clauses[k + 1]))
        clauses[shortest_i] = clauses[shortest_i] + clauses[shortest_i + 1]
        del clauses[shortest_i + 1]

    return clauses if clauses else [raw]


def infer_clause_beat_expression(
    clause_text: str,
    beat_idx: int,
    total_beats: int,
    base_emotion: str = "normal",
    prefer_blush: bool = False,
    affection: int = 20,
    delta: int = 0,
) -> Dict[str, Any]:
    """単一発話句の語彙・記号・文脈から最適な『東方キャラ立絵スタジオ』表情パラメータと微細モーションを推論"""
    t = str(clause_text or "").strip()
    has_blush = bool(prefer_blush or base_emotion == "blush")

    # 1. ヤンデレ・狂気・闇
    if base_emotion == "yandere" or re.search(r"逃がさない|私だけ|一生閉じ込|壊し|絶対に離さ|他の女|他の子.*許さ", t):
        return {
            "clause_text": clause_text,
            "emotion": "yandere",
            "preset": "病み",
            "eyes": "見開き目(光無)",
            "mouth": "小口笑い",
            "talking_open_mouth": "小口開け",
            "brow": "困る",
            "manpu_effects": ["顔影", "青ざめ", "赤面"],
            "motion": "lean_in" if beat_idx > 0 else "none",
        }

    # 2. ツンデレ・照れ隠し・赤面動揺
    if re.search(r"べ、別に|ち、違|な、何よ|恥ずかし|照れ|赤く|ドキドキ|ばか|バカ|見ないで|近すぎ|意識し|顔が熱|う、うるさ|勘違い", t):
        is_tsun = bool(re.search(r"別に|何よ|ばか|バカ|見ないで|うるさ|勘違い", t))
        is_panic = bool(re.search(r"っ！|！？|ち、違|な、何", t))
        return {
            "clause_text": clause_text,
            "emotion": "blush",
            "preset": "照れ",
            "eyes": "ジト目" if is_tsun else ("見開き目" if is_panic else "普通目"),
            "mouth": "むっ" if is_tsun else ("あわわ" if is_panic else "口閉じ笑い"),
            "talking_open_mouth": "小口開け",
            "brow": "困る",
            "manpu_effects": ["赤面", "汗"] if is_panic else ["赤面", "照れ"],
            "motion": "sway_gentle" if beat_idx > 0 else "none",
        }

    # 3. 怒り・叱責・強い反発
    if re.search(r"いい加減に|失礼|勝手な|勝手に|許さない|帰れ|怒る|ムカ|ふざけ|邪魔|無礼|失敬|物騒|生意気|最低|黙れ|何言ってる|ちょ、ちょっと", t) or (
        base_emotion == "angry" and re.search(r"ちょっと|あんた|お前|どういう|ないんじゃ", t)
    ):
        return {
            "clause_text": clause_text,
            "emotion": "angry",
            "preset": "怒り",
            "eyes": "見開き目",
            "mouth": "むっ",
            "talking_open_mouth": "小口開け",
            "brow": "怒り",
            "manpu_effects": ["いらっ", "怒り"],
            "motion": "shake_angry" if beat_idx > 0 else "none",
        }

    # 4. 驚き・ハッとする気づき
    if re.search(r"えっ|わっ|きゃっ|おっと|あれ[、…ぇ！]|まさか|本当！？|本気！？|びっくり|見かけない|！？|\?!", t):
        is_happy_surprise = bool(re.search(r"わぁ|すご|綺麗|素敵|嬉し", t))
        eff = ["気づき", "うきうき"] if is_happy_surprise else ["気づき"]
        if has_blush and "赤面" not in eff:
            eff.append("赤面")
        return {
            "clause_text": clause_text,
            "emotion": "smile" if is_happy_surprise else "surprised",
            "preset": "微笑み" if is_happy_surprise else "驚き",
            "eyes": "見開き目",
            "mouth": "小口笑い" if is_happy_surprise else "小口開け",
            "talking_open_mouth": "大口開け" if not is_happy_surprise else "小口笑い",
            "brow": "驚く",
            "manpu_effects": eff,
            "motion": "surprised_jolt" if beat_idx > 0 else "none",
        }

    # 5. 泣き・悲しみ・傷つき
    if re.search(r"ひどい|悲しい|寂しい|泣き|涙|ぐすっ|辛い|見捨て|嫌われ", t):
        return {
            "clause_text": clause_text,
            "emotion": "sad",
            "preset": "泣き顔",
            "eyes": "目閉じ" if re.search(r"ぐすっ|涙|泣", t) else "ジト目",
            "mouth": "への字",
            "talking_open_mouth": "あわわ",
            "brow": "泣く",
            "manpu_effects": ["涙"],
            "motion": "tremble" if beat_idx > 0 else "none",
        }

    # 6. 呆れ・ジト目・警戒・ため息
    if re.search(r"はぁ…|やれやれ|まったく|呆れ|怪しい|警戒|寝転がって|何者|新手の妖怪|ジロジロ|趣味が悪|距離を置|困った|ため息", t):
        eff_j = ["汗"] if re.search(r"困|何者|警戒", t) else ["どんより"]
        if has_blush:
            eff_j = ["赤面"] + eff_j[:1]
        return {
            "clause_text": clause_text,
            "emotion": "troubled",
            "preset": "ジト目・呆れ",
            "eyes": "ジト目",
            "mouth": "口閉じ",
            "talking_open_mouth": "小口開け",
            "brow": "困る" if re.search(r"困|はぁ|何者", t) else "強気",
            "manpu_effects": eff_j,
            "motion": "head_tilt" if beat_idx > 0 else "none",
        }

    # 7. ドヤ顔・不敵・からかい・余裕
    if re.search(r"ふふん|当然|任せ|私にかかれ|おもちゃ|遊んで|覚悟|余裕|くっくっ|試して|退屈しない", t):
        eff_s = ["赤面"] if has_blush else []
        return {
            "clause_text": clause_text,
            "emotion": "smug",
            "preset": "ドヤ顔",
            "eyes": "ジト目" if re.search(r"ふふん|くっくっ|おもちゃ", t) else "普通目",
            "mouth": "口閉じ笑い",
            "talking_open_mouth": "小口笑い",
            "brow": "余裕",
            "manpu_effects": eff_s,
            "motion": "lean_in" if beat_idx > 0 else "none",
        }

    # 8. 満面の笑顔・大喜び vs 優しい微笑み・好意
    if re.search(r"あはは|大好き|愛して|最高よ|最高だ|大歓迎|幸せ|結婚", t) or (delta >= 20 and beat_idx == total_beats - 1):
        eff_big = (["赤面", "ハート"] if (has_blush or affection >= 70) else ["うきうき"])
        return {
            "clause_text": clause_text,
            "emotion": "smile",
            "preset": "笑顔",
            "eyes": "笑い目",
            "mouth": "小口笑い",
            "talking_open_mouth": "大口笑い",
            "brow": "笑う",
            "manpu_effects": eff_big,
            "motion": "double_bounce" if beat_idx > 0 else "none",
        }

    if re.search(r"ふふ|くすっ|ありがと|嬉しい|素敵|好き|楽しい|よろしく|一緒に|いいわよ|いいよ|歓迎|可愛い|綺麗|お茶|仲良く|安心", t):
        eff_sm = ["赤面"] if (has_blush or affection >= 60) else []
        if affection >= 78 and "ハート" not in eff_sm and re.search(r"好き|一緒|嬉し", t):
            eff_sm.append("ハート")
        return {
            "clause_text": clause_text,
            "emotion": "blush" if has_blush else "smile",
            "preset": "照れ" if has_blush else "微笑み",
            "eyes": "普通目",
            "mouth": "小口笑い",
            "talking_open_mouth": "口閉じ笑い",
            "brow": "笑う",
            "manpu_effects": eff_sm,
            "motion": "nod" if beat_idx > 0 else "none",
        }

    # 9. 疑問・問いかけ
    if re.search(r"[？?]\s*[」』）)]*$|かしら[？?]?|かな[？?]|かい[？?]|なの[？?]|ですか[？?]", t) or (not re.search(r"[！!]\s*[」』）)]*$", t) and re.search(r"教えて|聞かせて|どこから|誰", t)):
        eff_q = (["赤面", "？"] if has_blush else ["？"])
        return {
            "clause_text": clause_text,
            "emotion": "question",
            "preset": "疑問",
            "eyes": "普通目",
            "mouth": "小口開け",
            "talking_open_mouth": "口閉じ",
            "brow": "普通",
            "manpu_effects": eff_q,
            "motion": "head_tilt" if beat_idx > 0 else "none",
        }

    # 10. ベース感情フォールバック（複数句ある場合は句の位置に応じて自然な表情ニュアンス差を付与）
    if base_emotion == "smile":
        return {
            "clause_text": clause_text,
            "emotion": "smile",
            "preset": "微笑み",
            "eyes": "普通目",
            "mouth": "口閉じ笑い" if beat_idx % 2 == 0 else "小口笑い",
            "talking_open_mouth": "小口笑い",
            "brow": "笑う",
            "manpu_effects": ["赤面"] if has_blush else [],
            "motion": "nod" if beat_idx > 0 else "none",
        }
    if base_emotion == "blush" or has_blush:
        return {
            "clause_text": clause_text,
            "emotion": "blush",
            "preset": "照れ",
            "eyes": "普通目",
            "mouth": "口閉じ笑い" if beat_idx == total_beats - 1 else "小口開け",
            "talking_open_mouth": "小口笑い",
            "brow": "困る",
            "manpu_effects": ["赤面", "照れ"],
            "motion": "sway_gentle" if beat_idx > 0 else "none",
        }
    if base_emotion == "angry":
        return {
            "clause_text": clause_text,
            "emotion": "angry",
            "preset": "不機嫌" if beat_idx == 0 else "怒り",
            "eyes": "ジト目" if beat_idx == 0 else "見開き目",
            "mouth": "むっ",
            "talking_open_mouth": "小口開け",
            "brow": "怒り",
            "manpu_effects": ["いらっ"],
            "motion": "none",
        }

    return {
        "clause_text": clause_text,
        "emotion": "normal",
        "preset": "微笑み" if (beat_idx == total_beats - 1 and total_beats >= 2 and delta >= 0) else "通常",
        "eyes": "普通目",
        "mouth": "口閉じ笑い" if (beat_idx == total_beats - 1 and total_beats >= 2 and delta >= 0) else "小口開け",
        "talking_open_mouth": "小口開け",
        "brow": "笑う" if (beat_idx == total_beats - 1 and total_beats >= 2 and delta >= 0) else "普通",
        "manpu_effects": ["赤面"] if has_blush else [],
        "motion": "nod" if (beat_idx == total_beats - 1 and total_beats >= 2) else "none",
    }


def build_or_normalize_expression_timeline(
    dialogue: str,
    raw_timeline: Any,
    base_emotion: str = "normal",
    prefer_blush: bool = False,
    affection: int = 20,
    delta: int = 0,
) -> List[Dict[str, Any]]:
    clauses = split_dialogue_clauses_exact(dialogue, max_beats=4)
    if not clauses:
        return []

    raw_list = [x for x in raw_timeline if isinstance(x, dict)] if isinstance(raw_timeline, list) else []
    beats: List[Dict[str, Any]] = []

    if len(raw_list) >= 2 and len(raw_list) == len(clauses):
        for idx, (cl, r_item) in enumerate(zip(clauses, raw_list)):
            inferred = infer_clause_beat_expression(cl, idx, len(clauses), base_emotion, prefer_blush, affection, delta)
            manpu = [str(m).strip() for m in (r_item.get("manpu_effects") if isinstance(r_item.get("manpu_effects"), list) else inferred["manpu_effects"]) if str(m).strip()][:4]
            if prefer_blush and not any(k in "".join(manpu) for k in ("赤面", "照")) and inferred["emotion"] not in ("angry", "sad"):
                manpu.append("赤面")
            beats.append({
                "clause_text": cl,
                "emotion": str(r_item.get("emotion") or inferred["emotion"]).strip(),
                "preset": str(r_item.get("preset") or inferred["preset"]).strip(),
                "eyes": str(r_item.get("eyes") or inferred["eyes"]).strip(),
                "mouth": str(r_item.get("mouth") or inferred["mouth"]).strip(),
                "talking_open_mouth": str(r_item.get("talking_open_mouth") or inferred["talking_open_mouth"]).strip(),
                "brow": str(r_item.get("brow") or inferred["brow"]).strip(),
                "manpu_effects": manpu,
                "motion": str(r_item.get("motion") or inferred["motion"]).strip(),
            })
    else:
        for idx, cl in enumerate(clauses):
            beats.append(infer_clause_beat_expression(cl, idx, len(clauses), base_emotion, prefer_blush, affection, delta))
        # AIが単一また異数の expression_timeline を返していた場合は先頭・末尾の意図も尊重してブレンド
        if len(raw_list) >= 2 and len(beats) >= 2:
            for target_b, src_r in ((beats[0], raw_list[0]), (beats[-1], raw_list[-1])):
                if src_r.get("eyes"):
                    target_b["eyes"] = str(src_r["eyes"]).strip()
                if src_r.get("mouth"):
                    target_b["mouth"] = str(src_r["mouth"]).strip()
                if src_r.get("brow"):
                    target_b["brow"] = str(src_r["brow"]).strip()
                if src_r.get("preset"):
                    target_b["preset"] = str(src_r["preset"]).strip()
                if isinstance(src_r.get("manpu_effects"), list):
                    target_b["manpu_effects"] = [str(x).strip() for x in src_r["manpu_effects"] if str(x).strip()][:4]

    # 隣接ビートが完全に同一表情になってしまった場合、会話の自然な抑揚として微細な表情変化を付与
    for i in range(1, len(beats)):
        prev_b = beats[i - 1]
        cur_b = beats[i]
        if (
            cur_b["eyes"] == prev_b["eyes"]
            and cur_b["mouth"] == prev_b["mouth"]
            and cur_b["brow"] == prev_b["brow"]
            and cur_b["manpu_effects"] == prev_b["manpu_effects"]
        ):
            if cur_b["emotion"] in ("normal", "question"):
                cur_b["preset"] = "微笑み" if delta >= 0 else "ジト目・呆れ"
                cur_b["mouth"] = "口閉じ笑い" if delta >= 0 else "口閉じ"
                cur_b["brow"] = "笑う" if delta >= 0 else "困る"
            elif cur_b["emotion"] in ("smile", "blush"):
                cur_b["mouth"] = "口閉じ笑い" if prev_b["mouth"] != "口閉じ笑い" else "小口笑い"
                if i == len(beats) - 1 and affection >= 55 and "赤面" not in cur_b["manpu_effects"]:
                    cur_b["manpu_effects"] = list(cur_b["manpu_effects"]) + ["赤面"]
            elif cur_b["emotion"] == "angry":
                cur_b["eyes"] = "ジト目" if prev_b["eyes"] != "ジト目" else "見開き目"

    return beats


def _measure_wav_duration_ms(wav_bytes: bytes) -> int:
    if not wav_bytes or len(wav_bytes) <= 44 or wav_bytes[:4] != b"RIFF" or wav_bytes[8:12] != b"WAVE":
        return 0
    try:
        nch, sr, sw = 1, 44100, 2
        pos, total = 12, len(wav_bytes)
        while pos + 8 <= total:
            cid = wav_bytes[pos : pos + 4]
            csize = struct.unpack_from("<I", wav_bytes, pos + 4)[0]
            d0 = pos + 8
            if cid == b"fmt " and d0 + 16 <= total:
                _, ch_v, sr_v, _, _, bits_v = struct.unpack_from("<HHIIHH", wav_bytes, d0)
                if ch_v >= 1:
                    nch = ch_v
                if sr_v >= 4000:
                    sr = sr_v
                if bits_v in (8, 16, 24, 32):
                    sw = bits_v // 8
            elif cid == b"data":
                data_len = min(csize, total - d0)
                return int(round((data_len / max(1, sr * nch * sw)) * 1000.0))
            pos = d0 + csize + (csize & 1)
    except Exception:
        pass
    return 0


def _normalize_wav_bytes(wav_bytes: bytes) -> bytes:
    if not wav_bytes or len(wav_bytes) <= 44 or wav_bytes[:4] != b"RIFF" or wav_bytes[8:12] != b"WAVE":
        return wav_bytes
    try:
        nch, sr, sw = 1, 44100, 2
        pos, total = 12, len(wav_bytes)
        while pos + 8 <= total:
            cid = wav_bytes[pos : pos + 4]
            csize = struct.unpack_from("<I", wav_bytes, pos + 4)[0]
            d0 = pos + 8
            if cid == b"fmt " and d0 + 16 <= total:
                _, ch_v, sr_v, _, _, bits_v = struct.unpack_from("<HHIIHH", wav_bytes, d0)
                if ch_v >= 1:
                    nch = ch_v
                if sr_v >= 4000:
                    sr = sr_v
                if bits_v in (8, 16, 24, 32):
                    sw = bits_v // 8
            elif cid == b"data":
                end_p = total if csize >= (total - d0) else (d0 + csize)
                raw = wav_bytes[d0:end_p]
                fb = max(1, nch * sw)
                buf = io.BytesIO()
                with wave.open(buf, "wb") as wf:
                    wf.setnchannels(nch)
                    wf.setsampwidth(sw)
                    wf.setframerate(sr)
                    wf.writeframes(raw[: (len(raw) // fb) * fb])
                return buf.getvalue()
            pos = d0 + csize + (csize & 1)
    except Exception:
        pass
    return wav_bytes


def _resolve_char_voice_defaults(char_obj: Dict[str, Any]) -> Tuple[str, int, int, int]:
    voice_id = str(char_obj.get("aq1_voice") or "")
    base_spd = int(char_obj.get("aq1_spd") or 0)
    base_fsc = int(char_obj.get("aq1_fsc") or 0)
    base_vol = int(char_obj.get("aq1_vol") or 0)
    if voice_id and base_spd and base_fsc:
        return voice_id, base_spd, base_fsc, (base_vol or 100)
    try:
        from presets_catalog import CHARACTER_PRESETS  # type: ignore
        cid = str(char_obj.get("char_id") or "")
        cnm = str(char_obj.get("name") or "")
        for pr in CHARACTER_PRESETS:
            if (cid and pr.get("char_id") == cid) or (cnm and pr.get("name") == cnm):
                aq1s = [v for v in pr.get("variants", []) if v.get("engine") == "AquesTalk1"]
                if aq1s:
                    v0 = aq1s[0]
                    return str(v0.get("voice", "f1")), int(v0.get("spd", 100)), int(v0.get("fsc", 100)), int(v0.get("vol", 100))
    except Exception:
        pass
    return (voice_id or "f1"), (base_spd or 100), (base_fsc or 100), (base_vol or 100)


_ST_NON_SPOKEN_RE = re.compile(
    r'[\s\u3000「」『』（）()【】\[\]<>〈〉《》"\'、。,.!！?？…‥・―—\-〜～♥♡♪♫★☆]+'
)
_ST_SMALL_KANA = frozenset("ぁぃぅぇぉゃゅょゎ")


def _st_kata_to_hira(text: str) -> str:
    s = unicodedata.normalize("NFKC", text or "")
    return "".join(chr(ord(c) - 0x60) if 0x30A1 <= ord(c) <= 0x30F6 else c for c in s)


def _st_norm_plain_map(text: str) -> Tuple[str, List[int]]:
    s = text or ""
    chars, idx_map = [], []
    for idx, ch in enumerate(s):
        nch = unicodedata.normalize("NFKC", ch)
        if _ST_NON_SPOKEN_RE.match(ch) or _ST_NON_SPOKEN_RE.match(nch):
            continue
        for c2 in nch:
            if not _ST_NON_SPOKEN_RE.match(c2):
                chars.append(c2)
                idx_map.append(idx)
    return "".join(chars), idx_map


def _st_norm_koe_map(koe: str) -> Tuple[str, List[int]]:
    chars, idx_map = [], []
    for idx, ch in enumerate(koe or ""):
        if ("あ" <= ch <= "ん") or ch == "ー":
            chars.append(ch)
            idx_map.append(idx)
    return "".join(chars), idx_map


def _st_apply_player_kana(text: str, player_name: str = "", player_kana: str = "") -> str:
    if not text or not player_name or not player_kana:
        return text
    hk = _st_kata_to_hira(player_kana).strip()
    return text.replace(player_name, hk) if hk else text


def _st_extract_uncovered_plain_tail(full_plain: str, covered_plain: str) -> Tuple[str, bool]:
    full_norm, full_map = _st_norm_plain_map(full_plain)
    cov_norm, _ = _st_norm_plain_map(covered_plain)
    if not full_norm:
        return "", False
    if not cov_norm:
        return "", True
    tail_n = min(6, len(full_norm), len(cov_norm))
    if tail_n >= 2 and full_norm[-tail_n:] == cov_norm[-tail_n:]:
        return "", False
    if len(cov_norm) >= len(full_norm) - 2 and len(full_norm) >= 3 and full_norm[-3:] == cov_norm[-3:]:
        return "", False

    best_end_idx = -1
    max_probe = min(18, len(cov_norm))
    min_probe = 3 if len(cov_norm) >= 3 else len(cov_norm)
    for probe_len in range(max_probe, min_probe - 1, -1):
        suffix = cov_norm[-probe_len:]
        positions = []
        start = 0
        while True:
            pos = full_norm.find(suffix, start)
            if pos < 0:
                break
            positions.append(pos + probe_len)
            start = pos + 1
        if positions:
            best_end_idx = min(positions, key=lambda ep: abs(ep - len(cov_norm)))
            break
    if best_end_idx >= 0:
        if best_end_idx >= len(full_norm) - 1:
            return "", False
        missing = (full_plain or "")[full_map[best_end_idx]:].strip()
        return (missing, False) if _st_norm_plain_map(missing)[0] else ("", False)
    if len(cov_norm) < int(len(full_norm) * 0.78) and (len(full_norm) - len(cov_norm)) >= 10:
        return "", True
    return "", False


def _st_extract_uncovered_koe_tail(full_koe: str, last_seg_koe: str) -> str:
    full_pure, full_map = _st_norm_koe_map(full_koe)
    last_pure, _ = _st_norm_koe_map(last_seg_koe)
    if not full_pure or not last_pure:
        return ""
    for probe_len in range(min(16, len(last_pure)), (4 if len(last_pure) >= 4 else len(last_pure)) - 1, -1):
        pos = full_pure.rfind(last_pure[-probe_len:])
        if pos >= 0:
            end_p = pos + probe_len
            if len(full_pure) - end_p >= 3:
                return (full_koe or "")[full_map[end_p]:].lstrip("、。？/' ;+")
            return ""
    return ""


def _st_split_long_koe(koe: str, max_chunk_chars: int = 150) -> List[Tuple[str, int]]:
    s = (koe or "").strip()
    if not s:
        return []
    runs = re.split(r"[。？、]", s)
    if len(s) <= max_chunk_chars and max((len(r) for r in runs), default=0) <= max_chunk_chars:
        return [(s, 0)]
    raw_units: List[Tuple[str, int]] = []
    buf: List[str] = []
    for ch in s:
        buf.append(ch)
        if ch in ("。", "？"):
            piece = "".join(buf).strip()
            if piece:
                raw_units.append((piece, 110))
            buf = []
    if buf:
        piece = "".join(buf).strip()
        if piece:
            raw_units.append((piece, 0))
    fine_units: List[Tuple[str, int]] = []
    for unit_text, unit_pause in raw_units:
        if len(unit_text) <= max_chunk_chars:
            fine_units.append((unit_text, unit_pause))
            continue
        cur = ""
        for part in re.split(r"(、|/)", unit_text):
            if not part:
                continue
            if part in ("、", "/"):
                cur += part
                if len(cur) >= int(max_chunk_chars * 0.65):
                    fine_units.append((cur.strip("/"), 55 if part == "、" else 15))
                    cur = ""
                continue
            if cur and len(cur) + len(part) > max_chunk_chars:
                fine_units.append((cur.strip("/"), 30))
                cur = part
            else:
                cur += part
            while len(cur) > max_chunk_chars:
                cut = max_chunk_chars
                while cut > 20 and (cur[cut] in ("'", "ー", "/", "っ") or cur[cut] in _ST_SMALL_KANA):
                    cut -= 1
                fine_units.append((cur[:cut].strip("/'"), 10))
                cur = cur[cut:].lstrip("/'")
        if cur.strip("/'"):
            fine_units.append((cur.strip("/'"), unit_pause))
    merged: List[Tuple[str, int]] = []
    for chunk_txt, pause_ms in fine_units:
        if not any("あ" <= c <= "ん" for c in chunk_txt):
            continue
        if merged and len(merged[-1][0]) + len(chunk_txt) <= max_chunk_chars:
            prev_txt, _ = merged[-1]
            sep = "" if (prev_txt.endswith(("。", "？", "、", "/")) or chunk_txt.startswith(("。", "？", "、", "/"))) else "、"
            merged[-1] = (prev_txt + sep + chunk_txt, pause_ms)
        else:
            merged.append((chunk_txt, pause_ms))
    return merged or [(s, 0)]


def _try_local_serif_maker_synth(
    char_obj: Dict[str, Any],
    koe: str,
    dialogue: str,
    voice_dir: Optional[Dict[str, Any]] = None,
    player_name: str = "",
    player_kana: str = "",
) -> Tuple[str, str]:
    """同PCまたはLAN上の『キャラセリフメーカー』と連携してオンメモリ合成を実行"""
    vd = voice_dir if isinstance(voice_dir, dict) else {}
    voice_id, base_spd, base_fsc, base_vol = _resolve_char_voice_defaults(char_obj)
    eff = str(vd.get("effect") or "none")
    csm_eff = eff if eff in ("none", "echo_light", "echo_deep", "cave", "radio") else "none"
    min_end_pause = 420 if eff in ("echo_light", "echo_deep", "cave", "whisper_close", "tremolo_shy") else 240
    final_pause_end = max(min_end_pause, int(vd.get("pause_end_ms", 240) or 220))

    if os.path.isdir(_LOCAL_SERIF_MAKER_DIR):
        try:
            import aquestalk_engine as csm  # type: ignore

            def _synth_koe_chunked(k_str: str, spd_v: int, fsc_v: int, vol_v: int, boyomi_v: bool, resample_v: str, p_top: int, p_end: int, eff_v: str) -> Tuple[bytes, str]:
                chunks = _st_split_long_koe(k_str, max_chunk_chars=150)
                if len(chunks) >= 2:
                    c_wavs = []
                    u_m = "linux_native_so"
                    for ci, (ck, cp) in enumerate(chunks):
                        cw, u_m = csm.synthesize_speech({
                            "text": ck,
                            "is_koe": True,
                            "engine": "AquesTalk1",
                            "voice": voice_id,
                            "spd": spd_v,
                            "fsc": fsc_v,
                            "vol": vol_v,
                            "boyomi": boyomi_v,
                            "resample_mode": resample_v,
                            "target_sr": 44100,
                            "pause_top_ms": p_top if ci == 0 else 0,
                            "pause_end_ms": p_end if ci == len(chunks) - 1 else 0,
                            "effect": "none",
                            "save_to_export": False,
                        })
                        c_wavs.append((cw, cp if ci < len(chunks) - 1 else 0))
                    jw = csm.concat_wavs(c_wavs, target_sr=44100, trailing_last=False)
                    if eff_v != "none":
                        jw = csm.postprocess_wav(jw, {"pause_top_ms": 0, "pause_end_ms": 0, "resample_mode": "raw", "target_sr": 44100, "effect": eff_v})
                    return jw, u_m
                return csm.synthesize_speech({
                    "text": k_str,
                    "is_koe": True,
                    "engine": "AquesTalk1",
                    "voice": voice_id,
                    "spd": spd_v,
                    "fsc": fsc_v,
                    "vol": vol_v,
                    "boyomi": boyomi_v,
                    "resample_mode": resample_v,
                    "target_sr": 44100,
                    "pause_top_ms": p_top,
                    "pause_end_ms": p_end,
                    "effect": eff_v,
                    "save_to_export": False,
                })

            raw_segs = vd.get("segments") if isinstance(vd.get("segments"), list) else []
            valid_segs: List[Tuple[Dict[str, Any], str]] = []
            for s in raw_segs[:16]:
                if not isinstance(s, dict):
                    continue
                ptxt = str(s.get("plain_text") or s.get("text") or "").strip()
                ktxt = str(s.get("koe") or "").strip()
                if not ktxt and not ptxt:
                    continue
                ptxt_kana = _st_apply_player_kana(ptxt, player_name, player_kana)
                sk = csm.sanitize_aquestalk1_koe(ktxt or ptxt_kana, boyomi=bool(s.get("boyomi", False)))
                if sk == "あー" and ptxt_kana:
                    sk = csm._fallback_kana_koe_without_k2k(ptxt_kana, boyomi=bool(s.get("boyomi", False)))
                if sk and sk != "あー":
                    valid_segs.append((dict(s), sk))

            should_fallback_single = False
            if valid_segs and dialogue and dialogue.strip():
                covered_plain = "".join(str(sg.get("plain_text") or sg.get("text") or "") for sg, _ in valid_segs)
                if covered_plain.strip():
                    missing_tail, severe_mismatch = _st_extract_uncovered_plain_tail(dialogue, covered_plain)
                    if severe_mismatch:
                        should_fallback_single = True
                    elif missing_tail:
                        last_sg, last_sk = valid_segs[-1]
                        tail_from_koe = _st_extract_uncovered_koe_tail(koe or "", last_sk)
                        miss_kana = _st_apply_player_kana(missing_tail, player_name, player_kana)
                        fb_tail = csm._fallback_kana_koe_without_k2k(miss_kana, boyomi=bool(last_sg.get("boyomi", False)))
                        chosen_tail = fb_tail
                        if tail_from_koe:
                            cand_t = csm.sanitize_aquestalk1_koe(tail_from_koe, boyomi=bool(last_sg.get("boyomi", False)))
                            if cand_t and cand_t != "あー" and len(_st_norm_koe_map(cand_t)[0]) >= max(2, int(len(_st_norm_koe_map(fb_tail)[0]) * 0.72)):
                                chosen_tail = cand_t
                        if chosen_tail and chosen_tail != "あー":
                            tail_sg = dict(last_sg)
                            tail_sg["plain_text"] = missing_tail
                            tail_sg["koe"] = chosen_tail
                            valid_segs.append((tail_sg, chosen_tail))

            if len(valid_segs) >= 2 and not should_fallback_single:
                wav_parts = []
                used_m = "standalone_multi"
                for idx, (sg, sk) in enumerate(valid_segs):
                    spd_d = int(sg["spd_delta"]) if "spd_delta" in sg and sg["spd_delta"] is not None else (int(sg["spd"]) - base_spd if "spd" in sg and sg["spd"] is not None else int(vd.get("spd_delta", 0) or 0))
                    fsc_d = int(sg["fsc_delta"]) if "fsc_delta" in sg and sg["fsc_delta"] is not None else (int(sg["fsc"]) - base_fsc if "fsc" in sg and sg["fsc"] is not None else int(vd.get("fsc_delta", 0) or 0))
                    vol_d = int(sg["vol_delta"]) if "vol_delta" in sg and sg["vol_delta"] is not None else (int(sg["vol"]) - base_vol if "vol" in sg and sg["vol"] is not None else int(vd.get("vol_delta", 0) or 0))
                    pause_af = sg.get("after_pause_ms") if sg.get("after_pause_ms") is not None else sg.get("pause_after_ms", 260)
                    wb, um = _synth_koe_chunked(
                        sk,
                        max(55, min(250, base_spd + spd_d)),
                        max(60, min(190, base_fsc + fsc_d)),
                        max(30, min(220, base_vol + vol_d)),
                        bool(sg.get("boyomi", False)),
                        "cubic",
                        int(vd.get("pause_top_ms", 40) or 40) if idx == 0 else 0,
                        final_pause_end if idx == len(valid_segs) - 1 else 10,
                        "none",
                    )
                    used_m = um
                    wav_parts.append((wb, max(60, min(1200, int(pause_af or 260)))))
                seg_timings = []
                cur_ms = 0
                for idx_t, ((wb_t, ap_t), (sg_t, _)) in enumerate(zip(wav_parts, valid_segs)):
                    dur_ms = _measure_wav_duration_ms(wb_t)
                    seg_timings.append({
                        "index": idx_t,
                        "start_ms": cur_ms,
                        "end_ms": cur_ms + dur_ms,
                        "plain_text": str(sg_t.get("plain_text") or sg_t.get("text") or "")[:240],
                    })
                    cur_ms += dur_ms + (ap_t if idx_t < len(wav_parts) - 1 else 0)
                if isinstance(voice_dir, dict):
                    voice_dir["segment_timings"] = seg_timings
                    voice_dir["segments"] = [sg for sg, _ in valid_segs]

                joined = csm.concat_wavs(wav_parts, target_sr=44100, trailing_last=False)
                if csm_eff != "none":
                    joined = csm.postprocess_wav(joined, {"pause_top_ms": 0, "pause_end_ms": 0, "resample_mode": "raw", "target_sr": 44100, "effect": csm_eff})
                joined = _normalize_wav_bytes(joined)
                return base64.b64encode(joined).decode("ascii"), f"chara_serif_maker:{used_m}+multi({len(wav_parts)})"

            dlg_kana_src = _st_apply_player_kana(dialogue.strip(), player_name, player_kana)
            src_text = koe.strip() if (koe and koe.strip()) else dlg_kana_src
            clean_k = csm.sanitize_aquestalk1_koe(src_text, boyomi=bool(vd.get("boyomi", False)))
            if clean_k == "あー" and dlg_kana_src:
                clean_k = csm._fallback_kana_koe_without_k2k(dlg_kana_src, boyomi=bool(vd.get("boyomi", False)))
            elif dlg_kana_src:
                plain_k = csm._fallback_kana_koe_without_k2k(dlg_kana_src, boyomi=bool(vd.get("boyomi", False)))
                kp = _st_norm_koe_map(clean_k)[0]
                pp, pm = _st_norm_koe_map(plain_k)
                if pp and len(kp) < int(len(pp) * 0.72) and (len(pp) - len(kp)) >= 12:
                    appended = False
                    for pl in range(min(14, len(kp)), 3, -1):
                        pos = pp.rfind(kp[-pl:])
                        if pos >= 0 and len(pp) - (pos + pl) >= 4:
                            tk = plain_k[pm[pos + pl]:].lstrip("、。？/' ;+")
                            if tk:
                                clean_k = csm.sanitize_aquestalk1_koe(f"{clean_k}、{tk}", boyomi=bool(vd.get("boyomi", False)))
                                appended = True
                            break
                    if not appended:
                        clean_k = plain_k
            wb, um = _synth_koe_chunked(
                clean_k,
                max(55, min(250, base_spd + int(vd.get("spd_delta", 0) or 0))),
                max(60, min(190, base_fsc + int(vd.get("fsc_delta", 0) or 0))),
                max(30, min(220, base_vol + int(vd.get("vol_delta", 0) or 0))),
                bool(vd.get("boyomi", False)),
                "sinc",
                int(vd.get("pause_top_ms", 30) or 30),
                final_pause_end,
                csm_eff,
            )
            wb = _normalize_wav_bytes(wb)
            return base64.b64encode(wb).decode("ascii"), f"chara_serif_maker:{um}"
        except Exception:
            pass

    # 直接HTTPフォールバック (debian.local:8090 / 127.0.0.1:8090)
    for host_u in ("http://127.0.0.1:8090", "http://debian.local:8090"):
        st, rdata = _http_post_json(
            f"{host_u}/api/synthesize",
            {
                "text": dialogue or koe,
                "is_koe": bool(koe and not dialogue),
                "engine": "AquesTalk1",
                "voice": voice_id,
                "spd": max(55, min(250, base_spd + int(vd.get("spd_delta", 0) or 0))),
                "fsc": max(60, min(190, base_fsc + int(vd.get("fsc_delta", 0) or 0))),
                "vol": max(30, min(220, base_vol + int(vd.get("vol_delta", 0) or 0))),
                "target_sr": 44100,
                "resample_mode": "sinc",
                "pause_end_ms": final_pause_end,
                "save_to_export": False,
            },
            timeout=12.0,
        )
        if st == 200 and rdata.get("ok") and rdata.get("audio_base64"):
            wb = _normalize_wav_bytes(base64.b64decode(rdata["audio_base64"]))
            return base64.b64encode(wb).decode("ascii"), f"chara_serif_maker_http:{rdata.get('used_mode', 'api')}"
    return "", ""


def standalone_synthesize_voice(body: Dict[str, Any]) -> Dict[str, Any]:
    ch = find_char_in_catalog(str(body.get("char_id") or "reimu"))
    vdir = body.get("voice_maker_direction") if isinstance(body.get("voice_maker_direction"), dict) else {}
    wav_b64, v_mode = _try_local_serif_maker_synth(
        ch,
        str(body.get("aquestalk_koe") or ""),
        str(body.get("dialogue") or ""),
        vdir,
        player_name=str(body.get("player_name") or ""),
        player_kana=str(body.get("player_kana") or ""),
    )
    return {
        "ok": bool(wav_b64),
        "audio_wav_base64": wav_b64,
        "voice_engine_mode": v_mode,
        "segment_timings": vdir.get("segment_timings", []),
    }


# ==================== 1. 未配置環境でも即遊べるオリジナルSVGスターター立ち絵・背景生成 ====================

def _char_theme_colors(char_name: str) -> Tuple[str, str, str]:
    nm = char_name or ""
    if "霊夢" in nm:
        return ("#dc2626", "#fef2f2", "#312e81")
    if "魔理沙" in nm:
        return ("#1e293b", "#facc15", "#fef08a")
    if "フラン" in nm:
        return ("#be123c", "#fde047", "#fda4af")
    if "レミリア" in nm:
        return ("#fb7185", "#93c5fd", "#fda4af")
    if "咲夜" in nm:
        return ("#1d4ed8", "#e2e8f0", "#cbd5e1")
    if "妖夢" in nm:
        return ("#059669", "#f1f5f9", "#e2e8f0")
    if "早苗" in nm:
        return ("#16a34a", "#dcfce7", "#4ade80")
    if "こいし" in nm:
        return ("#0d9488", "#fde047", "#6ee7b7")
    if "さとり" in nm:
        return ("#db2777", "#93c5fd", "#f9a8d4")
    if "チルノ" in nm:
        return ("#0284c7", "#bae6fd", "#38bdf8")
    h = sum(ord(c) for c in nm) % 360
    return (f"hsl({h}, 68%, 48%)", f"hsl({(h+45)%360}, 82%, 88%)", f"hsl({(h+15)%360}, 60%, 35%)")


def generate_starter_portrait_svg(char_name: str, emotion: str = "normal", blush: bool = False, blink: bool = False, sway: bool = False) -> bytes:
    primary, accent, hair = _char_theme_colors(char_name)
    safe_name = html.escape((char_name or "ヒロイン")[:14])
    emo = (emotion or "normal").lower()
    closed_lids = '<path d="M212 249 Q226 259 240 249" stroke="#1e1b4b" stroke-width="4.6" fill="none" stroke-linecap="round"/><path d="M280 249 Q294 259 308 249" stroke="#1e1b4b" stroke-width="4.6" fill="none" stroke-linecap="round"/>'

    if emo == "wink" and not blink:
        eyes = (
            '<ellipse cx="226" cy="248" rx="10" ry="12" fill="#1e1b4b"/>'
            '<circle cx="223" cy="243" r="3.8" fill="#fff"/>'
            '<circle cx="229" cy="252" r="1.8" fill="#fff" opacity="0.85"/>'
            '<path d="M278 248 Q294 234 310 248" stroke="#1e1b4b" stroke-width="5" fill="none" stroke-linecap="round"/>'
            '<path d="M312 244 L318 240 M314 250 L320 249" stroke="#1e1b4b" stroke-width="2.2" stroke-linecap="round"/>'
            '<path d="M324 226 L328 218 L332 226 L340 230 L332 234 L328 242 L324 234 L316 230 Z" fill="#fde047" opacity="0.9"/>'
        )
        mouth = '<path d="M246 289 Q260 303 274 289" stroke="#be123c" stroke-width="4" fill="#fb7185" stroke-linecap="round"/>'
    elif emo == "smile":
        eyes = '<path d="M212 248 Q226 234 240 248" stroke="#1e1b4b" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M280 248 Q294 234 308 248" stroke="#1e1b4b" stroke-width="5" fill="none" stroke-linecap="round"/>'
        mouth = '<path d="M246 288 Q260 304 274 288" stroke="#be123c" stroke-width="4" fill="#fb7185" stroke-linecap="round"/>'
    elif emo == "blush":
        eyes = closed_lids if blink else '<ellipse cx="226" cy="248" rx="10" ry="12" fill="#1e1b4b"/><ellipse cx="294" cy="248" rx="10" ry="12" fill="#1e1b4b"/><circle cx="223" cy="243" r="3.8" fill="#fff"/><circle cx="291" cy="243" r="3.8" fill="#fff"/>'
        mouth = '<path d="M248 289 Q260 299 272 289" stroke="#be123c" stroke-width="3.8" fill="none" stroke-linecap="round"/>'
    elif emo == "angry":
        brows = '<path d="M208 228 L242 238 M312 228 L278 238" stroke="#1e1b4b" stroke-width="4.5" stroke-linecap="round"/>'
        eyes = (closed_lids + brows) if blink else ('<circle cx="226" cy="248" r="10" fill="#1e1b4b"/><circle cx="294" cy="248" r="10" fill="#1e1b4b"/>' + brows)
        mouth = '<path d="M248 295 Q260 284 272 295" stroke="#9f1239" stroke-width="4" fill="none" stroke-linecap="round"/>'
    elif emo == "surprised":
        eyes = closed_lids if blink else '<ellipse cx="226" cy="248" rx="11" ry="14" fill="#1e1b4b"/><ellipse cx="294" cy="248" rx="11" ry="14" fill="#1e1b4b"/><circle cx="222" cy="243" r="4" fill="#fff"/><circle cx="290" cy="243" r="4" fill="#fff"/>'
        mouth = '<ellipse cx="260" cy="293" rx="9" ry="11" fill="#fb7185" stroke="#9f1239" stroke-width="3"/>'
    elif emo in ("sad", "troubled"):
        brows = '<path d="M208 238 L240 230 M312 238 L280 230" stroke="#1e1b4b" stroke-width="4" stroke-linecap="round"/>'
        eyes = (closed_lids + brows) if blink else ('<circle cx="226" cy="250" r="10" fill="#1e1b4b"/><circle cx="294" cy="250" r="10" fill="#1e1b4b"/>' + brows)
        mouth = '<path d="M249 294 Q260 288 271 294" stroke="#9f1239" stroke-width="3.5" fill="none" stroke-linecap="round"/>'
    elif emo == "blink" or blink:
        eyes = closed_lids
        mouth = '<path d="M250 290 Q260 297 270 290" stroke="#9f1239" stroke-width="3.5" fill="none" stroke-linecap="round"/>'
    else:
        eyes = '<ellipse cx="226" cy="248" rx="10" ry="12" fill="#1e1b4b"/><ellipse cx="294" cy="248" rx="10" ry="12" fill="#1e1b4b"/><circle cx="223" cy="243" r="3.8" fill="#fff"/><circle cx="291" cy="243" r="3.8" fill="#fff"/>'
        mouth = '<path d="M250 290 Q260 297 270 290" stroke="#9f1239" stroke-width="3.5" fill="none" stroke-linecap="round"/>'

    blush_svg = ""
    if blush or emo == "blush":
        blush_svg = '<ellipse cx="204" cy="268" rx="16" ry="8" fill="#fb7185" opacity="0.52"/><ellipse cx="316" cy="268" rx="16" ry="8" fill="#fb7185" opacity="0.52"/>'

    sway_style = ""
    if sway:
        sway_style = """
  <style>
    .starter-hair-back { transform-origin: 260px 180px; animation: svgHairBackSway 4.2s ease-in-out 3; }
    .starter-hair-front { transform-origin: 260px 140px; animation: svgHairFrontSway 4.2s ease-in-out 3; }
    .starter-ribbon { transform-origin: 260px 135px; animation: svgRibbonSway 4.2s ease-in-out 3; }
    @keyframes svgHairBackSway {
      0%, 100% { transform: rotate(0deg) skewX(0deg); }
      25% { transform: rotate(-1.3deg) skewX(-0.9deg); }
      50% { transform: rotate(0.2deg) skewX(0.3deg); }
      75% { transform: rotate(1.3deg) skewX(0.9deg); }
    }
    @keyframes svgHairFrontSway {
      0%, 100% { transform: rotate(0deg) translateX(0px); }
      25% { transform: rotate(-0.8deg) translateX(-1.5px); }
      50% { transform: rotate(0.15deg) translateX(0.5px); }
      75% { transform: rotate(0.8deg) translateX(1.5px); }
    }
    @keyframes svgRibbonSway {
      0%, 100% { transform: rotate(0deg); }
      30% { transform: rotate(-1.8deg); }
      75% { transform: rotate(1.8deg); }
    }
  </style>"""

    svg = f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 520 900" width="520" height="900">
  <defs>
    <linearGradient id="dressG" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="{primary}"/>
      <stop offset="100%" stop-color="#1e1b4b"/>
    </linearGradient>
  </defs>{sway_style}
  <g class="starter-ribbon">
    <path d="M180 128 L122 86 L146 168 Z" fill="{primary}" stroke="#0f172a" stroke-width="4"/>
    <path d="M340 128 L398 86 L374 168 Z" fill="{primary}" stroke="#0f172a" stroke-width="4"/>
  </g>
  <g class="starter-hair-back">
    <path d="M168 180 Q138 380 156 560 Q260 600 364 560 Q382 380 352 180 Z" fill="{hair}" stroke="#0f172a" stroke-width="4"/>
  </g>
  <path d="M206 334 L314 334 L388 740 Q260 778 132 740 Z" fill="url(#dressG)" stroke="#0f172a" stroke-width="4.5"/>
  <path d="M214 336 L306 336 L332 520 L188 520 Z" fill="{accent}" opacity="0.92" stroke="#0f172a" stroke-width="3.5"/>
  <polygon points="260,362 224,344 232,386" fill="{primary}" stroke="#0f172a" stroke-width="3"/>
  <polygon points="260,362 296,344 288,386" fill="{primary}" stroke="#0f172a" stroke-width="3"/>
  <circle cx="260" cy="362" r="10" fill="#fde047" stroke="#0f172a" stroke-width="3"/>
  <rect x="242" y="302" width="36" height="40" rx="12" fill="#ffe4d6"/>
  <path d="M184 214 Q184 316 260 318 Q336 316 336 214 Q336 142 260 142 Q184 142 184 214 Z" fill="#ffe4d6" stroke="#0f172a" stroke-width="4"/>
  <g class="starter-hair-front">
    <path d="M174 226 Q182 126 260 126 Q338 126 346 226 Q318 178 294 212 Q266 168 238 212 Q208 176 174 226 Z" fill="{hair}" stroke="#0f172a" stroke-width="4"/>
  </g>
  {blush_svg}
  {eyes}
  {mouth}
  <rect x="150" y="790" width="220" height="42" rx="21" fill="rgba(15,23,42,0.78)" stroke="{accent}" stroke-width="2"/>
  <text x="260" y="817" font-family="sans-serif" font-size="18" font-weight="bold" fill="#ffffff" text-anchor="middle">{safe_name}</text>
</svg>"""
    return svg.encode("utf-8")


def generate_starter_bg_svg(keyword: str = "幻想郷", time_of_day: str = "day") -> bytes:
    kw = keyword or "幻想郷"
    tod = time_of_day or "day"
    if "地霊殿" in kw or "地底" in kw:
        c1, c2, hill = ("#13112b", "#2e1a47", "#0a2e26")
    elif "紅魔" in kw or "館" in kw or "書斎" in kw or "図書館" in kw:
        c1, c2, hill = ("#2e1022", "#5c162e", "#1c0913")
    elif "白玉楼" in kw or "桜" in kw:
        c1, c2, hill = ("#3b1d5e", "#fbcfe8", "#1e1b4b")
    elif "永遠亭" in kw or "竹林" in kw:
        c1, c2, hill = ("#052e16", "#14532d", "#022c22")
    elif "魔法の森" in kw or "森" in kw:
        c1, c2, hill = ("#0f172a", "#1e3a2f", "#062016")
    elif tod == "night" or "夜" in kw or "月" in kw or "星" in kw or "スキマ" in kw:
        c1, c2, hill = ("#090d26", "#1e2959", "#0b132b")
    elif tod == "evening" or "夕" in kw:
        c1, c2, hill = ("#7c2d12", "#fb923c", "#29150d")
    else:
        c1, c2, hill = ("#0284c7", "#bae6fd", "#14532d")

    safe_kw = html.escape(kw[:24])
    moon_or_sun = (
        '<circle cx="1020" cy="150" r="56" fill="#fef08a" opacity="0.88"/>'
        if tod in ("night", "day")
        else '<circle cx="960" cy="390" r="78" fill="#fde047" opacity="0.82"/>'
    )
    torii = (
        '<g fill="#b91c1c" opacity="0.88"><rect x="200" y="300" width="26" height="280"/><rect x="394" y="300" width="26" height="280"/><rect x="165" y="290" width="290" height="24" rx="6"/><rect x="185" y="340" width="250" height="16"/></g>'
        if ("神社" in kw or "境内" in kw or "鳥居" in kw)
        else ""
    )

    svg = f"""<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1280 720" width="1280" height="720">
  <defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="{c1}"/>
      <stop offset="100%" stop-color="{c2}"/>
    </linearGradient>
  </defs>
  <rect width="1280" height="720" fill="url(#sky)"/>
  {moon_or_sun}
  <path d="M0 540 Q320 410 660 510 T1280 470 L1280 720 L0 720 Z" fill="{hill}" opacity="0.65"/>
  <path d="M0 590 Q440 520 880 585 T1280 560 L1280 720 L0 720 Z" fill="#0f172a" opacity="0.78"/>
  {torii}
  <text x="32" y="692" font-family="sans-serif" font-size="16" fill="rgba(255,255,255,0.45)">Scene: {safe_kw}</text>
</svg>"""
    return svg.encode("utf-8")


# ==================== 2. スタンドアロン Gemini 4 呼び出し（標準ライブラリ urllib のみ） ====================

def _http_get_json(url: str, timeout: float = 4.0) -> Tuple[int, Dict[str, Any]]:
    req = urllib.request.Request(url, headers={"Accept": "application/json"}, method="GET")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return resp.status, json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as he:
        try:
            err_json = json.loads(he.read().decode("utf-8", errors="replace"))
        except Exception:
            err_json = {"error": str(he)}
        return he.code, err_json
    except Exception as exc:
        return 599, {"error": str(exc)}


def _pick_recommended_local_model(models: List[Dict[str, Any]], high_perf: bool = False) -> str:
    if not models:
        return ""
    names = [str(m.get("name") or "") for m in models if m.get("name")]
    if high_perf:
        for pat in (
            r"^qwen3\.6:",
            r"^gemma4:(26b|12b|e4b|e2b|latest)",
            r"^gemma4:",
            r"^gpt-oss:",
            r"^nemotron-3\.5",
            r"^qwen3:",
            r"^qwen2\.5:(7b|14b|3b)",
        ):
            for nm in names:
                if re.search(pat, nm, flags=re.IGNORECASE):
                    return nm
    for pat in (
        r"^qwen3\.6:.*a3b",
        r"^gemma4:26b",
        r"^qwen2\.5:(3b|7b)",
        r"^qwen3:(4b|8b)",
        r"^gemma[23]:(2b|4b|9b)",
        r"^granite4:",
        r"^llama3(\.\d)?:(3b|8b)",
        r"^qwen2\.5:",
    ):
        for nm in names:
            if re.search(pat, nm, flags=re.IGNORECASE):
                return nm
    non_think = [nm for nm in names if not any(k in nm.lower() for k in ("deepseek-r1", "qwq", "embed"))]
    return non_think[0] if non_think else names[0]


def list_local_llm_models_sync(base_url: str = "") -> Dict[str, Any]:
    """ローカル Ollama / OpenAI互換サーバーの利用可能モデル一覧を標準ライブラリのみで取得"""
    url = (base_url or DEFAULT_LOCAL_LLM_URL).strip().rstrip("/")
    if not url.startswith(("http://", "https://")):
        url = "http://" + url

    loaded_names: List[str] = []
    st_ps, d_ps = _http_get_json(f"{url}/api/ps", timeout=2.5)
    if st_ps == 200 and isinstance(d_ps, dict):
        loaded_names = [str(m.get("name") or "") for m in (d_ps.get("models") or []) if m.get("name")]

    st, data = _http_get_json(f"{url}/api/tags", timeout=3.5)
    if st == 200 and isinstance(data, dict):
        out_models: List[Dict[str, Any]] = []
        for m in (data.get("models") or []):
            nm = str(m.get("name") or m.get("model") or "").strip()
            if not nm or "embed" in nm.lower():
                continue
            sz = int(m.get("size") or 0)
            det = m.get("details") if isinstance(m.get("details"), dict) else {}
            caps = m.get("capabilities") if isinstance(m.get("capabilities"), list) else []
            is_think = ("thinking" in caps) or _is_thinking_local_model(nm)
            is_vision = ("vision" in caps) or _is_vision_local_model(nm)
            out_models.append({
                "name": nm,
                "size_bytes": sz,
                "size_gb": round(sz / (1024 ** 3), 2) if sz > 0 else 0.0,
                "parameter_size": str(det.get("parameter_size") or ""),
                "quantization": str(det.get("quantization_level") or ""),
                "family": str(det.get("family") or ""),
                "capabilities": caps,
                "is_vision": is_vision,
                "is_thinking": is_think,
                "is_loaded": nm in loaded_names,
            })
        out_models.sort(key=lambda x: (0 if x["is_vision"] else 1, x["size_bytes"] or 999999999999))
        rec_hp = _pick_recommended_local_model(out_models, high_perf=True)
        return {
            "ok": True,
            "provider": "ollama",
            "base_url": url,
            "models": out_models,
            "loaded_models": loaded_names,
            "recommended_model": rec_hp,
            "recommended_high_perf_model": rec_hp,
        }

    st2, d2 = _http_get_json(f"{url}/v1/models", timeout=3.0)
    if st2 == 200 and isinstance(d2, dict):
        out2 = [
            {
                "name": str(m.get("id") or ""),
                "size_bytes": 0,
                "size_gb": 0.0,
                "parameter_size": "",
                "quantization": "",
                "family": "openai_compat",
                "is_thinking": False,
                "is_loaded": True,
            }
            for m in (d2.get("data") or [])
            if m.get("id")
        ]
        return {
            "ok": True,
            "provider": "openai_compat",
            "base_url": url,
            "models": out2,
            "loaded_models": [m["name"] for m in out2],
            "recommended_model": out2[0]["name"] if out2 else "",
        }

    return {
        "ok": False,
        "provider": "ollama",
        "base_url": url,
        "models": [],
        "loaded_models": [],
        "recommended_model": "",
        "error": f"ローカルLLM ({url}) に接続できませんでした ({data.get('error') or f'HTTP {st}'})",
    }


def _is_thinking_local_model(model_name: str) -> bool:
    low = (model_name or "").strip().lower()
    return any(
        k in low
        for k in (
            "deepseek-r1", "deepseek", "qwq", "thinking", "r1:",
            "qwen3.6", "gemma4", "gpt-oss", "nemotron-3.5", "nemotron",
        )
    )


def _is_vision_local_model(model_name: str) -> bool:
    low = (model_name or "").strip().lower()
    return any(
        k in low
        for k in (
            "gemma4", "qwen3.6", "qwen2.5vl", "qwen2-vl", "qwen3-vl",
            "llava", "minicpm-v", "llama3.2-vision", "pixtral", "moondream", "vision",
        )
    )


def _strip_data_url_b64_sync(b64_str: str) -> str:
    s = (b64_str or "").strip()
    if not s:
        return ""
    if "," in s and s[:48].lower().startswith("data:image"):
        s = s.split(",", 1)[1].strip()
    return s


def _route_local_llm_thinking_sync(
    model_name: str, selected_choice: str, cur_aff: int, turn_idx: int, aph_lvl: int, high_perf: bool
) -> Tuple[str, bool, str]:
    if not high_perf:
        return "local", False, "標準ローカルLLMモード"
    if not _is_thinking_local_model(model_name):
        return "low", False, "高速構造化推論 (非思考モデル)"
    ch_txt = (selected_choice or "").strip()
    if cur_aff >= 85 or abs(int(aph_lvl or 0)) >= 85 or re.search(r"結婚|プロポーズ|愛してる|告白|一生|永遠", ch_txt):
        return "high", True, "クライマックス局面（告白/プロポーズ/高親密度）のため思考回路(High)を起動"
    return "low", False, "CPU高速高性能モード（think=OFF＋構造化JSON＋画面/UI解析）で応答"


def _normalize_parsed_local_dict(obj: Any) -> Dict[str, Any]:
    if not isinstance(obj, dict):
        return {}
    norm: Dict[str, Any] = {}
    for k, v in obj.items():
        ks = str(k or "").strip()
        if ks:
            norm[ks] = v
    alias_map = {
        "heroine_action": ("heroine_action", "narration", "action", "scene_action", "行動", "動作", "动作", "情景"),
        "heroine_dialogue": ("heroine_dialogue", "dialogue", "reply", "heroine_reply", "speech", "セリフ", "台詞", "台词"),
        "emotion": ("emotion", "mood", "感情", "情绪"),
        "affection_delta": ("affection_delta", "affection_change", "delta", "親密度", "好感度"),
        "player_reply_choices": ("player_reply_choices", "choices", "options", "reply_choices", "選択肢", "选项"),
        "is_wedding_goal": ("is_wedding_goal", "wedding_goal"),
    }
    for canonical, aliases in alias_map.items():
        if canonical not in norm or norm[canonical] in (None, "", []):
            for al in aliases:
                if al in norm and norm[al] not in (None, "", []):
                    norm[canonical] = norm[al]
                    break
    if isinstance(norm.get("player_reply_choices"), str):
        norm["player_reply_choices"] = [norm["player_reply_choices"]]
    return norm


def _parse_labeled_local_llm_text(raw_txt: str) -> Dict[str, Any]:
    txt = re.sub(r"<think>[\s\S]*?</think>", "", (raw_txt or ""), flags=re.IGNORECASE).strip()
    if "</think>" in txt:
        txt = txt.split("</think>")[-1].strip()
    if not txt:
        return {}
    out: Dict[str, Any] = {}
    choices: List[str] = []
    for line in txt.splitlines():
        ln = line.strip().lstrip("-*・•").strip()
        if not ln:
            continue
        m_act = re.match(r"^(?:heroine_action|narration|action|行動|動作|动作|情景)\s*[:：]\s*(.+)$", ln, flags=re.IGNORECASE)
        if m_act and not out.get("heroine_action"):
            out["heroine_action"] = m_act.group(1).strip().strip('",')
            continue
        m_dlg = re.match(r"^(?:heroine_dialogue|dialogue|セリフ|台詞|台词)\s*[:：]\s*(.+)$", ln, flags=re.IGNORECASE)
        if m_dlg and not out.get("heroine_dialogue"):
            out["heroine_dialogue"] = m_dlg.group(1).strip().strip('",')
            continue
        m_emo = re.match(r"^(?:emotion|感情|情绪)\s*[:：]\s*([A-Za-z_]+)", ln, flags=re.IGNORECASE)
        if m_emo and not out.get("emotion"):
            out["emotion"] = m_emo.group(1).strip().lower()
            continue
        m_aff = re.match(r"^(?:affection_delta|親密度|好感度)\s*[:：]\s*([+-]?\d+)", ln, flags=re.IGNORECASE)
        if m_aff and "affection_delta" not in out:
            try:
                out["affection_delta"] = int(m_aff.group(1))
            except Exception:
                pass
            continue
        m_ch = re.match(r"^(?:選択肢|选项|choice|option)\s*[1-4１-４]?\s*[:：]\s*(.+)$", ln, flags=re.IGNORECASE)
        if m_ch:
            choices.append(m_ch.group(1).strip().strip('",'))
            continue
    if choices:
        out["player_reply_choices"] = choices[:3]
    if not out.get("heroine_dialogue") and not out.get("heroine_action"):
        q_m = re.search(r"「([^」]{3,140})」", txt)
        if q_m:
            out["heroine_dialogue"] = f"「{q_m.group(1).strip()}」"
    return out


def _parse_local_llm_structured_output(raw_txt: str) -> Dict[str, Any]:
    try:
        parsed = _clean_local_llm_json(raw_txt)
        if isinstance(parsed, dict):
            norm = _normalize_parsed_local_dict(parsed)
            if norm:
                return norm
    except Exception:
        pass
    labeled = _parse_labeled_local_llm_text(raw_txt)
    if labeled:
        return _normalize_parsed_local_dict(labeled)
    raise ValueError("ローカルLLM応答からJSONまたは対話項目を抽出できませんでした")


_SAFE_ASCII_TOKENS = frozenset({"BGM", "SE", "OK", "NG", "HP", "MP", "AI", "PC", "LLM", "PDF", "PSD", "WAV", "MP3", "URL", "API"})

_OFFLINE_ZH_JA_PHRASES: List[Tuple[str, str]] = [
    ("希望重新开始", "やり直したいな"),
    ("重新开始", "もう一度やり直そう"),
    ("衰落、失望、无奈", "落ち込んで、仕方ない気持ち"),
    ("失望、无奈、等待中等量", "少しがっかりして、じっと待っている"),
    ("失望、无奈", "がっかりして、どうしようもない"),
    ("我很开心", "すごく嬉しいよ"),
    ("很高兴认识你", "会えて嬉しいよ"),
    ("对不起", "ごめんね"),
    ("不好意思", "すみません"),
    ("没关系", "大丈夫だよ"),
    ("谢谢", "ありがとう"),
    ("真的吗", "本当？"),
    ("为什么", "どうして"),
    ("怎么了", "どうしたの"),
    ("一起", "一緒に"),
    ("聊天", "おしゃべり"),
    ("休息", "休憩"),
    ("慢慢", "ゆっくり"),
    ("倾听", "静かに耳を傾けた"),
    ("等待", "じっと待っている"),
    ("失望", "がっかりした"),
    ("无奈", "困った様子"),
    ("开心", "嬉しい"),
    ("喜欢", "好き"),
    ("生气", "怒っている"),
    ("害羞", "照れている"),
    ("微笑", "微笑んだ"),
    ("琪露诺", "チルノ"),
    ("博丽灵梦", "博麗霊夢"),
    ("雾雨魔理沙", "霧雨魔理沙"),
    ("古明地恋", "古明地こいし"),
    ("芙兰朵露", "フランドール"),
    ("蕾米莉亚", "レミリア"),
    ("十六夜咲夜", "十六夜咲夜"),
    ("本小姐", "あたい"),
]


def _detect_non_japanese_text(text: str) -> Tuple[bool, str]:
    inner = str(text or "").strip().strip("「」『』\"' \t\r\n")
    if not inner:
        return False, "empty"
    hira = len(re.findall(r"[\u3040-\u309f]", inner))
    kata = len(re.findall(r"[\u30a0-\u30ff]", inner))
    cjk = re.findall(r"[\u4e00-\u9fff]", inner)
    non_jis: List[str] = []
    for ch in cjk:
        try:
            ch.encode("cp932")
        except UnicodeEncodeError:
            non_jis.append(ch)
    if non_jis:
        return True, f"simplified_cjk({''.join(non_jis[:4])})"
    latin_words = [w for w in re.findall(r"[A-Za-z]{3,}", inner) if w.upper() not in _SAFE_ASCII_TOKENS]
    if latin_words:
        return True, f"latin({','.join(latin_words[:3])})"
    if len(cjk) >= 2 and (hira + kata) == 0:
        return True, "cjk_no_kana"
    if len(cjk) >= 4 and hira == 0:
        return True, "cjk_no_hiragana"
    if len(cjk) >= 3 and hira <= 1 and re.search(r"[的了着吗呢吧啊很没我是你她他]", inner):
        return True, "zh_particles"
    return False, "ja"


def _is_broken_or_placeholder_text(text: str) -> bool:
    s = str(text or "").strip()
    inner = s.strip("「」『』\"' \t\r\n")
    if len(inner) < 3:
        return True
    if re.search(r"_[A-Za-z0-9]+_|選択肢\s*[1-4１-４]|选项\s*[1-4１-４]|プレイヤーの返答|紅夢の返答候補|チルノのセリフ|行動\(|^\-?んっ[.…]*$", inner):
        return True
    if inner.lower() in ("existed", "null", "none", "undefined", "n/a", "waiting", "wait"):
        return True
    return False


def _polish_translated_japanese(
    text: str,
    char_name: str = "",
    player_name: str = "",
    is_dialogue: bool = False,
) -> str:
    s = str(text or "").strip().replace("\\n", " ").replace("\n", " ").strip()
    s = re.sub(r"^(?:行動|動作|セリフ|台詞|返答|返事|選択肢\s*[1-4１-４]?|选项\s*[1-4１-４]?)\s*[:：]\s*", "", s)
    if char_name:
        short_c = char_name.split("・")[0]
        s = re.sub(rf"^(?:{re.escape(char_name)}|{re.escape(short_c)})の(?:返事|返答|セリフ|台詞|応答)\s*[:：]\s*", "", s)
        for zh_nm, ja_nm in (("琪露诺", "チルノ"), ("琪露諾", "チルノ"), ("博丽灵梦", "博麗霊夢"), ("雾雨魔理沙", "霧雨魔理沙")):
            s = s.replace(zh_nm, ja_nm)
    if player_name:
        s = s.replace("Red Dream", player_name).replace("red dream", player_name)
    s = re.sub(r"\s{2,}", " ", s).strip()
    if is_dialogue:
        inner = s.strip("「」『』\"' ").strip()
        return f"「{inner}」" if inner else ""
    return s.strip('"\' ')


def _offline_zh_to_ja_fallback(text: str) -> Tuple[str, bool]:
    orig = str(text or "")
    out = orig
    changed = False
    for zh, ja in _OFFLINE_ZH_JA_PHRASES:
        if zh in out:
            out = out.replace(zh, ja)
            changed = True
    return out, changed


def translate_texts_to_japanese_sync(
    texts: List[str],
    char_name: str = "",
    player_name: str = "",
    force: bool = False,
) -> Dict[str, Any]:
    items: List[Dict[str, Any]] = []
    for raw_text in texts:
        orig = str(raw_text or "").strip()
        if not orig:
            items.append({"original": orig, "translated": orig, "was_translated": False, "source_lang": "ja", "engine": "none"})
            continue
        needs, reason = _detect_non_japanese_text(orig)
        if not force and not needs:
            items.append({"original": orig, "translated": orig, "was_translated": False, "source_lang": "ja", "engine": "none"})
            continue
        clean_query = orig.strip("「」『』\"' ").strip()
        if not clean_query:
            items.append({"original": orig, "translated": orig, "was_translated": False, "source_lang": "ja", "engine": "none"})
            continue
        had_brackets = orig.startswith("「") and orig.endswith("」")
        translated_item: Optional[Dict[str, Any]] = None
        try:
            q_url = "https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=ja&dt=t&q=" + urllib.parse.quote(clean_query)
            req = urllib.request.Request(q_url, headers={"User-Agent": "Mozilla/5.0"})
            with urllib.request.urlopen(req, timeout=4.5) as resp:
                arr = json.loads(resp.read().decode("utf-8"))
            tr_raw = "".join(str(seg[0]) for seg in (arr[0] or []) if isinstance(seg, list) and seg and seg[0]).strip()
            src_lang = str(arr[2] or "auto") if isinstance(arr, list) and len(arr) > 2 else "auto"
            if tr_raw:
                polished = _polish_translated_japanese(tr_raw, char_name=char_name, player_name=player_name, is_dialogue=had_brackets)
                if src_lang.lower().startswith("ja") and polished.strip("「」") == clean_query:
                    translated_item = {"original": orig, "translated": orig, "was_translated": False, "source_lang": "ja", "engine": "google_gtx"}
                else:
                    translated_item = {
                        "original": orig,
                        "translated": polished or orig,
                        "was_translated": bool(polished and polished.strip("「」") != clean_query),
                        "source_lang": src_lang,
                        "engine": "google_gtx",
                    }
        except Exception:
            translated_item = None

        if translated_item is not None:
            items.append(translated_item)
            continue

        off_tr, off_changed = _offline_zh_to_ja_fallback(clean_query)
        if off_changed:
            polished = _polish_translated_japanese(off_tr, char_name=char_name, player_name=player_name, is_dialogue=had_brackets)
            items.append({
                "original": orig,
                "translated": polished or orig,
                "was_translated": True,
                "source_lang": "zh",
                "engine": "offline_dict",
            })
        else:
            items.append({"original": orig, "translated": orig, "was_translated": False, "source_lang": reason, "engine": "none"})

    any_tr = any(r.get("was_translated") for r in items)
    engines = [r["engine"] for r in items if r.get("was_translated") and r.get("engine") != "none"]
    langs = [r["source_lang"] for r in items if r.get("was_translated") and r.get("source_lang")]
    return {
        "items": items,
        "any_translated": any_tr,
        "engine": engines[0] if engines else "none",
        "source_lang": langs[0] if langs else "ja",
    }


def _build_char_fallback_dialogue(ch: Dict[str, Any], player_name: str, emotion: str, turn_index: int) -> str:
    cname = str(ch.get("name") or "")
    if "チルノ" in cname:
        pool = [
            f"「ふふん、{player_name}って意外と話がわかるじゃない！ もっとあたいのすごい話を聞いてく？」",
            f"「あたいは霧の湖で最強なんだから！ {player_name}も一緒に遊んでく？」",
            f"「へえ、{player_name}って面白いこと言うね！ もう少しここで話しててもいいよ！」",
        ]
    elif "魔理沙" in cname:
        pool = [
            f"「へへ、{player_name}もなかなか面白いこと言うな！ もう少し付き合ってやるぜ」",
            f"「おっ、いいところに気づいたな{player_name}。次はどこへ行くか相談しようぜ！」",
        ]
    elif "こいし" in cname:
        pool = [
            f"「えへへ、{player_name}とお話しするの楽しいな！ ねえ、次はなにして遊ぶ？」",
            f"「わぁ、そうなんだ！ {player_name}のこと、もっと知りたくなっちゃった！」",
        ]
    elif "霊夢" in cname or "靈夢" in cname:
        pool = [
            f"「ふうん、{player_name}って案外まともなこと言うじゃない。お茶くらい淹れてあげてもいいわよ」",
            f"「まあ、{player_name}と話してるのも悪くないわね。もう少しゆっくりしていく？」",
        ]
    else:
        pool = [
            f"「ふふ、{player_name}って意外と面白いことを言うのね。もう少しお話を聞かせてくれる？」",
            f"「そうね、{player_name}とこうして話していると退屈しないわ。次はどうしましょうか？」",
        ]
    return pool[abs(int(turn_index or 0)) % len(pool)]


def _clean_local_llm_json(raw_txt: str) -> Dict[str, Any]:
    txt = (raw_txt or "").strip()
    txt = re.sub(r"<think>[\s\S]*?</think>", "", txt, flags=re.IGNORECASE).strip()
    if "<think>" in txt:
        txt = txt.split("</think>")[-1].strip()
    if txt.startswith("```"):
        lines = txt.splitlines()
        if lines and lines[0].startswith("```"):
            lines = lines[1:]
        if lines and lines[-1].strip().startswith("```"):
            lines = lines[:-1]
        txt = "\n".join(lines).strip()
    try:
        return json.loads(txt)
    except Exception:
        si = txt.find("{")
        ei = txt.rfind("}")
        if si >= 0 and ei > si:
            cand = re.sub(r",\s*([}\]])", r"\1", txt[si : ei + 1])
            return json.loads(cand)
        raise


LOCAL_LLM_TURN_JSON_SCHEMA: Dict[str, Any] = {
    "type": "object",
    "properties": {
        "heroine_action": {"type": "string"},
        "heroine_dialogue": {"type": "string"},
        "emotion": {
            "type": "string",
            "enum": ["normal", "smile", "question", "blush", "angry", "surprised", "sad", "troubled", "smug", "yandere"],
        },
        "affection_delta": {"type": "integer"},
        "player_reply_choices": {
            "type": "array",
            "items": {"type": "string"},
            "minItems": 3,
            "maxItems": 3,
        },
        "is_wedding_goal": {"type": "boolean"},
    },
    "required": [
        "heroine_action",
        "heroine_dialogue",
        "emotion",
        "affection_delta",
        "player_reply_choices",
        "is_wedding_goal",
    ],
}

LOCAL_LLM_HIGH_PERF_JSON_SCHEMA: Dict[str, Any] = {
    "type": "object",
    "properties": {
        "screen_analysis_note": {"type": "string"},
        "heroine_action": {"type": "string"},
        "heroine_dialogue": {"type": "string"},
        "emotion": {
            "type": "string",
            "enum": ["normal", "smile", "question", "blush", "angry", "surprised", "sad", "troubled", "smug", "yandere"],
        },
        "prefer_blush": {"type": "boolean"},
        "affection_delta": {"type": "integer"},
        "affection_reason": {"type": "string"},
        "player_reply_choices": {
            "type": "array",
            "items": {"type": "string"},
            "minItems": 4,
            "maxItems": 4,
        },
        "bg_action": {"type": "string", "enum": ["keep", "select_local"]},
        "bg_id": {"type": "string"},
        "bg_time_of_day": {"type": "string", "enum": ["morning", "noon", "evening", "night"]},
        "stage_direction": {
            "type": "object",
            "properties": {
                "distance_preset": {"type": "string", "enum": ["far", "normal", "close", "intimate"]},
                "motion": {"type": "string", "enum": ["none", "nod", "hop", "shake", "lean_in", "step_back", "sway"]},
                "ambience": {"type": "string", "enum": ["none", "petals", "sparkles", "hearts", "dark_aura", "snow", "sunset"]},
            },
            "required": ["distance_preset", "motion", "ambience"],
        },
        "tachie_studio_direction": {
            "type": "object",
            "properties": {
                "variation": {"type": "string"},
                "preset": {"type": "string"},
                "eyes": {"type": "string"},
                "mouth": {"type": "string"},
                "brow": {"type": "string"},
                "manpu_effects": {"type": "array", "items": {"type": "string"}},
                "live_filter": {"type": "string"},
                "temperature": {"type": "integer"},
                "flip_h": {"type": "boolean"},
            },
            "required": ["variation", "preset", "eyes", "mouth", "brow", "manpu_effects", "live_filter", "temperature", "flip_h"],
        },
        "voice_maker_direction": {
            "type": "object",
            "properties": {
                "spd_delta": {"type": "integer"},
                "fsc_delta": {"type": "integer"},
                "vol_delta": {"type": "integer"},
                "acc_delta": {"type": "integer"},
                "effect": {"type": "string"},
            },
            "required": ["spd_delta", "fsc_delta", "vol_delta", "acc_delta", "effect"],
        },
        "bgm_direction": {
            "type": "object",
            "properties": {
                "bgm_action": {"type": "string", "enum": ["keep", "select_builtin", "select_local", "generate_ai_bgm"]},
                "bgm_mood": {"type": "string"},
                "selection_reason": {"type": "string"},
            },
            "required": ["bgm_action", "bgm_mood", "selection_reason"],
        },
        "tpu_assist_request": {
            "type": "string",
            "enum": ["none", "generate_bg", "generate_bgm", "deep_dialogue"],
        },
        "tpu_assist_prompt": {"type": "string"},
        "is_wedding_goal": {"type": "boolean"},
    },
    "required": [
        "screen_analysis_note",
        "heroine_action",
        "heroine_dialogue",
        "emotion",
        "prefer_blush",
        "affection_delta",
        "affection_reason",
        "player_reply_choices",
        "bg_action",
        "bg_time_of_day",
        "stage_direction",
        "tachie_studio_direction",
        "voice_maker_direction",
        "bgm_direction",
        "is_wedding_goal",
    ],
}


def unload_local_llm_models_sync(base_url: str = "", keep_model: str = "") -> Dict[str, Any]:
    """未使用の Ollama 常駐モデルを keep_alive=0 でアンロードしメモリを即時解放する"""
    url = (base_url or DEFAULT_LOCAL_LLM_URL).strip().rstrip("/")
    if not url.startswith(("http://", "https://")):
        url = "http://" + url
    unloaded: List[str] = []
    kept: List[str] = []
    st_ps, d_ps = _http_get_json(f"{url}/api/ps", timeout=3.0)
    if st_ps != 200 or not isinstance(d_ps, dict):
        return {"ok": False, "unloaded": [], "kept": [], "error": f"HTTP {st_ps}"}
    for m in (d_ps.get("models") or []):
        nm = str(m.get("name") or "").strip()
        if not nm:
            continue
        if keep_model and nm == keep_model:
            kept.append(nm)
            continue
        st_u, _ = _http_post_json(
            f"{url}/api/generate",
            {"model": nm, "prompt": "", "stream": False, "keep_alive": 0},
            timeout=6.0,
        )
        if st_u == 200:
            unloaded.append(nm)
    return {"ok": True, "unloaded": unloaded, "kept": kept}


def _sanitize_local_llm_line(txt: str) -> str:
    s = str(txt or "").strip()
    s = re.sub(r'["\']?\s*\}\s*,?\s*\{?[\s\S]*$', "", s).strip()
    return s.replace("\\n", " ").strip()


def _sanitize_local_llm_choice(txt: str) -> str:
    s = _sanitize_local_llm_line(txt)
    m = re.search(r"「([^」]{4,60})」", s)
    if m:
        return f"「{m.group(1).strip()}」"
    s = re.sub(r"という.*$", "", s).strip().strip('"\'「」『』')
    if not s:
        return ""
    return f"「{s[:56]}」"


def _is_invalid_player_choice(choice: str, player_gender: str, player_name: str, char_name: str) -> bool:
    inner = choice.strip().strip("「」『』").strip()
    if len(inner) < 5 or len(inner) > 48:
        return True
    pnm = (player_name or "").strip()
    if pnm and len(pnm) >= 2 and pnm in inner:
        if not re.search(rf"(?:僕は|私は|俺は|名前は)\s*{re.escape(pnm)}", inner):
            return True
    if re.search(r"あたい|あたし|わらわ|わっち|お嬢様|親密度|選択肢|ターン|システム|原点に返る|話す間柄|話をする間柄", inner):
        return True
    if player_gender == "M":
        if re.search(
            r"(?:わよ|わね|かしら|ちょうだい|だわ|てよ|のよ|なのよ|あげるわ|てるわ|るわ|ないわ|いいわ|ほしいわ|するわ|いるわ|くるわ|くせに)"
            r"|(?:わ|なの)[！!。？?…]*$"
            r"|(?:あなた(?:の|が|は|を|と|に|って))",
            inner,
        ):
            return True
    if "チルノ" in (char_name or "") and re.search(r"氷漬け|最強|縄張り|あんた", inner):
        return True
    if re.search(r"あんた(?:の|が|は|を|誰)|何者(?:だ|なの|よ)|見かけない顔", inner):
        return True
    return False


def _build_contextual_player_choices(
    char_name: str,
    player_gender: str,
    emotion: str,
    affection: int,
    turn_index: int,
    avoid_set: set,
) -> List[str]:
    short_char = (char_name or "君").split("・")[0]
    if player_gender == "M":
        pools = {
            "angry": [
                "「ごめん、怒らせるつもりじゃなかったんだ」",
                "「落ち着いて、少しだけ話を聞いてくれないか？」",
                "「悪かったよ。ちゃんと謝るから許してほしい」",
                "「そんなに警戒しなくても、危害は加えないよ」",
                "「言い方が悪かったね、やり直させてくれ」",
            ],
            "blush": [
                "「今の反応、すごく可愛いと思ったよ」",
                "「照れてるところを見られて嬉しいな」",
                "「もっと近くにいてもいいかな？」",
                "「君と一緒にいると本当に楽しいんだ」",
                "「このままもう少し二人で話していたいな」",
            ],
            "default": [
                f"「{short_char}は普段ここで何をして過ごしてるの？」",
                "「このあたりのこと、もう少し教えてもらえるかな？」",
                "「よかったら、もう少しおしゃべりしない？」",
                "「さっきの話、すごく面白かったよ」",
                "「何か手伝えることがあったら言ってくれ」",
                "「君って思ったより優しいんだね」",
            ],
        }
    else:
        pools = {
            "angry": [
                "「ごめんなさい、怒らせるつもりじゃなかったの」",
                "「落ち着いて、少しだけ話を聞いてくれる？」",
                "「怪しい者じゃないから、安心してほしいの」",
                "「仲良くなりたいだけなの、許してくれる？」",
            ],
            "blush": [
                "「今の表情、すごく可愛かったよ」",
                "「もう少し近くにいてもいい？」",
                "「あなたと一緒にいると楽しいの」",
            ],
            "default": [
                f"「{short_char}は普段ここで何をしてるの？」",
                "「このあたりのこと、もう少し教えてくれる？」",
                "「よかったら、もう少しおしゃべりしない？」",
                "「何か手伝えることがあったら言ってね」",
            ],
        }
    cand = pools["angry"] + pools["default"] if emotion in ("angry", "troubled") else (pools["blush"] + pools["default"] if (emotion == "blush" or affection >= 55) else pools["default"] + pools["blush"])
    rot = (turn_index * 3 + affection) % len(cand)
    rotated = cand[rot:] + cand[:rot]
    return [c for c in rotated if c not in avoid_set]


def _call_local_llm_chat_sync(
    local_llm_url: str,
    local_llm_model: str,
    messages: List[Dict[str, Any]],
    num_thread: int = 4,
    use_dialogue_schema: bool = True,
    high_perf_mode: bool = False,
    enable_thinking: bool = False,
    has_images: bool = False,
) -> Tuple[Dict[str, Any], str, Dict[str, int]]:
    url = (local_llm_url or DEFAULT_LOCAL_LLM_URL).strip().rstrip("/")
    if not url.startswith(("http://", "https://")):
        url = "http://" + url
    model_name = (local_llm_model or "").strip()
    if not model_name:
        info = list_local_llm_models_sync(url)
        if not info.get("ok") or not info.get("models"):
            raise RuntimeError(info.get("error") or f"ローカルLLM ({url}) にモデルが見つかりません。")
        model_name = str(
            (info.get("recommended_high_perf_model") if high_perf_mode else info.get("recommended_model"))
            or info.get("recommended_model")
            or info["models"][0]["name"]
        )

    is_think = _is_thinking_local_model(model_name)
    safe_threads = max(2, min(8, int(num_thread or 4)))
    target_schema: Any = (
        LOCAL_LLM_HIGH_PERF_JSON_SCHEMA
        if (use_dialogue_schema and high_perf_mode)
        else (LOCAL_LLM_TURN_JSON_SCHEMA if use_dialogue_schema else "json")
    )
    # num_ctx を 4096 に固定してモデル再ロード(HDDからの22GB再読込)を完全防止
    ctx_size = 4096

    def _strip_imgs(ms: List[Dict[str, Any]]) -> List[Dict[str, Any]]:
        return [{k: v for k, v in m.items() if k != "images"} for m in ms]

    attempt_payloads: List[Dict[str, Any]] = []
    if high_perf_mode:
        if is_think and enable_thinking:
            attempt_payloads.append({
                "model": model_name,
                "messages": messages,
                "stream": False,
                "keep_alive": "30m",
                "think": True,
                "format": target_schema,
                "options": {
                    "temperature": 0.72,
                    "top_p": 0.92,
                    "repeat_penalty": 1.08,
                    "num_ctx": ctx_size,
                    "num_predict": 760,
                    "num_thread": safe_threads,
                },
            })
        fast_p: Dict[str, Any] = {
            "model": model_name,
            "messages": messages,
            "stream": False,
            "keep_alive": "30m",
            "format": target_schema,
            "options": {
                "temperature": 0.76,
                "top_p": 0.9,
                "repeat_penalty": 1.12,
                "num_ctx": ctx_size,
                "num_predict": 460,
                "num_thread": safe_threads,
            },
        }
        if is_think:
            fast_p["think"] = False
        attempt_payloads.append(fast_p)
        if has_images:
            txt_p: Dict[str, Any] = {
                "model": model_name,
                "messages": _strip_imgs(messages),
                "stream": False,
                "keep_alive": "30m",
                "format": target_schema,
                "options": {
                    "temperature": 0.76,
                    "top_p": 0.9,
                    "repeat_penalty": 1.12,
                    "num_ctx": ctx_size,
                    "num_predict": 460,
                    "num_thread": safe_threads,
                },
            }
            if is_think:
                txt_p["think"] = False
            attempt_payloads.append(txt_p)
    elif is_think:
        attempt_payloads.append({
            "model": model_name,
            "messages": messages,
            "stream": False,
            "keep_alive": "30m",
            "think": False,
            "format": target_schema,
            "options": {
                "temperature": 0.7,
                "top_p": 0.9,
                "repeat_penalty": 1.1,
                "num_ctx": ctx_size,
                "num_predict": 300,
                "num_thread": safe_threads,
            },
        })
        attempt_payloads.append({
            "model": model_name,
            "messages": messages,
            "stream": False,
            "keep_alive": "30m",
            "options": {
                "temperature": 0.6,
                "top_p": 0.92,
                "repeat_penalty": 1.08,
                "num_ctx": ctx_size,
                "num_predict": 640,
                "num_thread": safe_threads,
            },
        })
    else:
        attempt_payloads.append({
            "model": model_name,
            "messages": messages,
            "stream": False,
            "keep_alive": "30m",
            "format": target_schema,
            "options": {
                "temperature": 0.78,
                "top_p": 0.9,
                "repeat_penalty": 1.15,
                "num_ctx": ctx_size,
                "num_predict": 260,
                "num_thread": safe_threads,
            },
        })

    st = 0
    data: Any = {}
    last_err = ""
    for payload_i in attempt_payloads:
        st, data = _http_post_json(f"{url}/api/chat", payload_i, timeout=400.0)
        if st == 200 and isinstance(data, dict):
            msg_obj = data.get("message") or {}
            raw_c = str(msg_obj.get("content") or msg_obj.get("thinking") or "").strip()
            try:
                parsed = _parse_local_llm_structured_output(raw_c)
                if isinstance(parsed, dict) and parsed:
                    if not use_dialogue_schema or parsed.get("heroine_dialogue") or parsed.get("player_reply_choices"):
                        return parsed, model_name, {
                            "input_tokens": int(data.get("prompt_eval_count") or _estimate_tokens_from_text(json.dumps(messages, ensure_ascii=False))),
                            "cached_tokens": 0,
                            "output_tokens": int(data.get("eval_count") or _estimate_tokens_from_text(raw_c)),
                            "thinking_tokens": 0,
                        }
            except Exception as exc:
                last_err = str(exc)
        else:
            last_err = str((data.get("error") if isinstance(data, dict) else None) or f"HTTP {st}")

    oai_payload: Dict[str, Any] = {
        "model": model_name,
        "messages": messages,
        "temperature": 0.65 if is_think else 0.82,
        "max_tokens": 1000 if is_think else 560,
    }
    if not is_think:
        oai_payload["response_format"] = {"type": "json_object"}
    st2, d2 = _http_post_json(
        f"{url}/v1/chat/completions",
        oai_payload,
        timeout=240.0,
    )
    if st2 == 200 and isinstance(d2, dict):
        raw_c2 = str(((d2.get("choices") or [{}])[0].get("message") or {}).get("content") or "").strip()
        try:
            parsed2 = _parse_local_llm_structured_output(raw_c2)
            if isinstance(parsed2, dict) and parsed2:
                u2 = d2.get("usage") or {}
                return parsed2, model_name, {
                    "input_tokens": int(u2.get("prompt_tokens") or 0),
                    "cached_tokens": 0,
                    "output_tokens": int(u2.get("completion_tokens") or 0),
                    "thinking_tokens": 0,
                }
        except Exception as exc2:
            last_err = str(exc2)

    err_msg = last_err or (data.get("error") if isinstance(data, dict) else None) or f"HTTP {st}"
    raise RuntimeError(f"ローカルLLM ({model_name} @ {url}) との通信に失敗しました: {err_msg}")


def _http_post_json(url: str, payload: Dict[str, Any], headers: Optional[Dict[str, str]] = None, timeout: float = 35.0) -> Tuple[int, Dict[str, Any]]:
    hdrs = {"Content-Type": "application/json"}
    if headers:
        hdrs.update(headers)
    req = urllib.request.Request(url, data=json.dumps(payload).encode("utf-8"), headers=hdrs, method="POST")
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            return resp.status, json.loads(resp.read().decode("utf-8"))
    except urllib.error.HTTPError as he:
        try:
            err_json = json.loads(he.read().decode("utf-8", errors="replace"))
        except Exception:
            err_json = {"error": str(he)}
        return he.code, err_json
    except Exception as exc:
        return 599, {"error": str(exc)}


def _standalone_route_model_and_thinking(choice: str, cur_aff: int, turn_idx: int) -> Tuple[str, str, str]:
    if cur_aff >= 85 or any(k in choice for k in ("結婚", "プロポーズ", "告白", "愛して", "大嫌い", "最低", "帰れ", "絶交", "裏切")):
        return "gemini-4-carbon", "low", "重大な感情分岐のため Gemini 4 Carbon (Low) を自動選択"
    if any(k in choice for k in ("ジロジロ", "勝手に", "無言", "礼儀", "他の子", "他の女")):
        return "gemini-4-neon", "low", "繊細な心理変化のため Gemini 4 Neon (Low) を自動選択"
    if any(k in choice for k in ("好き", "可愛い", "綺麗", "手", "触れ", "ごめん", "謝")) or len(choice) >= 16 or turn_idx <= 3:
        return "gemini-4-argon", "medium", "軽快な掛け合いと立ち絵演出のため Gemini 4 Argon (Medium) を自動選択"
    return "gemini-4-hydrogen", "low", "テンポ重視の日常会話のため Gemini 4 Hydrogen (Low) を自動選択"


def standalone_generate_bg(scene_title: str, prompt_en: str, time_of_day: str, dialogue_context: str, api_key: str, preferred_model: str = "gemini-nano-banana-2.1") -> Tuple[Dict[str, Any], str]:
    bg_id = "gen_" + uuid.uuid4().hex[:10]
    key = (api_key or "").strip()
    if key:
        full_prompt = (
            f"Masterpiece 16:9 anime visual novel background art, Touhou Project Gensokyo atmosphere, "
            f"strictly NO characters, NO people, NO text. Location: {scene_title}. {prompt_en}. "
            f"Time of day: {time_of_day}. Context: {dialogue_context[:140]}"
        )
        candidates = list(dict.fromkeys([preferred_model or "gemini-nano-banana-2.1", "gemini-nano-banana-2.1", "gemini-3-pro-image", "gemini-3.1-flash-lite-image"]))
        img_b64 = ""
        used_m = "gemini-nano-banana-2.1"
        for cm in candidates[:3]:
            st, data = _http_post_json(
                f"{GEMINI_API_BASE}/interactions",
                {
                    "model": cm,
                    "store": False,
                    "input": full_prompt,
                    "response_format": {"type": "image", "aspect_ratio": "16:9", "image_size": "1K"},
                },
                headers={"x-goog-api-key": key, "Api-Revision": "2026-05-20"},
                timeout=35.0,
            )
            if st == 200:
                out_img = data.get("output_image") or (data.get("interaction") or {}).get("output_image")
                if isinstance(out_img, dict) and out_img.get("data"):
                    img_b64 = out_img["data"]
                    used_m = cm
                    break
                for step in reversed(data.get("steps") or []):
                    for c in reversed(step.get("content") or []):
                        if c.get("type") == "image" and c.get("data"):
                            img_b64 = c["data"]
                            used_m = cm
                            break
                    if img_b64:
                        break
            if img_b64:
                u_cnt = extract_gemini_usage_counts(data, fallback_in_text=full_prompt)
                ev = build_api_usage_event("image", used_m, u_cnt, images_generated=1, note=f"背景生成:{scene_title[:18]}")
                return ({"bg_id": bg_id, "name": scene_title, "keyword": scene_title, "time_of_day": time_of_day, "is_generated": 1, "image_model": used_m, "api_usage": summarize_api_usage_events([ev])}, img_b64)

        if not img_b64:
            for m in candidates:
                st2, d2 = _http_post_json(
                    f"{GEMINI_API_BASE}/models/{m}:generateContent?key={key}",
                    {
                        "contents": [{"role": "user", "parts": [{"text": full_prompt}]}],
                        "generationConfig": {"responseModalities": ["IMAGE"]},
                    },
                    timeout=35.0,
                )
                if st2 == 200:
                    parts = ((d2.get("candidates") or [{}])[0].get("content") or {}).get("parts") or []
                    for pt in parts:
                        if (pt.get("inlineData") or {}).get("data"):
                            img_b64 = pt["inlineData"]["data"]
                            used_m = m
                            break
                    if img_b64:
                        u_cnt = extract_gemini_usage_counts(d2, fallback_in_text=full_prompt)
                        ev = build_api_usage_event("image", used_m, u_cnt, images_generated=1, note=f"背景生成:{scene_title[:18]}")
                        return ({"bg_id": bg_id, "name": scene_title, "keyword": scene_title, "time_of_day": time_of_day, "is_generated": 1, "image_model": used_m, "api_usage": summarize_api_usage_events([ev])}, img_b64)
        if img_b64:
            return ({"bg_id": bg_id, "name": scene_title, "keyword": scene_title, "time_of_day": time_of_day, "is_generated": 1, "image_model": used_m, "api_usage": summarize_api_usage_events([])}, img_b64)

    svg_b64 = base64.b64encode(generate_starter_bg_svg(scene_title, time_of_day)).decode("ascii")
    return ({"bg_id": bg_id, "name": scene_title, "keyword": scene_title, "time_of_day": time_of_day, "is_generated": 1, "ext": "svg"}, svg_b64)


def standalone_generate_audio(body: Dict[str, Any]) -> Dict[str, Any]:
    kind = str(body.get("kind") or "bgm")
    title = str(body.get("title") or "").strip()
    prompt_en = str(body.get("prompt_en") or "Touhou Project anime visual novel instrumental BGM")
    dialogue_ctx = str(body.get("dialogue_context") or "").strip()
    mood = str(body.get("mood") or "calm_shrine")
    tempo = max(60, min(176, int(body.get("tempo_bpm", 96) or 96)))
    lead_inst = str(body.get("lead_instrument") or "").strip()
    scale_nm = str(body.get("musical_scale") or "").strip()
    use_local_llm = str(body.get("ai_mode") or "local_llm") in ("local_llm", "apikey")
    tpu_auto_launch = bool(body.get("tpu_auto_launch", False))
    key = ""  # Gemini APIキー機能は廃止

    if tpu_auto_launch and bool(body.get("use_cloud_tpu", False)):
        try:
            from tpu_bridge import submit_tpu_job_and_wait
            tpu_res = submit_tpu_job_and_wait(
                task_type="audio",
                prompt=f"Touhou Project anime visual novel instrumental {kind}: {prompt_en}. Mood: {mood}, Tempo: {tempo} BPM. {dialogue_ctx[:120]}",
                project=str(body.get("tpu_project") or ""),
                zone=str(body.get("tpu_zone") or ""),
                tpu_name=str(body.get("tpu_name") or ""),
                bucket=str(body.get("tpu_bucket") or ""),
                wait_seconds=360.0,
                auto_start=True,
            )
            media = (tpu_res.get("media") or [{}])[0] if isinstance(tpu_res.get("media"), list) else {}
            if tpu_res.get("ok") and media.get("base64"):
                return {
                    "ok": True,
                    "kind": kind,
                    "mood": mood,
                    "title": title or "Cloud TPU生成BGM",
                    "used_model": f"cloud_tpu:{tpu_res.get('model') or 'musicgen-small'}",
                    "mime_type": media.get("mime_type", "audio/wav"),
                    "audio_base64": media["base64"],
                    "api_usage": summarize_api_usage_events([]),
                }
        except Exception:
            pass

    if use_local_llm and kind == "bgm":
        try:
            comp_msgs = [
                {
                    "role": "system",
                    "content": (
                        "東方Project風BGM作曲AIです。必ずJSONのみで返答してください。"
                        '形式: {"title":"日本語曲名","tempo_bpm":96,"lead_instrument":"piano|flute|koto|strings|musicbox|zun_brass",'
                        '"melody":[{"midi":69,"beats":1.0,"vel":0.85},...16音],"chords":[{"midis":[57,60,64],"beats":4.0},...4和音],"bass":[{"midi":45,"beats":2.0},...8音]}'
                    ),
                },
                {
                    "role": "user",
                    "content": f"タイトル案:{title or '幻想郷の調べ'} / ムード:{mood} / 楽器:{lead_inst or 'piano'} / テンポ:{tempo}BPM / 情景:{dialogue_ctx[:140]}",
                },
            ]
            sc_loc, used_lm, _ = _call_local_llm_chat_sync(
                str(body.get("local_llm_url") or DEFAULT_LOCAL_LLM_URL),
                str(body.get("local_llm_model") or ""),
                comp_msgs,
                num_thread=int(body.get("local_llm_threads") or 4),
                use_dialogue_schema=False,
            )
            if isinstance(sc_loc, dict) and len(sc_loc.get("melody") or []) >= 8:
                wav_b = render_symbolic_score_to_stereo_wav(sc_loc, 14.0)
                return {
                    "ok": True,
                    "kind": "bgm",
                    "mood": mood,
                    "title": str(sc_loc.get("title") or title or "ローカルLLM作曲BGM")[:44],
                    "used_model": f"ollama:{used_lm}+touhou_composer",
                    "mime_type": "audio/wav",
                    "audio_base64": base64.b64encode(wav_b).decode("ascii"),
                    "api_usage": summarize_api_usage_events([]),
                }
        except Exception:
            pass

    if key:
        for m in ("lyria-3-clip-preview", "lyria-3.5"):
            st, d = _http_post_json(
                f"{GEMINI_API_BASE}/interactions",
                {
                    "model": m,
                    "store": False,
                    "input": f"Instrumental anime visual novel {kind}: {prompt_en}. {dialogue_ctx[:120]} Mood: {mood}, Tempo: {tempo} BPM. Strictly instrumental, no vocals.",
                    "response_format": {"type": "audio"},
                },
                headers={"x-goog-api-key": key, "Api-Revision": "2026-05-20"},
                timeout=11.0,
            )
            if st == 200:
                aud = d.get("output_audio") or (d.get("interaction") or {}).get("output_audio")
                if isinstance(aud, dict) and aud.get("data"):
                    ev = build_api_usage_event("bgm", m, extract_gemini_usage_counts(d, fallback_in_text=prompt_en), audio_clips_generated=1, note=f"Lyria音楽:{(title or mood)[:18]}")
                    return {"ok": True, "kind": kind, "mood": mood, "title": title or "AI生成BGM", "used_model": m, "mime_type": aud.get("mime_type", "audio/mpeg"), "audio_base64": aud["data"], "api_usage": summarize_api_usage_events([ev])}
                for step in reversed(d.get("steps") or []):
                    for c in reversed(step.get("content") or []):
                        if c.get("type") == "audio" and c.get("data"):
                            ev = build_api_usage_event("bgm", m, extract_gemini_usage_counts(d, fallback_in_text=prompt_en), audio_clips_generated=1, note=f"Lyria音楽:{(title or mood)[:18]}")
                            return {"ok": True, "kind": kind, "mood": mood, "title": title or "AI生成BGM", "used_model": m, "mime_type": c.get("mime_type", "audio/mpeg"), "audio_base64": c["data"], "api_usage": summarize_api_usage_events([ev])}

        if kind == "bgm":
            comp_prompt = (
                "東方Project風恋愛シミュレーションBGM作曲AIとして、以下の会話場面に合う8小節ループBGM楽譜JSONのみを出力してください。\n"
                f"曲タイトル案:{title or '幻想郷の調べ'} / ムード:{mood} / 楽器:{lead_inst or 'piano'} / スケール:{scale_nm or 'japanese_in_sen'} / テンポ:{tempo}BPM\n"
                f"音楽指示:{prompt_en}\n会話文脈:{dialogue_ctx[:180]}\n"
                '出力形式: {"title":"曲名","tempo_bpm":96,"lead_instrument":"piano|flute|koto|strings|musicbox|zun_brass","melody":[{"midi":69,"beats":1.0,"vel":0.85},...],"chords":[{"midis":[57,60,64],"beats":4.0},...],"bass":[{"midi":45,"beats":2.0},...]}'
            )
            for cm in ("gemini-4-hydrogen", "gemini-4-argon"):
                st_c, d_c = _http_post_json(
                    f"{GEMINI_API_BASE}/models/{cm}:generateContent?key={key}",
                    {
                        "contents": [{"role": "user", "parts": [{"text": comp_prompt}]}],
                        "generationConfig": {
                            "temperature": 0.9,
                            "maxOutputTokens": 2048,
                            "responseMimeType": "application/json",
                            "thinkingConfig": {"thinkingLevel": "LOW"},
                        },
                    },
                    timeout=11.0,
                )
                if st_c == 200:
                    try:
                        parts = ((d_c.get("candidates") or [{}])[0].get("content") or {}).get("parts") or []
                        txt = [p["text"] for p in parts if isinstance(p.get("text"), str) and not p.get("thought")][-1]
                        sc_json = json.loads(txt.strip().strip("`").removeprefix("json").strip())
                        if isinstance(sc_json, dict) and len(sc_json.get("melody") or []) >= 8:
                            wav_b = render_symbolic_score_to_stereo_wav(sc_json, 14.0)
                            u_cnt = extract_gemini_usage_counts(d_c, fallback_in_text=comp_prompt, fallback_out_text=txt)
                            ev = build_api_usage_event("bgm", cm, u_cnt, note=f"AI作曲:{str(sc_json.get('title') or title or mood)[:18]}")
                            return {
                                "ok": True,
                                "kind": "bgm",
                                "mood": mood,
                                "title": str(sc_json.get("title") or title or "AI作曲BGM")[:44],
                                "used_model": f"{cm}+touhou_composer",
                                "mime_type": "audio/wav",
                                "audio_base64": base64.b64encode(wav_b).decode("ascii"),
                                "api_usage": summarize_api_usage_events([ev]),
                            }
                    except Exception:
                        pass

    def_sc = build_default_symbolic_score(mood=mood, tempo_bpm=tempo, lead_instrument=lead_inst, musical_scale=scale_nm)
    wav_fb = render_symbolic_score_to_stereo_wav(def_sc, 2.4 if kind == "se" else 13.5)
    return {
        "ok": True,
        "kind": kind,
        "mood": mood,
        "title": title or BUILTIN_BGM_CATALOG.get(mood, {}).get("title", "幻想郷BGM"),
        "used_model": f"touhou_poly_synth:{def_sc['lead_instrument']}",
        "mime_type": "audio/wav",
        "audio_base64": base64.b64encode(wav_fb).decode("ascii"),
    }


def clamp_aphrodisiac_level(val: Any) -> int:
    try:
        v = int(round(float(val)))
    except Exception:
        v = 0
    return max(-100, min(100, v))


def calc_initial_affection_for_aphrodisiac(level: int) -> int:
    lvl = clamp_aphrodisiac_level(level)
    if lvl == 0:
        return 15
    if lvl < 0:
        return max(0, min(14, int(round(15.0 * (1.0 + lvl / 100.0)))))
    return max(16, min(96, int(round(15.0 + 80.0 * (lvl / 100.0)))))


def stage_for_affection_standalone(affection: int, aphrodisiac_level: int = 0, is_wed: bool = False) -> str:
    if is_wed:
        return "結婚式"
    aff = max(0, min(100, int(affection)))
    lvl = clamp_aphrodisiac_level(aphrodisiac_level)
    if lvl <= -70 and aff < 8:
        return "修羅場・絶望"
    if lvl <= -45 and aff < 15:
        return "不信・亀裂"
    if aff >= 100:
        return "結婚式"
    if aff >= 90:
        return "プロポーズ"
    if aff >= 75:
        return "恋人"
    if aff >= 55:
        return "気になる人"
    if aff >= 35:
        return "友人"
    if aff >= 15:
        return "知人"
    return "出会い"


def describe_aphrodisiac_tier_standalone(level: int) -> Dict[str, Any]:
    lvl = clamp_aphrodisiac_level(level)
    init_aff = calc_initial_affection_for_aphrodisiac(lvl)
    if lvl <= -70:
        return {
            "level": lvl,
            "tier": "despair",
            "label": f"💔 絶望・修羅場 ({lvl:+d}%)",
            "short_label": "絶望・修羅場",
            "initial_affection": init_aff,
            "summary": "激しい喧嘩・不倫/裏切り疑惑・深い不信など暗い感情と思考が強く支配する超高難度ルート。",
        }
    if lvl < 0:
        return {
            "level": lvl,
            "tier": "hard",
            "label": f"⛈️ 波乱・ハード ({lvl:+d}%)",
            "short_label": "波乱・ハード",
            "initial_affection": init_aff,
            "summary": "誤解やすれ違い、疑念や不機嫌さが強調され、攻略難易度が高くなるシチュエーション。",
        }
    if lvl == 0:
        return {
            "level": 0,
            "tier": "normal",
            "label": "⚖️ 標準 (0%・従来どおり)",
            "short_label": "標準",
            "initial_affection": 15,
            "summary": "補正なしの通常バランス。従来どおりの出会いと攻略難易度で遊べます。",
        }
    if lvl < 70:
        return {
            "level": lvl,
            "tier": "sweet",
            "label": f"💗 甘々・ブースト (+{lvl}%)",
            "short_label": "甘々・ブースト",
            "initial_affection": init_aff,
            "summary": "好意やときめきが強く増幅され、距離が縮まりやすい甘い恋愛シチュエーション。",
        }
    return {
        "level": lvl,
        "tier": "wedding_cheat",
        "label": f"💍 結婚式直前・チート (+{lvl}%)",
        "short_label": "結婚式直前",
        "initial_affection": init_aff,
        "summary": "あとひと押しで結婚式に到達するチート的シチュエーション。すでに深く愛し合いプロポーズ待ち状態。",
    }


def build_aphrodisiac_prompt_section_standalone(
    aphrodisiac_level: int,
    char_name: str,
    player_name: str,
    current_affection: int,
    compact: bool = False,
) -> str:
    lvl = clamp_aphrodisiac_level(aphrodisiac_level)
    if lvl == 0:
        return ""
    if lvl <= -70:
        intensity = abs(lvl)
        if compact:
            return (
                f"\n【媚薬設定: {lvl}%（絶望・修羅場／超高難度）】\n"
                f"現在、{char_name}と{player_name}の間には激しい喧嘩・不倫や裏切りの疑惑・深い不信感・嫉妬・絶望といった暗い感情と思考が色濃く渦巻いている（強度{intensity}%）。\n"
                "甘い言葉や安易な言い訳には冷たく反発・追及し、簡単には許さないこと。affection_delta は非常に厳しく査定し（真摯な謝罪でも +1〜+6、言い訳や軽口は -15〜-35）、返答選択肢も修羅場の張り詰めた内容にせよ。"
            )
        return (
            f"\n【特別環境設定: 媚薬 {lvl}% — 💔 絶望的シチュエーション（超高難度 / 強度 {intensity}%）】\n"
            f"- 激しい喧嘩・不倫や浮気/裏切りの疑惑・深い不信感・嫉妬・自己嫌悪・絶望など暗く重い感情や思考が極端に強く強調された修羅場です。\n"
            f"- {char_name}は表面的な謝罪や甘いお世辞には冷たく反発・追及します。真摯な覚悟と誠意がある時だけわずかに心揺らぐ（+2〜+8）、言い訳・保身・軽口は大きく急落（-15〜-35）させてください。\n"
            "- 次回選択肢も一筋縄ではいかない修羅場の苦渋の選択とし、演出・表情・BGMも緊迫・暗いトーンを優先してください。"
        )
    if lvl < 0:
        intensity = abs(lvl)
        if compact:
            return (
                f"\n【媚薬設定: {lvl}%（波乱・ハードモード）】\n"
                f"{char_name}は誤解・すれ違い・小さな喧嘩や疑念から機嫌が悪く警戒心が強い（強度{intensity}%）。親密度は上がりにくく下がりやすく査定せよ。"
            )
        return (
            f"\n【特別環境設定: 媚薬 {lvl}% — ⛈️ 波乱・ハードシチュエーション（強度 {intensity}%）】\n"
            f"- すれ違い・誤解・小さな喧嘩・疑心暗鬼が強く出やすく、親密度は上がりにくく下がりやすいハード展開にしてください。"
        )
    if lvl < 70:
        if compact:
            return (
                f"\n【媚薬設定: +{lvl}%（甘々・恋愛ブースト）】\n"
                f"{char_name}は{player_name}に強く惹かれており、甘く照れやすく好意が溢れ出している（強度{lvl}%）。親密度は上がりやすく（+10〜+25）、距離の近い甘いやり取りにせよ。"
            )
        return (
            f"\n【特別環境設定: 媚薬 +{lvl}% — 💗 甘々・恋愛ブースト（強度 {lvl}%）】\n"
            f"- {char_name}の好意・ときめきが強く増幅されており、頬を染め距離を詰めてきます。親密度が上がりやすい甘い恋愛展開にしてください。"
        )
    if compact:
        return (
            f"\n【媚薬設定: +{lvl}%（あとひと押しで結婚式・チート状態）】\n"
            f"{char_name}は{player_name}を理性がとろけるほど深く愛しており、すでに「あと一言プロポーズされたら即座に結婚式を挙げる」直前状態（現在親密度{current_affection}%）。\n"
            "極上に甘くデレて親密度が大幅上昇（+15〜+30）し、愛情・結婚・プロポーズ・永遠の誓いの選択をしたら感極まって受諾し必ず is_wedding_goal: true で感動の結婚式にせよ！選択肢にもすぐ結婚式へ行ける決定打を入れよ。"
        )
    return (
        f"\n【特別環境設定: 媚薬 +{lvl}% — 💍 あとひと押しで結婚式（チート的シチュエーション / 強度 {lvl}%）】\n"
        f"- {char_name}は{player_name}を理性がとろけるほど深く愛しており、すでにプロポーズ待ちの結婚式直前状態です（現在親密度: {current_affection}%）。\n"
        "- プレイヤーが愛情・結婚・プロポーズ・永遠の誓いを示す選択をしたら親密度100%到達・is_wedding_goal: true で感動の結婚式シーンにしてください。次回選択肢にもすぐ結婚式へ到達できる甘いプロポーズ選択肢を含めてください。"
    )


def apply_aphrodisiac_affection_calibration_standalone(
    delta: int,
    aphrodisiac_level: int,
    selected_choice: str,
    current_affection: int,
) -> int:
    lvl = clamp_aphrodisiac_level(aphrodisiac_level)
    if lvl == 0:
        return max(-35, min(30, int(delta)))
    d = int(delta)
    txt = selected_choice or ""
    if lvl < 0:
        neg = abs(lvl) / 100.0
        if d > 0:
            scale = max(0.22, 1.0 - 0.78 * neg)
            d = int(round(d * scale))
            if lvl <= -75 and d <= 3:
                sincere_kw = ("謝", "ごめん", "申し訳", "本当", "誓", "信じ", "証明", "向き合", "全部話", "悪かった", "誤解", "説明", "誠意", "逃げない")
                if not any(k in txt for k in sincere_kw):
                    d = -max(2, int(round(6 * neg)))
        elif d < 0:
            d = int(round(d * (1.0 + 0.65 * neg))) - int(round(8 * neg))
        else:
            if lvl <= -50:
                d = -max(1, int(round(6 * neg)))
        return max(-45, min(18, d))
    pos = lvl / 100.0
    if d >= 0:
        d = int(round(d * (1.0 + 0.85 * pos))) + int(round(12 * pos))
        if lvl >= 80 and current_affection >= 85:
            d = max(d, 15)
    else:
        if lvl >= 80:
            hard_reject = ("別れ", "嫌い", "帰れ", "二度と")
            if any(k in txt for k in hard_reject):
                d = max(-6, int(round(d * 0.25)))
            else:
                d = max(4, int(round(10 * pos)))
        else:
            d = int(round(d * (1.0 - 0.72 * pos)))
    return max(-25, min(50, d))


def should_trigger_wedding_goal_standalone(
    parsed_wedding: bool,
    new_affection: int,
    delta: int,
    current_affection: int,
    aphrodisiac_level: int,
    selected_choice: str,
) -> bool:
    lvl = clamp_aphrodisiac_level(aphrodisiac_level)
    if lvl == 0:
        return (bool(parsed_wedding) and new_affection >= 92) or (
            new_affection >= 100 and delta > 0 and current_affection >= 85
        )
    if lvl >= 70:
        txt = selected_choice or ""
        wed_kw = ("結婚", "プロポーズ", "一生", "永遠", "誓", "嫁", "夫婦", "そばに", "愛して", "大好き", "幸せに", "指輪", "式")
        if bool(parsed_wedding) and new_affection >= 85:
            return True
        if new_affection >= 100 and delta > 0:
            return True
        if lvl >= 85 and new_affection >= 94 and delta > 0 and any(k in txt for k in wed_kw):
            return True
        return False
    if lvl <= -60:
        return bool(parsed_wedding) and new_affection >= 98 and delta > 0 and current_affection >= 92
    return (bool(parsed_wedding) and new_affection >= 92) or (
        new_affection >= 100 and delta > 0 and current_affection >= 85
    )


def standalone_start_scene(body: Dict[str, Any]) -> Dict[str, Any]:
    ch = find_char_in_catalog(str(body.get("char_id", "reimu")))
    pronoun = "僕" if body.get("player_gender", "M") == "M" else "私"
    pname = str(body.get("player_name") or "旅人")
    cname = ch["name"]
    aph_lvl = clamp_aphrodisiac_level(body.get("aphrodisiac_level", 0))
    init_aff = calc_initial_affection_for_aphrodisiac(aph_lvl)
    aph_info = describe_aphrodisiac_tier_standalone(aph_lvl)
    init_stage_lbl = stage_for_affection_standalone(init_aff, aph_lvl)
    bg_kw = ch.get("default_bg_keyword", "魔法の森")
    bgs = body.get("available_backgrounds") or []
    matched_bg_id = ""
    matched_bg_name = bg_kw
    for b in bgs:
        bnm = str(b.get("name") or "")
        if bnm == bg_kw or (bg_kw in bnm and ("神社" in bg_kw or "神社" not in bnm)):
            matched_bg_id = str(b.get("bg_id") or "")
            matched_bg_name = bnm
            break
    use_local_llm = str(body.get("ai_mode") or "local_llm") in ("local_llm", "apikey")
    local_model_lbl = str(body.get("local_llm_model") or "").strip() or "Ollama"
    high_perf = bool(body.get("high_perf_mode") and use_local_llm)

    init_tod = "night" if aph_lvl <= -60 else ("evening" if aph_lvl >= 70 else "day")
    emo_init = "smile" if "こいし" in cname else "question"
    prefer_blush_init = False
    forced_bgm_mood = ""
    forced_live_filter = "normal"

    if aph_lvl <= -60:
        emo_init = "angry" if aph_lvl > -85 else "sad"
        forced_bgm_mood = "dark_yandere" if aph_lvl <= -85 else "tense_argument"
        forced_live_filter = "darkness" if aph_lvl <= -85 else "moonlight"
        narration = (
            f"冷たい闇と息苦しい沈黙が『{matched_bg_name}』を包み込んでいる。終わらない喧嘩と、他の誰かとの不倫・裏切りを疑われた決定的なすれ違い——"
            f"{cname}は失望と怒り、深い不信感に満ちた暗い瞳で{pronoun}を冷たく見据えていた。"
        )
        dialogue = (
            f"「……ねぇ、{pname}。さっきまで誰と会っていたの？ 私の目を真っ直ぐ見られないくらい疚しいことがあるんでしょう。"
            f"散々傷つけておいて、今さらどんな言い訳をするつもりなの……？」"
        )
        choices = [
            f"「誤解なんだ、{cname}…！ ちゃんと最初から全部説明するから、話だけでも聞いてくれ」",
            "「……ごめん、君をこんなにも傷つけていたなんて。どんな罰でも受けるから、もう一度向き合ってほしい」",
            "「そっちだって疑ってばかりで人の話を聞こうとしないじゃないか！」",
            "「……（息苦しさに言葉を失い、視線を逸らして黙り込む）」",
        ]
    elif aph_lvl < 0:
        emo_init = "troubled"
        forced_bgm_mood = "tense_argument"
        narration = (
            f"どこか張り詰めた空気の『{matched_bg_name}』で、{cname}は腕を組んで冷ややかな視線をこちらへ向けている。"
            f"些細なすれ違いからすっかり機嫌を損ねてしまい、距離は普段よりずっと遠く感じられた。"
        )
        dialogue = f"「……ふーん、やっと来たのね、{pname}。今のあなたと穏やかに話せる気分じゃないのだけれど…何か用かしら？」"
        choices = [
            f"「機嫌を損ねてしまってごめん。ちゃんと{cname}と話したくて来たんだ」",
            "「何か気に障ることをしたなら教えてほしい、直したいんだ」",
            "「そんなにカリカリしなくてもいいじゃないか、大げさだよ」",
            "「……（空気に呑まれて無言で立ち尽くす）」",
        ]
    elif aph_lvl >= 70:
        emo_init = "blush"
        prefer_blush_init = True
        forced_bgm_mood = "climax_confession"
        forced_live_filter = "pastel"
        narration = (
            f"柔らかな光に包まれた『{matched_bg_name}』で、{cname}は頬を真っ赤に染めながら{pronoun}のすぐ隣まで寄り添っている。"
            f"すでに愛と信頼で満ち溢れた熱い視線が——あと一言、永遠の誓いを待ちわびていた。"
        )
        dialogue = (
            f"「……ねぇ、{pname}っ♡ こんなに近くにいても、もっと触れたいくらい大好きなの……。 "
            f"もう心の準備はとっくにできてるわ。あなたの口から、一生一緒にいるって誓いの言葉を聞かせて……？」"
        )
        choices = [
            f"「{cname}、愛してる。{pronoun}と結婚してほしい——今すぐ幸せな結婚式を挙げよう！」",
            f"「ずっと一生、{cname}の隣を守り抜くと誓うよ。正式に夫婦になってくれないか？」",
            f"「真っ赤な顔が可愛すぎて…ぎゅっと抱きしめてもいい？」",
            f"「こんな夢みたいな時間、絶対に終わらせないよ。愛してる、{cname}」",
        ]
    elif aph_lvl > 0:
        emo_init = "blush"
        prefer_blush_init = True
        forced_bgm_mood = "sweet_romance"
        narration = f"穏やかで甘い風が吹き抜ける『{matched_bg_name}』で、{cname}は{pronoun}の姿を見つけるなり、ぱっと顔を輝かせて頬を染めながら駆け寄ってきた。"
        dialogue = f"「あっ、{pname}！ なんだか今日はすごく会いたかったの……えへへ、もう少し私のそばに来てくれない？」"
        choices = [
            f"「{pronoun}も{cname}に会いたかったよ。隣に行ってもいい？」",
            f"「今日の{cname}、いつも以上にすごく可愛いね」",
            "「よかったらこのまま二人きりでゆっくり散歩しようか」",
            "「急にどうしたの？ なんだか嬉しそうだね」",
        ]
    else:
        narration = f"「んっ…」{pronoun}がふと目を覚ますと、幻想的な『{matched_bg_name}』の景色が広がっていた。戸惑う{pronoun}の前に、{cname}が姿を現す。"
        if "こいし" in cname:
            dialogue = "「わぁ、見かけない人！ ねえねえ、あなた地上から迷い込んできたの？ わたし古明地こいしっていうの、あなたの名前も教えてよ！」"
        elif "魔理沙" in cname:
            dialogue = "「おっと、こんな森の中で見かけない顔だな。お前、外の世界から迷い込んだ人間か？」"
        elif "霊夢" in cname or "靈夢" in cname:
            dialogue = "「あれ、あんた…見かけない顔ね。外来人かしら？ こんな境内で寝転がって、いったい何者なの？」"
        else:
            dialogue = f"「あら、見かけない顔ね。こんな『{matched_bg_name}』まで迷い込んでくるなんて珍しいじゃない…まずはあなたの名前を聞かせてもらえる？」"
        choices = [
            f"「{pronoun}は{pname}です。ここはどこなのか教えてもらえますか？」",
            "「すごく綺麗な場所…そして君も素敵だね」",
            "「人に名前を聞く前に自分から名乗ったらどうだい？」",
            "「……（警戒して無言で距離を取る）」",
        ]
    wav_b64, v_mode = ("", "")
    if body.get("voice_enabled", True):
        wav_b64, v_mode = _try_local_serif_maker_synth(ch, "", dialogue, {"pause_top_ms": 50, "pause_end_ms": 170})

    init_bgm_m = forced_bgm_mood or infer_default_bgm_mood_for_scene(cname, bg_kw, init_tod, emo_init, init_aff, 0)
    return {
        "turn_index": 0,
        "narration": narration,
        "speaker_name": cname,
        "speaker_color": ch.get("theme_color", "#1e3a8a"),
        "dialogue": dialogue,
        "aquestalk_koe": "",
        "voice_engine_mode": v_mode,
        "emotion": emo_init,
        "prefer_blush": prefer_blush_init,
        "background": {"bg_id": matched_bg_id, "name": matched_bg_name, "keyword": bg_kw, "time_of_day": init_tod},
        "stage_direction": {
            "distance_preset": "very_close" if aph_lvl >= 70 else ("slightly_far" if aph_lvl <= 0 else "close"),
            "narration_scale": 1.08 if aph_lvl >= 70 else (0.86 if aph_lvl <= 0 else 0.96),
            "dialogue_scale": 1.24 if aph_lvl >= 70 else (0.94 if aph_lvl <= -60 else (0.98 if aph_lvl <= 0 else 1.12)),
            "offset_x": 0.0,
            "offset_y": 2.5 if aph_lvl >= 70 else 0.5,
            "origin_y_pct": 35 if aph_lvl >= 70 else 60,
            "narration_motion": "step_closer" if aph_lvl >= 70 else "slide_in_right",
            "dialogue_motion": "sway_gentle" if aph_lvl >= 70 else ("shake_angry" if aph_lvl <= -60 else "head_tilt"),
            "transition_ms": 680,
            "screen_effect": "sparkle_glow" if aph_lvl >= 70 else ("dark_vignette" if aph_lvl <= -60 else ("warm_bloom" if aph_lvl > 0 else "none")),
            "bg_zoom": 1.04 if aph_lvl >= 70 else 1.02,
            "bg_blur_px": 0.0,
            "se_cues": [
                {"se_id": "footsteps_walk", "trigger": "narration", "delay_ms": 0, "volume": 0.7},
                {"se_id": "sparkle_twinkle" if aph_lvl >= 70 else ("angry_boom" if aph_lvl <= -60 else "question_pon"), "trigger": "dialogue", "delay_ms": 80, "volume": 0.65},
            ],
        },
        "tachie_studio_direction": (lambda _tl: {
            "variation": "通常",
            "preset": _tl[0]["preset"] if _tl else "通常",
            "narration_eyes": "普通目",
            "narration_mouth": "口閉じ",
            "eyes": _tl[0]["eyes"] if _tl else "普通目",
            "mouth": _tl[0]["mouth"] if _tl else "小口開け",
            "talking_open_mouth": _tl[0]["talking_open_mouth"] if _tl else "大口開け",
            "brow": _tl[0]["brow"] if _tl else "普通",
            "manpu_effects": _tl[0]["manpu_effects"] if _tl else (["顔影", "青ざめ"] if aph_lvl <= -60 else (["赤面", "ハート"] if aph_lvl >= 70 else ["？"])),
            "expression_timeline": _tl,
            "live_filter": forced_live_filter,
            "temperature": -24 if aph_lvl <= -60 else (16 if aph_lvl >= 70 else 0),
            "flip_h": False,
        })(build_or_normalize_expression_timeline(dialogue, None, emo_init, prefer_blush_init, init_aff, 0)),
        "bgm_direction": (lambda _m, _cat, _loc: {
            "bgm_id": _loc["bgm_id"] if _loc else "",
            "bgm_mood": _m,
            "bgm_action": "select_local" if _loc else ("generate_ai_bgm" if high_perf else "select_builtin"),
            "bgm_title": _loc["name"] if _loc else _cat["title"],
            "bgm_prompt_en": f"Touhou Project style serene instrumental BGM at {bg_kw} ({cname}), mood {_m}, lead {_cat['lead']}",
            "tempo_bpm": _cat["tempo"],
            "musical_scale": _cat["scale"],
            "lead_instrument": _cat["lead"],
            "selection_reason": f"導入舞台『{matched_bg_name}』に合うBGMを選択",
            "should_generate_ai_bgm": bool(high_perf and not _loc),
            "ai_bgm_model": (
                f"ollama:{local_model_lbl}+touhou_composer"
                if (use_local_llm and high_perf and not _loc)
                else ("lyria-3-clip-preview" if (high_perf and not _loc) else f"builtin_synth:{_cat['lead']}")
            ),
        })(
            init_bgm_m,
            BUILTIN_BGM_CATALOG.get(init_bgm_m, BUILTIN_BGM_CATALOG["calm_shrine"]),
            match_client_bgm_track(body.get("available_bgm_tracks") or [], keyword=bg_kw, mood=init_bgm_m)[0],
        ),
        "ai_orchestration": {
            "high_perf_mode": high_perf,
            "dialogue_model": f"ollama:{local_model_lbl}" if use_local_llm else "prologue_canon",
            "dialogue_model_label": f"ローカルLLM ({local_model_lbl})" if use_local_llm else ("原作準拠プロローグ" if aph_lvl == 0 else f"媚薬プロローグ ({aph_lvl:+d}%)"),
            "thinking_level": ("medium" if high_perf else "local") if use_local_llm else "medium",
            "router_source": ("local_llm_high_perf" if high_perf else "local_llm") if use_local_llm else "standard",
            "router_reason": (
                (
                    f"🌟 ローカルLLM 高性能リアリティモード ({local_model_lbl}) で開始（API課金 ¥0・画面読取/PSD立ち絵/ボイス/作曲連動）"
                    if high_perf
                    else f"Ubuntu ローカルLLM ({local_model_lbl}) モードで開始（API課金 ¥0）"
                )
                if use_local_llm else ""
            ),
            "image_model": "local_assets" if use_local_llm else "none",
            "bgm_audio_model": (
                f"ollama:{local_model_lbl}+touhou_composer"
                if (use_local_llm and high_perf)
                else ("lyria-3-clip-preview" if high_perf else "builtin_synth")
            ),
            "se_audio_model": "builtin_hybrid",
            "screen_analysis_note": (
                "プロローグ開始（初期親密度15%）。選択肢により親密度が大きく乱高下します。"
                if aph_lvl == 0
                else f"媚薬設定 {aph_lvl:+d}%（{aph_info['short_label']}）で開始。初期親密度 {init_aff}%（{init_stage_lbl}）。{aph_info['summary']}"
            ),
            "affection_reason": (
                "初対面のため初期値 15%"
                if aph_lvl == 0
                else f"媚薬設定 {aph_lvl:+d}%（{aph_info['short_label']}）により初期親密度 {init_aff}%"
            ),
        },
        "choices": choices[:4] if high_perf else choices[:3],
        "affection": init_aff,
        "affection_delta": 0,
        "relationship_stage": init_stage_lbl,
        "aphrodisiac_level": aph_lvl,
        "active_personality_ids": [],
        "active_personality_names": [],
        "personality_mode": "auto",
        "is_wedding_goal": False,
        "audio_wav_base64": wav_b64,
    }


def standalone_turn_scene(body: Dict[str, Any]) -> Dict[str, Any]:
    cat = load_standalone_catalog()
    ch = find_char_in_catalog(str(body.get("char_id", "reimu")))
    all_p = {int(p["id"]): p for p in cat.get("personalities", [])}
    use_local_llm = str(body.get("ai_mode") or "local_llm") in ("local_llm", "apikey")
    local_llm_url = str(body.get("local_llm_url") or DEFAULT_LOCAL_LLM_URL).strip()
    local_llm_model = str(body.get("local_llm_model") or "").strip()
    tpu_auto_launch = bool(body.get("tpu_auto_launch", False))
    api_key = ""  # Gemini APIキー機能は廃止
    high_perf = bool(body.get("high_perf_mode") and use_local_llm)
    choice = str(body.get("selected_choice") or "")
    offered = body.get("offered_choices") or []
    turn_idx = int(body.get("turn_index", 1))
    cur_aff = int(body.get("current_affection", 15))
    aph_lvl = clamp_aphrodisiac_level(body.get("aphrodisiac_level", 0))
    prev_ids = [int(x) for x in (body.get("active_personality_ids") or []) if int(x) in all_p][:2]
    p_mode = str(body.get("personality_mode") or "auto")
    pin_ids = [int(x) for x in (body.get("pinned_personality_ids") or []) if int(x) in all_p][:2]
    custom_note = str(body.get("custom_personality_note") or "").strip()
    bgs = body.get("available_backgrounds") or []
    screen_b64 = str(body.get("screen_snapshot_b64") or "")[:130000] if high_perf else ""
    tachie_caps = body.get("tachie_capabilities") or {}
    ui_state = body.get("ui_screen_state") or {}

    chosen_model, chosen_think, route_reason = (
        _standalone_route_model_and_thinking(choice, cur_aff, turn_idx)
        if high_perf else ("gemini-4-hydrogen", "low", "標準モード")
    )
    used_model = chosen_model

    parsed: Optional[Dict[str, Any]] = None
    turn_usage_events: List[Dict[str, Any]] = []
    if use_local_llm:
        cur_stage = stage_for_affection_standalone(cur_aff, aph_lvl)
        pname_loc = str(body.get("player_name") or "旅人")
        pgender_code = str(body.get("player_gender") or "M")
        pgender_lbl = "男性（一人称は『僕』、女性語・〜わ・〜かしら・あたし・あたい禁止）" if pgender_code == "M" else "女性（一人称は『私』）"
        local_threads = max(2, min(8, int(body.get("local_llm_threads") or 4)))
        eff_loc_model = local_llm_model
        if not eff_loc_model:
            _l_info = list_local_llm_models_sync(local_llm_url)
            if _l_info.get("ok") and _l_info.get("models"):
                eff_loc_model = str(
                    (_l_info.get("recommended_high_perf_model") if high_perf else _l_info.get("recommended_model"))
                    or _l_info.get("recommended_model")
                    or _l_info["models"][0]["name"]
                )
        is_think_loc = _is_thinking_local_model(eff_loc_model)
        is_vis_loc = _is_vision_local_model(eff_loc_model)
        raw_img_loc = _strip_data_url_b64_sync(screen_b64) if (high_perf and is_vis_loc) else ""
        attached_img_loc = bool(raw_img_loc)
        think_lvl_loc, enable_think_loc, think_reason_loc = _route_local_llm_thinking_sync(
            eff_loc_model, choice, cur_aff, turn_idx, aph_lvl, high_perf
        )
        # 静的システムプロンプト（ターン毎に変化させないことでKVキャッシュヒット率を最大化）
        if high_perf:
            sys_local = (
                "あなたは『東方Project恋愛シミュレーター【高性能リアリティモード】』の日本語専用・統合演出脚本AI。"
                "必ず自然な日本語（ひらがな・カタカナ・日本の漢字）のみでJSONを返す。中国語（簡体字）や英語の地の文/セリフは1文字も禁止。\n"
                f"ヒロイン: {ch['name']}（{ch.get('canon_profile','')[:160]}）\n"
                f"プレイヤー: {pname_loc}（{pgender_lbl}）\n"
                "厳守ルール:\n"
                "- screen_analysis_note: 画面（立ち絵・表情・背景・UI親密度）や直前会話の空気感を35文字以内の日本語で分析。\n"
                f"- heroine_action: {ch['name']}の微細な仕草・視線・距離感の変化を45文字以内の日本語の地の文1〜2文で描写（セリフ禁止、前回コピー禁止）。\n"
                f"- heroine_dialogue: {ch['name']}本人の日本語セリフのみを「」付きで1〜3文（原作口調厳守）。\n"
                "- affection_delta: 整数(-35〜+30)。毎回プラス査定は禁止！失礼・無神経・地雷踏みは -35〜-10 へ急降下、心に響く選択は +15〜+30 へ急上昇。\n"
                "- affection_reason: 親密度変動の心理的理由を30文字以内の日本語で明記。\n"
                f"- player_reply_choices: プレイヤー({pname_loc})が次に返す日本語の返答選択肢を【4個】（各「」付き10〜26文字。好感度が上がる選択肢と罠/地雷選択肢を混在、必ずプレイヤー視点の口調）。\n"
                "- tachie_studio_direction / voice_maker_direction / stage_direction / bgm_direction: 衣装差分・表情・漫符・フィルター・ボイス話速/音程/エフェクト・BGMムードを感情に忠実連動。\n"
                "- tpu_assist_request: 通常は \"none\"。新規の特別な背景イラスト生成が必要なときのみ \"generate_bg\"、特別なBGM作曲が必要なときのみ \"generate_bgm\" を指定し、tpu_assist_prompt に英語プロンプトを記入。\n"
                "- is_wedding_goal: 親密度92以上のプロポーズ成功時のみtrue。"
            )
        else:
            sys_local = (
                "あなたは『東方Project恋愛シミュレーター』の日本語専用脚本AI。必ず自然な日本語（ひらがな・カタカナ・日本の漢字）のみでJSONを返す。中国語（簡体字）や英語は1文字も禁止。\n"
                f"ヒロイン: {ch['name']}（{ch.get('canon_profile','')[:110]}）\n"
                f"プレイヤー: {pname_loc}（{pgender_lbl}）\n"
                "厳守ルール:\n"
                f"- heroine_action: {ch['name']}の表情・仕草を25文字以内の日本語の地の文1文で書く（セリフ禁止、前回と同じ文禁止）。\n"
                f"- heroine_dialogue: {ch['name']}本人の日本語の返答セリフのみを「」付きで1〜2文（口調厳守。プレイヤーの一人称や前回のセリフのコピー禁止）。\n"
                "- affection_delta: 整数（丁寧・共感・好意は +5〜+18、普通は +1〜+5、失礼・無神経な時だけ -15〜-5）。\n"
                f"- player_reply_choices: プレイヤー（{pname_loc}）が次に{ch['name']}へ返す短い日本語の返答セリフを3個（各「」付き10〜24文字。必ずプレイヤー視点の口調で書き、{ch['name']}のセリフや女性語尾を絶対に入れない）。\n"
                "- is_wedding_goal: 親密度92以上のプロポーズ成功時のみtrue。"
            )
            if is_think_loc:
                sys_local += (
                    '\n出力JSON形式例（必ず日本語のみ・JSONオブジェクト1個のみ出力）:\n'
                    '{"heroine_action":"相手の言葉を聞いて嬉しそうに微笑んだ。","heroine_dialogue":"「ふふん、そう言われると悪い気はしないわね！ もっと話そうよ」","emotion":"smile","affection_delta":8,"player_reply_choices":["「そう言ってもらえて嬉しいよ」","「ここのこと、もう少し教えてくれる？」","「よかったら少し散歩しない？」"],"is_wedding_goal":false}'
                )
        local_msgs: List[Dict[str, Any]] = [{"role": "system", "content": sys_local}]
        hist_list = body.get("history") or []
        for h in hist_list[-(6 if high_perf else 4):]:
            if h.get("player_choice"):
                hpc = str(h["player_choice"]).strip()
                hpc_bad, _ = _detect_non_japanese_text(hpc)
                if not hpc_bad and not _is_broken_or_placeholder_text(hpc):
                    local_msgs.append({"role": "user", "content": f"プレイヤー({pname_loc}): {hpc}"})
            if h.get("dialogue") or h.get("narration"):
                hn = _sanitize_local_llm_line(h.get("narration", ""))[:90]
                hd = _sanitize_local_llm_line(h.get("dialogue", ""))[:130]
                if _detect_non_japanese_text(hn)[0] or _is_broken_or_placeholder_text(hn):
                    hn = ""
                if _detect_non_japanese_text(hd)[0] or _is_broken_or_placeholder_text(hd):
                    hd = ""
                if hn or hd:
                    local_msgs.append({"role": "assistant", "content": f"情景: {hn}\n{ch['name']}: {hd}"})
        lang_guard_loc = (
            "\n【絶対厳守】中国語（簡体字）・英語は一切使わず、すべての日本語項目を自然な日本語だけで書き、JSONオブジェクト1個のみを出力してください。"
            if (is_think_loc or high_perf) else ""
        )
        aph_compact_loc = build_aphrodisiac_prompt_section_standalone(aph_lvl, ch["name"], pname_loc, cur_aff, compact=True)
        hp_lines_loc: List[str] = []
        if high_perf:
            if isinstance(tachie_caps, dict) and tachie_caps:
                hp_lines_loc.append("立ち絵PSD情報: " + json.dumps(tachie_caps, ensure_ascii=False)[:360])
            if isinstance(ui_state, dict) and ui_state:
                hp_lines_loc.append("画面UI状態: " + json.dumps(ui_state, ensure_ascii=False)[:240])
            if attached_img_loc:
                hp_lines_loc.append("※添付のシミュレーター画面スクリーンショットを視覚的に読み取り、screen_analysis_note と全演出を出力せよ。")
        user_entry_loc: Dict[str, Any] = {
            "role": "user",
            "content": (
                f"【T{turn_idx} / 親密度{cur_aff}%({cur_stage}) / 性格:{p_mode} {custom_note[:24]}"
                + (f" / 媚薬:{aph_lvl:+d}%" if aph_lvl != 0 else "")
                + "】\n"
                + ("\n".join(hp_lines_loc) + "\n" if hp_lines_loc else "")
                + f"プレイヤー({pname_loc})の発言: {choice}\n"
                + f"上記に対する{ch['name']}の新しい日本語の反応と、次にプレイヤー({pname_loc})が返す日本語の返答選択肢{'4個' if high_perf else '3個'}(player_reply_choices)をJSONで出力。"
                + aph_compact_loc
                + lang_guard_loc
            ),
        }
        if attached_img_loc:
            user_entry_loc["images"] = [raw_img_loc]
        local_msgs.append(user_entry_loc)
        parsed, used_lm, local_uc = _call_local_llm_chat_sync(
            local_llm_url,
            eff_loc_model,
            local_msgs,
            num_thread=local_threads,
            use_dialogue_schema=True,
            high_perf_mode=high_perf,
            enable_thinking=enable_think_loc,
            has_images=attached_img_loc,
        )
        tpu_req = str(parsed.get("tpu_assist_request") or "none").strip()
        tpu_prompt = str(parsed.get("tpu_assist_prompt") or "").strip()
        tpu_triggered_note = ""
        if tpu_auto_launch and tpu_req in ("generate_bg", "generate_bgm", "deep_dialogue"):
            try:
                from tpu_bridge import submit_tpu_job_and_wait
                tpu_task = "image" if tpu_req == "generate_bg" else ("audio" if tpu_req == "generate_bgm" else "text")
                q_res = submit_tpu_job_and_wait(
                    task_type=tpu_task,
                    prompt=tpu_prompt or f"Touhou Project {ch['name']} scene: {choice}",
                    project=str(body.get("tpu_project") or ""),
                    zone=str(body.get("tpu_zone") or ""),
                    tpu_name=str(body.get("tpu_name") or ""),
                    bucket=str(body.get("tpu_bucket") or ""),
                    wait_seconds=0.0,  # ターン応答を止めずにTPUをオンデマンド起動＆ジョブ投入
                    auto_start=True,
                )
                if q_res.get("ok"):
                    tpu_triggered_note = f"・☁️Cloud TPU({tpu_req})オンデマンド起動済(job:{q_res.get('job_id')})"
            except Exception:
                pass
        used_model = f"ollama:{used_lm}"
        chosen_think = think_lvl_loc
        vis_tag_loc = "👁️Vision画面読取＋" if attached_img_loc else ("📊UI状態読取＋" if high_perf else "")
        route_reason = (
            f"🌟 高性能リアリティ ({used_lm} / {local_threads}T / {vis_tag_loc}{think_reason_loc}{tpu_triggered_note}・API課金 ¥0)"
            if high_perf
            else f"Ubuntu ローカルLLM ({used_lm} / {local_threads}T) でオフライン生成（API課金 ¥0）"
        )
        raw_nar = _sanitize_local_llm_line(parsed.get("heroine_action") or parsed.get("narration") or "")
        raw_dlg = _sanitize_local_llm_line(parsed.get("heroine_dialogue") or parsed.get("dialogue") or "")
        raw_loc_choices = [_sanitize_local_llm_choice(c) for c in (parsed.get("player_reply_choices") or parsed.get("choices") or [])]

        tr_batch = translate_texts_to_japanese_sync([raw_nar, raw_dlg, *raw_loc_choices], char_name=ch["name"], player_name=pname_loc)
        tr_items = tr_batch.get("items") or []
        nar_tr = tr_items[0] if len(tr_items) > 0 else {"original": raw_nar, "translated": raw_nar, "was_translated": False}
        dlg_tr = tr_items[1] if len(tr_items) > 1 else {"original": raw_dlg, "translated": raw_dlg, "was_translated": False}
        ch_trs = tr_items[2:] if len(tr_items) > 2 else []

        clean_nar = _polish_translated_japanese(nar_tr.get("translated") or raw_nar, char_name=ch["name"], player_name=pname_loc, is_dialogue=False)
        clean_dlg = _polish_translated_japanese(dlg_tr.get("translated") or raw_dlg, char_name=ch["name"], player_name=pname_loc, is_dialogue=True)
        nar_original = str(nar_tr.get("original") or "") if nar_tr.get("was_translated") else ""
        dlg_original = str(dlg_tr.get("original") or "") if dlg_tr.get("was_translated") else ""

        prev_dlg = str((hist_list[-1].get("dialogue") if hist_list else "") or "").strip()
        prev_nar = str((hist_list[-1].get("narration") if hist_list else "") or "").strip()
        if (
            not clean_nar
            or _detect_non_japanese_text(clean_nar)[0]
            or _is_broken_or_placeholder_text(clean_nar)
            or clean_nar.startswith(("「", "『"))
            or (prev_nar and clean_nar == prev_nar)
            or re.search(r"僕は|僕が|あたい|あたし|んだよ|ねえんだ|のか[？?]|だよ[！!。]", clean_nar)
        ):
            clean_nar = f"{ch['name']}はこちらの言葉を聞いて、表情をわずかに動かした。"
            nar_original = ""
        if (
            not clean_dlg
            or _detect_non_japanese_text(clean_dlg)[0]
            or _is_broken_or_placeholder_text(clean_dlg)
            or len(clean_dlg.strip("「」『』 ")) < 4
            or (prev_dlg and clean_dlg.strip("「」『』") == prev_dlg.strip("「」『』"))
            or (pgender_code == "M" and ch.get("gender", "W") != "M" and re.search(r"僕(?:は|の|を|が|に|も|だ|って)", clean_dlg))
        ):
            clean_dlg = _build_char_fallback_dialogue(ch, pname_loc, str(parsed.get("emotion") or "normal"), turn_idx)
            dlg_original = ""
        elif not clean_dlg.startswith(("「", "『")):
            clean_dlg = f"「{clean_dlg.strip('「」『』')}」"
        parsed["narration"] = clean_nar
        parsed["dialogue"] = clean_dlg
        parsed.setdefault("bg_action", "keep")
        parsed.setdefault("bg_id", str(body.get("current_bg_id") or ""))
        parsed.setdefault("bg_keyword", str(ch.get("default_bg_keyword") or "幻想郷"))
        parsed.setdefault("prefer_blush", str(parsed.get("emotion") or "") == "blush" or cur_aff >= 65)
        avoid_set = {str(x).strip() for x in offered} | {str(h.get("player_choice") or "").strip() for h in hist_list[-4:]}
        clean_chs: List[str] = []
        clean_chs_orig: List[str] = []
        for idx_c, raw_c in enumerate(raw_loc_choices):
            c_item = ch_trs[idx_c] if idx_c < len(ch_trs) else {"original": raw_c, "translated": raw_c, "was_translated": False}
            cc = _sanitize_local_llm_choice(_polish_translated_japanese(c_item.get("translated") or raw_c, char_name=ch["name"], player_name=pname_loc, is_dialogue=True))
            if not cc or cc in clean_chs or cc in avoid_set:
                continue
            if _detect_non_japanese_text(cc)[0] or _is_broken_or_placeholder_text(cc):
                continue
            if _is_invalid_player_choice(cc, pgender_code, pname_loc, ch["name"]):
                continue
            clean_chs.append(cc)
            clean_chs_orig.append(str(c_item.get("original") or "") if c_item.get("was_translated") else "")
        loc_target_c = 4 if high_perf else 3
        if len(clean_chs) < loc_target_c:
            for fl in _build_contextual_player_choices(ch["name"], pgender_code, str(parsed.get("emotion") or "normal"), cur_aff, turn_idx, avoid_set | set(clean_chs)):
                if len(clean_chs) >= loc_target_c:
                    break
                clean_chs.append(fl)
                clean_chs_orig.append("")
        parsed["choices"] = clean_chs[:loc_target_c]
        any_vis_tr = bool(nar_original or dlg_original or any(clean_chs_orig))
        parsed["translation_info"] = {
            "translated": any_vis_tr,
            "engine": str(tr_batch.get("engine") or "none") if any_vis_tr else "none",
            "source_lang": str(tr_batch.get("source_lang") or "ja") if any_vis_tr else "ja",
            "narration_original": nar_original,
            "dialogue_original": dlg_original,
            "choices_original": clean_chs_orig,
        }
        if any_vis_tr:
            route_reason += f"・自動日本語翻訳適用 ({parsed['translation_info']['source_lang']}→ja)"
        turn_usage_events.append({
            "event_id": "uev_" + uuid.uuid4().hex[:12],
            "ts": int(time.time()),
            "category": "dialogue",
            "model": used_model,
            "model_label": f"ローカルLLM ({used_lm})",
            "input_tokens": int(local_uc.get("input_tokens") or 0),
            "cached_tokens": 0,
            "output_tokens": int(local_uc.get("output_tokens") or 0),
            "thinking_tokens": 0,
            "images_generated": 0,
            "audio_clips_generated": 0,
            "cost_usd": 0.0,
            "note": f"ローカルLLM対話 ({used_lm})",
        })
    elif api_key:
        bg_summary = ", ".join(f"{b.get('bg_id')}:{b.get('name')}" for b in bgs[:100]) or "ローカル背景なし(generate_ai推奨)"
        pers_summary = ", ".join(f"{pid}:{p['name']}" for pid, p in list(all_p.items())[:50])
        tachie_summary = json.dumps(tachie_caps, ensure_ascii=False)[:650] if high_perf else ""
        aph_prompt_api = build_aphrodisiac_prompt_section_standalone(aph_lvl, ch["name"], str(body.get("player_name", "旅人")), cur_aff, compact=False)
        sys_prompt = (
            f"あなたは東方Project恋愛シミュレーター統合AIです。ヒロイン:{ch['name']} ({ch.get('canon_profile','')}) / "
            f"プレイヤー:{body.get('player_name','旅人')} / 現在親密度:{cur_aff}/100 / 性格モード:{p_mode} {custom_note}\n"
            f"【重要】選んだ選択肢の空気感・礼儀・距離感・地雷に応じて affection_delta を -35 〜 +30 の範囲でリアルに乱高下させてください（毎回プラス査定は禁止！失礼・無神経・早すぎる接触は -12〜-30 の急降下、心に響く選択は +18〜+30 の急上昇）。自由記述は廃止されているため choices({'4個' if high_perf else '3個'})に魅力的な選択肢と罠の選択肢を混ぜてください。\n"
            f"{aph_prompt_api}\n"
            f"表情emotionでは、片目を閉じたウィンク表情(wink: いたずらっぽい笑顔・からかい・内緒話・チャーミングなアピール等)も自然に使えます。\n"
            f"モーションでは、ゆっくりと髪や全身が左右に小さく揺れる `sway_slow` (narration_motion/dialogue_motion または常時併用の idle_motion: 'sway_slow') もリラックス・そよ風・優しい会話・ウィンク時などに活用できます。\n"
            f"背景候補: {bg_summary}\n性格50種: {pers_summary}\n"
            + (f"立ち絵スタジオPSD情報: {tachie_summary}\nUI状態: {json.dumps(ui_state, ensure_ascii=False)[:600]}" if high_perf else "")
        )

        user_prompt = (
            f"提示選択肢:{json.dumps(offered, ensure_ascii=False)}\n選ばれた選択肢:『{choice}』\n"
            "次のキーを持つJSONのみで応答してください: narration, dialogue, aquestalk_koe, emotion(normal/smile/wink/question/blush/angry/surprised/sad/troubled/smug/yandere), "
            "prefer_blush, bg_action(keep/select_local/generate_ai), bg_id, bg_keyword, bg_time_of_day(day/evening/night), suggest_new_bg_prompt, "
            "affection_delta(-35〜30), affection_reason, selected_personality_ids, personality_shift_reason, "
            "stage_direction(distance_preset, narration_scale, dialogue_scale, narration_motion, dialogue_motion, idle_motion[none/sway_slow], screen_effect, se_cues), "
            "tachie_studio_direction(variation, preset, narration_eyes, narration_mouth, eyes, mouth, talking_open_mouth, brow, manpu_effects, expression_timeline:[{clause_text,emotion,preset,eyes,mouth,brow,manpu_effects,motion}], live_filter, temperature, flip_h), "
            "voice_maker_direction(spd_delta, fsc_delta, vol_delta, acc_delta, boyomi, pause_top_ms, pause_end_ms, effect, segments[dialogue冒頭から最後の単語まで100%省略せず分割]), "
            "bgm_direction(bgm_action[keep/select_local/select_builtin/generate_ai_bgm], bgm_id, bgm_mood, bgm_title, bgm_prompt_en, tempo_bpm, musical_scale, lead_instrument[piano/flute/koto/strings/musicbox/zun_brass], selection_reason), screen_analysis_note, choices, is_wedding_goal"
        )

        attempt_plan = [(chosen_model, chosen_think, 26.0)]
        if chosen_model not in ("gemini-4-argon", "gemini-4-hydrogen"):
            attempt_plan.append(("gemini-4-argon", "low", 18.0))
        if chosen_model != "gemini-4-hydrogen":
            attempt_plan.append(("gemini-4-hydrogen", "low", 14.0))

        gc_contents: List[Dict[str, Any]] = []
        for h in (body.get("history") or [])[-5:]:
            if h.get("player_choice"):
                gc_contents.append({"role": "user", "parts": [{"text": h["player_choice"]}]})
            if h.get("dialogue"):
                gc_contents.append({"role": "model", "parts": [{"text": f"{h.get('narration','')}\n{h['dialogue']}"}]})
        gc_parts: List[Dict[str, Any]] = []
        if screen_b64:
            gc_parts.append({"inlineData": {"mimeType": "image/jpeg", "data": screen_b64}})
        gc_parts.append({"text": user_prompt})
        gc_contents.append({"role": "user", "parts": gc_parts})

        last_api_err = ""
        deadline = time.monotonic() + 50.0
        for m, step_lvl, t_sec in attempt_plan:
            rem = deadline - time.monotonic()
            if rem < 8.0 and m != "gemini-4-hydrogen":
                continue
            st_g, d_g = _http_post_json(
                f"{GEMINI_API_BASE}/models/{m}:generateContent?key={api_key}",
                {
                    "systemInstruction": {"parts": [{"text": sys_prompt}]},
                    "contents": gc_contents,
                    "generationConfig": {
                        "temperature": 0.85,
                        "maxOutputTokens": 8192,
                        "responseMimeType": "application/json",
                        "thinkingConfig": {"thinkingLevel": step_lvl.upper()},
                    },
                },
                timeout=min(t_sec, max(11.0, rem)),
            )
            if st_g == 200:
                try:
                    parts = ((d_g.get("candidates") or [{}])[0].get("content") or {}).get("parts") or []
                    txt = [p["text"] for p in parts if isinstance(p.get("text"), str) and not p.get("thought")][-1]
                    parsed = json.loads(txt.strip().strip("`").removeprefix("json").strip())
                    used_model = m
                    chosen_think = step_lvl
                    u_cnt = extract_gemini_usage_counts(d_g, fallback_in_text=f"{sys_prompt}\n{user_prompt}", fallback_out_text=txt, has_image=bool(screen_b64))
                    turn_usage_events.append(build_api_usage_event("dialogue", m, u_cnt, note=f"会話生成 (思考:{step_lvl.upper()})"))
                    break
                except Exception as exc:
                    last_api_err = f"JSON解析エラー: {exc}"
            else:
                err_msg_g = ((d_g.get("error") or {}).get("message") if isinstance(d_g.get("error"), dict) else d_g.get("error")) or f"HTTP {st_g}"
                last_api_err = f"Gemini API ({m}): {err_msg_g}"
                if st_g in (0, 401, 403):
                    break

        if not parsed:
            raise RuntimeError(f"Gemini APIとの通信に失敗しました（{last_api_err or 'ネットワーク接続またはAPIキーをご確認ください'}）")

    if not parsed:
        if aph_lvl >= 70:
            wed_kw = ("結婚", "プロポーズ", "一生", "永遠", "誓", "夫婦", "愛して", "大好き", "抱きしめ", "幸せ")
            is_cheat_wed = any(k in choice for k in wed_kw) or cur_aff >= 85
            parsed = {
                "narration": f"桜の光が満ちる幻想郷の社で、{ch['name']}は真っ白な装いで涙ぐみ、{body.get('player_name','あなた')}の手をぎゅっと握りしめた。",
                "dialogue": f"「はいっ……喜んで！ {body.get('player_name','あなた')}、ずっとこの瞬間を待っていたの。永遠に一緒に幸せになろうね♡」",
                "emotion": "blush",
                "prefer_blush": True,
                "bg_action": "keep",
                "bg_id": str(body.get("current_bg_id") or ""),
                "bg_keyword": ch.get("default_bg_keyword", "博麗神社"),
                "bg_time_of_day": "day",
                "suggest_new_bg_prompt": "",
                "affection_delta": 30,
                "affection_reason": f"媚薬 +{aph_lvl}% のあとひと押しで永遠の誓いが成立！",
                "selected_personality_ids": [8, 4],
                "personality_shift_reason": "永遠の愛を誓い合い『一途系・デレデレ』へ到達",
                "stage_direction": {
                    "distance_preset": "hug_closeup",
                    "narration_scale": 1.18,
                    "dialogue_scale": 1.38,
                    "narration_motion": "step_closer",
                    "dialogue_motion": "hug_surge",
                    "screen_effect": "sparkle_glow",
                    "se_cues": [{"se_id": "sparkle_twinkle", "trigger": "dialogue", "delay_ms": 60, "volume": 0.85}],
                },
                "choices": [] if is_cheat_wed else [f"「{ch['name']}、結婚しよう！」", "「一生そばにいてほしい」", "「愛してるよ」"],
                "is_wedding_goal": is_cheat_wed,
            }
        elif aph_lvl <= -60:
            sincere_hit = any(k in choice for k in ("謝", "ごめん", "説明", "向き合", "誤解", "罰", "申し訳"))
            parsed = {
                "narration": (
                    f"必死の弁明に、{ch['name']}は冷たく目を細めたまま沈黙を続けた。怒りと疑念はまだ消えず、張り詰めた空気は重苦しい。"
                    if sincere_hit else f"『{choice}』という返答に、{ch['name']}の瞳から光が消え、絶望と激しい怒りが場を凍りつかせた。"
                ),
                "dialogue": (
                    f"「……口だけなら何とでも言えるわよ、{body.get('player_name','あなた')}。裏切られた傷が簡単な言葉で消えると思っているの？」"
                    if sincere_hit else "「……もういいわ。結局あなたは最後まで自分のことばかりなのね。今すぐ私の前から消えて！」"
                ),
                "emotion": "troubled" if sincere_hit else "angry",
                "prefer_blush": False,
                "bg_action": "keep",
                "bg_id": str(body.get("current_bg_id") or ""),
                "bg_keyword": ch.get("default_bg_keyword", "博麗神社"),
                "bg_time_of_day": "night",
                "suggest_new_bg_prompt": "",
                "affection_delta": 6 if sincere_hit else -24,
                "affection_reason": f"媚薬 {aph_lvl}% の修羅場状況で厳しい評価",
                "selected_personality_ids": [29, 3],
                "personality_shift_reason": "深い不信感と修羅場により態度が硬化",
                "stage_direction": {
                    "distance_preset": "slightly_far",
                    "narration_scale": 0.86,
                    "dialogue_scale": 0.84,
                    "narration_motion": "step_back",
                    "dialogue_motion": "shake_angry",
                    "screen_effect": "dark_vignette",
                    "se_cues": [{"se_id": "angry_boom", "trigger": "dialogue", "delay_ms": 60, "volume": 0.78}],
                },
                "choices": [
                    f"「絶対に逃げない。{ch['name']}が納得するまで何度でも誠意を見せるよ」",
                    "「他の誰かじゃない、本当に大切なのは君だけなんだと証明させてくれ」",
                    "「そこまで言うならもう勝手にしてくれよ…」",
                    "「……（絶望感に押し潰されて俯く）」",
                ],
                "is_wedding_goal": False,
            }
        else:
            is_neg = any(k in choice for k in ("自分から名乗", "無言", "邪魔", "嫌い", "忙しい"))
            parsed = {
                "narration": (
                    f"『{choice}』という素っ気ない態度に、{ch['name']}はムッとした表情で一歩後ろへ下がった。"
                    if is_neg else f"『{choice}』という言葉を聞いて、{ch['name']}は少し頬を緩めて一歩近づいた。"
                ),
                "dialogue": (
                    "「……ちょっと、その言い方はないんじゃない？ 少し距離を置かせてもらうわよ」"
                    if is_neg else f"「ふふ、{body.get('player_name','あなた')}と話していると退屈しないわね。次はどこへ行こうか？」"
                ),
                "emotion": "angry" if is_neg else "smile",
                "prefer_blush": (not is_neg) and cur_aff >= 45,
                "bg_action": "keep",
                "bg_id": str(body.get("current_bg_id") or ""),
                "bg_keyword": ch.get("default_bg_keyword", "博麗神社"),
                "bg_time_of_day": "day",
                "suggest_new_bg_prompt": "",
                "affection_delta": -16 if is_neg else 16,
                "affection_reason": "失礼な態度で親密度が急降下" if is_neg else "好印象な言葉で親密度が大幅上昇",
                "selected_personality_ids": [1, 29] if is_neg else [4, 44],
                "personality_shift_reason": "態度に合わせて反応が変化",
                "stage_direction": {
                    "distance_preset": "slightly_far" if is_neg else "close",
                    "narration_scale": 0.88 if is_neg else 1.04,
                    "dialogue_scale": 0.86 if is_neg else 1.18,
                    "narration_motion": "step_back" if is_neg else "step_closer",
                    "dialogue_motion": "shake_angry" if is_neg else "nod",
                    "screen_effect": "none" if is_neg else "warm_bloom",
                    "se_cues": [{"se_id": "angry_boom" if is_neg else "sparkle_twinkle", "trigger": "dialogue", "delay_ms": 60, "volume": 0.72}],
                },
                "choices": [
                    "「さっきはごめん、素直に謝るよ」",
                    "「一緒に縁側でお茶を飲もう」",
                    "「もっと近くに来ていいよ」",
                    "「別に怒らせるつもりじゃなかったんだけどな」",
                ],
                "is_wedding_goal": (not is_neg) and (cur_aff + 16 >= 100),
            }

    delta = apply_aphrodisiac_affection_calibration_standalone(
        max(-35, min(30, int(parsed.get("affection_delta", 10)))),
        aph_lvl,
        choice,
        cur_aff,
    )
    new_aff = max(0, min(100, cur_aff + delta))
    is_wed = should_trigger_wedding_goal_standalone(
        bool(parsed.get("is_wedding_goal")),
        new_aff,
        delta,
        cur_aff,
        aph_lvl,
        choice,
    )
    if is_wed:
        new_aff = 100

    ai_pids = [int(x) for x in (parsed.get("selected_personality_ids") or []) if int(x) in all_p][:2]
    if p_mode == "locked" and pin_ids:
        final_pids = pin_ids[:2]
    elif p_mode == "hybrid" and pin_ids:
        final_pids = ([pin_ids[0]] + [x for x in ai_pids if x != pin_ids[0]])[:2]
    else:
        final_pids = ai_pids or prev_ids

    stage = stage_for_affection_standalone(new_aff, aph_lvl, is_wed=is_wed)
    sd = parsed.get("stage_direction") or {}
    d_scale = max(0.6, min(1.75, float(sd.get("dialogue_scale", 1.12))))
    sd.setdefault("narration_scale", max(0.6, round(d_scale - 0.1, 2)))
    sd["dialogue_scale"] = d_scale
    sd.setdefault("origin_y_pct", 23 if d_scale > 1.15 else 55)
    sd.setdefault("offset_y", 4.5 if d_scale > 1.15 else 0.0)
    emo_norm = str(parsed.get("emotion") or "smile").lower().strip()
    if sd.get("idle_motion") not in ("none", "sway_slow"):
        sd["idle_motion"] = "sway_slow" if (emo_norm == "wink" or sd.get("dialogue_motion") == "sway_slow") else "none"
    if emo_norm == "wink" and sd.get("dialogue_motion") in (None, "", "none"):
        sd["dialogue_motion"] = "sway_slow"

    vdir_obj = parsed.get("voice_maker_direction") if isinstance(parsed.get("voice_maker_direction"), dict) else {}
    parsed["voice_maker_direction"] = vdir_obj
    wav_b64, v_mode = ("", "")
    if body.get("voice_enabled", True):
        wav_b64, v_mode = _try_local_serif_maker_synth(
            ch,
            str(parsed.get("aquestalk_koe") or ""),
            str(parsed.get("dialogue") or ""),
            vdir_obj,
            player_name=str(body.get("player_name") or ""),
            player_kana=str(body.get("player_kana") or ""),
        )

    bgm_dir = parsed.get("bgm_direction") if isinstance(parsed.get("bgm_direction"), dict) else {}
    def_m = infer_default_bgm_mood_for_scene(
        ch["name"], str(parsed.get("bg_keyword") or ""), str(parsed.get("bg_time_of_day") or "day"),
        str(parsed.get("emotion") or "smile"), new_aff, delta, is_wed,
    )
    bgm_mood = str(bgm_dir.get("bgm_mood") or def_m)
    if bgm_mood not in BUILTIN_BGM_CATALOG:
        bgm_mood = def_m
    b_cat = BUILTIN_BGM_CATALOG[bgm_mood]
    avail_bgms = body.get("available_bgm_tracks") or []
    auto_bgm = bool(body.get("auto_bgm_generation", True))
    matched_b, _ = match_client_bgm_track(
        avail_bgms, bgm_id=str(bgm_dir.get("bgm_id") or ""), keyword=str(bgm_dir.get("bgm_title") or ""), mood=bgm_mood
    ) if (bgm_dir.get("bgm_action") == "select_local" or bgm_dir.get("bgm_id")) else (None, 0)
    mood_diff = bgm_mood != body.get("current_bgm_mood")
    should_ai_bgm = bool(
        api_key and auto_bgm and not matched_b and (
            bgm_dir.get("bgm_action") == "generate_ai_bgm"
            or (mood_diff and (high_perf or abs(delta) >= 16 or is_wed))
        )
    )
    bgm_dir["bgm_id"] = matched_b["bgm_id"] if matched_b else (str(body.get("current_bgm_id") or "") if not mood_diff else "")
    bgm_dir["bgm_mood"] = bgm_mood
    bgm_dir["bgm_action"] = "select_local" if matched_b else ("generate_ai_bgm" if should_ai_bgm else ("select_builtin" if mood_diff else "keep"))
    bgm_dir["bgm_title"] = matched_b["name"] if matched_b else str(bgm_dir.get("bgm_title") or b_cat["title"])[:44]
    bgm_dir.setdefault("bgm_prompt_en", f"Touhou style instrumental visual novel BGM for {ch['name']}, mood {bgm_mood}, lead {b_cat['lead']}")
    bgm_dir["tempo_bpm"] = max(60, min(176, int(bgm_dir.get("tempo_bpm", b_cat["tempo"]) or b_cat["tempo"])))
    bgm_dir["musical_scale"] = str(bgm_dir.get("musical_scale") or b_cat["scale"])
    bgm_dir["lead_instrument"] = str(bgm_dir.get("lead_instrument") or b_cat["lead"])
    bgm_dir.setdefault("selection_reason", f"場面の空気に合わせ『{bgm_dir['bgm_title']}』を選択")
    bgm_dir["should_generate_ai_bgm"] = should_ai_bgm
    bgm_dir["ai_bgm_model"] = "lyria-3-clip-preview" if should_ai_bgm else ("local_audio" if matched_b else f"builtin_synth:{bgm_dir['lead_instrument']}")

    scene_out: Dict[str, Any] = {
        "turn_index": turn_idx,
        "narration": parsed.get("narration", ""),
        "speaker_name": ch["name"],
        "speaker_color": ch.get("theme_color", "#1e3a8a"),
        "dialogue": parsed.get("dialogue", ""),
        "aquestalk_koe": str(parsed.get("aquestalk_koe") or ""),
        "voice_engine_mode": v_mode,
        "emotion": parsed.get("emotion", "smile"),
        "prefer_blush": bool(parsed.get("prefer_blush")) or (new_aff >= 65 and delta >= 0),
        "background": {
            "bg_id": parsed.get("bg_id", "") or str(body.get("current_bg_id") or ""),
            "name": parsed.get("bg_keyword", ch.get("default_bg_keyword", "幻想郷")),
            "keyword": parsed.get("bg_keyword", ch.get("default_bg_keyword", "幻想郷")),
            "time_of_day": parsed.get("bg_time_of_day", "day"),
        },
        "bg_action": parsed.get("bg_action", "select_local"),
        "bg_time_of_day": parsed.get("bg_time_of_day", "day"),
        "suggest_new_bg_prompt": parsed.get("suggest_new_bg_prompt", ""),
        "stage_direction": sd,
        "tachie_studio_direction": (lambda _rt, _tl: {
            "variation": str(_rt.get("variation") or "通常"),
            "preset": str(_rt.get("preset") or (_tl[0]["preset"] if _tl else ("怒り" if delta <= -12 else ("照れ" if new_aff >= 60 else "微笑み")))),
            "narration_eyes": str(_rt.get("narration_eyes") or "普通目"),
            "narration_mouth": str(_rt.get("narration_mouth") or "口閉じ"),
            "eyes": str(_rt.get("eyes") or (_tl[0]["eyes"] if _tl else ("見開き目" if delta <= -12 else "普通目"))),
            "mouth": str(_rt.get("mouth") or (_tl[0]["mouth"] if _tl else ("むっ" if delta <= -12 else "小口笑い"))),
            "talking_open_mouth": str(_rt.get("talking_open_mouth") or (_tl[0]["talking_open_mouth"] if _tl else "小口開け")),
            "brow": str(_rt.get("brow") or (_tl[0]["brow"] if _tl else ("怒り" if delta <= -12 else "笑う"))),
            "manpu_effects": _rt.get("manpu_effects") if isinstance(_rt.get("manpu_effects"), list) else (_tl[0]["manpu_effects"] if _tl else []),
            "expression_timeline": _tl,
            "live_filter": str(_rt.get("live_filter") or "normal"),
            "temperature": int(_rt.get("temperature", 0) or 0),
            "flip_h": bool(_rt.get("flip_h", False)),
        })(
            parsed.get("tachie_studio_direction") if isinstance(parsed.get("tachie_studio_direction"), dict) else {},
            build_or_normalize_expression_timeline(
                str(parsed.get("dialogue") or ""),
                (parsed.get("tachie_studio_direction") or {}).get("expression_timeline") if isinstance(parsed.get("tachie_studio_direction"), dict) else None,
                str(parsed.get("emotion") or "smile"),
                bool(parsed.get("prefer_blush")) or (new_aff >= 65 and delta >= 0),
                new_aff,
                delta,
            ),
        ),
        "voice_maker_direction": parsed.get("voice_maker_direction") or {},
        "bgm_direction": bgm_dir,
        "custom_se_recipes": (parsed.get("custom_se_recipes") or [])[:2],
        "ai_orchestration": {
            "high_perf_mode": high_perf,
            "dialogue_model": used_model if (use_local_llm or api_key) else "local_fallback",
            "dialogue_model_label": (
                f"ローカルLLM ({used_model.split(':', 1)[1]})"
                if use_local_llm and used_model.startswith("ollama:")
                else (MODEL_LABELS.get(used_model, used_model) if api_key else "オフラインデモ")
            ),
            "thinking_level": chosen_think,
            "router_source": "local_llm" if use_local_llm else "standard",
            "router_reason": route_reason,
            "image_model": "gemini-nano-banana-2.1" if (api_key and parsed.get("bg_action") == "generate_ai") else "none",
            "bgm_audio_model": bgm_dir["ai_bgm_model"],
            "se_audio_model": "builtin_hybrid",
            "screen_analysis_note": str(parsed.get("screen_analysis_note") or route_reason)[:160],
            "affection_reason": str(parsed.get("affection_reason") or f"選択結果により {delta:+d}% 変動"),
        },
        "choices": [] if is_wed else (parsed.get("choices") or ["「そうだね」", "「もっと話そう」", "「手を繋いでもいい？」", "「少し距離を置こう」"])[:(4 if high_perf else 3)],
        "translation_info": parsed.get("translation_info") or None,
        "affection": new_aff,
        "affection_delta": delta,
        "affection_reason": str(parsed.get("affection_reason") or ""),
        "relationship_stage": stage,
        "aphrodisiac_level": aph_lvl,
        "active_personality_ids": final_pids,
        "active_personality_names": [all_p[pid]["name"] for pid in final_pids if pid in all_p],
        "personality_mode": p_mode,
        "personality_changed": final_pids != prev_ids,
        "personality_shift_reason": str(parsed.get("personality_shift_reason") or ""),
        "is_wedding_goal": is_wed,
        "audio_wav_base64": wav_b64,
    }

    if api_key and body.get("auto_bg_generation", True) and parsed.get("bg_action") == "generate_ai" and parsed.get("suggest_new_bg_prompt"):
        pref_img = "gemini-3-pro-image" if new_aff >= 85 else "gemini-nano-banana-2.1"
        bg_meta, b64_img = standalone_generate_bg(
            scene_title=scene_out["background"]["keyword"],
            prompt_en=parsed["suggest_new_bg_prompt"],
            time_of_day=scene_out["bg_time_of_day"],
            dialogue_context=f"{scene_out['narration']} {scene_out['dialogue']}",
            api_key=api_key,
            preferred_model=pref_img,
        )
        bg_ev = (bg_meta.pop("api_usage", None) or {}).get("events") or []
        turn_usage_events.extend(bg_ev)
        scene_out["background"] = bg_meta
        scene_out["ai_orchestration"]["image_model"] = bg_meta.get("image_model", pref_img)
        if bg_meta.get("ext") != "svg":
            scene_out["generated_bg_webp_base64"] = b64_img

    scene_out["api_usage"] = summarize_api_usage_events(turn_usage_events)
    return scene_out
