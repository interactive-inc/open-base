import {
  privacyActionRules,
  type StoredPrivacyAction,
} from "@open-base/core/compliance/privacy/lib/privacy-action-rules"
import { PrivacyRequestRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-request.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { privacyRequestActions as actions } from "@open-base/core/database/schema/compliance/privacy/privacy"
import type { PrivacyActionEntity } from "@open-base/core/compliance/privacy/domain/entities/privacy-action.entity"
import type { PrivacyRecordPage } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-verification.repository"

const storage = { table: actions, target: "privacy_action" }
const parse = (row: { snapshot_json: string }) =>
  privacyActionRules.storedPrivacyActionSchema.parse(JSON.parse(row.snapshot_json))

export class PrivacyActionRepository {
  constructor(private readonly c: Context) {}

  /** 請求の対応を一覧する。参照と範囲だけを返し、記録の中身は持たない。読んだ識別子だけを監査に残す。 */
  list(requestId: string, page: PrivacyRecordPage) {
    return this.c.var.revisions.read<StoredPrivacyAction>(
      {
        ...storage,
        predicate: () => sql`0`,
        scope: sql`json_extract(current.snapshot_json, '$.request_id') = ${requestId}`,
      },
      { ...page, history: false },
    )
  }

  /** 同じ冪等キーで記録した対応と、同じ識別子の対応を一度に読む。 */
  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(actions, {
      id,
      key,
      compare: "first",
    })

    const replay = loaded.replay
    const current = loaded.current

    return {
      replay: replay ? { snapshot: parse(replay), revision: replay.revision } : null,
      existing: current ? parse(current) : null,
    }
  }

  /** 読んだ請求の版が最新のままであることを、保存と同じバッチで確かめる。 */
  save(action: PrivacyActionEntity, key: string) {
    const command = {
      id: action.id,
      expected_revision: 0 as const,
      request_id: action.requestId,
      action: action.action,
    }

    return this.c.var.revisions.save(storage, {
      command,
      key,
      references: [
        new PrivacyRequestRepository(this.c).requireRevision(
          action.requestId,
          action.requestRevision,
        ),
      ],
    })
  }
}
