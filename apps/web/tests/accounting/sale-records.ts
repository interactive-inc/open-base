import { expect } from "vitest"
import type { employedApiFixture } from "@tests/employed-api"

type Api = Awaited<ReturnType<typeof employedApiFixture>>
type Json = Record<string, unknown>

/**
 * 請求の予定と売上の計上の試験で、元にする記録。取引先を一つ登録し、その取引先との受注、契約、案件を置く操作を返す。受注と契約は、
 * 承認と原本を通さずに版を直に置く。
 */
export async function saleRecords(api: Api) {
  const { db, person } = api
  const party = {
    id: crypto.randomUUID(),
    expected_revision: 0,
    name: "Example Holdings",
    status: "active",
    relationships: [{ role: "customer", starts_on: null, ends_on: null }],
    reason: "Register",
  }
  const post = async (path: string, body: Json) =>
    expect((await api.call(path, body)).status).toBe(200)
  await post("external/counterparties", await api.subjectOf(party))

  const insert = async (
    table: "order_catalog_revisions" | "contract_catalog_revisions",
    revision: number,
    extra: Json,
    id: string = crypto.randomUUID(),
  ) => {
    await db
      .prepare(
        `INSERT INTO ${table}(record_id,revision,actor_account_id,request_id,idempotency_key,recorded_at,snapshot_json) VALUES(?,?,?,?,?,?,?)`,
      )
      .bind(
        id,
        revision,
        person.accountId,
        crypto.randomUUID(),
        crypto.randomUUID(),
        "2027-04-01T00:00:00.000Z",
        JSON.stringify({ id, expected_revision: revision - 1, ...extra }),
      )
      .run()
    return id
  }

  /** 標準では同じ商品の明細を二つ持つ、確定した受注。 */
  const order = async (
    customerId = party.id,
    offeringId: string = crypto.randomUUID(),
    quantities = [2, 2],
  ) => {
    const line = {
      offering_id: offeringId,
      offering_name: "Website",
      quantity: 2,
      unit_minor: 250000,
      discount_minor: 0,
    }
    const agreed = {
      status: "confirmed",
      quotation_id: crypto.randomUUID(),
      agreement: {
        customer_id: customerId,
        customer_revision: 1,
        customer_name: party.name,
        currency: "JPY",
        total_minor: quantities.reduce((sum, value) => sum + value * line.unit_minor, 0),
        lines: quantities.map((quantity) => ({ ...line, quantity })),
      },
    }
    const id = await insert("order_catalog_revisions", 1, agreed)
    return {
      basis: { type: "order" as const, id },
      cancel: () => insert("order_catalog_revisions", 2, { ...agreed, status: "cancelled" }, id),
    }
  }

  const contract = async (extra: Json = {}) => ({
    type: "contract" as const,
    id: await insert("contract_catalog_revisions", 1, {
      counterparty_id: party.id,
      counterparty_role: "customer",
      owner_employee_id: null,
      status: "active",
      ...extra,
    }),
  })

  const project = async (extra: Json = {}) => {
    const id = crypto.randomUUID()
    await post("work/projects", {
      id,
      expected_revision: 0,
      kind: "project",
      name: "Website renewal",
      customer_id: party.id,
      offering_id: null,
      owner_employee_id: person.employeeId,
      description: "",
      status: "active",
      starts_on: null,
      due_on: null,
      planned_minutes: null,
      remaining_minutes: null,
      work_items: [],
      ...extra,
    })
    return { type: "project" as const, id }
  }

  /** 最初の版だけの記録を消す。 */
  const remove = async (path: string) => {
    const response = await api.call(
      `${path}&expected_revision=1`,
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

  return { party, order, contract, project, remove }
}
