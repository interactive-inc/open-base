import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { prepareEmployedActor } from "@/api/http/prepare-employed-actor"
import { resolveDisabledFeatureKeys } from "@/api/http/features/resolve-disabled-feature-keys"
import { resolveOperationPrincipal } from "@/api/http/risk/resolve-operation-principal"
import { resolveCompanyBusinessDate } from "@open-base/core/company/workforce/domain/definitions/resolve-company-business-date.definition"
import { restoreWorkforceId } from "@open-base/core/company/kernel/domain/definitions/workforce-id.definition"
import { openCompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/operations/open-company-employee-directory"
import { openPrincipalDirectory } from "@open-base/core/system/identity/interface/operations/open-principal-directory"
import { openAccountDirectory } from "@open-base/core/system/identity/interface/operations/open-account-directory"
import { prepareActivePrincipalGuard } from "@open-base/core/system/identity/interface/operations/prepare-active-principal-guard"
import { openRoleDirectory } from "@open-base/core/system/authorization/interface/operations/open-role-directory"
import { isKnownPerson } from "@open-base/core/external/person/interface/queries/read-known-person"
import { requireKnownPerson } from "@open-base/core/external/person/interface/queries/require-known-person"
import { isKnownOrganization } from "@open-base/core/external/organization/interface/queries/read-known-organization"
import { requireKnownOrganization } from "@open-base/core/external/organization/interface/queries/require-known-organization"
import {
  readOrganizationCorporateNumber,
  requireOrganizationCorporateNumber,
} from "@open-base/core/external/organization/interface/queries/read-organization-corporate-number"
import { isKnownCounterparty } from "@open-base/core/external/counterparty/interface/queries/read-known-counterparty"
import { requireKnownCounterparty } from "@open-base/core/external/counterparty/interface/queries/require-known-counterparty"
import {
  isPersonContact,
  requirePersonContact,
} from "@open-base/core/external/contact/interface/queries/read-person-contact"
import type { InquiryPreparation } from "@open-base/core/support/inquiry/application/save-inquiry"
import type { InquiryLinkPreparation } from "@open-base/core/support/inquiry/application/save-inquiry-link"
import type { InquiryHarassmentPreparation } from "@open-base/core/support/inquiry/application/save-inquiry-harassment"
import type { InquiryErasurePreparation } from "@open-base/core/support/inquiry/application/erase-inquiry"

export type InquiryPermission =
  | "inquiry:read"
  | "inquiry:write"
  | "inquiry:link"
  | "inquiry:harassment"
  | "inquiry:disclose"
  | "inquiry:erase"

/** `INQUIRY_RETENTION_DAYS` の日数。未設定なら null で、保存期間による消去をしない。形が違えば例外。 */
export function parseInquiryRetentionDays(value: string | undefined) {
  if (value === undefined || value.trim() === "") return null
  const trimmed = value.trim()
  const parsed = Number(trimmed)
  if (!/^\d{1,5}$/u.test(trimmed) || parsed < 1 || parsed > 36500)
    throw new HTTPException(503, { message: "inquiry_retention_unavailable" })
  return parsed
}

/**
 * 問い合わせの主体。在籍と権限をSystemとCompanyで確かめ、すべての操作に問い合わせの参照の権限を求める。引き上げた
 * カスタマーハラスメントの事案は `inquiry:escalated:read` を持つ人だけが見られる。相手の人物、連絡先、組織、取引先は
 * 各所有者の公開操作で読み、同じ条件の文を保存と同じバッチに並べる。指す相手の機能が無効か、その参照の権限が無ければ
 * 拒否する。担当者はSystemの主体の公開操作で確かめる。
 */
export async function prepareInquiryActor(c: Context<HonoEnv>, permission: InquiryPermission) {
  const actor = await prepareEmployedActor(c, permission)
  const has = (key: string) => actor.permissionKeys.has(key)
  if (!has("inquiry:read")) throw new HTTPException(403, { message: "permission_required" })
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
  /** 指す相手の機能と参照の権限を確かめる。 */
  const reference = (feature: string) => {
    if (disabled.includes(feature) || !has(`${feature}:read`))
      throw new HTTPException(403, { message: `${feature}_reference_forbidden` })
  }
  const canReadEscalated = has("inquiry:escalated:read")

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

  const checkRequester: InquiryPreparation["checkRequester"] = async (requester) => {
    switch (requester.type) {
      case "person": {
        reference("person")
        if (!(await isKnownPerson(actor, requester.person_id))) return "person_not_found"
        const statements = [requireKnownPerson(actor.db, requester.person_id)]
        if (requester.contact_id !== null) {
          reference("contact")
          if (!(await isPersonContact(actor, requester.contact_id, requester.person_id)))
            return "contact_not_found"
          statements.push(requirePersonContact(actor.db, requester.contact_id, requester.person_id))
        }
        return statements
      }
      case "organization":
        reference("organization")
        if (!(await isKnownOrganization(actor, requester.organization_id)))
          return "organization_not_found"
        return [requireKnownOrganization(actor.db, requester.organization_id)]
      case "counterparty":
        reference("counterparty")
        if (!(await isKnownCounterparty(actor, requester.counterparty_id)))
          return "counterparty_not_found"
        return [requireKnownCounterparty(actor.db, requester.counterparty_id)]
      case "employee":
        return (await isKnownEmployee(requester.employee_id)) ? [] : "employee_not_found"
      case "unknown":
        return []
    }
  }

  const checkAssignee: InquiryPreparation["checkAssignee"] = async (principalId) => {
    const principal = await openPrincipalDirectory({ env: { DB: actor.db } }).find({ principalId })
    if (principal instanceof Error)
      throw new HTTPException(503, { message: "principal_directory_unavailable" })
    if (principal === null) return "inquiry_assignee_not_found"
    if (principal.kind !== "human" && principal.kind !== "agent")
      return "inquiry_assignee_kind_invalid"
    const account = await openAccountDirectory({ database: actor.db }).find(principal.accountId)
    if (account instanceof Error)
      throw new HTTPException(503, { message: "principal_directory_unavailable" })
    if (account?.status !== "active") return "inquiry_assignee_inactive"
    return [prepareActivePrincipalGuard(actor.db, principalId, ["human", "agent"])]
  }

  const inquiry: InquiryPreparation = {
    now: actor.now,
    canReadEscalated,
    checkRequester,
    checkAssignee,
  }

  const link: InquiryLinkPreparation = {
    canReadEscalated,
    confirmedByHuman: resolveOperationPrincipal(c) === "human",
    checkTarget: async (target) => {
      if (target.type === "person") {
        reference("person")
        if (!(await isKnownPerson(actor, target.person_id))) return "person_not_found"
        return {
          statements: [requireKnownPerson(actor.db, target.person_id)],
          corporateNumber: null,
        }
      }
      reference("organization")
      const organization = await readOrganizationCorporateNumber(actor, target.organization_id)
      if (!organization) return "organization_not_found"
      return {
        statements: [
          requireOrganizationCorporateNumber(
            actor.db,
            target.organization_id,
            organization.corporate_number,
          ),
        ],
        corporateNumber: organization.corporate_number,
      }
    },
  }

  const harassment: InquiryHarassmentPreparation = {
    canReadEscalated,
    today,
    escalationRole: c.env.INQUIRY_HARASSMENT_ROLE?.trim() || null,
    checkEmployee: async (employeeId) =>
      (await isKnownEmployee(employeeId)) ? [] : "employee_not_found",
    checkEscalationRole: async (roleKey) => {
      const roles = await openRoleDirectory({ env: { DB: actor.db } }).findMany()
      if (roles instanceof Error)
        throw new HTTPException(503, { message: "role_directory_unavailable" })
      return roles.some(
        (role) => role.key === roleKey && role.permissionKeys.includes("inquiry:escalated:read"),
      )
    },
  }

  const erasure = (): InquiryErasurePreparation => ({
    canReadEscalated,
    today,
    retentionDays: parseInquiryRetentionDays(c.env.INQUIRY_RETENTION_DAYS),
    businessDateOf,
  })

  return { ...actor, today, canReadEscalated, inquiry, link, harassment, erasure }
}

/** 業務の失敗を応答の状態に写す。見つからない対象は404、個人番号は422、それ以外は409にする。 */
export function inquiryFailure(result: string): never {
  const status = result.endsWith("_not_found")
    ? 404
    : result === "inquiry_individual_number_detected"
      ? 422
      : 409
  throw new HTTPException(status, { message: result })
}
