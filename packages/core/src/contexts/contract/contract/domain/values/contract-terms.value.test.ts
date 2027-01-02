import { expect, test } from "vitest"
import { ContractTermsValue } from "@open-base/core/contract/contract/domain/values/contract-terms.value"

type Version = ConstructorParameters<typeof ContractTermsValue>[0]["versions"][number]

const monthly = (amount: number) => JSON.stringify({ method: "recurring", amount_minor: amount })

/** 2027年度の一年契約。前の版に、変わる項目だけを重ねて次の版を作る。 */
const history = (...changes: readonly Partial<Version>[]) =>
  new ContractTermsValue({
    versions: changes.reduce<readonly Version[]>(
      (versions, change) => [
        ...versions,
        { ...versions.at(-1)!, ...change, revision: versions.length + 1 },
      ],
      [
        {
          revision: 1,
          status: "active",
          change: { type: "concluded" },
          counterparty_id: "customer",
          counterparty_role: "customer",
          concluded_on: "2027-04-01",
          starts_on: "2027-04-01",
          ends_on: "2028-03-31",
          terminated_on: null,
          pricing: monthly(100),
        },
      ],
    ),
  })

const renewed = {
  change: { type: "renewed" },
  starts_on: "2028-04-01",
  ends_on: "2029-03-31",
}

test("先に決めた更新は、次の期間の初日まで今の期間の条件を変えない", () => {
  const terms = history(renewed)
  expect(terms.over("2028-03-01", "2028-03-31")?.revision).toBe(1)
  expect(terms.over("2028-04-01", "2028-04-30")?.revision).toBe(2)
  expect(terms.over("2028-03-15", "2028-04-14")).toBeNull()
  expect(terms.agreesWith(1, "2028-03-01", "2028-03-31")).toBe(true)
  expect(terms.agreesWith(2, "2028-03-01", "2028-03-31")).toBe(false)
})

test("変更した額は効力の生じる日から効き、またがる期間は一つの額に決まらない", () => {
  const terms = history({
    change: { type: "amended", effective_on: "2027-10-01" },
    pricing: monthly(120),
  })
  expect(terms.over("2027-09-01", "2027-09-30")?.pricing).toBe(monthly(100))
  expect(terms.over("2027-10-01", "2027-10-31")?.pricing).toBe(monthly(120))
  expect(terms.over("2027-09-15", "2027-10-14")).toBeNull()
  expect(terms.agreesWith(1, "2027-10-01", "2027-10-31")).toBe(false)
})

test("額を変えない変更をまたぐ期間は、どちらの版でも指せる", () => {
  const terms = history({ change: { type: "amended", effective_on: "2027-09-15" } })
  expect(terms.agreesWith(1, "2027-09-01", "2027-09-30")).toBe(true)
  expect(terms.agreesWith(2, "2027-09-01", "2027-09-30")).toBe(true)
})

test("解約を先に記録しても、解約の日までは条件が続く", () => {
  const terms = history({
    change: { type: "terminated" },
    status: "terminated",
    terminated_on: "2027-11-30",
  })
  expect(terms.agreesWith(1, "2027-11-01", "2027-11-30")).toBe(true)
  expect(terms.over("2027-12-01", "2027-12-31")).toBeNull()
  expect(terms.over("2027-11-15", "2027-12-14")).toBeNull()
})

test("訂正は、直した条件を初めから置き換え、直す前の版を指せなくする", () => {
  const terms = history({ change: { type: "corrected" }, pricing: monthly(90) })
  expect(terms.over("2027-04-01", "2027-04-30")?.pricing).toBe(monthly(90))
  expect(terms.agreesWith(1, "2027-04-01", "2027-04-30")).toBe(false)

  const later = history(
    { change: { type: "amended", effective_on: "2027-10-01" }, pricing: monthly(120) },
    { change: { type: "corrected" }, pricing: monthly(130) },
  )
  expect(later.over("2027-09-01", "2027-09-30")?.pricing).toBe(monthly(100))
  expect(later.over("2027-10-01", "2027-10-31")?.pricing).toBe(monthly(130))
})

test("締結前と取消した契約の条件は、どの日にも効かない", () => {
  expect(history({ status: "voided" }).over("2027-04-01", "2027-04-30")).toBeNull()
  const draft = history().over("2027-03-01", "2027-03-31")
  expect(draft).toBeNull()
})
