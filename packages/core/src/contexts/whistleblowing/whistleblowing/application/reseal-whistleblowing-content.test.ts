import { ForbiddenError, UnavailableError, ValidationError } from "@open-base/core/lib/errors"
import { failureOf } from "@open-base/core/whistleblowing/whistleblowing/test/whistleblowing.test-support"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { WhistleblowingContentResealAdapter } from "@open-base/core/whistleblowing/whistleblowing/infrastructure/adapters/whistleblowing-content-reseal.adapter"
import { testSealer } from "@open-base/core/whistleblowing/whistleblowing/test/application.test-support"
import { expect, test } from "vitest"
import { ResealWhistleblowingContent } from "@open-base/core/whistleblowing/whistleblowing/application/reseal-whistleblowing-content"

type ResealResult = Exclude<
  Awaited<ReturnType<WhistleblowingContentResealAdapter["reseal"]>>,
  Error
>

type Actor = Readonly<{ accountId: string; requestId: string; now: Date; today: string }>

function fake(result: ResealResult | UnavailableError) {
  const calls: Array<Readonly<{ fromKeyId: number; limit: number }>> = []
  const actors: Actor[] = []
  return {
    calls,
    actors,
    context: {
      sealer: testSealer,
      whistleblowingContentResealAdapter: repositoryFake(WhistleblowingContentResealAdapter, {
        reseal: async (input: Readonly<{ fromKeyId: number; limit: number }>, recorder: Actor) => {
          calls.push(input)
          actors.push(recorder)
          return result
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

test("暗号化し直す行と、監査に残す運用する人を渡す", async () => {
  const { context, calls, actors } = fake(moved)
  expect(
    await new ResealWhistleblowingContent(unitContext, context).execute({
      fromKeyId: 1,
      limit: 10,
      actor,
    }),
  ).toEqual(moved)
  expect(calls).toEqual([{ fromKeyId: 1, limit: 10 }])
  expect(actors).toEqual([
    {
      accountId: actor.accountId,
      requestId: "request-1",
      now: actor.now,
      today: "2027-04-10",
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

test("暗号化し直す行が無いか開けなければ、その結果をそのまま返す", async () => {
  const none = fake({ fromKeyId: 1, toKeyId: null, resealed: [], remaining: 0 })
  expect(
    await new ResealWhistleblowingContent(unitContext, none.context).execute({
      fromKeyId: 1,
      limit: 10,
      actor,
    }),
  ).toEqual({ fromKeyId: 1, toKeyId: null, resealed: [], remaining: 0 })
  const failure = new UnavailableError("開けません", "sealed_json_key_unknown")
  const failed = fake(failure)
  expect(
    await new ResealWhistleblowingContent(unitContext, failed.context).execute({
      fromKeyId: 1,
      limit: 10,
      actor,
    }),
  ).toBe(failure)
})
