import { serveTestHttp } from "../../../../scripts/test-http"
import { expect, test } from "vitest"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { createCliTestClient } from "@/tests/support/cli-test-client"

test("CLI lists, saves, acknowledges, reminds and deletes announcements", async () => {
  const directory = await mkdtemp(join(tmpdir(), "base-announcement-"))
  const requests: Array<{
    method: string
    path: string
    query: string
    key: string | null
    body: unknown
  }> = []
  const server = await serveTestHttp({
    port: 0,
    async fetch(request) {
      const url = new URL(request.url)
      requests.push({
        method: request.method,
        path: url.pathname,
        query: url.search,
        key: request.headers.get("idempotency-key"),
        body: request.method === "POST" ? await request.json() : null,
      })
      return Response.json({ data: [] })
    },
  })
  const run = createCliTestClient({
    entry: resolve(import.meta.dirname, "../../index.ts"),
    baseUrl: server.url.toString(),
    configDirectory: directory,
  })
  try {
    const key = crypto.randomUUID()
    const id = crypto.randomUUID()
    const file = join(directory, "announcement.json")
    const record = { id, expected_revision: 0 }
    await writeFile(file, JSON.stringify(record))
    expect((await run(["announcement", "list", "--pending", "true"])).code).toBe(0)
    expect(
      (await run(["announcement", "save", "--data", file, "--idempotency-key", key])).code,
    ).toBe(0)
    expect((await run(["announcement", "acknowledgments", "--id", id])).code).toBe(0)
    expect(
      (
        await run([
          "announcement",
          "acknowledge",
          "--id",
          id,
          "--revision",
          "2",
          "--idempotency-key",
          key,
        ])
      ).code,
    ).toBe(0)
    expect(
      (
        await run([
          "announcement",
          "remind",
          "--id",
          id,
          "--revision",
          "2",
          "--reason",
          "Due this week",
          "--idempotency-key",
          key,
        ])
      ).code,
    ).toBe(0)
    // 理由は省ける。
    expect(
      (
        await run([
          "announcement",
          "remind",
          "--id",
          id,
          "--revision",
          "2",
          "--idempotency-key",
          key,
        ])
      ).code,
    ).toBe(0)
    expect(
      (await run(["announcement", "delete", "--id", id, "--expected-revision", "3"])).code,
    ).toBe(0)
    // 削除には見ていた版が要る。
    expect((await run(["announcement", "delete", "--id", id])).code).not.toBe(0)
    // 書き込みには冪等キーが要り、確認には版が要り、一覧は告知の絞り込みだけを受ける。
    expect((await run(["announcement", "save", "--data", file])).code).not.toBe(0)
    expect(
      (await run(["announcement", "acknowledge", "--id", id, "--idempotency-key", key])).code,
    ).not.toBe(0)
    expect((await run(["announcement", "remind", "--id", id, "--revision", "2"])).code).not.toBe(0)
    expect((await run(["announcement", "list", "--status", "draft"])).code).not.toBe(0)
    expect((await run(["announcement", "publish"])).code).not.toBe(0)
    expect(requests).toEqual([
      {
        method: "GET",
        path: "/api/knowledge/announcements",
        query: "?pending=true",
        key: null,
        body: null,
      },
      { method: "POST", path: "/api/knowledge/announcements", query: "", key, body: record },
      {
        method: "GET",
        path: `/api/knowledge/announcements/${id}/acknowledgments`,
        query: "",
        key: null,
        body: null,
      },
      {
        method: "POST",
        path: `/api/knowledge/announcements/${id}/acknowledgments`,
        query: "",
        key,
        body: { revision: 2 },
      },
      {
        method: "POST",
        path: `/api/knowledge/announcements/${id}/reminders`,
        query: "",
        key,
        body: { revision: 2, reason: "Due this week" },
      },
      {
        method: "POST",
        path: `/api/knowledge/announcements/${id}/reminders`,
        query: "",
        key,
        body: { revision: 2 },
      },
      {
        method: "DELETE",
        path: `/api/knowledge/announcements/${id}`,
        query: "?expected_revision=3",
        key: null,
        body: null,
      },
    ])
  } finally {
    await server.stop()
    await rm(directory, { recursive: true, force: true })
  }
}, 30_000)
