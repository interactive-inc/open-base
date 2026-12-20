import { expect, test } from "vitest"
import { submitWhistleblowingReport } from "@open-base/core/compliance/whistleblowing/application/submit-whistleblowing-report"
import {
  fixedRandom,
  guardOf,
} from "@open-base/core/compliance/whistleblowing/application/application.test-support"
import type {
  WhistleblowingReplay,
  WhistleblowingReportRepository,
} from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-report.repository"
import { FollowUpCodeValue } from "@open-base/core/compliance/whistleblowing/domain/values/follow-up-code.value"
import {
  submissionOf,
  today,
} from "@open-base/core/compliance/whistleblowing/domain/whistleblowing.test-support"

type Submitted = Parameters<WhistleblowingReportRepository["submit"]>[0]

/** 受け付けた要求を覚える偽物。同じ鍵のハッシュの二度目は衝突として返す。 */
function fake() {
  const stored = new Map<string, WhistleblowingReplay>()
  const submitted: Submitted[] = []
  const reports: Pick<WhistleblowingReportRepository, "findReplay" | "submit"> = {
    findReplay: async (keySha256) => stored.get(keySha256) ?? null,
    submit: async (input) => {
      if (stored.has(input.keySha256)) return "idempotency_conflict"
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
  return { context: { reports }, submitted, stored }
}

const preparation = {
  today,
  expiresOn: "2027-04-11",
  newId: () => "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  random: fixedRandom(1),
  record: (reportId: string) => guardOf(`record:${reportId}`),
}

test("受け付けは確認の番号を返し、番号のハッシュと暗号化した番号だけを残す", async () => {
  const { context, submitted } = fake()
  const key = crypto.randomUUID()
  const receipt = await submitWhistleblowingReport(context, submissionOf(), key, preparation)
  if (typeof receipt === "string") throw new Error(receipt)
  expect(receipt).toEqual({
    received_on: today,
    follow_up_code: expect.stringMatching(/^([0-9A-Z]{4}-){7}[0-9A-Z]{4}$/u),
    replayed: false,
  })
  const saved = submitted[0]!
  const code = FollowUpCodeValue.parse(receipt.follow_up_code)!
  expect(saved.codeSha256).toBe(await code.digest())
  expect(JSON.stringify(saved)).not.toContain(code.normalized)
  expect(JSON.stringify(saved)).not.toContain(key)
  expect(saved.effects).toEqual([guardOf(`record:${saved.id}`)])
  expect(Object.keys(saved.report.submission).sort()).toEqual([
    "body",
    "identity",
    "kind",
    "personnel_action_ids",
    "relationship",
    "sensitive_information_consent",
    "subject",
  ])
})

test("応答が届かなかった再送には同じ番号を返し、内容が違えば拒否する", async () => {
  const { context, submitted } = fake()
  const key = crypto.randomUUID()
  const first = await submitWhistleblowingReport(context, submissionOf(), key, preparation)
  const again = await submitWhistleblowingReport(context, submissionOf(), key, {
    ...preparation,
    random: fixedRandom(2),
  })
  if (typeof first === "string" || typeof again === "string") throw new Error("rejected")
  expect(again).toEqual({ ...first, replayed: true })
  expect(submitted).toHaveLength(1)
  expect(
    await submitWhistleblowingReport(
      context,
      submissionOf({ subject: "Different" }),
      key,
      preparation,
    ),
  ).toBe("idempotency_key_reused")
})

test("同じ冪等キーの同時の受け付けは先に残った方の番号を返す", async () => {
  const { context, stored } = fake()
  const key = crypto.randomUUID()
  const winner = await submitWhistleblowingReport(context, submissionOf(), key, preparation)
  if (typeof winner === "string") throw new Error(winner)
  let first = true
  const racing = {
    reports: {
      findReplay: async (keySha256: string) => {
        if (first) {
          first = false
          return null
        }
        return stored.get(keySha256) ?? null
      },
      submit: context.reports.submit,
    },
  }
  expect(await submitWhistleblowingReport(racing, submissionOf(), key, preparation)).toEqual({
    ...winner,
    replayed: true,
  })
})

test("中身を暗号化できなければ受け付けず、番号を返さない", async () => {
  const context = {
    reports: {
      findReplay: async () => null,
      submit: async () => "whistleblowing_content_unavailable" as const,
    },
  }
  expect(
    await submitWhistleblowingReport(context, submissionOf(), crypto.randomUUID(), preparation),
  ).toBe("whistleblowing_content_unavailable")
})

test("中身のハッシュは冪等キーを混ぜ、同じ中身でもキーが違えば別の値になる", async () => {
  const { context, submitted } = fake()
  await submitWhistleblowingReport(context, submissionOf(), crypto.randomUUID(), preparation)
  await submitWhistleblowingReport(context, submissionOf(), crypto.randomUUID(), {
    ...preparation,
    newId: () => "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb",
  })
  expect(submitted).toHaveLength(2)
  expect(submitted[0]!.digest).not.toBe(submitted[1]!.digest)
})
