import { ForbiddenError, UnavailableError, ValidationError } from "@open-base/core/lib/errors"
import { failureOf } from "@open-base/core/compliance/whistleblowing/test/whistleblowing.test-support"
import {
  fakeWriteEffect,
  repositoryFake,
  unitContext,
} from "@open-base/core/lib/database/context.test-support"
import { WhistleblowingContentResealAdapter } from "@open-base/core/compliance/whistleblowing/infrastructure/adapters/whistleblowing-content-reseal.adapter"
import { WhistleblowingAccessEventRepository } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-access-event.repository"
import { testSealer } from "@open-base/core/compliance/whistleblowing/test/application.test-support"
import { expect, test } from "vitest"
import { ResealWhistleblowingContent } from "@open-base/core/compliance/whistleblowing/application/reseal-whistleblowing-content"
import type { ResealResult, ResealSummary } from "@open-base/core/lib/crypto/reseal"

type WhistleblowingRecordReference = Readonly<{
  type:
    | "report"
    | "report_revision"
    | "entry"
    | "reporter_message"
    | "access_event"
    | "exclusion"
    | "employee"
  id: string
  revision: number
}>

type WhistleblowingAccessAction =
  | "submitted"
  | "followed_up"
  | "message_added"
  | "listed"
  | "read"
  | "revised"
  | "entry_appended"
  | "audit_read"
  | "excluded"
  | "exclusion_lifted"
  | "exclusions_listed"
  | "summary_read"
  | "resealed"

type WhistleblowingHandlerAction = Exclude<
  WhistleblowingAccessAction,
  "submitted" | "followed_up" | "message_added" | "resealed"
>

type WhistleblowingAccessEvent =
  | Readonly<{
      actor: "reporter"
      occurredOn: string
      action: "submitted" | "followed_up" | "message_added"
      reportId: string
      records: ReadonlyArray<WhistleblowingRecordReference>
    }>
  | Readonly<{
      actor: "handler" | "other"
      accountId: string
      requestId: string
      occurredAt: Date
      occurredOn: string
      action: WhistleblowingHandlerAction
      outcome: "succeeded" | "denied"
      reportId: string | null
      records: ReadonlyArray<WhistleblowingRecordReference>
    }>
  | Readonly<{
      actor: "operator"
      accountId: string
      requestId: string
      occurredAt: Date
      occurredOn: string
      action: "resealed"
      reseal: ResealSummary
    }>

const statement = fakeWriteEffect({ name: "statement" })

function fake(result: ResealResult | UnavailableError) {
  const calls: Array<Readonly<{ fromKeyId: number; limit: number }>> = []
  const events: WhistleblowingAccessEvent[] = []
  return {
    calls,
    events,
    context: {
      sealer: testSealer,
      whistleblowingContentResealAdapter: repositoryFake(WhistleblowingContentResealAdapter, {
        reseal: async (
          input: Readonly<{ fromKeyId: number; limit: number }>,
          audit: (summary: ResealSummary) => object,
        ) => {
          calls.push(input)
          if (!(result instanceof Error) && result.toKeyId !== null) {
            audit({ fromKeyId: input.fromKeyId, toKeyId: result.toKeyId, rows: 3 })
          }
          return result
        },
      }),
      eventsRepository: repositoryFake(WhistleblowingAccessEventRepository, {
        prepare: (event: WhistleblowingAccessEvent) => {
          events.push(event)
          return statement
        },
      }),
    },
  }
}

const actor = {
  accountId: crypto.randomUUID(),
  requestId: "request-1",
  now: new Date("2027-04-10T01:00:00Z"),
  today: "2027-04-10",
  decidedByHuman: true,
}
const moved: ResealResult = {
  fromKeyId: 1,
  toKeyId: 2,
  resealed: [{ table: "whistleblowing_reports", rows: 3 }],
  remaining: 0,
}

test("暗号化し直した行を、運用する人の監査の一行に鍵の識別子と行の数だけで残す", async () => {
  const { context, calls, events } = fake(moved)
  expect(
    await new ResealWhistleblowingContent(unitContext, context).execute({
      fromKeyId: 1,
      limit: 10,
      actor,
    }),
  ).toEqual(moved)
  expect(calls).toEqual([{ fromKeyId: 1, limit: 10 }])
  expect(events).toEqual([
    {
      actor: "operator",
      accountId: actor.accountId,
      requestId: "request-1",
      occurredAt: actor.now,
      occurredOn: "2027-04-10",
      action: "resealed",
      reseal: { fromKeyId: 1, toKeyId: 2, rows: 3 },
    },
  ])
})

test("入力が不正か人の本人でなければ、暗号化し直さない", async () => {
  for (const input of [
    { fromKeyId: 0, limit: 10 },
    { fromKeyId: 1.5, limit: 10 },
    { fromKeyId: 1, limit: 0 },
    { fromKeyId: 1, limit: 51 },
  ]) {
    const { context, calls } = fake(moved)
    const result = await new ResealWhistleblowingContent(unitContext, context).execute({
      ...input,
      actor,
    })
    expect(result).toBeInstanceOf(ValidationError)
    expect(calls).toEqual([])
  }
  const { context, calls } = fake(moved)
  expect(
    failureOf(
      await new ResealWhistleblowingContent(unitContext, context).execute({
        fromKeyId: 1,
        limit: 10,
        actor: { ...actor, decidedByHuman: false },
      }),
    ),
  ).toEqual([ForbiddenError, "whistleblowing_human_required"])
  expect(calls).toEqual([])
})

test("暗号化し直す行が無いか開けなければ、監査の行を作らない", async () => {
  const none = fake({ fromKeyId: 1, toKeyId: null, resealed: [], remaining: 0 })
  expect(
    await new ResealWhistleblowingContent(unitContext, none.context).execute({
      fromKeyId: 1,
      limit: 10,
      actor,
    }),
  ).toEqual({ fromKeyId: 1, toKeyId: null, resealed: [], remaining: 0 })
  expect(none.events).toEqual([])
  const failure = new UnavailableError("開けません", "sealed_json_key_unknown")
  const failed = fake(failure)
  expect(
    await new ResealWhistleblowingContent(unitContext, failed.context).execute({
      fromKeyId: 1,
      limit: 10,
      actor,
    }),
  ).toBe(failure)
  expect(failed.events).toEqual([])
})
