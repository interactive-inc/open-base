import { serveTestHttp } from "../../../../scripts/test-http"
import { expect, test } from "vitest"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { createCliTestClient } from "@/tests/support/cli-test-client"

test("CLI lists and saves objectives, indicators and measurements with an idempotency key", async () => {
  const directory = await mkdtemp(join(tmpdir(), "base-objective-"))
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
    const objective = crypto.randomUUID()
    const file = join(directory, "record.json")
    const record = { id: objective, expected_revision: 0 }
    await writeFile(file, JSON.stringify(record))
    expect((await run(["objective", "list", "--active_on", "2027-05-01"])).code).toBe(0)
    expect((await run(["objective", "save", "--data", file, "--idempotency-key", key])).code).toBe(
      0,
    )
    expect((await run(["objective", "indicator", "list", "--objective_id", objective])).code).toBe(
      0,
    )
    expect(
      (await run(["objective", "indicator", "save", "--data", file, "--idempotency-key", key]))
        .code,
    ).toBe(0)
    expect(
      (
        await run([
          "objective",
          "measurement",
          "list",
          "--objective_id",
          objective,
          "--from",
          "2027-04-01",
        ])
      ).code,
    ).toBe(0)
    expect(
      (await run(["objective", "measurement", "save", "--data", file, "--idempotency-key", key]))
        .code,
    ).toBe(0)
    for (const resource of [[], ["indicator"], ["measurement"]]) {
      expect(
        (
          await run([
            "objective",
            ...resource,
            "delete",
            "--id",
            objective,
            "--expected-revision",
            "2",
          ])
        ).code,
      ).toBe(0)
    }
    // 削除には見ていた版が要る。
    expect((await run(["objective", "delete", "--id", objective])).code).not.toBe(0)
    // 書き込みには冪等キーが要り、一覧はそれぞれの絞り込みだけを受ける。
    expect((await run(["objective", "save", "--data", file])).code).not.toBe(0)
    expect((await run(["objective", "list", "--from", "2027-04-01"])).code).not.toBe(0)
    expect(
      (await run(["objective", "indicator", "list", "--active_on", "2027-05-01"])).code,
    ).not.toBe(0)
    expect((await run(["objective", "record"])).code).not.toBe(0)
    const paths = "/api/goal/objectives"
    expect(requests).toEqual([
      { method: "GET", path: paths, query: "?active_on=2027-05-01", key: null, body: null },
      { method: "POST", path: paths, query: "", key, body: record },
      {
        method: "GET",
        path: `${paths}/indicators`,
        query: `?objective_id=${objective}`,
        key: null,
        body: null,
      },
      { method: "POST", path: `${paths}/indicators`, query: "", key, body: record },
      {
        method: "GET",
        path: `${paths}/measurements`,
        query: `?objective_id=${objective}&from=2027-04-01`,
        key: null,
        body: null,
      },
      { method: "POST", path: `${paths}/measurements`, query: "", key, body: record },
      ...["", "/indicators", "/measurements"].map((resource) => ({
        method: "DELETE",
        path: `${paths}${resource}/${objective}`,
        query: "?expected_revision=2",
        key: null,
        body: null,
      })),
    ])
  } finally {
    await server.stop()
    await rm(directory, { recursive: true, force: true })
  }
}, 30_000)
