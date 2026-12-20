import { serveTestHttp } from "../../../../scripts/test-http"
import { expect, test } from "vitest"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { createCliTestClient } from "@/tests/support/cli-test-client"

test("CLI lists and saves fixed assets and runs, and reads the schedule and the property tax material", async () => {
  const directory = await mkdtemp(join(tmpdir(), "base-fixed-asset-"))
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
    const asset = crypto.randomUUID()
    const file = join(directory, "record.json")
    const record = { id: asset, expected_revision: 0 }
    await writeFile(file, JSON.stringify(record))
    const ok = async (args: string[]) => expect((await run(args)).code).toBe(0)
    await ok(["fixed-asset", "asset", "list", "--status", "in_service", "--method", "lump_sum"])
    await ok(["fixed-asset", "asset", "save", "--data", file, "--idempotency-key", key])
    await ok(["fixed-asset", "run", "list", "--through_month", "2027-09"])
    await ok(["fixed-asset", "run", "save", "--data", file, "--idempotency-key", key])
    await ok(["fixed-asset", "schedule", "--asset_id", asset, "--years", "3"])
    await ok(["fixed-asset", "property-tax", "--year", "2028"])
    // 書き込みには冪等キーが要り、予定には資産の指定、申告の材料には年が要り、他の資源の絞り込みは送らない。
    const fails = async (args: string[]) => expect((await run(args)).code).not.toBe(0)
    await fails(["fixed-asset", "asset", "save", "--data", file])
    await fails(["fixed-asset", "schedule"])
    await fails(["fixed-asset", "property-tax"])
    await fails(["fixed-asset", "run", "list", "--status", "in_service"])
    await fails(["fixed-asset", "asset", "list", "--through_month", "2027-09"])
    await fails(["fixed-asset", "schedule", "--asset_id", asset, "--year", "2028"])
    const path = "/api/accounting/fixed-assets"
    expect(requests).toEqual([
      { method: "GET", path, query: "?status=in_service&method=lump_sum", key: null, body: null },
      { method: "POST", path, query: "", key, body: record },
      {
        method: "GET",
        path: `${path}/runs`,
        query: "?through_month=2027-09",
        key: null,
        body: null,
      },
      { method: "POST", path: `${path}/runs`, query: "", key, body: record },
      {
        method: "GET",
        path: `${path}/${asset}/schedule`,
        query: "?years=3",
        key: null,
        body: null,
      },
      { method: "GET", path: `${path}/property-tax`, query: "?year=2028", key: null, body: null },
    ])
  } finally {
    await server.stop()
    await rm(directory, { recursive: true, force: true })
  }
}, 30_000)
