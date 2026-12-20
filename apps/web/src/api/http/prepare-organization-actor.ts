import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { prepareEmployedActor } from "@/api/http/prepare-employed-actor"
import type { OrganizationDeletionPreparation } from "@open-base/core/external/organization/application/delete-organization"
import type { DepartmentDeletionPreparation } from "@open-base/core/external/organization/application/delete-organization-department"
import { requirePartyUnreferenced as requireUnreferencedByAffiliations } from "@open-base/core/external/affiliation/interface/queries/require-party-unreferenced"
import { requireOwnerUnreferenced as requireUnreferencedByContacts } from "@open-base/core/external/contact/interface/queries/require-owner-unreferenced"
import { requireSubjectUnreferenced as requireUnreferencedByCounterparties } from "@open-base/core/external/counterparty/interface/queries/require-subject-unreferenced"
import { requireExternalUnreferenced as requireUnreferencedByInquiries } from "@open-base/core/support/inquiry/interface/queries/require-external-unreferenced"
import { requirePartyUnreferenced as requireUnreferencedByPrivacy } from "@open-base/core/compliance/privacy/interface/queries/require-party-unreferenced"
import { requirePartyUnreferenced as requireUnreferencedByShareholders } from "@open-base/core/governance/shareholder/interface/queries/require-party-unreferenced"
import { resolveCompanyBusinessDate } from "@open-base/core/company/workforce/domain/definitions/resolve-company-business-date.definition"

export type OrganizationPermission =
  | "organization:read"
  | "organization:write"
  | "organization:note:read"
  | "organization:note:write"

/**
 * 社外の組織の主体。在籍と権限をSystemとCompanyで確かめる。組織の参照の権限を、変更とメモの読み書きの前提にし、
 * メモの書き込みにはメモを読む権限も求める。組織図の既定の日は会社の時間帯の今日にする。組織を消すときは、所属、連絡先、
 * 取引先、問い合わせ、個人情報の第三者提供、株主名簿の公開の文で、部署を消すときは所属と連絡先の公開の文で、どの版も
 * それを指していないことを削除と同じバッチで確かめる。
 */
export async function prepareOrganizationActor(
  c: Context<HonoEnv>,
  permission: OrganizationPermission,
) {
  const actor = await prepareEmployedActor(c, permission)
  const has = (key: string) => actor.permissionKeys.has(key)
  if (
    !has("organization:read") ||
    (permission === "organization:note:write" && !has("organization:note:read"))
  )
    throw new HTTPException(403, { message: "permission_required" })
  const today = resolveCompanyBusinessDate({
    timeZone: c.env.COMPANY_TIME_ZONE,
    now: actor.now.toISOString(),
  })
  if (today instanceof Error)
    throw new HTTPException(503, { message: "company_time_zone_unavailable" })
  const deletion: OrganizationDeletionPreparation = {
    unreferenced: (id) => {
      const organization = { type: "organization", id } as const
      return [
        requireUnreferencedByAffiliations(actor.db, organization),
        requireUnreferencedByContacts(actor.db, organization),
        requireUnreferencedByCounterparties(actor.db, organization),
        requireUnreferencedByInquiries(actor.db, organization),
        requireUnreferencedByPrivacy(actor.db, organization),
        requireUnreferencedByShareholders(actor.db, organization),
      ]
    },
  }
  const departmentDeletion: DepartmentDeletionPreparation = {
    unreferenced: (id) => {
      const department = { type: "department", id } as const
      return [
        requireUnreferencedByAffiliations(actor.db, department),
        requireUnreferencedByContacts(actor.db, department),
      ]
    },
  }
  return { ...actor, today, deletion, departmentDeletion }
}

/** 業務の失敗を応答の状態に写す。見つからない対象は404、それ以外は409にする。 */
export function organizationFailure(result: string): never {
  throw new HTTPException(result.endsWith("_not_found") ? 404 : 409, { message: result })
}
