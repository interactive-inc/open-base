import { describe, expect, test } from "vitest"
import { WorkItemLifecycleValue } from "@open-base/core/work/task/domain/values/work-item-lifecycle.value"

const owner = { accountId: "a", principalId: "person", kind: "human" } as const
const assignee = { accountId: "b", principalId: "worker", kind: "agent" } as const
const receiver = { accountId: "c", principalId: "other", kind: "human" } as const
const time = "2026-01-01T00:00:00.000Z"
const submitted = {
  revision: 3,
  commandId: "result",
  action: "submit",
  state: "review_pending",
  createdAt: time,
  recordedAt: time,
  dueAt: null,
  previousRevisionId: null,
  createdBy: owner,
  assignee,
  accountable: owner,
  actor: assignee,
  result: { id: "result", submittedBy: assignee, submittedAt: time },
  handover: null,
  recovery: false,
} as const

describe("作業依頼の版", () => {
  test("アカウントか主体が重なる提出者の承認は呼び出し側の照合が漏れても防ぐ", () => {
    for (const submitter of [
      owner,
      { ...assignee, accountId: owner.accountId },
      { ...assignee, principalId: owner.principalId },
    ]) {
      const version = {
        ...submitted,
        actor: submitter,
        assignee: submitter,
        result: { ...submitted.result, submittedBy: submitter },
      }
      const item = new WorkItemLifecycleValue(version)
      const input = { kind: "approve", matchesResult: true, bySubmitter: false } as const
      expect(item.isConsistent()).toBe(true)
      expect(item.submittedBy(owner)).toBe(true)
      expect(item.next(input, owner, false)).toBe("forbidden")
      expect(item.next({ ...input, matchesResult: false }, owner, false)).toBe("conflict")
      expect(item.next({ ...input, kind: "return" }, owner, false)).toBe("active")
      expect(
        new WorkItemLifecycleValue({
          ...version,
          action: "approve",
          state: "completed",
          actor: owner,
        }).isConsistent(),
      ).toBe(false)
    }
  })

  test("担当者の特定にはアカウント、主体、種類の全てを使う", () => {
    const item = new WorkItemLifecycleValue(submitted)
    expect(item.submittedBy(owner)).toBe(false)
    for (const actor of [
      { ...owner, accountId: receiver.accountId },
      { ...owner, principalId: receiver.principalId },
      { ...owner, kind: "agent" } as const,
    ]) {
      expect(item.next({ kind: "cancel" }, actor, false)).toBe("forbidden")
    }
  })

  test("引継ぎ先を照合し、復旧の権限を持つことと実際に復旧したことを区別する", () => {
    const item = new WorkItemLifecycleValue(submitted)
    expect(item.handoverTo(owner.accountId, owner, owner)).toBe("invalid")
    expect(item.handoverTo(assignee.accountId, assignee, owner)).toBe("invalid")
    expect(item.handoverTo(owner.accountId, receiver, owner)).toBe("invalid")
    expect(item.next({ kind: "request_handover" }, owner, true)).toBe("review_pending")
    expect(item.handoverTo(receiver.accountId, receiver, owner)).toBe("regular")
    expect(item.next({ kind: "request_handover" }, receiver, false)).toBe("forbidden")
    expect(item.next({ kind: "request_handover" }, receiver, true)).toBe("review_pending")
    expect(item.handoverTo(receiver.accountId, receiver, receiver)).toBe("recovery")
    const pending = new WorkItemLifecycleValue({
      ...submitted,
      handover: { id: "change", to: receiver, requestedAt: time, requestedBy: owner },
    })
    expect(pending.handoverTo(receiver.accountId, receiver, owner)).toBe("recovery")
  })

  test("確認した成果と提出者を照合し、提出者は差し戻せても承認できない", () => {
    const approval = { kind: "approve", matchesResult: true, bySubmitter: false } as const
    const item = new WorkItemLifecycleValue(submitted)
    expect(item.isConsistent()).toBe(true)
    expect(item.next(approval, owner, false)).toBe("completed")
    expect(item.next(approval, receiver, false)).toBe("forbidden")
    expect(item.next({ ...approval, matchesResult: false }, owner, false)).toBe("conflict")
    expect(item.next({ ...approval, bySubmitter: true }, owner, false)).toBe("forbidden")
    expect(item.next({ ...approval, kind: "return", bySubmitter: true }, owner, false)).toBe(
      "active",
    )
    for (const overlapping of [
      { ...owner, accountId: assignee.accountId },
      { ...owner, principalId: assignee.principalId },
    ]) {
      const same = new WorkItemLifecycleValue({
        ...submitted,
        action: "approve",
        state: "completed",
        accountable: overlapping,
        actor: overlapping,
      })
      expect(same.isConsistent()).toBe(false)
    }
  })

  test("引継ぎは指定した人と現在の申し出に限り、復旧のときだけ申し出を置き換える", () => {
    const item = new WorkItemLifecycleValue({
      ...submitted,
      action: "request_handover",
      actor: owner,
      commandId: "change",
      handover: { id: "change", to: receiver, requestedAt: time, requestedBy: owner },
    })
    const accept = { kind: "accept_handover", handoverId: "change" } as const
    expect(item.isConsistent()).toBe(true)
    expect(item.next(accept, receiver, false)).toBe("review_pending")
    expect(item.next(accept, owner, false)).toBe("forbidden")
    expect(item.next({ ...accept, handoverId: "old" }, receiver, false)).toBe("conflict")
    expect(item.next({ ...accept, kind: "decline_handover" }, receiver, false)).toBe(
      "review_pending",
    )
    expect(
      item.next({ kind: "approve", matchesResult: true, bySubmitter: false }, owner, true),
    ).toBe("conflict")
    expect(item.next({ kind: "request_handover" }, receiver, false)).toBe("conflict")
    expect(item.next({ kind: "request_handover" }, receiver, true)).toBe("review_pending")
    expect(item.next({ kind: "cancel" }, receiver, true)).toBe("forbidden")
    expect(item.next({ kind: "cancel" }, owner, false)).toBe("cancelled")
  })

  test("時刻の逆転、版の上限、終わった依頼の再開を防ぐ", () => {
    const now = new Date(time)
    const item = new WorkItemLifecycleValue(submitted)
    expect(item.canAdvanceAt(now)).toBe(true)
    expect(item.canAdvanceAt(new Date(now.getTime() - 1))).toBe(false)
    expect(
      new WorkItemLifecycleValue({ ...submitted, revision: Number.MAX_SAFE_INTEGER }).canAdvanceAt(
        now,
      ),
    ).toBe(false)
    for (const state of ["completed", "cancelled"] as const) {
      const last = new WorkItemLifecycleValue({
        ...submitted,
        state,
        actor: owner,
        action: state === "completed" ? "approve" : "cancel",
      })
      expect(last.isConsistent()).toBe(true)
      expect(last.canAdvanceAt(now)).toBe(false)
      expect(last.next({ kind: "cancel" }, owner, true)).toBe("conflict")
    }
  })
})
