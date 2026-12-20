import { serveTestHttp } from "../../../../scripts/test-http"
import { expect, test } from "vitest"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { createCliTestClient } from "@/tests/support/cli-test-client"

test("CLI lists and saves phases and reports with an idempotency key and reads the impact", async () => {
  const directory = await mkdtemp(join(tmpdir(), "base-plan-"))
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
    const project = crypto.randomUUID()
    const phase = crypto.randomUUID()
    const file = join(directory, "record.json")
    const record = { id: phase, expected_revision: 0 }
    await writeFile(file, JSON.stringify(record))
    expect((await run(["plan", "phase", "list", "--project_id", project])).code).toBe(0)
    expect(
      (await run(["plan", "phase", "save", "--data", file, "--idempotency-key", key])).code,
    ).toBe(0)
    expect((await run(["plan", "impact", "--phase_id", phase])).code).toBe(0)
    expect(
      (await run(["plan", "report", "list", "--phase_id", phase, "--from", "2027-04-01"])).code,
    ).toBe(0)
    expect(
      (await run(["plan", "report", "save", "--data", file, "--idempotency-key", key])).code,
    ).toBe(0)
    expect(
      (await run(["plan", "phase", "delete", "--id", phase, "--expected-revision", "2"])).code,
    ).toBe(0)
    expect(
      (await run(["plan", "report", "delete", "--id", phase, "--expected-revision", "1"])).code,
    ).toBe(0)
    // 削除には見ていた版が要る。
    expect((await run(["plan", "phase", "delete", "--id", phase])).code).not.toBe(0)
    // 書き込みには冪等キーが要り、一覧はそれぞれの絞り込みだけを受ける。
    expect((await run(["plan", "phase", "save", "--data", file])).code).not.toBe(0)
    expect((await run(["plan", "phase", "list", "--from", "2027-04-01"])).code).not.toBe(0)
    expect((await run(["plan", "impact"])).code).not.toBe(0)
    expect((await run(["plan", "list"])).code).not.toBe(0)
    const paths = "/api/work/plans"
    expect(requests).toEqual([
      {
        method: "GET",
        path: `${paths}/phases`,
        query: `?project_id=${project}`,
        key: null,
        body: null,
      },
      { method: "POST", path: `${paths}/phases`, query: "", key, body: record },
      { method: "GET", path: `${paths}/phases/${phase}/impact`, query: "", key: null, body: null },
      {
        method: "GET",
        path: `${paths}/reports`,
        query: `?phase_id=${phase}&from=2027-04-01`,
        key: null,
        body: null,
      },
      { method: "POST", path: `${paths}/reports`, query: "", key, body: record },
      {
        method: "DELETE",
        path: `${paths}/phases/${phase}`,
        query: "?expected_revision=2",
        key: null,
        body: null,
      },
      {
        method: "DELETE",
        path: `${paths}/reports/${phase}`,
        query: "?expected_revision=1",
        key: null,
        body: null,
      },
    ])
  } finally {
    await server.stop()
    await rm(directory, { recursive: true, force: true })
  }
}, 30_000)
