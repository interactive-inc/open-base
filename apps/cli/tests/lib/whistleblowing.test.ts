import { serveTestHttp } from "../../../../scripts/test-http"
import { expect, test } from "vitest"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { createCliTestClient } from "@/tests/support/cli-test-client"

test("CLI reads and writes whistleblowing records as a handler and requires step-up for contents", async () => {
  const directory = await mkdtemp(join(tmpdir(), "base-whistleblowing-"))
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
    const id = crypto.randomUUID()
    const token = "c".repeat(64)
    const file = join(directory, "record.json")
    const record = { id, expected_revision: 0 }
    await writeFile(file, JSON.stringify(record))
    const write = (operation: string, ...extra: string[]) => [
      "whistleblowing",
      operation,
      "--data",
      file,
      "--idempotency-key",
      key,
      ...extra,
    ]
    expect((await run(["whistleblowing", "reports", "--status", "received"])).code).toBe(0)
    expect((await run(["whistleblowing", "show", "--report", id, "--step-up", token])).code).toBe(0)
    expect((await run(write("revise", "--step-up", token))).code).toBe(0)
    expect((await run(write("append", "--step-up", token))).code).toBe(0)
    expect((await run(["whistleblowing", "access-events", "--step-up", token])).code).toBe(0)
    expect(
      (await run(["whistleblowing", "exclusions", "--report", id, "--step-up", token])).code,
    ).toBe(0)
    expect((await run(write("exclude", "--step-up", token))).code).toBe(0)
    expect(
      (await run(["whistleblowing", "summary", "--from-year", "2027", "--to-year", "2028"])).code,
    ).toBe(0)
    expect((await run(["whistleblowing", "designations", "--status", "designated"])).code).toBe(0)
    expect((await run(write("designate", "--step-up", token))).code).toBe(0)
    expect((await run(["whistleblowing", "handlers"])).code).toBe(0)
    expect((await run(["whistleblowing", "notices"])).code).toBe(0)
    expect((await run(write("notice"))).code).toBe(0)
    // 中身の読み取りと書き込みと指定の変更には再認証が要る。名前や本文で検索させない。受け付けはCLIで行わない。
    expect((await run(["whistleblowing", "show", "--report", id])).code).not.toBe(0)
    expect((await run(write("revise"))).code).not.toBe(0)
    expect((await run(write("designate"))).code).not.toBe(0)
    // 除外の読み書きには再認証が要り、集計は年度の範囲だけを受け取る。
    expect((await run(["whistleblowing", "exclusions", "--report", id])).code).not.toBe(0)
    expect((await run(write("exclude"))).code).not.toBe(0)
    expect((await run(["whistleblowing", "summary", "--from-year", "2027"])).code).not.toBe(0)
    expect(
      (
        await run([
          "whistleblowing",
          "summary",
          "--from-year",
          "2027",
          "--to-year",
          "2028",
          "--kind",
          "other",
        ])
      ).code,
    ).not.toBe(0)
    expect((await run(["whistleblowing", "reports", "--search", "Example"])).code).not.toBe(0)
    expect((await run(["whistleblowing", "reports", "--status", "designated"])).code).not.toBe(0)
    expect((await run(["whistleblowing", "submit", "--data", file])).code).not.toBe(0)
    const root = "/api/compliance"
    const base = { key: null, stepUp: null, body: null }
    expect(requests).toEqual([
      { ...base, method: "GET", path: `${root}/whistleblowing-reports`, query: "?status=received" },
      {
        ...base,
        method: "GET",
        path: `${root}/whistleblowing-report-contents`,
        query: `?report=${id}`,
        stepUp: token,
      },
      {
        method: "POST",
        path: `${root}/whistleblowing-report-revisions`,
        query: "",
        key,
        stepUp: token,
        body: record,
      },
      {
        method: "POST",
        path: `${root}/whistleblowing-entries`,
        query: "",
        key,
        stepUp: token,
        body: record,
      },
      {
        ...base,
        method: "GET",
        path: `${root}/whistleblowing-access-events`,
        query: "",
        stepUp: token,
      },
      {
        ...base,
        method: "GET",
        path: `${root}/whistleblowing-exclusions`,
        query: `?report=${id}`,
        stepUp: token,
      },
      {
        method: "POST",
        path: `${root}/whistleblowing-exclusions`,
        query: "",
        key,
        stepUp: token,
        body: record,
      },
      {
        ...base,
        method: "GET",
        path: `${root}/whistleblowing-summaries`,
        query: "?from_year=2027&to_year=2028",
      },
      {
        ...base,
        method: "GET",
        path: `${root}/whistleblowing-designations`,
        query: "?status=designated",
      },
      {
        method: "POST",
        path: `${root}/whistleblowing-designations`,
        query: "",
        key,
        stepUp: token,
        body: record,
      },
      { ...base, method: "GET", path: `${root}/whistleblowing-handlers`, query: "" },
      { ...base, method: "GET", path: `${root}/whistleblowing-notices`, query: "" },
      {
        method: "POST",
        path: `${root}/whistleblowing-notices`,
        query: "",
        key,
        stepUp: null,
        body: record,
      },
    ])
  } finally {
    await server.stop()
    await rm(directory, { recursive: true, force: true })
  }
}, 30_000)
