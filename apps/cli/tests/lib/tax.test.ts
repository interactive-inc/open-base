import { serveTestHttp } from "../../../../scripts/test-http"
import { expect, test } from "vitest"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { createCliTestClient } from "@/tests/support/cli-test-client"

test("CLI lists and saves tax profiles and sends calculations without an idempotency key", async () => {
  const directory = await mkdtemp(join(tmpdir(), "base-tax-"))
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
    const file = join(directory, "record.json")
    const record = { id: crypto.randomUUID(), expected_revision: 0 }
    await writeFile(file, JSON.stringify(record))
    const id = crypto.randomUUID()
    expect((await run(["tax", "profile", "list", "--id", id, "--history", "true"])).code).toBe(0)
    expect(
      (await run(["tax", "profile", "save", "--data", file, "--idempotency-key", key])).code,
    ).toBe(0)
    expect((await run(["tax", "calculate", "--data", file])).code).toBe(0)
    expect((await run(["tax", "deduction", "--data", file])).code).toBe(0)
    expect((await run(["tax", "rules", "--on", "2027-04-01"])).code).toBe(0)
    // 計算は保存しないので冪等キーを受けず、規則の一覧に絞り込みでない項目を付けても送らない。
    expect(
      (await run(["tax", "calculate", "--data", file, "--idempotency-key", key])).code,
    ).not.toBe(0)
    expect((await run(["tax", "rules", "--id", id])).code).not.toBe(0)
    expect((await run(["tax", "profile", "save", "--data", file])).code).not.toBe(0)
    expect((await run(["tax", "invoice", "list"])).code).not.toBe(0)
    expect(requests).toEqual([
      {
        method: "GET",
        path: "/api/accounting/taxes/profiles",
        query: `?id=${id}&history=true`,
        key: null,
        body: null,
      },
      { method: "POST", path: "/api/accounting/taxes/profiles", query: "", key, body: record },
      {
        method: "POST",
        path: "/api/accounting/taxes/calculations",
        query: "",
        key: null,
        body: record,
      },
      {
        method: "POST",
        path: "/api/accounting/taxes/deductions",
        query: "",
        key: null,
        body: record,
      },
      {
        method: "GET",
        path: "/api/accounting/taxes/rules",
        query: "?on=2027-04-01",
        key: null,
        body: null,
      },
    ])
  } finally {
    await server.stop()
    await rm(directory, { recursive: true, force: true })
  }
}, 30_000)
