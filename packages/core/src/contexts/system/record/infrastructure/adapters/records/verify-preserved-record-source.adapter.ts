import { VerifyPreservedRecordContentAdapter } from "@open-base/core/system/record/infrastructure/adapters/records/verify-preserved-record-content.adapter"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { PreservedRecordAuthorizationAdapter } from "@open-base/core/system/record/infrastructure/adapters/records/preserved-record-authorization.adapter"
import { BuildPreservedRecordRetentionGuardAdapter } from "@open-base/core/system/record/infrastructure/adapters/records/build-preserved-record-retention-guard.adapter"
import { PreservedRecordRepository } from "@open-base/core/system/record/infrastructure/repositories/records/preserved-record.repository"
import type { SystemAttachmentStorageContext } from "@open-base/core/system/identity/interface/ports/system-context"
import type { SystemReadAuthentication } from "@open-base/core/system/identity/lib/authentication/system-read-authentication"
import { PreservedRecordSourceValue } from "@open-base/core/system/record/domain/values/records/preserved-record-source.value"
import { DisclosePreservedRecordContent } from "@open-base/core/system/record/interface/queries/disclose-preserved-record-content"
import { DisclosePreservedRecordPersistenceAdapter } from "@open-base/core/system/record/infrastructure/adapters/records/disclose-preserved-record-persistence.adapter"

type OperationOptions = Context &
  SystemAttachmentStorageContext &
  Readonly<{
    assertions: ReadonlyArray<D1PreparedStatement>
  }>

type Props = Readonly<{
  options: OperationOptions
  authentication: SystemReadAuthentication
  recordId: string
  purpose: string
  source: PreservedRecordSourceValue
}>

/** 現在の開示資格で保全本文を復号・監査し、期待する原記録の内容と来歴を照合する。 */
export class VerifyPreservedRecordSourceAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    if (props.options.assertions.length === 0) {
      return new Error("source verification guards required")
    }

    const recordAuthorization = new PreservedRecordAuthorizationAdapter(this.c)

    const proof = await recordAuthorization.authorize({
      action: "read",
      authentication: props.authentication,
      at: this.c.var.now(),
    })

    if (proof instanceof Error) {
      return proof
    }

    if (proof === null) {
      return new Error("record source verification denied")
    }

    const authorization = proof.assertions(this.c.var.now())

    if (authorization instanceof Error) {
      return authorization
    }

    const first = authorization.at(0)

    if (first === undefined) {
      return new Error("record source verification authorization unavailable")
    }

    const persistence = new DisclosePreservedRecordPersistenceAdapter(this.c).withAuthorization({
      assertions: [first, ...authorization.slice(1), ...props.options.assertions],
    })

    const verifier = new VerifyPreservedRecordContentAdapter(this.c)

    const query = new DisclosePreservedRecordContent(
      this.c,
      persistence,
      verifier,
      props.options.env,
    )

    const disclosed = await query.execute({
      accountId: props.authentication.accountId,
      recordId: props.recordId,
      action: "read",
      purpose: props.purpose,
    })

    if (disclosed instanceof Error) {
      return disclosed
    }

    const source = PreservedRecordSourceValue.create(disclosed.source)

    if (source instanceof Error) {
      return source
    }

    if (!props.source.matchesSource(source)) {
      return new Error("preserved content differs from expected source")
    }

    const record = await new PreservedRecordRepository(this.c).find(
      {
        assertions: disclosed.assertions,
      },
      disclosed.recordId,
    )

    if (record instanceof Error) {
      return record
    }

    if (record === null || !record.source.matchesSource(source)) {
      return new Error("preserved record receipt changed")
    }

    const retention = await new BuildPreservedRecordRetentionGuardAdapter(this.c).build(
      {
        assertions: disclosed.assertions,
      },
      record,
      this.c.var.now(),
    )

    if (retention instanceof Error) {
      return retention
    }

    return Object.freeze({
      recordId: disclosed.recordId,
      source: source.fields(),
      assertions: retention.assertions,
    })
  }
}
