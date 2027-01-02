import { registerWorkingTimeNotices } from "@/mcp/tools/working-time-notices"
import { registerToolAliases } from "@/mcp/lib/register-tool-aliases"
import { resourceHistoryPath } from "@/api/http/company/resource-history-path"
import { registerReviewTools } from "@/mcp/tools/reviews"
import { registerCollectionTools } from "@/mcp/tools/collection"
import { registerRoutineTools } from "@/mcp/tools/routine"
import { registerProjectTools } from "@/mcp/tools/project"
import { registerCatalogTools } from "@/mcp/tools/catalogs"
import { registerActivityTools } from "@/mcp/tools/activity"
import { registerDecisionTools } from "@/mcp/tools/decisions"
import { registerAccountTools } from "@/mcp/tools/accounts"
import { registerApplicationTools } from "@/mcp/tools/applications"
import { registerAttachmentTools } from "@/mcp/tools/attachments"
import { registerAuditTools } from "@/mcp/tools/audit"
import { registerCompanyAdminTools } from "@/mcp/tools/company-admin"
import { registerCompanyCalendarTools } from "@/mcp/tools/company-calendar"
import { registerCompanyRecordTools } from "@/mcp/tools/company-records"
import { registerWorkdayTool } from "@/mcp/tools/workday"
import { registerCompanySelfTools } from "@/mcp/tools/company-self"
import { registerCompanyUnitTools } from "@/mcp/tools/company-units"
import { registerConnectorTools } from "@/mcp/tools/connectors"
import { registerIamTools } from "@/mcp/tools/iam"
import { registerNotificationTools } from "@/mcp/tools/notifications"
import { registerRecordTools } from "@/mcp/tools/records"
import { registerTaskTools } from "@/mcp/tools/tasks"
import { registerRecruitmentTools } from "@/mcp/tools/recruitment"
import { registerTaxTools } from "@/mcp/tools/tax"
import { registerJournalTools } from "@/mcp/tools/journal"
import { registerInvoiceTools } from "@/mcp/tools/invoice"
import { registerBillingPlanTools } from "@/mcp/tools/billing-plan"
import { registerProfitabilityTools } from "@/mcp/tools/profitability"
import { registerCashTools } from "@/mcp/tools/cash"
import { registerPayrollTools } from "@/mcp/tools/payroll"
import { registerRevenueScheduleTools } from "@/mcp/tools/revenue-schedule"
import { registerPaymentRequestTools } from "@/mcp/tools/payment-request"
import { registerExpenseTools } from "@/mcp/tools/expense"
import { registerAnnouncementTools } from "@/mcp/tools/announcement"
import { registerLicenseTools } from "@/mcp/tools/license"
import { registerVehicleTools } from "@/mcp/tools/vehicle"
import { registerInventoryTools } from "@/mcp/tools/inventory"
import { registerDrivingTools } from "@/mcp/tools/driving"
import { registerCommitteeTools } from "@/mcp/tools/committee"
import { registerAccidentTools } from "@/mcp/tools/accident"
import { registerHealthTools } from "@/mcp/tools/health"
import { registerObjectiveTools } from "@/mcp/tools/objective"
import { registerOpportunityStageTools } from "@/mcp/tools/opportunity-stage"
import { registerTargetTools } from "@/mcp/tools/target"
import { registerBudgetTools } from "@/mcp/tools/budget"
import { registerFeedbackTools } from "@/mcp/tools/feedback"
import { registerFileTools } from "@/mcp/tools/file"
import { registerFixedAssetTools } from "@/mcp/tools/fixed-asset"
import { registerRegulationTools } from "@/mcp/tools/regulation"
import { registerOrganizationTools } from "@/mcp/tools/organization"
import { registerPersonTools } from "@/mcp/tools/person"
import { registerAffiliationTools } from "@/mcp/tools/affiliation"
import { registerContactTools } from "@/mcp/tools/contact"
import { registerBankAccountTools } from "@/mcp/tools/bank-account"
import { registerCreditLimitTools } from "@/mcp/tools/credit-limit"
import { registerScreeningTools } from "@/mcp/tools/screening"
import { registerSignatureTools } from "@/mcp/tools/signature"
import { registerLeadTools } from "@/mcp/tools/lead"
import { registerCampaignTools } from "@/mcp/tools/campaign"
import { registerInquiryTools } from "@/mcp/tools/inquiry"
import { registerPrivacyTools } from "@/mcp/tools/privacy"
import { registerIncidentTools } from "@/mcp/tools/incident"
import { registerShareholderTools } from "@/mcp/tools/shareholder"
import { registerResolutionTools } from "@/mcp/tools/resolution"
import { registerAttendanceTotals } from "@/mcp/tools/attendance-totals"
import { registerPlanTools } from "@/mcp/tools/plan"
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js"
import { z } from "zod"
import { apiRequest } from "@/mcp/lib/api-request.ts"
import { organizationId } from "@/mcp/lib/organization-id"
import { stepUpToken } from "@/mcp/lib/step-up-token"

/**
 * 機能のキーと、その機能の道具を登録する関数。設定で止めた機能の道具は登録しない。
 * 台帳の道具（catalogs）は一つの関数が多くの機能の分を登録するので、機能の見分けも関数の中で行う。
 */
const featureTools = [
  ["review", registerReviewTools],
  ["collection", registerCollectionTools],
  ["routine", registerRoutineTools],
  ["project", registerProjectTools],
  ["opportunity", registerOpportunityStageTools],
  ["activity", registerActivityTools],
  ["recruitment", registerRecruitmentTools],
  ["shift", registerWorkingTimeNotices],
  ["tax", registerTaxTools],
  ["journal", registerJournalTools],
  ["invoice", registerInvoiceTools],
  ["billing", registerBillingPlanTools],
  ["revenue", registerRevenueScheduleTools],
  ["profitability", registerProfitabilityTools],
  ["cash", registerCashTools],
  ["payroll", registerPayrollTools],
  ["payment-request", registerPaymentRequestTools],
  ["expense", registerExpenseTools],
  ["announcement", registerAnnouncementTools],
  ["file", registerFileTools],
  ["license", registerLicenseTools],
  ["vehicle", registerVehicleTools],
  ["inventory", registerInventoryTools],
  ["driving", registerDrivingTools],
  ["committee", registerCommitteeTools],
  ["accident", registerAccidentTools],
  ["health", registerHealthTools],
  ["objective", registerObjectiveTools],
  ["target", registerTargetTools],
  ["budget", registerBudgetTools],
  ["fixed-asset", registerFixedAssetTools],
  ["regulation", registerRegulationTools],
  ["organization", registerOrganizationTools],
  ["person", registerPersonTools],
  ["affiliation", registerAffiliationTools],
  ["contact", registerContactTools],
  ["bank-account", registerBankAccountTools],
  ["credit-limit", registerCreditLimitTools],
  ["screening", registerScreeningTools],
  ["signature", registerSignatureTools],
  ["lead", registerLeadTools],
  ["campaign", registerCampaignTools],
  ["feedback", registerFeedbackTools],
  ["inquiry", registerInquiryTools],
  ["privacy", registerPrivacyTools],
  ["incident", registerIncidentTools],
  ["shareholder", registerShareholderTools],
  ["resolution", registerResolutionTools],
  ["plan", registerPlanTools],
] as const

type Props = Readonly<{
  /** 設定で止めた機能のキー。 */
  disabledFeatures: ReadonlySet<string>
  /** 手元のファイルを預ける手段。あるときだけ、預ける道具を出す。 */
  uploadAttachment?: (path: string) => Promise<string>
  /** 道具の呼び出しを測るために、登録先を包む。 */
  instrument?: (server: McpServer) => McpServer
}>

/**
 * 道具を登録したMCPサーバーを作る。一覧は、どのAccountにも同じものを返す。
 * 使う権限があるかは、呼ばれたときにAPIが確かめて断る。
 */
export function createToolServer(props: Props) {
  const target = new McpServer({
    name: "open-base",
    version: "0.1.0",
  })

  registerToolAliases(props.instrument?.(target) ?? target, (server) => {
    registerTools(server, props)
  })
  return target
}

function registerTools(server: McpServer, props: Props) {
  const uploadAttachment = props.uploadAttachment
  if (uploadAttachment) {
    server.tool(
      "upload_attachment",
      "Upload a local file (receipt, certificate) and get an attachment_id to submit with a record. The file is read from the machine running this MCP server.",
      {
        file_path: z.string().describe("Absolute path to a local file of any type"),
      },
      async (args) => {
        const attachmentId = await uploadAttachment(args.file_path)

        return {
          content: [
            { type: "text" as const, text: JSON.stringify({ attachment_id: attachmentId }) },
          ],
        }
      },
    )
  }

  // SystemとCompanyの全APIを同じ認証・認可境界で利用する。
  server.tool(
    "request_foundation_api",
    "Call a System or Company API endpoint using the current authenticated account. Mutations require explicit user intent; API authorization and validation apply. Application approve and reject are not accepted; use get_decision_url. Step-up grants and password changes are not accepted; a person runs `base step-up` in the CLI and passes the token as step_up_token.",
    {
      path: z
        .union([
          z
            .string()
            .regex(/^\/(system|company)(?:\/[A-Za-z0-9._~-]+)*$/)
            .refine(
              (path) => !path.split("/").some((segment) => segment === "." || segment === ".."),
            ),
          resourceHistoryPath,
        ])
        // 申請の承認・却下は人がブラウザーで行う。汎用の呼び出しからも送らない。
        .refine(
          (path) => !/^\/company\/application-requests\/[^/]+\/(approve|reject)$/.test(path),
          {
            message:
              "Approve and reject are done by a person in the browser. Use get_decision_url.",
          },
        )
        // パスワードやIdPのトークンをMCPへ渡させない。再認証は人がCLIで行う。
        .refine(
          (path) =>
            path !== "/system/step-up-grants" &&
            !/^\/system\/accounts\/[^/]+\/password-credentials$/.test(path),
          { message: "Passwords and identity tokens are entered by a person in the CLI." },
        ),
      method: z.enum(["GET", "POST", "PUT", "PATCH", "DELETE"]).default("GET"),
      query: z.record(z.string(), z.union([z.string(), z.number(), z.boolean()])).optional(),
      body: z.record(z.string(), z.unknown()).optional(),
      idempotency_key: z.string().max(255).optional(),
      organization_id: organizationId.optional(),
      if_match: z
        .string()
        .regex(/^(?:W\/)?(?:"\d+"|\d+)$/)
        .optional()
        .describe("Expected revision sent as if-match"),
      step_up_token: stepUpToken.optional(),
    },
    async ({
      path,
      method,
      query,
      body,
      idempotency_key,
      organization_id,
      if_match,
      step_up_token,
    }) => {
      const data = await apiRequest(path, {
        method,
        query,
        json: body,
        idempotencyKey: idempotency_key,
        organizationId: organization_id,
        ifMatch: if_match,
        stepUpToken: step_up_token,
      })
      return { content: [{ type: "text" as const, text: JSON.stringify(data, null, 2) }] }
    },
  )

  registerCatalogTools(server, props.disabledFeatures)
  if (!props.disabledFeatures.has("shift") && !props.disabledFeatures.has("schedule")) {
    registerAttendanceTotals(server)
  }
  for (const [feature, register] of featureTools) {
    if (!props.disabledFeatures.has(feature)) {
      register(server)
    }
  }
  registerDecisionTools(server)
  registerAccountTools(server)
  registerIamTools(server)
  registerCompanyRecordTools(server)
  registerCompanySelfTools(server)
  registerWorkdayTool(server)
  registerCompanyUnitTools(server)
  registerCompanyCalendarTools(server)
  registerCompanyAdminTools(server)
  registerApplicationTools(server)
  registerTaskTools(server)
  registerNotificationTools(server)
  registerAuditTools(server)
  registerConnectorTools(server)
  registerAttachmentTools(server)
  registerRecordTools(server)
}
