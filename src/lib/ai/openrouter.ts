import "server-only";
import { z } from "zod";

/**
 * OpenRouter (https://openrouter.ai): one API for many models, including free ones.
 * Used when AI_PROVIDER=openrouter. Settings (server only):
 *   OPENROUTER_API_KEY         the key from openrouter.ai/keys
 *   OPENROUTER_MODEL           e.g. particle-ai/particle-1:free (must accept images for paper-order photos)
 *   OPENROUTER_FALLBACK_MODEL  optional: tried by OpenRouter when the main model is down or rate-limited
 */
const URL = "https://openrouter.ai/api/v1/chat/completions";
export const OPENROUTER_MODEL = process.env.OPENROUTER_MODEL || "particle-ai/particle-1:free";

export class OpenRouterError extends Error {
  constructor(message: string, public status: number) { super(message); }
}

export type ORContent = string | ({ type: "text"; text: string } | { type: "image_url"; image_url: { url: string } })[];
export type ORMessage =
  | { role: "system" | "user"; content: ORContent }
  | { role: "assistant"; content: string | null; tool_calls?: ORToolCall[] }
  | { role: "tool"; tool_call_id: string; content: string };
export type ORToolCall = { id: string; type: "function"; function: { name: string; arguments: string } };
export type ORTool = { type: "function"; function: { name: string; description: string; parameters: unknown } };

type ORResponse = {
  choices?: { finish_reason: string | null; message: { content: string | null; tool_calls?: ORToolCall[] } }[];
  error?: { message: string; code?: number; metadata?: { raw?: unknown; provider_name?: string; limit_source?: string } };
};

export async function openRouterChat(body: { messages: ORMessage[]; max_tokens?: number; tools?: ORTool[]; response_format?: unknown }) {
  const key = process.env.OPENROUTER_API_KEY;
  if (!key) throw new OpenRouterError("AI is not configured. Set OPENROUTER_API_KEY on the server.", 503);
  const fallback = process.env.OPENROUTER_FALLBACK_MODEL;
  let res: Response;
  try {
    res = await fetch(URL, {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json", "X-Title": "Getrevvenue" },
      body: JSON.stringify({
        ...(fallback ? { models: [OPENROUTER_MODEL, fallback] } : { model: OPENROUTER_MODEL }),
        max_tokens: body.max_tokens ?? 8000,
        messages: body.messages,
        ...(body.tools ? { tools: body.tools } : {}),
        ...(body.response_format ? { response_format: body.response_format, provider: { require_parameters: true } } : {}),
      }),
      signal: AbortSignal.timeout(120_000),
    });
  } catch {
    throw new OpenRouterError("Could not reach the AI service. Check your connection.", 503);
  }
  const json = (await res.json().catch(() => ({}))) as ORResponse;
  if (!res.ok || json.error) {
    const status = json.error?.code ?? res.status;
    const msg = json.error?.message ?? `AI service error (${res.status})`;
    if (status === 401) throw new OpenRouterError("The AI service rejected the API key. Check OPENROUTER_API_KEY.", 503);
    if (status === 402) throw new OpenRouterError("The OpenRouter account has no credit for this model.", 503);
    const raw = typeof json.error?.metadata?.raw === "string" ? json.error.metadata.raw : "";
    console.error("[ai] openrouter", status, msg, json.error?.metadata?.provider_name ?? "", raw.slice(0, 300));
    if (status === 429) {
      // A busy free model (shared with everyone) differs from this account's own daily allowance.
      if (json.error?.metadata?.limit_source?.startsWith("upstream") || /temporarily rate-limited upstream/i.test(raw)) {
        throw new OpenRouterError("The free AI model is busy right now. Please try again in a minute.", 429);
      }
      throw new OpenRouterError("Today's free AI request limit has been reached. Try again tomorrow, or add credit on OpenRouter for a higher limit.", 429);
    }
    if (status === 502 || status === 503) throw new OpenRouterError("The AI model is temporarily unavailable. Please try again in a few minutes.", 503);
    throw new OpenRouterError(`AI service error: ${msg}`, 502);
  }
  const choice = json.choices?.[0];
  if (!choice) throw new OpenRouterError("The AI returned no answer. Please retry.", 502);
  return choice;
}

/** Zod schema → JSON Schema in the strict form structured outputs expect. */
function strictSchema(schema: z.ZodType): unknown {
  const js = z.toJSONSchema(schema) as Record<string, unknown>;
  delete js.$schema;
  const walk = (n: unknown): unknown => {
    if (Array.isArray(n)) return n.map(walk);
    if (!n || typeof n !== "object") return n;
    const o = Object.fromEntries(Object.entries(n as Record<string, unknown>).map(([k, v]) => [k, walk(v)]));
    if (o.type === "object" && o.properties) {
      o.additionalProperties = false;
      o.required = Object.keys(o.properties as object);
    }
    return o;
  };
  return walk(js);
}

/** First JSON object in a reply (some models wrap it in ```json fences or add a sentence). */
function firstJson(text: string): unknown {
  const t = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/```\s*$/, "");
  try { return JSON.parse(t); } catch { /* fall through */ }
  const a = t.indexOf("{"), b = t.lastIndexOf("}");
  if (a >= 0 && b > a) { try { return JSON.parse(t.slice(a, b + 1)); } catch { /* fall through */ } }
  return undefined;
}

/** One structured answer, validated against the zod schema; retried once if the model's JSON doesn't fit. */
export async function openRouterStructured<S extends z.ZodType>(opts: {
  schema: S; system: string; content: ORContent; maxTokens?: number;
}): Promise<z.infer<S>> {
  const messages: ORMessage[] = [{ role: "system", content: opts.system }, { role: "user", content: opts.content }];
  const response_format = { type: "json_schema", json_schema: { name: "answer", strict: true, schema: strictSchema(opts.schema) } };
  for (let attempt = 0; attempt < 2; attempt++) {
    const choice = await openRouterChat({ messages, max_tokens: opts.maxTokens, response_format });
    if (choice.finish_reason === "length") throw new OpenRouterError("The AI response was cut off. Try a shorter input.", 502);
    const raw = choice.message.content ?? "";
    const parsed = opts.schema.safeParse(firstJson(raw));
    if (parsed.success) return parsed.data;
    messages.push({ role: "assistant", content: raw },
      { role: "user", content: `That reply did not match the required JSON schema (${parsed.error.issues.slice(0, 3).map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}). Reply again with only the corrected JSON.` });
  }
  throw new OpenRouterError("The AI returned an unexpected format. Please retry.", 502);
}
