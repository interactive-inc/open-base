import { ApplicationError } from "@open-base/core/lib/errors"
import { ContractDocumentAdapter } from "@open-base/core/commerce/contract/infrastructure/adapters/contract-document.adapter"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { contractCatalogRevisions } from "@open-base/core/database/schema/commerce/contract/contracts"
import {
  contractSnapshotSchema,
  type ContractEntity,
  type ContractSnapshot,
} from "@open-base/core/commerce/contract/domain/entities/contract.entity"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: contractCatalogRevisions, target: "contract" }
const parse = (row: { snapshot_json: string }) =>
  contractSnapshotSchema.parse(JSON.parse(row.snapshot_json))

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
