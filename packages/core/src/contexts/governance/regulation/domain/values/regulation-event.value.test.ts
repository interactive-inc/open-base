import { ConflictError, NotFoundError } from "@open-base/core/lib/errors"
import { describe, expect, test } from "vitest"
import {
  regulationEventRules,
  type RegulationEvent,
} from "@open-base/core/governance/regulation/lib/regulation-event-rules"
import {
  draftOf,
  establishedOf,
  owner,
} from "@open-base/core/governance/regulation/test/regulation.test-support"

const { drafted, established } = establishedOf()
const facts = { head: established, target: established, events: [], today: "2027-03-25" }
const id = crypto.randomUUID()

const eventOf = (extra: Partial<RegulationEvent>): RegulationEvent => ({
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
    expect(regulationEventRules.planRegulationEvent(id, notice, facts)).toMatchObject({
      id,
      regulation_id: established.id,
      kind: "notified",
      method: "electronic",
      occurred_on: "2027-03-25",
    })
    const regulationEventInFuture = regulationEventRules.planRegulationEvent(
      id,
      { ...notice, occurred_on: "2027-03-26" },
      facts,
    )
    expect(regulationEventInFuture).toBeInstanceOf(ConflictError)
    expect(regulationEventInFuture).toMatchObject({ code: "regulation_event_in_future" })
    const regulationNotEstablished = regulationEventRules.planRegulationEvent(
      id,
      { ...notice, revision: 1 },
      { ...facts, target: drafted },
    )
    expect(regulationNotEstablished).toBeInstanceOf(ConflictError)
    expect(regulationNotEstablished).toMatchObject({ code: "regulation_not_established" })
    const regulationNotEstablished2 = regulationEventRules.planRegulationEvent(
      id,
      { kind: "filed", revision: 1, occurred_on: "2027-03-25", note: null },
      { ...facts, target: drafted },
    )
    expect(regulationNotEstablished2).toBeInstanceOf(ConflictError)
    expect(regulationNotEstablished2).toMatchObject({ code: "regulation_not_established" })
    const regulationRevisionNotFound = regulationEventRules.planRegulationEvent(id, notice, {
      ...facts,
      target: null,
    })
    expect(regulationRevisionNotFound).toBeInstanceOf(NotFoundError)
    expect(regulationRevisionNotFound).toMatchObject({ code: "regulation_revision_not_found" })
    const regulationNotFound = regulationEventRules.planRegulationEvent(id, notice, {
      ...facts,
      head: null,
    })
    expect(regulationNotFound).toBeInstanceOf(NotFoundError)
    expect(regulationNotFound).toMatchObject({ code: "regulation_not_found" })
  })

  test("意見の聴取は下書きの版にも記録できる", () => {
    expect(
      regulationEventRules.planRegulationEvent(
        id,
        { kind: "consulted", revision: 1, occurred_on: "2027-03-10", note: "No objection" },
        { ...facts, target: drafted },
      ),
    ).toMatchObject({ kind: "consulted", revision: 1, note: "No objection", method: null })
  })
})

describe("更新の担当者に知らせる", () => {
  const remind = { kind: "reminded" as const, revision: 2, note: null }

  test("最後に確定した協定の版で、終了日の notice_days 日前から終了日までだけ担当者あてに足す", () => {
    expect(regulationEventRules.addDays("2028-03-31", -30)).toBe("2028-03-01")
    const regulationRenewalUnavailable = regulationEventRules.planRegulationEvent(id, remind, {
      ...facts,
      today: "2028-02-29",
    })
    expect(regulationRenewalUnavailable).toBeInstanceOf(ConflictError)
    expect(regulationRenewalUnavailable).toMatchObject({ code: "regulation_renewal_unavailable" })
    expect(
      regulationEventRules.planRegulationEvent(id, remind, { ...facts, today: "2028-03-01" }),
    ).toMatchObject({
      kind: "reminded",
      occurred_on: "2028-03-01",
      employee_id: owner,
    })
    const regulationRenewalUnavailable2 = regulationEventRules.planRegulationEvent(id, remind, {
      ...facts,
      today: "2028-04-01",
    })
    expect(regulationRenewalUnavailable2).toBeInstanceOf(ConflictError)
    expect(regulationRenewalUnavailable2).toMatchObject({ code: "regulation_renewal_unavailable" })
  })

  test("担当者の無い協定と規程、最新でない確定の版には知らせない", () => {
    const { established: plain } = establishedOf(draftOf({ renewal: null }))
    const regulationRenewalUnavailable = regulationEventRules.planRegulationEvent(id, remind, {
      ...facts,
      head: plain,
      target: plain,
      today: "2028-03-10",
    })
    expect(regulationRenewalUnavailable).toBeInstanceOf(ConflictError)
    expect(regulationRenewalUnavailable).toMatchObject({ code: "regulation_renewal_unavailable" })
    const later = { ...established, established: { ...established.established!, revision: 4 } }
    const regulationRenewalUnavailable2 = regulationEventRules.planRegulationEvent(id, remind, {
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
    expect(
      regulationEventRules.planRegulationEvent(id, retract, { ...facts, events: [notice] }),
    ).toMatchObject({
      kind: "retracted",
      revision: 2,
      retracts_id: notice.id,
      note: "Wrong date",
      occurred_on: "2027-03-25",
    })
    const regulationEventNotFound = regulationEventRules.planRegulationEvent(id, retract, facts)
    expect(regulationEventNotFound).toBeInstanceOf(NotFoundError)
    expect(regulationEventNotFound).toMatchObject({ code: "regulation_event_not_found" })
    const retraction = eventOf({ kind: "retracted", method: null, retracts_id: notice.id })
    const regulationEventNotRetractable = regulationEventRules.planRegulationEvent(id, retract, {
      ...facts,
      events: [notice, retraction],
    })
    expect(regulationEventNotRetractable).toBeInstanceOf(ConflictError)
    expect(regulationEventNotRetractable).toMatchObject({
      code: "regulation_event_not_retractable",
    })
    const reminder = eventOf({ kind: "reminded", method: null, employee_id: owner })
    const regulationEventNotRetractable2 = regulationEventRules.planRegulationEvent(
      id,
      { ...retract, event_id: reminder.id },
      { ...facts, events: [reminder] },
    )
    expect(regulationEventNotRetractable2).toBeInstanceOf(ConflictError)
    expect(regulationEventNotRetractable2).toMatchObject({
      code: "regulation_event_not_retractable",
    })
  })
})
