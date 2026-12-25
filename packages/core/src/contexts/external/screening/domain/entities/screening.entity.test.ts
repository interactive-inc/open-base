import { expect, test } from "vitest"
import { ConflictError } from "@open-base/core/lib/errors"
import { ScreeningEntity } from "@open-base/core/external/screening/domain/entities/screening.entity"
import { ScreeningChangeValue } from "@open-base/core/external/screening/domain/values/screening-change.value"
import {
  cleared,
  screeningOf,
} from "@open-base/core/external/screening/test/screening.test-support"

type Fields = Parameters<typeof screeningOf>[0]

const subject = { type: "organization" as const, id: crypto.randomUUID() }
const id = crypto.randomUUID()
const today = "2027-04-10"
const versionOf = (extra: Fields) =>
  new ScreeningChangeValue(screeningOf({ id, subject, ...extra }))
const entityOf = (extra: Fields) => new ScreeningEntity({ version: versionOf(extra) })
const refused = (code: string) => ({ constructor: ConflictError, code })

const requested = { status: "requested" } as const
const cancelled = { status: "cancelled" } as const

test("最初の版は、依頼か、頼まれずに行った確認の結果だけを受ける", () => {
  expect(ScreeningEntity.open(versionOf(requested), today)).toMatchObject({ revision: 1 })
  expect(ScreeningEntity.open(versionOf(cleared), today)).toMatchObject({ revision: 1 })
  expect(ScreeningEntity.open(versionOf(cancelled), today)).toMatchObject(
    refused("invalid_screening_transition"),
  )
  expect(ScreeningEntity.open(versionOf({ expected_revision: 1 }), today)).toMatchObject(
    refused("screening_revision_conflict"),
  )
})

test("結果を付けた後は依頼に戻さず、直すか取り消し、取り消した後は版を足さない", () => {
  for (const [from, to, allowed] of [
    [requested, requested, true],
    [requested, cleared, true],
    [requested, cancelled, true],
    [cleared, { ...cleared, result: "concern" }, true],
    [cleared, cancelled, true],
    [cleared, requested, false],
    [cancelled, requested, false],
    [cancelled, cleared, false],
    [cancelled, cancelled, false],
  ] as const) {
    expect(entityOf(from).change(versionOf({ ...to, expected_revision: 1 }), today)).toMatchObject(
      allowed ? { revision: 2 } : refused("invalid_screening_transition"),
    )
  }
})

test("確認した日は、記録する日より後にしない", () => {
  for (const [checked_on, allowed] of [
    [today, true],
    ["2027-04-11", false],
  ] as const) {
    const expected = refused("screening_checked_in_future")
    expect(ScreeningEntity.open(versionOf({ ...cleared, checked_on }), today)).toMatchObject(
      allowed ? { revision: 1 } : expected,
    )
    expect(
      entityOf(requested).change(
        versionOf({ ...cleared, checked_on, expected_revision: 1 }),
        today,
      ),
    ).toMatchObject(allowed ? { revision: 2 } : expected)
  }
})

test("相手は変えず、読んだ版が古ければ断る", () => {
  for (const extra of [
    { subject: { type: "organization" as const, id: crypto.randomUUID() } },
    { subject: { type: "person" as const, id: subject.id } },
  ]) {
    expect(
      entityOf(requested).change(versionOf({ ...cleared, expected_revision: 1, ...extra }), today),
    ).toMatchObject(refused("screening_subject_fixed"))
  }
  expect(entityOf(requested).change(versionOf({ expected_revision: 2 }), today)).toMatchObject(
    refused("screening_revision_conflict"),
  )
})
