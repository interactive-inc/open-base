import { z } from "zod"
import { RegulationChangeValue } from "@open-base/core/governance/regulation/domain/values/regulation-change.value"

/** 規程と協定の種類。 */
const regulationKindSchema = z.enum(["work_rules", "rule", "overtime_agreement", "agreement"])

const idSchema = z.uuid().lowercase()

const dateSchema = z.iso.date().refine((value) => value >= "1900-01-01", "date out of range")

/**
 * 協定に定めた上限の値。キーは他の機能が読むときの名前で、版の中で重複させない。値は整数で、時間の端数は分で書く。
 * 法定の上限と照らした判定はしない。
 */
const limitSchema = z.strictObject({
  key: z.string().regex(/^[a-z][a-z0-9_]{0,63}$/),
  label: z.string().trim().min(1).max(200),
  value: z.number().int().nonnegative().max(1000000),
  unit: z.enum(["minutes", "hours", "days", "times"]),
})

/** 原本の添付。Systemの添付の内容のハッシュと名前で版に固定する。 */
const documentSchema = z.strictObject({
  attachment_id: z.uuid().lowercase(),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
  file_name: z.string().min(1).max(255),
  content_type: z.string().min(1).max(255),
  byte_size: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
})

/** 協定の更新の担当者。有効期間の終わりの何日前から知らせるかを持つ。担当者はCompanyの従業員。 */
const renewalSchema = z.strictObject({
  owner_employee_id: idSchema,
  notice_days: z.number().int().min(0).max(365),
})

const changeSchema = z.discriminatedUnion("type", [
  z.strictObject({ type: z.literal("drafted") }),
  z.strictObject({
    type: z.literal("established"),
    /** Systemの申請と判断の番号で、承認を受けた申請だけを確定に使う。 */
    application_number: z.number().int().positive().max(2147483647),
  }),
  z.strictObject({ type: z.literal("cancelled") }),
])

/**
 * 規程か協定の一つの版。下書き（drafted）、承認を受けた確定（established）、一度も確定していない規程の取消
 * （cancelled）を `change` で区別する。改定は確定した規程に下書きを足し、承認を受けてから確定の版を足す。
 */
export const regulationInputSchema = z
  .strictObject({
    id: idSchema,
    expected_revision: z.number().int().min(0).max(2147483646),
    /**
     * 規程と協定の種類。就業規則（work_rules）、その他の社内規程（rule）、時間外・休日労働の協定（overtime_agreement）、
     * その他の労使協定（agreement）。最初の版から変えない。
     */
    kind: regulationKindSchema,
    title: z.string().trim().min(1).max(200),
    body: z.string().trim().min(1).max(100000),
    /** 施行日。協定では有効期間の始まり。 */
    effective_from: dateSchema,
    /** 終了日。この日まで有効で、無ければ次の版の施行日まで続く。時間外・休日労働の協定では必須。 */
    effective_until: dateSchema.nullable(),
    limits: z.array(limitSchema).max(50),
    documents: z.array(documentSchema).max(20),
    renewal: renewalSchema.nullable(),
    /** 改定の要点。確定した版のある規程の下書きで必須にし、最初の版では持たない。 */
    amendment_summary: z.string().trim().min(1).max(2000).nullable(),
    change: changeSchema,
    reason: z.string().trim().min(1).max(1000),
  })
  .refine(RegulationChangeValue.isWellFormed, "invalid regulation")
