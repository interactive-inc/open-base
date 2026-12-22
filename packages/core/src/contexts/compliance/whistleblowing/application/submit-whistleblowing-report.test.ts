import { ApplicationError, ConflictError, UnavailableError } from "@open-base/core/lib/errors"
import { WhistleblowingAccessEventRepository } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-access-event.repository"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { WhistleblowingReportRepository } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-report.repository"
import type { WhistleblowingReportEntity } from "@open-base/core/compliance/whistleblowing/domain/entities/whistleblowing-report.entity"
import type { JsonSealerPort } from "@open-base/core/lib/crypto/json-sealer"
import { expect, test } from "vitest"
import { SubmitWhistleblowingReport } from "@open-base/core/compliance/whistleblowing/application/submit-whistleblowing-report"
import {
  testSealer,
  fixedRandom,
  guardOf,
} from "@open-base/core/compliance/whistleblowing/test/application.test-support"
import { FollowUpCodeValue } from "@open-base/core/compliance/whistleblowing/domain/values/follow-up-code.value"
import {
  submissionOf,
  today,
  failureOf,
} from "@open-base/core/compliance/whistleblowing/test/whistleblowing.test-support"

type WhistleblowingReplay = Readonly<{
  reportId: string
  receivedOn: string
  digest: string
  target: "submission" | "message"
  sequence:
    | number
    | null /** 受け付けの再送にだけ返す、冪等キーから作った鍵で暗号化した確認の番号。 */
  sealedCode: string | null
}>

type Submitted = {
  id: string
  report: WhistleblowingReportEntity
  receivedOn: string
  codeSha256: string
  sealedCode: string
  keySha256: string
  digest: string
  expiresOn: string
  effects: readonly object[]
}

/** 受け付けた要求を覚える偽物。同じ鍵のハッシュの二度目は衝突として返す。 */
function fake() {
  const stored = new Map<string, WhistleblowingReplay>()
  const submitted: Submitted[] = []
  const reports: Readonly<{
    findReplay: (keySha256: string, today: string) => Promise<WhistleblowingReplay | null>
    submit: (
      input: {
        id: string
        report: WhistleblowingReportEntity
        receivedOn: string
        codeSha256: string
        sealedCode: string
        keySha256: string
        digest: string
        expiresOn: string
        effects: readonly object[]
      },
      sealer: JsonSealerPort,
    ) => Promise<ApplicationError | null>
  }> = {
    findReplay: async (keySha256) => stored.get(keySha256) ?? null,
    submit: async (input) => {
      if (stored.has(input.keySha256)) {
        return new ConflictError("idempotency_conflict")
      }
      submitted.push(input)
      stored.set(input.keySha256, {
        reportId: input.id,
        receivedOn: input.receivedOn,
        digest: input.digest,
        target: "submission",
        sequence: null,
        sealedCode: input.sealedCode,
      })
      return null
    },
  }
  return {
    context: {
      sealer: testSealer,
      reportsRepository: repositoryFake(WhistleblowingReportRepository, reports),
    },
    submitted,
    stored,
  }
}

const dependencies = {
  today,

  newId: () => "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  random: fixedRandom(1),
  eventsRepository: repositoryFake(WhistleblowingAccessEventRepository, {
    prepare: (event) => guardOf(`record:${event.actor === "reporter" ? event.reportId : ""}`),
  }),
}

test("受け付けは確認の番号を返し、番号のハッシュと暗号化した番号だけを残す", async () => {
  const { context, submitted } = fake()
  const key = crypto.randomUUID()
  const receipt = await new SubmitWhistleblowingReport(unitContext, {
    ...context,
    ...dependencies,
  }).execute({
    ...submissionOf(),
    key,
  })
  if (receipt instanceof ApplicationError) {
    throw receipt
  }
  expect(receipt).toEqual({
    received_on: today,
    follow_up_code: expect.stringMatching(/^([0-9A-Z]{4}-){7}[0-9A-Z]{4}$/u),
    replayed: false,
  })
  const saved = submitted[0]!
  const code = FollowUpCodeValue.parse(receipt.follow_up_code)!
  expect(saved.expiresOn).toBe("2027-04-12")
  expect(saved.codeSha256).toBe(await code.digest())
  expect(JSON.stringify(saved)).not.toContain(code.normalized)
  expect(JSON.stringify(saved)).not.toContain(key)
  expect(saved.effects).toEqual([guardOf(`record:${saved.id}`)])
  expect(Object.keys(saved.report).sort()).toEqual([
    "body",
    "identity",
    "kind",
    "personnelActionIds",
    "relationship",
    "sensitiveInformationConsent",
    "subject",
  ])
})

test("応答が届かなかった再送には同じ番号を返し、内容が違えば拒否する", async () => {
  const { context, submitted } = fake()
  const key = crypto.randomUUID()
  const first = await new SubmitWhistleblowingReport(unitContext, {
    ...context,
    ...dependencies,
  }).execute({
    ...submissionOf(),
    key,
  })
  const again = await new SubmitWhistleblowingReport(unitContext, {
    ...context,
    ...dependencies,
    random: fixedRandom(2),
  }).execute({ ...submissionOf(), key })
  if (first instanceof ApplicationError) {
    throw first
  }
  if (again instanceof ApplicationError) {
    throw again
  }
  expect(again).toEqual({ ...first, replayed: true })
  expect(submitted).toHaveLength(1)
  expect(
    failureOf(
      await new SubmitWhistleblowingReport(unitContext, { ...context, ...dependencies }).execute({
        ...submissionOf({ subject: "Different" }),
        key,
      }),
    ),
  ).toEqual([ConflictError, "idempotency_key_reused"])
})

test("同じ冪等キーの同時の受け付けは先に残った方の番号を返す", async () => {
  const { context, stored } = fake()
  const key = crypto.randomUUID()
  const winner = await new SubmitWhistleblowingReport(unitContext, {
    ...context,
    ...dependencies,
  }).execute({
    ...submissionOf(),
    key,
  })
  if (winner instanceof ApplicationError) {
    throw winner
  }
  let first = true
  const racing = {
    ...context,
    reportsRepository: repositoryFake(WhistleblowingReportRepository, {
      findReplay: async (keySha256: string) => {
        if (first) {
          first = false
          return null
        }
        return stored.get(keySha256) ?? null
      },
      submit: context.reportsRepository.submit.bind(context.reportsRepository),
    }),
  }
  expect(
    await new SubmitWhistleblowingReport(unitContext, { ...racing, ...dependencies }).execute({
      ...submissionOf(),
      key,
    }),
  ).toEqual({
    ...winner,
    replayed: true,
  })
})

test("中身を暗号化できなければ受け付けず、番号を返さない", async () => {
  const context = {
    sealer: testSealer,
    reportsRepository: repositoryFake(WhistleblowingReportRepository, {
      findReplay: async () => null,
      submit: async () => new UnavailableError("whistleblowing_content_unavailable"),
    }),
  }
  expect(
    failureOf(
      await new SubmitWhistleblowingReport(unitContext, { ...context, ...dependencies }).execute({
        ...submissionOf(),
        key: crypto.randomUUID(),
      }),
    ),
  ).toEqual([UnavailableError, "whistleblowing_content_unavailable"])
})

test("中身のハッシュは冪等キーを混ぜ、同じ中身でもキーが違えば別の値になる", async () => {
  const { context, submitted } = fake()
  await new SubmitWhistleblowingReport(unitContext, { ...context, ...dependencies }).execute({
    ...submissionOf(),
    key: crypto.randomUUID(),
  })
  await new SubmitWhistleblowingReport(unitContext, {
    ...context,
    ...dependencies,
    newId: () => "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  }).execute({ ...submissionOf(), key: crypto.randomUUID() })
  expect(submitted).toHaveLength(2)
  expect(submitted[0]!.digest).not.toBe(submitted[1]!.digest)
})
