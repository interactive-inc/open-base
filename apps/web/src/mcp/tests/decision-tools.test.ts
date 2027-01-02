import { serveTestHttp } from "../../../../../scripts/test-http"
import { expect, test } from "vitest"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { createMcpTestClient } from "@/mcp/tests/support/mcp-test-client"

/** 承認・却下・差し戻しは人がブラウザーで行う。MCPは判断を受け付けず、開く画面のURLだけを返す。 */
test("MCP does not record decisions and returns the decision page URL", async () => {
  const directory = await mkdtemp(join(tmpdir(), "base-mcp-decision-"))
  const requests: string[] = []
  const server = await serveTestHttp({
    port: 0,
    fetch(request) {
      requests.push(new URL(request.url).pathname)
      return Response.json({ status: "ok" })
    },
  })
  const client = await createMcpTestClient({
    entry: resolve(import.meta.dirname, "./support/stdio.ts"),
    baseUrl: server.url.toString(),
    configDirectory: directory,
  })
  try {
    const { tools } = await client.listTools()
    const names = tools.map((tool) => tool.name)
    expect(names).toContain("get_decision_url")
    expect(names).not.toContain("application_requests_approve")
    expect(names).not.toContain("application_requests_reject")
    const command = tools.find((tool) => tool.name === "run_review_sheet_command")
    expect(JSON.stringify(command?.inputSchema)).not.toContain("decide")

    const origin = server.url.origin
    const sheetId = crypto.randomUUID()
    for (const [kind, id, url] of [
      ["application", "12", `${origin}/decisions/applications/12`],
      ["work_item", sheetId, `${origin}/decisions/tasks/${sheetId}`],
      ["review_sheet", sheetId, `${origin}/decisions/reviews/${sheetId}`],
    ] as const) {
      const result = await client.callTool({ name: "get_decision_url", arguments: { kind, id } })
      expect(result.isError).not.toBe(true)
      const content = result.content as Array<{ type: string; text: string }>
      expect(JSON.parse(content[0]?.text ?? "{}")).toMatchObject({ url })
    }
    for (const name of ["approve_work_item", "return_work_item", "tasks_approve", "tasks_return"]) {
      const tool = tools.find((entry) => entry.name === name)
      if (name.startsWith("tasks_")) {
        // 旧名は一覧に出さず、呼び出しだけを受ける。
        expect(tool).toBeUndefined()
      } else {
        expect(tool?.annotations?.readOnlyHint).toBe(true)
        expect(Object.keys(tool?.inputSchema.properties ?? {})).toEqual(["id"])
      }
      const result = await client.callTool({ name, arguments: { id: sheetId } })
      expect(result.isError).not.toBe(true)
      const content = result.content as Array<{ type: string; text: string }>
      expect(JSON.parse(content[0]?.text ?? "{}")).toMatchObject({
        url: `${origin}/decisions/tasks/${sheetId}`,
      })
    }
    for (const [kind, id] of [
      ["work_item", "../1"],
      ["application", "../1"],
      ["application", sheetId],
      ["review_sheet", "12"],
    ] as const) {
      const result = await client.callTool({ name: "get_decision_url", arguments: { kind, id } })
      expect(result.isError).toBe(true)
    }

    for (const action of ["approve", "reject"]) {
      const result = await client.callTool({
        name: "request_foundation_api",
        arguments: {
          path: `/company/application-requests/12/${action}`,
          method: "POST",
          body: { comment: null },
        },
      })
      expect(result.isError).toBe(true)
    }
    for (const action of ["approve", "reject", "return"]) {
      const result = await client.callTool({
        name: "run_review_sheet_command",
        arguments: {
          sheet_id: sheetId,
          idempotency_key: crypto.randomUUID(),
          command: {
            operation: "decide",
            action,
            expected_revision: 2,
            reason: "Check",
            target: {
              proposal_version: 1,
              proposal_digest: "0".repeat(64),
              task_key: "review",
              task_round: 1,
            },
          },
        },
      })
      expect(result.isError).toBe(true)
    }
    expect(requests).toEqual([])
  } finally {
    await client.close()
    await server.stop()
    await rm(directory, { recursive: true, force: true })
  }
}, 15_000)
