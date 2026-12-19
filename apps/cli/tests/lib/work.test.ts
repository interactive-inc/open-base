import { serveTestHttp } from "../../../../scripts/test-http"
import { expect, test } from "vitest"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { createCliTestClient } from "@/tests/support/cli-test-client"

test("CLI sends definition updates and execution filters to their respective API endpoints", async () => {
  const directory = await mkdtemp(join(tmpdir(), "work-cli-"))
  const requests: Array<{ path: string; query: string; body: unknown }> = []
  const server = await serveTestHttp({
    port: 0,
    async fetch(request) {
      const url = new URL(request.url)
      requests.push({
        path: url.pathname,
        query: url.search,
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
    const file = join(directory, "definition.json")
    const definition = { slug: "example-follow-up", expected_revision: 0 }
    await writeFile(file, JSON.stringify(definition))
    expect((await run(["work", "definitions", "save", "--data", file])).code).toBe(0)
    expect((await run(["work", "runs", "list", "--slug", definition.slug])).code).toBe(0)
    const report = { slug: definition.slug, ai_assisted: true, trigger: "scheduled" }
    await writeFile(file, JSON.stringify(report))
    expect((await run(["work", "runs", "record", "--data", file])).code).toBe(0)
    expect(
      (
        await run([
          "work",
          "definitions",
          "delete",
          "--slug",
          definition.slug,
          "--expected-revision",
          "2",
        ])
      ).code,
    ).toBe(0)
    // 版を渡さない削除は、APIへ送らずに断る。
    expect((await run(["work", "definitions", "delete", "--slug", definition.slug])).code).not.toBe(
      0,
    )
    expect(requests).toEqual([
      { path: "/api/operations/work/definitions", query: "", body: definition },
      { path: "/api/operations/work/runs", query: "?slug=example-follow-up", body: null },
      { path: "/api/operations/work/runs", query: "", body: report },
      {
        path: "/api/operations/work/definitions/example-follow-up",
        query: "?expected_revision=2",
        body: null,
      },
    ])
  } finally {
    await server.stop()
    await rm(directory, { recursive: true, force: true })
  }
}, 30_000)
