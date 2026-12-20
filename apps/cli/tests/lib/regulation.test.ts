import { serveTestHttp } from "../../../../scripts/test-http"
import { expect, test } from "vitest"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { createCliTestClient } from "@/tests/support/cli-test-client"

test("CLI saves regulations, records procedures and acknowledgments, and reads effective versions", async () => {
  const directory = await mkdtemp(join(tmpdir(), "base-regulation-"))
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
    const event = join(directory, "event.json")
    const notice = { kind: "notified", revision: 2 }
    await writeFile(event, JSON.stringify(notice))
    expect((await run(["regulation", "list", "--kind", "agreement"])).code).toBe(0)
    expect((await run(["regulation", "save", "--data", file, "--idempotency-key", key])).code).toBe(
      0,
    )
    expect((await run(["regulation", "effective", "--on", "2027-05-01"])).code).toBe(0)
    expect((await run(["regulation", "events", "--id", id])).code).toBe(0)
    expect(
      (await run(["regulation", "event", "--id", id, "--data", event, "--idempotency-key", key]))
        .code,
    ).toBe(0)
    expect((await run(["regulation", "acknowledgments", "--id", id])).code).toBe(0)
    expect(
      (
        await run([
          "regulation",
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
    // 書き込みには冪等キーが要り、手続きと確認には規程の指定が要り、読み取りに書き込みの項目を付けても送らない。
    expect((await run(["regulation", "save", "--data", file])).code).not.toBe(0)
    expect((await run(["regulation", "events"])).code).not.toBe(0)
    expect((await run(["regulation", "event", "--id", id, "--data", event])).code).not.toBe(0)
    expect((await run(["regulation", "effective", "--revision", "2"])).code).not.toBe(0)
    expect((await run(["regulation", "list", "--kind", "contract"])).code).not.toBe(0)
    const path = "/api/governance/regulations"
    expect(requests).toEqual([
      { method: "GET", path, query: "?kind=agreement", key: null, body: null },
      { method: "POST", path, query: "", key, body: record },
      { method: "GET", path: `${path}/effective`, query: "?on=2027-05-01", key: null, body: null },
      { method: "GET", path: `${path}/${id}/events`, query: "", key: null, body: null },
      { method: "POST", path: `${path}/${id}/events`, query: "", key, body: notice },
      { method: "GET", path: `${path}/${id}/acknowledgments`, query: "", key: null, body: null },
      {
        method: "POST",
        path: `${path}/${id}/acknowledgments`,
        query: "",
        key,
        body: { revision: 2 },
      },
    ])
  } finally {
    await server.stop()
    await rm(directory, { recursive: true, force: true })
  }
}, 30_000)
