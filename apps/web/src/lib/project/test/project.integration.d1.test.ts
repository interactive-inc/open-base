import { saveCustomer } from "@open-base/core/external/counterparty/application/save-customer"
import { saveOffering } from "@open-base/core/catalog/offering/application/save-offering"
import { deleteOffering } from "@open-base/core/catalog/offering/application/delete-offering"
import { prepareOfferingUnreferenced } from "@/api/http/prepare-offering-unreferenced"
import { saveClientProject } from "@open-base/core/work/project/application/save-client-project"
import type { ClientProjectCommand } from "@open-base/core/work/project/domain/client-project-command"
import { prepareProjectAllocation } from "@/api/http/prepare-project-allocation"
import { customerCommandSchema } from "@open-base/core/external/counterparty/domain/customer-command"
import { offeringCommandSchema } from "@open-base/core/catalog/offering/domain/offering-command"
import { prepareProjectReferences } from "@/api/http/prepare-project-references"
import { CustomerRepository } from "@open-base/core/external/counterparty/infrastructure/repositories/customer.repository"
import { OfferingRepository } from "@open-base/core/catalog/offering/infrastructure/repositories/offering.repository"
import { expect, test } from "vitest"
import { createGovernanceTaskTestContext } from "@/lib/company/test/governance-task.test-support"
import { createLocalD1Database } from "@system/test/local-d1/create-local-d1-database.test-support"
import { recordExternalOrganization } from "@tests/external-subject"
import { isKnownOrganization } from "@open-base/core/external/organization/interface/queries/read-known-organization"
import { requireKnownOrganization } from "@open-base/core/external/organization/interface/queries/require-known-organization"
import { ClientProjectRepository } from "@open-base/core/work/project/infrastructure/repositories/client-project.repository"
import { clientProjectCommandSchema } from "@open-base/core/work/project/domain/client-project-command"

test("records project effort, computes forecasts, and retains corrected revisions", async () => {
  const fixture = await createGovernanceTaskTestContext(await createLocalD1Database())
  const [actor, other] = fixture.people
  if (!actor || !other) throw new Error("employee fixtures are missing")
  const repository = (person: NonNullable<typeof actor>) => {
    const checks = {
      prepareAllocation: prepareProjectAllocation(fixture.database, new Set(), "none"),
      requireReference: prepareProjectReferences(
        fixture.database,
        new Set(["counterparty:read", "offering:read"]),
        "all",
        new Date("2026-11-04T00:00:00Z"),
      ),
      requireObjective: async (): Promise<D1PreparedStatement> => {
        throw new Error("objective is not referenced")
      },
    }
    const store = new ClientProjectRepository({
      disclose: async () => {},
      audit: () => [],
      db: fixture.database,
      guards: [],
      accountId: person.accountId,
      employeeId: person.employeeId,
      requestId: crypto.randomUUID(),
      now: new Date("2026-11-04T00:00:00Z"),
    })
    return {
      list: store.list.bind(store),
      save: (command: ClientProjectCommand, key: string) =>
        saveClientProject(store, checks, command, key),
    }
  }
  const primary = repository(actor)
  const customerId = crypto.randomUUID()
  const offeringId = crypto.randomUUID()
  const projectId = crypto.randomUUID()
  const effortId = crypto.randomUUID()
  const key = crypto.randomUUID()
  const project = clientProjectCommandSchema.parse({
    id: projectId,
    kind: "project",
    expected_revision: 0,
    name: "Example Project",
    customer_id: customerId,
    offering_id: offeringId,
    owner_employee_id: actor.employeeId,
    description: "",
    status: "active",
    starts_on: null,
    due_on: null,
    planned_minutes: 120,
    remaining_minutes: 90,
    reason: "Start the project",
  })
  if (project.kind !== "project") throw new Error("project fixture is invalid")
  const catalogActor = {
    db: fixture.database,
    guards: [],
    accountId: actor.accountId,
    requestId: crypto.randomUUID(),
    now: new Date(),
    disclose: async () => {
      throw new Error("unexpected disclosure")
    },
    audit: () => [],
  }
  const customers = { customers: new CustomerRepository(catalogActor) }
  const subjects = {
    isKnownSubject: (subject: { id: string }) => isKnownOrganization(catalogActor, subject.id),
    requireKnownSubject: (subject: { id: string }) =>
      requireKnownOrganization(fixture.database, subject.id),
  }
  const subject = await recordExternalOrganization(fixture.database, actor.accountId)
  const offerings = new OfferingRepository(catalogActor)
  const customer = {
    id: customerId,
    expected_revision: 0,
    name: "Customer",
    aliases: [],
    subject,
    status: "active",
    reason: "Create",
  } as const
  const offering = {
    id: offeringId,
    expected_revision: 0,
    name: "Service",
    code: "X",
    type: "service",
    status: "active",
    reason: "Create",
  } as const
  const unavailable = "client_project_reference_unavailable"
  await expect(primary.save(project, key)).rejects.toThrow(unavailable)
  const supplier = { role: "supplier", starts_on: null, ends_on: null }
  const expired = { role: "customer", starts_on: null, ends_on: "2026-11-03" }
  await saveCustomer(
    customers,
    customerCommandSchema.parse({ ...customer, relationships: [supplier, expired] }),
    crypto.randomUUID(),
    subjects,
  )
  const withoutOffering = { ...project, offering_id: null }
  await expect(primary.save(withoutOffering, key)).rejects.toThrow(unavailable)
  const current = { role: "customer", starts_on: "2026-11-04", ends_on: "2026-11-04" }
  expect(
    customerCommandSchema.safeParse({ ...customer, relationships: [current, current] }).success,
  ).toBe(false)
  await saveCustomer(
    customers,
    customerCommandSchema.parse({
      ...customer,
      expected_revision: 1,
      relationships: [supplier, expired, current],
    }),
    crypto.randomUUID(),
    subjects,
  )
  await expect(primary.save(project, key)).rejects.toThrow(unavailable)
  await saveOffering(offerings, { ...offering, available_from: "2026-11-05" }, crypto.randomUUID())
  await expect(primary.save(project, key)).rejects.toThrow(unavailable)
  await saveOffering(
    offerings,
    { ...offering, expected_revision: 1, available_through: "2026-11-04" },
    crypto.randomUUID(),
  )
  expect(await primary.save(project, key)).toEqual({ id: projectId, revision: 1 })
  expect(await primary.save(project, key)).toEqual({ id: projectId, revision: 1 })
  await expect(primary.save({ ...project, reason: "Different command" }, key)).rejects.toThrow(
    "idempotency_key_reused",
  )
  await saveOffering(
    offerings,
    { ...offering, expected_revision: 2, status: "inactive" },
    crypto.randomUUID(),
  )
  await expect(
    primary.save({ ...project, id: crypto.randomUUID() }, crypto.randomUUID()),
  ).rejects.toThrow(unavailable)
  // 案件が指す商品・サービスは、提供を止めた後も消さない。
  expect(
    await deleteOffering(
      offerings,
      { id: offeringId, expected_revision: 3 },
      prepareOfferingUnreferenced(fixture.database),
    ),
  ).toBe("offering_referenced")
  expect(await primary.save(project, key)).toMatchObject({ revision: 1 })
  await expect(
    primary.save(
      { ...project, expected_revision: 1, customer_id: crypto.randomUUID() },
      crypto.randomUUID(),
    ),
  ).rejects.toThrow(unavailable)
  expect(
    await primary.save({ ...project, expected_revision: 1 }, crypto.randomUUID()),
  ).toMatchObject({ revision: 2 })
  const effort = clientProjectCommandSchema.parse({
    id: effortId,
    kind: "effort",
    expected_revision: 0,
    project_id: projectId,
    worked_on: "2026-11-04",
    minutes: 60,
    status: "recorded",
    reason: "Record work",
  })
  await primary.save(effort, crypto.randomUUID())
  const query = { kind: "project", id: projectId, history: false, offset: 0, limit: 10 } as const
  expect((await primary.list(query))[0]).toMatchObject({
    baseline_minutes: 120,
    actual_minutes: 60,
    forecast_minutes: 150,
    variance_minutes: 30,
  })
  const correction = clientProjectCommandSchema.parse({
    ...effort,
    expected_revision: 1,
    status: "void",
    reason: "Remove duplicate work",
  })
  await expect(repository(other).save(correction, crypto.randomUUID())).rejects.toThrow(
    "client_project_write_conflict",
  )
  const attempts = await Promise.allSettled([
    primary.save(correction, crypto.randomUUID()),
    primary.save(correction, crypto.randomUUID()),
  ])
  expect(attempts.filter((attempt) => attempt.status === "fulfilled")).toHaveLength(1)
  expect((await primary.list(query))[0]).toMatchObject({ actual_minutes: 0, forecast_minutes: 90 })
  expect(
    await primary.list({ ...query, id: effortId, kind: "effort", history: true }),
  ).toMatchObject([
    { revision: 2, status: "void" },
    { revision: 1, status: "recorded" },
  ])
})

test("参照の新規指定には台帳ごとの有効化と参照権限が必要", async () => {
  const db = await createLocalD1Database()
  const id = crypto.randomUUID()
  for (const [kind, context] of [
    ["customer", "counterparty"],
    ["offering", "offering"],
  ] as const) {
    const permission = new Set([context + ":read"])
    for (const check of [
      prepareProjectReferences(db, permission, "none", new Date("2026-11-04T00:00:00Z")),
      prepareProjectReferences(db, new Set(), "all", new Date("2026-11-04T00:00:00Z")),
    ]) {
      expect(() => check(kind, id)).toThrow("project_reference_forbidden")
    }
    expect(() =>
      prepareProjectReferences(db, permission, context, new Date("2026-11-04T00:00:00Z"))(kind, id),
    ).not.toThrow()
  }
})

test("価格期間はプランと通貨ごとに重複を拒否する", () => {
  const offering = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "Plan",
    code: "S",
    type: "service",
    status: "active",
    reason: "Create",
  }
  const price = {
    currency: "JPY",
    amount_minor: 1000,
    starts_on: "2026-01-01",
    ends_on: "2026-03-31",
  }
  const plan = { id: crypto.randomUUID(), name: "Basic", prices: [price] }
  const valid = (value: unknown) => offeringCommandSchema.safeParse(value).success
  expect(valid({ ...offering, plans: [plan, plan] })).toBe(false)
  expect(
    valid({ ...offering, available_from: "2026-03-01", available_through: "2026-01-01" }),
  ).toBe(false)
  for (const [starts_on, expected] of [
    ["2026-03-31", false],
    ["2026-04-01", true],
  ] as const) {
    expect(
      valid({
        ...offering,
        plans: [{ ...plan, prices: [price, { ...price, starts_on, ends_on: null }] }],
      }),
    ).toBe(expected)
  }
  expect(
    valid({ ...offering, plans: [{ ...plan, prices: [price, { ...price, currency: "USD" }] }] }),
  ).toBe(true)
})
