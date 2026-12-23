import { privacyFieldsRules } from "@open-base/core/compliance/privacy/lib/privacy-fields-rules"
import { z } from "zod"
import { PrivacyRequestRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-request.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { privacyRequestVerifications as verifications } from "@open-base/core/database/schema/compliance/privacy"
import type { PrivacyVerificationEntity } from "@open-base/core/compliance/privacy/domain/entities/privacy-verification.entity"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-storage"

const storage = { table: verifications, target: "privacy_verification" }

/** 保存する本人確認の記録。 */
const privacyVerificationRecordSchema = z.strictObject({
  id: privacyFieldsRules.id,
  expected_revision: z.literal(0),
  request_id: privacyFieldsRules.id,
  subject: z.enum(["requester", "agent"]),
  method: z.enum([
    "in_person_document",
    "mailed_document",
    "registered_account",
    "registered_phone_callback",
    "other",
  ]),
  result: z.enum(["verified", "failed"]),
  verified_at: z.iso.datetime({ offset: true }),
  note: privacyFieldsRules.text(1000).nullable(),
})

type PrivacyVerificationRecord = z.infer<typeof privacyVerificationRecordSchema>

const parse = (row: { snapshot_json: string }) =>
  privacyVerificationRecordSchema.parse(JSON.parse(row.snapshot_json))

export type PrivacyRecordPage = Omit<CatalogQuery, "search" | "history" | "id">

export class PrivacyVerificationRepository {
  constructor(private readonly c: Context) {}

  /** 請求の本人確認を一覧する。読んだ識別子だけを監査に残す。 */
  list(requestId: string, page: PrivacyRecordPage) {
    return this.c.var.revisions.read<PrivacyVerificationRecord>(
      {
        ...storage,
        predicate: () => sql`0`,
        scope: sql`json_extract(current.snapshot_json, '$.request_id') = ${requestId}`,
      },
      { ...page, history: false },
    )
  }

  /** 同じ冪等キーで記録した確認と、同じ識別子の確認を一度に読む。 */
  async load(id: string, key: string) {
    const loaded = await this.c.var.revisions.load(verifications, {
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
  save(verification: PrivacyVerificationEntity, key: string) {
    const command = {
      id: verification.id,
      expected_revision: 0 as const,
      request_id: verification.requestId,
      subject: verification.subject,
      method: verification.method,
      result: verification.result,
      verified_at: verification.verifiedAt,
      note: verification.note,
    }

    return this.c.var.revisions.save(storage, {
      command,
      key,
      references: [
        new PrivacyRequestRepository(this.c).requireRevision(
          verification.requestId,
          verification.requestRevision,
        ),
      ],
    })
  }
}
