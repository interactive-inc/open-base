import { serveTestHttp } from "../../../../scripts/test-http"
import { expect, test } from "vitest"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { createCliTestClient } from "@/tests/support/cli-test-client"

test("CLI sends definition updates and execution filters to their respective API endpoints", async () => {
  const directory = await mkdtemp(join(tmpdir(), "routine-cli-"))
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
    expect((await run(["routine", "definitions", "save", "--data", file])).code).toBe(0)
    expect((await run(["routine", "runs", "list", "--slug", definition.slug])).code).toBe(0)
    const report = { slug: definition.slug, ai_assisted: true, trigger: "scheduled" }
    await writeFile(file, JSON.stringify(report))
    expect((await run(["routine", "runs", "record", "--data", file])).code).toBe(0)
    expect(
      (
        await run([
          "routine",
          "definitions",
          "delete",
          "--slug",
          definition.slug,
          "--expected-revision",
          "2",
        ])
      ).code,
    ).toBe(0)
    expect(
      (
        await run([
          "routine",
          "definitions",
          "delete",
          "--slug",
          definition.slug,
          "--expected-revision",
          "2",
          "--with-runs",
          "true",
        ])
      ).code,
    ).toBe(0)
    const runId = crypto.randomUUID()
    const reporter = crypto.randomUUID()
    expect(
      (await run(["routine", "runs", "delete", "--id", runId, "--reporter-account-id", reporter]))
        .code,
    ).toBe(0)
    // 版を渡さない削除と、報告者を渡さない実行履歴の削除は、APIへ送らずに断る。
    expect(
      (await run(["routine", "definitions", "delete", "--slug", definition.slug])).code,
    ).not.toBe(0)
    expect((await run(["routine", "runs", "delete", "--id", runId])).code).not.toBe(0)
    expect(requests).toEqual([
      { path: "/api/work/routines/definitions", query: "", body: definition },
      { path: "/api/work/routines/runs", query: "?slug=example-follow-up", body: null },
      { path: "/api/work/routines/runs", query: "", body: report },
      {
        path: "/api/work/routines/definitions/example-follow-up",
        query: "?expected_revision=2",
        body: null,
      },
      {
        path: "/api/work/routines/definitions/example-follow-up",
        query: "?expected_revision=2&with_runs=true",
        body: null,
      },
      {
        path: `/api/work/routines/runs/${runId}`,
        query: `?reporter_account_id=${reporter}`,
        body: null,
      },
    ])
  } finally {
    await server.stop()
    await rm(directory, { recursive: true, force: true })
  }
}, 30_000)

test("CLI sends a definition replacement with both revisions and refuses it without them", async () => {
  const directory = await mkdtemp(join(tmpdir(), "routine-cli-"))
  const requests: Array<{ method: string; path: string; body: unknown }> = []
  const server = await serveTestHttp({
    port: 0,
    async fetch(request) {
      requests.push({
        method: request.method,
        path: new URL(request.url).pathname,
        body: request.method === "POST" ? await request.json() : null,
      })
      return Response.json({ moved_runs: 0 })
    },
  })
  const run = createCliTestClient({
    entry: resolve(import.meta.dirname, "../../index.ts"),
    baseUrl: server.url.toString(),
    configDirectory: directory,
  })
  try {
    const replace = ["routine", "definitions", "replace", "--slug", "example-old"]
    const revisions = ["--expected-revision", "2", "--target-expected-revision", "3"]
    expect((await run([...replace, ...revisions, "--target-slug", "example-new"])).code).toBe(0)
    // 移す先か、どちらかの版を渡さない置き換えは、APIへ送らずに断る。
    expect((await run([...replace, ...revisions])).code).not.toBe(0)
    expect(
      (await run([...replace, "--expected-revision", "2", "--target-slug", "example-new"])).code,
    ).not.toBe(0)
    expect(requests).toEqual([
      {
        method: "POST",
        path: "/api/work/routines/definitions/example-old/replacement",
        body: { expected_revision: 2, target_slug: "example-new", target_expected_revision: 3 },
      },
    ])
  } finally {
    await server.stop()
    await rm(directory, { recursive: true, force: true })
  }
}, 30_000)
