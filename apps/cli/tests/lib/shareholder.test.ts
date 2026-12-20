import { serveTestHttp } from "../../../../scripts/test-http"
import { expect, test } from "vitest"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { createCliTestClient } from "@/tests/support/cli-test-client"

test("CLI records share classes, register entries, links, movements and inspections and reads the register", async () => {
  const directory = await mkdtemp(join(tmpdir(), "base-shareholder-"))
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
      "shareholder",
      operation,
      "--data",
      file,
      "--idempotency-key",
      key,
    ]
    expect((await run(["shareholder", "classes", "--id", id, "--history", "true"])).code).toBe(0)
    expect((await run(write("class-save"))).code).toBe(0)
    expect((await run(["shareholder", "list", "--limit", "10"])).code).toBe(0)
    expect((await run(["shareholder", "show", "--shareholder", id])).code).toBe(0)
    expect((await run(write("save"))).code).toBe(0)
    expect((await run([...write("link"), "--shareholder", id])).code).toBe(0)
    expect((await run(["shareholder", "movements", "--shareholder_id", id])).code).toBe(0)
    expect((await run(write("move"))).code).toBe(0)
    expect((await run(["shareholder", "register", "--as_of", "2027-04-30"])).code).toBe(0)
    expect((await run(["shareholder", "inspections", "--status", "refused"])).code).toBe(0)
    expect((await run(write("inspection"))).code).toBe(0)
    // 書き込みには冪等キーが要り、詳細には記載の指定が要り、一覧は名前で検索させず、日付の形を確かめる。
    expect((await run(["shareholder", "move", "--data", file])).code).not.toBe(0)
    expect((await run(["shareholder", "show"])).code).not.toBe(0)
    expect((await run(["shareholder", "list", "--search", "Example"])).code).not.toBe(0)
    expect((await run(["shareholder", "register", "--as_of", "April"])).code).not.toBe(0)
    const root = "/api/governance"
    expect(requests).toEqual([
      {
        method: "GET",
        path: `${root}/shareholder-classes`,
        query: `?id=${id}&history=true`,
        key: null,
        body: null,
      },
      { method: "POST", path: `${root}/shareholder-classes`, query: "", key, body: record },
      { method: "GET", path: `${root}/shareholders`, query: "?limit=10", key: null, body: null },
      { method: "GET", path: `${root}/shareholders/${id}`, query: "", key: null, body: null },
      { method: "POST", path: `${root}/shareholders`, query: "", key, body: record },
      { method: "POST", path: `${root}/shareholders/${id}/links`, query: "", key, body: record },
      {
        method: "GET",
        path: `${root}/shareholder-movements`,
        query: `?shareholder_id=${id}`,
        key: null,
        body: null,
      },
      { method: "POST", path: `${root}/shareholder-movements`, query: "", key, body: record },
      {
        method: "GET",
        path: `${root}/shareholder-register`,
        query: "?as_of=2027-04-30",
        key: null,
        body: null,
      },
      {
        method: "GET",
        path: `${root}/shareholder-inspections`,
        query: "?status=refused",
        key: null,
        body: null,
      },
      { method: "POST", path: `${root}/shareholder-inspections`, query: "", key, body: record },
    ])
  } finally {
    await server.stop()
    await rm(directory, { recursive: true, force: true })
  }
}, 30_000)
