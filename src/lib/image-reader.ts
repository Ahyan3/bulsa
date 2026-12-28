// Which AI models read screenshots, and what to say when none of them can.

/**
 * Tried in order. Each must be on Vercel's free-credit list (https://vercel.com/ai-gateway/models?freeTier=true,
 * the "Free Credit" column), read images, support structured output, and have a provider that doesn't train on
 * prompts. They come from different companies and have separate rate limits, so one can cover for the other.
 */
export const IMAGE_MODELS = ["openai/gpt-4.1-mini", "google/gemini-2.5-flash"];

/** The models to use: BULSA_EXTRACT_MODEL (comma-separated) when set, else the list above. */
export function imageModels(override: string | undefined): string[] {
  const list = (override ?? "").split(",").map((m) => m.trim()).filter(Boolean);
  return list.length ? list : IMAGE_MODELS;
}

/** Every model failed. Holds each failure, in the order tried. */
export class ReadFailed extends Error {
  readonly causes: unknown[];
  constructor(causes: unknown[]) {
    super("no model could read the image");
    this.causes = causes;
  }
}

/** Returns the first model's answer that works. Throws ReadFailed when none does. */
export async function firstToRead<T>(models: string[], read: (model: string) => Promise<T>): Promise<T> {
  const causes: unknown[] = [];
  for (const model of models) {
    try {
      return await read(model);
    } catch (e) {
      console.error("extract failed", model, e);
      causes.push(e);
    }
  }
  throw new ReadFailed(causes);
}

// The model answered, but not with a filled form. Only these say anything about the image itself.
const NO_ANSWER = ["AI_NoObjectGeneratedError", "AI_NoOutputGeneratedError"];

/** What to tell the user. The image is only blamed when a model looked at it and gave no usable answer. */
export function readFailedText(causes: unknown[]): { error: string; status: number } {
  const errors = causes.map((c) => (c ?? {}) as { name?: string; statusCode?: number });
  if (errors.some((e) => NO_ANSWER.includes(e.name ?? ""))) {
    return { error: "Couldn't read that image. Try a clearer screenshot.", status: 422 };
  }
  if (errors.some((e) => e.statusCode === 429)) {
    return { error: "The screenshot reader is busy. Wait a minute and try again, or type this one in.", status: 503 };
  }
  return { error: "The screenshot reader isn't available right now. Your image is fine. Type this one in for now.", status: 503 };
}
