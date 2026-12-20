import { expect, test } from "vitest"
import {
  saveInquiry,
  type InquiryPreparation,
} from "@open-base/core/support/inquiry/application/save-inquiry"
import {
  guardOf,
  stateOf,
} from "@open-base/core/support/inquiry/application/application.test-support"
import type { InquiryEntity } from "@open-base/core/support/inquiry/domain/entities/inquiry.entity"
import type { InquiryCommand } from "@open-base/core/support/inquiry/domain/inquiry-command"
import {
  inquiryOf,
  nextOf,
  now,
  personId,
  principalId,
} from "@open-base/core/support/inquiry/domain/inquiry.test-support"
import type { InquiryState } from "@open-base/core/support/inquiry/infrastructure/repositories/inquiry.repository"

function fake(
  state: {
    latest?: InquiryCommand
    replay?: { snapshot: InquiryCommand; revision: number }
    current?: Partial<Omit<InquiryState, "inquiry">>
    requester?: "person_not_found"
    assignee?: "inquiry_assignee_inactive"
    canReadEscalated?: boolean
  } = {},
) {
  const saved: Array<{ inquiry: InquiryEntity; references: readonly D1PreparedStatement[] }> = []
  const asked: string[] = []
  const context = {
    inquiries: {
      load: async () => ({ replay: state.replay ?? null, latest: state.latest ?? null }),
      readState: async () => (state.latest ? stateOf(state.latest, state.current) : null),
      save: async (
        inquiry: InquiryEntity,
        _key: string,
        references: readonly D1PreparedStatement[],
      ) => {
        saved.push({ inquiry, references })
        return { id: inquiry.snapshot.id, revision: inquiry.snapshot.expected_revision + 1 }
      },
    },
  }
  const preparation: InquiryPreparation = {
    now,
    canReadEscalated: state.canReadEscalated ?? false,
    checkRequester: async (requester) => {
      asked.push(`requester:${requester.type}`)
      return state.requester ?? [guardOf("requester")]
    },
    checkAssignee: async (id) => {
      asked.push(`assignee:${id}`)
      return state.assignee ?? [guardOf("assignee")]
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
  expect(await saveInquiry(context, inquiry, "key", preparation)).toEqual({
    id: inquiry.id,
    revision: 1,
  })
  expect(asked).toEqual(["requester:person", `assignee:${principalId}`])
  expect(saved[0]?.references).toEqual([guardOf("requester"), guardOf("assignee")])
  const missing = fake({ requester: "person_not_found" })
  expect(await saveInquiry(missing.context, inquiry, "key", missing.preparation)).toBe(
    "person_not_found",
  )
  expect(missing.saved).toEqual([])
})

test("後の版は相手を確かめ直さず、担当者が替わったときだけ主体を確かめる", async () => {
  const latest = inquiryOf()
  const status = fake({ latest })
  expect(
    await saveInquiry(
      status.context,
      nextOf(latest, { status: "in_progress" }),
      "key",
      status.preparation,
    ),
  ).toEqual({ id: latest.id, revision: 2 })
  expect(status.asked).toEqual([])
  const inactive = fake({ latest, assignee: "inquiry_assignee_inactive" })
  expect(
    await saveInquiry(
      inactive.context,
      nextOf(latest, { assignee_id: principalId }),
      "key",
      inactive.preparation,
    ),
  ).toBe("inquiry_assignee_inactive")
  expect(inactive.saved).toEqual([])
})

test("同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する", async () => {
  const inquiry = inquiryOf()
  const { context, preparation, saved } = fake({ replay: { snapshot: inquiry, revision: 1 } })
  expect(await saveInquiry(context, inquiry, "key", preparation)).toEqual({
    id: inquiry.id,
    revision: 1,
  })
  expect(await saveInquiry(context, { ...inquiry, reason: "Other" }, "key", preparation)).toBe(
    "idempotency_key_reused",
  )
  expect(saved).toEqual([])
})

test("引き上げた事案の問い合わせは読める人にだけ見え、消去した問い合わせには版を足さない", async () => {
  const latest = inquiryOf()
  const next = nextOf(latest, { status: "in_progress" })
  const hidden = fake({ latest, current: { escalated: true } })
  expect(await saveInquiry(hidden.context, next, "key", hidden.preparation)).toBe(
    "inquiry_not_found",
  )
  const allowed = fake({ latest, current: { escalated: true }, canReadEscalated: true })
  expect(await saveInquiry(allowed.context, next, "key", allowed.preparation)).toEqual({
    id: latest.id,
    revision: 2,
  })
  const erased = fake({ latest, current: { erased: true } })
  expect(await saveInquiry(erased.context, next, "key", erased.preparation)).toBe("inquiry_erased")
  expect([...hidden.saved, ...erased.saved]).toEqual([])
})
