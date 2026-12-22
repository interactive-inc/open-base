import { serveTestHttp } from "../../../../scripts/test-http"
import { expect, test } from "vitest"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { createCliTestClient } from "@/tests/support/cli-test-client"

test("CLI deletes low-risk catalog records with the revision read, and no other catalog", async () => {
  const directory = await mkdtemp(join(tmpdir(), "base-catalog-delete-"))
  const requests: Array<{ method: string; path: string; query: string }> = []
  const server = await serveTestHttp({
    port: 0,
    async fetch(request) {
      const url = new URL(request.url)
      requests.push({ method: request.method, path: url.pathname, query: url.search })
      return Response.json({ id: "x", deleted_revisions: 1 })
    },
  })
  const run = createCliTestClient({
    entry: resolve(import.meta.dirname, "../../index.ts"),
    baseUrl: server.url.toString(),
    configDirectory: directory,
  })
  try {
    const id = crypto.randomUUID()
    const catalogs = {
      recognition: "talent/recognition",
      development: "talent/development",
      meeting: "talent/meetings",
      survey: "talent/surveys",
      "survey-response": "talent/responses",
      document: "knowledge/documents",
    }
    for (const catalog of Object.keys(catalogs)) {
      expect((await run([catalog, "delete", "--id", id, "--expected-revision", "2"])).code).toBe(0)
    }
    expect((await run(["recognition", "delete", "--id", id])).code).not.toBe(0)
    expect((await run(["recognition", "list", "--expected-revision", "2"])).code).not.toBe(0)
    expect((await run(["order", "delete", "--id", id, "--expected-revision", "2"])).code).not.toBe(
      0,
    )
    expect(
      (await run(["project", "delete", "effort", "--id", id, "--expected-revision", "3"])).code,
    ).toBe(0)
    expect(
      (await run(["project", "delete", "--id", id, "--expected-revision", "3"])).code,
    ).not.toBe(0)
    expect((await run(["budget", "delete", "--id", id, "--expected-revision", "4"])).code).toBe(0)
    expect((await run(["budget", "list", "--expected-revision", "4"])).code).not.toBe(0)
    expect(requests).toEqual([
      ...Object.values(catalogs).map((path) => ({
        method: "DELETE",
        path: `/api/${path}/${id}`,
        query: "?expected_revision=2",
      })),
      {
        method: "DELETE",
        path: `/api/work/projects/${id}`,
        query: "?kind=effort&expected_revision=3",
      },
      { method: "DELETE", path: `/api/accounting/budgets/${id}`, query: "?expected_revision=4" },
    ])
  } finally {
    await server.stop()
    await rm(directory, { recursive: true, force: true })
  }
}, 30_000)

test("CLI deletes bookings, equipment, offerings, licenses and license assignments with the revision read", async () => {
  const directory = await mkdtemp(join(tmpdir(), "base-asset-delete-"))
  const requests: Array<{ method: string; path: string; query: string }> = []
  const server = await serveTestHttp({
    port: 0,
    async fetch(request) {
      const url = new URL(request.url)
      requests.push({ method: request.method, path: url.pathname, query: url.search })
      return Response.json({ id: "x", deleted_revisions: 1 })
    },
  })
  const run = createCliTestClient({
    entry: resolve(import.meta.dirname, "../../index.ts"),
    baseUrl: server.url.toString(),
    configDirectory: directory,
  })
  try {
    const id = crypto.randomUUID()
    const flags = ["--id", id, "--expected-revision", "3"]
    for (const command of [
      ["booking", "delete"],
      ["equipment", "delete"],
      ["offering", "delete"],
      ["license", "delete"],
      ["license", "assignment", "delete"],
    ]) {
      expect((await run([...command, ...flags])).code).toBe(0)
    }
    expect((await run(["license", "delete", "--id", id])).code).not.toBe(0)
    expect((await run(["license", "list", "--expected-revision", "3"])).code).not.toBe(0)
    const query = "?expected_revision=3"
    expect(requests).toEqual([
      { method: "DELETE", path: `/api/asset/bookings/${id}`, query },
      { method: "DELETE", path: `/api/asset/equipment/${id}`, query },
      { method: "DELETE", path: `/api/catalog/offerings/${id}`, query },
      { method: "DELETE", path: `/api/asset/licenses/${id}`, query },
      { method: "DELETE", path: `/api/asset/licenses/assignments/${id}`, query },
    ])
  } finally {
    await server.stop()
    await rm(directory, { recursive: true, force: true })
  }
}, 30_000)
