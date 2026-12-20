import { expect, test } from "vitest"
import { UnavailableError } from "@open-base/core/lib/errors"
import { followUpWhistleblowingReport } from "@open-base/core/compliance/whistleblowing/application/follow-up-whistleblowing-report"
import {
  fixedRandom,
  guardOf,
} from "@open-base/core/compliance/whistleblowing/application/application.test-support"
import { FollowUpCodeValue } from "@open-base/core/compliance/whistleblowing/domain/values/follow-up-code.value"
import type {
  WhistleblowingReplay,
  WhistleblowingReportRepository,
} from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-report.repository"
import type { WhistleblowingReporterMessageRepository } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-reporter-message.repository"
import type { WhistleblowingFollowUpLimitAdapter } from "@open-base/core/compliance/whistleblowing/infrastructure/adapters/whistleblowing-follow-up-limit.adapter"
import {
  reportId,
  today,
} from "@open-base/core/compliance/whistleblowing/domain/whistleblowing.test-support"

const code = FollowUpCodeValue.generate(fixedRandom(3))

async function fake(state: { limited?: boolean } = {}) {
  const digest = await code.digest()
  const keys = new Map<string, WhistleblowingReplay>()
  const failures: number[] = []
  const messages: Array<Parameters<WhistleblowingReporterMessageRepository["append"]>[0]> = []
  const followUps: Array<readonly D1PreparedStatement[]> = []
  const reports: Pick<
    WhistleblowingReportRepository,
    "findByCode" | "findReplay" | "purgeExpiredKeys" | "recordFollowUp" | "reporterView"
  > = {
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
  const message: Pick<WhistleblowingReporterMessageRepository, "nextSequence" | "append"> = {
    nextSequence: async () => messages.length + 1,
    append: async (input) => {
      if (keys.has(input.keySha256)) return "idempotency_conflict"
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
  const limit: Pick<WhistleblowingFollowUpLimitAdapter, "isLimited" | "recordFailure"> = {
    isLimited: async () => state.limited ?? false,
    recordFailure: async (nowMs) => {
      failures.push(nowMs)
      return false
    },
  }
  return { context: { reports, messages: message, limit }, failures, messages, followUps }
}

const preparation = {
  today,
  expiresOn: "2027-04-11",
  nowMs: 1,
  record: (action: string, id: string) => guardOf(`${action}:${id}`),
}

test("正しい番号で状態と通報者への通知だけを返し、確かめたことを監査に残す", async () => {
  const { context, followUps } = await fake()
  const result = await followUpWhistleblowingReport(
    context,
    { code: code.display().toLowerCase(), message: null, personnel_action_ids: [] },
    null,
    preparation,
  )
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
  for (const input of [wrong, "short"])
    expect(
      await followUpWhistleblowingReport(
        context,
        { code: input, message: null, personnel_action_ids: [] },
        null,
        preparation,
      ),
    ).toBe("follow_up_code_invalid")
  expect(failures).toEqual([1, 1])
  const limited = await fake({ limited: true })
  expect(
    await followUpWhistleblowingReport(
      limited.context,
      { code: code.display(), message: null, personnel_action_ids: [] },
      null,
      preparation,
    ),
  ).toBe("follow_up_limited")
  expect(limited.failures).toEqual([])
})

test("情報を足すには冪等キーを求め、再送は同じ番号を返し、内容が違えば拒否する", async () => {
  const { context, messages } = await fake()
  const input = { code: code.display(), message: "More details.", personnel_action_ids: [] }
  expect(await followUpWhistleblowingReport(context, input, null, preparation)).toBe(
    "idempotency_key_required",
  )
  const key = crypto.randomUUID()
  const first = await followUpWhistleblowingReport(context, input, key, preparation)
  expect(first).toMatchObject({ added: { sequence: 1 } })
  expect(messages[0]?.effects).toEqual([guardOf(`message_added:${reportId}`)])
  expect(messages[0]?.content).toEqual({ message: "More details.", personnel_action_ids: [] })
  expect(await followUpWhistleblowingReport(context, input, key, preparation)).toMatchObject({
    added: { sequence: 1 },
  })
  expect(messages).toHaveLength(1)
  expect(
    await followUpWhistleblowingReport(
      context,
      { ...input, message: "Other details." },
      key,
      preparation,
    ),
  ).toBe("idempotency_key_reused")
})

test("情報を暗号化できないか通知の本文を開けなければ、失敗を返して中身を返さない", async () => {
  const unavailable = new UnavailableError("unavailable", "whistleblowing_content_unavailable")
  const { context } = await fake()
  const input = { code: code.display(), message: null, personnel_action_ids: [] }
  expect(
    await followUpWhistleblowingReport(
      { ...context, reports: { ...context.reports, reporterView: async () => unavailable } },
      input,
      null,
      preparation,
    ),
  ).toBe("whistleblowing_content_unavailable")
  expect(
    await followUpWhistleblowingReport(
      {
        ...context,
        messages: {
          ...context.messages,
          append: async () => "whistleblowing_content_unavailable" as const,
        },
      },
      { ...input, message: "More details." },
      crypto.randomUUID(),
      preparation,
    ),
  ).toBe("whistleblowing_content_unavailable")
})
