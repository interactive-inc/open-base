import type { Context } from "hono"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { requireReadableFeature } from "@/api/http/features/require-readable-feature"
import { AreKnownContracts } from "@open-base/core/commerce/contract/interface/queries/are-known-contracts"
import { AreKnownOpportunities } from "@open-base/core/commerce/opportunity/interface/queries/are-known-opportunities"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { CompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/queries/company-employee-directory"
import { AreKnownOrganizations } from "@open-base/core/external/organization/interface/queries/are-known-organizations"
import { AreKnownPeople } from "@open-base/core/external/person/interface/queries/are-known-people"

type Actor = Readonly<{ permissionKeys: ReadonlySet<string> }>

type Reference = Readonly<{
  type: "person" | "organization" | "opportunity" | "contract" | "employee"
  id: string
}>

const readers = {
  person: AreKnownPeople,
  organization: AreKnownOrganizations,
  opportunity: AreKnownOpportunities,
  contract: AreKnownContracts,
}

/**
 * 活動が指す記録が全てあるか。社員のほかは、その種類を読めない人には有無を答えずに断る。同席した社員は、退職した人でも
 * よい。件数によらず、種類ごとに一度だけ問い合わせる。
 */
export async function areActivityReferencesKnown(
  c: Context<HonoEnv>,
  actor: Actor,
  references: ReadonlyArray<Reference>,
) {
  const idsOf = (type: Reference["type"]) =>
    references.filter((reference) => reference.type === type).map((reference) => reference.id)

  const types = (["person", "organization", "opportunity", "contract"] as const).filter(
    (type) => idsOf(type).length > 0,
  )

  for (const type of types) {
    requireReadableFeature(c, actor, { key: type, message: `${type}_reference_forbidden` })
  }

  const known = await Promise.all(
    types.map((type) => new readers[type](c).execute({ ids: idsOf(type) })),
  )

  const employeeIds = idsOf("employee")

  const employees = await new CompanyEmployeeDirectory(c).findForEmployeeIds(
    employeeIds.map((id) => WorkforceIdValue.restore("employee", id)),
  )

  if (employees instanceof Error) {
    throw new HTTPException(503, { message: "employee_directory_unavailable" })
  }

  return !known.includes(false) && employees.length === new Set(employeeIds).size
}
