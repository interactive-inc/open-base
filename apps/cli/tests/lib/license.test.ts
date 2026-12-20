import { serveTestHttp } from "../../../../scripts/test-http"
import { expect, test } from "vitest"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { createCliTestClient } from "@/tests/support/cli-test-client"

test("CLI lists and saves software subscriptions and seat assignments with an idempotency key", async () => {
  const directory = await mkdtemp(join(tmpdir(), "base-license-"))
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
    const license = crypto.randomUUID()
    const file = join(directory, "record.json")
    const record = { id: license, expected_revision: 0 }
    await writeFile(file, JSON.stringify(record))
    expect((await run(["license", "list", "--renews_by", "2027-04-30"])).code).toBe(0)
    expect((await run(["license", "save", "--data", file, "--idempotency-key", key])).code).toBe(0)
    expect(
      (await run(["license", "assignment", "list", "--license_id", license, "--active", "true"]))
        .code,
    ).toBe(0)
    expect(
      (await run(["license", "assignment", "save", "--data", file, "--idempotency-key", key])).code,
    ).toBe(0)
    // 書き込みには冪等キーが要り、一覧はそれぞれの絞り込みだけを受ける。
    expect((await run(["license", "save", "--data", file])).code).not.toBe(0)
    expect((await run(["license", "list", "--license_id", license])).code).not.toBe(0)
    expect(
      (await run(["license", "assignment", "list", "--renews_by", "2027-04-30"])).code,
    ).not.toBe(0)
    expect((await run(["license", "assign"])).code).not.toBe(0)
    expect(requests).toEqual([
      {
        method: "GET",
        path: "/api/asset/licenses",
        query: "?renews_by=2027-04-30",
        key: null,
        body: null,
      },
      { method: "POST", path: "/api/asset/licenses", query: "", key, body: record },
      {
        method: "GET",
        path: "/api/asset/licenses/assignments",
        query: `?license_id=${license}&active=true`,
        key: null,
        body: null,
      },
      { method: "POST", path: "/api/asset/licenses/assignments", query: "", key, body: record },
    ])
  } finally {
    await server.stop()
    await rm(directory, { recursive: true, force: true })
  }
}, 30_000)
