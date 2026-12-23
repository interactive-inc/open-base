import type { Context } from "@open-base/core/lib/database/execution-context"
import { ConflictError, ForbiddenError, NotFoundError } from "@open-base/core/lib/errors"
import type { SystemAuditWriter } from "@open-base/core/system/audit/interface/operations/system-audit-writer"
import type { SystemDeliveryRepository } from "@open-base/core/system/delivery/infrastructure/repositories/system-delivery.repository"
import { createSystemDeliveryAuditEvent } from "@open-base/core/system/delivery/lib/create-system-delivery-audit-event"
import type { AccountId } from "@open-base/core/system/identity/lib/account-id"
import { SystemPrincipalSecretService } from "@open-base/core/system/identity/lib/system-principal-secret-service"

type Deps = Readonly<{
  deliveryRepository: SystemDeliveryRepository
  auditWriter: SystemAuditWriter
}>

type Props = Readonly<{
  kind: "job" | "outbox"
  id: string
  leaseMilliseconds: number
  accountId: AccountId
  now: Date
}>

/** 待機中のjob・outboxを取得する。生のlease tokenはこの応答だけで返す。 */
export class ClaimSystemDelivery {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {}

  async execute(props: Props) {
    const current = await this.deps.deliveryRepository.find(props.kind, props.id)

    if (current instanceof Error) {
      return current
    }

    if (current === null) {
      return new NotFoundError("System delivery not found", "system_delivery_not_found")
    }

    if (current.handlerKey !== null) {
      return new ForbiddenError(
        "System delivery is run by its own handler",
        "system_delivery_handler_managed",
      )
    }

    const secrets = new SystemPrincipalSecretService()
    const leaseToken = secrets.generateRawSecret()

    if (leaseToken instanceof Error) {
      return leaseToken
    }

    const leaseTokenHash = await secrets.hashRawSecret(leaseToken)

    if (leaseTokenHash instanceof Error) {
      return leaseTokenHash
    }

    const next = current.claim(props.accountId, leaseTokenHash, props.now, props.leaseMilliseconds)

    if (next instanceof Error) {
      return new ConflictError("System delivery cannot change", "system_delivery_conflict", {
        cause: next,
      })
    }

    const event = createSystemDeliveryAuditEvent({
      id: this.c.var.uuid(),
      action: "claim",
      current,
      next,
      accountId: props.accountId,
      reasonCode: null,
      now: props.now,
    })

    if (event instanceof Error) {
      return event
    }

    const updated = await this.deps.deliveryRepository.update(
      current,
      next,
      this.deps.auditWriter.prepareAppend(event),
    )

    if (updated instanceof Error) {
      return updated
    }

    if (updated === "conflict") {
      return new ConflictError("System delivery changed", "system_delivery_conflict")
    }

    return Object.freeze({ delivery: next, leaseToken })
  }
}
