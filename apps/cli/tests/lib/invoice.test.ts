import { serveTestHttp } from "../../../../scripts/test-http"
import { expect, test } from "vitest"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { createCliTestClient } from "@/tests/support/cli-test-client"

test("CLI lists and saves invoices and payments, and reads receivables with their own filters", async () => {
  const directory = await mkdtemp(join(tmpdir(), "base-invoice-"))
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
    const invoice = crypto.randomUUID()
    expect((await run(["invoice", "list", "--status", "issued", "--kind", "return"])).code).toBe(0)
    expect((await run(["invoice", "save", "--data", file, "--idempotency-key", key])).code).toBe(0)
    expect((await run(["invoice", "payment", "list", "--invoice_id", invoice])).code).toBe(0)
    expect(
      (await run(["invoice", "payment", "save", "--data", file, "--idempotency-key", key])).code,
    ).toBe(0)
    expect((await run(["invoice", "receivables", "--overdue_on", "2027-06-01"])).code).toBe(0)
    // 保存には冪等キーが要り、各一覧は自分の絞り込みだけを受ける。
    expect((await run(["invoice", "save", "--data", file])).code).not.toBe(0)
    expect((await run(["invoice", "list", "--invoice_id", invoice])).code).not.toBe(0)
    expect((await run(["invoice", "payment", "list", "--kind", "invoice"])).code).not.toBe(0)
    expect((await run(["invoice", "receivables", "--status", "issued"])).code).not.toBe(0)
    expect((await run(["invoice", "list", "extra"])).code).not.toBe(0)
    const posted = (path: string) => ({ method: "POST", path, query: "", key, body: record })
    const read = (path: string, query: string) => ({
      method: "GET",
      path,
      query,
      key: null,
      body: null,
    })
    expect(requests).toEqual([
      read("/api/accounting/invoices", "?status=issued&kind=return"),
      posted("/api/accounting/invoices"),
      read("/api/accounting/invoices/payments", `?invoice_id=${invoice}`),
      posted("/api/accounting/invoices/payments"),
      read("/api/accounting/invoices/receivables", "?overdue_on=2027-06-01"),
    ])
  } finally {
    await server.stop()
    await rm(directory, { recursive: true, force: true })
  }
}, 30_000)
