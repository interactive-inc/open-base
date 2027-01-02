import { serveTestHttp } from "../../../../../scripts/test-http"
import { expect, test } from "vitest"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { createMcpTestClient } from "@/mcp/tests/support/mcp-test-client"

test("本人の未処理と未読を照会し、権限不足、障害、続きのある一覧を空と区別する", async () => {
  const directory = await mkdtemp(join(tmpdir(), "base-workday-"))
  const urls: URL[] = []
  const id = crypto.randomUUID()
  const nextCursor = crypto.randomUUID()
  let status = 200
  const server = await serveTestHttp({
    port: 0,
    fetch(request) {
      const url = new URL(request.url)
      urls.push(url)
      if (request.method !== "GET") {
        return new Response(null, { status: 405 })
      }
      if (url.pathname === "/api/company/application-requests/inbox") {
        return Response.json({
          total: 12,
          data: Array.from({ length: 10 }, (_, i) => ({
            id: i + 1,
            template_name: "Order",
            applicant_name: "hidden",
            created_at: "2026-12-20T00:00:00.000Z",
          })),
        })
      }
      if (url.pathname === "/api/work/tasks") {
        if (status !== 200) {
          return Response.json({ detail: "hidden" }, { status })
        }
        return Response.json({
          nextCursor,
          workItems: [
            {
              id,
              title: "Review",
              revision: 3,
              dueAt: null,
              state: "review_pending",
              handover: null,
              result: { summary: "hidden" },
            },
          ],
        })
      }
      if (url.pathname === "/api/system/notifications/unread-count") {
        return Response.json({ unread_count: 2 })
      }
      if (url.pathname === "/api/system/notifications") {
        return Response.json({ data: [] })
      }
      return new Response(null, { status: 404 })
    },
  })
  const client = await createMcpTestClient({
    entry: resolve(import.meta.dirname, "./support/stdio.ts"),
    baseUrl: server.url.toString(),
    configDirectory: directory,
  })
  try {
    const call = () => client.callTool({ name: "get_my_workday", arguments: {} })
    const read = async () => {
      const response = await call()
      expect(response.isError).not.toBe(true)
      expect(JSON.stringify(response)).not.toContain("hidden")
      return JSON.parse((response.content as { text: string }[])[0]!.text)
    }
    const result = await read()
    expect(result.applications.total).toBe(12)
    expect(result.applications.items[0].decision_url).toBe(
      server.url.origin + "/decisions/applications/1",
    )
    expect(result.work.items[0]).toMatchObject({
      id,
      next: "review_result",
      decision_url: server.url.origin + "/decisions/tasks/" + id,
    })
    expect(result.notifications.unread_count).toBe(2)
    for (const group of [result.applications, result.work, result.notifications]) {
      const page = await client.callTool({ name: group.next.tool, arguments: group.next.arguments })
      expect(page.isError).not.toBe(true)
    }
    expect(urls.map((url) => Object.fromEntries(url.searchParams))).toEqual([
      { sort: "created_at_asc", limit: "10" },
      { inbox: "true", limit: "10" },
      {},
      { sort: "created_at_asc", limit: "10", offset: "10" },
      { inbox: "true", limit: "10", after: nextCursor },
      { read: "false" },
    ])
    status = 403
    expect((await read()).work).toEqual({ status: "not_permitted" })
    status = 503
    const failure = await call()
    expect(failure.isError).toBe(true)
    expect(JSON.stringify(failure)).not.toContain("hidden")
  } finally {
    await client.close()
    await server.stop()
    await rm(directory, { recursive: true, force: true })
  }
}, 30000)
