import { expect } from "vitest"
import type { RunningCompany } from "@tests/simulation/running-company"
import type { Json } from "@tests/simulation/simulated-company"

/**
 * 一年の後に、経理の人が製品の記録だけを読み、誰がいつ何を根拠に決めたかを答える。答えは、判断した時に筋書きが控えた内容と比べる。
 */
export async function traceDecisions(c: RunningCompany) {
  const { ask, desk, office } = c
  const read = new Map<number, Json>()
  for (const decision of desk.decisions) {
    const application = await ask(office, "company/application-requests/" + decision.id)
    expect(application, `申請 ${decision.id}`).toMatchObject({
      template_code: decision.key,
      applicant_name: decision.applicant,
      status: "approved",
      payload: decision.payload,
    })
    expect(application.workflow.approvals).toHaveLength(1)
    const approval = application.workflow.approvals[0]
    expect(approval).toMatchObject({
      approver_name: decision.approver,
      action: "approve",
      comment: decision.comment,
    })
    expect(
      new Date(Date.parse(approval.created_at) + 9 * 3_600_000).toISOString().slice(0, 10),
    ).toBe(decision.on)
    read.set(decision.id, application)
  }

  // 帳簿の一行から、計上の承認と、元になった請求書、その交付の承認までさかのぼる。
  const posted: Json[] = []
  for (let offset: number | null = 0; offset !== null; ) {
    const page: Json = await ask(
      office,
      `accounting/journals/entries?status=posted&limit=100&offset=${offset}`,
    )
    posted.push(...page.data)
    offset = page.next_offset
  }
  expect(posted.length).toBeGreaterThan(0)
  let invoices = 0
  for (const entry of posted) {
    expect(
      Object.values(read.get(entry.change.application_number)?.payload ?? {}),
      `仕訳 ${entry.id} の承認`,
    ).toContain(entry.id)
    if (entry.source?.context !== "invoice") {
      continue
    }
    const history = await ask(
      office,
      `accounting/invoices?id=${entry.source.record_id}&history=true`,
    )
    const issued = (history.data as Json[]).find((version) => version.change.type === "issued")
    expect(
      Object.values(read.get(issued?.change.application_number)?.payload ?? {}),
      `請求書 ${entry.source.record_id} の交付の承認`,
    ).toContain(entry.source.record_id)
    invoices += 1
  }

  // 業務の記録とは別に残る監査にも、同じ数の判断がある。
  const audited = await ask(
    c.boss,
    "system/audit-events?action=application.decided&outcome=succeeded&limit=1",
  )
  expect(audited.total).toBe(desk.decisions.length)

  return { decisions: desk.decisions.length, posted: posted.length, invoices }
}
