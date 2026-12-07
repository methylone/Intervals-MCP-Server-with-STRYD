// SPDX-License-Identifier: AGPL-3.0-or-later
import { afterEach, describe, expect, it, vi } from "vitest";
import { main } from "../src/cli.js";

function captureIo() {
  let stdout = "";
  let stderr = "";

  return {
    io: {
      stdout: (text: string) => {
        stdout += text;
      },
      stderr: (text: string) => {
        stderr += text;
      },
    },
    get stdout() {
      return stdout;
    },
    get stderr() {
      return stderr;
    },
  };
}

describe("cli", () => {
  it("lists registered tool names directly from the TOOLS registry", async () => {
    const capture = captureIo();

    const code = await main(["list"], capture.io);

    expect(code).toBe(0);
    expect(capture.stderr).toBe("");
    const tools = JSON.parse(capture.stdout) as Array<{
      name: string;
      title: string;
      description: string;
    }>;
    expect(tools).toHaveLength(23);
    const names = tools.map((t) => t.name);
    expect(names).toContain("get_activities");
    expect(names).toContain("get_current_pmc");
    expect(names).toContain("list_gear");
    expect(names).toContain("create_gear");
    expect(names).toContain("update_lbss_ci_table");
    // Descriptions are part of the catalog so it is browsable without creds.
    for (const t of tools) {
      expect(t.description.length).toBeGreaterThan(0);
    }
  });

  it("emits pretty JSON by default and compact JSON with --raw for list", async () => {
    const pretty = captureIo();
    expect(await main(["list"], pretty.io)).toBe(0);
    expect(pretty.stdout).toContain("[\n"); // indented

    const raw = captureIo();
    expect(await main(["list", "--raw"], raw.io)).toBe(0);
    expect(raw.stdout.trimEnd()).not.toContain("\n"); // single line
  });

  it("prints usage to stderr and exits 2 for --help", async () => {
    const capture = captureIo();

    const code = await main(["--help"], capture.io);

    expect(code).toBe(2);
    expect(capture.stdout).toBe("");
    expect(capture.stderr).toContain("Usage:");
    expect(capture.stderr).toContain("cli schema <tool_name> [--raw]");
    expect(capture.stderr).toContain("cli instructions [--raw]");
  });

  it("prints usage to stderr and exits 2 for unknown options", async () => {
    const capture = captureIo();

    const code = await main(["--bogus"], capture.io);

    expect(code).toBe(2);
    expect(capture.stdout).toBe("");
    expect(capture.stderr).toContain("Unknown option: --bogus");
  });

  it("prints usage to stderr and exits 2 for invalid json_args", async () => {
    const capture = captureIo();

    const code = await main(["get_current_pmc", "{bad"], capture.io);

    expect(code).toBe(2);
    expect(capture.stdout).toBe("");
    expect(capture.stderr).toContain("json_args must be valid JSON.");
  });

  it("exits 1 with a stderr diagnostic for an unknown tool name", async () => {
    const capture = captureIo();

    const code = await main(["bogus_tool", "{}"], capture.io);

    expect(code).toBe(1);
    expect(capture.stdout).toBe("");
    expect(capture.stderr).toContain("Tool not found: bogus_tool");
  });
});

// §3.3 regression guard (v0.6.0): building the tool registry and listing it must
// NOT trigger loadConfig — `cli list` has to work with NO credentials present,
// even though get_activities now references config_.lbssField (lazily, inside its
// handler). A fresh module graph with the creds stripped proves nothing reads
// config_ at import/enumeration time.
describe("cli list — credential-free", () => {
  afterEach(() => {
    vi.resetModules();
  });

  it("lists all 23 tools with no INTERVALS_* env set", async () => {
    vi.resetModules();
    const saved = { ...process.env };
    try {
      delete process.env.INTERVALS_API_KEY;
      delete process.env.INTERVALS_ATHLETE_ID;
      delete process.env.LBSS_FIELD;

      const { main: freshMain } = await import("../src/cli.js");

      let stdout = "";
      let stderr = "";
      const code = await freshMain(["list"], {
        stdout: (t: string) => { stdout += t; },
        stderr: (t: string) => { stderr += t; },
      });

      expect(code).toBe(0);
      expect(stderr).toBe("");
      const tools = JSON.parse(stdout) as Array<{ name: string }>;
      expect(tools).toHaveLength(23);
    } finally {
      for (const k of Object.keys(process.env)) if (!(k in saved)) delete process.env[k];
      Object.assign(process.env, saved);
    }
  });
});

describe("cli schema", () => {
  const savedEnv = { ...process.env };

  afterEach(() => {
    delete process.env.READ_ONLY;
    for (const k of Object.keys(process.env)) {
      if (!(k in savedEnv)) delete process.env[k];
    }
    Object.assign(process.env, savedEnv);
    vi.resetModules();
  });

  it("serializes get_activity_streams_summary (including .refine() on activity_id) to JSON Schema", async () => {
    delete process.env.READ_ONLY;
    const capture = captureIo();

    const code = await main(["schema", "get_activity_streams_summary"], capture.io);

    expect(code).toBe(0);
    expect(capture.stderr).toBe("");
    expect(capture.stdout).toContain("{\n"); // pretty by default

    const out = JSON.parse(capture.stdout) as {
      name: string;
      title: string;
      description: string;
      writes_account: boolean;
      input_schema: {
        type: string;
        properties: Record<string, Record<string, unknown>>;
        required?: string[];
      };
    };

    expect(out.name).toBe("get_activity_streams_summary");
    expect(out.title).toBe("Get Activity Streams Summary");
    expect(out.description.length).toBeGreaterThan(0);
    expect(out.writes_account).toBe(false);
    expect(out.input_schema.type).toBe("object");
    expect(out.input_schema.properties.activity_id).toMatchObject({
      type: "string",
      minLength: 1,
    });
    expect(out.input_schema.properties.split_method).toMatchObject({
      type: "string",
      default: "auto",
    });
    // Input schema: only fields without .default() / .optional() are required.
    expect(out.input_schema.required).toEqual(["activity_id"]);
  });

  it("serializes every registered tool cleanly and marks writes_account accurately", async () => {
    delete process.env.READ_ONLY;
    const listCapture = captureIo();
    expect(await main(["list"], listCapture.io)).toBe(0);
    const tools = JSON.parse(listCapture.stdout) as Array<{ name: string }>;

    for (const t of tools) {
      const cap = captureIo();
      const code = await main(["schema", t.name], cap.io);
      expect(code, `schema failed for ${t.name}: ${cap.stderr}`).toBe(0);
      expect(cap.stderr).toBe("");
      const parsed = JSON.parse(cap.stdout) as {
        name: string;
        writes_account: boolean;
        input_schema: { type: string };
      };
      expect(parsed.name).toBe(t.name);
      expect(typeof parsed.writes_account).toBe("boolean");
      expect(parsed.input_schema.type).toBe("object");
    }

    const writeCap = captureIo();
    expect(await main(["schema", "create_events", "--raw"], writeCap.io)).toBe(0);
    expect(writeCap.stdout.trimEnd()).not.toContain("\n");
    expect((JSON.parse(writeCap.stdout) as { writes_account: boolean }).writes_account).toBe(true);
  });

  it("withholds account-writing tools when READ_ONLY=true", async () => {
    process.env.READ_ONLY = "true";

    const blocked = captureIo();
    expect(await main(["schema", "create_events"], blocked.io)).toBe(1);
    expect(blocked.stdout).toBe("");
    expect(blocked.stderr).toContain("Tool not found: create_events");

    const allowed = captureIo();
    expect(await main(["schema", "clear_cache"], allowed.io)).toBe(0);
    expect(allowed.stderr).toBe("");
    expect((JSON.parse(allowed.stdout) as { name: string; writes_account: boolean })).toMatchObject({
      name: "clear_cache",
      writes_account: false,
    });
  });

  it("exits 1 for an unknown tool and exits 2 when tool_name is missing", async () => {
    const unknown = captureIo();
    expect(await main(["schema", "nonexistent_tool"], unknown.io)).toBe(1);
    expect(unknown.stdout).toBe("");
    expect(unknown.stderr).toContain("Tool not found: nonexistent_tool");

    const missing = captureIo();
    expect(await main(["schema"], missing.io)).toBe(2);
    expect(missing.stdout).toBe("");
    expect(missing.stderr).toContain("Usage:");
  });

  it("works credential-free with no INTERVALS_* env set", async () => {
    vi.resetModules();
    delete process.env.INTERVALS_API_KEY;
    delete process.env.INTERVALS_ATHLETE_ID;
    delete process.env.READ_ONLY;

    const { main: freshMain } = await import("../src/cli.js");
    const capture = captureIo();
    const code = await freshMain(["schema", "get_activity_streams_summary"], capture.io);

    expect(code).toBe(0);
    expect(capture.stderr).toBe("");
    const parsed = JSON.parse(capture.stdout) as { name: string };
    expect(parsed.name).toBe("get_activity_streams_summary");
  });
});

describe("cli instructions", () => {
  const savedEnv = { ...process.env };

  afterEach(() => {
    for (const k of Object.keys(process.env)) {
      if (!(k in savedEnv)) delete process.env[k];
    }
    Object.assign(process.env, savedEnv);
    vi.resetModules();
  });

  it("emits default instructions JSON when env vars are unset", async () => {
    delete process.env.ATHLETE_TIMEZONE;
    delete process.env.LBSS_FIELD;
    delete process.env.READ_ONLY;

    const capture = captureIo();
    const code = await main(["instructions"], capture.io);

    expect(code).toBe(0);
    expect(capture.stderr).toBe("");
    expect(capture.stdout).toContain("{\n");

    const out = JSON.parse(capture.stdout) as {
      timezone: string;
      lbss_field: string;
      read_only: boolean;
      instructions: string;
    };
    expect(out.timezone).toBe("UTC");
    expect(out.lbss_field).toBe("StrydLBSSv2");
    expect(out.read_only).toBe(false);
    expect(out.instructions).toContain("(UTC)");
    expect(out.instructions).toContain('"StrydLBSSv2"');
    expect(out.instructions).toContain("create_events");
    expect(out.instructions).toContain("average_temp");
    expect(out.instructions).toContain("cardiac_decoupling_pct");
  });

  it("honors custom ATHLETE_TIMEZONE, LBSS_FIELD, READ_ONLY=true, and --raw", async () => {
    process.env.ATHLETE_TIMEZONE = "Asia/Tokyo";
    process.env.LBSS_FIELD = "StrydLBSSmod";
    process.env.READ_ONLY = "true";

    const capture = captureIo();
    const code = await main(["instructions", "--raw"], capture.io);

    expect(code).toBe(0);
    expect(capture.stderr).toBe("");
    expect(capture.stdout.trimEnd()).not.toContain("\n");

    const out = JSON.parse(capture.stdout) as {
      timezone: string;
      lbss_field: string;
      read_only: boolean;
      instructions: string;
    };
    expect(out.timezone).toBe("Asia/Tokyo");
    expect(out.lbss_field).toBe("StrydLBSSmod");
    expect(out.read_only).toBe(true);
    expect(out.instructions).toContain("(Asia/Tokyo)");
    expect(out.instructions).toContain('"StrydLBSSmod"');
    expect(out.instructions).not.toContain("create_events");
    expect(out.instructions).not.toContain("create_gear");
  });

  it("exits 1 on invalid ATHLETE_TIMEZONE or invalid LBSS_FIELD, and exits 2 on extra args", async () => {
    process.env.ATHLETE_TIMEZONE = "Invalid/Timezone";
    delete process.env.LBSS_FIELD;
    const badTz = captureIo();
    expect(await main(["instructions"], badTz.io)).toBe(1);
    expect(badTz.stdout).toBe("");
    expect(badTz.stderr).toContain("ATHLETE_TIMEZONE");

    process.env.ATHLETE_TIMEZONE = "UTC";
    process.env.LBSS_FIELD = "bad_field_with_underscore";
    const badLbss = captureIo();
    expect(await main(["instructions"], badLbss.io)).toBe(1);
    expect(badLbss.stdout).toBe("");
    expect(badLbss.stderr).toContain("LBSS_FIELD");

    process.env.LBSS_FIELD = "StrydLBSSv2";
    const extraArg = captureIo();
    expect(await main(["instructions", "extra"], extraArg.io)).toBe(2);
    expect(extraArg.stdout).toBe("");
    expect(extraArg.stderr).toContain("Usage:");
  });

  it("works credential-free with no INTERVALS_* env set", async () => {
    vi.resetModules();
    delete process.env.INTERVALS_API_KEY;
    delete process.env.INTERVALS_ATHLETE_ID;
    delete process.env.ATHLETE_TIMEZONE;
    delete process.env.LBSS_FIELD;
    delete process.env.READ_ONLY;

    const { main: freshMain } = await import("../src/cli.js");
    const capture = captureIo();
    const code = await freshMain(["instructions"], capture.io);

    expect(code).toBe(0);
    expect(capture.stderr).toBe("");
    const out = JSON.parse(capture.stdout) as {
      timezone: string;
      lbss_field: string;
      read_only: boolean;
      instructions: string;
    };
    expect(out.timezone).toBe("UTC");
    expect(out.lbss_field).toBe("StrydLBSSv2");
    expect(out.read_only).toBe(false);
    expect(out.instructions.length).toBeGreaterThan(100);
  });
});
