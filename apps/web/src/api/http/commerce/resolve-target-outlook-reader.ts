import type { EmployeeId } from "@open-base/core/company/kernel/domain/values/employee-id.value"
import { ReadOrganizationUnits } from "@open-base/core/company/organization/interface/queries/read-organization-units"
import { UnavailableError } from "@open-base/core/lib/errors"
import type { Context } from "hono"
import type { HonoEnv } from "@/bindings"
import { requireReadableFeature } from "@/api/http/features/require-readable-feature"

type Actor = Readonly<{
  now: Date
  employeeId: EmployeeId
  permissionKeys: ReadonlySet<string>
}>

/** 見通しを読む人と、読む時刻、会社の日付、その日の組織の木。商談を読む権限が無ければ断る。 */
export async function resolveTargetOutlookReader(c: Context<HonoEnv>, actor: Actor) {
  requireReadableFeature(c, actor, {
    key: "opportunity",
    message: "opportunity_reference_forbidden",
  })
  const asOf = actor.now.toISOString()
  const asOfDate = c.var.businessDateOf(asOf)
  const organization = await new ReadOrganizationUnits(c).readSnapshot()

  if (organization instanceof Error) {
    throw new UnavailableError("organization_unavailable", "organization_unavailable", {
      cause: organization,
    })
  }

  return {
    employeeId: actor.employeeId,
    asOf,
    asOfDate,
    organizationUnits: organization.activeOn(asOfDate).map((unit) => ({
      id: unit.organizationUnitId,
      parentId: unit.parentOrganizationUnitId,
    })),
  }
}
