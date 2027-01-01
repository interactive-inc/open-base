import { expect } from "vitest"
import { employedApiFixture } from "@tests/employed-api"
import { createAttachmentStorage } from "@tests/attachment-storage"

export function addDays(date: string, days: number) {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86400000).toISOString().slice(0, 10)
}

export async function setupRecruitment(
  permissions = ["recruitment:read", "recruitment:write"],
  features = "recruitment",
) {
  const storage = createAttachmentStorage()
  const api = await employedApiFixture("/", features, permissions, 0, storage.env)
  const today = api.fixture.at.toISOString().slice(0, 10)
  const selector = String(api.person.employeeId)
  const other = api.fixture.people[1]!
  /** 採用の権限を持つが、選考に関わらない人。 */
  const outsider = async (keys = ["recruitment:read", "recruitment:write"]) => {
    const role = crypto.randomUUID()
    await api.db.batch([
      api.db
        .prepare(
          "INSERT INTO system_iam_roles(id,key,kind,name,created_at,updated_at) VALUES(?,'custom:outsider','custom','Outsider',0,0)",
        )
        .bind(role),
      api.db
        .prepare(
          "INSERT INTO system_role_bindings(id,account_id,role_id,created_at) VALUES(?,?,?,0)",
        )
        .bind(crypto.randomUUID(), other.accountId, role),
      ...keys.map((key) =>
        api.db
          .prepare("INSERT INTO system_iam_role_permissions(role_id,permission_key) VALUES(?,?)")
          .bind(role, key),
      ),
    ])
    return other
  }
  const conditions = {
    employer: "Example Company",
    duties: "Customer support",
    duties_scope: "Duties set by the company",
    work_place: "Head office",
    work_place_scope: "Offices set by the company",
    contract: { type: "indefinite" },
    part_time: false,
    dispatch: false,
    trial_period: null,
    hours: "9:00 to 18:00 with a one hour break",
    holidays: "Saturdays and Sundays",
    wages: "Monthly salary of 250000 yen",
    insurance: "Employment, workers' accident, health and pension insurance",
    smoking: "No smoking indoors",
    non_regular: null,
  }
  const posting = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "Support specialist",
    conditions,
    stages: ["Documents", "Interview"],
    selectors: [selector],
    retention_days: 30,
    status: "open",
    change: { type: "opened" },
    reason: "Open a position",
  }
  const application = (fields: Record<string, unknown> = {}) => ({
    id: crypto.randomUUID(),
    expected_revision: 0,
    posting_id: posting.id,
    posting_revision: 1,
    candidate_id: crypto.randomUUID(),
    candidate: {
      name: "Example Candidate",
      email: "candidate@example.com",
      phone: null,
      note: null,
    },
    applied_on: addDays(today, -300),
    stage: "Documents",
    status: "screening",
    evaluations: [] as unknown[],
    offer: null as unknown,
    response: null as unknown,
    closed_on: null as string | null,
    handover: null as unknown,
    change: { type: "applied" } as Record<string, unknown>,
    reason: "Received",
    ...fields,
  })
  type Application = ReturnType<typeof application>
  const step = (
    previous: Application,
    change: Record<string, unknown>,
    fields: Record<string, unknown> = {},
  ): Application => ({
    ...previous,
    ...fields,
    expected_revision: previous.expected_revision + 1,
    change,
    reason: "Step",
  })
  const list = async (path: string, query = "", as = api.person) => {
    const response = await api.call(path + query, undefined, undefined, undefined, undefined, as)
    expect(response.status).toBe(200)
    const body: { data: Record<string, unknown>[] } = await response.json()
    return body.data
  }
  return {
    ...api,
    today,
    selector,
    outsider,
    conditions,
    posting,
    application,
    step,
    list,
    storage,
  }
}
