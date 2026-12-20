import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { prepareEmployedActor } from "@/api/http/prepare-employed-actor"
import { parseInquiryRetentionDays } from "@/api/http/prepare-inquiry-actor"
import { resolveDisabledFeatureKeys } from "@/api/http/features/resolve-disabled-feature-keys"
import { resolveOperationPrincipal } from "@/api/http/risk/resolve-operation-principal"
import { submitSystemAttachmentErasure } from "@/api/http/application-requests/lib/system-application-operation"
import { resolveSystemAccountIdsForEmployees } from "@/api/http/accounts/resolve-system-account-ids-for-employees"
import { requestControls } from "@/lib/http/request-controls"
import { toHttpException } from "@/lib/http/to-http-exception"
import { ApplicationError } from "@open-base/core/lib/errors"
import { resolveCompanyBusinessDate } from "@open-base/core/company/workforce/domain/definitions/resolve-company-business-date.definition"
import { restoreWorkforceId } from "@open-base/core/company/kernel/domain/definitions/workforce-id.definition"
import { COMPANY_DEFAULT_ORGANIZATION_ID } from "@open-base/core/company/kernel/domain/definitions/company-organization-identity.definition"
import { openCompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/operations/open-company-employee-directory"
import { openCompanyResources } from "@open-base/core/company/revision/interface/operations/open-company-resources"
import { verifyApprovedSubmission } from "@open-base/core/system/workflow/interface/operations/verify-approved-submission"
import { isKnownPerson } from "@open-base/core/external/person/interface/queries/read-known-person"
import { requireKnownPerson } from "@open-base/core/external/person/interface/queries/require-known-person"
import {
  hasPersonRevision,
  requirePersonRevision,
} from "@open-base/core/external/person/interface/queries/read-person-revision"
import { isKnownOrganization } from "@open-base/core/external/organization/interface/queries/read-known-organization"
import { requireKnownOrganization } from "@open-base/core/external/organization/interface/queries/require-known-organization"
import { isInquiryVisible } from "@open-base/core/support/inquiry/domain/policies/is-inquiry-visible.policy"
import { eraseInquiry } from "@open-base/core/support/inquiry/application/erase-inquiry"
import { InquiryRepository } from "@open-base/core/support/inquiry/infrastructure/repositories/inquiry.repository"
import { InquiryEntryRepository } from "@open-base/core/support/inquiry/infrastructure/repositories/inquiry-entry.repository"
import { InquiryErasureRepository } from "@open-base/core/support/inquiry/infrastructure/repositories/inquiry-erasure.repository"
import { InquiryDisclosureAdapter } from "@open-base/core/support/inquiry/infrastructure/adapters/inquiry-disclosure.adapter"
import { MAX_INQUIRY_DISCLOSURE } from "@open-base/core/support/inquiry/domain/inquiry-command"
import { readShareholdersLinkedTo } from "@open-base/core/governance/shareholder/interface/queries/read-shareholders-linked-to"
import { readShareholder } from "@open-base/core/governance/shareholder/application/read-shareholder"
import { ShareholderRepository } from "@open-base/core/governance/shareholder/infrastructure/repositories/shareholder.repository"
import { ShareholderLinkRepository } from "@open-base/core/governance/shareholder/infrastructure/repositories/shareholder-link.repository"
import { ShareholderMovementRepository } from "@open-base/core/governance/shareholder/infrastructure/repositories/shareholder-movement.repository"
import { MAX_PRIVACY_DISCLOSURE_RECORDS } from "@open-base/core/compliance/privacy/domain/privacy-command"
import { PrivacyProvisionRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-provision.repository"
import type { PrivacyRequestPreparation } from "@open-base/core/compliance/privacy/application/save-privacy-request"
import type { PrivacyActionPreparation } from "@open-base/core/compliance/privacy/application/record-privacy-action"
import type { PrivacyDisclosurePreparation } from "@open-base/core/compliance/privacy/application/record-privacy-disclosure"
import type { PrivacyErasurePreparation } from "@open-base/core/compliance/privacy/application/hand-off-privacy-erasure"
import type { PrivacyProvisionPreparation } from "@open-base/core/compliance/privacy/application/save-privacy-provision"

export type PrivacyPermission =
  | "privacy:read"
  | "privacy:write"
  | "privacy:disclose"
  | "privacy:erase"
  | "privacy:provision:read"
  | "privacy:provision:write"
  | "privacy:notice:write"

/** 応答に載せる失敗の理由と状態。見つからない対象は404、人の判断と本人確認の不足は403、それ以外は409。 */
export function privacyFailure(result: string): never {
  const status = result.endsWith("_not_found")
    ? 404
    : result === "privacy_human_decision_required" ||
        result === "privacy_human_verification_required"
      ? 403
      : 409
  throw new HTTPException(status, { message: result })
}

/**
 * 個人情報の請求と提供記録の主体。在籍と権限をSystemとCompanyで確かめる。請求と対応の記録は `privacy:read`、提供と
 * 受領の記録は `privacy:provision:read` を、すべての操作に求める。請求者、相手、本人の人物と組織は各所有者の公開操作で
 * 読み、同じ条件の文を保存と同じバッチに並べる。指す相手の機能が無効か参照の権限が無ければ拒否する。問い合わせの
 * 書き出しと消去は、問い合わせの機能と問い合わせの開示と消去の権限があるときだけ問い合わせの操作に渡す。株主名簿の
 * 記載は、株主名簿の機能と個人の株主の情報の参照権限があるときだけ、請求者の人物に結び付いた記載を名簿の公開の
 * 読み取りで探す。読めないときは書き出しも消去の判断もせずに拒否する。
 */
export async function preparePrivacyActor(c: Context<HonoEnv>, permission: PrivacyPermission) {
  const actor = await prepareEmployedActor(c, permission)
  const has = (key: string) => actor.permissionKeys.has(key)
  const base = permission.startsWith("privacy:provision:")
    ? "privacy:provision:read"
    : "privacy:read"
  if (!has(base)) throw new HTTPException(403, { message: "permission_required" })
  const businessDateOf = (at: string) => {
    const date = resolveCompanyBusinessDate({ timeZone: c.env.COMPANY_TIME_ZONE, now: at })
    if (date instanceof Error)
      throw new HTTPException(503, { message: "company_time_zone_unavailable" })
    return date
  }
  const today = businessDateOf(actor.now.toISOString())
  const disabled = resolveDisabledFeatureKeys({
    enabledOptInApps: c.env.ENABLED_OPT_IN_APPS,
    disabledDefaultApps: c.env.DISABLED_DEFAULT_APPS,
  })
  /** 指す相手の機能と権限を確かめる。 */
  const reference = (feature: string, ...permissions: string[]) => {
    if (disabled.includes(feature) || ![`${feature}:read`, ...permissions].every(has))
      throw new HTTPException(403, { message: `${feature}_reference_forbidden` })
  }
  const human = resolveOperationPrincipal(c) === "human"

  /** 今日の名簿に従業員がいるか。在籍の状態は問わない。 */
  const isKnownEmployee = async (employeeId: string) => {
    const entries = await openCompanyEmployeeDirectory({
      env: c.env,
      asOf: today,
    }).findForEmployeeIds([restoreWorkforceId("employee", employeeId)])
    if (entries instanceof Error)
      throw new HTTPException(503, { message: "employee_directory_unavailable" })
    return entries.some((entry) => entry.id === employeeId)
  }

  /** 人物が記録されていることを確かめ、保存と同じバッチで確かめる文を返す。 */
  const knownPerson = async (personId: string) => {
    reference("person")
    return (await isKnownPerson(actor, personId)) ? [requireKnownPerson(actor.db, personId)] : null
  }

  const request: PrivacyRequestPreparation = {
    now: actor.now,
    decidedByHuman: human,
    checkRequester: async (requester) => {
      if (requester.type === "person")
        return (await knownPerson(requester.person_id)) ?? "person_not_found"
      if (requester.type === "employee")
        return (await isKnownEmployee(requester.employee_id)) ? [] : "employee_not_found"
      return []
    },
    authorize: async (number, author, submittedAt) => {
      const result = await verifyApprovedSubmission(
        { env: { DB: actor.db } },
        {
          procedure: c.env.PRIVACY_REQUEST_APPROVAL_PROCEDURE,
          number,
          author,
          submittedAt,
          accountId: actor.accountId,
          at: actor.now,
        },
      )
      if (result === "approval_unavailable")
        throw new HTTPException(503, { message: "privacy_approval_unavailable" })
      if (result === "approval_invalid")
        throw new HTTPException(409, { message: "privacy_approval_invalid" })
      requestControls.mark(c, "approval")
      return result
    },
  }

  const action: PrivacyActionPreparation = {
    checkCorrection: async (target) => {
      switch (target.type) {
        case "person":
          reference("person")
          return (await hasPersonRevision(actor, target.person_id, target.revision))
            ? [requirePersonRevision(actor.db, target.person_id, target.revision)]
            : "person_revision_not_found"
        case "employee": {
          const found = await openCompanyResources({ database: actor.db }).findMany({
            organizationId: COMPANY_DEFAULT_ORGANIZATION_ID,
            types: ["employee"],
            ids: [target.employee_id],
            includeEnded: true,
          })
          if (!found.ok) throw new HTTPException(503, { message: "employee_directory_unavailable" })
          // 会社の版は追記だけで、記録された版より前の版はすべて残っている。
          return found.resources.some(
            (resource) =>
              resource.id === target.employee_id && resource.revision >= target.revision,
          )
            ? []
            : "employee_revision_not_found"
        }
        case "inquiry_entry": {
          reference("inquiry")
          const state = await new InquiryRepository(actor).readState(target.inquiry_id)
          if (!isInquiryVisible(state, has("inquiry:escalated:read")))
            return "inquiry_correction_not_found"
          const { corrected } = await new InquiryEntryRepository(actor).readCorrected(
            target.entry_id,
          )
          return corrected?.inquiry_id === target.inquiry_id && corrected.corrects_id !== null
            ? []
            : "inquiry_correction_not_found"
        }
        case "other":
          return []
      }
    },
  }

  /** 請求者の人物に今結び付いている株主名簿の記載の識別子。機能か権限が無ければ拒否する。 */
  const linkedShareholders = async (personId: string) => {
    reference("shareholder", "shareholder:personal:read")
    const linked = await readShareholdersLinkedTo(actor, { type: "person", person_id: personId })
    return linked.map((row) => row.shareholder_id)
  }

  const provisions = new PrivacyProvisionRepository(actor)
  const disclosure: PrivacyDisclosurePreparation = {
    exportSource: async (source, requester) => {
      if (source === "provision") {
        if (requester.type === "unknown") return "privacy_requester_not_linked"
        if (!has("privacy:provision:read"))
          throw new HTTPException(403, { message: "privacy_provision_reference_forbidden" })
        const references = await provisions.referencesOf(requester)
        if (references.length > MAX_PRIVACY_DISCLOSURE_RECORDS)
          return "privacy_disclosure_too_large"
        return {
          reference: { source, records: references, withheld: 0 },
          exported: await provisions.export(references),
        }
      }
      if (requester.type !== "person") return "privacy_requester_not_linked"
      if (source === "shareholder") {
        const ids = await linkedShareholders(requester.person_id)
        if (ids.length > MAX_PRIVACY_DISCLOSURE_RECORDS) return "privacy_disclosure_too_large"
        const context = {
          shareholders: new ShareholderRepository(actor),
          links: new ShareholderLinkRepository(actor),
          movements: new ShareholderMovementRepository(actor),
        }
        const entries = []
        for (const id of ids) {
          const entry = await readShareholder(context, id, true)
          // 結び付けを読んだ後に記載が消えることは無い。読めなければ書き出さずに止める。
          if (!entry) throw new HTTPException(503, { message: "shareholder_register_unavailable" })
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
      reference("inquiry", "inquiry:disclose")
      const adapter = new InquiryDisclosureAdapter(actor)
      const canReadEscalated = has("inquiry:escalated:read")
      const inquiries: Array<{ id: string; revisions: Array<{ revision: number }> }> = []
      let withheld = 0
      let offset: number | null = 0
      while (offset !== null) {
        const page = await adapter.export(
          { person_id: requester.person_id, offset, limit: MAX_INQUIRY_DISCLOSURE },
          canReadEscalated,
        )
        withheld = page.withheld_escalated
        inquiries.push(...page.inquiries)
        if (inquiries.length > MAX_PRIVACY_DISCLOSURE_RECORDS) return "privacy_disclosure_too_large"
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
    },
  }

  const erasure: PrivacyErasurePreparation = {
    handOff: async (target, actionId, requester) => {
      if (target.type === "shareholder") {
        // 会社法121条と125条で、株主名簿は株主の氏名と住所を記載して本店に備え置く。記載は消さず、名簿の側の訂正と
        // 結び付けを外す版で扱う。
        if (requester.type !== "person") return "shareholder_link_not_found"
        const ids = await linkedShareholders(requester.person_id)
        if (!ids.includes(target.shareholder_id)) return "shareholder_link_not_found"
        return {
          type: "blocked",
          reason_kind: "statutory_retention",
          detail: "Kept in the shareholder register under the Companies Act articles 121 and 125",
        }
      }
      if (target.type === "inquiry") {
        reference("inquiry", "inquiry:erase")
        const result = await eraseInquiry(
          {
            inquiries: new InquiryRepository(actor),
            erasures: new InquiryErasureRepository(actor),
          },
          { inquiry_id: target.inquiry_id, basis: target.basis },
          actionId,
          {
            canReadEscalated: has("inquiry:escalated:read"),
            today,
            retentionDays: parseInquiryRetentionDays(c.env.INQUIRY_RETENTION_DAYS),
            businessDateOf,
          },
        )
        if (typeof result !== "string") return { type: "erased", revision: result.revision }
        switch (result) {
          case "inquiry_erased":
            return { type: "nothing_to_erase", detail: "already_erased" }
          case "inquiry_retention_unset":
          case "inquiry_not_closed":
          case "inquiry_retention_not_elapsed":
            return { type: "blocked", reason_kind: "retention_period", detail: result }
          case "inquiry_not_found":
            return result
          default:
            throw new HTTPException(409, { message: result })
        }
      }
      const session = c.var.session
      if (session === null) throw new HTTPException(403, { message: "human_session_required" })
      const employee = await openCompanyEmployeeDirectory(c).findById(
        restoreWorkforceId("employee", target.employee_id),
      )
      if (employee instanceof Error)
        throw new HTTPException(503, { message: "employee_directory_unavailable" })
      if (employee === null) return "employee_not_found"
      const accountIds = await resolveSystemAccountIdsForEmployees(c, [employee.id])
      if (accountIds instanceof Error)
        throw new HTTPException(503, { message: "employee_directory_unavailable" })
      const accountId = accountIds[0]
      if (accountId === undefined || accountIds.length !== 1) return "employee_account_not_found"
      // 申請の理由には請求の識別子だけを書き、請求者の名前や範囲を写さない。
      const result = await submitSystemAttachmentErasure(c, {
        applicantId: session.employeeId,
        templateCode: target.template_code,
        requestId: actionId,
        scope: { kind: "account", accountId },
        reason: `Privacy erasure request ${actionId}`,
        createdAt: actor.now,
      })
      if (result instanceof ApplicationError) {
        if (result.code === "erasure_preserved")
          return {
            type: "blocked",
            reason_kind: "legal_hold",
            detail: "All attachments are preserved",
          }
        if (result.code === "erasure_already_erased")
          return { type: "nothing_to_erase", detail: "already_erased" }
        if (result.code === "erasure_target_not_found")
          return { type: "nothing_to_erase", detail: "not_found" }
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
    },
  }

  const provision: PrivacyProvisionPreparation = {
    today,
    checkReferences: async (command) => {
      const statements: D1PreparedStatement[] = []
      const { counterparty } = command
      if (counterparty.type === "organization") {
        reference("organization")
        if (!(await isKnownOrganization(actor, counterparty.organization_id)))
          return "organization_not_found"
        statements.push(requireKnownOrganization(actor.db, counterparty.organization_id))
      }
      const people = new Set(
        command.subjects.flatMap((subject) =>
          subject.type === "person" ? [subject.person_id] : [],
        ),
      )
      if (counterparty.type === "person") people.add(counterparty.person_id)
      for (const personId of people) {
        const known = await knownPerson(personId)
        if (!known) return "person_not_found"
        statements.push(...known)
      }
      for (const subject of command.subjects)
        if (subject.type === "employee" && !(await isKnownEmployee(subject.employee_id)))
          return "employee_not_found"
      return statements
    },
  }

  return { ...actor, today, human, request, action, disclosure, erasure, provision }
}
