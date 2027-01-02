import {
  ApplicationError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnavailableError,
} from "@open-base/core/lib/errors"
import type { JsonSealer } from "@open-base/core/lib/crypto/json-sealer"
import { HealthErasure } from "@open-base/core/safety/health/interface/operations/health-erasure"
import { readRequestSubmission } from "@/api/http/read-request-submission"
import type { PrivacyRecordOwners } from "@open-base/core/compliance/privacy/infrastructure/adapters/privacy-record-owners"
import type { EmployedActorAuthorization } from "@open-base/core/company/organization/interface/queries/employed-actor-authorization"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date-text.value"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { PrivacyActionValue } from "@open-base/core/compliance/privacy/domain/values/privacy-action.value"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import type { Context } from "hono"
import type { HonoEnv } from "@/bindings"
import { parseInquiryRetentionDays } from "@/api/http/support/inquiry-retention-days"
import { submitSystemAttachmentErasure } from "@/api/http/application-requests/submit-system-attachment-erasure"
import { resolveSystemAccountIdsForEmployees } from "@/api/http/accounts/resolve-system-account-ids-for-employees"
import { CompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/queries/company-employee-directory"
import { EraseInquiry } from "@open-base/core/support/inquiry/application/erase-inquiry"
import { InquiryRepository } from "@open-base/core/support/inquiry/infrastructure/repositories/inquiry.repository"
import { InquiryErasureRepository } from "@open-base/core/support/inquiry/infrastructure/repositories/inquiry-erasure.repository"
import { InquiryDisclosureAdapter } from "@open-base/core/support/inquiry/infrastructure/adapters/inquiry-disclosure.adapter"

type Actor = Awaited<ReturnType<EmployedActorAuthorization["execute"]>>

/**
 * 個人情報の請求から、問い合わせの書き出しと消去、従業員の個人データの消去の申請へ渡す。呼ぶ前に、相手の機能と権限は
 * routeが確かめる。
 */
export class PrivacyRecordOwnersGateway implements PrivacyRecordOwners {
  constructor(
    private readonly c: Context<HonoEnv>,
    private readonly actor: Actor,
    private readonly today: CalendarDate,
    private readonly healthContents?: JsonSealer,
  ) {}

  private readonly canReadEscalated = () => this.actor.permissionKeys.has("inquiry:escalated:read")

  async exportInquiries(props: Parameters<PrivacyRecordOwners["exportInquiries"]>[0]) {
    const adapter = new InquiryDisclosureAdapter(withRevisionAccess(this.c, this.actor))
    const inquiries: Array<{ id: string; revisions: Array<{ revision: number }> }> = []
    let withheld = 0
    let offset: number | null = 0

    while (offset !== null) {
      const page = await adapter.export(
        { person_id: props.personId, offset },
        this.canReadEscalated(),
      )

      withheld = page.withheld_escalated
      inquiries.push(...page.inquiries)

      if (inquiries.length > PrivacyActionValue.MAX_DISCLOSURE_RECORDS) {
        return new ConflictError("privacy_disclosure_too_large")
      }

      offset = page.next_offset
    }

    return {
      records: inquiries.map((inquiry) => ({
        id: inquiry.id,
        revision: Math.max(...inquiry.revisions.map((row) => row.revision)),
      })),
      withheld,
      exported: { inquiries, withheld_escalated: withheld },
    }
  }

  async eraseInquiry(
    props: Parameters<PrivacyRecordOwners["eraseInquiry"]>[0],
  ): ReturnType<PrivacyRecordOwners["eraseInquiry"]> {
    const context = withRevisionAccess(this.c, this.actor)
    const timeZone = this.c.env.COMPANY_TIME_ZONE

    if (!timeZone) {
      return new UnavailableError("company_time_zone_unavailable")
    }

    const inquiriesRepository = new InquiryRepository(context)
    const erasuresRepository = new InquiryErasureRepository(context)

    const eraseInquiry = new EraseInquiry(this.c, {
      inquiriesRepository,
      erasuresRepository,
    })

    const result = await eraseInquiry.execute({
      inquiry_id: props.inquiryId,
      // 本人請求の区分は請求の履歴に残し、問い合わせ側の保存期間を短縮しない。
      basis: props.basis === "requester_request" ? "retention_expired" : props.basis,
      requester: props.requester,
      key: props.actionId,
      canReadEscalated: this.canReadEscalated(),
      today: this.today,
      timeZone,
      retentionDays: parseInquiryRetentionDays(this.c.env.INQUIRY_RETENTION_DAYS),
    })

    if (!(result instanceof ApplicationError)) {
      return { type: "erased", revision: result.revision }
    }

    switch (result.code) {
      case "inquiry_erased":
        return { type: "nothing_to_erase", detail: "already_erased" }
      case "inquiry_retention_unset":
      case "inquiry_not_closed":
      case "inquiry_retention_not_elapsed":
        return { type: "blocked", reason_kind: "retention_period", detail: result.code }
      case "inquiry_not_found":
        return result
      default:
        return new ConflictError(result.code, undefined, { cause: result })
    }
  }

  async prepareHealthErasure(
    props: Parameters<PrivacyRecordOwners["prepareHealthErasure"]>[0],
  ): ReturnType<PrivacyRecordOwners["prepareHealthErasure"]> {
    if (!this.healthContents || props.target.preservation !== "clear") {
      return new ForbiddenError("health_handler_required")
    }

    const procedure = this.c.env.HEALTH_ERASURE_PROCEDURE

    const result = await new HealthErasure(withRevisionAccess(this.c, this.actor)).erase(
      { employee_id: props.target.employee_id, privacy_action_id: props.actionId },
      {
        today: this.today,
        decidedByHuman: this.c.var.resolveOperationPrincipal() === "human",
        request: {
          requestId: props.requestId,
          preservationReference: props.target.preservation_reference,
          contents: this.healthContents,
          procedure,
          applicationNumber: props.target.application_number,
          preview: props.preview,
          submission: await readRequestSubmission(this.c, {
            number: props.target.application_number,
            procedure,
          }),
        },
      },
    )

    if (result instanceof ApplicationError || "counts" in result) {
      return result
    }

    return new UnavailableError("health_erasure_unavailable")
  }

  async requestEmployeeErasure(
    props: Parameters<PrivacyRecordOwners["requestEmployeeErasure"]>[0],
  ): ReturnType<PrivacyRecordOwners["requestEmployeeErasure"]> {
    const session = this.c.var.session

    if (session === null) {
      return new ForbiddenError("human_session_required")
    }

    const directory = new CompanyEmployeeDirectory(this.c)

    const employee = await directory.findById(
      WorkforceIdValue.restore("employee", props.employeeId),
    )

    if (employee instanceof Error) {
      return new UnavailableError("employee_directory_unavailable", undefined, { cause: employee })
    }

    if (employee === null) {
      return new NotFoundError("employee_not_found")
    }

    const accountIds = await resolveSystemAccountIdsForEmployees(this.c, [employee.id])

    if (accountIds instanceof Error) {
      return new UnavailableError("employee_directory_unavailable", undefined, {
        cause: accountIds,
      })
    }

    const accountId = accountIds[0]

    if (accountId === undefined || accountIds.length !== 1) {
      return new NotFoundError("employee_account_not_found")
    }

    // 申請の理由には請求の識別子だけを書き、請求者の名前や範囲を写さない。
    const result = await submitSystemAttachmentErasure(this.c, {
      applicant: session,
      templateCode: props.templateCode,
      requestId: props.actionId,
      scope: { kind: "account", accountId },
      reason: `Privacy erasure request ${props.actionId}`,
      createdAt: this.actor.now,
    })

    if (result instanceof ApplicationError) {
      if (result.code === "erasure_preserved") {
        return {
          type: "blocked",
          reason_kind: "legal_hold",
          detail: "All attachments are preserved",
        }
      }

      if (result.code === "erasure_already_erased") {
        return { type: "nothing_to_erase", detail: "already_erased" }
      }

      if (result.code === "erasure_target_not_found") {
        return { type: "nothing_to_erase", detail: "not_found" }
      }

      return result
    }

    const body = JSON.parse(result.proposal.bodyJson) as { preservedAttachmentIds?: unknown }

    return {
      type: "handed_off",
      application_number: result.proposal.number,
      preserved_count: Array.isArray(body.preservedAttachmentIds)
        ? body.preservedAttachmentIds.length
        : 0,
    }
  }
}
