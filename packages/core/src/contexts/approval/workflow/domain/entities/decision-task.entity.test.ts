import { AccountIdValue } from "@open-base/core/access/identity/domain/values/account-id.value"
import { DecisionTaskEntity } from "@open-base/core/approval/workflow/domain/entities/decision-task.entity"
import { HumanAttestationEntity } from "@open-base/core/approval/workflow/domain/entities/human-attestation.entity"
import type { ResolvedDecisionTask } from "@open-base/core/approval/workflow/domain/values/resolved-decision-task.value"
import { testAccountId } from "@tests/system/system-test-id.test-support"
import { describe, expect, test } from "vitest"

const at = new Date("2026-08-16T00:00:00.000Z")
const account = (name: string) => new AccountIdValue({ value: testAccountId(name) }).value

const candidate = (
  name: string,
  eligibleFrom: Date | null = null,
): ResolvedDecisionTask["candidates"][number] => ({
  accountId: account(name),
  source: eligibleFrom === null ? "primary" : "escalation",
  evidenceContext: "authority",
  evidenceKind: "qualification",
  evidenceId: name,
  evidenceVersion: "1",
  eligibilityDigest: null,
  eligibleFrom,
  resolvedAt: at,
})

const open = (overrides: Partial<ResolvedDecisionTask> = {}) =>
  DecisionTaskEntity.open({
    round: 1,
    createdByAccountId: account("creator"),
    task: {
      key: "review",
      requiredApprovals: 2,
      openedAt: at,
      dueAt: null,
      candidates: [candidate("a"), candidate("b")],
      excludedAccountIds: [],
      ...overrides,
    },
  })

type Vote = Readonly<{
  by: string
  for?: string
  action?: "approve" | "reject" | "return"
  decidedAt?: Date
}>

const attest = (task: ReturnType<typeof open>, votes: ReadonlyArray<Vote>) =>
  votes.reduce<ReturnType<typeof open>>((current, vote) => {
    if (current instanceof Error) {
      return current
    }
    const attestation = HumanAttestationEntity.create({
      id: crypto.randomUUID(),
      actorAccountId: account(vote.by),
      representedAccountId: account(vote.for ?? vote.by),
      delegationId: vote.for === undefined ? null : crypto.randomUUID(),
      action: vote.action ?? "approve",
      comment: null,
      decidedAt: vote.decidedAt ?? at,
    })
    return attestation instanceof Error ? attestation : current.attest(attestation)
  }, task)

describe("段階を開く", () => {
  test("省いた規則を補い、案件を出した人を必ず外す", () => {
    expect(
      open({ excludedAccountIds: [account("creator"), account("c"), account("c")] }),
    ).toMatchObject({
      requiredParticipants: 2,
      negativeDecisionRule: "any-reject",
      delegationPolicy: "allowed",
      returnPolicy: "allowed",
      exclusions: [
        { accountId: account("creator"), reason: "creator" },
        { accountId: account("c"), reason: "policy" },
      ],
      outcome: null,
      closedAt: null,
    })
  })

  test("外す人の数は限らない", () => {
    const excludedAccountIds = Array.from({ length: 150 }, (_, index) => account(`left-${index}`))
    expect(open({ excludedAccountIds })).toMatchObject({ outcome: null })
  })

  const later = new Date(at.getTime() + 1000)
  test.each([
    {
      reason: "duplicate_candidate",
      task: { candidates: [candidate("a"), candidate("a"), candidate("b")] },
    },
    { reason: "candidate_excluded", task: { excludedAccountIds: [account("a")] } },
    { reason: "candidate_excluded", task: { candidates: [candidate("a"), candidate("creator")] } },
    { reason: "invalid_shape", task: { candidates: [] } },
    { reason: "invalid_shape", task: { requiredApprovals: 0 } },
    { reason: "invalid_shape", task: { requiredApprovals: 3 } },
    { reason: "invalid_shape", task: { requiredParticipants: 3 } },
    {
      reason: "invalid_shape",
      task: { candidates: Array.from({ length: 101 }, (_, index) => candidate(`${index}`)) },
    },
    { reason: "invalid_chronology", task: { dueAt: new Date(at.getTime() - 1) } },
    {
      reason: "invalid_chronology",
      task: { candidates: [candidate("a"), { ...candidate("b"), eligibleFrom: later }] },
    },
    {
      reason: "invalid_chronology",
      task: { candidates: [candidate("a"), { ...candidate("b", later), eligibleFrom: null }] },
    },
  ] as const)("満たせない段階は開かない: $reason", ({ reason, task }) => {
    expect(open(task)).toMatchObject({ reason })
  })
})

describe("判断を足す", () => {
  test("承認が必要な人数に届くまで開いたままにし、代理の判断は代理された人の分と数える", () => {
    expect(attest(open(), [{ by: "a" }])).toMatchObject({ outcome: null, closedAt: null })
    expect(attest(open(), [{ by: "a" }, { by: "c", for: "b" }])).toMatchObject({
      outcome: "approved",
      closedAt: at,
    })
  })

  test("差し戻しと却下は、人数が集まるのを待たずに段階を閉じる", () => {
    expect(attest(open(), [{ by: "a", action: "reject" }])).toMatchObject({ outcome: "rejected" })
    expect(attest(open(), [{ by: "b", action: "return" }])).toMatchObject({ outcome: "returned" })
  })

  test("合議は、成立できなくなるまで少数の反対で閉じず、参加した人数もそろえてから承認する", () => {
    const council = open({
      candidates: [candidate("a"), candidate("b"), candidate("c"), candidate("d")],
      requiredParticipants: 3,
      negativeDecisionRule: "approval-impossible",
    })
    expect(attest(council, [{ by: "a" }, { by: "b" }])).toMatchObject({ outcome: null })
    expect(
      attest(council, [{ by: "a" }, { by: "b" }, { by: "c", action: "reject" }]),
    ).toMatchObject({ outcome: "approved" })
    const rejections = (["a", "b", "c"] as const).map((by) => ({ by, action: "reject" as const }))
    expect(attest(council, rejections.slice(0, 2))).toMatchObject({ outcome: null })
    expect(attest(council, rejections)).toMatchObject({ outcome: "rejected" })
  })

  test("同じ人の二度目の判断と、同じ人を代理する二度目の判断を断る", () => {
    const votes = [{ by: "a" }, { by: "a", for: "b" }]
    expect(attest(open(), votes)).toMatchObject({ reason: "duplicate_attestation" })
    expect(attest(open(), [{ by: "a" }, { by: "c", for: "a" }])).toMatchObject({
      reason: "duplicate_attestation",
    })
  })

  test("代理での判断後に委ねた人と判断した人の立場を入れ替えても一票に限る", () => {
    for (const vote of [
      { by: "a", for: "b" },
      { by: "a", for: "c" },
      { by: "d", for: "b" },
    ]) {
      const task = open({ candidates: [candidate("a"), candidate("b"), candidate("c")] })
      expect(attest(task, [{ by: "b", for: "a" }, vote])).toMatchObject({
        reason: "duplicate_attestation",
      })
    }
  })

  test("候補でない人、外した人、まだ代わりに判断できない人を断る", () => {
    const later = new Date(at.getTime() + 1000)
    const task = open({
      requiredApprovals: 1,
      candidates: [candidate("a"), candidate("b", later)],
      excludedAccountIds: [account("c")],
    })
    for (const vote of [
      { by: "d" },
      { by: "c", for: "a" },
      { by: "creator", for: "a" },
      { by: "b" },
    ]) {
      expect(attest(task, [vote])).toMatchObject({ reason: "ineligible_decider" })
    }
    expect(attest(task, [{ by: "b", decidedAt: later }])).toMatchObject({ outcome: "approved" })
  })

  test("判断した人は、代わりに判断した人と、委ねた人の両方を答える", () => {
    expect(attest(open(), [{ by: "c", for: "b" }])).toMatchObject({
      deciderAccountIds: [account("c"), account("b")],
    })
    expect(open()).toMatchObject({ deciderAccountIds: [] })
  })

  test("その時刻に判断できる候補は、期限を過ぎてから加わる人を期限まで入れない", () => {
    const later = new Date(at.getTime() + 1000)
    const task = open({
      requiredApprovals: 1,
      candidates: [candidate("a"), candidate("b", later)],
    })
    if (task instanceof Error) {
      throw task
    }
    expect(task.candidateAccountIdsAt(at)).toEqual([account("a")])
    expect(task.candidateAccountIdsAt(later)).toEqual([account("a"), account("b")])
  })

  test("段階が許さない代理と差し戻しを断る", () => {
    expect(attest(open({ delegationPolicy: "forbidden" }), [{ by: "c", for: "a" }])).toMatchObject({
      reason: "attestation_mismatch",
    })
    expect(
      attest(open({ returnPolicy: "forbidden" }), [{ by: "a", action: "return" }]),
    ).toMatchObject({ reason: "attestation_mismatch" })
  })

  test("本人の判断は委任を持たず、代理の判断は必ず委任を持つ", () => {
    const input = {
      id: crypto.randomUUID(),
      actorAccountId: account("a"),
      representedAccountId: account("a"),
      delegationId: null,
      action: "approve" as const,
      comment: null,
      decidedAt: at,
    }
    expect(HumanAttestationEntity.create(input)).toBeInstanceOf(HumanAttestationEntity)
    expect(HumanAttestationEntity.create({ ...input, delegationId: "delegation" })).toMatchObject({
      reason: "attestation_mismatch",
    })
    expect(
      HumanAttestationEntity.create({ ...input, representedAccountId: account("b") }),
    ).toMatchObject({ reason: "attestation_mismatch" })
    expect(HumanAttestationEntity.create({ ...input, comment: "a".repeat(4001) })).toMatchObject({
      reason: "invalid_shape",
    })
  })
})
