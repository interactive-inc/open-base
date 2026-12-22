import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { zAccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import { InquiryDirectoryAdapter } from "@open-base/core/support/inquiry/infrastructure/adapters/inquiry-directory.adapter"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import { IsPersonContact } from "@open-base/core/external/contact/interface/queries/is-person-contact"
import { IsKnownCounterparty } from "@open-base/core/external/counterparty/interface/queries/read-known-counterparty"
import { IsKnownOrganization } from "@open-base/core/external/organization/interface/queries/read-known-organization"
import { IsKnownPerson } from "@open-base/core/external/person/interface/queries/read-known-person"
import { InquiryRepository } from "@open-base/core/support/inquiry/infrastructure/repositories/inquiry.repository"
import {
  type StoredInquiry,
  type InquiryChangeValue,
} from "@open-base/core/support/inquiry/domain/values/inquiry-change.value"
import { expect, test } from "vitest"
import { RecordInquiry } from "@open-base/core/support/inquiry/application/record-inquiry"
import { stateOf } from "@open-base/core/support/inquiry/test/application.test-support"
import type { InquiryEntity } from "@open-base/core/support/inquiry/domain/entities/inquiry.entity"
import {
  inquiryOf,
  nextOf,
  now,
  personId,
  principalId,
} from "@open-base/core/support/inquiry/test/inquiry.test-support"

type InquiryState = Readonly<{
  inquiry: StoredInquiry
  revision: number
  recordedAt: string
  escalated: boolean
  erased: boolean
}>

function fake(
  state: {
    latest?: Readonly<InquiryChangeValue>
    replay?: { snapshot: Readonly<InquiryChangeValue>; revision: number }
    current?: Partial<Omit<InquiryState, "inquiry">>
    missing?: boolean
    assignee?: "inquiry_assignee_inactive"
    canReadEscalated?: boolean
  } = {},
) {
  const saved: InquiryEntity[] = []
  const asked: string[] = []
  const known = (type: string) => async () => {
    asked.push(`requester:${type}`)
    return !state.missing
  }
  const context = {
    directory: repositoryFake(InquiryDirectoryAdapter, {
      findPrincipal: async (id) => {
        asked.push(`assignee:${id}`)
        return { kind: "human", accountId: zAccountId.parse(id) }
      },
      accountStatus: async () => (state.assignee ? "inactive" : "active"),
    }),
    inquiriesRepository: repositoryFake(InquiryRepository, {
      load: async () => ({ replay: state.replay ?? null, latest: state.latest ?? null }),
      readState: async () => (state.latest ? stateOf(state.latest, state.current) : null),
      save: async (inquiry: InquiryEntity) => {
        saved.push(inquiry)
        return { id: inquiry.id, revision: inquiry.baseRevision + 1 }
      },
    }),
    isKnownPerson: repositoryFake(IsKnownPerson, { execute: known("person") }),
    isPersonContact: repositoryFake(IsPersonContact, {
      execute: async () => {
        asked.push("requester:contact")
        return false
      },
    }),
    isKnownOrganization: repositoryFake(IsKnownOrganization, { execute: known("organization") }),
    isKnownCounterparty: repositoryFake(IsKnownCounterparty, { execute: known("counterparty") }),
  }
  const values = {
    now,
    canReadEscalated: state.canReadEscalated ?? false,
    isKnownEmployee: !state.missing,
  }
  return { context, values, saved, asked }
}

test("最初の版は相手と担当者を確かめる", async () => {
  const inquiry = inquiryOf({
    requester: { type: "person", person_id: personId, contact_id: null },
    assignee_id: principalId,
  })
  const { context, values, saved, asked } = fake()
  expect(
    await new RecordInquiry(unitContext, context).execute({ ...values, ...inquiry, key: "key" }),
  ).toEqual({
    id: inquiry.id,
    revision: 1,
  })
  expect(asked).toEqual(["requester:person", `assignee:${principalId}`])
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

test("後の版は相手を確かめ直さず、担当者が替わったときだけ主体を確かめる", async () => {
  const latest = inquiryOf()
  const status = fake({ latest })
  expect(
    await new RecordInquiry(unitContext, status.context).execute({
      ...status.values,
      ...nextOf(latest, { status: "in_progress" }),
      key: "key",
    }),
  ).toEqual({ id: latest.id, revision: 2 })
  expect(status.asked).toEqual([])
  const inactive = fake({ latest, assignee: "inquiry_assignee_inactive" })
  const inquiryAssigneeInactive = await new RecordInquiry(unitContext, inactive.context).execute({
    ...inactive.values,
    ...nextOf(latest, { assignee_id: principalId }),
    key: "key",
  })
  expect(inquiryAssigneeInactive).toBeInstanceOf(ConflictError)
  expect(inquiryAssigneeInactive).toMatchObject({ code: "inquiry_assignee_inactive" })
  expect(inactive.saved).toEqual([])
})

test("同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する", async () => {
  const inquiry = inquiryOf()
  // 保存の後に相手が消えても、再送は保存済みの版を返す。
  const { context, values, saved } = fake({
    replay: { snapshot: inquiry, revision: 1 },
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
