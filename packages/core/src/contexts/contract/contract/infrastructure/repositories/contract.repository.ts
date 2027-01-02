import { ApplicationError } from "@open-base/core/lib/errors"
import { ContractDocumentAdapter } from "@open-base/core/contract/contract/infrastructure/adapters/contract-document.adapter"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { and, sql } from "drizzle-orm"
import { contractCatalogRevisions } from "@open-base/core/database/schema/contract/contract"
import { ContractEntity } from "@open-base/core/contract/contract/domain/entities/contract.entity"
import { ContractChangeValue } from "@open-base/core/contract/contract/domain/values/contract-change.value"
import { omitKeys } from "@open-base/core/lib/utils"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"
import { z } from "zod"

/** 保存した版のJSONの形。相手の担当は、それを持つ前の版には無い。 */
const rowSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.number(),
  name: z.string(),
  reference: z.string().nullable(),
  counterparty_id: z.string(),
  counterparty_revision: z.number(),
  counterparty_name: z.string(),
  counterparty_role: z.enum(["customer", "supplier", "partner"]),
  owner_employee_id: z.string().nullable(),
  counterparty_person_id: z.string().nullable().default(null),
  kind: z.enum([
    "sale",
    "contracting",
    "quasi_mandate",
    "dispatch",
    "license",
    "lease",
    "nondisclosure",
    "master",
    "other",
  ]),
  consumer: z.boolean(),
  formation: z.enum(["electronic", "paper"]),
  concluded_on: z.string().nullable(),
  starts_on: z.string(),
  ends_on: z.string().nullable(),
  renewal: z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("none") }),
    z.strictObject({
      type: z.literal("automatic"),
      term_months: z.number(),
      notice_days: z.number(),
    }),
    z.strictObject({ type: z.literal("negotiated"), notice_days: z.number() }),
  ]),
  termination_notice_days: z.number().nullable(),
  pricing: z.discriminatedUnion("method", [
    z.strictObject({ method: z.literal("none") }),
    z.strictObject({
      method: z.literal("fixed"),
      currency: z.string(),
      amount_minor: z.number(),
      limit_orders: z.boolean().optional(),
    }),
    z.strictObject({
      method: z.literal("recurring"),
      currency: z.string(),
      amount_minor: z.number(),
      interval: z.enum(["monthly", "quarterly", "yearly"]),
    }),
    z.strictObject({
      method: z.literal("unit"),
      currency: z.string(),
      unit_minor: z.number(),
      unit: z.string(),
    }),
  ]),
  pricing_note: z.string().nullable(),
  obligations: z.array(
    z.strictObject({
      party: z.enum(["self", "counterparty"]),
      description: z.string(),
      due_on: z.string().nullable(),
    }),
  ),
  terms: z.string().nullable(),
  documents: z.array(
    z.strictObject({
      attachment_id: z.string(),
      sha256: z.string(),
      file_name: z.string(),
      content_type: z.string(),
      byte_size: z.number(),
    }),
  ),
  status: z.enum(["draft", "active", "terminated", "voided"]),
  termination: z
    .strictObject({
      notified_on: z.string(),
      terminated_on: z.string(),
      initiated_by: z.enum(["self", "counterparty", "mutual"]),
    })
    .nullable(),
  change: z.discriminatedUnion("type", [
    z.strictObject({ type: z.literal("drafted") }),
    z.strictObject({ type: z.literal("concluded") }),
    z.strictObject({
      type: z.literal("amended"),
      agreed_on: z.string(),
      effective_on: z.string(),
    }),
    z.strictObject({ type: z.literal("renewed"), decided_on: z.string() }),
    z.strictObject({ type: z.literal("corrected") }),
    z.strictObject({ type: z.literal("terminated") }),
    z.strictObject({ type: z.literal("voided") }),
  ]),
  reason: z.string(),
  /** 次に判断が要る日。無ければ null。 */
  deadline_on: z.string().nullable(),
  approval: z
    .strictObject({ procedure: z.string(), application_number: z.number().int().positive() })
    .optional(),
})

const storage = { table: contractCatalogRevisions, target: "contract" }

/** 契約の検索。状態、担当の従業員、更新か終了の判断が要る日の範囲を組み合わせる。 */
type ContractQuery = CatalogQuery &
  Readonly<{
    status?: "draft" | "active" | "terminated" | "voided"
    owner_employee_id?: string
    concluded_from?: string
    concluded_to?: string
    currency?: string
    min_amount_minor?: number
    max_amount_minor?: number
    due_from?: string
    due_by?: string
  }>

export class ContractRepository {
  constructor(private readonly c: Context) {}

  /**
   * 契約の最新の版か、一つの契約のすべての版を返す。絞り込みは返す版の値を比べる。判断が要る日は有効な契約だけが持つので、
   * `due_from` か `due_by` で絞ると有効な契約だけになる。項目の場所は、束縛した値で渡すと索引が使われないので、文に直に書く。
   */
  async list(query: ContractQuery) {
    const rows = await this.c.var.revisions.read<z.input<typeof rowSchema>>(
      {
        ...storage,
        predicate: (search) =>
          sql`json_extract(current.snapshot_json,'$.counterparty_id')=${search} OR instr(lower(coalesce(json_extract(current.snapshot_json,'$.reference'),'')),lower(${search}))>0`,
        scope: and(
          query.status === undefined
            ? undefined
            : sql`json_extract(current.snapshot_json,'$.status')=${query.status}`,
          query.owner_employee_id === undefined
            ? undefined
            : sql`json_extract(current.snapshot_json,'$.owner_employee_id')=${query.owner_employee_id}`,
          query.concluded_from === undefined
            ? undefined
            : sql`json_extract(current.snapshot_json,'$.concluded_on')>=${query.concluded_from}`,
          query.concluded_to === undefined
            ? undefined
            : sql`json_extract(current.snapshot_json,'$.concluded_on')<=${query.concluded_to}`,
          query.currency === undefined
            ? undefined
            : sql`json_extract(current.snapshot_json,'$.pricing.currency')=${query.currency}`,
          query.min_amount_minor === undefined
            ? undefined
            : sql`json_extract(current.snapshot_json,'$.pricing.amount_minor')>=${query.min_amount_minor}`,
          query.max_amount_minor === undefined
            ? undefined
            : sql`json_extract(current.snapshot_json,'$.pricing.amount_minor')<=${query.max_amount_minor}`,
          query.due_from === undefined
            ? undefined
            : sql`json_extract(current.snapshot_json,'$.deadline_on')>=${query.due_from}`,
          query.due_by === undefined
            ? undefined
            : sql`json_extract(current.snapshot_json,'$.deadline_on')<=${query.due_by}`,
        ),
      },
      query,
    )

    return rows.map((row) => ({
      ...row,
      counterparty_person_id: row.counterparty_person_id ?? null,
    }))
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(contractCatalogRevisions, {
      id,
      key,
      compare: "latest",
    })

    return {
      recordedAt: loaded.current?.recorded_at ?? null,
      replay: loaded.replay ? this.restore(loaded.replay) : null,
      latest: loaded.current ? this.restore(loaded.current) : null,
    }
  }

  /** 契約の版を足し、足した原本の添付を同時に紐付ける。 */
  async save(contract: ContractEntity, key: string) {
    const links = await new ContractDocumentAdapter(this.c).prepareLinks(contract.addedDocuments)

    if (links instanceof ApplicationError) {
      return links
    }

    return this.c.var.revisions.save(storage, {
      command: this.toRow(contract),
      key,
      references: links,
    })
  }

  private toRow(contract: ContractEntity): z.infer<typeof rowSchema> {
    return {
      ...(contract.approval ? { approval: contract.approval } : {}),
      id: contract.id,
      expected_revision: contract.version.expected_revision,
      name: contract.version.name,
      reference: contract.version.reference,
      counterparty_id: contract.version.counterparty_id,
      counterparty_revision: contract.version.counterparty_revision,
      counterparty_name: contract.version.counterparty_name,
      counterparty_role: contract.version.counterparty_role,
      owner_employee_id: contract.version.owner_employee_id,
      counterparty_person_id: contract.version.counterparty_person_id ?? null,
      kind: contract.version.kind,
      consumer: contract.version.consumer,
      formation: contract.version.formation,
      concluded_on: contract.version.concluded_on,
      starts_on: contract.version.starts_on,
      ends_on: contract.version.ends_on,
      renewal: contract.version.renewal,
      termination_notice_days: contract.version.termination_notice_days,
      pricing: contract.version.pricing,
      pricing_note: contract.version.pricing_note,
      obligations: contract.version.obligations,
      terms: contract.version.terms,
      documents: contract.version.documents,
      status: contract.version.status,
      termination: contract.version.termination,
      change: contract.version.change,
      reason: contract.version.reason,
      deadline_on: contract.version.deadlineOn,
    }
  }

  /** 保存したJSONから契約の版を組み立てる。判断の日は版から決まるので、食い違う行は壊れた記録として断る。 */
  private restore(stored: Readonly<{ snapshot_json: string }>) {
    const row = rowSchema.parse(JSON.parse(stored.snapshot_json))
    const command = new ContractChangeValue(omitKeys(row, ["deadline_on", "approval"]))

    if (command.deadlineOn !== row.deadline_on) {
      throw new Error("inconsistent contract")
    }

    return new ContractEntity({ version: command, addedDocuments: [], approval: row.approval })
  }
}
