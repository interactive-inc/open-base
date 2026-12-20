import { serveTestHttp } from "../../../../scripts/test-http"
import { expect, test } from "vitest"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { createCliTestClient } from "@/tests/support/cli-test-client"

test("CLI saves external organizations, departments and notes and reads the chart", async () => {
  const directory = await mkdtemp(join(tmpdir(), "base-organization-"))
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
    const department = crypto.randomUUID()
    const file = join(directory, "record.json")
    const record = { id, expected_revision: 0 }
    await writeFile(file, JSON.stringify(record))
    expect((await run(["organization", "list", "--search", "Example"])).code).toBe(0)
    expect(
      (await run(["organization", "save", "--data", file, "--idempotency-key", key])).code,
    ).toBe(0)
    expect(
      (await run(["organization", "list", "--link_kind", "crm-account", "--link_id", "A-1"])).code,
    ).toBe(0)
    expect(
      (await run(["organization", "register", "--data", file, "--idempotency-key", key])).code,
    ).toBe(0)
    expect((await run(["organization", "departments", "--organization", id])).code).toBe(0)
    expect(
      (
        await run([
          "organization",
          "department",
          "--organization",
          id,
          "--data",
          file,
          "--idempotency-key",
          key,
        ])
      ).code,
    ).toBe(0)
    expect(
      (await run(["organization", "chart", "--organization", id, "--on", "2027-05-01"])).code,
    ).toBe(0)
    expect(
      (await run(["organization", "notes", "--organization", id, "--department_id", department]))
        .code,
    ).toBe(0)
    expect(
      (
        await run([
          "organization",
          "note",
          "--organization",
          id,
          "--data",
          file,
          "--idempotency-key",
          key,
        ])
      ).code,
    ).toBe(0)
    // 書き込みには冪等キーが要り、部署と組織図とメモには組織の指定が要り、読み取りに書き込みの項目を付けても送らない。
    expect((await run(["organization", "save", "--data", file])).code).not.toBe(0)
    expect((await run(["organization", "chart"])).code).not.toBe(0)
    expect(
      (await run(["organization", "note", "--organization", id, "--data", file])).code,
    ).not.toBe(0)
    expect((await run(["organization", "list", "--on", "2027-05-01"])).code).not.toBe(0)
    const root = "/api/external/organizations"
    expect(requests).toEqual([
      { method: "GET", path: root, query: "?search=Example", key: null, body: null },
      { method: "POST", path: root, query: "", key, body: record },
      {
        method: "GET",
        path: root,
        query: "?link_kind=crm-account&link_id=A-1",
        key: null,
        body: null,
      },
      { method: "POST", path: `${root}/registrations`, query: "", key, body: record },
      { method: "GET", path: `${root}/${id}/departments`, query: "", key: null, body: null },
      { method: "POST", path: `${root}/${id}/departments`, query: "", key, body: record },
      {
        method: "GET",
        path: `${root}/${id}/chart`,
        query: "?on=2027-05-01",
        key: null,
        body: null,
      },
      {
        method: "GET",
        path: `${root}/${id}/notes`,
        query: `?department_id=${department}`,
        key: null,
        body: null,
      },
      { method: "POST", path: `${root}/${id}/notes`, query: "", key, body: record },
    ])
  } finally {
    await server.stop()
    await rm(directory, { recursive: true, force: true })
  }
}, 30_000)
