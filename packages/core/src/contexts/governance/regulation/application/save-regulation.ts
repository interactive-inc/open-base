import type { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import {
  regulationCommandSchema,
  type RegulationCommand,
  type RegulationDocument,
} from "@open-base/core/governance/regulation/domain/regulation-command"
import {
  RegulationEntity,
  regulationCommandOf,
  requiresRegulationRenewalOwner,
} from "@open-base/core/governance/regulation/domain/entities/regulation.entity"
import type { RegulationRepository } from "@open-base/core/governance/regulation/infrastructure/repositories/regulation.repository"

type Context = Readonly<{ regulations: Pick<RegulationRepository, "load" | "save"> }>

/** 合成側がSystemの承認と添付、Companyの名簿から用意する。 */
export type RegulationPreparation = Readonly<{
  accountId: string
  /** 申請番号の承認を、下書きを記録した人と下書きの版を記録した時刻で確かめる。 */
  authorize: (
    number: number,
    author: string,
    submittedAt: string,
  ) => Promise<{ approval: ApprovedSubmission; guard: D1PreparedStatement }>
  /** 更新の担当者が今日在籍しているか。 */
  isActiveEmployee: (employeeId: string) => Promise<boolean>
  /** 新しく足す原本をSystemの添付で照合し、版の追記と同じバッチで紐付ける文を返す。 */
  documents: (added: readonly RegulationDocument[]) => Promise<readonly D1PreparedStatement[]>
}>

/**
 * 規程か協定の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。確定は、直前の下書きの版に
 * 結び付いた本人以外の承認を合成側で確かめ、同じバッチで照合する。更新の担当者を決めるか変える下書きでは、その人が
 * 今日在籍していることをCompanyで確かめる。新しく足す原本はSystemの添付の内容と名前で固定し、同じバッチで紐付ける。
 */
export async function saveRegulation(
  c: Context,
  input: RegulationCommand,
  key: string,
  preparation: RegulationPreparation,
) {
  const command = regulationCommandSchema.parse(input)
  const { replay, latest, recordedAt } = await c.regulations.load(command.id, key)
  if (replay)
    return JSON.stringify(regulationCommandOf(replay.snapshot)) === JSON.stringify(command)
      ? { id: command.id, revision: replay.revision }
      : "idempotency_key_reused"
  if ((latest ? latest.expected_revision + 1 : 0) !== command.expected_revision)
    return "regulation_revision_conflict"
  const { change, renewal } = command
  if (
    requiresRegulationRenewalOwner(latest, command) &&
    renewal !== null &&
    !(await preparation.isActiveEmployee(renewal.owner_employee_id))
  )
    return "regulation_renewal_owner_unavailable"
  const authorization =
    change.type === "established" && latest?.status === "draft" && recordedAt
      ? await preparation.authorize(change.application_number, latest.drafted_by, recordedAt)
      : null
  const regulation = RegulationEntity.change(latest, command, {
    accountId: preparation.accountId,
    approval: authorization?.approval ?? null,
  })
  if (typeof regulation === "string") return regulation
  const references = authorization ? [authorization.guard] : []
  if (regulation.addedDocuments.length > 0)
    references.push(...(await preparation.documents(regulation.addedDocuments)))
  return c.regulations.save(regulation, key, references)
}
