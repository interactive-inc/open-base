import { serveTestHttp } from "../../../../scripts/test-http"
import { expect, test } from "vitest"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { createCliTestClient } from "@/tests/support/cli-test-client"

test("CLI records inquiries, their entries, links, harassment cases, disclosure and erasure", async () => {
  const directory = await mkdtemp(join(tmpdir(), "base-inquiry-"))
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
    const person = crypto.randomUUID()
    const file = join(directory, "record.json")
    const record = { id, expected_revision: 0 }
    await writeFile(file, JSON.stringify(record))
    const write = (operation: string) => [
      "inquiry",
      operation,
      "--inquiry",
      id,
      "--data",
      file,
      "--idempotency-key",
      key,
    ]
    expect((await run(["inquiry", "list", "--status", "new"])).code).toBe(0)
    expect((await run(["inquiry", "save", "--data", file, "--idempotency-key", key])).code).toBe(0)
    expect((await run(["inquiry", "entries", "--inquiry", id])).code).toBe(0)
    expect((await run(write("append"))).code).toBe(0)
    expect((await run(["inquiry", "links", "--inquiry", id])).code).toBe(0)
    expect((await run(write("link"))).code).toBe(0)
    expect((await run(["inquiry", "harassment", "--inquiry", id])).code).toBe(0)
    expect((await run(write("flag"))).code).toBe(0)
    expect((await run(["inquiry", "disclosure", "--person_id", person])).code).toBe(0)
    expect((await run(write("erase"))).code).toBe(0)
    // 書き込みには冪等キーが要り、経過と事案には問い合わせの指定が要り、開示には人物の指定が要る。
    expect((await run(["inquiry", "save", "--data", file])).code).not.toBe(0)
    expect((await run(["inquiry", "entries"])).code).not.toBe(0)
    expect((await run(["inquiry", "disclosure"])).code).not.toBe(0)
    expect((await run(["inquiry", "entries", "--inquiry", id, "--history", "true"])).code).not.toBe(
      0,
    )
    const root = "/api/support/inquiries"
    expect(requests).toEqual([
      { method: "GET", path: root, query: "?status=new", key: null, body: null },
      { method: "POST", path: root, query: "", key, body: record },
      { method: "GET", path: `${root}/${id}/entries`, query: "", key: null, body: null },
      { method: "POST", path: `${root}/${id}/entries`, query: "", key, body: record },
      { method: "GET", path: `${root}/${id}/links`, query: "", key: null, body: null },
      { method: "POST", path: `${root}/${id}/links`, query: "", key, body: record },
      { method: "GET", path: `${root}/${id}/harassment`, query: "", key: null, body: null },
      { method: "POST", path: `${root}/${id}/harassment`, query: "", key, body: record },
      {
        method: "GET",
        path: `${root}/disclosure`,
        query: `?person_id=${person}`,
        key: null,
        body: null,
      },
      { method: "POST", path: `${root}/${id}/erasure`, query: "", key, body: record },
    ])
  } finally {
    await server.stop()
    await rm(directory, { recursive: true, force: true })
  }
}, 30_000)
