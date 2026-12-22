import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { createContext } from "@open-base/core/lib/database/create-context"
import { RecordCustomer } from "@open-base/core/external/counterparty/application/record-customer"
import { RecordOffering } from "@open-base/core/catalog/offering/application/record-offering"
import { DeleteOffering } from "@open-base/core/catalog/offering/application/delete-offering"
import { offeringDeletionGuards } from "@/api/http/catalog/offering-deletion-guards"
import { RecordClientProject } from "@open-base/core/work/project/application/record-client-project"
import type { ClientProjectChange } from "@open-base/core/work/project/domain/values/client-project-change.value"
import { readOrderAllocation } from "@/api/http/commerce/read-order-allocation"
import { CustomerChangeValue } from "@open-base/core/external/counterparty/domain/values/customer-change.value"
import { offeringInputSchema } from "@open-base/core/catalog/offering/interface/offering-input"
import { projectReferences } from "@/api/http/work/project-references"
import { CustomerRepository } from "@open-base/core/external/counterparty/infrastructure/repositories/customer.repository"
import { OfferingRepository } from "@open-base/core/catalog/offering/infrastructure/repositories/offering.repository"
import { expect, test } from "vitest"
import { createGovernanceTaskTestContext } from "@/lib/company/test/governance-task.test-support"
import { createLocalD1Database } from "@system/test/local-d1/create-local-d1-database.test-support"
import { recordExternalOrganization } from "@tests/external-subject"
import { IsKnownOrganization } from "@open-base/core/external/organization/interface/queries/read-known-organization"
import { RequireKnownOrganization } from "@open-base/core/external/organization/interface/queries/require-known-organization"
import { ClientProjectRepository } from "@open-base/core/work/project/infrastructure/repositories/client-project.repository"
import { ClientProjectChangeValue } from "@open-base/core/work/project/domain/values/client-project-change.value"

test("records project effort, computes forecasts, and retains corrected revisions", async () => {
  const fixture = await createGovernanceTaskTestContext(await createLocalD1Database())
  const [actor, other] = fixture.people
  if (!actor || !other) throw new Error("employee fixtures are missing")
  const repository = (person: NonNullable<typeof actor>) => {
    const c = withRevisionAccess(createContext(fixture.database), {
      disclose: async () => {},
      audit: () => [],
      db: fixture.database,
      guards: [],
      accountId: person.accountId,
      employeeId: person.employeeId,
      requestId: crypto.randomUUID(),
      now: new Date("2026-11-04T00:00:00Z"),
    })
    const checks = {
      usesExternalReferences: false,
      readAllocation: readOrderAllocation(createContext(fixture.database), new Set(), "none"),
      requireReference: projectReferences(
        c,
        new Set(["counterparty:read", "offering:read"]),
        "all",
        new Date("2026-11-04T00:00:00Z"),
      ),
      requireObjective: async (): Promise<D1PreparedStatement> => {
        throw new Error("objective is not referenced")
      },
    }
    const store = new ClientProjectRepository(c)
    return {
      list: store.list.bind(store),
      save: (command: ClientProjectChange, key: string) =>
        new RecordClientProject(c, {
          clientProjectRepository: store,
          checks,
        }).execute({ ...command, key }),
    }
  }
  const primary = repository(actor)
  const customerId = crypto.randomUUID()
  const offeringId = crypto.randomUUID()
  const projectId = crypto.randomUUID()
  const effortId = crypto.randomUUID()
  const key = crypto.randomUUID()
  const project = ClientProjectChangeValue.schema.parse({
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
  const customers = {
    customersRepository: new CustomerRepository(
      withRevisionAccess(createContext(catalogActor.db), catalogActor),
    ),
  }
  const subjects = {
    isKnownSubject: (subject: { id: string }) =>
      new IsKnownOrganization(
        withRevisionAccess(createContext(catalogActor.db), catalogActor),
      ).execute({ id: subject.id }),
    requireKnownSubject: (subject: { id: string }) =>
      new RequireKnownOrganization(createContext(fixture.database)).execute({ id: subject.id }),
  }
  const subject = await recordExternalOrganization(fixture.database, actor.accountId)
  const offerings = new OfferingRepository(
    withRevisionAccess(createContext(catalogActor.db), catalogActor),
  )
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
  expect(await primary.save(project, key)).toMatchObject({
    constructor: ConflictError,
    code: unavailable,
  })
  const supplier = { role: "supplier", starts_on: null, ends_on: null }
  const expired = { role: "customer", starts_on: null, ends_on: "2026-11-03" }
  await new RecordCustomer(createContext(catalogActor.db), {
    ...customers,
    ...subjects,
  }).execute({
    ...CustomerChangeValue.schema.parse({
      ...customer,
      relationships: [supplier, expired],
    }),
    key: crypto.randomUUID(),
  })
  const withoutOffering = { ...project, offering_id: null }
  expect(await primary.save(withoutOffering, key)).toMatchObject({
    constructor: ConflictError,
    code: unavailable,
  })
  const current = { role: "customer", starts_on: "2026-11-04", ends_on: "2026-11-04" }
  expect(
    CustomerChangeValue.schema.safeParse({
      ...customer,
      relationships: [current, current],
    }).success,
  ).toBe(false)
  await new RecordCustomer(createContext(catalogActor.db), {
    ...customers,
    ...subjects,
  }).execute({
    ...CustomerChangeValue.schema.parse({
      ...customer,
      expected_revision: 1,
      relationships: [supplier, expired, current],
    }),
    key: crypto.randomUUID(),
  })
  expect(await primary.save(project, key)).toMatchObject({
    constructor: ConflictError,
    code: unavailable,
  })
  await new RecordOffering(createContext(catalogActor.db), {
    offeringRepository: offerings,
  }).execute({
    ...offering,
    available_from: "2026-11-05",
    key: crypto.randomUUID(),
  })
  expect(await primary.save(project, key)).toMatchObject({
    constructor: ConflictError,
    code: unavailable,
  })
  await new RecordOffering(createContext(catalogActor.db), {
    offeringRepository: offerings,
  }).execute({
    ...offering,
    expected_revision: 1,
    available_through: "2026-11-04",
    key: crypto.randomUUID(),
  })
  expect(await primary.save(project, key)).toEqual({ id: projectId, revision: 1 })
  expect(await primary.save(project, key)).toEqual({ id: projectId, revision: 1 })
  expect(await primary.save({ ...project, reason: "Different command" }, key)).toMatchObject({
    constructor: ConflictError,
    code: "idempotency_key_reused",
  })
  await new RecordOffering(createContext(catalogActor.db), {
    offeringRepository: offerings,
  }).execute({
    ...offering,
    expected_revision: 2,
    status: "inactive",
    key: crypto.randomUUID(),
  })
  expect(
    await primary.save({ ...project, id: crypto.randomUUID() }, crypto.randomUUID()),
  ).toMatchObject({ constructor: ConflictError, code: unavailable })
  // 案件が指す商品・サービスは、提供を止めた後も消さない。
  const referenced = await new DeleteOffering(createContext(catalogActor.db), {
    offeringRepository: offerings,
    unreferenced: offeringDeletionGuards(createContext(fixture.database)),
  }).execute({ id: offeringId, expected_revision: 3 })
  expect(referenced).toBeInstanceOf(ConflictError)
  expect(referenced).toMatchObject({ code: "offering_referenced" })
  expect(await primary.save(project, key)).toMatchObject({ revision: 1 })
  expect(
    await primary.save(
      { ...project, expected_revision: 1, customer_id: crypto.randomUUID() },
      crypto.randomUUID(),
    ),
  ).toMatchObject({ constructor: ConflictError, code: unavailable })
  expect(
    await primary.save({ ...project, expected_revision: 1 }, crypto.randomUUID()),
  ).toMatchObject({ revision: 2 })
  const effort = ClientProjectChangeValue.schema.parse({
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
  const correction = ClientProjectChangeValue.schema.parse({
    ...effort,
    expected_revision: 1,
    status: "void",
    reason: "Remove duplicate work",
  })
  expect(await repository(other).save(correction, crypto.randomUUID())).toMatchObject({
    constructor: ConflictError,
    code: "client_project_write_conflict",
  })
  const attempts = await Promise.all([
    primary.save(correction, crypto.randomUUID()),
    primary.save(correction, crypto.randomUUID()),
  ])
  expect(attempts.filter((attempt) => !(attempt instanceof ApplicationError))).toHaveLength(1)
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
  const c = createContext(db)
  const id = crypto.randomUUID()
  for (const [kind, context] of [
    ["customer", "counterparty"],
    ["offering", "offering"],
  ] as const) {
    const permission = new Set([context + ":read"])
    for (const check of [
      projectReferences(c, permission, "none", new Date("2026-11-04T00:00:00Z")),
      projectReferences(c, new Set(), "all", new Date("2026-11-04T00:00:00Z")),
    ]) {
      expect(() => check(kind, id)).toThrow("project_reference_forbidden")
    }
    expect(() =>
      projectReferences(c, permission, context, new Date("2026-11-04T00:00:00Z"))(kind, id),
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
  const valid = (value: unknown) => offeringInputSchema.safeParse(value).success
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
