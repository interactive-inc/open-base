import {
  resealWhistleblowingContent,
  type WhistleblowingResealActor,
} from "@open-base/core/compliance/whistleblowing/application/reseal-whistleblowing-content"
import { WhistleblowingContentResealAdapter } from "@open-base/core/compliance/whistleblowing/infrastructure/adapters/whistleblowing-content-reseal.adapter"
import { WhistleblowingAccessEventRepository } from "@open-base/core/compliance/whistleblowing/infrastructure/repositories/whistleblowing-access-event.repository"
import type { WhistleblowingContentContext } from "@open-base/core/compliance/whistleblowing/interface/ports/whistleblowing-content-sealer"

/**
 * 鍵を替えた後に、古い鍵で暗号化した通報の中身を今の鍵で暗号化し直す公開操作。合成側が、配備を運用する人の本人で
 * あることと、古い鍵と今の鍵の両方を持つ鍵の一覧（`WHISTLEBLOWING_CONTENT_KEYS`）を確かめて渡す。HTTP、CLI、MCPの
 * 入口は持たない。`reseal` を残りが0になるまで呼び、`count` で古い鍵の識別子を使う行がすべての表で0になったことを
 * 確かめてから、古い鍵を一覧から外す。
 */
export function openWhistleblowingContentReseal(
  c: Readonly<{ db: D1Database }> & WhistleblowingContentContext,
) {
  const contents = new WhistleblowingContentResealAdapter(c)
  const events = new WhistleblowingAccessEventRepository(c)
  return {
    count: (keyId: number) => contents.count(keyId),
    reseal: (
      input: Readonly<{ fromKeyId: number; limit: number }>,
      actor: WhistleblowingResealActor,
    ) => resealWhistleblowingContent({ contents, events }, input, actor),
  }
}
