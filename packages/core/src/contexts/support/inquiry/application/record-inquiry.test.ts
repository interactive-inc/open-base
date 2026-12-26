import { ConflictError, NotFoundError, UnavailableError } from "@open-base/core/lib/errors"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { InquiryRepository } from "@open-base/core/support/inquiry/infrastructure/repositories/inquiry.repository"
import type { InquiryChangeValue } from "@open-base/core/support/inquiry/domain/values/inquiry-change.value"
import { expect, test } from "vitest"
import { RecordInquiry } from "@open-base/core/support/inquiry/application/record-inquiry"
import { stateOf } from "@open-base/core/support/inquiry/test/application.test-support"
import type { InquiryEntity } from "@open-base/core/support/inquiry/domain/entities/inquiry.entity"
import {
  inquiryOf,
  leadId,
  nextOf,
  now,
  opportunityId,
  personId,
  principalId,
  savedInquiryOf,
} from "@open-base/core/support/inquiry/test/inquiry.test-support"

function fake(
  state: {
    latest?: Readonly<InquiryChangeValue>
    replay?: Readonly<InquiryChangeValue>
    current?: Parameters<typeof stateOf>[1]
    missing?: boolean
    canReadEscalated?: boolean
  } = {},
) {
  const saved: InquiryEntity[] = []
  const context = {
    inquiriesRepository: repositoryFake(InquiryRepository, {
      load: async () => ({
        replay: state.replay ? savedInquiryOf(state.replay) : null,
        latest: state.latest ? savedInquiryOf(state.latest) : null,
      }),
      readState: async () => (state.latest ? stateOf(state.latest, state.current) : null),
      save: async (inquiry: InquiryEntity) => {
        saved.push(inquiry)
        return { id: inquiry.id, revision: inquiry.baseRevision + 1 }
      },
    }),
  }
  const values = {
    now,
    canReadEscalated: state.canReadEscalated ?? false,
    isKnownEmployee: !state.missing,
    isKnownRequester: !state.missing,
    isRequesterContact: false,
    assignee: { kind: "human", isActive: true },
    isKnownLead: !state.missing,
    isKnownOpportunity: !state.missing,
    isOpportunityCancelled: false,
  }
  return { context, values, saved }
}

test("最初の版は相手を確かめる", async () => {
  const inquiry = inquiryOf({
    requester: { type: "person", person_id: personId, contact_id: null },
    assignee_id: principalId,
  })
  const { context, values, saved } = fake()
  expect(
    await new RecordInquiry(unitContext, context).execute({ ...values, ...inquiry, key: "key" }),
  ).toEqual({
    id: inquiry.id,
    revision: 1,
  })
  expect(saved).toHaveLength(1)
  const missing = fake({ missing: true })
  const personNotFound = await new RecordInquiry(unitContext, missing.context).execute({
    ...missing.values,
    ...inquiry,
    key: "key",
  })
  expect(personNotFound).toBeInstanceOf(NotFoundError)
  expect(personNotFound).toMatchObject({ code: "person_not_found" })
  expect(missing.saved).toEqual([])
})

test("後の版は相手を確かめ直さず、担当者が替わったときだけ使える主体かを確かめる", async () => {
  // 担当を続ける人が後から止まっても、状態は進められる。
  const assigned = inquiryOf({ assignee_id: principalId })
  const kept = fake({ latest: assigned, missing: true })
  expect(
    await new RecordInquiry(unitContext, kept.context).execute({
      ...kept.values,
      ...nextOf(assigned, { status: "in_progress" }),
      assignee: null,
      key: "key",
    }),
  ).toEqual({ id: assigned.id, revision: 2 })

  const latest = inquiryOf()
  const unavailable = new UnavailableError("principal_directory_unavailable")
  for (const [assignee, kind, code] of [
    [null, NotFoundError, "inquiry_assignee_not_found"],
    [{ kind: "service", isActive: true }, ConflictError, "inquiry_assignee_kind_invalid"],
    [{ kind: "agent", isActive: false }, ConflictError, "inquiry_assignee_inactive"],
    [unavailable, UnavailableError, "principal_directory_unavailable"],
  ] as const) {
    const changed = fake({ latest })
    expect(
      await new RecordInquiry(unitContext, changed.context).execute({
        ...changed.values,
        ...nextOf(latest, { assignee_id: principalId }),
        assignee,
        key: "key",
      }),
    ).toMatchObject({ constructor: kind, code })
    expect(changed.saved).toEqual([])
  }
})

test("同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する", async () => {
  const inquiry = inquiryOf()
  // 保存の後に相手が消えても、再送は保存済みの版を返す。
  const { context, values, saved } = fake({
    replay: inquiry,
    missing: true,
  })
  expect(
    await new RecordInquiry(unitContext, context).execute({ ...values, ...inquiry, key: "key" }),
  ).toEqual({
    id: inquiry.id,
    revision: 1,
  })
  const idempotencyKeyReused = await new RecordInquiry(unitContext, context).execute({
    ...values,
    ...inquiry,
    reason: "Other",
    key: "key",
  })
  expect(idempotencyKeyReused).toBeInstanceOf(ConflictError)
  expect(idempotencyKeyReused).toMatchObject({ code: "idempotency_key_reused" })
  expect(saved).toEqual([])
})

test("引き上げた事案の問い合わせは読める人にだけ見え、消去した問い合わせには版を足さない", async () => {
  const latest = inquiryOf()
  const next = nextOf(latest, { status: "in_progress" })
  const hidden = fake({ latest, current: { escalated: true } })
  const inquiryNotFound = await new RecordInquiry(unitContext, hidden.context).execute({
    ...hidden.values,
    ...next,
    key: "key",
  })
  expect(inquiryNotFound).toBeInstanceOf(NotFoundError)
  expect(inquiryNotFound).toMatchObject({ code: "inquiry_not_found" })
  const allowed = fake({ latest, current: { escalated: true }, canReadEscalated: true })
  expect(
    await new RecordInquiry(unitContext, allowed.context).execute({
      ...allowed.values,
      ...next,
      key: "key",
    }),
  ).toEqual({
    id: latest.id,
    revision: 2,
  })
  const erased = fake({ latest, current: { erased: true } })
  const inquiryErased = await new RecordInquiry(unitContext, erased.context).execute({
    ...erased.values,
    ...next,
    key: "key",
  })
  expect(inquiryErased).toBeInstanceOf(ConflictError)
  expect(inquiryErased).toMatchObject({ code: "inquiry_erased" })
  expect([...hidden.saved, ...erased.saved]).toEqual([])
})

test("相手の種類ごとに、記録が無い理由を名前のある符号で返す", async () => {
  const id = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa"
  for (const [requester, missing, code] of [
    [{ type: "person", person_id: id, contact_id: id }, false, "contact_not_found"],
    [{ type: "organization", organization_id: id }, true, "organization_not_found"],
    [{ type: "counterparty", counterparty_id: id }, true, "counterparty_not_found"],
    [{ type: "employee", employee_id: id }, true, "employee_not_found"],
  ] as const) {
    const state = fake({ missing })
    expect(
      await new RecordInquiry(unitContext, state.context).execute({
        ...state.values,
        ...inquiryOf({ requester }),
        key: "key",
      }),
    ).toMatchObject({ constructor: NotFoundError, code })
    expect(state.saved).toEqual([])
  }
})

test("リードか商談を書いた版だけが、その記録があることを確かめる", async () => {
  for (const [extra, code] of [
    [{ lead_id: leadId }, "lead_not_found"],
    [{ opportunity_id: opportunityId }, "opportunity_not_found"],
  ] as const) {
    const { context, values, saved } = fake()
    const useCase = new RecordInquiry(unitContext, context)
    const command = { ...values, ...inquiryOf(extra), key: "key" }
    expect(
      await useCase.execute({ ...command, isKnownLead: false, isKnownOpportunity: false }),
    ).toMatchObject({ constructor: NotFoundError, code })
    expect(saved).toEqual([])
    expect(await useCase.execute(command)).toEqual({ id: command.id, revision: 1 })
  }

  // 省いた版は前の版のものを引き継ぐだけで、外す版と同じく確かめ直さない。
  const latest = inquiryOf({ lead_id: leadId, opportunity_id: opportunityId })
  const { context, values, saved } = fake({ latest, missing: true })
  const useCase = new RecordInquiry(unitContext, context)
  const kept = nextOf(latest, { lead_id: undefined, opportunity_id: undefined })
  await useCase.execute({ ...values, ...kept, key: "key" })
  await useCase.execute({ ...values, ...kept, lead_id: null, key: "key" })
  expect(saved.map((inquiry) => [inquiry.leadId, inquiry.opportunityId])).toEqual([
    [leadId, opportunityId],
    [null, opportunityId],
  ])
})

test("取り消した商談は新しく指せず、前から指す問い合わせは進められる", async () => {
  const pointing = inquiryOf({ opportunity_id: opportunityId })
  const added = fake()
  expect(
    await new RecordInquiry(unitContext, added.context).execute({
      ...added.values,
      ...pointing,
      isOpportunityCancelled: true,
      key: "key",
    }),
  ).toMatchObject({ constructor: ConflictError, code: "inquiry_opportunity_cancelled" })
  expect(added.saved).toEqual([])
  const kept = fake({ latest: pointing })
  expect(
    await new RecordInquiry(unitContext, kept.context).execute({
      ...kept.values,
      ...nextOf(pointing, { status: "in_progress" }),
      isOpportunityCancelled: true,
      key: "key",
    }),
  ).toEqual({ id: pointing.id, revision: 2 })
})
