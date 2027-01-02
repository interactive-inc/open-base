import { serveTestHttp } from "../../../../../scripts/test-http"
import { operationRiskCatalog } from "@/api/http/risk/operation-risk.catalog"
import { createMcpTestClient } from "@/mcp/tests/support/mcp-test-client"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { expect, test } from "vitest"

/** 原本と証憑の本体は会話に載せない。人がサインインしたブラウザーで開くURLだけを返す。 */
test("MCP returns the URL of an attached original or receipt without reading it", async () => {
  const directory = await mkdtemp(join(tmpdir(), "base-mcp-attachment-url-"))
  const requests: string[] = []
  const server = await serveTestHttp({
    port: 0,
    fetch(request) {
      requests.push(new URL(request.url).pathname)
      return Response.json({ status: "ok" })
    },
  })
  const client = await createMcpTestClient({
    entry: resolve(import.meta.dirname, "./support/stdio.ts"),
    baseUrl: server.url.toString(),
    configDirectory: directory,
  })
  const id = crypto.randomUUID()
  const attachment_id = crypto.randomUUID()
  const call = (args: Record<string, unknown>) =>
    client.callTool({
      name: "get_record_attachment_url",
      arguments: { id, revision: 2, attachment_id, ...args },
    })
  try {
    for (const [kind, route] of [
      ["contract", "/commerce/contracts/:contract/revisions/:revision/documents/:attachmentId"],
      ["expense", "/accounting/expenses/:expense/revisions/:revision/evidence/:attachmentId"],
      ["file", "/knowledge/files/:file/revisions/:revision/attachments/:attachmentId"],
      [
        "journal_entry",
        "/accounting/journals/entries/:entry/revisions/:revision/evidence/:attachmentId",
      ],
      [
        "payment_request",
        "/accounting/payment-requests/:paymentRequest/revisions/:revision/evidence/:attachmentId",
      ],
      [
        "regulation",
        "/governance/regulations/:regulation/revisions/:revision/documents/:attachmentId",
      ],
      [
        "meeting_minutes",
        "/governance/meetings/:meeting/revisions/:revision/documents/:attachmentId",
      ],
      ["signature", "/commerce/signatures/:signature/revisions/:revision/documents/:attachmentId"],
    ] as const) {
      expect(operationRiskCatalog).toHaveProperty([`GET ${route}`])
      const path = route
        .replace(":revision", "2")
        .replace(":attachmentId", attachment_id)
        .replace(/:[a-zA-Z]+/, id)
      const result = await call({ kind })
      expect(result.isError).not.toBe(true)
      const content = result.content as Array<{ type: string; text: string }>
      expect(JSON.parse(content[0]?.text ?? "{}")).toMatchObject({
        url: `${server.url.origin}/api${path}`,
      })
    }
    for (const kind of ["expense", "payment_request"]) {
      const deciding = await call({ kind, application_number: 12 })
      expect(JSON.stringify(deciding.content)).toContain(`${attachment_id}?application_number=12`)
    }
    for (const invalid of [
      { kind: "contract", application_number: 12 },
      { kind: "contract", id: "../contracts" },
      { kind: "contract", revision: 0 },
      { kind: "invoice" },
    ]) {
      expect((await call(invalid)).isError).toBe(true)
    }
    expect(requests).toEqual([])
  } finally {
    await client.close()
    await server.stop()
    await rm(directory, { recursive: true, force: true })
  }
}, 15_000)
