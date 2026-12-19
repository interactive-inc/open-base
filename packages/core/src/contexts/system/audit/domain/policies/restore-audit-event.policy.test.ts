import { createAuditEvent } from "@open-base/core/system/audit/domain/policies/create-audit-event.policy"
import { restoreAuditEvent } from "@open-base/core/system/audit/domain/policies/restore-audit-event.policy"
import { expect, test } from "vitest"

test("監査の公開値は入力時の事実だけを保持し、復元時にも検証する", () => {
  const occurredAt = new Date(1000)
  const event = createAuditEvent({
    actorAccountId: null,
    action: "account.changed",
    targetType: "account",
    targetId: null,
    outcome: "succeeded",
    reasonCode: null,
    authorizationJson: null,
    beforeJson: null,
    afterJson: null,
    metadataJson: null,
    occurredAt,
  })
  if (event instanceof Error) throw event
  occurredAt.setTime(2000)
  expect(event.occurredAtEpochMilliseconds).toBe(1000)
  expect(Object.isFrozen(event)).toBe(true)
  const withExtra = { ...event, privateData: "private" }
  expect(restoreAuditEvent(withExtra)).toEqual(event)
  expect(restoreAuditEvent({ ...event, metadataJson: "{" })).toBeInstanceOf(Error)
})
