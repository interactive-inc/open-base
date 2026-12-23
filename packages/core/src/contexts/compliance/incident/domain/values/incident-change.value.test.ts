import { IncidentChange } from "@open-base/core/compliance/incident/domain/values/incident-change.value"
import { IncidentEntryChange } from "@open-base/core/compliance/incident/domain/values/incident-entry-change.value"
import { IncidentJudgmentChange } from "@open-base/core/compliance/incident/domain/values/incident-judgment-change.value"
import { IncidentReportChange } from "@open-base/core/compliance/incident/domain/values/incident-report-change.value"
import { expect, test } from "vitest"
import {
  entryOf,
  incidentOf,
  judgmentOf,
  reportOf,
} from "@open-base/core/compliance/incident/test/incident.test-support"

test("事故の題名は前後の空白を除き、発見者の記述は原文を保つ", () => {
  const incident = new IncidentChange(
    incidentOf({ title: "  Title  ", discoverer: { type: "text", description: "  Source  " } }),
  )
  expect(incident.title).toBe("Title")
  expect(incident.discoverer).toEqual({ type: "text", description: "  Source  " })
  expect(Object.isFrozen(incident)).toBe(true)
})

test("経過と判定は同じ根拠を二度受け付けない", () => {
  const id = incidentOf().id
  const item = { type: "audit_event" as const, id }
  const evidence = [item, item]
  expect(() => new IncidentEntryChange(entryOf(id, { evidence }))).toThrow("duplicate")
  expect(() => new IncidentJudgmentChange(judgmentOf(id, { evidence }))).toThrow("duplicate")
})

test("根拠の重複は参照元の種類と識別子の組み合わせで判定する", () => {
  const id = incidentOf().id
  const audit = { type: "audit_event" as const, id: "abc" }
  const reordered = { id: "abc", type: "audit_event" as const }
  const observed = { id: "abc", type: "observability" as const }
  for (const build of [
    (evidence: (typeof audit | typeof observed)[]) =>
      new IncidentEntryChange(entryOf(id, { evidence })),
    (evidence: (typeof audit | typeof observed)[]) =>
      new IncidentJudgmentChange(judgmentOf(id, { evidence })),
  ]) {
    expect(() => build([audit, reordered])).toThrow("duplicate")
    expect(build([audit, observed]).evidence).toHaveLength(2)
    expect(() => build([{ ...audit, id: "a b" }])).toThrow("no whitespace")
  }
})

test("報告の記録には本文のハッシュとして小文字の16進数64桁を要求する", () => {
  const id = incidentOf().id
  expect(
    () =>
      new IncidentReportChange(
        reportOf(id, { content: { type: "text_hash", sha256: "A".repeat(64) } }),
      ),
  ).toThrow()
  expect(new IncidentReportChange(reportOf(id)).incident_id).toBe(id)
})
