import { serveTestHttp } from "../../../../../scripts/test-http"
import { expect, test } from "vitest"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { createMcpTestClient } from "@/mcp/tests/support/mcp-test-client"
import { developmentCases } from "@/mcp/tests/cases/development"
import { documentCases } from "@/mcp/tests/cases/documents"

test("自由記述に個人番号の候補があればMCPは原文を応答せず、APIへ渡さない", async () => {
  const directory = await mkdtemp(join(tmpdir(), "base-mcp-privacy-"))
  const requests: string[] = []
  const server = await serveTestHttp({
    port: 0,
    async fetch(request) {
      requests.push(await request.text())
      return Response.json({ status: "ok" })
    },
  })
  const client = await createMcpTestClient({
    entry: resolve(import.meta.dirname, "./support/stdio.ts"),
    baseUrl: server.url.toString(),
    configDirectory: directory,
  })
  try {
    const sample = "１２３４－５６７８－９０１８"
    const blocked = async (name: string, args: Record<string, unknown>) => {
      const result = await client.callTool({ name, arguments: args })
      expect(result.isError, name).toBe(true)
      expect(JSON.stringify(result), name).not.toContain(sample)
      expect(requests, name).toEqual([])
    }
    for (const entry of [...developmentCases, ...documentCases]) {
      if (entry.method !== "POST" || !entry.body || typeof entry.body !== "object") {
        continue
      }
      const command = (extra: object) =>
        blocked(entry.tool, {
          ...entry.args,
          record: { ...(entry.body as Record<string, unknown>), ...extra },
        })
      if (entry.tool === "save_one_on_one_meeting") {
        await command({ action: "record", notes: sample })
        await command({ action: "amend", expected_revision: 1, notes: sample })
      } else if (entry.tool === "save_survey") {
        await command({ questions: ["First", sample] })
      } else if (entry.tool === "save_survey_response") {
        await command({ answers: ["Fine", sample] })
        await command({ action: "amend", expected_revision: 1, answers: ["Fine", sample] })
      } else if (
        entry.tool === "save_company_document" &&
        "content" in entry.body &&
        typeof entry.body.content === "object"
      ) {
        await command({ content: { ...entry.body.content, body: sample } })
      }
    }
    await blocked("save_counterparty", {
      idempotency_key: crypto.randomUUID(),
      record: {
        id: crypto.randomUUID(),
        expected_revision: 0,
        name: "Example",
        status: "active",
        subject: { type: "organization", id: crypto.randomUUID() },
        reason: sample,
      },
    })
    await blocked("record_work_run", {
      execution: {
        id: crypto.randomUUID(),
        slug: "work",
        definition_revision: 1,
        started_at: "2026-11-04T00:00:00.000Z",
        finished_at: "2026-11-04T00:01:00.000Z",
        outcome: "succeeded",
        summary: sample,
      },
    })
  } finally {
    await client.close()
    await server.stop()
    await rm(directory, { recursive: true, force: true })
  }
}, 30_000)
