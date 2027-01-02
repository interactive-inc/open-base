import { ConflictError } from "@open-base/core/lib/errors"
import { PrivacyRequestRepository } from "@open-base/core/compliance/privacy/infrastructure/repositories/privacy-request.repository"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { privacyRequestActions as actions } from "@open-base/core/database/schema/compliance/privacy"
import { PrivacyActionEntity } from "@open-base/core/compliance/privacy/domain/entities/privacy-action.entity"
import { PrivacyActionValue } from "@open-base/core/compliance/privacy/domain/values/privacy-action.value"
import type { CatalogQuery } from "@open-base/core/lib/d1/catalog-query"
import { z } from "zod"

const storage = { table: actions, target: "privacy_action" }
/** 保存する対応の記録。 */
const privacyActionRecordSchema = z.strictObject({
  id: z.string(),
  expected_revision: z.literal(0),
  request_id: z.string(),
  action: z.discriminatedUnion("kind", [
    z.strictObject({
      kind: z.literal("correction"),
      target: z.discriminatedUnion("type", [
        z.strictObject({
          type: z.literal("person"),
          person_id: z.string(),
          revision: z.number(),
        }),
        z.strictObject({
          type: z.literal("employee"),
          employee_id: z.string(),
          revision: z.number(),
        }),
        z.strictObject({
          type: z.literal("inquiry_entry"),
          inquiry_id: z.string(),
          entry_id: z.string(),
        }),
        z.strictObject({
          type: z.literal("other"),
          owner: z.string(),
          reference: z.string(),
        }),
      ]),
      description: z.string(),
    }),
    z.strictObject({
      kind: z.literal("suspension"),
      scope: z.enum(["use", "third_party_provision"]),
      categories: z.array(
        z.enum([
          "identity",
          "contact",
          "employment",
          "inquiry",
          "transaction",
          "provision_record",
          "other",
        ]),
      ),
      description: z.string(),
      effective_on: z.string(),
    }),
    z.strictObject({
      kind: z.literal("disclosure"),
      references: z.array(
        z.strictObject({
          source: z.enum(["inquiry", "provision", "shareholder"]),
          records: z.array(z.strictObject({ id: z.string(), revision: z.number() })),
          withheld: z.number(),
        }),
      ),
    }),
    z.strictObject({
      kind: z.literal("erasure"),
      counts: z
        .strictObject({
          erased: z.number().int().nonnegative(),
          retained: z.number().int().nonnegative(),
          retained_until: z.iso.date().nullable(),
        })
        .optional(),
      target: z.discriminatedUnion("type", [
        z.strictObject({
          type: z.literal("employee"),
          employee_id: z.string(),
          template_code: z.string(),
        }),
        z.strictObject({
          type: z.literal("inquiry"),
          inquiry_id: z.string(),
          basis: z.enum(["retention_expired", "individual_number", "requester_request"]),
        }),
        z.strictObject({
          type: z.literal("health"),
          employee_id: z.string().regex(/^\S{1,128}$/),
          preservation: z.enum(["clear", "held"]),
          preservation_reference: z.uuid(),
          application_number: z.number().int().positive().nullable(),
        }),
        z.strictObject({ type: z.literal("shareholder"), shareholder_id: z.string() }),
        z.strictObject({
          type: z.literal("other"),
          owner: z.string(),
          description: z.string(),
        }),
      ]),
      outcome: z.discriminatedUnion("type", [
        z.strictObject({
          type: z.literal("handed_off"),
          application_number: z.number(),
          preserved_count: z.number(),
        }),
        z.strictObject({ type: z.literal("erased"), revision: z.number() }),
        z.strictObject({
          type: z.literal("nothing_to_erase"),
          detail: z.enum(["already_erased", "not_found"]),
        }),
        z.strictObject({
          type: z.literal("blocked"),
          reason_kind: z.enum(["legal_hold", "retention_period", "statutory_retention", "other"]),
          detail: z.string(),
        }),
      ]),
    }),
  ]),
})

type PrivacyActionRecord = z.infer<typeof privacyActionRecordSchema>

/** 請求の記録を読む範囲。 */
type Page = Omit<CatalogQuery, "search" | "history" | "id">

export class PrivacyActionRepository {
  constructor(private readonly c: Context) {}

  /** 請求の対応を一覧する。参照と範囲だけを返し、記録の中身は持たない。読んだ識別子だけを監査に残す。 */
  list(requestId: string, page: Page) {
    return this.c.var.revisions.read<PrivacyActionRecord>(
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

    return {
      replay: loaded.replay ? this.restore(loaded.replay) : null,
      existing: loaded.current ? this.restore(loaded.current) : null,
    }
  }

  /** `requestRevision` は記録の前に読んだ請求の版。その版が最新のままであることを、保存と同じバッチで確かめる。 */
  async save(
    action: PrivacyActionEntity,
    key: string,
    requestRevision: number,
    statements: readonly D1PreparedStatement[] = [],
  ) {
    const command = {
      id: action.id,
      expected_revision: 0 as const,
      request_id: action.requestId,
      action: action.action,
    }

    try {
      return await this.c.var.revisions.save(storage, {
        command,
        key,
        references: [
          new PrivacyRequestRepository(this.c).requireRevision(action.requestId, requestRevision),
          ...statements,
        ],
      })
    } catch (error) {
      if (
        error instanceof Error &&
        /attachment_preserved|attachment_key_destruction_incomplete/.test(error.message)
      ) {
        return new ConflictError("health_attachment_not_erasable", undefined, { cause: error })
      }

      throw error
    }
  }

  private restore(stored: Readonly<{ snapshot_json: string }>) {
    return PrivacyActionEntity.from(
      new PrivacyActionValue(privacyActionRecordSchema.parse(JSON.parse(stored.snapshot_json))),
    )
  }
}
