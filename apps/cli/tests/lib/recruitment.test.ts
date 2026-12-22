import { serveTestHttp } from "../../../../scripts/test-http"
import { expect, test } from "vitest"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { createCliTestClient } from "@/tests/support/cli-test-client"

test("CLI lists and saves recruitment records and erases a candidate with an idempotency key", async () => {
  const directory = await mkdtemp(join(tmpdir(), "base-recruitment-"))
  const requests: Array<{ path: string; query: string; key: string | null; body: unknown }> = []
  const server = await serveTestHttp({
    port: 0,
    async fetch(request) {
      const url = new URL(request.url)
      requests.push({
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
    const file = join(directory, "record.json")
    const record = { id: crypto.randomUUID(), expected_revision: 0 }
    await writeFile(file, JSON.stringify(record))
    const id = crypto.randomUUID()
    expect((await run(["recruitment", "posting", "list"])).code).toBe(0)
    expect(
      (await run(["recruitment", "application", "list", "--id", id, "--history", "true"])).code,
    ).toBe(0)
    expect((await run(["recruitment", "erasure", "list", "--due_by", "2026-12-31"])).code).toBe(0)
    for (const resource of ["posting", "application"]) {
      expect(
        (await run(["recruitment", resource, "save", "--data", file, "--idempotency-key", key]))
          .code,
      ).toBe(0)
    }
    const erasure = { candidate_id: crypto.randomUUID(), basis: "candidate_request" }
    await writeFile(file, JSON.stringify(erasure))
    expect(
      (await run(["recruitment", "erasure", "execute", "--data", file, "--idempotency-key", key]))
        .code,
    ).toBe(0)
    // 消去は保存と同じ名前では送らず、一覧に絞り込みでない項目を付けても送らない。
    expect(
      (await run(["recruitment", "erasure", "save", "--data", file, "--idempotency-key", key]))
        .code,
    ).not.toBe(0)
    expect((await run(["recruitment", "erasure", "list", "--id", id])).code).not.toBe(0)
    expect((await run(["recruitment", "candidate", "list"])).code).not.toBe(0)
    expect(requests).toEqual([
      { path: "/api/talent/recruitments/postings", query: "", key: null, body: null },
      {
        path: "/api/talent/recruitments/applications",
        query: `?id=${id}&history=true`,
        key: null,
        body: null,
      },
      {
        path: "/api/talent/recruitments/erasures",
        query: "?due_by=2026-12-31",
        key: null,
        body: null,
      },
      { path: "/api/talent/recruitments/postings", query: "", key, body: record },
      { path: "/api/talent/recruitments/applications", query: "", key, body: record },
      { path: "/api/talent/recruitments/erasures", query: "", key, body: erasure },
    ])
  } finally {
    await server.stop()
    await rm(directory, { recursive: true, force: true })
  }
}, 30_000)
