import { serveTestHttp } from "../../../../scripts/test-http"
import { expect, test } from "vitest"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { createCliTestClient } from "@/tests/support/cli-test-client"

test("CLI lists expense claims by date, amount and payee, and saves them with an idempotency key", async () => {
  const directory = await mkdtemp(join(tmpdir(), "base-expense-"))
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
    const payee = crypto.randomUUID()
    expect(
      (
        await run([
          "expense",
          "list",
          "--from",
          "2027-04-01",
          "--max_minor",
          "5000",
          "--counterparty_id",
          payee,
        ])
      ).code,
    ).toBe(0)
    expect((await run(["expense", "save", "--data", file, "--idempotency-key", key])).code).toBe(0)
    // 保存には冪等キーが要り、一覧は経費の絞り込みだけを受ける。
    expect((await run(["expense", "save", "--data", file])).code).not.toBe(0)
    expect((await run(["expense", "list", "--kind", "invoice"])).code).not.toBe(0)
    expect((await run(["expense", "list", "--max_minor", "-1"])).code).not.toBe(0)
    expect((await run(["expense", "pay"])).code).not.toBe(0)
    expect(requests).toEqual([
      {
        method: "GET",
        path: "/api/accounting/expenses",
        query: `?from=2027-04-01&max_minor=5000&counterparty_id=${payee}`,
        key: null,
        body: null,
      },
      { method: "POST", path: "/api/accounting/expenses", query: "", key, body: record },
    ])
  } finally {
    await server.stop()
    await rm(directory, { recursive: true, force: true })
  }
}, 30_000)
