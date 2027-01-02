import { expect, test } from "vitest"
import { traceDecisions } from "@tests/simulation/decision-trail"
import { documentedStages, START } from "@tests/simulation/lifecycles"
import { runProductionStudio } from "@tests/simulation/production-studio"

test("受託制作の会社は、入社から再雇用まで、商談から入金まで、締めの解除から翌期の回収までを一年通し、帳簿と判断の根拠が筋書きと一致する", async () => {
  const company = await runProductionStudio(START)
  expect([...company.stages].toSorted()).toEqual(documentedStages("制作"))
  await traceDecisions(company)
}, 600_000)
