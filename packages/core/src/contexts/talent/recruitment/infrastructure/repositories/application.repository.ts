import { sql } from "drizzle-orm"
import {
  recruitmentApplicationRevisions as applications,
  recruitmentPostingRevisions as postings,
} from "@open-base/core/database/schema/talent/recruitment/recruitments"
import {
  applicationApprovalPayload,
  applicationSnapshotSchema,
  type ApplicationEntity,
  type ApplicationSnapshot,
} from "@open-base/core/talent/recruitment/domain/entities/application.entity"
import { loadCatalogRevision } from "@open-base/core/lib/d1/load-catalog-revision"
import { readCatalogRevisions } from "@open-base/core/lib/d1/read-catalog-revisions"
import { saveCatalogRevision } from "@open-base/core/lib/d1/save-catalog-revision"
import type { CatalogQuery, CatalogStorageContext } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: applications, target: "recruitment_application" }
const parse = (row: { snapshot_json: string }) =>
  applicationSnapshotSchema.parse(JSON.parse(row.snapshot_json))

/**
 * 候補者と応募の版の保存先。一覧は、応募が属する求人の最新の版で選考に関わる人にだけ返し、
 * 返す識別子と版を開示の前に監査へ記録する。
 */
export class ApplicationRepository {
  constructor(
    private readonly c: CatalogStorageContext,
    private readonly employeeId: string,
  ) {}

  async list(query: CatalogQuery) {
    const rows = await readCatalogRevisions<ApplicationSnapshot>(
      this.c,
      {
        ...storage,
        predicate: (search) =>
          sql`json_extract(current.snapshot_json,'$.candidate_id')=${search} OR json_extract(current.snapshot_json,'$.posting_id')=${search} OR json_extract(current.snapshot_json,'$.status')=${search} OR instr(lower(json_extract(current.snapshot_json,'$.candidate.name')),lower(${search}))>0`,
        scope: sql`EXISTS (
          SELECT 1 FROM ${postings} posting, json_each(posting.snapshot_json, '$.selectors') selector
          WHERE posting.record_id = json_extract(current.snapshot_json, '$.posting_id')
            AND posting.revision = (
              SELECT max(${postings.revision}) FROM ${postings} WHERE ${postings.recordId} = posting.record_id
            )
            AND selector.value = ${this.employeeId}
        )`,
      },
      query,
    )
    return rows.map((row) => {
      const {
        record_id: _id,
        revision,
        actor_account_id: _actor,
        recorded_at: _time,
        request_id: _request,
        ...snapshot
      } = row
      const parsed = applicationSnapshotSchema.parse({
        ...snapshot,
        expected_revision: revision - 1,
      })
      return { ...row, approval_payload: applicationApprovalPayload(parsed) }
    })
  }

  async load(id: string, key: string) {
    const { replay, current } = await loadCatalogRevision(this.c, applications, {
      id,
      key,
      compare: "latest",
    })
    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      latest: current ? parse(current) : null,
      recordedAt: current?.recorded_at ?? null,
    }
  }

  save(application: ApplicationEntity, key: string, references: readonly D1PreparedStatement[]) {
    return saveCatalogRevision(this.c, storage, {
      command: application.snapshot,
      key,
      references,
    })
  }
}
