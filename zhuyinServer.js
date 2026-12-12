const { pinyin } = require("pinyin-pro");

// 針對台灣繁體習慣微調少數詞組（pinyin-pro 以現代漢語詞庫為主）
const TW_PHRASE_OVERRIDES = {
  "墨鏡": "ㄇㄐ",
  "垃圾": "ㄌㄙ",
  "補給": "ㄅㄐ",
  "供給": "ㄍㄐ",
  "自給": "ㄗㄐ",
  "行李": "ㄒㄌ"
};

const INITIAL_MAP = [
  ["zh", "ㄓ"],
  ["ch", "ㄔ"],
  ["sh", "ㄕ"],
  ["b", "ㄅ"],
  ["p", "ㄆ"],
  ["m", "ㄇ"],
  ["f", "ㄈ"],
  ["d", "ㄉ"],
  ["t", "ㄊ"],
  ["n", "ㄋ"],
  ["l", "ㄌ"],
  ["g", "ㄍ"],
  ["k", "ㄎ"],
  ["h", "ㄏ"],
  ["j", "ㄐ"],
  ["q", "ㄑ"],
  ["x", "ㄒ"],
  ["r", "ㄖ"],
  ["z", "ㄗ"],
  ["c", "ㄘ"],
  ["s", "ㄙ"]
];

function syllableToZhuyinInitial(syl) {
  const s = syl.toLowerCase().trim();
  if (!s) return "";

  for (const [prefix, zh] of INITIAL_MAP) {
    if (s.startsWith(prefix)) return zh;
  }

  // Zero-initial syllables
  if (s.startsWith("yu") || s.startsWith("ü")) return "ㄩ";
  if (s.startsWith("y")) return "ㄧ";
  if (s.startsWith("w")) return "ㄨ";
  if (s.startsWith("ai")) return "ㄞ";
  if (s.startsWith("ei")) return "ㄟ";
  if (s.startsWith("ao")) return "ㄠ";
  if (s.startsWith("ou")) return "ㄡ";
  if (s.startsWith("ang")) return "ㄤ";
  if (s.startsWith("eng")) return "ㄥ";
  if (s.startsWith("an")) return "ㄢ";
  if (s.startsWith("en")) return "ㄣ";
  if (s.startsWith("er")) return "ㄦ";
  if (s.startsWith("a")) return "ㄚ";
  if (s.startsWith("o")) return "ㄛ";
  if (s.startsWith("e")) return "ㄜ";

  return "";
}

function toZhuyinInitials(text) {
  if (!text) return "";
  const trimmed = String(text).trim();
  if (!trimmed) return "";

  // Check exact or substring Taiwan overrides first by replacing them with placeholders
  let work = trimmed;
  const overrideHits = [];
  for (const [phrase, zh] of Object.entries(TW_PHRASE_OVERRIDES)) {
    if (work.includes(phrase)) {
      const token = `\uE000${overrideHits.length}\uE001`;
      overrideHits.push(zh);
      work = work.split(phrase).join(token);
    }
  }

  // Use pinyin-pro for full Chinese phrase-aware pinyin
  const tokens = pinyin(work, { toneType: "none", type: "all", nonZh: "consecutive" });
  const out = [];

  for (const item of tokens) {
    if (item.isZh) {
      out.push(syllableToZhuyinInitial(item.pinyin));
    } else {
      // Handle placeholders or alphanumeric characters
      const raw = item.origin || "";
      let idx = 0;
      while (idx < raw.length) {
        if (raw[idx] === "\uE000") {
          const endIdx = raw.indexOf("\uE001", idx);
          if (endIdx !== -1) {
            const hitIdx = Number(raw.slice(idx + 1, endIdx));
            out.push(overrideHits[hitIdx] || "");
            idx = endIdx + 1;
            continue;
          }
        }
        if (/[a-zA-Z0-9]/.test(raw[idx])) {
          out.push(raw[idx].toUpperCase());
        }
        idx += 1;
      }
    }
  }

  return out.join("");
}

module.exports = { toZhuyinInitials };
