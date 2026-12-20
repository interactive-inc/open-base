import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { prepareEmployedActor } from "@/api/http/prepare-employed-actor"
import type { ContactPreparation } from "@open-base/core/external/contact/application/save-contact"
import type { ContactOwner } from "@open-base/core/external/contact/domain/contact-command"
import { isKnownPerson } from "@open-base/core/external/person/interface/queries/read-known-person"
import { requireKnownPerson } from "@open-base/core/external/person/interface/queries/require-known-person"
import { isKnownOrganization } from "@open-base/core/external/organization/interface/queries/read-known-organization"
import { requireKnownOrganization } from "@open-base/core/external/organization/interface/queries/require-known-organization"
import { readDepartmentPeriods } from "@open-base/core/external/organization/interface/queries/read-department-periods"
import { requireKnownDepartment } from "@open-base/core/external/organization/interface/queries/require-known-department"
import { isKnownAffiliation } from "@open-base/core/external/affiliation/interface/queries/read-known-affiliation"
import { requireKnownAffiliation } from "@open-base/core/external/affiliation/interface/queries/require-known-affiliation"

/**
 * 連絡先の主体。在籍と権限をSystemとCompanyで確かめる。連絡先の持ち主は人物、所属、組織、部署なので、連絡先の参照の
 * 権限に加えて、人物、組織、所属の参照の権限を求める。持ち主は各所有者の公開操作で読み、同じ条件の文を保存と同じ
 * バッチに並べる。
 */
export async function prepareContactActor(
  c: Context<HonoEnv>,
  permission: "contact:read" | "contact:write",
) {
  const actor = await prepareEmployedActor(c, permission)
  if (
    !["contact:read", "person:read", "organization:read", "affiliation:read"].every((key) =>
      actor.permissionKeys.has(key),
    )
  )
    throw new HTTPException(403, { message: "permission_required" })
  const owners: ContactPreparation = {
    isKnownOwner: async (owner: ContactOwner) => {
      switch (owner.type) {
        case "person":
          return isKnownPerson(actor, owner.person_id)
        case "affiliation":
          return isKnownAffiliation(actor, owner.affiliation_id)
        case "organization":
          return isKnownOrganization(actor, owner.organization_id)
        case "department":
          return (
            (await readDepartmentPeriods(actor, owner.organization_id, owner.department_id)) !==
            null
          )
      }
    },
    requireKnownOwner: (owner: ContactOwner) => {
      switch (owner.type) {
        case "person":
          return requireKnownPerson(actor.db, owner.person_id)
        case "affiliation":
          return requireKnownAffiliation(actor.db, owner.affiliation_id)
        case "organization":
          return requireKnownOrganization(actor.db, owner.organization_id)
        case "department":
          return requireKnownDepartment(actor.db, owner.organization_id, owner.department_id)
      }
    },
  }
  return { ...actor, owners }
}

/** 業務の失敗を応答の状態に写す。見つからない対象は404、それ以外は409にする。 */
export function contactFailure(result: string): never {
  throw new HTTPException(result.endsWith("_not_found") ? 404 : 409, { message: result })
}
