import { ApplicationError, ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import type { EmployedActor } from "@open-base/core/company/organization/interface/queries/employed-actor-authorization"
import type { CalendarDate } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { inquiryFieldsRules } from "@open-base/core/support/inquiry/lib/inquiry-fields-rules"
import { privacyFieldsRules } from "@open-base/core/compliance/privacy/lib/privacy-fields-rules"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { parseInquiryRetentionDays } from "@/api/http/support/inquiry-retention-days"
import { resolveDisabledFeatureKeys } from "@/api/http/features/resolve-disabled-feature-keys"
import { submitSystemAttachmentErasure } from "@/api/http/application-requests/lib/submit-system-attachment-erasure"
import { resolveSystemAccountIdsForEmployees } from "@/api/http/accounts/resolve-system-account-ids-for-employees"
import { toHttpException } from "@/lib/http/to-http-exception"
import { restoreWorkforceId } from "@open-base/core/company/kernel/lib/workforce-id"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@open-base/core/company/kernel/lib/company-organization-identity"
import { OpenCompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/operations/open-company-employee-directory"
import { ReadCompanyResources } from "@open-base/core/company/revision/interface/queries/read-company-resources"
import { IsKnownPerson } from "@open-base/core/external/person/interface/queries/read-known-person"
import { RequireKnownPerson } from "@open-base/core/external/person/interface/queries/require-known-person"
import { HasPersonRevision } from "@open-base/core/external/person/interface/queries/has-person-revision"
import { RequirePersonRevision } from "@open-base/core/external/person/interface/queries/require-person-revision"
import { IsKnownOrganization } from "@open-base/core/external/organization/interface/queries/read-known-organization"
import { RequireKnownOrganization } from "@open-base/core/external/organization/interface/queries/require-known-organization"
import { IsInquiryVisibleService } from "@open-base/core/support/inquiry/domain/services/is-inquiry-visible.service"
import { EraseInquiry } from "@open-base/core/support/inquiry/application/erase-inquiry"
import { InquiryRepository } from "@open-base/core/support/inquiry/infrastructure/repositories/inquiry.repository"
import { InquiryEntryRepository } from "@open-base/core/support/inquiry/infrastructure/repositories/inquiry-entry.repository"
import { InquiryErasureRepository } from "@open-base/core/support/inquiry/infrastructure/repositories/inquiry-erasure.repository"
import { InquiryDisclosureAdapter } from "@open-base/core/support/inquiry/infrastructure/adapters/inquiry-disclosure.adapter"
import { ReadShareholdersLinkedTo } from "@open-base/core/governance/shareholder/interface/queries/read-shareholders-linked-to"
import { ReadShareholder } from "@open-base/core/governance/shareholder/interface/queries/read-shareholder"
import { PrivacyProvisionRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-provision.repository"
import type { PrivacyExport } from "@open-base/core/compliance/privacy/application/record-privacy-disclosure"
import type { PrivacyProvisionChange } from "@open-base/core/compliance/privacy/domain/values/privacy-provision.value"
import type { PrivacyRequester } from "@open-base/core/compliance/privacy/domain/values/privacy-request.value"
import type {
  PrivacyCorrectionTarget,
  PrivacyDisclosureSource,
  PrivacyErasureTarget,
  PrivacyErasureOutcome,
} from "@open-base/core/compliance/privacy/lib/privacy-action-rules"

const isInquiryVisibleService = new IsInquiryVisibleService()

/** 他の業務が所有する情報の参照、開示、消去の接続先。 */
export class PrivacyReferences {
  constructor(
    private readonly c: Context<HonoEnv>,
    private readonly actor: EmployedActor,
    private readonly today: CalendarDate,
  ) {}
  private readonly has = (key: string) => this.actor.permissionKeys.has(key)

  /** 指す相手の機能と権限を確かめる。 */
  private readonly reference = (feature: string, ...permissions: string[]) => {
    const disabled = resolveDisabledFeatureKeys({
      enabledOptInApps: this.c.env.ENABLED_OPT_IN_APPS,
      disabledDefaultApps: this.c.env.DISABLED_DEFAULT_APPS,
    })
    if (disabled.includes(feature) || ![`${feature}:read`, ...permissions].every(this.has)) {
      throw new HTTPException(403, { message: `${feature}_reference_forbidden` })
    }
  }

  /** 今日の名簿に従業員がいるか。在籍の状態は問わない。 */
  private readonly isKnownEmployee = (employeeId: string) =>
    this.c.var.employees.exists(employeeId, this.today)

  /** 人物が記録されていることを確かめ、保存と同じバッチで確かめる文を返す。 */
  private readonly knownPerson = async (personId: string) => {
    this.reference("person")
    const isKnownPerson = new IsKnownPerson(withRevisionAccess(this.c, this.actor))
    if (!(await isKnownPerson.execute({ id: personId }))) {
      return null
    }
    const requireKnownPerson = new RequireKnownPerson(this.c)
    return [requireKnownPerson.execute({ id: personId })]
  }

  readonly checkRequester = async (
    requester: PrivacyRequester,
  ): Promise<readonly D1PreparedStatement[] | ApplicationError> => {
    if (requester.type === "person") {
      return (await this.knownPerson(requester.person_id)) ?? new NotFoundError("person_not_found")
    }
    if (requester.type === "employee") {
      return (await this.isKnownEmployee(requester.employee_id))
        ? []
        : new NotFoundError("employee_not_found")
    }
    return []
  }
  readonly authorize = async (number: number, author: string, submittedAt: string) => {
    return this.c.var.verifyApproval({
      subject: "privacy",
      procedure: this.c.env.PRIVACY_REQUEST_APPROVAL_PROCEDURE,
      number,
      author,
      submittedAt,
      accountId: this.actor.accountId,
      at: this.actor.now,
    })
  }

  readonly checkCorrection = async (
    target: PrivacyCorrectionTarget,
  ): Promise<readonly D1PreparedStatement[] | ApplicationError> => {
    switch (target.type) {
      case "person": {
        this.reference("person")
        const hasPersonRevision = new HasPersonRevision(withRevisionAccess(this.c, this.actor))
        if (
          !(await hasPersonRevision.execute({ id: target.person_id, revision: target.revision }))
        ) {
          return new NotFoundError("person_revision_not_found")
        }
        const requirePersonRevision = new RequirePersonRevision(this.c)
        return [requirePersonRevision.execute({ id: target.person_id, revision: target.revision })]
      }
      case "employee": {
        const companyResources = new ReadCompanyResources(this.c)
        const found = await companyResources.findMany({
          organizationId: COMPANY_DEFAULT_ORGANIZATION_ID,
          types: ["employee"],
          ids: [target.employee_id],
          includeEnded: true,
        })
        if (!found.ok) {
          throw new HTTPException(503, { message: "employee_directory_unavailable" })
        }
        // 会社の版は追記だけで、記録された版より前の版はすべて残っている。
        return found.resources.some(
          (resource) => resource.id === target.employee_id && resource.revision >= target.revision,
        )
          ? []
          : new NotFoundError("employee_revision_not_found")
      }
      case "inquiry_entry": {
        this.reference("inquiry")
        const context = withRevisionAccess(this.c, this.actor)
        const inquiryRepository = new InquiryRepository(context)
        const state = await inquiryRepository.readState(target.inquiry_id)
        if (!isInquiryVisibleService.isInquiryVisible(state, this.has("inquiry:escalated:read"))) {
          return new NotFoundError("inquiry_correction_not_found")
        }
        const entriesRepository = new InquiryEntryRepository(context)
        const entry = await entriesRepository.readCorrected(target.entry_id)
        const corrected = entry.corrected
        return corrected?.inquiry_id === target.inquiry_id && corrected.corrects_id !== null
          ? []
          : new NotFoundError("inquiry_correction_not_found")
      }
      case "other":
        return []
    }
  }

  /** 請求者の人物に今結び付いている株主名簿の記載の識別子。機能か権限が無ければ拒否する。 */
  private readonly linkedShareholders = async (personId: string) => {
    this.reference("shareholder", "shareholder:personal:read")
    const readShareholdersLinkedTo = new ReadShareholdersLinkedTo(
      withRevisionAccess(this.c, this.actor),
    )
    const linked = await readShareholdersLinkedTo.execute({
      subject: {
        type: "person",
        person_id: personId,
      },
    })
    return linked.map((row) => row.shareholder_id)
  }

  readonly exportSource = async (
    source: PrivacyDisclosureSource,
    requester: PrivacyRequester,
  ): Promise<PrivacyExport | ApplicationError> => {
    if (source === "provision") {
      const provisions = new PrivacyProvisionRepository(withRevisionAccess(this.c, this.actor))
      if (requester.type === "unknown") {
        return new ConflictError("privacy_requester_not_linked")
      }
      if (!this.has("privacy:provision:read")) {
        throw new HTTPException(403, { message: "privacy_provision_reference_forbidden" })
      }
      const references = await provisions.referencesOf(requester)
      if (references.length > privacyFieldsRules.MAX_PRIVACY_DISCLOSURE_RECORDS) {
        return new ConflictError("privacy_disclosure_too_large")
      }
      return {
        reference: { source, records: references, withheld: 0 },
        exported: await provisions.export(references),
      }
    }
    if (requester.type !== "person") {
      return new ConflictError("privacy_requester_not_linked")
    }
    if (source === "shareholder") {
      const ids = await this.linkedShareholders(requester.person_id)
      if (ids.length > privacyFieldsRules.MAX_PRIVACY_DISCLOSURE_RECORDS) {
        return new ConflictError("privacy_disclosure_too_large")
      }
      const context = withRevisionAccess(this.c, this.actor)
      const readShareholder = new ReadShareholder(context)
      const entries = []
      for (const id of ids) {
        const entry = await readShareholder.execute({ id, personal: true })
        // 結び付けを読んだ後に記載が消えることは無い。読めなければ書き出さずに止める。
        if (!entry) {
          throw new HTTPException(503, { message: "shareholder_register_unavailable" })
        }
        entries.push(entry)
      }
      return {
        reference: {
          source,
          records: entries.map((entry) => ({
            id: entry.shareholder.id,
            revision: entry.shareholder.revision,
          })),
          withheld: 0,
        },
        exported: entries,
      }
    }
    this.reference("inquiry", "inquiry:disclose")
    const adapter = new InquiryDisclosureAdapter(withRevisionAccess(this.c, this.actor))
    const canReadEscalated = this.has("inquiry:escalated:read")
    const inquiries: Array<{ id: string; revisions: Array<{ revision: number }> }> = []
    let withheld = 0
    let offset: number | null = 0
    while (offset !== null) {
      const page = await adapter.export(
        {
          person_id: requester.person_id,
          offset,
          limit: inquiryFieldsRules.MAX_INQUIRY_DISCLOSURE,
        },
        canReadEscalated,
      )
      withheld = page.withheld_escalated
      inquiries.push(...page.inquiries)
      if (inquiries.length > privacyFieldsRules.MAX_PRIVACY_DISCLOSURE_RECORDS) {
        return new ConflictError("privacy_disclosure_too_large")
      }
      offset = page.next_offset
    }
    return {
      reference: {
        source,
        records: inquiries.map((inquiry) => ({
          id: inquiry.id,
          revision: Math.max(...inquiry.revisions.map((row) => row.revision)),
        })),
        withheld,
      },
      exported: { inquiries, withheld_escalated: withheld },
    }
  }

  readonly handOff = async (
    target: Exclude<PrivacyErasureTarget, { type: "other" }>,
    actionId: string,
    requester: PrivacyRequester,
  ): Promise<PrivacyErasureOutcome | ApplicationError> => {
    if (target.type === "shareholder") {
      // 会社法121条と125条で、株主名簿は株主の氏名と住所を記載して本店に備え置く。記載は消さず、名簿の側の訂正と
      // 結び付けを外す版で扱う。
      if (requester.type !== "person") {
        return new NotFoundError("shareholder_link_not_found")
      }
      const ids = await this.linkedShareholders(requester.person_id)
      if (!ids.includes(target.shareholder_id)) {
        return new NotFoundError("shareholder_link_not_found")
      }
      return {
        type: "blocked",
        reason_kind: "statutory_retention",
        detail: "Kept in the shareholder register under the Companies Act articles 121 and 125",
      }
    }
    if (target.type === "inquiry") {
      this.reference("inquiry", "inquiry:erase")
      const context = withRevisionAccess(this.c, this.actor)
      const inquiriesRepository = new InquiryRepository(context)
      const erasuresRepository = new InquiryErasureRepository(context)
      const eraseInquiry = new EraseInquiry(this.c, {
        inquiriesRepository,
        erasuresRepository,
        canReadEscalated: this.has("inquiry:escalated:read"),
        today: this.today,
        retentionDays: parseInquiryRetentionDays(this.c.env.INQUIRY_RETENTION_DAYS),
        businessDateOf: this.c.var.businessDateOf,
      })
      const result = await eraseInquiry.execute({
        inquiry_id: target.inquiry_id,
        basis: target.basis,
        key: actionId,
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
          throw toHttpException(new ConflictError(result.code, undefined, { cause: result }))
      }
    }
    const session = this.c.var.session
    if (session === null) {
      throw new HTTPException(403, { message: "human_session_required" })
    }
    const directory = new OpenCompanyEmployeeDirectory(this.c)
    const employee = await directory.findById(restoreWorkforceId("employee", target.employee_id))
    if (employee instanceof Error) {
      throw new HTTPException(503, { message: "employee_directory_unavailable" })
    }
    if (employee === null) {
      return new NotFoundError("employee_not_found")
    }
    const accountIds = await resolveSystemAccountIdsForEmployees(this.c, [employee.id])
    if (accountIds instanceof Error) {
      throw new HTTPException(503, { message: "employee_directory_unavailable" })
    }
    const accountId = accountIds[0]
    if (accountId === undefined || accountIds.length !== 1) {
      return new NotFoundError("employee_account_not_found")
    }
    // 申請の理由には請求の識別子だけを書き、請求者の名前や範囲を写さない。
    const result = await submitSystemAttachmentErasure(this.c, {
      applicantId: session.employeeId,
      templateCode: target.template_code,
      requestId: actionId,
      scope: { kind: "account", accountId },
      reason: `Privacy erasure request ${actionId}`,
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
      throw toHttpException(result)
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

  readonly checkReferences = async (
    command: PrivacyProvisionChange,
  ): Promise<readonly D1PreparedStatement[] | ApplicationError> => {
    const statements: D1PreparedStatement[] = []
    const counterparty = command.counterparty
    if (counterparty.type === "organization") {
      this.reference("organization")
      const isKnownOrganization = new IsKnownOrganization(withRevisionAccess(this.c, this.actor))
      if (!(await isKnownOrganization.execute({ id: counterparty.organization_id }))) {
        return new NotFoundError("organization_not_found")
      }
      const requireKnownOrganization = new RequireKnownOrganization(this.c)
      statements.push(requireKnownOrganization.execute({ id: counterparty.organization_id }))
    }
    const people = new Set(
      command.subjects.flatMap((subject) => (subject.type === "person" ? [subject.person_id] : [])),
    )
    if (counterparty.type === "person") {
      people.add(counterparty.person_id)
    }
    for (const personId of people) {
      const known = await this.knownPerson(personId)
      if (!known) {
        return new NotFoundError("person_not_found")
      }
      statements.push(...known)
    }
    for (const subject of command.subjects) {
      if (subject.type === "employee" && !(await this.isKnownEmployee(subject.employee_id))) {
        return new NotFoundError("employee_not_found")
      }
    }
    return statements
  }
}
