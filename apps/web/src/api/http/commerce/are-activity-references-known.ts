import type { Context } from "hono"
import type { Context as CoreContext } from "@open-base/core/lib/database/execution-context"
import { HTTPException } from "hono/http-exception"
import type { HonoEnv } from "@/bindings"
import { requireReadableFeature } from "@/api/http/features/require-readable-feature"
import { AreKnownContracts } from "@open-base/core/commerce/contract/interface/queries/are-known-contracts"
import { AreKnownOpportunities } from "@open-base/core/commerce/opportunity/interface/queries/are-known-opportunities"
import { WorkforceIdValue } from "@open-base/core/company/kernel/domain/values/workforce-id.value"
import { CompanyEmployeeDirectory } from "@open-base/core/company/workforce/interface/queries/company-employee-directory"
import { AreKnownOrganizations } from "@open-base/core/external/organization/interface/queries/are-known-organizations"
import { AreKnownPeople } from "@open-base/core/external/person/interface/queries/are-known-people"
import { AreKnownCampaigns } from "@open-base/core/marketing/campaign/interface/queries/are-known-campaigns"
import { AreKnownLeads } from "@open-base/core/marketing/lead/interface/queries/are-known-leads"

type Actor = Readonly<{ permissionKeys: ReadonlySet<string> }>

type Reference = Readonly<{
  type: "person" | "organization" | "lead" | "opportunity" | "contract" | "campaign" | "employee"
  id: string
}>

const readers = {
  person: AreKnownPeople,
  organization: AreKnownOrganizations,
  lead: AreKnownLeads,
  opportunity: AreKnownOpportunities,
  contract: AreKnownContracts,
  campaign: AreKnownCampaigns,
}

/**
 * 活動が指す記録が全てあるか。従業員のほかは、その種類を読めない人には有無を答えずに断る。同席した従業員は、退職した人でも
 * よい。件数によらず、種類ごとに一度だけ問い合わせる。
 */
export async function areActivityReferencesKnown(
  c: Context<HonoEnv>,
  actor: Actor,
  context: CoreContext,
  references: ReadonlyArray<Reference>,
) {
  const idsOf = (type: Reference["type"]) =>
    references.filter((reference) => reference.type === type).map((reference) => reference.id)

  const types = (
    ["person", "organization", "lead", "opportunity", "contract", "campaign"] as const
  ).filter((type) => idsOf(type).length > 0)

  for (const type of types) {
    requireReadableFeature(c, actor, { key: type, message: `${type}_reference_forbidden` })
  }

  const known = await Promise.all(
    types.map((type) => new readers[type](context).execute({ ids: idsOf(type) })),
  )

  const employeeIds = idsOf("employee")

  const employees = await new CompanyEmployeeDirectory(context).findForEmployeeIds(
    employeeIds.map((id) => WorkforceIdValue.restore("employee", id)),
  )

  if (employees instanceof Error) {
    throw new HTTPException(503, { message: "employee_directory_unavailable" })
  }

  return !known.includes(false) && employees.length === employeeIds.length
}
