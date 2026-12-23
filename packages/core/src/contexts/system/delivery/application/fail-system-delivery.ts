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
  leaseToken: string
  errorCode: string
  retryAt: Date
  accountId: AccountId
  now: Date
}>

/** 取得中のjob・outboxの失敗を記録する。 */
export class FailSystemDelivery {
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

    const leaseTokenHash = await new SystemPrincipalSecretService().hashRawSecret(props.leaseToken)

    if (leaseTokenHash instanceof Error) {
      return leaseTokenHash
    }

    const next = current.fail(
      props.accountId,
      leaseTokenHash,
      props.errorCode,
      props.now,
      props.retryAt,
    )

    if (next instanceof Error) {
      return new ConflictError("System delivery cannot change", "system_delivery_conflict", {
        cause: next,
      })
    }

    const event = createSystemDeliveryAuditEvent({
      id: this.c.var.uuid(),
      action: "fail",
      current,
      next,
      accountId: props.accountId,
      reasonCode: props.errorCode,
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

    return Object.freeze({ delivery: next, leaseToken: null })
  }
}
