import { serveTestHttp } from "../../../../../scripts/test-http"
import { test, expect } from "vitest"
import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"

test("MCP exposes foundation tools and rejects business paths and traversal", async () => {
  const directory = await mkdtemp(join(tmpdir(), "base-mcp-"))
  const requests: string[] = []
  const writes: Array<{ key: string | null; body: unknown }> = []
  const server = await serveTestHttp({
    port: 0,
    async fetch(request) {
      requests.push(new URL(request.url).pathname)
      if (request.method === "POST") {
        writes.push({ key: request.headers.get("idempotency-key"), body: await request.json() })
      }
      return Response.json({ status: "ok" })
    },
  })
  const client = new Client({ name: "foundation-test", version: "1" })
  const transport = new StdioClientTransport({
    command: process.execPath,
    args: ["--import", "tsx", resolve(import.meta.dirname, "./support/stdio.ts")],
    env: { ...process.env, BASE_API: server.url.toString(), BASE_CONFIG_DIR: directory },
    stderr: "pipe",
  })
  try {
    await client.connect(transport)
    const tools = await client.listTools()
    expect(tools.tools.some((tool) => tool.name === "request_foundation_api")).toBe(true)
    expect(tools.tools.some((tool) => /life_event/.test(tool.name))).toBe(false)
    const result = await client.callTool({
      name: "request_foundation_api",
      arguments: { path: "/system/health" },
    })
    expect(result.isError).not.toBe(true)
    const previous = await client.callTool({
      name: "foundation_request",
      arguments: { path: "/system/health" },
    })
    expect(previous).toEqual(result)
    const refused = await client.callTool({
      name: "foundation_request",
      arguments: { path: "/accounting/expenses" },
    })
    expect(refused.isError).toBe(true)
    for (const path of [
      "/accounting/expenses",
      "/system/../accounting",
      "https://example.com/system",
    ]) {
      const result = await client.callTool({ name: "request_foundation_api", arguments: { path } })
      expect(result.isError).toBe(true)
    }
    expect(requests).toEqual(["/api/system/health", "/api/system/health"])
    const id = crypto.randomUUID()
    const key = crypto.randomUUID()
    for (const name of [
      "list_external_contact_points",
      "list_counterparties",
      "list_products",
      "list_client_project_records",
    ]) {
      const result = await client.callTool({
        name,
        arguments:
          name === "list_client_project_records"
            ? { kind: "project", customer_id: id }
            : { search: "Example" },
      })
      expect(result.isError).not.toBe(true)
    }
    const saved = await client.callTool({
      name: "save_counterparty",
      arguments: {
        idempotency_key: key,
        record: {
          id,
          expected_revision: 0,
          name: "Example",
          subject: { type: "organization", id: crypto.randomUUID() },
          status: "active",
          reason: "Register",
        },
      },
    })
    expect(saved.isError).not.toBe(true)
    const contact = {
      id: crypto.randomUUID(),
      expected_revision: 0,
      owner: { type: "person", person_id: crypto.randomUUID() },
      channel: { type: "email", address: "you@example.com" },
      purpose: "work",
      valid_from: null,
      valid_until: null,
      marketing_email: null,
      status: "active",
      reason: "Register",
    }
    const offering = {
      id: crypto.randomUUID(),
      expected_revision: 0,
      name: "Example service",
      code: "SVC",
      type: "service",
      status: "active",
      reason: "Register",
    }
    const effort = {
      id: crypto.randomUUID(),
      expected_revision: 0,
      kind: "effort",
      project_id: crypto.randomUUID(),
      work_item_id: crypto.randomUUID(),
      worked_on: "2026-11-04",
      minutes: 60,
      status: "recorded",
      reason: "Record work",
    }
    for (const [name, record] of [
      ["save_external_contact_point", contact],
      ["save_products", offering],
      ["save_client_project_records", effort],
    ] as const) {
      const result = await client.callTool({ name, arguments: { idempotency_key: key, record } })
      expect(result.isError).not.toBe(true)
    }
    expect(requests.slice(2)).toEqual([
      "/api/external/contacts",
      "/api/external/counterparties",
      "/api/catalog/offerings",
      "/api/work/projects",
      "/api/external/counterparties",
      "/api/external/contacts",
      "/api/catalog/offerings",
      "/api/work/projects",
    ])
    expect(writes).toMatchObject([
      { key, body: { id, expected_revision: 0 } },
      { key, body: contact },
      { key, body: offering },
      { key, body: effort },
    ])
    const definitions = await client.callTool({
      name: "list_work_definitions",
      arguments: { slug: "example-follow-up", revision: 1 },
    })
    expect(definitions.isError).not.toBe(true)
    const executions = await client.callTool({
      name: "list_work_runs",
      arguments: { slug: "example-follow-up", tag: "customer" },
    })
    expect(executions.isError).not.toBe(true)
    const report = await client.callTool({
      name: "record_work_run",
      arguments: {
        execution: {
          id: crypto.randomUUID(),
          slug: "example-follow-up",
          definition_revision: 1,
          started_at: "2026-11-04T00:00:00.000Z",
          finished_at: "2026-11-04T00:01:00.000Z",
          outcome: "succeeded",
          summary: "Completed",
          ai_assisted: true,
          trigger: "scheduled",
        },
      },
    })
    expect(report.isError).not.toBe(true)
    const deleted = await client.callTool({
      name: "delete_work_definition",
      arguments: { slug: "example-follow-up", expected_revision: 1 },
    })
    expect(deleted.isError).not.toBe(true)
    const cascaded = await client.callTool({
      name: "delete_work_definition",
      arguments: { slug: "example-follow-up", expected_revision: 1, with_runs: true },
    })
    expect(cascaded.isError).not.toBe(true)
    const runId = crypto.randomUUID()
    const reporter = crypto.randomUUID()
    const removed = await client.callTool({
      name: "delete_work_run",
      arguments: { run_id: runId, reporter_account_id: reporter },
    })
    expect(removed.isError).not.toBe(true)
    expect(requests.slice(-6)).toEqual([
      "/api/work/routines/definitions",
      "/api/work/routines/runs",
      "/api/work/routines/runs",
      "/api/work/routines/definitions/example-follow-up",
      "/api/work/routines/definitions/example-follow-up",
      `/api/work/routines/runs/${runId}`,
    ])
  } finally {
    await client.close()
    await server.stop()
    await rm(directory, { recursive: true, force: true })
  }
}, 15_000)
