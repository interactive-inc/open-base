import {
  ExternalIdentityImportEntity,
  type ExternalIdentityImportInput,
} from "@open-base/core/company/profile/domain/entities/external-identity-import.entity"
import {
  ExternalIdentityImportRepository,
  type ExternalIdentityImportResult,
} from "@open-base/core/company/profile/infrastructure/repositories/external-identities/external-identity-import.repository"
import type { SystemMachineOperationActor } from "@open-base/core/system/authorization/interface/ports/machine-actor"

type Context = Readonly<{
  repository: ExternalIdentityImportRepository
  actor: SystemMachineOperationActor
  now: () => Date
}>

/** 機械主体が外部identityの版付き変更を会社の正本へ取り込む。 */
export class ApplyExternalIdentities {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(input: ExternalIdentityImportInput): Promise<ExternalIdentityImportResult> {
    const command = ExternalIdentityImportEntity.create(input)
    if (command instanceof Error) return { kind: "invalid", reason: "input" }
    return this.c.repository.apply(command, this.c.actor, this.c.now())
  }
}
