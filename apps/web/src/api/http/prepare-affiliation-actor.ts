import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { prepareEmployedActor } from "@/api/http/prepare-employed-actor"
import { resolveCompanyBusinessDate } from "@open-base/core/company/workforce/domain/definitions/resolve-company-business-date.definition"
import type { AffiliationPreparation } from "@open-base/core/external/affiliation/application/save-affiliation"
import { isKnownPerson } from "@open-base/core/external/person/interface/queries/read-known-person"
import { requireKnownPerson } from "@open-base/core/external/person/interface/queries/require-known-person"
import { isKnownOrganization } from "@open-base/core/external/organization/interface/queries/read-known-organization"
import { requireKnownOrganization } from "@open-base/core/external/organization/interface/queries/require-known-organization"
import { readDepartmentPeriods } from "@open-base/core/external/organization/interface/queries/read-department-periods"
import type { AffiliationDeletionPreparation } from "@open-base/core/external/affiliation/application/delete-affiliation"
import { requireOwnerUnreferenced } from "@open-base/core/external/contact/interface/queries/require-owner-unreferenced"
import { requireDepartmentRevision } from "@open-base/core/external/organization/interface/queries/require-department-revision"

export type AffiliationPermission =
  | "affiliation:read"
  | "affiliation:write"
  | "affiliation:note:read"
  | "affiliation:note:write"

/**
 * 所属の主体。在籍と権限をSystemとCompanyで確かめる。所属は人物と組織を指すので、所属の参照の権限に加えて人物と
 * 組織の参照の権限を求め、個人情報のメモの書き込みにはメモを読む権限も求める。人物と組織と部署は各所有者の公開操作で
 * 読み、同じ条件の文を保存と同じバッチに並べる。人物と組織の機能が無効なら、前提の機能の検査で所属の機能も無効になる。
 * 所属を消すときは、連絡先の公開の文で、どの版もその所属を持ち主にしていないことを削除と同じバッチで確かめる。
 */
export async function prepareAffiliationActor(
  c: Context<HonoEnv>,
  permission: AffiliationPermission,
) {
  const actor = await prepareEmployedActor(c, permission)
  const has = (key: string) => actor.permissionKeys.has(key)
  if (
    !has("affiliation:read") ||
    !has("person:read") ||
    !has("organization:read") ||
    (permission === "affiliation:note:write" && !has("affiliation:note:read"))
  )
    throw new HTTPException(403, { message: "permission_required" })
  const today = resolveCompanyBusinessDate({
    timeZone: c.env.COMPANY_TIME_ZONE,
    now: actor.now.toISOString(),
  })
  if (today instanceof Error)
    throw new HTTPException(503, { message: "company_time_zone_unavailable" })
  const references: AffiliationPreparation = {
    isKnownPerson: (id) => isKnownPerson(actor, id),
    isKnownOrganization: (id) => isKnownOrganization(actor, id),
    readDepartmentPeriods: (organizationId, departmentId) =>
      readDepartmentPeriods(actor, organizationId, departmentId),
    requireKnownPerson: (id) => requireKnownPerson(actor.db, id),
    requireKnownOrganization: (id) => requireKnownOrganization(actor.db, id),
    requireDepartmentRevision: (organizationId, departmentId, revision) =>
      requireDepartmentRevision(actor.db, organizationId, departmentId, revision),
  }
  const deletion: AffiliationDeletionPreparation = {
    unreferenced: (id) => [requireOwnerUnreferenced(actor.db, { type: "affiliation", id })],
  }
  return { ...actor, today, references, deletion }
}

/** 業務の失敗を応答の状態に写す。見つからない対象は404、それ以外は409にする。 */
export function affiliationFailure(result: string): never {
  throw new HTTPException(result.endsWith("_not_found") ? 404 : 409, { message: result })
}
