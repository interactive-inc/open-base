import { type ApplicationError, ConflictError, UnavailableError } from "@open-base/core/lib/errors"
import { omitKeys, sameJson } from "@open-base/core/lib/utils"
import { z } from "zod"
import { ClientProjectChangeValue } from "@open-base/core/work/project/domain/values/client-project-change.value"

const source = z.discriminatedUnion("kind", [
  z.strictObject({ kind: z.literal("local") }),
  z.strictObject({
    kind: z.literal("external"),
    connector_id: z.uuid(),
    connector_revision: z.number().int().positive(),
    record_revision: z.number().int().positive(),
  }),
])
export type ReferenceSource = z.infer<typeof source>
const sources = z.strictObject({ customer: source, offering: source.nullable() })
type Sources = z.infer<typeof sources>
type References = Readonly<{
  customerId: string | null
  offeringId: string | null
  objective: Readonly<{ id: string; revision: number }> | null
  allocation: Readonly<{ order_id: string; line_number: number; quantity: number }> | null
}>
type ClientProjectAllocation =
  | { order_id: string; line_number: number; quantity: number }
  | undefined
type ClientProjectObjective = { id: string; revision: number } | undefined

/** 参照先を指す項目。工数は案件のほかを指さない。 */
type Referring =
  | Readonly<{ kind: "effort" }>
  | Readonly<{
      kind: "project"
      customer_id: string
      offering_id: string | null
      objective?: ClientProjectObjective
      allocation?: ClientProjectAllocation
    }>

type Props = Readonly<{
  kind: "project" | "effort"
  name: string | undefined
  customerId: string | undefined
  offeringId: string | null | undefined
  ownerEmployeeId: string | undefined
  description: string | undefined
  status: "active" | "completed" | "cancelled" | "planned" | "void" | "recorded"
  startsOn: string | null | undefined
  dueOn: string | null | undefined
  plannedMinutes: number | null | undefined
  remainingMinutes: number | null | undefined
  id: string
  baseRevision: number
  allocation: ClientProjectAllocation
  objective: ClientProjectObjective
  reason: string | undefined
  projectId: string | undefined
  workedOn: string | undefined
  minutes: number | undefined
  provenance: Sources | null
  orderedQuantity: number | null
}>

export class ClientProjectEntity {
  readonly kind
  readonly name
  readonly customerId
  readonly offeringId
  readonly ownerEmployeeId
  readonly description
  readonly status
  readonly startsOn
  readonly dueOn
  readonly plannedMinutes
  readonly remainingMinutes
  readonly id
  readonly baseRevision
  readonly allocation
  readonly objective
  readonly reason
  readonly projectId
  readonly workedOn
  readonly minutes
  readonly provenance
  /** 新しく割り当てる受注の明細の数量。保存と同時に割当の合計の上限を確かめるために持ち、版には残さない。 */
  readonly orderedQuantity

  static readonly noReferences: References = Object.freeze({
    customerId: null,
    offeringId: null,
    objective: null,
    allocation: null,
  })

  private constructor(props: Props) {
    this.kind = props.kind
    this.name = props.name
    this.customerId = props.customerId
    this.offeringId = props.offeringId
    this.ownerEmployeeId = props.ownerEmployeeId
    this.description = props.description
    this.status = props.status
    this.startsOn = props.startsOn
    this.dueOn = props.dueOn
    this.plannedMinutes = props.plannedMinutes
    this.remainingMinutes = props.remainingMinutes
    this.id = props.id
    this.baseRevision = props.baseRevision
    this.allocation = props.allocation
    this.objective = props.objective
    this.reason = props.reason
    this.projectId = props.projectId
    this.workedOn = props.workedOn
    this.minutes = props.minutes
    this.provenance = props.provenance
    this.orderedQuantity = props.orderedQuantity
    Object.freeze(this)
  }
  static restore(value: unknown): ClientProjectEntity | UnavailableError {
    if (!value || typeof value !== "object" || Array.isArray(value)) {
      return new UnavailableError("invalid_project_snapshot")
    }

    const source = value as Record<string, unknown>
    const reference_sources = source.reference_sources
    const fields = omitKeys(source, ["reference_sources"])
    const command = ClientProjectChangeValue.parse(fields)

    const provenance =
      command.action.kind === "effort"
        ? null
        : reference_sources === undefined
          ? {
              customer: { kind: "local" as const },
              offering: command.action.offering_id ? { kind: "local" as const } : null,
            }
          : sources.parse(reference_sources)

    return ClientProjectEntity.fromVersion(command, provenance, null)
  }

  /** 前の版から新しく指す参照。変えていない参照は、参照先が後で止まっていても確かめ直さない。 */
  static addedReferences(previous: ClientProjectEntity | null, command: Referring): References {
    if (command.kind === "effort") {
      return ClientProjectEntity.noReferences
    }

    const before = previous?.kind === "project" ? previous : null

    return {
      customerId: before?.customerId === command.customer_id ? null : command.customer_id,
      offeringId: before?.offeringId === command.offering_id ? null : command.offering_id,
      objective: sameJson(before?.objective, command.objective)
        ? null
        : (command.objective ?? null),
      allocation: previous ? null : (command.allocation ?? null),
    }
  }

  private static fromVersion(
    command: ClientProjectChangeValue,
    provenance: Sources | null,
    orderedQuantity: number | null,
  ): ClientProjectEntity | UnavailableError {
    if (
      command.action.kind === "project" &&
      Boolean(command.action.offering_id) !== Boolean(provenance?.offering)
    ) {
      return new UnavailableError("invalid_project_snapshot")
    }

    return new ClientProjectEntity({
      kind: command.action.kind,
      name: "name" in command.action ? command.action.name : undefined,
      customerId: "customer_id" in command.action ? command.action.customer_id : undefined,
      offeringId: "offering_id" in command.action ? command.action.offering_id : undefined,
      ownerEmployeeId:
        "owner_employee_id" in command.action ? command.action.owner_employee_id : undefined,
      description: "description" in command.action ? command.action.description : undefined,
      status: command.action.status,
      startsOn: "starts_on" in command.action ? command.action.starts_on : undefined,
      dueOn: "due_on" in command.action ? command.action.due_on : undefined,
      plannedMinutes:
        "planned_minutes" in command.action ? command.action.planned_minutes : undefined,
      remainingMinutes:
        "remaining_minutes" in command.action ? command.action.remaining_minutes : undefined,
      id: command.id,
      baseRevision: command.expected_revision,
      allocation: "allocation" in command.action ? command.action.allocation : undefined,
      objective: "objective" in command.action ? command.action.objective : undefined,
      reason: command.reason,
      projectId: "project_id" in command.action ? command.action.project_id : undefined,
      workedOn: "worked_on" in command.action ? command.action.worked_on : undefined,
      minutes: "minutes" in command.action ? command.action.minutes : undefined,
      provenance,
      orderedQuantity,
    })
  }
  static change(
    previous: ClientProjectEntity | null,
    command: ClientProjectChangeValue,
    resolved: Readonly<{
      customer: ReferenceSource
      offering: ReferenceSource
      orderedQuantity: number | null
    }>,
  ): ClientProjectEntity | ApplicationError {
    const prior = previous

    if (!command.follows(prior)) {
      return new ConflictError("client_project_write_conflict")
    }

    if (command.action.kind === "effort") {
      if (prior?.kind === "effort" && prior.projectId !== command.action.project_id) {
        return new ConflictError("client_project_write_conflict")
      }

      return ClientProjectEntity.fromVersion(command, null, null)
    }

    const before = prior?.kind === "project" ? prior : null

    if (
      before &&
      (JSON.stringify(before.allocation) !== JSON.stringify(command.action.allocation) ||
        (before.allocation &&
          (before.customerId !== command.action.customer_id ||
            before.offeringId !== command.action.offering_id ||
            before.status === "cancelled" ||
            before.status === "completed")))
    ) {
      return new ConflictError("project_allocation_fixed")
    }

    if (
      command.action.allocation &&
      !before &&
      command.action.status !== "planned" &&
      command.action.status !== "active"
    ) {
      return new ConflictError("invalid_project_allocation")
    }

    const customer =
      before?.customerId === command.action.customer_id
        ? previous?.provenance?.customer
        : resolved.customer

    const offering = !command.action.offering_id
      ? null
      : before?.offeringId === command.action.offering_id
        ? previous?.provenance?.offering
        : resolved.offering

    if (!customer || (command.action.offering_id && !offering)) {
      return new ConflictError("client_project_reference_unavailable")
    }

    if (command.action.allocation && (customer.kind !== "local" || offering?.kind !== "local")) {
      return new ConflictError("project_allocation_local_only")
    }

    return ClientProjectEntity.fromVersion(
      command,
      { customer, offering: offering ?? null },
      resolved.orderedQuantity,
    )
  }
}
