import { expect, test } from "vitest"
import { employedApiFixture } from "@tests/employed-api"
import { createAttachmentStorage } from "@tests/attachment-storage"
import { prepareReview } from "@tests/prepare-review"
import { purchasePayment } from "@tests/accounting/purchase-payment.test-support"

test("同じ発注の検収、支払承認と分割支払を経て、未払残が試算表と一致する", async () => {
  const storage = createAttachmentStorage()
  const api = await employedApiFixture(
    "/",
    "counterparty,organization,journal",
    [
      "counterparty:read",
      "counterparty:write",
      "organization:read",
      "journal:read",
      "journal:write",
      "journal:chart",
    ],
    0,
    storage.env,
  )
  const journal = await prepareReview(api.fixture, api.call, "journal_review")
  const cash = await api.call("accounting/journals/accounts", {
    id: crypto.randomUUID(),
    expected_revision: 0,
    code: "100",
    name: "Cash",
    category: "asset",
    valid_from: "2020-01-01",
    valid_until: null,
    sub_accounts: [],
    status: "active",
    change: { type: "registered" },
    reason: "Register",
  })
  expect(cash.status).toBe(200)
  await purchasePayment({ ...api, storage }, journal)
})
