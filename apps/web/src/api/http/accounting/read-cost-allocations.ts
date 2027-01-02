import { CalendarDateValue } from "@open-base/core/company/kernel/domain/values/calendar-date.value"
import { ReadOrganizationUnits } from "@open-base/core/company/organization/interface/queries/read-organization-units"
import { UnavailableError } from "@open-base/core/lib/errors"
import type { Context as ExecutionContext } from "@open-base/core/lib/database/execution-context"
import { AreKnownProjects } from "@open-base/core/delivery/project/interface/queries/are-known-projects"
import type { Context } from "hono"
import type { HonoEnv } from "@/bindings"
import { isFeatureReadable } from "@/api/http/features/is-feature-readable"

type Props = Readonly<{
  lines: readonly Readonly<{
    project_id?: string | undefined
    organization_id?: string | undefined
  }>[]
  /** 部門が有効かを確かめる日。 */
  on: string
}>

/**
 * 明細が指す案件を本人が全て読めるか、指す部門がどれもその日に有効か。案件を読む権限が無ければ、指した案件を読めないものと
 * する。指していなければ真。
 */
export async function readCostAllocations(
  c: Context<HonoEnv>,
  context: ExecutionContext,
  actor: Readonly<{ permissionKeys: ReadonlySet<string> }>,
  props: Props,
) {
  const projectIds = [...new Set(props.lines.flatMap((line) => line.project_id ?? []))]
  const organizationIds = [...new Set(props.lines.flatMap((line) => line.organization_id ?? []))]
  const units =
    organizationIds.length === 0 ? null : await new ReadOrganizationUnits(context).readSnapshot()
  if (units instanceof Error) {
    throw new UnavailableError("organization_unavailable", undefined, { cause: units })
  }
  const date = CalendarDateValue.restore(props.on)

  return {
    areProjectsKnown:
      projectIds.length === 0 ||
      (isFeatureReadable(c, actor, "project") &&
        (await new AreKnownProjects(context).execute({ ids: projectIds }))),
    areOrganizationsActive: organizationIds.every(
      (id) => units !== null && units.findActiveOn(id, date) !== undefined,
    ),
  }
}
