import type { ApprovedSubmission } from "@open-base/core/system/workflow/domain/values/approved-submission.value"
import { toSha256Hex } from "@open-base/core/lib/crypto/to-sha256-hex"
import {
  purchaseCommandSchema,
  type PurchaseCommand,
} from "@open-base/core/commerce/purchase/domain/purchase-command"
import {
  PurchaseEntity,
  purchaseCommandOf,
  purchaseNoticeDocument,
} from "@open-base/core/commerce/purchase/domain/entities/purchase.entity"
import type { PurchaseRepository } from "@open-base/core/commerce/purchase/infrastructure/repositories/purchase.repository"

type Repository = Pick<PurchaseRepository, "load" | "save">

export type PurchasePreparation = Readonly<{
  accountId: string
  /** 申請番号の承認を、依頼した人と依頼の版を記録した時刻で確かめる。 */
  authorize: (
    number: number,
    author: string,
    submittedAt: string,
  ) => Promise<{ approval: ApprovedSubmission; guard: D1PreparedStatement }>
  /** 取引先と契約を、版の追記と同じバッチで確かめる文。 */
  references: (purchase: PurchaseEntity) => readonly D1PreparedStatement[]
}>

/**
 * 購買の版を一つ足す。同じ冪等キーの再送は保存済みの版を返し、内容が違えば拒否する。
 * 発注の版は、直前の依頼の版に結び付いた承認を合成側で確かめ、同じバッチで照合する。
 */
export async function savePurchase(
  repository: Repository,
  input: PurchaseCommand,
  key: string,
  prepare: PurchasePreparation,
) {
  const command = purchaseCommandSchema.parse(input)
  const { replay, latest, recordedAt } = await repository.load(command.id, key)
  if (replay)
    return JSON.stringify(purchaseCommandOf(replay.snapshot)) === JSON.stringify(command)
      ? { id: command.id, revision: replay.revision }
      : "idempotency_key_reused"
  if ((latest ? latest.expected_revision + 1 : 0) !== command.expected_revision)
    return "purchase_revision_conflict"
  const authorization =
    command.change.type === "ordered" && latest && recordedAt
      ? await prepare.authorize(command.change.application_number, latest.requested_by, recordedAt)
      : null
  const document = purchaseNoticeDocument(command)
  const purchase = PurchaseEntity.change(latest, command, {
    accountId: prepare.accountId,
    approval: authorization?.approval ?? null,
    noticeDigest: document === null ? null : await toSha256Hex(document),
  })
  if (typeof purchase === "string") return purchase
  return repository.save(purchase, key, [
    ...(authorization ? [authorization.guard] : []),
    ...prepare.references(purchase),
  ])
}
