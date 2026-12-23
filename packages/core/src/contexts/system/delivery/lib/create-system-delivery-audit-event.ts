import { UnexpectedError } from "@open-base/core/lib/errors"
import { StableSystemAuditJsonValue } from "@open-base/core/system/audit/domain/values/stable-system-audit-json.value"
import { createAuditEvent } from "@open-base/core/system/audit/lib/audit-event"
import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/lib/system-audit-action"
import type { SystemDeliveryEntity } from "@open-base/core/system/delivery/domain/entities/system-delivery.entity"
import type { AccountId } from "@open-base/core/system/identity/lib/account-id"

const AUDIT_ACTIONS = Object.freeze({
  job: Object.freeze({
    claim: SYSTEM_AUDIT_ACTIONS.systemJobClaim,
    heartbeat: SYSTEM_AUDIT_ACTIONS.systemJobHeartbeat,
    succeed: SYSTEM_AUDIT_ACTIONS.systemJobSucceed,
    fail: SYSTEM_AUDIT_ACTIONS.systemJobFail,
    recover: SYSTEM_AUDIT_ACTIONS.systemJobRecover,
  }),
  outbox: Object.freeze({
    claim: SYSTEM_AUDIT_ACTIONS.systemOutboxClaim,
    heartbeat: SYSTEM_AUDIT_ACTIONS.systemOutboxHeartbeat,
    succeed: SYSTEM_AUDIT_ACTIONS.systemOutboxSucceed,
    fail: SYSTEM_AUDIT_ACTIONS.systemOutboxFail,
    recover: SYSTEM_AUDIT_ACTIONS.systemOutboxRecover,
  }),
})

type Props = Readonly<{
  id: string
  action: "claim" | "heartbeat" | "succeed" | "fail" | "recover"
  current: SystemDeliveryEntity
  next: SystemDeliveryEntity
  accountId: AccountId
  reasonCode: string | null
  now: Date
}>

/** job・outboxの変更前後から監査記録を作る。lease tokenとそのハッシュは残さない。 */
export function createSystemDeliveryAuditEvent(props: Props) {
  const before = StableSystemAuditJsonValue.create(toAuditSnapshot(props.current))
  const after = StableSystemAuditJsonValue.create(toAuditSnapshot(props.next))

  if (before === null || before instanceof Error || after === null || after instanceof Error) {
    return new UnexpectedError("failed to prepare System delivery audit", {
      cause: before instanceof Error ? before : after,
    })
  }

  return createAuditEvent(props.id, {
    actorAccountId: props.accountId,
    action: AUDIT_ACTIONS[props.current.kind][props.action],
    targetType: props.current.kind === "job" ? "system:job" : "system:outbox_message",
    targetId: props.current.id,
    outcome: "succeeded",
    reasonCode: props.reasonCode,
    authorizationJson: null,
    beforeJson: before.toString(),
    afterJson: after.toString(),
    metadataJson: null,
    occurredAt: props.now,
  })
}

function toAuditSnapshot(delivery: SystemDeliveryEntity) {
  return {
    id: delivery.id,
    kind: delivery.kind,
    operation_key: delivery.operationKey,
    handler_key: delivery.handlerKey,
    payload_digest: delivery.payloadDigest,
    idempotency_key: delivery.idempotencyKey,
    status: delivery.status,
    attempt: delivery.attempt,
    max_attempts: delivery.maxAttempts,
    available_at: delivery.availableAt.toISOString(),
    lease_account_id: delivery.leaseAccountId,
    lease_expires_at: delivery.leaseExpiresAt?.toISOString() ?? null,
    last_error_code: delivery.lastErrorCode,
    created_at: delivery.createdAt.toISOString(),
    updated_at: delivery.updatedAt.toISOString(),
    completed_at: delivery.completedAt?.toISOString() ?? null,
  }
}
