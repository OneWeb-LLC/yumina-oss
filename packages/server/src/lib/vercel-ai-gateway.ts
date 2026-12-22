/**
 * Vercel AI Gateway for this deployment.
 *
 * The local edition normally needs a key saved in Settings. On Vercel, a turn
 * with no saved key goes to the AI Gateway (the same OpenAI-compatible API the
 * Vercel AI SDK uses) so the founder can play without pasting a provider key.
 * The credential is an environment variable or the request's OIDC token. It is
 * never logged.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { createByokProvider } from "./llm/provider-factory.js";
import type { ResolvedProvider } from "./resolve-provider.js";

export const VERCEL_AI_GATEWAY_URL = "https://ai-gateway.vercel.sh/v1";

const requestToken = new AsyncLocalStorage<string | undefined>();

export function bindGatewayRequest<T>(token: string | undefined, run: () => Promise<T>): Promise<T> {
  return requestToken.run(token, run);
}

export function gatewayCredential(): string | null {
  const fromRequest = requestToken.getStore()?.trim();
  if (fromRequest) return fromRequest;
  const fromEnv = process.env.AI_GATEWAY_API_KEY?.trim() || process.env.VERCEL_OIDC_TOKEN?.trim();
  return fromEnv || null;
}

export function gatewayEnabled(): boolean {
  if (process.env.YUMINA_AI_GATEWAY === "0") return false;
  const onVercel = process.env.VERCEL === "1" || process.env.YUMINA_AI_GATEWAY === "1";
  return onVercel && gatewayCredential() !== null;
}

/** A saved key wins. This only runs when the account has none. */
export function vercelAiGatewayProvider(modelId: string): ResolvedProvider | null {
  if (!gatewayEnabled()) return null;
  if (modelId.startsWith("local/") || modelId.startsWith("ollama/") || modelId.startsWith("custom/")) return null;
  const token = gatewayCredential();
  if (!token) return null;
  return {
    provider: createByokProvider("custom", token, VERCEL_AI_GATEWAY_URL, null),
    providerName: "custom",
    isByok: true,
    apiKeyTier: "byok",
  };
}
