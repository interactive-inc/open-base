import type { Context } from "@open-base/core/lib/database/execution-context"
import { sql } from "drizzle-orm"
import { toD1Statement } from "@open-base/core/lib/d1/to-d1-statement"
import { SystemPrincipalSecretService } from "@open-base/core/system/identity/lib/auth/system-principal-secret-service"
import { SystemServiceOperationAuthorization } from "@open-base/core/system/authorization/interface/queries/system-service-operation-authorization"
import { SystemAuditWriter } from "@open-base/core/system/audit/interface/operations/system-audit-writer"
import { createAuditEvent } from "@open-base/core/system/audit/lib/events/audit-event"
import { SYSTEM_AUDIT_ACTIONS } from "@open-base/core/system/audit/lib/events/system-audit-action"
import type { AccountId } from "@open-base/core/system/identity/lib/authentication/account-id"
import type { SystemDeliveryEntity } from "@open-base/core/system/delivery/domain/entities/system-delivery.entity"
import { SystemDeliveryRepository } from "@open-base/core/system/delivery/infrastructure/repositories/events/system-delivery.repository"

const systemManagedJobAuditActions = Object.freeze({
  claimed: SYSTEM_AUDIT_ACTIONS.systemManagedJobClaimed,
  succeeded: SYSTEM_AUDIT_ACTIONS.systemManagedJobSucceeded,
  failed: SYSTEM_AUDIT_ACTIONS.systemManagedJobFailed,
  recovered: SYSTEM_AUDIT_ACTIONS.systemManagedJobRecovered,
})

type OperationOptions = Readonly<{
  handlerKey: string
  workerAccountId: AccountId
  clock: () => Date
  /** 読取と保存文の準備だけを行い、副作用は返したtransaction内で確定する。 */
  prepare: (
    job: SystemDeliveryEntity,
    at: Date,
  ) => Promise<ReadonlyArray<D1PreparedStatement> | Error>
}>

type Outcome = Readonly<{ id: string; status: "succeeded" | "queued" | "dead_letter" | "conflict" }>

type Props = Readonly<{
  options: OperationOptions
  original: SystemDeliveryEntity
}>

/** 登録した処理をServiceのleaseで動かし、業務変更と完了記録を一括で確定する。 */
export class SystemManagedJobRunnerAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async run(options: OperationOptions, limit: number): Promise<ReadonlyArray<Outcome> | Error> {
    const repository = new SystemDeliveryRepository(this.c)

    const jobs = await repository.findReady({
      handlerKey: options.handlerKey,
      at: options.clock(),
      limit,
    })

    if (jobs instanceof Error) {
      return jobs
    }

    const outcomes: Outcome[] = []

    for (const job of jobs) {
      const outcome = await this.execute({ options, original: job })

      if (outcome instanceof Error) {
        return outcome
      }

      outcomes.push(outcome)
    }

    return outcomes
  }

  private async authorization(options: OperationOptions, at: Date) {
    try {
      const tokenVersion = await toD1Statement(
        this.c.env.DB,
        sql`SELECT token_version FROM system_accounts WHERE id = ${options.workerAccountId}`,
      ).first<number>("token_version")

      if (tokenVersion === null) {
        return new Error("managed job Service is unavailable")
      }

      const authorization = await new SystemServiceOperationAuthorization(this.c).prepare({
        accountId: options.workerAccountId,
        tokenVersion,
        sessionFamilyId: null,
        permissions: ["batch:execute"],
        now: at,
      })

      if (authorization === "forbidden") {
        return new Error("managed job Service is not authorized")
      }

      return authorization
    } catch (cause) {
      return new Error("managed job authorization failed", { cause })
    }
  }

  private async execute(props: Props): Promise<Outcome | Error> {
    const repository = new SystemDeliveryRepository(this.c)
    const now = props.options.clock()
    const authorization = await this.authorization(props.options, now)

    if (authorization instanceof Error) {
      return authorization
    }

    const recover = await this.recover(props.options, props.original, now, authorization.assertions)

    if (recover instanceof Error) {
      return recover
    }

    if (recover.status === "dead_letter" || recover.status === "conflict") {
      return { id: props.original.id, status: recover.status }
    }

    const current = recover.job
    const material = new SystemPrincipalSecretService()
    const rawToken = material.generateRawSecret()

    if (rawToken instanceof Error) {
      return rawToken
    }

    const hash = await material.hashRawSecret(rawToken)

    if (hash instanceof Error) {
      return hash
    }

    const leased = current.claim(props.options.workerAccountId, hash, now, 60_000)

    if (leased instanceof Error) {
      return leased
    }

    const claimAudit = this.audit(props.options, current.id, "claimed", now)

    if (claimAudit instanceof Error) {
      return claimAudit
    }

    const claimed = await repository.update(current, leased, [
      ...authorization.assertions,
      ...claimAudit,
    ])

    if (claimed instanceof Error) {
      return claimed
    }

    if (claimed === "conflict") {
      return { id: current.id, status: "conflict" }
    }

    const prepared = await props.options
      .prepare(leased, now)
      .catch((cause: unknown) => new Error("managed job preparation failed", { cause }))

    const finishedAt = props.options.clock()

    if (prepared instanceof Error) {
      return this.fail(props.options, leased, hash, finishedAt)
    }

    const completed = leased.succeed(props.options.workerAccountId, hash, finishedAt)

    if (completed instanceof Error) {
      return completed
    }

    const completion = repository.prepareUpdate(leased, completed)

    if (completion instanceof Error) {
      return completion
    }

    const audit = this.audit(props.options, current.id, "succeeded", finishedAt)

    if (audit instanceof Error) {
      return audit
    }

    const currentAuthorization = await this.authorization(props.options, finishedAt)

    if (currentAuthorization instanceof Error) {
      return currentAuthorization
    }

    try {
      const statements = [
        ...completion,
        ...authorization.assertions,
        ...currentAuthorization.assertions,
        ...prepared,
        ...audit,
      ]

      const results = await this.c.env.DB.batch(statements)

      if (results.length !== statements.length || results.some((result) => !result.success)) {
        return new Error("managed job completion batch did not succeed")
      }

      return { id: current.id, status: "succeeded" }
    } catch {
      return this.fail(props.options, leased, hash, props.options.clock())
    }
  }

  private async fail(
    options: OperationOptions,
    leased: SystemDeliveryEntity,
    hash: string,
    at: Date,
  ): Promise<Outcome | Error> {
    const authorization = await this.authorization(options, at)

    if (authorization instanceof Error) {
      return authorization
    }

    const retryAt = new Date(
      at.getTime() + Math.min(3_600_000, 5_000 * 2 ** Math.min(leased.attempt, 10)),
    )

    const failed = leased.fail(options.workerAccountId, hash, "handler.failed", at, retryAt)

    if (failed instanceof Error) {
      return failed
    }

    const audit = this.audit(options, leased.id, "failed", at)

    if (audit instanceof Error) {
      return audit
    }

    const saved = await new SystemDeliveryRepository(this.c).update(leased, failed, [
      ...authorization.assertions,
      ...audit,
    ])

    if (saved instanceof Error) {
      return saved
    }

    if (saved === "conflict") {
      return { id: leased.id, status: "conflict" }
    }

    return { id: leased.id, status: failed.status === "dead_letter" ? "dead_letter" : "queued" }
  }

  private async recover(
    options: OperationOptions,
    job: SystemDeliveryEntity,
    at: Date,
    assertions: ReadonlyArray<D1PreparedStatement>,
  ) {
    if (job.status === "queued") {
      return { status: "queued" as const, job }
    }

    const recovered = job.recover(at)

    if (recovered instanceof Error) {
      return recovered
    }

    const audit = this.audit(options, job.id, "recovered", at)

    if (audit instanceof Error) {
      return audit
    }

    const saved = await new SystemDeliveryRepository(this.c).update(job, recovered, [
      ...assertions,
      ...audit,
    ])

    if (saved instanceof Error) {
      return saved
    }

    if (saved === "conflict") {
      return { status: "conflict" as const }
    }

    if (recovered.status === "dead_letter") {
      return { status: "dead_letter" as const }
    }

    return { status: "queued" as const, job: recovered }
  }

  private audit(
    options: OperationOptions,
    id: string,
    action: keyof typeof systemManagedJobAuditActions,
    at: Date,
  ) {
    const event = createAuditEvent(this.c.var.uuid(), {
      actorAccountId: options.workerAccountId,
      action: systemManagedJobAuditActions[action],
      targetType: "system:job",
      targetId: id,
      outcome: action === "failed" ? "failed" : "succeeded",
      reasonCode: action === "failed" ? "handler.failed" : null,
      authorizationJson: JSON.stringify({
        permission: "batch:execute",
        handlerKey: options.handlerKey,
      }),
      beforeJson: null,
      afterJson: null,
      metadataJson: null,
      occurredAt: at,
    })

    if (event instanceof Error) {
      return event
    }

    return new SystemAuditWriter(this.c).prepareAppend(event)
  }
}
