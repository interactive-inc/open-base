import type { Context } from "@open-base/core/lib/database/execution-context"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { journalChanges } from "@open-base/core/database/statements/company/revision/journal-changes"
import type { EmployeeResourceAdoptionConfirmation } from "@open-base/core/company/workforce/domain/values/employee-resource-adoption-correction.value"
import { CompanyValidationError } from "@open-base/core/company/kernel/domain/errors"
import { CanonicalSystemJsonValue } from "@open-base/core/system/workflow/domain/values/audit/canonical-system-json.value"

/** 各対象の訂正版を順番に追記し、元の版を更新せず公開headを進める。 */
export class EmployeeResourceAdoptionCorrectionAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  prepare(
    props: Readonly<{
      confirmed: ReadonlyArray<EmployeeResourceAdoptionConfirmation>
      commandId: string
      partCommandPrefix: string
      organizationRevision: number
    }>,
  ): ReadonlyArray<D1PreparedStatement> | CompanyValidationError {
    const statements: D1PreparedStatement[] = []
    const maximum = Math.max(0, ...props.confirmed.map((entry) => entry.corrections.length))

    for (const index of Array.from({ length: maximum }, (_, offset) => offset)) {
      const rows: string[] = []

      for (const entry of props.confirmed) {
        const resource = entry.corrections[index]

        if (resource === undefined) {
          continue
        }

        const attributes = CanonicalSystemJsonValue.create(resource.attributes)

        if (attributes instanceof Error) {
          return this.invalid()
        }

        rows.push(
          JSON.stringify({
            type: resource.type,
            id: resource.id,
            revision: resource.revision,
            state: resource.state,
            effectiveFrom: resource.effectiveFrom,
            effectiveTo: resource.effectiveTo,
            attributesJson: attributes.toString(),
            actorAccountId: entry.command.actorAccountId,
            reason: entry.command.reason,
            recordedAt: entry.command.recordedAt,
          }),
        )
      }

      const payload = `[${rows.join(",")}]`

      if (new TextEncoder().encode(payload).length > 1_750_000) {
        return this.invalid()
      }

      statements.push(
        toD1Statement(
          this.c.env.DB,
          journalChanges.appendCorrection({
            payload,
            organizationRevision: props.organizationRevision + index,
            commandId: index === 0 ? props.commandId : `${props.partCommandPrefix}:${index}`,
          }),
        ),
        toD1Statement(
          this.c.env.DB,
          journalChanges.advanceCorrectionHead({
            payload,
            organizationRevision: props.organizationRevision + index,
          }),
        ),
      )
    }

    if (statements.length > 40) {
      return this.invalid()
    }

    return statements
  }

  private invalid() {
    return new CompanyValidationError(
      "一括接続の訂正履歴が大きすぎるか不正です",
      "employee_resource_adoption_batch_too_large",
    )
  }
}
