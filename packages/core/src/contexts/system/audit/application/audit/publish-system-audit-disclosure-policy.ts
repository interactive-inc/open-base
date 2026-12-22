import type { SystemAuditDisclosurePolicyRepository } from "@open-base/core/system/audit/infrastructure/repositories/audit/system-audit-disclosure-policy.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { omitKeys } from "@open-base/core/lib/utils"
import { SystemAuditDisclosurePolicyEntity } from "@open-base/core/system/audit/domain/entities/system-audit-disclosure-policy.entity"
import { SystemAuditDisclosureError } from "@open-base/core/system/audit/domain/errors"

type Deps = Readonly<{
  systemAuditDisclosurePolicyRepository: SystemAuditDisclosurePolicyRepository
  authorization: Parameters<SystemAuditDisclosurePolicyRepository["withAuthorization"]>[0]
}>

type Props = Readonly<{
  scope: string
  commandId: string
  expectedRevision: number
  enabled: boolean
  allowedFields: readonly string[]
  allowedTargetTypes: readonly string[] | null
  allowedPurposes: readonly string[] | null
  expiresAt: string | null
  reason: string
  actorAccountId: string

  now: Date
}>

/** 開示条件を期待版と再送キーに結び付けて公開する。 */
export class PublishSystemAuditDisclosurePolicy {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const command = SystemAuditDisclosurePolicyEntity.preparePublication(
      omitKeys(props, ["now"]),
      props.now,
    )

    if (command instanceof Error) {
      return command
    }

    const existing = await this.deps.systemAuditDisclosurePolicyRepository.findCommand(
      this.deps.authorization,
      command.commandId,
    )

    if (existing instanceof Error) {
      return existing
    }

    if (existing !== null) {
      return existing.matches(command)
        ? { policy: existing, replayed: true }
        : new SystemAuditDisclosureError("conflict")
    }

    const before = await this.deps.systemAuditDisclosurePolicyRepository.findCurrent(
      this.deps.authorization,
      command.scope,
    )

    if (before instanceof Error) {
      return before
    }

    if ((before?.revision ?? 0) !== command.expectedRevision) {
      const raced = await this.deps.systemAuditDisclosurePolicyRepository.findCommand(
        this.deps.authorization,
        command.commandId,
      )

      if (raced instanceof Error) {
        return raced
      }

      return raced !== null && raced.matches(command)
        ? { policy: raced, replayed: true }
        : new SystemAuditDisclosureError("conflict")
    }

    const expectedRevision = command.expectedRevision
    const policyFields = omitKeys(command, ["expectedRevision"])

    const policy = SystemAuditDisclosurePolicyEntity.create({
      ...policyFields,
      revision: expectedRevision + 1,
      recordedAt: props.now.toISOString(),
      auditEventId: this.c.var.uuid(),
    })

    if (policy instanceof Error) {
      return policy
    }

    const result = await this.deps.systemAuditDisclosurePolicyRepository.append(
      this.deps.authorization,
      policy,
      before,
    )

    if (result === undefined) {
      return { policy, replayed: false }
    }

    if (result.kind !== "conflict") {
      return result
    }

    const raced = await this.deps.systemAuditDisclosurePolicyRepository.findCommand(
      this.deps.authorization,
      command.commandId,
    )

    if (raced instanceof Error) {
      return raced
    }

    return raced !== null && raced.matches(command) ? { policy: raced, replayed: true } : result
  }
}
