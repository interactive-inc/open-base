import { serveTestHttp } from "../../../../scripts/test-http"
import { expect, test } from "vitest"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { createCliTestClient } from "@/tests/support/cli-test-client"

test("CLI records privacy requests, verifications, actions, disclosures, erasures, provisions and notices", async () => {
  const directory = await mkdtemp(join(tmpdir(), "base-privacy-"))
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
    const write = (operation: string) => [
      "privacy",
      operation,
      "--request",
      id,
      "--data",
      file,
      "--idempotency-key",
      key,
    ]
    const save = (operation: string) => [
      "privacy",
      operation,
      "--data",
      file,
      "--idempotency-key",
      key,
    ]
    expect((await run(["privacy", "list", "--status", "received"])).code).toBe(0)
    expect((await run(save("save"))).code).toBe(0)
    expect((await run(["privacy", "verifications", "--request", id])).code).toBe(0)
    expect((await run(write("verify"))).code).toBe(0)
    expect((await run(["privacy", "actions", "--request", id])).code).toBe(0)
    expect((await run(write("record"))).code).toBe(0)
    expect((await run(write("disclose"))).code).toBe(0)
    expect((await run(write("erase"))).code).toBe(0)
    expect((await run(["privacy", "provisions", "--person_id", person])).code).toBe(0)
    expect((await run(save("provide"))).code).toBe(0)
    expect((await run(["privacy", "notices"])).code).toBe(0)
    expect((await run(save("publish"))).code).toBe(0)
    // 書き込みには冪等キーが要り、本人確認と対応には請求の指定が要り、請求の一覧は名前で検索させない。
    expect((await run(["privacy", "save", "--data", file])).code).not.toBe(0)
    expect((await run(["privacy", "verifications"])).code).not.toBe(0)
    expect((await run(["privacy", "list", "--search", "Example"])).code).not.toBe(0)
    expect(
      (await run(["privacy", "disclose", "--data", file, "--idempotency-key", key])).code,
    ).not.toBe(0)
    const root = "/api/compliance/privacy-requests"
    expect(requests).toEqual([
      { method: "GET", path: root, query: "?status=received", key: null, body: null },
      { method: "POST", path: root, query: "", key, body: record },
      { method: "GET", path: `${root}/${id}/verifications`, query: "", key: null, body: null },
      { method: "POST", path: `${root}/${id}/verifications`, query: "", key, body: record },
      { method: "GET", path: `${root}/${id}/actions`, query: "", key: null, body: null },
      { method: "POST", path: `${root}/${id}/actions`, query: "", key, body: record },
      { method: "POST", path: `${root}/${id}/disclosures`, query: "", key, body: record },
      { method: "POST", path: `${root}/${id}/erasures`, query: "", key, body: record },
      {
        method: "GET",
        path: "/api/compliance/privacy-provisions",
        query: `?person_id=${person}`,
        key: null,
        body: null,
      },
      { method: "POST", path: "/api/compliance/privacy-provisions", query: "", key, body: record },
      { method: "GET", path: "/api/compliance/privacy-notices", query: "", key: null, body: null },
      { method: "POST", path: "/api/compliance/privacy-notices", query: "", key, body: record },
    ])
  } finally {
    await server.stop()
    await rm(directory, { recursive: true, force: true })
  }
}, 30_000)
