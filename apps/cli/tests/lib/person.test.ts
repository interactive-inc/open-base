import { serveTestHttp } from "../../../../scripts/test-http"
import { expect, test } from "vitest"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { createCliTestClient } from "@/tests/support/cli-test-client"

test("CLI saves external people and their notes", async () => {
  const directory = await mkdtemp(join(tmpdir(), "base-person-"))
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
    expect((await run(["person", "list", "--search", "Alex"])).code).toBe(0)
    expect((await run(["person", "save", "--data", file, "--idempotency-key", key])).code).toBe(0)
    expect(
      (await run(["person", "list", "--link_kind", "email", "--link_id", "you@example.com"])).code,
    ).toBe(0)
    expect((await run(["person", "register", "--data", file, "--idempotency-key", key])).code).toBe(
      0,
    )
    expect((await run(["person", "notes", "--person", id])).code).toBe(0)
    expect(
      (await run(["person", "note", "--person", id, "--data", file, "--idempotency-key", key]))
        .code,
    ).toBe(0)
    // 書き込みには冪等キーが要り、メモには人物の指定が要る。
    expect((await run(["person", "save", "--data", file])).code).not.toBe(0)
    expect((await run(["person", "notes"])).code).not.toBe(0)
    expect((await run(["person", "list", "--person", id])).code).not.toBe(0)
    const root = "/api/external/people"
    expect(requests).toEqual([
      { method: "GET", path: root, query: "?search=Alex", key: null, body: null },
      { method: "POST", path: root, query: "", key, body: record },
      {
        method: "GET",
        path: root,
        query: "?link_kind=email&link_id=you%40example.com",
        key: null,
        body: null,
      },
      { method: "POST", path: `${root}/registrations`, query: "", key, body: record },
      { method: "GET", path: `${root}/${id}/notes`, query: "", key: null, body: null },
      { method: "POST", path: `${root}/${id}/notes`, query: "", key, body: record },
    ])
  } finally {
    await server.stop()
    await rm(directory, { recursive: true, force: true })
  }
}, 30_000)
