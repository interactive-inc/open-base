import { serveTestHttp } from "../../../../scripts/test-http"
import { expect, test } from "vitest"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { createCliTestClient } from "@/tests/support/cli-test-client"

test("CLI lists and saves budgets and reads the variance of a budget", async () => {
  const directory = await mkdtemp(join(tmpdir(), "base-budget-"))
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
    const budget = crypto.randomUUID()
    const file = join(directory, "record.json")
    const record = { id: budget, expected_revision: 0 }
    await writeFile(file, JSON.stringify(record))
    expect((await run(["budget", "list", "--month", "2027-05", "--status", "draft"])).code).toBe(0)
    expect((await run(["budget", "save", "--data", file, "--idempotency-key", key])).code).toBe(0)
    expect((await run(["budget", "variance", "--budget_id", budget])).code).toBe(0)
    expect((await run(["budget", "variance", "--budget_id", budget, "--revision", "2"])).code).toBe(
      0,
    )
    // 書き込みには冪等キーが要り、予実には予算の指定が要り、一覧の絞り込みを予実に付けても送らない。
    expect((await run(["budget", "save", "--data", file])).code).not.toBe(0)
    expect((await run(["budget", "variance"])).code).not.toBe(0)
    expect(
      (await run(["budget", "variance", "--budget_id", budget, "--month", "2027-05"])).code,
    ).not.toBe(0)
    expect((await run(["budget", "list", "--budget_id", budget])).code).not.toBe(0)
    expect((await run(["budget", "list", "--month", "2027-13"])).code).not.toBe(0)
    const path = "/api/accounting/budgets"
    expect(requests).toEqual([
      { method: "GET", path, query: "?status=draft&month=2027-05", key: null, body: null },
      { method: "POST", path, query: "", key, body: record },
      { method: "GET", path: `${path}/${budget}/variance`, query: "", key: null, body: null },
      {
        method: "GET",
        path: `${path}/${budget}/variance`,
        query: "?revision=2",
        key: null,
        body: null,
      },
    ])
  } finally {
    await server.stop()
    await rm(directory, { recursive: true, force: true })
  }
}, 30_000)
