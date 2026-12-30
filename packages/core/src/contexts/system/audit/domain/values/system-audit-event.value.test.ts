import { SystemAuditEventValue } from "@open-base/core/system/audit/domain/values/system-audit-event.value"
import { describe, expect, test } from "vitest"

describe("SystemAuditEventValue.create", () => {
  test("creates an immutable storage-independent event for a string AccountEntity ID", () => {
    const event = SystemAuditEventValue.create(crypto.randomUUID(), {
      actorAccountId: "d5858208-e680-4db8-a05d-8bf4f900c24e",
      action: "auth.session.logout",
      targetType: "account",
      targetId: "d5858208-e680-4db8-a05d-8bf4f900c24e",
      outcome: "succeeded",
      reasonCode: null,
      authorizationJson: null,
      beforeJson: null,
      afterJson: null,
      metadataJson: '{"source":"api"}',
      occurredAt: new Date("2026-01-01T00:00:00.123Z"),
    })

    expect(event).not.toBeInstanceOf(Error)
    if (event instanceof Error) {
      return
    }

    expect(event).toMatchObject({
      actorAccountId: "d5858208-e680-4db8-a05d-8bf4f900c24e",
      action: "auth.session.logout",
      targetType: "account",
      targetId: "d5858208-e680-4db8-a05d-8bf4f900c24e",
      outcome: "succeeded",
      metadataJson: '{"source":"api"}',
      occurredAtEpochMilliseconds: 1_767_225_600_123,
    })
    expect(event.eventId).toMatch(/^[0-9a-f-]{36}$/u)
    expect(Object.isFrozen(event)).toBe(true)
  })

  test.each(["account-7", null])(
    "accepts opaque and anonymous AccountEntity actors: %p",
    (actorAccountId) => {
      const event = SystemAuditEventValue.create(crypto.randomUUID(), {
        actorAccountId,
        action: "auth.session.logout",
        targetType: "account",
        targetId: null,
        outcome: "succeeded",
        reasonCode: null,
        authorizationJson: null,
        beforeJson: null,
        afterJson: null,
        metadataJson: null,
        occurredAt: new Date(0),
      })

      expect(event).not.toBeInstanceOf(Error)
      if (event instanceof Error) {
        return
      }
      expect(event.actorAccountId).toBe(actorAccountId)
    },
  )

  test.each([
    ["actorAccountId", true],
    ["actorAccountId", 7],
    ["actorAccountId", " "],
    ["actorAccountId", "x".repeat(257)],
    ["action", "not valid"],
    ["targetType", "not valid"],
    ["targetId", ""],
    ["outcome", "unknown"],
    ["reasonCode", ""],
    ["authorizationJson", "{"],
    ["occurredAt", new Date(Number.NaN)],
  ])("fails closed for invalid %s", (property, value) => {
    const input = {
      actorAccountId: null,
      action: "auth.session.logout",
      targetType: "account",
      targetId: null,
      outcome: "failed",
      reasonCode: null,
      authorizationJson: null,
      beforeJson: null,
      afterJson: null,
      metadataJson: null,
      occurredAt: new Date(0),
    } satisfies Parameters<typeof SystemAuditEventValue.create>[1]
    Object.defineProperty(input, property, { value })

    expect(SystemAuditEventValue.create(crypto.randomUUID(), input)).toBeInstanceOf(Error)
  })
})

test("監査の公開値は入力時の事実だけを保持し、復元時にも検証する", () => {
  const occurredAt = new Date(1000)
  const event = SystemAuditEventValue.create(crypto.randomUUID(), {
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
  if (event instanceof Error) {
    throw event
  }
  occurredAt.setTime(2000)
  expect(event.occurredAtEpochMilliseconds).toBe(1000)
  expect(Object.isFrozen(event)).toBe(true)
  const withExtra = { ...event, privateData: "private" }
  expect(SystemAuditEventValue.restore(withExtra)).toEqual(event)
  expect(SystemAuditEventValue.restore({ ...event, metadataJson: "{" })).toBeInstanceOf(Error)
})

test("復元と事前検査で、識別子の上限・語彙・各JSON・発生日時の境界が一致する", () => {
  const record = {
    eventId: "e".repeat(256),
    actorAccountId: "a".repeat(256),
    action: "a".repeat(200),
    targetType: "t".repeat(100),
    targetId: "k".repeat(512),
    outcome: "denied" as const,
    reasonCode: "r".repeat(200),
    authorizationJson: "true",
    beforeJson: "{}",
    afterJson: "[]",
    metadataJson: "null",
    occurredAtEpochMilliseconds: 8_640_000_000_000_000,
  }
  expect(SystemAuditEventValue.isCanonical(record)).toBe(true)
  expect(SystemAuditEventValue.restore(record)).toEqual(record)
  for (const invalid of [
    { eventId: record.eventId + "x" },
    { actorAccountId: " " },
    { actorAccountId: record.actorAccountId + "x" },
    { action: "invalid..action" },
    { action: record.action + "x" },
    { targetType: "1st" },
    { targetType: record.targetType + "x" },
    { targetId: record.targetId + "x" },
    { reasonCode: record.reasonCode + "x" },
    { authorizationJson: "{" },
    { beforeJson: "[" },
    { afterJson: "undefined" },
    { metadataJson: "" },
    { occurredAtEpochMilliseconds: 0.5 },
    { occurredAtEpochMilliseconds: 8_640_000_000_000_001 },
  ]) {
    const row = { ...record, ...invalid }
    expect(SystemAuditEventValue.isCanonical(row)).toBe(false)
    expect(SystemAuditEventValue.restore(row)).toBeInstanceOf(Error)
  }
})
