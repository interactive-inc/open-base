import { withRevisionAccess } from "@open-base/core/lib/database/execution-context"
import type { EmployedActor } from "@open-base/core/company/organization/interface/queries/employed-actor-authorization"
import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import type { AffiliationChecks } from "@open-base/core/external/affiliation/application/record-affiliation"
import { IsKnownPerson } from "@open-base/core/external/person/interface/queries/read-known-person"
import { RequireKnownPerson } from "@open-base/core/external/person/interface/queries/require-known-person"
import { IsKnownOrganization } from "@open-base/core/external/organization/interface/queries/read-known-organization"
import { RequireKnownOrganization } from "@open-base/core/external/organization/interface/queries/require-known-organization"
import { ReadDepartmentPeriods } from "@open-base/core/external/organization/interface/queries/read-department-periods"
import type { AffiliationDeletionReferences } from "@open-base/core/external/affiliation/application/delete-affiliation"
import { RequireOwnerUnreferencedByContacts } from "@open-base/core/external/contact/interface/queries/require-owner-unreferenced-by-contacts"
import { RequireDepartmentRevision } from "@open-base/core/external/organization/interface/queries/require-department-revision"

/**
 * 所属の主体。在籍と権限をSystemとCompanyで確かめる。所属は人物と組織を指すので、所属の参照の権限に加えて人物と
 * 組織の参照の権限を求め、個人情報のメモの書き込みにはメモを読む権限も求める。人物と組織と部署は各所有者の公開操作で
 * 読み、同じ条件の文を保存と同じバッチに並べる。人物と組織の機能が無効なら、前提の機能の検査で所属の機能も無効になる。
 * 所属を消すときは、連絡先の公開の文で、どの版もその所属を持ち主にしていないことを削除と同じバッチで確かめる。
 */
export class AffiliationReferences {
  constructor(
    private readonly c: Context<HonoEnv>,
    private readonly actor: EmployedActor,
  ) {
    this.today = this.c.var.businessDateOf(actor.now.toISOString())
  }
  readonly today: ReturnType<HonoEnv["Variables"]["businessDateOf"]>
  get parties(): AffiliationChecks<D1PreparedStatement> {
    return {
      isKnownPerson: (id) => new IsKnownPerson(withRevisionAccess(this.c, this.actor)).execute(id),
      isKnownOrganization: (id) =>
        new IsKnownOrganization(withRevisionAccess(this.c, this.actor)).execute(id),
      readDepartmentPeriods: (organizationId, departmentId) =>
        new ReadDepartmentPeriods(withRevisionAccess(this.c, this.actor)).execute(
          organizationId,
          departmentId,
        ),
      requireKnownPerson: (id) => new RequireKnownPerson(this.c).execute(id),
      requireKnownOrganization: (id) => new RequireKnownOrganization(this.c).execute(id),
      requireDepartmentRevision: (organizationId, departmentId, revision) =>
        new RequireDepartmentRevision(this.c).execute(organizationId, departmentId, revision),
    }
  }
  get deletion(): AffiliationDeletionReferences<D1PreparedStatement> {
    return {
      unreferenced: (id) => [
        new RequireOwnerUnreferencedByContacts(this.c).execute({
          type: "affiliation",
          id,
        }),
      ],
    }
  }
}

/** 業務の失敗を応答の状態に写す。見つからない対象は404、それ以外は409にする。 */
export function affiliationFailure(result: string): never {
  throw new HTTPException(result.endsWith("_not_found") ? 404 : 409, { message: result })
}
