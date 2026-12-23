import { z } from "zod"

const schema = z
  .object({
    organizationRevision: z.number().int().nonnegative().nullable(),
    lifecycleRevision: z.number().int().nonnegative(),
    pendingOperations: z.number().int().nonnegative(),
    organizationUnit: z
      .object({ id: z.string(), createdAt: z.number().int().nonnegative() })
      .readonly(),
    bindingOrganizationId: z.string().nullable(),
    periods: z
      .array(
        z
          .object({
            periodId: z.string(),
            revision: z.number().int().positive(),
            organizationUnitId: z.string(),
            code: z.string(),
            officialName: z.string(),
            kind: z.enum(["COMPANY", "DIVISION", "DEPARTMENT", "TEAM", "OTHER"]),
            parentOrganizationUnitId: z.string().nullable(),
            startsOn: z.string().date(),
            endsOn: z.string().date().nullable(),
            isVoid: z.number().int().min(0).max(1),
            recordedByActionId: z.string(),
            recordedAt: z.number().int().nonnegative(),
            actorAccountId: z.string(),
            reason: z.string(),
            evidenceReferencesJson: z.string(),
            requestFingerprint: z.string(),
          })
          .readonly(),
      )
      .readonly(),
  })
  .readonly()
type CompanyBootstrapRootSnapshot = z.infer<typeof schema>
type Props = Readonly<{
  value: CompanyBootstrapRootSnapshot
  sourceJson: string
}>

/** 会社の初期化の前に確かめる、最上位の組織の全期間と元の変更記録を固定する。 */
export class CompanyBootstrapRootSnapshotValue {
  readonly value
  readonly sourceJson
  private constructor(props: Props) {
    this.value = props.value
    this.sourceJson = props.sourceJson
    Object.freeze(this)
  }
  static create(sourceJson: string): CompanyBootstrapRootSnapshotValue | Error {
    try {
      if (new TextEncoder().encode(sourceJson).length > 750_000) {
        return new Error("company bootstrap root snapshot is too large")
      }

      const parsed = schema.safeParse(JSON.parse(sourceJson))

      if (!parsed.success) {
        return parsed.error
      }

      return new CompanyBootstrapRootSnapshotValue(
        Object.freeze({ value: parsed.data, sourceJson }),
      )
    } catch (cause) {
      return new Error("invalid company bootstrap root snapshot", { cause })
    }
  }
}
