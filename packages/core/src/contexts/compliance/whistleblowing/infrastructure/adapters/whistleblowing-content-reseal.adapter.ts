import { WhistleblowingAccessEventRepository } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-access-event.repository"
import type { JsonSealer } from "@open-base/core/lib/crypto/json-sealer"
import type { Context } from "@open-base/core/lib/database/execution-context"
import {
  whistleblowingEntries as entries,
  whistleblowingExclusionRevisions as exclusions,
  whistleblowingReportRevisions as revisions,
  whistleblowingReporterMessages as messages,
  whistleblowingReports as reports,
} from "@open-base/core/database/schema/compliance/whistleblowing/whistleblowing"
import { countSealedRows } from "@open-base/core/lib/d1/count-sealed-rows"
import { resealSealedRows } from "@open-base/core/lib/d1/reseal-sealed-rows"
import type { SealedRowsTarget } from "@open-base/core/lib/d1/sealed-rows-target"

/**
 * 封筒を持つ表と、暗号文を結び付けた行。通報は版0、通報者が足した情報は情報の番号、版と記録と除外は行の版に結び付く。
 * 担当者の指定と周知の記録は暗号化しないので含めない。
 */
const TARGETS: ReadonlyArray<SealedRowsTarget> = [
  { table: reports, column: reports.contentJson, id: reports.id, revision: 0 },
  {
    table: messages,
    column: messages.contentJson,
    id: messages.reportId,
    revision: messages.sequence,
  },
  {
    table: revisions,
    column: revisions.snapshotJson,
    id: revisions.recordId,
    revision: revisions.revision,
  },
  {
    table: entries,
    column: entries.snapshotJson,
    id: entries.recordId,
    revision: entries.revision,
  },
  {
    table: exclusions,
    column: exclusions.snapshotJson,
    id: exclusions.recordId,
    revision: exclusions.revision,
  },
]

/**
 * 通報の中身を古い鍵から今の鍵へ暗号化し直し、鍵の識別子を使う行を数える。中身を開くのは暗号化し直す間だけで、
 * 返すのは表の名前と行の数だけ。
 */
export class WhistleblowingContentResealAdapter {
  constructor(private readonly c: Context) {}

  /** 鍵の識別子を使う行の数を表ごとに返す。 */
  count(keyId: number) {
    return countSealedRows(this.c.env.DB, TARGETS, keyId)
  }

  /**
   * 元の鍵の識別子を使う行を `limit` 行まで暗号化し直し、同じバッチで通報の監査に、元と今の鍵の識別子と行の数だけを残す。
   */
  reseal(
    input: Readonly<{ fromKeyId: number; limit: number }>,
    actor: Readonly<{ accountId: string; requestId: string; now: Date; today: string }>,
    sealer: JsonSealer,
  ) {
    return resealSealedRows({ db: this.c.env.DB, sealer }, TARGETS, input, (reseal) =>
      new WhistleblowingAccessEventRepository(this.c).prepare({
        actor: "operator",
        accountId: actor.accountId,
        requestId: actor.requestId,
        occurredAt: actor.now,
        occurredOn: actor.today,
        action: "resealed",
        reseal,
      }),
    )
  }
}
