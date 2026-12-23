import type { WalletType } from "./types.ts";

// Banks, e-wallets, lenders and billers Bulsa knows the logo of. Files live in public/brands/<slug>.png;
// where each one came from is listed in public/brands/SOURCES.md.
export type Brand = { slug: string; name: string; match: RegExp; wallet?: WalletType };

// Names are matched in lowercase with punctuation turned into spaces ("Mr. Cash" -> "mr cash").
export const BRANDS: Brand[] = [
  { slug: "gotyme", name: "GoTyme", wallet: "bank", match: /\bgo ?tyme\b/ },
  { slug: "maribank", name: "MariBank", wallet: "bank", match: /\b(mari|sea) ?bank\b/ },
  { slug: "gcash", name: "GCash", wallet: "ewallet", match: /\bg ?(cash|loan|gives|credit|save|funds)\b/ },
  { slug: "rcbc", name: "RCBC", wallet: "bank", match: /\brcbc\b/ },
  { slug: "maya", name: "Maya", wallet: "ewallet", match: /\b(pay ?)?maya\b/ },
  { slug: "shopee", name: "ShopeePay", wallet: "ewallet", match: /\bshopee|\bs ?pay ?later\b/ },
  { slug: "grab", name: "GrabPay", wallet: "ewallet", match: /\bgrab( ?pay)?\b/ },
  { slug: "bpi", name: "BPI", wallet: "bank", match: /\bbpi\b/ },
  { slug: "bdo", name: "BDO", wallet: "bank", match: /\bbdo\b/ },
  { slug: "unionbank", name: "UnionBank", wallet: "bank", match: /\bunion ?bank\b/ },
  { slug: "metrobank", name: "Metrobank", wallet: "bank", match: /\bmetro ?bank\b/ },
  { slug: "landbank", name: "Landbank", wallet: "bank", match: /\bland ?bank\b/ },
  { slug: "securitybank", name: "Security Bank", wallet: "bank", match: /\bsecurity ?bank\b/ },
  { slug: "tonik", name: "Tonik", wallet: "bank", match: /\btonik\b/ },
  { slug: "cimb", name: "CIMB", wallet: "bank", match: /\bcimb\b/ },
  { slug: "tiktok", name: "TikTok Shop PayLater", match: /\btik ?tok( ?(shop|loan|pay ?later))?\b/ },
  { slug: "juanhand", name: "JuanHand", match: /\bjuan ?hand\b/ },
  { slug: "billease", name: "BillEase", match: /\bbill ?ease\b/ },
  { slug: "mrcash", name: "Mr. Cash", match: /\bmr ?cash\b/ },
  { slug: "homecredit", name: "Home Credit", match: /\bhome ?credit\b/ },
  { slug: "atome", name: "Atome", match: /\batome\b/ },
  { slug: "tala", name: "Tala", match: /\btala\b/ },
  { slug: "lazada", name: "LazPayLater", match: /\blaz(ada|pay)/ },
  { slug: "claude", name: "Claude", match: /\bclaude\b/ },
  { slug: "honda", name: "Honda", match: /\bhonda\b|\badv ?1\d\d\b/ },
];

export function brandFor(name: string): Brand | null {
  const s = name.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  return BRANDS.find((b) => b.match.test(s)) ?? null;
}

/** "Home Credit" -> "HC", "Salmon" -> "SA": shown when there is no logo. */
export function initials(name: string): string {
  const words = name.split(/[^\p{L}\p{N}]+/u).filter(Boolean);
  if (!words.length) return "?";
  return (words.length > 1 ? words[0][0] + words[1][0] : words[0].slice(0, 2)).toUpperCase();
}

/** A steady color per name, dark enough for white text. */
export function badgeColor(name: string): string {
  let h = 0;
  for (const c of name.toLowerCase()) h = (h * 31 + c.codePointAt(0)!) % 360;
  return `hsl(${h} 45% 32%)`;
}

export type WalletChoice = { name: string; type: WalletType; usual: boolean };

/** Offered when adding wallets. The usual ones come ticked. */
export const WALLET_CHOICES: WalletChoice[] = [
  ...BRANDS.slice(0, 4).map((b) => ({ name: b.name, type: b.wallet!, usual: true })),
  { name: "Cash", type: "cash", usual: true },
  ...BRANDS.slice(4).flatMap((b) => (b.wallet ? [{ name: b.name, type: b.wallet, usual: false }] : [])),
];
