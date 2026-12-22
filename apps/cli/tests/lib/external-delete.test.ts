import { serveTestHttp } from "../../../../scripts/test-http"
import { expect, test } from "vitest"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { createCliTestClient } from "@/tests/support/cli-test-client"

test("CLI deletes external, sales and target records with the revision read", async () => {
  const directory = await mkdtemp(join(tmpdir(), "base-external-delete-"))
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
    const owner = crypto.randomUUID()
    const revision = ["--id", id, "--expected-revision", "2"]
    const commands = [
      ["person", "delete"],
      ["person", "delete-note", "--person", owner],
      ["organization", "delete"],
      ["organization", "delete-department", "--organization", owner],
      ["organization", "delete-note", "--organization", owner],
      ["affiliation", "delete"],
      ["affiliation", "delete-role", "--affiliation", owner],
      ["affiliation", "delete-note", "--affiliation", owner],
      ["contact", "delete"],
      ["counterparty", "delete"],
      ["opportunity", "delete"],
      ["activity", "delete"],
      ["target", "delete"],
      ["target", "probability", "delete"],
      ["target", "snapshot", "delete"],
    ]
    for (const command of commands) {
      expect((await run([...command, ...revision])).code).toBe(0)
    }
    // 削除には見ていた版が要り、親の指定が要る削除は親を求める。
    expect((await run(["person", "delete", "--id", id])).code).not.toBe(0)
    expect((await run(["person", "delete-note", ...revision])).code).not.toBe(0)
    expect((await run(["contact", "list", "--expected-revision", "2"])).code).not.toBe(0)
    expect((await run(["target", "delete", "--id", id])).code).not.toBe(0)
    const query = "?expected_revision=2"
    expect(requests).toEqual(
      [
        `/api/external/people/${id}`,
        `/api/external/people/${owner}/notes/${id}`,
        `/api/external/organizations/${id}`,
        `/api/external/organizations/${owner}/departments/${id}`,
        `/api/external/organizations/${owner}/notes/${id}`,
        `/api/external/affiliations/${id}`,
        `/api/external/affiliations/${owner}/roles/${id}`,
        `/api/external/affiliations/${owner}/notes/${id}`,
        `/api/external/contacts/${id}`,
        `/api/external/counterparties/${id}`,
        `/api/commerce/opportunities/${id}`,
        `/api/commerce/activities/${id}`,
        `/api/commerce/targets/${id}`,
        `/api/commerce/targets/probabilities/${id}`,
        `/api/commerce/targets/snapshots/${id}`,
      ].map((path) => ({ method: "DELETE", path, query })),
    )
  } finally {
    await server.stop()
    await rm(directory, { recursive: true, force: true })
  }
}, 60_000)
