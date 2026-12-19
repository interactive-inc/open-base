import { serveTestHttp } from "../../../../scripts/test-http"
import { expect, test } from "vitest"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { createCliTestClient } from "@/tests/support/cli-test-client"

test("CLI lists and saves journal records, passes step-up only to entries and periods, and reads books", async () => {
  const directory = await mkdtemp(join(tmpdir(), "base-journal-"))
  const requests: Array<{
    method: string
    path: string
    query: string
    key: string | null
    stepUp: string | null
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
        stepUp: request.headers.get("x-system-step-up"),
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
    const token = "0123456789abcdef".repeat(4)
    const file = join(directory, "record.json")
    const record = { id: crypto.randomUUID(), expected_revision: 0 }
    await writeFile(file, JSON.stringify(record))
    const save = (resource: string, ...extra: string[]) =>
      run(["journal", resource, "save", "--data", file, "--idempotency-key", key, ...extra])
    expect((await run(["journal", "account", "list", "--search", "100"])).code).toBe(0)
    expect((await save("account")).code).toBe(0)
    expect(
      (
        await run([
          "journal",
          "entry",
          "list",
          "--from",
          "2027-04-01",
          "--min_amount",
          "1000",
          "--status",
          "posted",
        ])
      ).code,
    ).toBe(0)
    expect((await save("entry", "--step-up", token)).code).toBe(0)
    expect((await save("period", "--step-up", token)).code).toBe(0)
    expect(
      (
        await run([
          "journal",
          "ledger",
          "--account_code",
          "100",
          "--from",
          "2027-04-01",
          "--to",
          "2027-04-30",
        ])
      ).code,
    ).toBe(0)
    expect(
      (await run(["journal", "trial-balance", "--from", "2027-04-01", "--to", "2027-04-30"])).code,
    ).toBe(0)
    // 保存には冪等キーが要り、勘定科目は再認証を受けず、一覧に別の資源の絞り込みを付けても送らない。
    expect((await run(["journal", "entry", "save", "--data", file])).code).not.toBe(0)
    expect((await save("account", "--step-up", token)).code).not.toBe(0)
    expect((await run(["journal", "period", "list", "--min_amount", "1"])).code).not.toBe(0)
    expect((await run(["journal", "trial-balance", "--account_code", "100"])).code).not.toBe(0)
    expect((await run(["journal", "statement", "list"])).code).not.toBe(0)
    const posted = (path: string, stepUp: string | null) => ({
      method: "POST",
      path,
      query: "",
      key,
      stepUp,
      body: record,
    })
    const read = (path: string, query: string) => ({
      method: "GET",
      path,
      query,
      key: null,
      stepUp: null,
      body: null,
    })
    expect(requests).toEqual([
      read("/api/accounting/journals/accounts", "?search=100"),
      posted("/api/accounting/journals/accounts", null),
      read("/api/accounting/journals/entries", "?from=2027-04-01&min_amount=1000&status=posted"),
      posted("/api/accounting/journals/entries", token),
      posted("/api/accounting/journals/periods", token),
      read("/api/accounting/journals/ledgers", "?from=2027-04-01&to=2027-04-30&account_code=100"),
      read("/api/accounting/journals/trial-balances", "?from=2027-04-01&to=2027-04-30"),
    ])
  } finally {
    await server.stop()
    await rm(directory, { recursive: true, force: true })
  }
}, 30_000)
