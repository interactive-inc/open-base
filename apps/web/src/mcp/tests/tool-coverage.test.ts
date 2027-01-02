import { deprecatedToolNames } from "@/mcp/deprecated-tool-names"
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
import { billingPlanCases } from "@/mcp/tests/cases/billing-plan"
import { revenueScheduleCases } from "@/mcp/tests/cases/revenue-schedule"
import { profitabilityCases } from "@/mcp/tests/cases/profitability"
import { payrollCases } from "@/mcp/tests/cases/payroll"
import { paymentRequestCases } from "@/mcp/tests/cases/payment-request"
import { expenseCases } from "@/mcp/tests/cases/expense"
import { announcementCases } from "@/mcp/tests/cases/announcement"
import { feedbackCases } from "@/mcp/tests/cases/feedback"
import { fileCases } from "@/mcp/tests/cases/file"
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
import { signatureCases } from "@/mcp/tests/cases/signature"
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
import { companyCalendarCases } from "@/mcp/tests/cases/company-calendar"
import { companyRecordCases } from "@/mcp/tests/cases/company-records"
import { connectorCases } from "@/mcp/tests/cases/connectors"
import { iamCases } from "@/mcp/tests/cases/iam"
import { collectionCases } from "@/mcp/tests/cases/collection"
import { notificationCases } from "@/mcp/tests/cases/notifications"
import { workItemCases } from "@/mcp/tests/cases/tasks"
import { routineCases } from "@/mcp/tests/cases/routine"
import { createMcpTestClient } from "@/mcp/tests/support/mcp-test-client"
import { createToolServer } from "@/mcp/server"
import { featureRouteRegistry } from "@/api/http/features/feature-route-registry"
import { Client } from "@modelcontextprotocol/sdk/client/index.js"
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js"

/** 個別の試験を持つ既存のツールと、その道。機能に属さないものと、道を引数で受けるものは `null`。 */
const coveredElsewhere = new Map<string, string | null>([
  ["upload_attachment", null],
  ["request_foundation_api", null],
  ["list_review_cycles", "/talent/reviews/cycles"],
  ["get_review_cycle", "/talent/reviews/cycles"],
  ["create_review_cycle", "/talent/reviews/cycles"],
  ["list_review_sheets", "/talent/reviews/sheets"],
  ["create_review_sheet", "/talent/reviews/sheets"],
  ["get_review_sheet", "/talent/reviews/sheets"],
  ["get_review_sheet_history", "/talent/reviews/sheets"],
  ["run_review_sheet_command", "/talent/reviews/sheets"],
  ["record_work_run", "/work/routines/runs"],
  ["list_work_definitions", "/work/routines/definitions"],
  ["delete_work_definition", "/work/routines/definitions"],
  ["delete_work_run", "/work/routines/runs"],
  ["list_work_runs", "/work/routines/runs"],
  ["list_client_project_records", "/work/projects"],
  ["save_client_project_records", "/work/projects"],
  ["list_counterparties", "/external/counterparties"],
  ["save_counterparty", "/external/counterparties"],
  ["list_products", "/catalog/offerings"],
  ["save_products", "/catalog/offerings"],
  ["get_my_workday", null],
  ["get_decision_url", null],
  ["approve_work_item", null],
  ["return_work_item", null],
  ["get_record_attachment_url", null],
])

/** 要求の試験がある全てのツール。 */
const cases = [
  accountCases,
  applicationCases,
  attachmentCases,
  recordCases,
  auditCases,
  companyAdminCases,
  companySelfCases,
  companyUnitCases,
  companyCalendarCases,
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
  billingPlanCases,
  revenueScheduleCases,
  profitabilityCases,
  payrollCases,
  paymentRequestCases,
  expenseCases,
  announcementCases,
  fileCases,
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
  signatureCases,
  leadCases,
  campaignCases,
  feedbackCases,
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

const successors = new Map<string, string>(deprecatedToolNames)

/** 書き込みのツールは明示の意図を求め、step-up が要るものは人がCLIで取ったトークンを受ける。 */
test("every MCP tool has a request case and states intent and step-up", async () => {
  const directory = await mkdtemp(join(tmpdir(), "base-mcp-coverage-"))
  const client = await createMcpTestClient({
    entry: resolve(import.meta.dirname, "./support/stdio.ts"),
    baseUrl: "http://127.0.0.1:9",
    configDirectory: directory,
  })
  try {
    const { tools: all } = await client.listTools()
    const byName = new Map(all.map((tool) => [tool.name, tool]))
    expect(byName.size).toBe(all.length)
    expect(successors.size).toBe(deprecatedToolNames.length)
    for (const [name, successor] of successors) {
      const previous = byName.get(name)
      const current = byName.get(successor)
      expect({
        name,
        successor,
        registered: !!current,
        chained: successors.has(successor),
      }).toEqual({ name, successor, registered: true, chained: false })
      expect(previous?.description).toContain(`[非推奨] Deprecated. Use ${successor}.`)
      expect(previous?.annotations).toEqual(current?.annotations)
      // 旧名に大きな引数の定義を重複して載せない。
      expect(Object.keys(previous?.inputSchema.properties ?? {})).toEqual([])
    }

    const tools = all.filter((tool) => !successors.has(tool.name))
    for (const tool of tools) {
      expect(tool.name).toMatch(/^[a-z]+(_[a-z0-9]+)+$/)
      expect(tool.name.length).toBeLessThanOrEqual(64)
      expect(tool.name).not.toMatch(/^(system|company|accounting|work|commerce|talent|app)_/)
    }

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

/** 設定で機能を止めたときに、リモートMCPが出す道具の名前。 */
async function offered(disabledFeatures: ReadonlyArray<string>) {
  const server = createToolServer({ disabledFeatures: new Set(disabledFeatures) })
  const client = new Client({ name: "feature-test", version: "1" })
  const [near, far] = InMemoryTransport.createLinkedPair()
  await Promise.all([server.connect(far), client.connect(near)])
  try {
    const { tools } = await client.listTools()
    return tools.map((tool) => tool.name)
  } finally {
    await client.close()
  }
}

/** 道具を足した人が機能に結び忘れると、止めた機能の道具が残る。 */
test("a feature turned off takes exactly its own tools off the list", async () => {
  const paths = new Map([
    ...coveredElsewhere,
    ...cases.map((item) => [item.tool, item.path] as const),
  ])
  const all = await offered([])
  for (const [feature, prefixes] of Object.entries({
    ...featureRouteRegistry.optIn,
    ...featureRouteRegistry.default,
  })) {
    const left = new Set(await offered([feature]))
    expect({ feature, removed: all.filter((name) => !left.has(name)) }).toEqual({
      feature,
      removed: all.filter((name) =>
        prefixes.some((prefix) =>
          `${paths.get(successors.get(name) ?? name)}/`.startsWith(`${prefix}/`),
        ),
      ),
    })
  }
}, 30_000)
