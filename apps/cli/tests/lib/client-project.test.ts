import { serveTestHttp } from "../../../../scripts/test-http"
import { expect, test } from "vitest"
import { mkdtemp, rm, writeFile } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { createCliTestClient } from "@/tests/support/cli-test-client"

test("CLI lists independent catalogs and sends project revisions with an idempotency key", async () => {
  const directory = await mkdtemp(join(tmpdir(), "base-client-project-"))
  const requests: Array<{ path: string; key: string | null; body: unknown }> = []
  const server = await serveTestHttp({
    port: 0,
    async fetch(request) {
      requests.push({
        path: new URL(request.url).pathname,
        key: request.headers.get("idempotency-key"),
        body: request.method === "POST" ? await request.json() : null,
      })
      return Response.json({ status: "ok" })
    },
  })
  const run = createCliTestClient({
    entry: resolve(import.meta.dirname, "../../index.ts"),
    baseUrl: server.url.toString(),
    configDirectory: directory,
  })
  try {
    const key = crypto.randomUUID()
    const file = join(directory, "record.json")
    const record = {
      kind: "effort",
      id: crypto.randomUUID(),
      project_id: crypto.randomUUID(),
      expected_revision: 0,
      minutes: 30,
      worked_on: "2026-11-04",
      status: "recorded",
      reason: "Record work",
    }
    await writeFile(file, JSON.stringify(record))
    expect((await run(["customer", "list", "--search", "Example"])).code).toBe(0)
    expect((await run(["offering", "list"])).code).toBe(0)
    expect((await run(["client-project", "list", "project"])).code).toBe(0)
    expect(
      (await run(["client-project", "save", "--data", file, "--idempotency-key", key])).code,
    ).toBe(0)
    for (const name of [
      "opportunity",
      "activity",
      "quotation",
      "order",
      "recognition",
      "asset",
      "article",
      "booking",
      "shift",
      "schedule",
      "leave",
      "development",
      "meeting",
      "survey",
      "response",
    ])
      expect((await run([name, "list"])).code).toBe(0)
    const customer = {
      id: crypto.randomUUID(),
      expected_revision: 0,
      name: "Example Customer",
      status: "active",
      reason: "Register",
    }
    const contact = { ...customer, id: crypto.randomUUID(), affiliations: [] }
    const offering = {
      ...customer,
      id: crypto.randomUUID(),
      name: "Example Service",
      code: "SERVICE",
      type: "service",
    }
    for (const [catalog, body] of [
      ["customer", customer],
      ["contact", contact],
      ["offering", offering],
    ] as const) {
      await writeFile(file, JSON.stringify(body))
      expect((await run([catalog, "save", "--data", file, "--idempotency-key", key])).code).toBe(0)
    }
    expect(requests).toEqual([
      { path: "/api/directory/customers", key: null, body: null },
      { path: "/api/catalog/offerings", key: null, body: null },
      { path: "/api/operations/projects", key: null, body: null },
      { path: "/api/operations/projects", key, body: record },
      { path: "/api/sales/opportunities", key: null, body: null },
      { path: "/api/sales/activities", key: null, body: null },
      { path: "/api/sales/quotations", key: null, body: null },
      { path: "/api/sales/orders", key: null, body: null },
      { path: "/api/people/recognition", key: null, body: null },
      { path: "/api/assets/inventory", key: null, body: null },
      { path: "/api/knowledge/library", key: null, body: null },
      { path: "/api/assets/bookings", key: null, body: null },
      { path: "/api/attendance/shifts", key: null, body: null },
      { path: "/api/attendance/schedules", key: null, body: null },
      { path: "/api/attendance/leave", key: null, body: null },
      { path: "/api/people/development", key: null, body: null },
      { path: "/api/people/meetings", key: null, body: null },
      { path: "/api/people/surveys", key: null, body: null },
      { path: "/api/people/responses", key: null, body: null },

      { path: "/api/directory/customers", key, body: customer },
      { path: "/api/directory/contacts", key, body: contact },
      { path: "/api/catalog/offerings", key, body: offering },
    ])
  } finally {
    await server.stop()
    await rm(directory, { recursive: true, force: true })
  }
}, 30_000)
