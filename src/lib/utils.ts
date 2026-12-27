import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}

/** plural(1, "wallet") -> "1 wallet"; plural(3, "wallet") -> "3 wallets" */
export function plural(n: number, one: string, many = `${one}s`) {
  return `${n} ${n === 1 ? one : many}`;
}

/** For a FormDialog link inside a SwipeCard: on phones it is unseen and covers the card's top, so tapping there opens it. */
export const TAP_TOP = "max-lg:absolute max-lg:inset-x-0 max-lg:top-0 max-lg:h-18 max-lg:w-full max-lg:text-transparent max-lg:-outline-offset-2";
