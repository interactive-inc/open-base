import type { EmployedActor } from "@open-base/core/company/organization/interface/queries/employed-actor-authorization"
import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import type { OrganizationDeletionReferences } from "@open-base/core/external/organization/application/delete-organization"
import type { DepartmentDeletionReferences } from "@open-base/core/external/organization/application/delete-organization-department"
import { RequirePartyUnreferencedByAffiliations } from "@open-base/core/external/affiliation/interface/queries/require-party-unreferenced-by-affiliations"
import { RequireOwnerUnreferencedByContacts } from "@open-base/core/external/contact/interface/queries/require-owner-unreferenced-by-contacts"
import { RequireSubjectUnreferencedByCounterparties } from "@open-base/core/external/counterparty/interface/queries/require-subject-unreferenced-by-counterparties"
import { RequireExternalUnreferencedByInquiries } from "@open-base/core/support/inquiry/interface/queries/require-external-unreferenced-by-inquiries"
import { RequirePartyUnreferencedByPrivacyRecords } from "@open-base/core/compliance/privacy/interface/queries/require-party-unreferenced-by-privacy-records"
import { RequirePartyUnreferencedByShareholders } from "@open-base/core/governance/shareholder/interface/queries/require-party-unreferenced-by-shareholders"

/**
 * 社外の組織の主体。在籍と権限をSystemとCompanyで確かめる。組織の参照の権限を、変更とメモの読み書きの前提にし、
 * メモの書き込みにはメモを読む権限も求める。組織図の既定の日は会社の時間帯の今日にする。組織を消すときは、所属、連絡先、
 * 取引先、問い合わせ、個人情報の第三者提供、株主名簿の公開の文で、部署を消すときは所属と連絡先の公開の文で、どの版も
 * それを指していないことを削除と同じバッチで確かめる。
 */
export class OrganizationReferences {
  constructor(
    private readonly c: Context<HonoEnv>,
    actor: EmployedActor,
  ) {
    this.today = c.var.businessDateOf(actor.now.toISOString())
  }
  readonly today: ReturnType<HonoEnv["Variables"]["businessDateOf"]>
  get deletion(): OrganizationDeletionReferences<D1PreparedStatement> {
    return {
      unreferenced: (id) => {
        const organization = { type: "organization", id } as const
        return [
          new RequirePartyUnreferencedByAffiliations(this.c).execute(organization),
          new RequireOwnerUnreferencedByContacts(this.c).execute(organization),
          new RequireSubjectUnreferencedByCounterparties(this.c).execute(organization),
          new RequireExternalUnreferencedByInquiries(this.c).execute(organization),
          new RequirePartyUnreferencedByPrivacyRecords(this.c).execute(organization),
          new RequirePartyUnreferencedByShareholders(this.c).execute(organization),
        ]
      },
    }
  }
  get departmentDeletion(): DepartmentDeletionReferences<D1PreparedStatement> {
    return {
      unreferenced: (id) => {
        const department = { type: "department", id } as const
        return [
          new RequirePartyUnreferencedByAffiliations(this.c).execute(department),
          new RequireOwnerUnreferencedByContacts(this.c).execute(department),
        ]
      },
    }
  }
}

/** 業務の失敗を応答の状態に写す。見つからない対象は404、それ以外は409にする。 */
export function organizationFailure(result: string): never {
  throw new HTTPException(result.endsWith("_not_found") ? 404 : 409, { message: result })
}
