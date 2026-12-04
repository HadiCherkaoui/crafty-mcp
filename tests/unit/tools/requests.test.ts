// SPDX-FileCopyrightText: Hadi Cherkaoui <contact@hide.cherkaoui.ch>
//
// SPDX-License-Identifier: AGPL-3.0-or-later

import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { CraftyClient } from "../../../src/client.js";
import { registerServerActionTools } from "../../../src/tools/server-actions.js";
import { registerServerConsoleTools } from "../../../src/tools/server-console.js";

type ToolResult = { content: Array<{ type: string; text: string }>; isError?: boolean };
type ToolHandler = (args: Record<string, unknown>) => Promise<ToolResult>;

describe("Tool requests", () => {
  const mockFetch = vi.fn<typeof fetch>();
  const handlers = new Map<string, ToolHandler>();

  beforeEach(() => {
    vi.stubGlobal("fetch", mockFetch);
    mockFetch.mockReset();
    mockFetch.mockResolvedValue({ status: 200, json: async () => ({ status: "ok" }) } as Response);
    handlers.clear();

    const server = new McpServer({ name: "crafty-mcp", version: "0.0.0" });
    const client = new CraftyClient({
      baseUrl: "https://crafty.test",
      apiToken: "test",
      allowInsecure: false,
      timeout: 5000,
    });

    const original = server.tool.bind(server);
    vi.spyOn(server, "tool").mockImplementation((...args: Parameters<typeof server.tool>) => {
      handlers.set(args[0] as string, args[args.length - 1] as unknown as ToolHandler);
      return original(...args);
    });

    registerServerActionTools(server, client);
    registerServerConsoleTools(server, client);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  // The enum of the `action` path parameter in Crafty's OpenAPI spec.
  it.each([
    ["server_start", "start_server"],
    ["server_stop", "stop_server"],
    ["server_restart", "restart_server"],
    ["server_kill", "kill_server"],
    ["server_backup", "backup_server"],
    ["server_update_executable", "update_executable"],
    ["server_clone", "clone_server"],
  ])("%s posts to /action/%s", async (tool, action) => {
    await handlers.get(tool)!({ server_id: "abc" });
    const [url, init] = mockFetch.mock.calls[0]!;
    expect(url).toBe(`https://crafty.test/api/v2/servers/abc/action/${action}`);
    expect((init as RequestInit).method).toBe("POST");
  });

  it("an action that Crafty answers without data still returns text", async () => {
    const result = await handlers.get("server_start")!({ server_id: "abc" });
    expect(result.isError).toBeUndefined();
    expect(JSON.parse(result.content[0]!.text)).toEqual({ status: "ok" });
  });

  it("server_send_command posts the command as a plain-text body", async () => {
    await handlers.get("server_send_command")!({ server_id: "abc", command: "say hi" });
    const [url, init] = mockFetch.mock.calls[0]!;
    expect(url).toBe("https://crafty.test/api/v2/servers/abc/stdin");
    expect((init as RequestInit).body).toBe("say hi");
    expect(((init as RequestInit).headers as Record<string, string>)["Content-Type"]).toBe(
      "text/plain"
    );
  });
});
