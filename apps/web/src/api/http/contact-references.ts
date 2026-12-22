import type { Context } from "@open-base/core/lib/database/execution-context"
import { HTTPException } from "hono/http-exception"
import type { ContactChecks } from "@open-base/core/external/contact/application/record-contact"
import type { ContactOwner } from "@open-base/core/external/contact/domain/values/contact-change.value"
import { IsKnownPerson } from "@open-base/core/external/person/interface/queries/read-known-person"
import { RequireKnownPerson } from "@open-base/core/external/person/interface/queries/require-known-person"
import { IsKnownOrganization } from "@open-base/core/external/organization/interface/queries/read-known-organization"
import { RequireKnownOrganization } from "@open-base/core/external/organization/interface/queries/require-known-organization"
import { ReadDepartmentPeriods } from "@open-base/core/external/organization/interface/queries/read-department-periods"
import { RequireKnownDepartment } from "@open-base/core/external/organization/interface/queries/require-known-department"
import { IsKnownAffiliation } from "@open-base/core/external/affiliation/interface/queries/read-known-affiliation"
import type { ContactDeletionReferences } from "@open-base/core/external/contact/application/delete-contact"
import { RequireContactUnreferenced } from "@open-base/core/accounting/invoice/interface/queries/require-contact-unreferenced"
import { RequireExternalUnreferencedByInquiries } from "@open-base/core/support/inquiry/interface/queries/require-external-unreferenced-by-inquiries"
import { RequireKnownAffiliation } from "@open-base/core/external/affiliation/interface/queries/require-known-affiliation"

/**
 * 連絡先の主体。在籍と権限をSystemとCompanyで確かめる。連絡先の持ち主は人物、所属、組織、部署なので、連絡先の参照の
 * 権限に加えて、人物、組織、所属の参照の権限を求める。持ち主は各所有者の公開操作で読み、同じ条件の文を保存と同じ
 * バッチに並べる。連絡先を消すときは、請求書と問い合わせの公開の文で、どの版もその連絡先を指していないことを削除と同じ
 * バッチで確かめる。
 */
export class ContactReferences {
  constructor(private readonly c: Context) {}
  get owners(): ContactChecks<D1PreparedStatement> {
    return {
      isKnownOwner: async (owner: ContactOwner) => {
        switch (owner.type) {
          case "person":
            return new IsKnownPerson(this.c).execute(owner.person_id)
          case "affiliation":
            return new IsKnownAffiliation(this.c).execute(owner.affiliation_id)
          case "organization":
            return new IsKnownOrganization(this.c).execute(owner.organization_id)
          case "department":
            return (
              (await new ReadDepartmentPeriods(this.c).execute(
                owner.organization_id,
                owner.department_id,
              )) !== null
            )
        }
      },
      requireKnownOwner: (owner: ContactOwner) => {
        switch (owner.type) {
          case "person":
            return new RequireKnownPerson(this.c).execute(owner.person_id)
          case "affiliation":
            return new RequireKnownAffiliation(this.c).execute(owner.affiliation_id)
          case "organization":
            return new RequireKnownOrganization(this.c).execute(owner.organization_id)
          case "department":
            return new RequireKnownDepartment(this.c).execute(
              owner.organization_id,
              owner.department_id,
            )
        }
      },
    }
  }
  get deletion(): ContactDeletionReferences<D1PreparedStatement> {
    return {
      unreferenced: (id) => [
        new RequireContactUnreferenced(this.c).execute(id),
        new RequireExternalUnreferencedByInquiries(this.c).execute({
          type: "contact",
          id,
        }),
      ],
    }
  }
}

/** 業務の失敗を応答の状態に写す。見つからない対象は404、それ以外は409にする。 */
export function contactFailure(result: string): never {
  throw new HTTPException(result.endsWith("_not_found") ? 404 : 409, { message: result })
}
