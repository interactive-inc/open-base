import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { describe, expect, test } from "vitest"
import { RegulationEventEntity } from "@open-base/core/governance/regulation/domain/entities/regulation-event.entity"
import {
  draftOf,
  establishedOf,
  owner,
} from "@open-base/core/governance/regulation/test/regulation.test-support"

const { drafted, established } = establishedOf()
const id = crypto.randomUUID()
const now = new Date("2027-03-25T00:00:00.000Z")
const facts = { head: established, target: established, events: [], today: "2027-03-25", now, id }

const eventOf = (extra: Partial<ConstructorParameters<typeof RegulationEventEntity>[0]>) =>
  new RegulationEventEntity({
    id: crypto.randomUUID(),
    regulation_id: established.id,
    revision: 2,
    kind: "notified",
    occurred_on: "2027-03-20",
    method: "posting",
    note: null,
    employee_id: null,
    retracts_id: null,
    recorded_at: "2027-03-20T00:00:00.000Z",
    ...extra,
  })

describe("周知と届出と意見の聴取", () => {
  test("周知と届出は確定の版だけに、今日までの日付で記録する", () => {
    const notice = {
      kind: "notified" as const,
      revision: 2,
      occurred_on: "2027-03-25",
      method: "electronic" as const,
      note: "Shared drive",
    }
    expect(RegulationEventEntity.record(notice, facts)).toMatchObject({
      id,
      regulation_id: established.id,
      kind: "notified",
      method: "electronic",
      occurred_on: "2027-03-25",
    })
    const regulationEventInFuture = RegulationEventEntity.record(
      { ...notice, occurred_on: "2027-03-26" },
      facts,
    )
    expect(regulationEventInFuture).toBeInstanceOf(ConflictError)
    expect(regulationEventInFuture).toMatchObject({ code: "regulation_event_in_future" })
    const regulationNotEstablished = RegulationEventEntity.record(
      { ...notice, revision: 1 },
      { ...facts, target: drafted },
    )
    expect(regulationNotEstablished).toBeInstanceOf(ConflictError)
    expect(regulationNotEstablished).toMatchObject({ code: "regulation_not_established" })
    const regulationNotEstablished2 = RegulationEventEntity.record(
      { kind: "filed", revision: 1, occurred_on: "2027-03-25", note: null },
      { ...facts, target: drafted },
    )
    expect(regulationNotEstablished2).toBeInstanceOf(ConflictError)
    expect(regulationNotEstablished2).toMatchObject({ code: "regulation_not_established" })
    const regulationRevisionNotFound = RegulationEventEntity.record(notice, {
      ...facts,
      target: null,
    })
    expect(regulationRevisionNotFound).toBeInstanceOf(NotFoundError)
    expect(regulationRevisionNotFound).toMatchObject({ code: "regulation_revision_not_found" })
    const regulationNotFound = RegulationEventEntity.record(notice, {
      ...facts,
      head: null,
    })
    expect(regulationNotFound).toBeInstanceOf(NotFoundError)
    expect(regulationNotFound).toMatchObject({ code: "regulation_not_found" })
  })

  test("意見の聴取は下書きの版にも記録できる", () => {
    expect(
      RegulationEventEntity.record(
        { kind: "consulted", revision: 1, occurred_on: "2027-03-10", note: "No objection" },
        { ...facts, target: drafted },
      ),
    ).toMatchObject({ kind: "consulted", revision: 1, note: "No objection", method: null })
  })
})

describe("更新の担当者に知らせる", () => {
  const remind = { kind: "reminded" as const, revision: 2, note: null }

  test("最後に確定した協定の版で、終了日の notice_days 日前から終了日までだけ担当者あてに足す", () => {
    expect(established.isRenewalDueOn("2028-02-29")).toBe(false)
    expect(established.isRenewalDueOn("2028-03-01")).toBe(true)
    const regulationRenewalUnavailable = RegulationEventEntity.record(remind, {
      ...facts,
      today: "2028-02-29",
    })
    expect(regulationRenewalUnavailable).toBeInstanceOf(ConflictError)
    expect(regulationRenewalUnavailable).toMatchObject({ code: "regulation_renewal_unavailable" })
    expect(RegulationEventEntity.record(remind, { ...facts, today: "2028-03-01" })).toMatchObject({
      kind: "reminded",
      occurred_on: "2028-03-01",
      employee_id: owner,
    })
    const regulationRenewalUnavailable2 = RegulationEventEntity.record(remind, {
      ...facts,
      today: "2028-04-01",
    })
    expect(regulationRenewalUnavailable2).toBeInstanceOf(ConflictError)
    expect(regulationRenewalUnavailable2).toMatchObject({ code: "regulation_renewal_unavailable" })
  })

  test("担当者の無い協定と規程、最新でない確定の版には知らせない", () => {
    const { established: plain } = establishedOf(draftOf({ renewal: null }))
    const regulationRenewalUnavailable = RegulationEventEntity.record(remind, {
      ...facts,
      head: plain,
      target: plain,
      today: "2028-03-10",
    })
    expect(regulationRenewalUnavailable).toBeInstanceOf(ConflictError)
    expect(regulationRenewalUnavailable).toMatchObject({ code: "regulation_renewal_unavailable" })
    const { established: later } = establishedOf(
      draftOf({
        id: established.id,
        expected_revision: 2,
        effective_from: "2028-04-01",
        effective_until: "2029-03-31",
        amendment_summary: "Renew",
      }),
      established,
    )
    const regulationRenewalUnavailable2 = RegulationEventEntity.record(remind, {
      ...facts,
      head: later,
      today: "2028-03-10",
    })
    expect(regulationRenewalUnavailable2).toBeInstanceOf(ConflictError)
    expect(regulationRenewalUnavailable2).toMatchObject({ code: "regulation_renewal_unavailable" })
  })
})

describe("誤った記録の取消", () => {
  test("取り消していない周知、届出、意見の聴取だけを、理由とともに一度だけ取り消す", () => {
    const notice = eventOf({})
    const retract = { kind: "retracted" as const, event_id: notice.id, note: "Wrong date" }
    expect(RegulationEventEntity.record(retract, { ...facts, events: [notice] })).toMatchObject({
      kind: "retracted",
      revision: 2,
      retracts_id: notice.id,
      note: "Wrong date",
      occurred_on: "2027-03-25",
    })
    const regulationEventNotFound = RegulationEventEntity.record(retract, facts)
    expect(regulationEventNotFound).toBeInstanceOf(NotFoundError)
    expect(regulationEventNotFound).toMatchObject({ code: "regulation_event_not_found" })
    const retraction = eventOf({ kind: "retracted", method: null, retracts_id: notice.id })
    const regulationEventNotRetractable = RegulationEventEntity.record(retract, {
      ...facts,
      events: [notice, retraction],
    })
    expect(regulationEventNotRetractable).toBeInstanceOf(ConflictError)
    expect(regulationEventNotRetractable).toMatchObject({
      code: "regulation_event_not_retractable",
    })
    const reminder = eventOf({ kind: "reminded", method: null, employee_id: owner })
    const regulationEventNotRetractable2 = RegulationEventEntity.record(
      { ...retract, event_id: reminder.id },
      { ...facts, events: [reminder] },
    )
    expect(regulationEventNotRetractable2).toBeInstanceOf(ConflictError)
    expect(regulationEventNotRetractable2).toMatchObject({
      code: "regulation_event_not_retractable",
    })
  })
})

test("従業員が読んで確認する版は、確定していて、取り消していない周知のある版だけにする", () => {
  const notice = eventOf({})
  expect(established.isNoticed([notice])).toBe(true)
  for (const events of [
    [],
    [eventOf({ kind: "filed", method: null })],
    [eventOf({ revision: 3 })],
    [notice, eventOf({ kind: "retracted", method: null, retracts_id: notice.id })],
  ]) {
    expect(established.isNoticed(events)).toBe(false)
  }
  expect(drafted.isNoticed([eventOf({ revision: 1 })])).toBe(false)
})

const stored = {
  id: "id",
  regulation_id: "rule",
  revision: 2,
  kind: "notified",
  occurred_on: "2026-01-01",
  method: "posting",
  note: null,
  employee_id: null,
  retracts_id: null,
  recorded_at: "2026-01-01T00:00:00Z",
} as const
const event = new RegulationEventEntity(stored)

test("周知の再送では対象、版、日付、方法とメモを照合する", () => {
  const command = {
    kind: stored.kind,
    revision: stored.revision,
    occurred_on: stored.occurred_on,
    method: stored.method,
    note: null,
  }
  expect(event.records(command, "rule")).toBe(true)
  expect(event.records(command, "other")).toBe(false)
  expect(event.records({ ...command, revision: 1 }, "rule")).toBe(false)
  expect(event.records({ ...command, occurred_on: "2026-01-02" }, "rule")).toBe(false)
  expect(event.records({ ...command, method: "delivery" }, "rule")).toBe(false)
  expect(event.records({ ...command, note: "訂正" }, "rule")).toBe(false)
})
test("通知では保存時に決まる日付を照合しない", () => {
  expect(
    new RegulationEventEntity({ ...stored, kind: "reminded", method: null }).records(
      { kind: "reminded", revision: 2, note: null },
      "rule",
    ),
  ).toBe(true)
})
test("取消の再送では取り消す記録を照合する", () => {
  const retraction = new RegulationEventEntity({
    ...stored,
    kind: "retracted",
    retracts_id: "original",
    method: null,
    note: "訂正",
  })
  const command = { kind: "retracted", event_id: "original", note: "訂正" } as const
  expect(retraction.records(command, "rule")).toBe(true)
  expect(retraction.records({ ...command, event_id: "other" }, "rule")).toBe(false)
})
