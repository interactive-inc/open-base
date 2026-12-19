import { expect, test } from "vitest"
import {
  ExpenseEntity,
  expenseApprovalPayloadOf,
  expenseCommandOf,
  type ExpenseSnapshot,
} from "@open-base/core/accounting/expense/domain/entities/expense.entity"
import type { ExpenseCommand } from "@open-base/core/accounting/expense/domain/expense-command"
import { expenseCommandSchema } from "@open-base/core/accounting/expense/domain/expense-command"
import {
  approvalFor,
  approver,
  claimant,
  contextOf,
  draftOf,
  draftSnapshot,
  evidenceOf,
  lineOf,
  settler,
  taxingOf,
  today,
} from "@open-base/core/accounting/expense/domain/expense.test-support"

function next(snapshot: ExpenseSnapshot, extra: Partial<ExpenseCommand>): ExpenseCommand {
  return {
    ...expenseCommandOf(snapshot),
    expected_revision: snapshot.expected_revision + 1,
    ...extra,
  }
}

function approved(draft: ExpenseSnapshot = draftSnapshot()) {
  const command = next(draft, {
    status: "approved",
    change: { type: "approved", application_number: 7 },
    reason: "Approved",
  })
  const entity = ExpenseEntity.change(
    draft,
    command,
    contextOf(command, { approval: approvalFor(expenseApprovalPayloadOf(draft)!) }),
  )
  if (typeof entity === "string") throw new Error(entity)
  return entity.snapshot
}

test("下書きは立て替えた本人を固定し、証憑ごとに版に足した日と受け取りからの日数を残す", () => {
  const command = draftOf({ evidence: [evidenceOf({ form: "scan", received_on: "2027-04-02" })] })
  const entity = ExpenseEntity.change(null, command, contextOf(command))
  if (typeof entity === "string") throw new Error(entity)
  expect(entity.snapshot.claimant).toEqual({
    account_id: claimant,
    employee_id: expect.any(String),
  })
  expect(entity.snapshot.inputs).toEqual([{ attached_on: today, input_days: 10 }])
  expect(entity.addedEvidence).toEqual(command.evidence)
  expect(entity.checksPayee).toBe(true)
  const future = draftOf({ evidence: [evidenceOf({ received_on: "2027-04-13" })] })
  expect(ExpenseEntity.change(null, future, contextOf(future))).toBe(
    "expense_evidence_received_after_input",
  )
})

test("税額は明細の合計と、領収書に書かれた税額は税率ごとに一回だけ端数処理した額と照合する", () => {
  const command = draftOf({ lines: [lineOf(1100, { stated_tax_minor: 100 })] })
  expect(ExpenseEntity.change(null, command, contextOf(command))).toBeInstanceOf(ExpenseEntity)
  const wrong = draftOf({ lines: [lineOf(1100, { stated_tax_minor: 99 })] })
  expect(ExpenseEntity.change(null, wrong, contextOf(wrong))).toBe("expense_tax_mismatch")
  const other = draftOf({ lines: [lineOf(1200)] })
  expect(ExpenseEntity.change(null, other, contextOf(command))).toBe("expense_tax_mismatch")
  // 端数を切り上げた領収書は、切り上げで計算した税額と照合する。
  const ceil = draftOf({ lines: [lineOf(1099, { stated_tax_minor: 100 })] })
  expect(ExpenseEntity.change(null, ceil, contextOf(ceil))).toBe("expense_tax_mismatch")
  expect(
    ExpenseEntity.change(null, ceil, contextOf(ceil, { drafting: taxingOf(ceil, "ceil") })),
  ).toBeInstanceOf(ExpenseEntity)
  // 同じ税率の明細は、税額を全て書くか全て書かないかのどちらか。
  const mixed = draftOf({ lines: [lineOf(1100, { stated_tax_minor: 100 }), lineOf(550)] })
  expect(ExpenseEntity.change(null, mixed, contextOf(mixed))).toBe("expense_tax_mismatch")
})

test("登録番号の無い領収書は登録の無い相手として、控除の割合と上限を数える課税期間を持つ", () => {
  const command = draftOf({
    payee: { name: "Street Stall", registration_number: null, counterparty: null },
  })
  const entity = ExpenseEntity.change(null, command, contextOf(command))
  if (typeof entity === "string") throw new Error(entity)
  expect(entity.snapshot.supplier.status).toBe("unregistered")
  expect(entity.snapshot.tax_period).toEqual({ starts_on: "2027-04-01", prior_inclusive_minor: 0 })
  const registered = taxingOf(draftOf())
  expect(ExpenseEntity.change(null, command, contextOf(command, { drafting: registered }))).toBe(
    "expense_tax_mismatch",
  )
  const missing = { ...taxingOf(command), tax_period: null }
  expect(ExpenseEntity.change(null, command, contextOf(command, { drafting: missing }))).toBe(
    "expense_tax_mismatch",
  )
})

test("訂正は本人だけで、証憑は外さず並びも変えずに後ろへ足し、足した証憑の入力の日を残す", () => {
  const draft = draftSnapshot()
  const added = evidenceOf({ received_on: today })
  const revised = next(draft, {
    purpose: "Meeting with a supplier",
    evidence: [...draft.evidence, added],
    change: { type: "revised" },
    reason: "Add the card slip",
  })
  const entity = ExpenseEntity.change(draft, revised, contextOf(revised))
  if (typeof entity === "string") throw new Error(entity)
  expect(entity.addedEvidence).toEqual([added])
  expect(entity.snapshot.inputs).toEqual([...draft.inputs, { attached_on: today, input_days: 0 }])
  expect(ExpenseEntity.change(draft, revised, contextOf(revised, { accountId: settler }))).toBe(
    "expense_claimant_only",
  )
  const removed = next(draft, { evidence: [added], change: { type: "revised" } })
  expect(ExpenseEntity.change(draft, removed, contextOf(removed))).toBe(
    "invalid_expense_transition",
  )
  expect(
    ExpenseEntity.change(draft, { ...revised, expected_revision: 0 }, contextOf(revised)),
  ).toBe("expense_revision_conflict")
})

test("承認の版は直前の下書きの版を本文にした、本人以外の承認だけで記録し、内容を変えない", () => {
  const draft = draftSnapshot()
  const command = next(draft, {
    status: "approved",
    change: { type: "approved", application_number: 7 },
    reason: "Approved",
  })
  const payload = expenseApprovalPayloadOf(draft)!
  expect(payload).toMatchObject({
    expense_action: "approve",
    expense_record_id: draft.id,
    expense_record_revision: 1,
  })
  expect(ExpenseEntity.change(draft, command, contextOf(command))).toBe("expense_approval_invalid")
  // 本人が承認した申請は、承認として使えない。
  expect(approvalFor(payload, { decider: claimant })).toBeNull()
  const approval = approvalFor(payload)
  const entity = ExpenseEntity.change(draft, command, contextOf(command, { approval }))
  if (typeof entity === "string") throw new Error(entity)
  expect(entity.snapshot.approval).toEqual({ application_number: 7, expense_revision: 1 })
  expect(entity.checksPayee).toBe(false)
  expect(entity.addedEvidence).toEqual([])
  const changed = { ...command, purpose: "Changed at approval" }
  expect(ExpenseEntity.change(draft, changed, contextOf(changed, { approval }))).toBe(
    "invalid_expense_transition",
  )
})

test("申請した後に訂正した下書きは、訂正前の版の承認では承認の版にできない", () => {
  const draft = draftSnapshot()
  const approval = approvalFor(expenseApprovalPayloadOf(draft)!)
  const revised = next(draft, {
    purpose: "Corrected after submission",
    change: { type: "revised" },
  })
  const second = ExpenseEntity.change(draft, revised, contextOf(revised))
  if (typeof second === "string") throw new Error(second)
  const command = next(second.snapshot, {
    status: "approved",
    change: { type: "approved", application_number: 7 },
  })
  expect(ExpenseEntity.change(second.snapshot, command, contextOf(command, { approval }))).toBe(
    "expense_approval_invalid",
  )
})

test("承認した経費は訂正できず、払い戻しの記録は精算の権限を持つ本人以外だけが行う", () => {
  const snapshot = approved()
  const revised = next(snapshot, { status: "draft", change: { type: "revised" } })
  expect(ExpenseEntity.change(snapshot, revised, contextOf(revised))).toBe("expense_final")
  const reimbursed = next(snapshot, {
    status: "reimbursed",
    change: {
      type: "reimbursed",
      reimbursed_on: "2027-04-25",
      method: "bank_transfer",
      reference: null,
    },
    reason: "Paid with the payroll transfer batch",
  })
  expect(ExpenseEntity.change(snapshot, reimbursed, contextOf(reimbursed))).toBe(
    "expense_settlement_forbidden",
  )
  expect(ExpenseEntity.change(snapshot, reimbursed, contextOf(reimbursed, { settles: true }))).toBe(
    "expense_self_settlement",
  )
  const entity = ExpenseEntity.change(
    snapshot,
    reimbursed,
    contextOf(reimbursed, { accountId: settler, settles: true }),
  )
  if (typeof entity === "string") throw new Error(entity)
  expect(entity.snapshot.claimant.account_id).toBe(claimant)
  expect(entity.snapshot.prepared_by).toBe(claimant)
  const again = next(entity.snapshot, {
    status: "voided",
    change: { type: "voided", application_number: 8 },
  })
  expect(ExpenseEntity.change(entity.snapshot, again, contextOf(again, { settles: true }))).toBe(
    "expense_final",
  )
  expect(() =>
    expenseCommandSchema.parse({
      ...reimbursed,
      change: { ...reimbursed.change, reimbursed_on: "2027-04-01" },
    }),
  ).toThrow()
})

test("承認した経費の取消は精算の権限と、取り消す人以外が承認した取消の申請を求め、取り消した経費を直して申請し直す", () => {
  const snapshot = approved()
  const payload = expenseApprovalPayloadOf(snapshot)!
  expect(payload.expense_action).toBe("void")
  const voiding = next(snapshot, {
    status: "voided",
    change: { type: "voided", application_number: 9 },
    reason: "Wrong amount",
  })
  const approval = approvalFor(payload, { number: 9, author: settler })
  expect(ExpenseEntity.change(snapshot, voiding, contextOf(voiding, { approval }))).toBe(
    "expense_settlement_forbidden",
  )
  const voided = ExpenseEntity.change(
    snapshot,
    voiding,
    contextOf(voiding, { accountId: settler, settles: true, approval }),
  )
  if (typeof voided === "string") throw new Error(voided)
  expect(voided.snapshot.voiding).toEqual({ application_number: 9, expense_revision: 2 })
  expect(voided.snapshot.approval).toEqual(snapshot.approval)
  const replacement = draftOf({
    corrects: { expense_id: snapshot.id },
    evidence: snapshot.evidence,
    lines: [lineOf(1000)],
  })
  const corrected = {
    status: "voided" as const,
    claimant_account_id: claimant,
    attachment_ids: snapshot.evidence.map((item) => item.attachment_id),
  }
  const entity = ExpenseEntity.change(null, replacement, contextOf(replacement, { corrected }))
  if (typeof entity === "string") throw new Error(entity)
  expect([...entity.reusedAttachmentIds]).toEqual(corrected.attachment_ids)
  for (const target of [
    null,
    { ...corrected, status: "approved" as const },
    { ...corrected, claimant_account_id: approver },
  ])
    expect(
      ExpenseEntity.change(null, replacement, contextOf(replacement, { corrected: target })),
    ).toBe("expense_correction_invalid")
})

test("下書きの取り下げは本人か精算の権限を持つ人だけで、取り下げた経費には版を足さない", () => {
  const draft = draftSnapshot()
  const discarding = next(draft, { status: "discarded", change: { type: "discarded" } })
  expect(
    ExpenseEntity.change(draft, discarding, contextOf(discarding, { accountId: settler })),
  ).toBe("expense_settlement_forbidden")
  const entity = ExpenseEntity.change(draft, discarding, contextOf(discarding))
  if (typeof entity === "string") throw new Error(entity)
  expect(expenseApprovalPayloadOf(entity.snapshot)).toBeNull()
  const revived = next(entity.snapshot, { status: "draft", change: { type: "revised" } })
  expect(ExpenseEntity.change(entity.snapshot, revived, contextOf(revived))).toBe("expense_final")
})

test("同じ証憑を一つの経費に二度結ばない", () => {
  const evidence = evidenceOf()
  expect(
    expenseCommandSchema.safeParse(
      draftOf({ evidence: [evidence, { ...evidence, attachment_id: crypto.randomUUID() }] }),
    ).success,
  ).toBe(false)
})
