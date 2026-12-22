import { withRevisionAccess } from "@open-base/core/lib/database/execution-context"
import type { EmployedActor } from "@open-base/core/company/organization/interface/queries/employed-actor-authorization"
import { parseInquiryRetentionDays } from "@/api/http/inquiry-retention-days"
import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { resolveDisabledFeatureKeys } from "@/api/http/features/resolve-disabled-feature-keys"
import { IsKnownPerson } from "@open-base/core/external/person/interface/queries/read-known-person"
import { RequireKnownPerson } from "@open-base/core/external/person/interface/queries/require-known-person"
import { IsKnownOrganization } from "@open-base/core/external/organization/interface/queries/read-known-organization"
import { RequireKnownOrganization } from "@open-base/core/external/organization/interface/queries/require-known-organization"
import {
  ReadOrganizationCorporateNumber,
  RequireOrganizationCorporateNumber,
} from "@open-base/core/external/organization/interface/queries/read-organization-corporate-number"
import { IsKnownCounterparty } from "@open-base/core/external/counterparty/interface/queries/read-known-counterparty"
import { RequireKnownCounterparty } from "@open-base/core/external/counterparty/interface/queries/require-known-counterparty"
import {
  IsPersonContact,
  RequirePersonContact,
} from "@open-base/core/external/contact/interface/queries/read-person-contact"
import type { InquiryChecks } from "@open-base/core/support/inquiry/application/record-inquiry"
import type { InquiryLinkReferences } from "@open-base/core/support/inquiry/application/record-inquiry-link"
import type { InquiryHarassmentReferences } from "@open-base/core/support/inquiry/application/record-inquiry-harassment"
import type { InquiryErasureReferences } from "@open-base/core/support/inquiry/application/erase-inquiry"

/**
 * 問い合わせの主体。在籍と権限をSystemとCompanyで確かめ、すべての操作に問い合わせの参照の権限を求める。引き上げた
 * カスタマーハラスメントの事案は `inquiry:escalated:read` を持つ人だけが見られる。相手の人物、連絡先、組織、取引先は
 * 各所有者の公開操作で読み、同じ条件の文を保存と同じバッチに並べる。指す相手の機能が無効か、その参照の権限が無ければ
 * 拒否する。担当者はSystemの主体の公開操作で確かめる。
 */
export class InquiryReferences {
  constructor(
    private readonly c: Context<HonoEnv>,
    private readonly actor: EmployedActor,
  ) {
    this.today = c.var.businessDateOf(actor.now.toISOString())
  }
  readonly has = (key: string) => this.actor.permissionKeys.has(key)
  readonly today: ReturnType<HonoEnv["Variables"]["businessDateOf"]>
  get disabled() {
    return resolveDisabledFeatureKeys({
      enabledOptInApps: this.c.env.ENABLED_OPT_IN_APPS,
      disabledDefaultApps: this.c.env.DISABLED_DEFAULT_APPS,
    })
  }
  readonly reference = (feature: string) => {
    if (this.disabled.includes(feature) || !this.has(`${feature}:read`))
      throw new HTTPException(403, { message: `${feature}_reference_forbidden` })
  }
  get canReadEscalated() {
    return this.has("inquiry:escalated:read")
  }
  readonly isKnownEmployee = (id: string) => this.c.var.employees.exists(id, this.today)
  readonly checkRequester: InquiryChecks<D1PreparedStatement>["checkRequester"] = async (
    requester,
  ) => {
    switch (requester.type) {
      case "person": {
        this.reference("person")
        if (
          !(await new IsKnownPerson(withRevisionAccess(this.c, this.actor)).execute(
            requester.person_id,
          ))
        )
          return "person_not_found"
        const statements = [new RequireKnownPerson(this.c).execute(requester.person_id)]
        if (requester.contact_id !== null) {
          this.reference("contact")
          if (
            !(await new IsPersonContact(withRevisionAccess(this.c, this.actor)).execute(
              requester.contact_id,
              requester.person_id,
            ))
          )
            return "contact_not_found"
          statements.push(
            new RequirePersonContact(this.c).execute(requester.contact_id, requester.person_id),
          )
        }
        return statements
      }
      case "organization":
        this.reference("organization")
        if (
          !(await new IsKnownOrganization(withRevisionAccess(this.c, this.actor)).execute(
            requester.organization_id,
          ))
        )
          return "organization_not_found"
        return [new RequireKnownOrganization(this.c).execute(requester.organization_id)]
      case "counterparty":
        this.reference("counterparty")
        if (
          !(await new IsKnownCounterparty(withRevisionAccess(this.c, this.actor)).execute(
            requester.counterparty_id,
          ))
        )
          return "counterparty_not_found"
        return [new RequireKnownCounterparty(this.c).execute(requester.counterparty_id)]
      case "employee":
        return (await this.isKnownEmployee(requester.employee_id)) ? [] : "employee_not_found"
      case "unknown":
        return []
    }
  }
  get inquiry(): InquiryChecks<D1PreparedStatement> {
    return {
      now: this.actor.now,
      canReadEscalated: this.canReadEscalated,
      checkRequester: this.checkRequester,
    }
  }
  get link(): InquiryLinkReferences<D1PreparedStatement> {
    return {
      canReadEscalated: this.canReadEscalated,
      confirmedByHuman: this.c.var.resolveOperationPrincipal() === "human",
      checkTarget: async (target) => {
        if (target.type === "person") {
          this.reference("person")
          if (
            !(await new IsKnownPerson(withRevisionAccess(this.c, this.actor)).execute(
              target.person_id,
            ))
          )
            return "person_not_found"
          return {
            statements: [new RequireKnownPerson(this.c).execute(target.person_id)],
            corporateNumber: null,
          }
        }
        this.reference("organization")
        const organization = await new ReadOrganizationCorporateNumber(
          withRevisionAccess(this.c, this.actor),
        ).execute(target.organization_id)
        if (!organization) return "organization_not_found"
        return {
          statements: [
            new RequireOrganizationCorporateNumber(this.c).execute(
              target.organization_id,
              organization.corporate_number,
            ),
          ],
          corporateNumber: organization.corporate_number,
        }
      },
    }
  }
  get harassment(): InquiryHarassmentReferences<D1PreparedStatement> {
    return {
      canReadEscalated: this.canReadEscalated,
      today: this.today,
      escalationRole: this.c.env.INQUIRY_HARASSMENT_ROLE?.trim() || null,
      checkEmployee: async (employeeId) =>
        (await this.isKnownEmployee(employeeId)) ? [] : "employee_not_found",
    }
  }
  readonly erasure = (): InquiryErasureReferences => ({
    canReadEscalated: this.canReadEscalated,
    today: this.today,
    retentionDays: parseInquiryRetentionDays(this.c.env.INQUIRY_RETENTION_DAYS),
    businessDateOf: this.c.var.businessDateOf,
  })
}

/** 業務の失敗を応答の状態に写す。見つからない対象は404、個人番号は422、それ以外は409にする。 */
export function inquiryFailure(result: string): never {
  if (result === "role_directory_unavailable" || result === "principal_directory_unavailable")
    throw new HTTPException(503, { message: result })
  const status = result.endsWith("_not_found")
    ? 404
    : result === "inquiry_individual_number_detected"
      ? 422
      : 409
  throw new HTTPException(status, { message: result })
}
