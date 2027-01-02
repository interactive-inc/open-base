import { billingPlanOf } from "@open-base/core/accounting/billing/test/billing-plan.test-support"
import { revenueScheduleOf } from "@open-base/core/accounting/revenue/test/revenue-schedule.test-support"
import { saleRecords } from "@tests/accounting/sale-records"
import { expect, test, vi } from "vitest"
import { captureMethod } from "@tests/capture-method"
import { EmployedActorAuthorization } from "@open-base/core/company/organization/interface/queries/employed-actor-authorization"
import type { z } from "zod"
import type { fileLinkSchema } from "@/api/http/knowledge/file-link.schema"
import { campaignOf } from "@open-base/core/marketing/campaign/test/campaign.test-support"
import { leadOf } from "@open-base/core/marketing/lead/test/lead.test-support"
import { createAttachmentStorage } from "@tests/attachment-storage"
import { deleteRecord } from "@tests/delete-record"
import { employedApiFixture } from "@tests/employed-api"
import { recordExternalOrganization } from "@tests/external-subject"
import { grantPermissions } from "@tests/grant-permissions"
import { registerOpportunityStage } from "@tests/register-opportunity-stage"

const root = "knowledge/files"

type Json = Record<string, unknown>
type Link = z.infer<typeof fileLinkSchema>
type Row = Json & { id: string; revision: number; links: ReadonlyArray<Json & Link> }

/** ほかの業務の記録の最初の版。どれも、ほかの記録を指さない形にする。 */
const records = {
  person: ["external/people", { name: "Example", kana: null, status: "active" }],
  lead: ["marketing/leads", leadOf()],
  campaign: ["marketing/campaigns", campaignOf()],
  equipment: [
    "asset/equipment",
    {
      tag: "UNIT-1",
      kind: "equipment",
      action: "register",
      name: "Display",
      location: "Office",
      holder_id: null,
      due_on: null,
    },
  ],
} as const

async function setup(permissions: string[], features = "all,screening") {
  const storage = createAttachmentStorage()
  const api = await employedApiFixture("/", features, permissions, 1, storage.env)
  const { db, person, fixture } = api

  type Options = { as?: typeof person; key?: string; features?: string; method?: "PUT" | "DELETE" }

  const answer = async (path: string, body?: unknown, options: Options = {}) => {
    const response = await api.call(
      path,
      body,
      options.key,
      options.features,
      undefined,
      options.as,
      undefined,
      {},
      options.method,
    )
    return { status: response.status, ...((await response.json()) as Json) }
  }

  const upload = (content: string, owner = person, contentType?: string) =>
    storage.store(db, {
      ownerAccountId: owner.accountId,
      name: contentType ? "proposal.txt" : "proposal.pdf",
      contentType,
      content,
      at: fixture.at,
    })

  /** ほかの業務の記録を、その入口から登録する。 */
  const register = async (path: string, body: Json) => {
    const id = crypto.randomUUID()
    expect(await answer(path, { ...body, id, expected_revision: 0 })).toMatchObject({
      status: 200,
    })
    return id
  }

  const recordOf = async (type: keyof typeof records): Promise<Link> => ({
    type,
    id: await register(records[type][0], records[type][1]),
  })

  /** 組織は、権限が無くても置けるように表へ直に入れる。 */
  const organizationOf = async (): Promise<Link> => recordExternalOrganization(db, person.accountId)

  const fileOf = async (links: ReadonlyArray<Link>, name = "Proposal") => ({
    id: crypto.randomUUID(),
    expected_revision: 0,
    name,
    ...(await upload(`${name} ${crypto.randomUUID()}`)),
    links,
  })

  const save = (body: Json, options?: Options) => answer(root, body, options)

  const saved = async (links: ReadonlyArray<Link>, name?: string) => {
    const file = await fileOf(links, name)
    expect(await save(file)).toEqual({ status: 200, id: file.id, revision: 1 })
    return file
  }

  const list = async (query: string, options?: Options) => {
    const page = await answer(`${root}?${query}`, undefined, options)
    expect(page, JSON.stringify(page)).toMatchObject({ status: 200 })
    return (page as unknown as { data: Row[] }).data
  }

  const linkTo = (method: "PUT" | "DELETE", id: string, link: Link, options?: Options) =>
    answer(`${root}/${id}/links/${link.type}/${link.id}`, undefined, { ...options, method })

  const remove = async (id: string, revision: number, as = person) => {
    const removed = await deleteRecord(api.call, `${root}/${id}`, revision, as)
    return { status: removed.status, ...removed.body }
  }

  const colleague = async (index: number, granted: string[]) => {
    const person = fixture.people[index]!
    await grantPermissions(db, person.accountId, granted)
    return person
  }

  const audits = async (action: string) => {
    const rows = await db
      .prepare(
        "SELECT target_type,target_id,before_json,after_json,metadata_json FROM system_audit_events WHERE action=? ORDER BY rowid",
      )
      .bind(action)
      .all<Record<string, string | null>>()
    return rows.results
  }

  return {
    ...api,
    answer,
    upload,
    register,
    recordOf,
    organizationOf,
    fileOf,
    save,
    saved,
    list,
    linkTo,
    remove,
    colleague,
    audits,
  }
}

const refused = (status: number, error: string) => ({ status, error })
const both = ["organization:read", "organization:write", "person:read", "person:write"]

test("作り、差し替え、題名を直すたびに版を残し、記録に付いたファイルは最新の版で、一つのファイルは全ての版で読める", async () => {
  const { person, organizationOf, recordOf, saved, save, upload, list, audits } = await setup(both)
  const customer = await organizationOf()
  const contact = await recordOf("person")
  const file = await saved([customer, contact])
  await saved([contact], "Other")
  const replacement = { ...(await upload("second")), file_name: "proposal.pdf" }
  const second = { ...file, expected_revision: 1, ...replacement, links: undefined }
  expect(await save(second)).toEqual({ status: 200, id: file.id, revision: 2 })
  expect(await save({ ...second, expected_revision: 2, name: "Final" })).toMatchObject({
    status: 200,
    revision: 3,
  })
  const linked = { linked_by_account_id: person.accountId, linked_at: expect.any(String) }
  const links = expect.arrayContaining([
    { ...customer, ...linked },
    { ...contact, ...linked },
  ])
  expect(await list(`link=organization:${customer.id}`)).toEqual([
    {
      id: file.id,
      record_id: file.id,
      revision: 3,
      name: "Final",
      ...replacement,
      links,
      actor_account_id: person.accountId,
      recorded_at: expect.any(String),
      request_id: expect.any(String),
    },
  ])
  expect((await list(`link=person:${contact.id}`)).map((row) => row.name).sort()).toEqual([
    "Final",
    "Other",
  ])
  expect(await list(`id=${file.id}&history=true`)).toMatchObject([
    { revision: 3, name: "Final", sha256: replacement.sha256 },
    { revision: 2, name: "Proposal", sha256: replacement.sha256 },
    { revision: 1, name: "Proposal", sha256: file.sha256 },
  ])
  expect(await list(`id=${file.id}`)).toMatchObject([{ revision: 3, links }])
  // 監査には識別子と版だけを残し、題名とファイル名を残さない。
  const logs = [...(await audits("file.record.saved")), ...(await audits("file.records.read"))]
  expect(logs.length).toBeGreaterThan(4)
  expect(JSON.stringify(logs)).not.toMatch(/Proposal|Final|proposal\.pdf/)
})

test("検索は今読めるファイルの最新の版だけを返し、読めない付け先や検索語を監査に残さない", async () => {
  const { organizationOf, recordOf, saved, save, list, answer, colleague, audits, linkTo } =
    await setup(both)
  const customer = await organizationOf()
  const contact = await recordOf("person")
  const shared = await saved([customer, contact], "初稿")
  const hidden = await saved([contact], "限定の見積")
  const reader = await colleague(2, ["organization:read"])
  expect(
    await save({ ...shared, expected_revision: 1, name: "見積 10%", links: [] }),
  ).toMatchObject({
    status: 200,
  })
  const expected = [{ id: shared.id, revision: 2, links: [customer] }]
  expect(await list("search=見積&limit=1", { as: reader })).toMatchObject(expected)
  expect(await list("search=見積&limit=1&offset=1", { as: reader })).toEqual([])
  expect(await list("search=初稿", { as: reader })).toEqual([])
  expect(await list(`link=organization:${customer.id}&search=初稿`, { as: reader })).toEqual([])
  expect(await list(`link=organization:${customer.id}&search=見積`, { as: reader })).toMatchObject(
    expected,
  )
  expect(await list("search=PROPOSAL.PDF", { as: reader })).toMatchObject(expected)
  expect(await list("search=%25")).toMatchObject([{ id: shared.id }])
  const logs = JSON.stringify(await audits("file.records.read"))
  expect(logs).toContain(shared.id)
  expect(logs).not.toContain(hidden.id)
  expect(logs).not.toMatch(/見積|初稿|proposal\.pdf/i)

  expect(await list("search=見積", { features: "file,organization" })).toMatchObject(expected)
  expect(await answer(`${root}?search=見積`, undefined, { features: "file" })).toMatchObject(
    refused(403, "file_link_forbidden"),
  )
  expect(await answer(`${root}?search=見積`, undefined, { features: "person" })).toMatchObject({
    status: 404,
  })
  expect(
    await answer(`${root}?link=person:${contact.id}&search=見積`, undefined, { as: reader }),
  ).toMatchObject(refused(403, "file_link_forbidden"))
  expect(await linkTo("DELETE", shared.id, customer)).toMatchObject({ status: 200 })
  expect(await list("search=見積", { as: reader })).toEqual([])
})

test("付いた記録のどれか一つを読める人だけが読め、見えない付け先の種類は返さない", async () => {
  const { organizationOf, recordOf, saved, list, answer, linkTo, remove, save, colleague } =
    await setup(both)
  const customer = await organizationOf()
  const contact = await recordOf("person")
  const file = await saved([customer, contact])
  const hidden = await saved([contact])
  const reader = await colleague(2, ["organization:read"])
  expect(await list(`id=${file.id}&history=true`, { as: reader })).toMatchObject([
    { id: file.id, links: [customer] },
  ])
  expect((await list(`link=organization:${customer.id}`, { as: reader }))[0]?.links).toHaveLength(1)
  expect(
    await answer(`${root}?link=person:${contact.id}`, undefined, { as: reader }),
  ).toMatchObject(refused(403, "file_link_forbidden"))

  // 見えないファイルは、読むときも直すときも、無いファイルと同じ答えにする。
  const writer = await colleague(3, ["organization:read", "organization:write"])
  for (const id of [hidden.id, crypto.randomUUID()]) {
    const change = { ...hidden, id, expected_revision: 1, links: [] }
    for (const refusal of [
      await answer(`${root}?id=${id}`, undefined, { as: writer }),
      await answer(`${root}?id=${id}&history=true`, undefined, { as: writer }),
      await save(change, { as: writer }),
      await linkTo("PUT", id, customer, { as: writer }),
      await linkTo("DELETE", id, customer, { as: writer }),
      await remove(id, 1, writer),
    ]) {
      expect(refusal).toEqual(refused(404, "file_not_found"))
    }
  }
})

test.each(["PUT", "DELETE"] as const)(
  "ファイルの付け外し %s で本人確認後に元の記録を読む権限が失効したら、見えないファイルとして扱う",
  async (method) => {
    const { db, colleague, organizationOf, recordOf, saved, linkTo, list, audits } =
      await setup(both)
    const contact = await recordOf("person")
    const customer = await organizationOf()
    const file = await saved([contact])
    const writer = await colleague(2, ["organization:read", "organization:write", "person:read"])
    const execute = captureMethod(EmployedActorAuthorization.prototype, "execute")
    const changed = vi
      .spyOn(EmployedActorAuthorization.prototype, "execute")
      .mockImplementationOnce(async function (this: EmployedActorAuthorization, props) {
        await db
          .prepare(
            `DELETE FROM system_iam_role_permissions WHERE permission_key = 'person:read'
             AND role_id IN (SELECT role_id FROM system_role_bindings WHERE account_id = ?)`,
          )
          .bind(writer.accountId)
          .run()
        return execute(this, props)
      })
    try {
      expect(await linkTo(method, file.id, customer, { as: writer })).toEqual(
        refused(404, "file_not_found"),
      )
    } finally {
      changed.mockRestore()
    }
    expect((await list(`id=${file.id}`))[0]?.links).toMatchObject([contact])
    expect(await audits("file.link.added")).toEqual([])
    expect(await audits("file.link.removed")).toEqual([])
  },
)

test("差し替えと消去は、付いた記録の全てを直せる人だけができ、付けると外すは、その記録を直せる人ができる", async () => {
  const { organizationOf, recordOf, saved, save, upload, linkTo, remove, colleague, list } =
    await setup([...both, "lead:read", "lead:write"])
  const customer = await organizationOf()
  const contact = await recordOf("person")
  const lead = await recordOf("lead")
  const file = await saved([customer, contact])
  const change = { ...file, expected_revision: 1, name: "Renamed", links: [] }
  const reader = await colleague(2, ["organization:read", "person:read"])
  const sales = await colleague(3, ["organization:read", "person:read", "person:write"])
  for (const as of [reader, sales]) {
    expect(await save(change, { as })).toMatchObject(refused(403, "file_link_forbidden"))
    expect(await remove(file.id, 1, as)).toMatchObject(refused(403, "file_link_forbidden"))
    expect(await linkTo("DELETE", file.id, customer, { as })).toMatchObject(
      refused(403, "file_link_forbidden"),
    )
    expect(await linkTo("PUT", file.id, lead, { as })).toMatchObject(
      refused(403, "file_link_forbidden"),
    )
  }
  expect(await linkTo("DELETE", file.id, contact, { as: reader })).toMatchObject(
    refused(403, "file_link_forbidden"),
  )
  expect(await linkTo("DELETE", file.id, contact, { as: sales })).toEqual({
    status: 200,
    id: file.id,
    link: contact,
  })
  expect(await linkTo("PUT", file.id, contact, { as: sales })).toMatchObject({ status: 200 })
  expect((await list(`id=${file.id}`))[0]).toMatchObject({ revision: 1, name: "Proposal" })

  // 作るときも、付ける記録の全てを直せることを求める。
  const mine = { ...(await upload("sales", sales)), name: "Sales", expected_revision: 0 }
  expect(
    await save({ ...mine, id: crypto.randomUUID(), links: [contact, customer] }, { as: sales }),
  ).toMatchObject(refused(403, "file_link_forbidden"))
  expect(
    await save({ ...mine, id: crypto.randomUUID(), links: [contact] }, { as: sales }),
  ).toMatchObject({ status: 200 })
})

test("見積は商談も読める人に限り、止めた業務の記録と、止めたファイルの機能からは何も返さない", async () => {
  const { organizationOf, recordOf, saved, save, answer, list, colleague } = await setup(both)
  const customer = await organizationOf()
  const file = await saved([customer, await recordOf("person")])
  const quoting = await colleague(2, ["quotation:read"])
  const quotation = `${root}?link=quotation:${crypto.randomUUID()}`
  expect(await answer(quotation, undefined, { as: quoting })).toMatchObject(
    refused(403, "file_link_forbidden"),
  )
  await colleague(2, ["opportunity:read"])
  expect(await answer(quotation, undefined, { as: quoting })).toMatchObject({
    status: 200,
    data: [],
  })
  expect((await list(`id=${file.id}`, { features: "file,organization" }))[0]?.links).toMatchObject([
    customer,
  ])
  // 止めた業務の記録にも付いていれば、直せる権限を持っていても差し替えられない。
  expect(
    await save({ ...file, expected_revision: 1, links: [] }, { features: "file,organization" }),
  ).toMatchObject(refused(403, "file_link_forbidden"))
  expect(await answer(`${root}?id=${file.id}`, undefined, { features: "file" })).toMatchObject(
    refused(404, "file_not_found"),
  )
  expect((await answer(`${root}?id=${file.id}`, undefined, { features: "person" })).status).toBe(
    404,
  )
})

test("無い記録、知らない種類、付け先の無い版、鍵の無い要求、選ばない一覧を断る", async () => {
  const { api, organizationOf, fileOf, save, answer, linkTo, saved } = await setup(both).then(
    (tools) => ({ ...tools, api: tools.call }),
  )
  const customer = await organizationOf()
  const missing: Link = { type: "person", id: crypto.randomUUID() }
  expect(await save(await fileOf([customer, missing]))).toMatchObject(
    refused(404, "file_linked_record_not_found"),
  )
  const file = await fileOf([customer])
  for (const invalid of [
    { ...file, links: [] },
    { ...file, links: undefined },
    { ...file, links: [customer, customer] },
    { ...file, links: [{ type: "expense", id: customer.id }] },
    { ...file, expected_revision: 1 },
    { ...file, name: " " },
  ]) {
    expect((await save(invalid)).status).toBe(400)
  }
  expect((await api(root, file, "")).status).toBe(400)
  for (const query of [
    "",
    "?history=true",
    "?search=",
    "?search=%20",
    "?search=proposal&history=true",
    `?search=proposal&id=${file.id}`,
    `?id=${file.id}&link=organization:${customer.id}`,
    `?link=expense:${customer.id}`,
    "?link=organization",
  ]) {
    expect((await answer(root + query)).status).toBe(400)
  }
  const first = await saved([customer])
  expect(await linkTo("PUT", first.id, missing)).toMatchObject(
    refused(404, "file_linked_record_not_found"),
  )
  expect(
    (await answer(`${root}/${first.id}/links/expense/${customer.id}`, undefined, { method: "PUT" }))
      .status,
  ).toBe(400)
})

test("本人が預けた、まだ使っていない添付だけを受け付け、断った版は添付を使わない", async () => {
  const { fixture, organizationOf, fileOf, saved, save, upload, list } = await setup(both)
  const customer = await organizationOf()
  const others = await upload("other", fixture.people[2]!)
  const invalid = refused(409, "file_attachment_invalid")
  expect(await save({ ...(await fileOf([customer])), ...others })).toMatchObject(invalid)
  const file = await fileOf([customer])
  expect(await save({ ...file, sha256: "a".repeat(64) })).toMatchObject(invalid)
  expect(await save(file)).toMatchObject({ status: 200 })
  const other = await saved([customer], "Other")
  // ほかのファイルに使った添付も、前の版の添付も、もう一度は使えない。
  const change = { ...file, expected_revision: 1, links: [] }
  expect(await save({ ...change, attachment_id: other.attachment_id })).toMatchObject(invalid)
  const second = await upload("second")
  expect(await save({ ...change, ...second })).toMatchObject({ status: 200, revision: 2 })
  expect(await save({ ...change, expected_revision: 2 })).toMatchObject(invalid)
  // 同じ添付のまま、控えだけを書き換えることもできない。
  expect(
    await save({ ...change, ...second, expected_revision: 2, file_name: "other.pdf" }),
  ).toMatchObject(invalid)
  expect(await list(`id=${file.id}`)).toMatchObject([{ revision: 2, ...second }])
})

test("再送は同じ版を返し、違う内容の再利用、古い版、同時の差し替えの片方を断る", async () => {
  const { organizationOf, recordOf, fileOf, save, upload, list } = await setup(both)
  const customer = await organizationOf()
  const contact = await recordOf("person")
  const file = await fileOf([customer])
  const key = crypto.randomUUID()
  const first = { status: 200, id: file.id, revision: 1 }
  expect(await Promise.all([save(file, { key }), save(file, { key })])).toEqual([first, first])
  expect(await save(file, { key })).toEqual(first)
  for (const reused of [
    { ...file, name: "Other" },
    { ...file, links: [customer, contact] },
  ]) {
    expect(await save(reused, { key })).toMatchObject(refused(409, "idempotency_key_reused"))
  }
  expect(await save(file)).toMatchObject(refused(409, "file_revision_conflict"))
  const change = { ...file, expected_revision: 1, links: [] }
  const replacements = [await upload("left"), await upload("right")]
  const answers = await Promise.all(replacements.map((added) => save({ ...change, ...added })))
  expect(answers.map((answer) => answer.status).sort()).toEqual([200, 409])
  expect(answers.find((answer) => answer.status === 409)).toMatchObject({
    error: "file_revision_conflict",
  })
  const winner = replacements[answers.findIndex((answer) => answer.status === 200)]!
  const latest = { ...change, ...winner, expected_revision: 2 }
  // 負けた方の添付は使われていないので、読み直した版にそのまま使える。
  const loser = replacements.find((added) => added !== winner)!
  expect(await save({ ...latest, ...loser })).toMatchObject({ status: 200, revision: 3 })
  expect(await list(`id=${file.id}&history=true`)).toHaveLength(3)
})

test("付けると外すは何度送っても同じ答えになり、変えたときだけ監査に残し、最後の一つは外せない", async () => {
  const { organizationOf, recordOf, saved, linkTo, list, audits } = await setup(both)
  const customer = await organizationOf()
  const contact = await recordOf("person")
  const file = await saved([customer])
  const answer = (link: Link) => ({ status: 200, id: file.id, link })
  expect(
    await Promise.all([linkTo("PUT", file.id, contact), linkTo("PUT", file.id, contact)]),
  ).toEqual([answer(contact), answer(contact)])
  expect(await linkTo("PUT", file.id, contact)).toEqual(answer(contact))
  const answers = await Promise.all([
    linkTo("DELETE", file.id, contact),
    linkTo("DELETE", file.id, customer),
  ])
  expect(answers).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ status: 200 }),
      expect.objectContaining(refused(409, "file_last_link")),
    ]),
  )
  const [left] = (await list(`id=${file.id}`))[0]!.links
  const removed = left?.type === "person" ? customer : contact
  expect(await linkTo("DELETE", file.id, removed)).toEqual(answer(removed))
  expect(await linkTo("DELETE", file.id, { type: left!.type, id: left!.id })).toMatchObject(
    refused(409, "file_last_link"),
  )
  const changes = [...(await audits("file.link.added")), ...(await audits("file.link.removed"))]
  expect(changes).toMatchObject([
    { target_type: "file", target_id: file.id },
    { target_type: "file", target_id: file.id },
  ])
  expect(changes.map((change) => JSON.parse(change.metadata_json!) as unknown)).toMatchObject([
    contact,
    removed,
  ])
})

test("消すと全ての版と付け先が無くなり、古い版では消さず、再送は無いファイルとして返す", async () => {
  const { organizationOf, saved, save, remove, list, audits } = await setup(both)
  const customer = await organizationOf()
  const file = await saved([customer])
  expect(await save({ ...file, expected_revision: 1, name: "Renamed", links: [] })).toMatchObject({
    status: 200,
  })
  expect(await remove(file.id, 1)).toMatchObject(refused(409, "file_revision_conflict"))
  expect(await remove(file.id, 2)).toEqual({ status: 200, id: file.id, deleted_revisions: 2 })
  expect(await remove(file.id, 2)).toMatchObject(refused(404, "file_not_found"))
  expect(await list(`link=organization:${customer.id}`)).toEqual([])
  expect(await audits("file.record.deleted")).toMatchObject([{ target_id: file.id }])
  // 消したファイルの添付は使い終わっているので、同じ依頼を送っても戻らない。
  expect(await save(file)).toMatchObject(refused(409, "file_attachment_invalid"))
})

test("ファイルが付いた記録は消せず、外すと消せる", async () => {
  const types = [
    "activity",
    "organization",
    "person",
    "lead",
    "opportunity",
    "project",
    "campaign",
    "equipment",
    "screening",
  ] as const
  const tools = await setup([
    ...types.flatMap((type) => [`${type}:read`, `${type}:write`]),
    "counterparty:read",
    "counterparty:write",
    "screening:request",
    "opportunity:stage",
    "offering:read",
  ])
  const { call, person, subjectOf, register, recordOf, organizationOf, saved, linkTo } = tools
  const kept = await organizationOf()
  const subject = await organizationOf()
  const customer = await register(
    "external/counterparties",
    await subjectOf({
      id: crypto.randomUUID(),
      name: "Example Customer",
      status: "active",
      relationships: [{ role: "customer", starts_on: null, ends_on: null }],
      reason: "Register",
    }),
  )
  const targets = {
    organization: ["external/organizations", (await organizationOf()).id],
    person: ["external/people", (await recordOf("person")).id],
    lead: ["marketing/leads", (await recordOf("lead")).id],
    campaign: ["marketing/campaigns", (await recordOf("campaign")).id],
    equipment: ["asset/equipment", (await recordOf("equipment")).id],
    opportunity: [
      "commerce/opportunities",
      await register("commerce/opportunities", {
        name: "Example",
        customer_id: null,
        stage_id: (await registerOpportunityStage(call)).id,
        close_on: null,
        owner_employee_id: null,
        organization_unit_id: null,
        stakeholders: [],
      }),
    ],
    activity: [
      "commerce/activities",
      await register("commerce/activities", {
        name: "Call",
        channel: "call",
        status: "planned",
        outcome: null,
        owner_employee_id: null,
        activity_on: "2099-01-10",
        starts_at: null,
        ends_at: null,
        location: null,
        references: [kept],
        notes: "",
      }),
    ],
    project: [
      "work/projects",
      await register("work/projects", {
        kind: "project",
        name: "Website renewal",
        customer_id: customer,
        offering_id: null,
        owner_employee_id: person.employeeId,
        description: "",
        status: "active",
        starts_on: null,
        due_on: null,
        planned_minutes: null,
        remaining_minutes: null,
        work_items: [],
      }),
    ],
    screening: [
      "external/screenings",
      await register("external/screenings", {
        subject,
        status: "requested",
        result: null,
        checked_on: null,
        valid_until: null,
        method: null,
        note: null,
        reason: "Before trading",
      }),
    ],
  } satisfies Record<(typeof types)[number], readonly [string, string]>

  for (const type of types) {
    const [path, id] = targets[type]
    const link = { type, id }
    const file = await saved([link, kept])
    const remove = async () => {
      const response = await call(
        `${path}/${id}?expected_revision=1${type === "project" ? "&kind=project" : ""}`,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        undefined,
        {},
        "DELETE",
      )
      return { status: response.status, ...((await response.json()) as Json) }
    }
    expect({ type, ...(await remove()) }).toMatchObject({ type, status: 409 })
    expect(JSON.stringify(await remove())).toMatch(/_referenced"/)
    expect(await linkTo("DELETE", file.id, link)).toMatchObject({ status: 200 })
    expect({ type, ...(await remove()) }).toMatchObject({ type, status: 200 })
  }
})

test("制限を最新の版に付けると、読めない人には前の版と本体も見せず、明示するまで外さない", async () => {
  const { organizationOf, recordOf, saved, list, answer, linkTo, save, colleague, audits } =
    await setup(both)
  const customer = await organizationOf()
  const contact = await recordOf("person")
  const file = await saved([customer, contact])
  const reader = await colleague(2, ["organization:read", "organization:write"])
  const editor = await colleague(3, ["organization:read", "organization:write", "person:read"])
  const folder = "営業/見積"
  const update = { ...file, expected_revision: 1, links: [], folder, visibility: "all" }
  const key = crypto.randomUUID()
  for (const request of [update, update]) {
    expect(await save(request, { key })).toMatchObject({ status: 200, revision: 2 })
  }
  expect(await save({ ...update, visibility: "any" }, { key })).toMatchObject({ status: 409 })
  for (const query of [`folder=${folder}`, "search=Proposal", `link=organization:${customer.id}`]) {
    expect(await list(query, { as: reader })).toEqual([])
    expect(await list(query, { as: editor })).toMatchObject([
      { id: file.id, folder, visibility: "all" },
    ])
  }
  for (const path of [
    `?id=${file.id}&history=true`,
    `/${file.id}/revisions/1/attachments/${file.attachment_id}`,
  ]) {
    expect(await answer(root + path, undefined, { as: reader })).toMatchObject(
      refused(404, "file_not_found"),
    )
  }
  expect(await audits("file.attachment.read")).toEqual([])
  expect(await linkTo("DELETE", file.id, customer, { as: editor })).toMatchObject({ status: 404 })
  expect(await save({ ...update, expected_revision: 2, visibility: undefined })).toMatchObject({
    status: 409,
  })
  expect(await save({ ...update, expected_revision: 2, folder: undefined })).toMatchObject({
    status: 409,
  })
  expect(
    await save({ ...update, expected_revision: 2, folder: null, visibility: "any" }),
  ).toMatchObject({ status: 200 })
  expect(await list(`folder=${folder}`)).toEqual([])
  expect(await list(`id=${file.id}&history=true`, { as: reader })).toHaveLength(3)
})

test("分類と付け先で本文を絞り、対象外は開かず、空の頁からも候補の数だけ先へ進む", async () => {
  const { organizationOf, recordOf, answer, save, colleague, upload, saved, audits } =
    await setup(both)
  const customer = await organizationOf()
  const contact = await recordOf("person")
  const reader = await colleague(2, ["organization:read"])
  const folder = "営業/配付"
  const body = "Approved 秘密の依頼"
  const put = async (id: string, content: string, visibility = "any") => {
    const attachment = await upload(content, undefined, "text/plain; charset=utf-8")
    const file = {
      ...attachment,
      id,
      expected_revision: 0,
      name: "配付資料",
      folder,
      visibility,
      links: [customer, contact],
    }
    expect(await save(file)).toMatchObject({ status: 200 })
    return file
  }
  const ids = Array.from({ length: 5 }, () => crypto.randomUUID()).sort()
  await put(ids[0]!, body, "all")
  await put(ids[1]!, "Other")
  const hit = await put(ids[2]!, body)
  await put(ids[3]!, "a".repeat(256 * 1024) + body)
  await saved([customer], body)
  const query = `${root}?folder=${folder}&content=approved&limit=1`
  expect(await answer(query, undefined, { as: reader })).toMatchObject({
    status: 200,
    data: [],
    next_offset: 1,
  })
  expect(await answer(query + "&offset=1", undefined, { as: reader })).toMatchObject({
    status: 200,
    data: [{ id: hit.id }],
    next_offset: 2,
  })
  expect(await answer(query + "&offset=2", undefined, { as: reader })).toMatchObject({
    status: 200,
    data: [],
    next_offset: null,
  })
  expect(
    await answer(`${root}?link=organization:${customer.id}&content=秘密の依頼`, undefined, {
      as: reader,
    }),
  ).toMatchObject({ status: 200, data: [{ id: hit.id }], next_offset: null })
  const log = await audits("file.attachment.read")
  expect(log).toHaveLength(4)
  expect(JSON.stringify(log)).not.toMatch(/秘密の依頼|approved|配付/i)
  for (const invalid of [
    "content=秘密",
    "folder=営業/../配付",
    "folder=//",
    "folder=営業/",
    "folder=営業&content= ",
  ]) {
    expect((await answer(`${root}?${invalid}`)).status).toBe(400)
  }
})

test("限定案件に付けたファイルは、ほかの付け先が読めても担当外なら検索、過去版、本体、付け外しを拒む", async () => {
  const permissions = [...both, "project:read", "project:write"]
  const {
    person,
    subjectOf,
    register,
    organizationOf,
    saved,
    list,
    answer,
    colleague,
    linkTo,
    remove,
  } = await setup([...permissions, "counterparty:read", "counterparty:write"])
  const reader = await colleague(2, permissions)
  const customer = await register(
    "external/counterparties",
    await subjectOf({
      id: crypto.randomUUID(),
      name: "Example Customer",
      status: "active",
      relationships: [{ role: "customer", starts_on: null, ends_on: null }],
      reason: "Register",
    }),
  )
  const project = {
    kind: "project",
    name: "Example",
    customer_id: customer,
    owner_employee_id: person.employeeId,
    description: "",
    status: "active",
    starts_on: null,
    due_on: null,
    planned_minutes: null,
    remaining_minutes: null,
    work_items: [],
  }
  const id = await register("work/projects", project)
  const org = await organizationOf()
  const link = { type: "project", id } as const
  const file = await saved([link, org])
  const options = { as: reader }
  expect(await list(`link=project:${id}`, options)).toHaveLength(1)
  expect(
    await answer("work/projects", {
      ...project,
      id,
      expected_revision: 1,
      member_employee_ids: [],
    }),
  ).toMatchObject({ status: 200 })
  expect(await list("search=Proposal", options)).toEqual([])
  expect(await list(`link=organization:${org.id}`, options)).toEqual([])
  expect(await list(`link=project:${id}`)).toHaveLength(1)
  for (const url of [
    `?id=${file.id}&history=true`,
    `/${file.id}/revisions/1/attachments/${file.attachment_id}`,
  ]) {
    expect(await answer(`${root}${url}`, undefined, options)).toMatchObject({ status: 404 })
  }
  expect(await linkTo("DELETE", file.id, link, options)).toMatchObject({ status: 404 })
  expect(await remove(file.id, 1, reader)).toMatchObject({ status: 404 })
  const publicFile = await saved([org])
  expect(await linkTo("PUT", publicFile.id, link, options)).toMatchObject({ status: 404 })
})

test("限定案件の担当を替えると工程、請求、売上、添付の過去版の閲覧者が一緒に入れ替わる", async () => {
  const read = ["project:read", "plan:read", "billing:read", "revenue:read"]
  const api = await setup([
    ...read,
    "counterparty:read",
    "counterparty:write",
    "organization:read",
    "plan:write",
    "project:write",
    "billing:write",
    "revenue:write",
  ])
  const former = await api.colleague(2, read)
  const next = await api.colleague(3, read)
  const { party } = await saleRecords(api)
  const command = {
    kind: "project",
    name: "Project",
    customer_id: party.id,
    owner_employee_id: api.person.employeeId,
    description: "",
    status: "active",
    starts_on: null,
    due_on: null,
    planned_minutes: null,
    remaining_minutes: null,
    work_items: [],
    member_employee_ids: [former.employeeId],
  }
  const id = await api.register("work/projects", command)
  const basis = { type: "project", id } as const
  const counterparty = { id: party.id, revision: 1, name: party.name }
  const phase = await api.register("work/plans/phases", {
    project_id: id,
    parent_id: null,
    kind: "phase",
    name: "Design",
    description: "",
    assignee_id: null,
    starts_on: "2020-04-01",
    ends_on: "2020-04-30",
    depends_on: [],
    progress: "not_started",
    action: "register",
    reason: "Plan",
  })
  const billing = billingPlanOf({ basis, counterparty })
  const revenue = revenueScheduleOf({ basis, counterparty })
  expect(await api.answer("accounting/billing-plans", billing)).toMatchObject({ status: 200 })
  expect(await api.answer("accounting/revenue-schedules", revenue)).toMatchObject({ status: 200 })
  const file = await api.saved([basis])
  const check = async (as: typeof former, visible: boolean) => {
    for (const path of [
      "work/plans/phases?id=" + phase,
      "accounting/billing-plans?id=" + billing.id,
      "accounting/revenue-schedules?id=" + revenue.id,
    ]) {
      const page = await api.answer(path + "&history=true", undefined, { as })
      expect(page.status, path).toBe(200)
      expect(page, path).toHaveProperty("data.length", visible ? 1 : 0)
    }
    const original = await api.call(
      root + "/" + file.id + "/revisions/1/attachments/" + file.attachment_id,
      undefined,
      undefined,
      undefined,
      undefined,
      as,
    )
    expect(original.status).toBe(visible ? 200 : 404)
    expect((await original.text()).includes("Proposal")).toBe(visible)
  }
  await check(former, true)
  await check(next, false)
  expect(
    await api.answer("work/projects", {
      ...command,
      id,
      expected_revision: 1,
      member_employee_ids: [next.employeeId],
    }),
  ).toMatchObject({ status: 200 })
  await check(former, false)
  await check(next, true)
})
