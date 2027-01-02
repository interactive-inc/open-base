import { expect, test } from "vitest"
import { traceDecisions } from "@tests/simulation/decision-trail"
import { documentedStages, START } from "@tests/simulation/lifecycles"
import { runWholesaler } from "@tests/simulation/wholesaler"

test("卸の会社は、分納、分割請求、返品、棚卸を含む一年を通し、在庫、売掛、買掛、帳簿が筋書きと一致する", async () => {
  const company = await runWholesaler(START)
  expect([...company.stages].toSorted()).toEqual(documentedStages("卸"))
  await traceDecisions(company)
}, 600_000)
