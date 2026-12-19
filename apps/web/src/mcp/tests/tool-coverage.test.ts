import { attendanceCases } from "@/mcp/tests/cases/attendance"
import { developmentCases } from "@/mcp/tests/cases/development"
import { recognitionCases } from "@/mcp/tests/cases/recognition"
import { articleCases } from "@/mcp/tests/cases/articles"
import { assetCases } from "@/mcp/tests/cases/assets"
import { salesCases } from "@/mcp/tests/cases/sales"
import { expect, test } from "vitest"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { accountCases } from "@/mcp/tests/cases/accounts"
import { applicationCases } from "@/mcp/tests/cases/applications"
import { attachmentCases, recordCases } from "@/mcp/tests/cases/attachments-records"
import { auditCases } from "@/mcp/tests/cases/audit"
import { companyAdminCases, companySelfCases } from "@/mcp/tests/cases/company-other"
import { companyRecordCases } from "@/mcp/tests/cases/company-records"
import { connectorCases } from "@/mcp/tests/cases/connectors"
import { iamCases } from "@/mcp/tests/cases/iam"
import { appCases } from "@/mcp/tests/cases/apps"
import { notificationCases } from "@/mcp/tests/cases/notifications"
import { workItemCases } from "@/mcp/tests/cases/tasks"
import { createMcpTestClient } from "@/mcp/tests/support/mcp-test-client"

/** 個別の試験を持つ既存のツール。 */
const coveredElsewhere = new Set([
  "application_templates_list",
  "application_requests_submit",
  "application_requests_mine",
  "application_requests_inbox",
  "application_requests_show",
  "attachments_upload",
  "foundation_request",
  "review_cycles_list",
  "review_cycles_show",
  "review_cycles_create",
  "review_sheets_list",
  "review_sheets_create",
  "review_sheets_show",
  "review_sheets_history",
  "review_sheets_command",
  "work_record",
  "work_definitions",
  "work_save_definition",
  "work_delete_definition",
  "work_runs",
  "client_project_records",
  "client_project_save",
  "contact_records",
  "contact_save",
  "customer_records",
  "customer_save",
  "offering_records",
  "offering_save",
  "decision_url",
])

/** 書き込みのツールは明示の意図を求め、step-up が要るものは人がCLIで取ったトークンを受ける。 */
test("every MCP tool has a request case and states intent and step-up", async () => {
  const directory = await mkdtemp(join(tmpdir(), "base-mcp-coverage-"))
  const client = await createMcpTestClient({
    entry: resolve(import.meta.dirname, "./support/stdio.ts"),
    baseUrl: "http://127.0.0.1:9",
    configDirectory: directory,
  })
  try {
    const { tools } = await client.listTools()
    const cases = [
      accountCases,
      applicationCases,
      attachmentCases,
      recordCases,
      auditCases,
      companyAdminCases,
      companySelfCases,
      companyRecordCases,
      connectorCases,
      iamCases,
      appCases,
      salesCases,
      recognitionCases,
      articleCases,
      assetCases,
      attendanceCases,
      developmentCases,
      notificationCases,
      workItemCases,
    ].flat()
    const tested = new Set(cases.map((item) => item.tool))
    expect(
      tools
        .map((tool) => tool.name)
        .filter((name) => !coveredElsewhere.has(name) && !tested.has(name)),
    ).toEqual([])
    expect([...tested].filter((name) => !tools.some((tool) => tool.name === name))).toEqual([])
    for (const tool of tools.filter((tool) => !coveredElsewhere.has(tool.name))) {
      const writes = tool.annotations?.readOnlyHint !== true
      expect({
        name: tool.name,
        intent: writes && !tool.description?.includes("explicit user intent"),
      }).toEqual({
        name: tool.name,
        intent: false,
      })
      const stepUp = tool.inputSchema.required?.includes("step_up_token") === true
      expect({
        name: tool.name,
        stepUp: stepUp && !tool.description?.includes("base step-up"),
      }).toEqual({
        name: tool.name,
        stepUp: false,
      })
    }
  } finally {
    await client.close()
    await rm(directory, { recursive: true, force: true })
  }
}, 15_000)
