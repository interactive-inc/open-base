import { describe, expect, test } from "vitest"
import { Hono } from "hono"
import { hc } from "hono/client"
import { GET } from "./company.capabilities"

describe("GET /company/capabilities", () => {
  test("portable Company coreの全能力を安定した順序で公開する", async () => {
    const app = new Hono().get("/company/capabilities", ...GET)
    const request = (
      input: Parameters<typeof app.request>[0],
      init?: Parameters<typeof app.request>[1],
    ) => app.request(input, init)
    const client = hc<typeof app>("http://company.test", { fetch: request })

    const response = await client.company.capabilities.$get()

    expect(response.status).toBe(200)
    expect(await response.json()).toEqual({
      apiVersion: "company/v1",
      capabilities: [
        "account-employee-link",
        "authority-scope",
        "collective-body",
        "collective-body-membership",
        "company-profile",
        "employee",
        "employment",
        "grade",
        "grade-assignment",
        "job",
        "legal-entity",
        "organization",
        "organizational-office",
        "organizational-authority",
        "office-assignment",
        "officer",
        "person",
        "person-external-account",
        "personnel-action",
        "position",
        "responsibility",
        "responsibility-assignment",
        "site",
        "workplace",
      ],
    })
  })
})
