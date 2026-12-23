import { z } from "zod"
import { PrivacyRequestRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-request.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { privacyRequestVerifications as verifications } from "@open-base/core/database/schema/compliance/privacy"
import { PrivacyVerificationEntity } from "@open-base/core/compliance/privacy/domain/entities/privacy-verification.entity"
import { PrivacyVerificationValue } from "@open-base/core/compliance/privacy/domain/values/privacy-verification.value"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"

const storage = { table: verifications, target: "privacy_verification" }

/** 保存する本人確認の記録。 */
const privacyVerificationRecordSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.literal(0),
  request_id: z.string(),
  subject: z.enum(["requester", "agent"]),
  method: z.enum([
    "in_person_document",
    "mailed_document",
    "registered_account",
    "registered_phone_callback",
    "other",
  ]),
  result: z.enum(["verified", "failed"]),
  verified_at: z.string(),
  note: z.string().nullable(),
})

type PrivacyVerificationRecord = z.infer<typeof privacyVerificationRecordSchema>

/** 請求の記録を読む範囲。 */
type Page = Omit<CatalogQuery, "search" | "history" | "id">

export class PrivacyVerificationRepository {
  constructor(private readonly c: Context) {}

  /** 請求の本人確認を一覧する。読んだ識別子だけを監査に残す。 */
  list(requestId: string, page: Page) {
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

    return {
      replay: loaded.replay ? this.restore(loaded.replay) : null,
      existing: loaded.current ? this.restore(loaded.current) : null,
    }
  }

  /** `requestRevision` は記録の前に読んだ請求の版。その版が最新のままであることを、保存と同じバッチで確かめる。 */
  save(verification: PrivacyVerificationEntity, key: string, requestRevision: number) {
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
          requestRevision,
        ),
      ],
    })
  }

  private restore(stored: Readonly<{ snapshot_json: string }>) {
    return PrivacyVerificationEntity.from(
      new PrivacyVerificationValue(
        privacyVerificationRecordSchema.parse(JSON.parse(stored.snapshot_json)),
      ),
    )
  }
}
