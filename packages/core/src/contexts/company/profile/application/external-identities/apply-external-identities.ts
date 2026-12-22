import type { ExternalIdentityImportRepository } from "@open-base/core/company/profile/infrastructure/repositories/external-identities/external-identity-import.repository"
import { omitKeys } from "@open-base/core/lib/utils"
import type { Context } from "@open-base/core/lib/database/execution-context"
import {
  ExternalIdentityImportEntity,
  type ExternalIdentityImportInput,
} from "@open-base/core/company/profile/domain/entities/external-identity-import.entity"
import type { SystemMachineOperationActor } from "@open-base/core/system/authorization/interface/queries/authorize-machine-operation"

type Failure =
  | Readonly<{
      kind: "conflict"
      reason: string
    }>
  | Readonly<{
      kind: "forbidden"
    }>
  | Readonly<{
      kind: "invalid"
      reason: string
    }>
  | Readonly<{
      kind: "unavailable"
      cause: unknown
    }>

type Summary = Readonly<{ created: number; updated: number; skipped: number }>

type ExternalIdentityImportResult =
  | Failure
  | Readonly<{
      kind: "applied"
      summary: Summary
      organizationRevision: number
      replayed: boolean
    }>

type Deps = Readonly<{
  externalIdentityImportRepository: ExternalIdentityImportRepository
}>

type Props = Readonly<{
  commandId: string
  expectedRevision: number
  reason: string
  identities: ExternalIdentityImportInput["identities"]
  actor: SystemMachineOperationActor
  now: Date
}>

/** 機械主体が外部identityの版付き変更を会社の正本へ取り込む。 */
export class ApplyExternalIdentities {
  constructor(
    private readonly c: Context,
    private readonly deps: Deps,
  ) {
    Object.freeze(this)
  }

  async execute(props: Props): Promise<ExternalIdentityImportResult> {
    const command = ExternalIdentityImportEntity.create(omitKeys(props, ["actor", "now"]))

    if (command instanceof Error) {
      return { kind: "invalid", reason: "input" }
    }

    return this.deps.externalIdentityImportRepository.apply(command, props.actor, props.now)
  }
}
