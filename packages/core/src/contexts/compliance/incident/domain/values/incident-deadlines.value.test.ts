import { describe, expect, test } from "vitest"
import {
  addDays,
  computeIncidentDeadlines,
  incidentCandidatesOf,
  openIncidentDeadlines,
} from "@open-base/core/compliance/incident/domain/values/incident-deadlines.value"
import { incidentDeadlineRuleOn } from "@open-base/core/compliance/incident/domain/catalogs/incident-deadline-rule.catalog"
import {
  dateOf,
  incidentOf,
  reportOf,
} from "@open-base/core/compliance/incident/domain/incident.test-support"

const deadlinesOf = (
  extra: Parameters<typeof incidentOf>[0] = {},
  reports: ReturnType<typeof reportOf>[] = [],
  gdprApplies = false,
) => computeIncidentDeadlines({ incident: incidentOf(extra), reports, gdprApplies, dateOf })

describe("報告の期限", () => {
  test("確報は知った日を1日目として30日目で、日曜なら月曜へ送る。速報は3から5日後の目安", () => {
    // 2027-04-10は土曜。30日目の2027-05-09は日曜。
    const deadlines = deadlinesOf()
    expect(deadlines.rule?.id).toBe("2024-04-01")
    expect(deadlines.preliminary).toEqual({
      basis: "guidance",
      from_on: "2027-04-13",
      to_on: "2027-04-15",
      met_at: null,
    })
    expect(deadlines.final).toEqual({
      basis: "law",
      days: 30,
      statutory_on: "2027-05-09",
      due_on: "2027-05-10",
      met_at: null,
    })
    expect(deadlines.gdpr).toBeNull()
  })

  test("不正の目的のおそれがあれば60日目にする", () => {
    const deadlines = deadlinesOf({
      categories: {
        special_care: false,
        financial_damage: false,
        unlawful_purpose: true,
        over_thousand: false,
      },
    })
    expect(deadlines.final).toMatchObject({ days: 60, statutory_on: "2027-06-08" })
    expect(deadlines.final?.due_on).toBe("2027-06-08")
  })

  test("知った日は会社の暦日で数え、年末年始の閉庁日を越えて送る", () => {
    // 日本の時刻で2027-12-01の早朝。30日目の12月30日は閉庁日で、1月1日と2日は土日、1月3日も閉庁日。
    const deadlines = deadlinesOf({ discovered_at: "2027-11-30T16:00:00.000Z" })
    expect(deadlines.final).toMatchObject({ statutory_on: "2027-12-30", due_on: "2028-01-04" })
    expect(deadlines.preliminary).toMatchObject({ from_on: "2027-12-04", to_on: "2027-12-06" })
  })

  test("知った日で規則の版を選び、報告の義務の前の日には期限を示さない", () => {
    expect(incidentDeadlineRuleOn("2023-01-01")?.id).toBe("2022-04-01")
    expect(incidentDeadlineRuleOn("2024-03-31")?.id).toBe("2022-04-01")
    expect(incidentDeadlineRuleOn("2024-04-01")?.id).toBe("2024-04-01")
    const before = deadlinesOf({ discovered_at: "2022-03-01T00:00:00.000Z" })
    expect(before).toMatchObject({ rule: null, preliminary: null, final: null, gdpr: null })
  })

  test("GDPRは設定で当てるときだけ、知ってから72時間後を示す", () => {
    const deadlines = deadlinesOf({}, [], true)
    expect(deadlines.gdpr).toEqual({
      basis: "law",
      rule: "2018-05-25",
      due_at: "2027-04-13T01:00:00.000Z",
      due_on: "2027-04-13",
      met_at: null,
    })
  })

  test("送った記録で期限を満たし、確報は速報を兼ね、訂正された記録は数えない", () => {
    const incident = incidentOf()
    const wrong = reportOf(incident.id, {
      kind: "final_report",
      sent_at: "2027-04-11T00:00:00.000Z",
    })
    const fixed = reportOf(incident.id, {
      kind: "final_report",
      sent_at: "2027-04-12T00:00:00.000Z",
      corrects_id: wrong.id,
    })
    const gdpr = reportOf(incident.id, {
      kind: "gdpr_notification",
      sent_at: "2027-04-11T05:00:00.000Z",
    })
    const deadlines = computeIncidentDeadlines({
      incident,
      reports: [wrong, fixed, gdpr],
      gdprApplies: true,
      dateOf,
    })
    expect(deadlines.preliminary?.met_at).toBe("2027-04-12T00:00:00.000Z")
    expect(deadlines.final?.met_at).toBe("2027-04-12T00:00:00.000Z")
    expect(deadlines.gdpr?.met_at).toBe("2027-04-11T05:00:00.000Z")
    expect(openIncidentDeadlines(deadlines)).toEqual([])
    expect(openIncidentDeadlines(deadlinesOf({}, [], true)).map((item) => item.deadline)).toEqual([
      "preliminary",
      "final",
      "gdpr",
    ])
  })
})

test("報告が要るかもしれない目印は記録した区分と1,000人を超える見込みから立て、判定はしない", () => {
  const none = incidentOf()
  expect(incidentCandidatesOf(none).may_need_report).toBe(false)
  expect(
    incidentCandidatesOf({ ...none, affected_people: { estimate: 1001, basis: "Rows exported" } }),
  ).toMatchObject({ over_thousand: true, may_need_report: true })
  expect(
    incidentCandidatesOf({ ...none, affected_people: { estimate: 1000, basis: "Rows exported" } })
      .may_need_report,
  ).toBe(false)
  expect(
    incidentCandidatesOf({ ...none, categories: { ...none.categories, special_care: true } }),
  ).toMatchObject({ special_care: true, may_need_report: true })
})

test("暦日に日数を足す", () => {
  expect(addDays("2028-02-28", 1)).toBe("2028-02-29")
  expect(addDays("2027-12-31", 1)).toBe("2028-01-01")
})
