import { expect, test } from "vitest"
import { openBooks } from "@tests/simulation/books-desk"
import { openDesk } from "@tests/simulation/company-desk"
import { START } from "@tests/simulation/lifecycles"
import { openSimulatedCompany } from "@tests/simulation/simulated-company"

test("一人だけの会社は下書きまで作れるが、承認が必須の計上と締めは、二人目が入社するまで進まない", async () => {
  const company = await openSimulatedCompany({
    name: "Example 個人",
    founder: "代表",
    starts: START + "-01",
    fiscalYearStartMonth: 4,
    features: ["all"],
  })
  const desk = openDesk(company)
  const books = openBooks(company, desk)
  const owner = company.founder
  await books.chart(owner)
  await desk.procedure("journal_review", [owner])
  await books.draft(owner, "出資", [
    ["debit", "100", 1_000],
    ["credit", "300", 1_000],
  ])
  const [draft] = await books.drafts(owner)
  await expect(books.post(owner, owner, draft!)).rejects.toThrow("workflow_unresolvable")

  const clerk = await desk.hire("E002", "経理")
  const role = await desk.role("custom:books", "経理", [
    "journal:read",
    "journal:write",
    "journal:close",
    "employee:read",
  ])
  await desk.assign(clerk, role)
  await company.goTo(START + "-01", "10:00")
  await books.post(clerk, owner, draft!)
  await company.goTo("2030-05-01")
  await books.closeMonth(clerk, owner, START)
  const balances = await books.balances(owner, START + "-01", "2030-04-30")
  expect(balances("100")).toBe(1_000)
  await expect(books.closeMonth(owner, owner, "2030-05")).rejects.toThrow("workflow_unresolvable")
})
