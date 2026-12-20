import { describe, expect, test } from "vitest"
import {
  addDays,
  planRegulationEvent,
  type RegulationEvent,
} from "@open-base/core/governance/regulation/domain/regulation-event"
import {
  draftOf,
  establishedOf,
  owner,
} from "@open-base/core/governance/regulation/domain/regulation.test-support"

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
    expect(planRegulationEvent(id, notice, facts)).toMatchObject({
      id,
      regulation_id: established.id,
      kind: "notified",
      method: "electronic",
      occurred_on: "2027-03-25",
    })
    expect(planRegulationEvent(id, { ...notice, occurred_on: "2027-03-26" }, facts)).toBe(
      "regulation_event_in_future",
    )
    expect(planRegulationEvent(id, { ...notice, revision: 1 }, { ...facts, target: drafted })).toBe(
      "regulation_not_established",
    )
    expect(
      planRegulationEvent(
        id,
        { kind: "filed", revision: 1, occurred_on: "2027-03-25", note: null },
        { ...facts, target: drafted },
      ),
    ).toBe("regulation_not_established")
    expect(planRegulationEvent(id, notice, { ...facts, target: null })).toBe(
      "regulation_revision_not_found",
    )
    expect(planRegulationEvent(id, notice, { ...facts, head: null })).toBe("regulation_not_found")
  })

  test("意見の聴取は下書きの版にも記録できる", () => {
    expect(
      planRegulationEvent(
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
    expect(addDays("2028-03-31", -30)).toBe("2028-03-01")
    expect(planRegulationEvent(id, remind, { ...facts, today: "2028-02-29" })).toBe(
      "regulation_renewal_unavailable",
    )
    expect(planRegulationEvent(id, remind, { ...facts, today: "2028-03-01" })).toMatchObject({
      kind: "reminded",
      occurred_on: "2028-03-01",
      employee_id: owner,
    })
    expect(planRegulationEvent(id, remind, { ...facts, today: "2028-04-01" })).toBe(
      "regulation_renewal_unavailable",
    )
  })

  test("担当者の無い協定と規程、最新でない確定の版には知らせない", () => {
    const { established: plain } = establishedOf(draftOf({ renewal: null }))
    expect(
      planRegulationEvent(id, remind, {
        ...facts,
        head: plain,
        target: plain,
        today: "2028-03-10",
      }),
    ).toBe("regulation_renewal_unavailable")
    const later = { ...established, established: { ...established.established!, revision: 4 } }
    expect(planRegulationEvent(id, remind, { ...facts, head: later, today: "2028-03-10" })).toBe(
      "regulation_renewal_unavailable",
    )
  })
})

describe("誤った記録の取消", () => {
  test("取り消していない周知、届出、意見の聴取だけを、理由とともに一度だけ取り消す", () => {
    const notice = eventOf({})
    const retract = { kind: "retracted" as const, event_id: notice.id, note: "Wrong date" }
    expect(planRegulationEvent(id, retract, { ...facts, events: [notice] })).toMatchObject({
      kind: "retracted",
      revision: 2,
      retracts_id: notice.id,
      note: "Wrong date",
      occurred_on: "2027-03-25",
    })
    expect(planRegulationEvent(id, retract, facts)).toBe("regulation_event_not_found")
    const retraction = eventOf({ kind: "retracted", method: null, retracts_id: notice.id })
    expect(planRegulationEvent(id, retract, { ...facts, events: [notice, retraction] })).toBe(
      "regulation_event_not_retractable",
    )
    const reminder = eventOf({ kind: "reminded", method: null, employee_id: owner })
    expect(
      planRegulationEvent(
        id,
        { ...retract, event_id: reminder.id },
        { ...facts, events: [reminder] },
      ),
    ).toBe("regulation_event_not_retractable")
  })
})
