import { serveTestHttp } from "../../../../scripts/test-http"
import { expect, test } from "vitest"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { createCliTestClient } from "@/tests/support/cli-test-client"

test("CLI lists contacts by one owner and saves them with an idempotency key", async () => {
  const directory = await mkdtemp(join(tmpdir(), "base-contact-"))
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
    const organization = crypto.randomUUID()
    const department = crypto.randomUUID()
    const file = join(directory, "record.json")
    const record = { id: crypto.randomUUID(), expected_revision: 0 }
    await writeFile(file, JSON.stringify(record))
    expect(
      (
        await run([
          "contact",
          "list",
          "--organization_id",
          organization,
          "--department_id",
          department,
        ])
      ).code,
    ).toBe(0)
    expect((await run(["contact", "save", "--data", file, "--idempotency-key", key])).code).toBe(0)
    // 持ち主は一つだけ指定でき、部署には組織が要る。書き込みには冪等キーが要る。
    expect(
      (
        await run([
          "contact",
          "list",
          "--person_id",
          organization,
          "--organization_id",
          organization,
        ])
      ).code,
    ).not.toBe(0)
    expect((await run(["contact", "list", "--department_id", department])).code).not.toBe(0)
    expect((await run(["contact", "save", "--data", file])).code).not.toBe(0)
    const root = "/api/external/contacts"
    expect(requests).toEqual([
      {
        method: "GET",
        path: root,
        query: `?organization_id=${organization}&department_id=${department}`,
        key: null,
        body: null,
      },
      { method: "POST", path: root, query: "", key, body: record },
    ])
  } finally {
    await server.stop()
    await rm(directory, { recursive: true, force: true })
  }
}, 30_000)
