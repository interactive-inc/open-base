import { serveTestHttp } from "../../../../scripts/test-http"
import { expect, test } from "vitest"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { createCliTestClient } from "@/tests/support/cli-test-client"

test("CLI records meetings, results, minutes, signatures, written resolutions, consents, articles and inspections", async () => {
  const directory = await mkdtemp(join(tmpdir(), "base-resolution-"))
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
    const file = join(directory, "record.json")
    const record = { id, expected_revision: 0 }
    await writeFile(file, JSON.stringify(record))
    const write = (operation: string, ...extra: string[]) => [
      "resolution",
      operation,
      ...extra,
      "--data",
      file,
      "--idempotency-key",
      key,
    ]
    expect(
      (await run(["resolution", "meetings", "--body", "board", "--status", "held"])).code,
    ).toBe(0)
    expect((await run(["resolution", "meeting", "--meeting", id])).code).toBe(0)
    expect((await run(write("meeting-save"))).code).toBe(0)
    expect((await run(write("result", "--meeting", id))).code).toBe(0)
    expect((await run(write("minutes", "--meeting", id))).code).toBe(0)
    expect((await run(write("sign", "--meeting", id))).code).toBe(0)
    expect((await run(["resolution", "written", "--limit", "10"])).code).toBe(0)
    expect((await run(["resolution", "written-show", "--written", id])).code).toBe(0)
    expect((await run(write("written-save"))).code).toBe(0)
    expect((await run(write("consent", "--written", id))).code).toBe(0)
    expect((await run(["resolution", "articles"])).code).toBe(0)
    expect((await run(write("articles-save"))).code).toBe(0)
    expect((await run(["resolution", "inspections", "--status", "refused"])).code).toBe(0)
    expect((await run(write("inspection"))).code).toBe(0)
    // 書き込みには冪等キーが要り、会議と提案の指定が要り、状態は一覧ごとに確かめる。
    expect((await run(["resolution", "minutes", "--meeting", id, "--data", file])).code).not.toBe(0)
    expect((await run(write("result"))).code).not.toBe(0)
    expect((await run(["resolution", "written-show"])).code).not.toBe(0)
    expect((await run(["resolution", "meetings", "--status", "refused"])).code).not.toBe(0)
    expect((await run(["resolution", "inspections", "--status", "held"])).code).not.toBe(0)
    const root = "/api/governance"
    const post = (path: string) => ({ method: "POST", path, query: "", key, body: record })
    const get = (path: string, query = "") => ({
      method: "GET",
      path,
      query,
      key: null,
      body: null,
    })
    expect(requests).toEqual([
      get(`${root}/meetings`, "?body=board&status=held"),
      get(`${root}/meetings/${id}`),
      post(`${root}/meetings`),
      post(`${root}/meetings/${id}/resolutions`),
      post(`${root}/meetings/${id}/minutes`),
      post(`${root}/meetings/${id}/signatures`),
      get(`${root}/written-resolutions`, "?limit=10"),
      get(`${root}/written-resolutions/${id}`),
      post(`${root}/written-resolutions`),
      post(`${root}/written-resolutions/${id}/consents`),
      get(`${root}/resolution-articles`),
      post(`${root}/resolution-articles`),
      get(`${root}/resolution-inspections`, "?status=refused"),
      post(`${root}/resolution-inspections`),
    ])
  } finally {
    await server.stop()
    await rm(directory, { recursive: true, force: true })
  }
}, 30_000)
