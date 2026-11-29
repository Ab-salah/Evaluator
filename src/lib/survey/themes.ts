// Themes in what resellers say (Voice of Reseller and the cause of decline),
// found by keywords so the report can count them per wave and say whether
// each is new, up, down or stable. Add keywords here as new topics come up;
// spelling variants seen in field notes are included on purpose.

export type VoiceTheme = { key: string; label: string; keywords: RegExp };

export const VOICE_THEMES: VoiceTheme[] = [
  {
    key: "device",
    label: "Registration device",
    keywords: /regist?e?r?a?tion device|registeration|regiteration|registration|\bdevice|\bmrs\b|mpos|scan (and|&) go|battery|old (machine|device)/i,
  },
  { key: "commission", label: "Commission", keywords: /commi?ss?ion|incentive|margin|\bpay(ment)?s? (is|are) low/i },
  { key: "network", label: "Network and internet", keywords: /network|coverage|internet|signal|slow data|no service/i },
  { key: "offers", label: "Packages and offers", keywords: /package|offer|exclusive|tik ?tok|unlimited|bundle|price|expensive|cheap|benefit|gcc|lmra/i },
  { key: "support", label: "Visits and support", keywords: /no one|nobody|never (visit|come)|visit|support|follow ?up|salesman|help us/i },
  { key: "targets", label: "Sales targets", keywords: /target/i },
  { key: "kiosk", label: "Outdoor kiosks", keywords: /kiosk|kioks|kiosks/i },
  { key: "stock", label: "SIM stock", keywords: /stock|no sims|out of sims|shortage/i },
];

const THEME_LABEL = new Map(VOICE_THEMES.map((t) => [t.key, t.label]));
export const themeLabel = (key: string) => THEME_LABEL.get(key) ?? key;

/** The themes a comment touches (none for an empty or unrelated comment). */
export function themesOf(...texts: (string | null | undefined)[]): string[] {
  const text = texts.filter(Boolean).join(" \n ");
  if (!text.trim()) return [];
  return VOICE_THEMES.filter((t) => t.keywords.test(text)).map((t) => t.key);
}

export type ThemeTrend = "new" | "up" | "down" | "stable" | "gone";

/**
 * How a theme moved since the previous wave, from the share of shops raising
 * it (so a wave still in progress compares fairly with a finished one).
 * Moves under 2 points count as stable.
 */
export function themeTrend(nowPct: number, beforePct: number | null): ThemeTrend | null {
  if (beforePct === null) return null;
  if (beforePct === 0) return nowPct > 0 ? "new" : null;
  if (nowPct === 0) return "gone";
  if (nowPct - beforePct >= 2) return "up";
  if (beforePct - nowPct >= 2) return "down";
  return "stable";
}
