import assert from "node:assert/strict";
import test from "node:test";
import { bindGatewayRequest, gatewayCredential, gatewayEnabled, vercelAiGatewayProvider } from "./vercel-ai-gateway.js";

function restore(name: string, previous: string | undefined) {
  if (previous === undefined) delete process.env[name];
  else process.env[name] = previous;
}

test("the AI Gateway stays off unless this process is the Vercel pilot and has a credential", async () => {
  const previous = {
    flag: process.env.YUMINA_AI_GATEWAY,
    vercel: process.env.VERCEL,
    key: process.env.AI_GATEWAY_API_KEY,
    oidc: process.env.VERCEL_OIDC_TOKEN,
  };
  delete process.env.YUMINA_AI_GATEWAY;
  delete process.env.VERCEL;
  delete process.env.AI_GATEWAY_API_KEY;
  delete process.env.VERCEL_OIDC_TOKEN;
  try {
    assert.equal(gatewayEnabled(), false);
    assert.equal(vercelAiGatewayProvider("anthropic/claude-sonnet-4.6"), null);
    process.env.AI_GATEWAY_API_KEY = "test-gateway-key";
    process.env.YUMINA_AI_GATEWAY = "1";
    assert.equal(gatewayEnabled(), true);
    const resolved = vercelAiGatewayProvider("anthropic/claude-sonnet-4.6");
    assert.equal(resolved?.providerName, "custom");
    assert.equal(resolved?.isByok, true);
    assert.equal(vercelAiGatewayProvider("local/qwen"), null);
    process.env.YUMINA_AI_GATEWAY = "0";
    process.env.VERCEL = "1";
    assert.equal(gatewayEnabled(), false);
  } finally {
    restore("YUMINA_AI_GATEWAY", previous.flag);
    restore("VERCEL", previous.vercel);
    restore("AI_GATEWAY_API_KEY", previous.key);
    restore("VERCEL_OIDC_TOKEN", previous.oidc);
  }
});

test("a request OIDC token is used for that request only", async () => {
  const previous = process.env.AI_GATEWAY_API_KEY;
  delete process.env.AI_GATEWAY_API_KEY;
  try {
    assert.equal(gatewayCredential(), null);
    await bindGatewayRequest("request-token", async () => {
      assert.equal(gatewayCredential(), "request-token");
    });
    assert.equal(gatewayCredential(), null);
  } finally {
    restore("AI_GATEWAY_API_KEY", previous);
  }
});
