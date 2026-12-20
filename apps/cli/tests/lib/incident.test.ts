import { serveTestHttp } from "../../../../scripts/test-http"
import { expect, test } from "vitest"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { createCliTestClient } from "@/tests/support/cli-test-client"

test("CLI records incidents, progress entries, judgments, reports, reminders and reads deadlines", async () => {
  const directory = await mkdtemp(join(tmpdir(), "base-incident-"))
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
    const file = join(directory, "record.json")
    const record = { id, expected_revision: 0 }
    await writeFile(file, JSON.stringify(record))
    const write = (operation: string) => [
      "incident",
      operation,
      "--incident",
      id,
      "--data",
      file,
      "--idempotency-key",
      key,
    ]
    expect((await run(["incident", "list", "--status", "open"])).code).toBe(0)
    expect((await run(["incident", "show", "--incident", id])).code).toBe(0)
    expect((await run(["incident", "save", "--data", file, "--idempotency-key", key])).code).toBe(0)
    expect((await run(["incident", "entries", "--incident", id, "--limit", "10"])).code).toBe(0)
    expect((await run(write("append"))).code).toBe(0)
    expect((await run(write("judge"))).code).toBe(0)
    expect((await run(write("report"))).code).toBe(0)
    expect((await run(["incident", "remind", "--incident", id, "--deadline", "final"])).code).toBe(
      0,
    )
    expect((await run(["incident", "deadlines", "--within_days", "5"])).code).toBe(0)
    // 書き込みには冪等キーが要り、経過には事故の指定が要り、一覧は本文で検索させず、通知には期限の種類が要る。
    expect((await run(["incident", "save", "--data", file])).code).not.toBe(0)
    expect((await run(["incident", "entries"])).code).not.toBe(0)
    expect((await run(["incident", "list", "--search", "Example"])).code).not.toBe(0)
    expect((await run(["incident", "remind", "--incident", id])).code).not.toBe(0)
    const root = "/api/compliance/incidents"
    expect(requests).toEqual([
      { method: "GET", path: root, query: "?status=open", key: null, body: null },
      { method: "GET", path: `${root}/${id}`, query: "", key: null, body: null },
      { method: "POST", path: root, query: "", key, body: record },
      { method: "GET", path: `${root}/${id}/entries`, query: "?limit=10", key: null, body: null },
      { method: "POST", path: `${root}/${id}/entries`, query: "", key, body: record },
      { method: "POST", path: `${root}/${id}/judgments`, query: "", key, body: record },
      { method: "POST", path: `${root}/${id}/reports`, query: "", key, body: record },
      {
        method: "POST",
        path: `${root}/${id}/reminders`,
        query: "",
        key: null,
        body: { deadline: "final" },
      },
      {
        method: "GET",
        path: "/api/compliance/incident-deadlines",
        query: "?within_days=5",
        key: null,
        body: null,
      },
    ])
  } finally {
    await server.stop()
    await rm(directory, { recursive: true, force: true })
  }
}, 30_000)
