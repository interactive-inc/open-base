import { z } from "zod"
import {
  clientProjectCommandSchema,
  type ClientProjectCommand,
} from "@/contexts/operations/projects/domain/client-project-command"
import { ClientProjectError } from "@/contexts/operations/projects/domain/errors"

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
export class ClientProjectEntity {
  private constructor(
    readonly command: ClientProjectCommand,
    readonly provenance: Sources | null,
  ) {}
  static restore(value: unknown) {
    if (!value || typeof value !== "object" || Array.isArray(value))
      throw new ClientProjectError(503, "invalid_project_snapshot")
    const { reference_sources, ...fields } = value as Record<string, unknown>
    const command = clientProjectCommandSchema.parse(fields)
    const provenance =
      command.kind === "effort"
        ? null
        : reference_sources === undefined
          ? {
              customer: { kind: "local" as const },
              offering: command.offering_id ? { kind: "local" as const } : null,
            }
          : sources.parse(reference_sources)
    if (
      command.kind === "project" &&
      Boolean(command.offering_id) !== Boolean(provenance?.offering)
    )
      throw new ClientProjectError(503, "invalid_project_snapshot")
    return new ClientProjectEntity(command, provenance)
  }
  static change(
    previous: ClientProjectEntity | null,
    command: ClientProjectCommand,
    resolved: { customer?: ReferenceSource; offering?: ReferenceSource },
  ) {
    const prior = previous?.command
    if (
      prior
        ? prior.id !== command.id ||
          prior.kind !== command.kind ||
          prior.expected_revision + 1 !== command.expected_revision
        : command.expected_revision !== 0
    )
      throw new ClientProjectError(409, "client_project_write_conflict")
    if (command.kind === "effort") {
      if (prior?.kind === "effort" && prior.project_id !== command.project_id)
        throw new ClientProjectError(409, "client_project_write_conflict")
      return new ClientProjectEntity(command, null)
    }
    const before = prior?.kind === "project" ? prior : null
    if (
      before &&
      (JSON.stringify(before.allocation) !== JSON.stringify(command.allocation) ||
        (before.allocation &&
          (before.customer_id !== command.customer_id ||
            before.offering_id !== command.offering_id ||
            before.status === "cancelled" ||
            before.status === "completed")))
    )
      throw new ClientProjectError(409, "project_allocation_fixed")
    if (
      command.allocation &&
      !before &&
      command.status !== "planned" &&
      command.status !== "active"
    )
      throw new ClientProjectError(409, "invalid_project_allocation")
    const customer =
      before?.customer_id === command.customer_id
        ? previous?.provenance?.customer
        : resolved.customer
    const offering = !command.offering_id
      ? null
      : before?.offering_id === command.offering_id
        ? previous?.provenance?.offering
        : resolved.offering
    if (!customer || (command.offering_id && !offering))
      throw new ClientProjectError(409, "client_project_reference_unavailable")
    if (command.allocation && (customer.kind !== "local" || offering?.kind !== "local"))
      throw new ClientProjectError(409, "project_allocation_local_only")
    return new ClientProjectEntity(command, { customer, offering: offering ?? null })
  }
  snapshot() {
    return this.provenance ? { ...this.command, reference_sources: this.provenance } : this.command
  }
}
