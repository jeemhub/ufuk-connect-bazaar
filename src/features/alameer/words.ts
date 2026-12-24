export function words(value: number, unit: string) {
  if (!Number.isSafeInteger(value) || value < 0 || value >= 1e12) return "";
  const ones = [
    "",
    "واحد",
    "اثنان",
    "ثلاثة",
    "أربعة",
    "خمسة",
    "ستة",
    "سبعة",
    "ثمانية",
    "تسعة",
    "عشرة",
    "أحد عشر",
    "اثنا عشر",
  ];
  const tens = [
    "",
    "",
    "عشرون",
    "ثلاثون",
    "أربعون",
    "خمسون",
    "ستون",
    "سبعون",
    "ثمانون",
    "تسعون",
  ];
  const hundreds = [
    "",
    "مائة",
    "مائتان",
    "ثلاثمائة",
    "أربعمائة",
    "خمسمائة",
    "ستمائة",
    "سبعمائة",
    "ثمانمائة",
    "تسعمائة",
  ];
  const scales = [
    [],
    ["ألف", "ألفان", "آلاف"],
    ["مليون", "مليونان", "ملايين"],
    ["مليار", "ملياران", "مليارات"],
  ];
  const parts: string[] = [];
  for (let i = 0; value > 0; i++, value = Math.floor(value / 1000)) {
    const x = value % 1000;
    if (!x) continue;
    const rest = x % 100;
    const small =
      rest < 13
        ? ones[rest]
        : rest < 20
          ? ones[rest - 10] + " عشر"
          : [ones[rest % 10], tens[Math.floor(rest / 10)]]
              .filter(Boolean)
              .join(" و");
    const phrase = [hundreds[Math.floor(x / 100)], small]
      .filter(Boolean)
      .join(" و");
    parts.unshift(
      !i
        ? phrase
        : x <= 2
          ? scales[i][x - 1]
          : phrase + " " + scales[i][x <= 10 ? 2 : 0],
    );
  }
  return (parts.join(" و") || "صفر") + " " + unit + " فقط";
}
