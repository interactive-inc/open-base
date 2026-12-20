import { serveTestHttp } from "../../../../scripts/test-http"
import { expect, test } from "vitest"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { createCliTestClient } from "@/tests/support/cli-test-client"

test("CLI lists and saves targets, probabilities and snapshots and reads the outlook", async () => {
  const directory = await mkdtemp(join(tmpdir(), "base-target-"))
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
    const target = crypto.randomUUID()
    const file = join(directory, "record.json")
    const record = { id: target, expected_revision: 0 }
    await writeFile(file, JSON.stringify(record))
    expect((await run(["target", "list", "--scope", "company"])).code).toBe(0)
    expect((await run(["target", "save", "--data", file, "--idempotency-key", key])).code).toBe(0)
    expect((await run(["target", "outlook", "--target_id", target])).code).toBe(0)
    expect((await run(["target", "probability", "list", "--active_on", "2027-05-01"])).code).toBe(0)
    expect(
      (await run(["target", "probability", "save", "--data", file, "--idempotency-key", key])).code,
    ).toBe(0)
    expect((await run(["target", "snapshot", "list", "--target_id", target])).code).toBe(0)
    expect(
      (await run(["target", "snapshot", "save", "--data", file, "--idempotency-key", key])).code,
    ).toBe(0)
    // 書き込みには冪等キーが要り、一覧はそれぞれの絞り込みだけを受け、見通しには目標の指定が要る。
    expect((await run(["target", "save", "--data", file])).code).not.toBe(0)
    expect((await run(["target", "list", "--target_id", target])).code).not.toBe(0)
    expect((await run(["target", "probability", "list", "--scope", "company"])).code).not.toBe(0)
    expect((await run(["target", "outlook"])).code).not.toBe(0)
    expect(
      (await run(["target", "outlook", "--target_id", target, "--active_on", "2027-05-01"])).code,
    ).not.toBe(0)
    const paths = "/api/commerce/targets"
    expect(requests).toEqual([
      { method: "GET", path: paths, query: "?scope=company", key: null, body: null },
      { method: "POST", path: paths, query: "", key, body: record },
      { method: "GET", path: `${paths}/${target}/outlook`, query: "", key: null, body: null },
      {
        method: "GET",
        path: `${paths}/probabilities`,
        query: "?active_on=2027-05-01",
        key: null,
        body: null,
      },
      { method: "POST", path: `${paths}/probabilities`, query: "", key, body: record },
      {
        method: "GET",
        path: `${paths}/snapshots`,
        query: `?target_id=${target}`,
        key: null,
        body: null,
      },
      { method: "POST", path: `${paths}/snapshots`, query: "", key, body: record },
    ])
  } finally {
    await server.stop()
    await rm(directory, { recursive: true, force: true })
  }
}, 30_000)
