import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { expect, test } from "vitest"
import { ExpenseEntity } from "@open-base/core/accounting/expense/domain/entities/expense.entity"
import { ExpenseChangeValue } from "@open-base/core/accounting/expense/domain/values/expense-change.value"
import {
  approvalFor,
  approver,
  changed,
  claimant,
  contextOf,
  draftOf,
  draftEntity,
  evidenceOf,
  lineOf,
  settler,
  taxingOf,
  today,
} from "@open-base/core/accounting/expense/test/expense.test-support"

type Fields = ConstructorParameters<typeof ExpenseChangeValue>[0]

function next(previous: ExpenseEntity, extra: Partial<Fields>): Fields {
  return {
    ...previous.version,
    expected_revision: previous.revision,
    ...extra,
  }
}

function approved(draft: ExpenseEntity = draftEntity()) {
  const command = next(draft, {
    status: "approved",
    change: { type: "approved", application_number: 7 },
    reason: "Approved",
  })
  const entity = changed(
    draft,
    command,
    contextOf(command, { approval: approvalFor(draft.approvalPayload!) }),
  )
  if (entity instanceof ApplicationError) {
    throw entity
  }
  return entity
}

test("下書きは立て替えた本人を固定し、証憑ごとに版に足した日と受け取りからの日数を残す", () => {
  const command = draftOf({ evidence: [evidenceOf({ form: "scan", received_on: "2027-04-02" })] })
  const entity = changed(null, command, contextOf(command))
  if (entity instanceof ApplicationError) {
    throw entity
  }
  expect(entity.claimant).toEqual({
    account_id: claimant,
    employee_id: expect.any(String),
  })
  expect(entity.inputs).toEqual([{ attached_on: today, input_days: 10 }])
  expect(entity.addedEvidence).toEqual(command.evidence)
  expect(entity.checksPayee).toBe(true)
  const future = draftOf({ evidence: [evidenceOf({ received_on: "2027-04-13" })] })
  expect(changed(null, future, contextOf(future))).toMatchObject({
    constructor: ConflictError,
    code: "expense_evidence_received_after_input",
  })
})

test("税額は明細の合計と、領収書に書かれた税額は税率ごとに一回だけ端数処理した額と照合する", () => {
  const command = draftOf({ lines: [lineOf(1100, { stated_tax_minor: 100 })] })
  expect(changed(null, command, contextOf(command))).toBeInstanceOf(ExpenseEntity)
  const wrong = draftOf({ lines: [lineOf(1100, { stated_tax_minor: 99 })] })
  expect(changed(null, wrong, contextOf(wrong))).toMatchObject({
    constructor: ConflictError,
    code: "expense_tax_mismatch",
  })
  const other = draftOf({ lines: [lineOf(1200)] })
  expect(changed(null, other, contextOf(command))).toMatchObject({
    constructor: ConflictError,
    code: "expense_tax_mismatch",
  })
  // 端数を切り上げた領収書は、切り上げで計算した税額と照合する。
  const ceil = draftOf({ lines: [lineOf(1099, { stated_tax_minor: 100 })] })
  expect(changed(null, ceil, contextOf(ceil))).toMatchObject({
    constructor: ConflictError,
    code: "expense_tax_mismatch",
  })
  expect(changed(null, ceil, contextOf(ceil, { drafting: taxingOf(ceil, "ceil") }))).toBeInstanceOf(
    ExpenseEntity,
  )
  // 同じ税率の明細は、税額を全て書くか全て書かないかのどちらか。
  const mixed = draftOf({ lines: [lineOf(1100, { stated_tax_minor: 100 }), lineOf(550)] })
  expect(changed(null, mixed, contextOf(mixed))).toMatchObject({
    constructor: ConflictError,
    code: "expense_tax_mismatch",
  })
})

test("登録番号の無い領収書は登録の無い相手として、控除の割合と上限を数える課税期間を持つ", () => {
  const command = draftOf({
    payee: { name: "Street Stall", registration_number: null, counterparty: null },
  })
  const entity = changed(null, command, contextOf(command))
  if (entity instanceof ApplicationError) {
    throw entity
  }
  expect(entity.taxing.supplier.status).toBe("unregistered")
  expect(entity.taxing.tax_period).toEqual({ starts_on: "2027-04-01", prior_inclusive_minor: 0 })
  const registered = taxingOf(draftOf())
  expect(changed(null, command, contextOf(command, { drafting: registered }))).toMatchObject({
    constructor: ConflictError,
    code: "expense_tax_mismatch",
  })
  const missing = { ...taxingOf(command), tax_period: null }
  expect(changed(null, command, contextOf(command, { drafting: missing }))).toMatchObject({
    constructor: ConflictError,
    code: "expense_tax_mismatch",
  })
})

test("訂正は本人だけで、証憑は外さず並びも変えずに後ろへ足し、足した証憑の入力の日を残す", () => {
  const draft = draftEntity()
  const added = evidenceOf({ received_on: today })
  const revised = next(draft, {
    purpose: "Meeting with a supplier",
    evidence: [...draft.version.evidence, added],
    change: { type: "revised" },
    reason: "Add the card slip",
  })
  const entity = changed(draft, revised, contextOf(revised))
  if (entity instanceof ApplicationError) {
    throw entity
  }
  expect(entity.addedEvidence).toEqual([added])
  expect(entity.inputs).toEqual([...draft.inputs, { attached_on: today, input_days: 0 }])
  expect(changed(draft, revised, contextOf(revised, { accountId: settler }))).toMatchObject({
    constructor: ConflictError,
    code: "expense_claimant_only",
  })
  const removed = next(draft, { evidence: [added], change: { type: "revised" } })
  expect(changed(draft, removed, contextOf(removed))).toMatchObject({
    constructor: ConflictError,
    code: "invalid_expense_transition",
  })
  expect(changed(draft, { ...revised, expected_revision: 0 }, contextOf(revised))).toMatchObject({
    constructor: ConflictError,
    code: "expense_revision_conflict",
  })
})

test("承認の版は直前の下書きの版を本文にした、本人以外の承認だけで記録し、内容を変えない", () => {
  const draft = draftEntity()
  const command = next(draft, {
    status: "approved",
    change: { type: "approved", application_number: 7 },
    reason: "Approved",
  })
  const payload = draft.approvalPayload!
  expect(payload).toMatchObject({
    expense_action: "approve",
    expense_record_id: draft.id,
    expense_record_revision: 1,
  })
  // 判断する人が領収書を開けるように、証憑の識別子を本文に載せる。
  expect(JSON.parse(payload.expense_terms)).toMatchObject({
    evidence: draft.version.evidence.map((item) => item.attachment_id),
  })
  expect(changed(draft, command, contextOf(command))).toMatchObject({
    constructor: ConflictError,
    code: "expense_approval_invalid",
  })
  // 本人が承認した申請は、承認として使えない。
  expect(() => approvalFor(payload, { decider: claimant })).toThrow("approval_invalid")
  const approval = approvalFor(payload)
  const entity = changed(draft, command, contextOf(command, { approval }))
  if (entity instanceof ApplicationError) {
    throw entity
  }
  expect(entity.approval).toEqual({ application_number: 7, expense_revision: 1 })
  expect(entity.checksPayee).toBe(false)
  expect(entity.addedEvidence).toEqual([])
  const altered = { ...command, purpose: "Changed at approval" }
  expect(changed(draft, altered, contextOf(altered, { approval }))).toMatchObject({
    constructor: ConflictError,
    code: "invalid_expense_transition",
  })
})

test("申請した後に訂正した下書きは、訂正前の版の承認では承認の版にできない", () => {
  const draft = draftEntity()
  const approval = approvalFor(draft.approvalPayload!)
  const revised = next(draft, {
    purpose: "Corrected after submission",
    change: { type: "revised" },
  })
  const second = changed(draft, revised, contextOf(revised))
  if (second instanceof ApplicationError) {
    throw second
  }
  const command = next(second, {
    status: "approved",
    change: { type: "approved", application_number: 7 },
  })
  expect(changed(second, command, contextOf(command, { approval }))).toMatchObject({
    constructor: ConflictError,
    code: "expense_approval_invalid",
  })
})

test("承認した経費は訂正できず、払い戻しの記録は精算の権限を持つ本人以外だけが行う", () => {
  const snapshot = approved()
  const revised = next(snapshot, { status: "draft", change: { type: "revised" } })
  expect(changed(snapshot, revised, contextOf(revised))).toMatchObject({
    constructor: ConflictError,
    code: "expense_final",
  })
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
  expect(changed(snapshot, reimbursed, contextOf(reimbursed))).toMatchObject({
    constructor: ConflictError,
    code: "expense_settlement_forbidden",
  })
  expect(changed(snapshot, reimbursed, contextOf(reimbursed, { settles: true }))).toMatchObject({
    constructor: ConflictError,
    code: "expense_self_settlement",
  })
  const entity = changed(
    snapshot,
    reimbursed,
    contextOf(reimbursed, { accountId: settler, settles: true }),
  )
  if (entity instanceof ApplicationError) {
    throw entity
  }
  expect(entity.claimant.account_id).toBe(claimant)
  expect(entity.preparedBy).toBe(claimant)
  const again = next(entity, {
    status: "voided",
    change: { type: "voided", application_number: 8 },
  })
  expect(changed(entity, again, contextOf(again, { settles: true }))).toMatchObject({
    constructor: ConflictError,
    code: "expense_final",
  })
  expect(
    () =>
      new ExpenseChangeValue({
        ...reimbursed,
        change: {
          type: "reimbursed",
          reimbursed_on: "2027-04-01",
          method: "bank_transfer",
          reference: null,
        },
      }),
  ).toThrow()
})

test("承認した経費の取消は精算の権限と、取り消す人以外が承認した取消の申請を求め、取り消した経費を直して申請し直す", () => {
  const snapshot = approved()
  const payload = snapshot.approvalPayload!
  expect(payload.expense_action).toBe("void")
  const voiding = next(snapshot, {
    status: "voided",
    change: { type: "voided", application_number: 9 },
    reason: "Wrong amount",
  })
  const approval = approvalFor(payload, { number: 9, author: settler })
  expect(changed(snapshot, voiding, contextOf(voiding, { approval }))).toMatchObject({
    constructor: ConflictError,
    code: "expense_settlement_forbidden",
  })
  const voided = changed(
    snapshot,
    voiding,
    contextOf(voiding, { accountId: settler, settles: true, approval }),
  )
  if (voided instanceof ApplicationError) {
    throw voided
  }
  expect(voided.voiding).toEqual({ application_number: 9, expense_revision: 2 })
  expect(voided.approval).toEqual(snapshot.approval)
  const replacement = draftOf({
    corrects: { expense_id: snapshot.id },
    evidence: snapshot.version.evidence,
    lines: [lineOf(1000)],
  })
  const entity = changed(null, replacement, contextOf(replacement, { corrected: voided }))
  if (entity instanceof ApplicationError) {
    throw entity
  }
  expect([...entity.reusedAttachmentIds]).toEqual(
    snapshot.version.evidence.map((item) => item.attachment_id),
  )
  const other = new ExpenseEntity({
    ...voided,
    claimant: { account_id: approver, employee_id: voided.claimant.employee_id },
  })
  for (const target of [null, snapshot, other]) {
    expect(changed(null, replacement, contextOf(replacement, { corrected: target }))).toMatchObject(
      { constructor: ConflictError, code: "expense_correction_invalid" },
    )
  }
})

test("下書きの取り下げは本人か精算の権限を持つ人だけで、取り下げた経費には版を足さない", () => {
  const draft = draftEntity()
  const discarding = next(draft, { status: "discarded", change: { type: "discarded" } })
  expect(changed(draft, discarding, contextOf(discarding, { accountId: settler }))).toMatchObject({
    constructor: ConflictError,
    code: "expense_settlement_forbidden",
  })
  const entity = changed(draft, discarding, contextOf(discarding))
  if (entity instanceof ApplicationError) {
    throw entity
  }
  expect(entity.approvalPayload).toBeNull()
  const revived = next(entity, {
    status: "draft",
    change: { type: "revised" },
  })
  expect(changed(entity, revived, contextOf(revived))).toMatchObject({
    constructor: ConflictError,
    code: "expense_final",
  })
})

test("同じ証憑を一つの経費に二度結ばない", () => {
  const evidence = evidenceOf()
  expect(
    () =>
      new ExpenseChangeValue(
        draftOf({ evidence: [evidence, { ...evidence, attachment_id: crypto.randomUUID() }] }),
      ),
  ).toThrow("inconsistent expense")
})
