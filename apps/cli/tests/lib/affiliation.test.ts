import { serveTestHttp } from "../../../../scripts/test-http"
import { expect, test } from "vitest"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { createCliTestClient } from "@/tests/support/cli-test-client"

test("CLI records affiliations, their decision roles and notes", async () => {
  const directory = await mkdtemp(join(tmpdir(), "base-affiliation-"))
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
    expect((await run(["affiliation", "list", "--person_id", person])).code).toBe(0)
    expect(
      (await run(["affiliation", "save", "--data", file, "--idempotency-key", key])).code,
    ).toBe(0)
    expect((await run(["affiliation", "roles", "--affiliation", id])).code).toBe(0)
    expect(
      (
        await run([
          "affiliation",
          "role",
          "--affiliation",
          id,
          "--data",
          file,
          "--idempotency-key",
          key,
        ])
      ).code,
    ).toBe(0)
    expect((await run(["affiliation", "notes", "--affiliation", id])).code).toBe(0)
    expect(
      (
        await run([
          "affiliation",
          "note",
          "--affiliation",
          id,
          "--data",
          file,
          "--idempotency-key",
          key,
        ])
      ).code,
    ).toBe(0)
    // 書き込みには冪等キーが要り、役割とメモには所属の指定が要る。
    expect((await run(["affiliation", "save", "--data", file])).code).not.toBe(0)
    expect((await run(["affiliation", "roles"])).code).not.toBe(0)
    expect((await run(["affiliation", "list", "--affiliation", id])).code).not.toBe(0)
    const root = "/api/external/affiliations"
    expect(requests).toEqual([
      { method: "GET", path: root, query: `?person_id=${person}`, key: null, body: null },
      { method: "POST", path: root, query: "", key, body: record },
      { method: "GET", path: `${root}/${id}/roles`, query: "", key: null, body: null },
      { method: "POST", path: `${root}/${id}/roles`, query: "", key, body: record },
      { method: "GET", path: `${root}/${id}/notes`, query: "", key: null, body: null },
      { method: "POST", path: `${root}/${id}/notes`, query: "", key, body: record },
    ])
  } finally {
    await server.stop()
    await rm(directory, { recursive: true, force: true })
  }
}, 30_000)
