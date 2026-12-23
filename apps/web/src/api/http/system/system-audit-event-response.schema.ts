import { z } from "zod"

/** 開示条件を適用して読んだ監査。伏せた項目は値を null にし、名前を redacted_fields で返す。 */
export const systemAuditEventResponseSchema = z
  .strictObject({
    eventId: z.string().min(1).max(256),
    actorAccountId: z.string().nullable(),
    action: z.string().min(1).max(200),
    targetType: z.string().min(1).max(100),
    targetId: z.string().nullable(),
    outcome: z.enum(["succeeded", "denied", "failed"]),
    reasonCode: z.string().nullable(),
    authorizationJson: z.string().nullable(),
    beforeJson: z.string().nullable(),
    afterJson: z.string().nullable(),
    metadataJson: z.string().nullable(),
    occurredAtEpochMilliseconds: z
      .number()
      .int()
      .refine((value) => Number.isFinite(new Date(value).getTime())),
    redactedFields: z
      .array(
        z.enum([
          "actor_account_id",
          "target_id",
          "reason_code",
          "authorization_json",
          "before_json",
          "after_json",
          "metadata_json",
        ]),
      )
      .readonly(),
  })
  .transform((event) => ({
    event_id: event.eventId,
    actor_account_id: event.actorAccountId,
    action: event.action,
    target_type: event.targetType,
    target_id: event.targetId,
    outcome: event.outcome,
    reason_code: event.reasonCode,
    authorization_json: event.authorizationJson,
    before_json: event.beforeJson,
    after_json: event.afterJson,
    metadata_json: event.metadataJson,
    occurred_at: new Date(event.occurredAtEpochMilliseconds).toISOString(),
    redacted_fields: event.redactedFields,
  }))
