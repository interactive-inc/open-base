import { ApplicationError, ConflictError } from "@open-base/core/lib/errors"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import { createContext } from "@open-base/core/lib/database/create-context"
import { RecordCustomer } from "@open-base/core/party/counterparty/application/record-customer"
import { RecordOffering } from "@open-base/core/catalog/offering/application/record-offering"
import { DeleteOffering } from "@open-base/core/catalog/offering/application/delete-offering"
import { IsOfferingReferencedByProjects } from "@open-base/core/delivery/project/interface/queries/is-offering-referenced-by-projects"
import { RecordClientProject } from "@open-base/core/delivery/project/application/record-client-project"
import { IsOfferingActive } from "@open-base/core/catalog/offering/interface/queries/is-offering-active"
import { IsPartyActive } from "@open-base/core/party/counterparty/interface/queries/is-party-active"
import { counterpartyInputSchema } from "@/api/http/external/counterparty-input"
import { offeringInputSchema } from "@/api/http/catalog/offering-input"
import { CustomerRepository } from "@open-base/core/party/counterparty/infrastructure/repositories/customer.repository"
import { OfferingRepository } from "@open-base/core/catalog/offering/infrastructure/repositories/offering.repository"
import { PriceListRepository } from "@open-base/core/catalog/offering/infrastructure/repositories/price-list.repository"
import { expect, test } from "vitest"
import { employedApiFixture } from "@tests/employed-api"
import { createGovernanceTaskTestContext } from "@tests/company/governance-task.test-support"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { recordExternalOrganization } from "@tests/external-subject"
import { ProjectReferenceSourceValue } from "@open-base/core/delivery/project/domain/values/project-reference-source.value"
import { ClientProjectRepository } from "@open-base/core/delivery/project/infrastructure/repositories/client-project.repository"
import { projectInputSchema } from "@/api/http/work/project-input"
import type { z } from "zod"

test("records project effort, computes forecasts, and retains corrected revisions", async () => {
  const fixture = await createGovernanceTaskTestContext(await createLocalD1Database())
  const [actor, other] = fixture.people
  if (!actor || !other) {
    throw new Error("employee fixtures are missing")
  }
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
    const store = new ClientProjectRepository(c)
    return {
      list: store.list.bind(store),
      save: async (command: z.infer<typeof projectInputSchema>, key: string) =>
        new RecordClientProject(c, { clientProjectRepository: store }).execute({
          ...command,
          areNewMembersActive: true,
          key,
          today: "2026-11-04",
          customerSource: new ProjectReferenceSourceValue({ external: null }),
          offeringSource: new ProjectReferenceSourceValue({ external: null }),
          isCustomerActive:
            command.kind === "project" &&
            (await new IsPartyActive(c).execute({
              id: command.customer_id,
              role: "customer",
              date: "2026-11-04",
            })),
          isOfferingActive:
            command.kind === "project" &&
            command.offering_id !== null &&
            (await new IsOfferingActive(c).execute({
              id: command.offering_id,
              date: "2026-11-04",
            })),
          isOpportunityKnown: false,
          isOpportunityCancelled: false,
          isObjectiveVisible: false,
          orderLine: null,
        }),
    }
  }
  const primary = repository(actor)
  const customerId = crypto.randomUUID()
  const offeringId = crypto.randomUUID()
  const projectId = crypto.randomUUID()
  const effortId = crypto.randomUUID()
  const key = crypto.randomUUID()
  const project = projectInputSchema.parse({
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
    work_items: [],
    reason: "Start the project",
  })
  if (project.kind !== "project") {
    throw new Error("project fixture is invalid")
  }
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
  const recorder = withRevisionAccess(createContext(catalogActor.db), catalogActor)
  const customers = {
    customersRepository: new CustomerRepository(recorder),
  }
  const subject = await recordExternalOrganization(fixture.database, actor.accountId)
  const offerings = new OfferingRepository(
    withRevisionAccess(createContext(catalogActor.db), catalogActor),
  )
  const priceLists = new PriceListRepository(createContext(catalogActor.db))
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
  const customerInactive = "project_customer_inactive"
  const offeringInactive = "project_offering_inactive"
  expect(await primary.save(project, key)).toMatchObject({
    constructor: ConflictError,
    code: customerInactive,
  })
  const supplier = { role: "supplier", starts_on: null, ends_on: null }
  const expired = { role: "customer", starts_on: null, ends_on: "2026-11-03" }
  await new RecordCustomer(createContext(catalogActor.db), {
    ...customers,
  }).execute({
    ...counterpartyInputSchema.parse({
      ...customer,
      relationships: [supplier, expired],
    }),
    key: crypto.randomUUID(),
    isSubjectKnown: true,
    isOwnerActive: false,
  })
  const withoutOffering = { ...project, offering_id: null }
  expect(await primary.save(withoutOffering, key)).toMatchObject({
    constructor: ConflictError,
    code: customerInactive,
  })
  const current = { role: "customer", starts_on: "2026-11-04", ends_on: "2026-11-04" }
  expect(
    counterpartyInputSchema.safeParse({
      ...customer,
      relationships: [current, current],
    }).success,
  ).toBe(false)
  await new RecordCustomer(createContext(catalogActor.db), {
    ...customers,
  }).execute({
    ...counterpartyInputSchema.parse({
      ...customer,
      expected_revision: 1,
      relationships: [supplier, expired, current],
    }),
    key: crypto.randomUUID(),
    isSubjectKnown: true,
    isOwnerActive: false,
  })
  expect(await primary.save(project, key)).toMatchObject({
    constructor: ConflictError,
    code: offeringInactive,
  })
  await new RecordOffering(createContext(catalogActor.db), {
    offeringRepository: offerings,
    priceListRepository: priceLists,
  }).execute({
    ...offering,
    available_from: "2026-11-05",
    key: crypto.randomUUID(),
  })
  expect(await primary.save(project, key)).toMatchObject({
    constructor: ConflictError,
    code: offeringInactive,
  })
  await new RecordOffering(createContext(catalogActor.db), {
    offeringRepository: offerings,
    priceListRepository: priceLists,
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
    priceListRepository: priceLists,
  }).execute({
    ...offering,
    expected_revision: 2,
    status: "inactive",
    key: crypto.randomUUID(),
  })
  expect(
    await primary.save({ ...project, id: crypto.randomUUID() }, crypto.randomUUID()),
  ).toMatchObject({ constructor: ConflictError, code: offeringInactive })
  // 案件が指す商品・サービスは、提供を止めた後も消さない。
  const referenced = await new DeleteOffering(createContext(catalogActor.db), {
    offeringRepository: offerings,
  }).execute({
    id: offeringId,
    expected_revision: 3,
    isReferenced: await new IsOfferingReferencedByProjects(createContext(fixture.database)).execute(
      { offeringId },
    ),
  })
  expect(referenced).toBeInstanceOf(ConflictError)
  expect(referenced).toMatchObject({ code: "offering_referenced" })
  expect(await primary.save(project, key)).toMatchObject({ revision: 1 })
  expect(
    await primary.save(
      { ...project, expected_revision: 1, customer_id: crypto.randomUUID() },
      crypto.randomUUID(),
    ),
  ).toMatchObject({ constructor: ConflictError, code: customerInactive })
  expect(
    await primary.save({ ...project, expected_revision: 1 }, crypto.randomUUID()),
  ).toMatchObject({ revision: 2 })
  const effort = projectInputSchema.parse({
    id: effortId,
    kind: "effort",
    expected_revision: 0,
    project_id: projectId,
    work_item_id: null,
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
  const correction = projectInputSchema.parse({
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
  const reads = ["counterparty:read", "offering:read"]
  const send = async (features: string, permissions: string[]) => {
    const { call, person } = await employedApiFixture(
      "/",
      features,
      ["project:read", "project:write", ...permissions],
      0,
    )
    return call("work/projects", {
      id: crypto.randomUUID(),
      kind: "project",
      expected_revision: 0,
      name: "Example Project",
      customer_id: crypto.randomUUID(),
      offering_id: crypto.randomUUID(),
      owner_employee_id: person.employeeId,
      description: "",
      status: "active",
      starts_on: null,
      due_on: null,
      planned_minutes: null,
      remaining_minutes: null,
      work_items: [],
    })
  }
  for (const [features, permissions] of [
    ["project,offering", reads],
    ["project,counterparty", reads],
    ["project,counterparty,offering", ["offering:read"]],
    ["project,counterparty,offering", ["counterparty:read"]],
  ] as const) {
    const response = await send(features, [...permissions])
    expect(response.status).toBe(403)
    expect(await response.text()).toContain("project_reference_forbidden")
  }
  // 権限があれば、無い取引先を理由に断る。
  const missing = await send("project,counterparty,offering", reads)
  expect(missing.status).toBe(409)
  expect(await missing.text()).toContain("project_customer_inactive")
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
