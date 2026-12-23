import { ApplicationError } from "@open-base/core/lib/errors"
import { ContractDocumentAdapter } from "@open-base/core/commerce/contract/infrastructure/adapters/contract-document.adapter"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { contractCatalogRevisions } from "@open-base/core/database/schema/commerce/contract"
import type { ContractEntity } from "@open-base/core/commerce/contract/domain/entities/contract.entity"
import { ContractChangeValue } from "@open-base/core/commerce/contract/domain/values/contract-change.value"
import { contractFields } from "@open-base/core/commerce/contract/lib/contract-fields"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"
import { z } from "zod"

/** 保存した契約の版。 */
const snapshotSchema = z
  .strictObject({
    id: z.uuid().lowercase(),
    expected_revision: z.number().int().min(0).max(2147483646),
    name: contractFields.text,
    reference: z.string().trim().min(1).max(100).nullable(),
    counterparty_id: z.uuid(),
    counterparty_revision: z.number().int().min(1).max(2147483647),
    counterparty_name: contractFields.text,
    counterparty_role: z.enum(["customer", "supplier", "partner"]),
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
    concluded_on: contractFields.date,
    starts_on: contractFields.date,
    ends_on: contractFields.date.nullable(),
    renewal: contractFields.renewal,
    termination_notice_days: contractFields.days.nullable(),
    pricing: contractFields.pricing,
    pricing_note: contractFields.note.nullable(),
    obligations: z.array(contractFields.obligation).max(50),
    terms: z.string().trim().min(1).max(4000),
    documents: z.array(contractFields.documentSchema).max(50),
    status: z.enum(["active", "terminated", "voided"]),
    termination: contractFields.termination.nullable(),
    change: contractFields.change,
    reason: contractFields.note,
    /** 次に判断が要る日。無ければ null。 */
    deadline_on: z.iso.date().nullable(),
  })
  .refine(ContractChangeValue.isConsistent, "inconsistent contract")

type ContractSnapshot = z.infer<typeof snapshotSchema>

const storage = { table: contractCatalogRevisions, target: "contract" }
const parse = (row: { snapshot_json: string }) =>
  snapshotSchema.parse(JSON.parse(row.snapshot_json))

export class ContractRepository {
  static revisionOf(entity: ContractEntity) {
    return {
      id: entity.id,
      expected_revision: entity.expectedRevision,
      name: entity.name,
      reference: entity.reference,
      counterparty_id: entity.counterpartyId,
      counterparty_revision: entity.counterpartyRevision,
      counterparty_name: entity.counterpartyName,
      counterparty_role: entity.counterpartyRole,
      kind: entity.kind,
      consumer: entity.consumer,
      formation: entity.formation,
      concluded_on: entity.concludedOn,
      starts_on: entity.startsOn,
      ends_on: entity.endsOn,
      renewal: entity.renewal,
      termination_notice_days: entity.terminationNoticeDays,
      pricing: entity.pricing,
      pricing_note: entity.pricingNote,
      obligations: entity.obligations,
      terms: entity.terms,
      documents: entity.documents,
      status: entity.status,
      termination: entity.termination,
      change: entity.change,
      reason: entity.reason,
      deadline_on: entity.deadlineOn,
    }
  }

  constructor(private readonly c: Context) {}

  /** `due_by` を指定すると、その日までに更新か終了の判断が要る有効な契約の最新版だけを返す。 */
  list(query: CatalogQuery & { due_by?: string }) {
    return this.c.var.revisions.read<ContractSnapshot>(
      {
        ...storage,
        predicate: (search) =>
          sql`json_extract(current.snapshot_json,'$.counterparty_id')=${search} OR instr(lower(coalesce(json_extract(current.snapshot_json,'$.reference'),'')),lower(${search}))>0`,
        scope:
          query.due_by === undefined
            ? undefined
            : sql`json_extract(current.snapshot_json,'$.deadline_on')<=${query.due_by}`,
      },
      query,
    )
  }

  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(contractCatalogRevisions, {
      id,
      key,
      compare: "latest",
    })

    const replay = loaded.replay
    const current = loaded.current

    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      latest: current ? parse(current) : null,
    }
  }

  /** 契約の版を足し、足した原本の添付を同時に紐付ける。 */
  async save(contract: ContractEntity, key: string) {
    const links = await new ContractDocumentAdapter(this.c).prepareLinks(contract.addedDocuments)

    if (links instanceof ApplicationError) {
      return links
    }

    return this.c.var.revisions.save(storage, {
      command: ContractRepository.revisionOf(contract),
      key,
      references: links,
    })
  }
}
