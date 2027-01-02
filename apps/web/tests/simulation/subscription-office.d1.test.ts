import { expect, test } from "vitest"
import { traceDecisions } from "@tests/simulation/decision-trail"
import { documentedStages, START } from "@tests/simulation/lifecycles"
import { runSubscriptionOffice } from "@tests/simulation/subscription-office"

test("保守の会社は、契約の更新、値上げ、解約を先に記録しても、効力の日に合わせて請求し、一年の帳簿が筋書きと一致する", async () => {
  const company = await runSubscriptionOffice(START)
  expect([...company.stages].toSorted()).toEqual(documentedStages("保守"))
  await traceDecisions(company)
}, 600_000)
