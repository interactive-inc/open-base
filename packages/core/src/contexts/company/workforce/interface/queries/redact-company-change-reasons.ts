import type { Context } from "@open-base/core/lib/database/execution-context"
import { ReadCommandsBeyondEmployee } from "@open-base/core/company/revision/interface/queries/read-commands-beyond-employee"
import type { CompanyActorValue } from "@open-base/core/company/workforce/domain/values/company-actor.value"
import type { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"

type ResourceChange = Readonly<{
  organization_revision: number
  resource_type: ResourceRevisionValue["type"]
  resource_id: string
  revision: number
  command_id: string
  actor_account_id: string
  reason: string
  evidence_references: Array<{ context: string; kind: string; id: string; version: string }>
  corrects_revision: number | null
  state: "active" | "void"
  effective_from: string
  effective_to: string | null
  recorded_at: number
}>

type Props = Readonly<{
  organizationId: string
  actor: CompanyActorValue
  changes: ReadonlyArray<ResourceChange>
}>

/** 資源の閲覧範囲は保ち、人事を含む操作の理由文を労務閲覧・編集資格または本人に限定する。 */
export class RedactCompanyChangeReasons {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    if (
      props.changes.length === 0 ||
      props.actor.hasPermission("employee:attributes:read") ||
      props.actor.hasPermission("employee:write")
    ) {
      return props.changes
    }

    const restricted = await new ReadCommandsBeyondEmployee(this.c).execute({
      organizationId: props.organizationId,
      commandIds: props.changes.map((change) => change.command_id),
      employeeId: props.actor.employeeId,
    })

    return props.changes.map((change) => ({
      organization_revision: change.organization_revision,
      resource_type: change.resource_type,
      resource_id: change.resource_id,
      revision: change.revision,
      command_id: change.command_id,
      actor_account_id: change.actor_account_id,
      evidence_references: change.evidence_references,
      corrects_revision: change.corrects_revision,
      state: change.state,
      effective_from: change.effective_from,
      effective_to: change.effective_to,
      recorded_at: change.recorded_at,
      reason: restricted.has(change.command_id) ? null : change.reason,
    }))
  }
}
