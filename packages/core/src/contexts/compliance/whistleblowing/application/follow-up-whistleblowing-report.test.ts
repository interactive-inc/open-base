import {
  ConflictError,
  NotFoundError,
  UnavailableError,
  TooManyRequestsError,
  ValidationError,
} from "@open-base/core/lib/errors"
import { WhistleblowingAccessEventRepository } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-access-event.repository"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { WhistleblowingReportRepository } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-report.repository"
import { WhistleblowingReporterMessageRepository } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-reporter-message.repository"
import { WhistleblowingFollowUpLimitAdapter } from "@open-base/core/compliance/whistleblowing/infrastructure/adapters/whistleblowing-follow-up-limit.adapter"
import { expect, test } from "vitest"
import { FollowUpWhistleblowingReport } from "@open-base/core/compliance/whistleblowing/application/follow-up-whistleblowing-report"
import {
  testSealer,
  fixedRandom,
  guardOf,
} from "@open-base/core/compliance/whistleblowing/test/application.test-support"
import { FollowUpCodeValue } from "@open-base/core/compliance/whistleblowing/domain/values/follow-up-code.value"
import {
  reportId,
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

type WhistleblowingReporterMessageContent = Readonly<{
  message: string | null
  personnel_action_ids: ReadonlyArray<string>
}>

const code = FollowUpCodeValue.generate(fixedRandom(3))

async function fake(state: { limited?: boolean } = {}) {
  const digest = await code.digest()
  const keys = new Map<string, WhistleblowingReplay>()
  const failures: number[] = []
  const messages: Array<{
    reportId: string
    sequence: number
    receivedOn: string
    content: WhistleblowingReporterMessageContent
    keySha256: string
    digest: string
    expiresOn: string
    purge: object
    effects: readonly object[]
  }> = []
  const followUps: Array<readonly object[]> = []
  const reports: Partial<WhistleblowingReportRepository> = {
    findByCode: async (sha) =>
      sha === digest ? { id: reportId, kind: "public_interest", receivedOn: "2027-04-01" } : null,
    findReplay: async (sha) => keys.get(sha) ?? null,
    purgeExpiredKeys: () => guardOf("purge"),
    recordFollowUp: async (effects) => {
      followUps.push(effects)
    },
    reporterView: async () => ({
      status: "investigating",
      notices: [{ id: "n", notified_on: "2027-04-05", body: "We started an investigation." }],
    }),
  }
  const message: Partial<WhistleblowingReporterMessageRepository> = {
    nextSequence: async () => messages.length + 1,
    append: async (input) => {
      if (keys.has(input.keySha256)) {
        return new ConflictError("idempotency_conflict")
      }
      messages.push(input)
      keys.set(input.keySha256, {
        reportId: input.reportId,
        receivedOn: input.receivedOn,
        digest: input.digest,
        target: "message",
        sequence: input.sequence,
        sealedCode: null,
      })
      return null
    },
  }
  const limit: Partial<WhistleblowingFollowUpLimitAdapter> = {
    isLimited: async () => state.limited ?? false,
    recordFailure: async (nowMs) => {
      failures.push(nowMs)
      return false
    },
  }
  return {
    context: {
      sealer: testSealer,
      reportsRepository: repositoryFake(WhistleblowingReportRepository, reports),
      messagesRepository: repositoryFake(WhistleblowingReporterMessageRepository, message),
      whistleblowingFollowUpLimitAdapter: repositoryFake(WhistleblowingFollowUpLimitAdapter, limit),
    },
    failures,
    messages,
    followUps,
  }
}

const dependencies = {
  today,

  nowMs: 1,
  eventsRepository: repositoryFake(WhistleblowingAccessEventRepository, {
    prepare: (event) =>
      guardOf(`${event.action}:${event.actor === "reporter" ? event.reportId : ""}`),
  }),
}

test("正しい番号で状態と通報者への通知だけを返し、確かめたことを監査に残す", async () => {
  const { context, followUps } = await fake()
  const result = await new FollowUpWhistleblowingReport(unitContext, {
    ...context,
    ...dependencies,
  }).execute({
    code: code.display().toLowerCase(),
    message: null,
    personnel_action_ids: [],
    key: null,
  })
  expect(result).toEqual({
    kind: "public_interest",
    received_on: "2027-04-01",
    status: "investigating",
    notices: [{ id: "n", notified_on: "2027-04-05", body: "We started an investigation." }],
    added: null,
  })
  expect(followUps).toEqual([[guardOf(`followed_up:${reportId}`)]])
})

test("誤った番号は誤りの時刻だけを数え、上限に達していれば正しい番号でも断る", async () => {
  const wrong = FollowUpCodeValue.generate(fixedRandom(4)).display()
  const { context, failures } = await fake()
  for (const input of [wrong, "short"]) {
    expect(
      failureOf(
        await new FollowUpWhistleblowingReport(unitContext, {
          ...context,
          ...dependencies,
        }).execute({
          code: input,
          message: null,
          personnel_action_ids: [],
          key: null,
        }),
      ),
    ).toEqual([NotFoundError, "follow_up_code_invalid"])
  }
  expect(failures).toEqual([1, 1])
  const limited = await fake({ limited: true })
  expect(
    failureOf(
      await new FollowUpWhistleblowingReport(unitContext, {
        ...limited.context,
        ...dependencies,
      }).execute({
        code: code.display(),
        message: null,
        personnel_action_ids: [],
        key: null,
      }),
    ),
  ).toEqual([TooManyRequestsError, "follow_up_limited"])
  expect(limited.failures).toEqual([])
})

test("情報を足すには冪等キーを求め、再送は同じ番号を返し、内容が違えば拒否する", async () => {
  const { context, messages } = await fake()
  const input = { code: code.display(), message: "More details.", personnel_action_ids: [] }
  expect(
    failureOf(
      await new FollowUpWhistleblowingReport(unitContext, { ...context, ...dependencies }).execute({
        ...input,
        key: null,
      }),
    ),
  ).toEqual([ValidationError, "idempotency_key_required"])
  const key = crypto.randomUUID()
  const first = await new FollowUpWhistleblowingReport(unitContext, {
    ...context,
    ...dependencies,
  }).execute({
    ...input,
    key,
  })
  expect(first).toMatchObject({ added: { sequence: 1 } })
  expect(messages[0]?.effects).toEqual([guardOf(`message_added:${reportId}`)])
  expect(messages[0]?.content).toEqual({ message: "More details.", personnel_action_ids: [] })
  expect(
    await new FollowUpWhistleblowingReport(unitContext, { ...context, ...dependencies }).execute({
      ...input,
      key,
    }),
  ).toMatchObject({
    added: { sequence: 1 },
  })
  expect(messages).toHaveLength(1)
  expect(
    failureOf(
      await new FollowUpWhistleblowingReport(unitContext, { ...context, ...dependencies }).execute({
        ...input,
        message: "Other details.",
        key,
      }),
    ),
  ).toEqual([ConflictError, "idempotency_key_reused"])
})

test("情報を暗号化できないか通知の本文を開けなければ、失敗を返して中身を返さない", async () => {
  const unavailable = new UnavailableError("unavailable", "whistleblowing_content_unavailable")
  const { context } = await fake()
  const input = { code: code.display(), message: null, personnel_action_ids: [] }
  expect(
    failureOf(
      await new FollowUpWhistleblowingReport(unitContext, {
        ...context,
        reportsRepository: repositoryFake(
          WhistleblowingReportRepository,
          { reporterView: async () => unavailable },
          context.reportsRepository,
        ),
        ...dependencies,
      }).execute({ ...input, key: null }),
    ),
  ).toEqual([UnavailableError, "whistleblowing_content_unavailable"])
  expect(
    failureOf(
      await new FollowUpWhistleblowingReport(unitContext, {
        ...context,
        messagesRepository: repositoryFake(
          WhistleblowingReporterMessageRepository,
          {
            append: async () => new UnavailableError("whistleblowing_content_unavailable"),
          },
          context.messagesRepository,
        ),
        ...dependencies,
      }).execute({ ...input, message: "More details.", key: crypto.randomUUID() }),
    ),
  ).toEqual([UnavailableError, "whistleblowing_content_unavailable"])
})
