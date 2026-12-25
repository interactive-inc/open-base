import { attendanceCases } from "@/mcp/tests/cases/attendance"
import { developmentCases } from "@/mcp/tests/cases/development"
import { recognitionCases } from "@/mcp/tests/cases/recognition"
import { documentCases } from "@/mcp/tests/cases/documents"
import { equipmentCases } from "@/mcp/tests/cases/equipment"
import { commerceCases } from "@/mcp/tests/cases/commerce"
import { recruitmentCases } from "@/mcp/tests/cases/recruitment"
import { taxCases } from "@/mcp/tests/cases/tax"
import { journalCases } from "@/mcp/tests/cases/journal"
import { invoiceCases } from "@/mcp/tests/cases/invoice"
import { expenseCases } from "@/mcp/tests/cases/expense"
import { announcementCases } from "@/mcp/tests/cases/announcement"
import { licenseCases } from "@/mcp/tests/cases/license"
import { vehicleCases } from "@/mcp/tests/cases/vehicle"
import { inventoryCases } from "@/mcp/tests/cases/inventory"
import { drivingCases } from "@/mcp/tests/cases/driving"
import { committeeCases } from "@/mcp/tests/cases/committee"
import { accidentCases } from "@/mcp/tests/cases/accident"
import { healthCases } from "@/mcp/tests/cases/health"
import { objectiveCases } from "@/mcp/tests/cases/objective"
import { targetCases } from "@/mcp/tests/cases/target"
import { budgetCases } from "@/mcp/tests/cases/budget"
import { fixedAssetCases } from "@/mcp/tests/cases/fixed-asset"
import { regulationCases } from "@/mcp/tests/cases/regulation"
import { organizationCases } from "@/mcp/tests/cases/organization"
import { personCases } from "@/mcp/tests/cases/person"
import { affiliationCases } from "@/mcp/tests/cases/affiliation"
import { contactCases } from "@/mcp/tests/cases/contact"
import { bankAccountCases } from "@/mcp/tests/cases/bank-account"
import { creditLimitCases } from "@/mcp/tests/cases/credit-limit"
import { screeningCases } from "@/mcp/tests/cases/screening"
import { leadCases } from "@/mcp/tests/cases/lead"
import { campaignCases } from "@/mcp/tests/cases/campaign"
import { inquiryCases } from "@/mcp/tests/cases/inquiry"
import { privacyCases } from "@/mcp/tests/cases/privacy"
import { incidentCases } from "@/mcp/tests/cases/incident"
import { shareholderCases } from "@/mcp/tests/cases/shareholder"
import { resolutionCases } from "@/mcp/tests/cases/resolution"
import { planCases } from "@/mcp/tests/cases/plan"
import { projectCases } from "@/mcp/tests/cases/project"
import { expect, test } from "vitest"
import { mkdtemp, rm } from "node:fs/promises"
import { tmpdir } from "node:os"
import { join, resolve } from "node:path"
import { accountCases } from "@/mcp/tests/cases/accounts"
import { applicationCases } from "@/mcp/tests/cases/applications"
import { attachmentCases, recordCases } from "@/mcp/tests/cases/attachments-records"
import { auditCases } from "@/mcp/tests/cases/audit"
import {
  companyAdminCases,
  companySelfCases,
  companyUnitCases,
} from "@/mcp/tests/cases/company-other"
import { companyRecordCases } from "@/mcp/tests/cases/company-records"
import { connectorCases } from "@/mcp/tests/cases/connectors"
import { iamCases } from "@/mcp/tests/cases/iam"
import { collectionCases } from "@/mcp/tests/cases/collection"
import { notificationCases } from "@/mcp/tests/cases/notifications"
import { workItemCases } from "@/mcp/tests/cases/tasks"
import { routineCases } from "@/mcp/tests/cases/routine"
import { createMcpTestClient } from "@/mcp/tests/support/mcp-test-client"

/** 個別の試験を持つ既存のツール。 */
const coveredElsewhere = new Set([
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
  "routine_record",
  "routine_definitions",
  "routine_save_definition",
  "routine_delete_definition",
  "routine_delete_run",
  "routine_runs",
  "project_records",
  "project_save",
  "counterparty_records",
  "counterparty_save",
  "offering_records",
  "offering_save",
  "decision_url",
  "record_attachment_url",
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
      companyUnitCases,
      companyRecordCases,
      connectorCases,
      iamCases,
      collectionCases,
      commerceCases,
      recognitionCases,
      recruitmentCases,
      taxCases,
      journalCases,
      invoiceCases,
      expenseCases,
      announcementCases,
      licenseCases,
      vehicleCases,
      inventoryCases,
      drivingCases,
      committeeCases,
      accidentCases,
      healthCases,
      objectiveCases,
      targetCases,
      budgetCases,
      fixedAssetCases,
      regulationCases,
      organizationCases,
      personCases,
      affiliationCases,
      contactCases,
      bankAccountCases,
      creditLimitCases,
      screeningCases,
      leadCases,
      campaignCases,
      inquiryCases,
      privacyCases,
      incidentCases,
      shareholderCases,
      resolutionCases,
      planCases,
      projectCases,
      documentCases,
      equipmentCases,
      attendanceCases,
      developmentCases,
      notificationCases,
      workItemCases,
      routineCases,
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
