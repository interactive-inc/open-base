import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { zAccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import { InquiryDirectoryAdapter } from "@open-base/core/support/inquiry/infrastructure/adapters/inquiry-directory.adapter"
import { repositoryFake, unitContext } from "@open-base/core/lib/database/context.test-support"
import type { WriteEffect } from "@open-base/core/lib/database/write-effect"
import { InquiryRepository } from "@open-base/core/support/inquiry/infrastructure/repositories/inquiry.repository"
import {
  type StoredInquiry,
  type InquiryChangeValue,
} from "@open-base/core/support/inquiry/domain/values/inquiry-change.value"
import { expect, test } from "vitest"
import {
  RecordInquiry,
  type InquiryChecks,
} from "@open-base/core/support/inquiry/application/record-inquiry"
import { guardOf, stateOf } from "@open-base/core/support/inquiry/test/application.test-support"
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
    requester?: NotFoundError
    assignee?: "inquiry_assignee_inactive"
    canReadEscalated?: boolean
  } = {},
) {
  const saved: Array<{ inquiry: InquiryEntity; references: readonly object[] }> = []
  const asked: string[] = []
  const context = {
    directory: repositoryFake(InquiryDirectoryAdapter, {
      findPrincipal: async (id) => {
        asked.push(`assignee:${id}`)
        return { kind: "human", accountId: zAccountId.parse(id) }
      },
      accountStatus: async () => (state.assignee ? "inactive" : "active"),
      activePrincipalGuard: () => guardOf("assignee"),
    }),
    inquiriesRepository: repositoryFake(InquiryRepository, {
      load: async () => ({ replay: state.replay ?? null, latest: state.latest ?? null }),
      readState: async () => (state.latest ? stateOf(state.latest, state.current) : null),
      save: async (inquiry: InquiryEntity, _key: string, references: readonly object[]) => {
        saved.push({ inquiry, references })
        return { id: inquiry.id, revision: inquiry.baseRevision + 1 }
      },
    }),
  }
  const preparation: InquiryChecks<WriteEffect> = {
    now,
    canReadEscalated: state.canReadEscalated ?? false,
    checkRequester: async (requester) => {
      asked.push(`requester:${requester.type}`)
      return state.requester ?? [guardOf("requester")]
    },
  }
  return { context, preparation, saved, asked }
}

test("最初の版は相手を確かめ、確かめた条件を保存と同じバッチに並べる", async () => {
  const inquiry = inquiryOf({
    requester: { type: "person", person_id: personId, contact_id: null },
    assignee_id: principalId,
  })
  const { context, preparation, saved, asked } = fake()
  expect(
    await new RecordInquiry(unitContext, { ...context, ...preparation }).execute({
      ...inquiry,
      key: "key",
    }),
  ).toEqual({
    id: inquiry.id,
    revision: 1,
  })
  expect(asked).toEqual(["requester:person", `assignee:${principalId}`])
  expect(saved[0]?.references).toEqual([guardOf("requester"), guardOf("assignee")])
  const missing = fake({ requester: new NotFoundError("person_not_found") })
  const personNotFound = await new RecordInquiry(unitContext, {
    ...missing.context,
    ...missing.preparation,
  }).execute({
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
    await new RecordInquiry(unitContext, {
      ...status.context,
      ...status.preparation,
    }).execute({
      ...nextOf(latest, { status: "in_progress" }),
      key: "key",
    }),
  ).toEqual({ id: latest.id, revision: 2 })
  expect(status.asked).toEqual([])
  const inactive = fake({ latest, assignee: "inquiry_assignee_inactive" })
  const inquiryAssigneeInactive = await new RecordInquiry(unitContext, {
    ...inactive.context,
    ...inactive.preparation,
  }).execute({
    ...nextOf(latest, { assignee_id: principalId }),
    key: "key",
  })
  expect(inquiryAssigneeInactive).toBeInstanceOf(ConflictError)
  expect(inquiryAssigneeInactive).toMatchObject({ code: "inquiry_assignee_inactive" })
  expect(inactive.saved).toEqual([])
})

test("同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する", async () => {
  const inquiry = inquiryOf()
  const { context, preparation, saved } = fake({ replay: { snapshot: inquiry, revision: 1 } })
  expect(
    await new RecordInquiry(unitContext, { ...context, ...preparation }).execute({
      ...inquiry,
      key: "key",
    }),
  ).toEqual({
    id: inquiry.id,
    revision: 1,
  })
  const idempotencyKeyReused = await new RecordInquiry(unitContext, {
    ...context,
    ...preparation,
  }).execute({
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
  const inquiryNotFound = await new RecordInquiry(unitContext, {
    ...hidden.context,
    ...hidden.preparation,
  }).execute({
    ...next,
    key: "key",
  })
  expect(inquiryNotFound).toBeInstanceOf(NotFoundError)
  expect(inquiryNotFound).toMatchObject({ code: "inquiry_not_found" })
  const allowed = fake({ latest, current: { escalated: true }, canReadEscalated: true })
  expect(
    await new RecordInquiry(unitContext, {
      ...allowed.context,
      ...allowed.preparation,
    }).execute({
      ...next,
      key: "key",
    }),
  ).toEqual({
    id: latest.id,
    revision: 2,
  })
  const erased = fake({ latest, current: { erased: true } })
  const inquiryErased = await new RecordInquiry(unitContext, {
    ...erased.context,
    ...erased.preparation,
  }).execute({
    ...next,
    key: "key",
  })
  expect(inquiryErased).toBeInstanceOf(ConflictError)
  expect(inquiryErased).toMatchObject({ code: "inquiry_erased" })
  expect([...hidden.saved, ...erased.saved]).toEqual([])
})
