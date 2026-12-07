// SPDX-License-Identifier: AGPL-3.0-or-later
import { afterEach, describe, expect, it, vi } from "vitest";

const CREDS = {
  INTERVALS_ATHLETE_ID: "i12345678",
  INTERVALS_API_KEY: "dummy",
};

async function loadFreshConfig(overrides: Record<string, string | undefined>) {
  vi.resetModules();
  const saved = { ...process.env };
  try {
    delete process.env.MCP_HOST;
    Object.assign(process.env, CREDS);
    for (const [key, value] of Object.entries(overrides)) {
      if (value === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = value;
      }
    }
    const mod = await import("../src/config.js");
    return { cfg: mod.loadConfig(), proxyHost: mod.config_.host };
  } finally {
    for (const k of Object.keys(process.env)) {
      if (!(k in saved)) delete process.env[k];
    }
    Object.assign(process.env, saved);
  }
}

describe("config — MCP_HOST", () => {
  afterEach(() => {
    vi.resetModules();
  });

  it("defaults host to 127.0.0.1 when MCP_HOST is unset", async () => {
    const { cfg, proxyHost } = await loadFreshConfig({ MCP_HOST: undefined });
    expect(cfg.host).toBe("127.0.0.1");
    expect(proxyHost).toBe("127.0.0.1");
  });

  it("accepts explicit MCP_HOST=0.0.0.0", async () => {
    const { cfg, proxyHost } = await loadFreshConfig({ MCP_HOST: "0.0.0.0" });
    expect(cfg.host).toBe("0.0.0.0");
    expect(proxyHost).toBe("0.0.0.0");
  });

  it("trims surrounding whitespace on explicit MCP_HOST", async () => {
    const { cfg } = await loadFreshConfig({ MCP_HOST: "  100.64.0.1  " });
    expect(cfg.host).toBe("100.64.0.1");
  });

  it("rejects empty string MCP_HOST=''", async () => {
    await expect(loadFreshConfig({ MCP_HOST: "" })).rejects.toThrow(
      /MCP_HOST: MCP_HOST must not be empty/,
    );
  });

  it("rejects whitespace-only MCP_HOST='   '", async () => {
    await expect(loadFreshConfig({ MCP_HOST: "   " })).rejects.toThrow(
      /MCP_HOST: MCP_HOST must not be empty/,
    );
  });
});
