import { expect } from "vitest"
import type { employedApiFixture } from "@tests/employed-api"

type Api = Awaited<ReturnType<typeof employedApiFixture>>

/** 商談の段階を一つ登録し、登録した内容を返す。省くと、確度10の進行中の段階にする。 */
export async function registerOpportunityStage(
  call: Api["call"],
  extra: Readonly<{
    name?: string
    outcome?: "open" | "won" | "lost"
    probability?: number
    position?: number
  }> = {},
) {
  const stage = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "First meeting",
    outcome: "open",
    probability: 10,
    position: 1,
    status: "active",
    ...extra,
  }
  expect((await call("commerce/opportunities/stages", stage)).status).toBe(200)
  return stage
}
