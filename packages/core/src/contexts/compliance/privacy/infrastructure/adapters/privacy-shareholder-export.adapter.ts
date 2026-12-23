import { ConflictError, UnavailableError } from "@open-base/core/lib/errors"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { PrivacyActionValue } from "@open-base/core/compliance/privacy/domain/values/privacy-action.value"
import { ReadShareholder } from "@open-base/core/governance/shareholder/interface/queries/read-shareholder"
import { ReadShareholdersLinkedTo } from "@open-base/core/governance/shareholder/interface/queries/read-shareholders-linked-to"

type Props = Readonly<{ personId: string }>

/**
 * 請求者の人物に今結び付いている株主名簿の記載を書き出す。読むと閲覧の監査が残り、請求者も本人確認も保存済みの請求を
 * 読むまで分からないので、入口では読まない。上限を超えるときは、記載を一つも読まずに断る。
 */
export class PrivacyShareholderExportAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const linked = await new ReadShareholdersLinkedTo(this.c).execute({
      subject: { type: "person", person_id: props.personId },
    })

    if (linked.length > PrivacyActionValue.MAX_DISCLOSURE_RECORDS) {
      return new ConflictError("privacy_disclosure_too_large")
    }

    const readShareholder = new ReadShareholder(this.c)
    const records: Array<{ id: string; revision: number }> = []
    const exported: unknown[] = []

    for (const link of linked) {
      const entry = await readShareholder.execute({ id: link.shareholder_id, personal: true })

      // 結び付けを読んだ後に記載が消えることは無い。読めなければ書き出さずに止める。
      if (!entry) {
        return new UnavailableError("shareholder_register_unavailable")
      }

      records.push({ id: entry.shareholder.id, revision: entry.shareholder.revision })
      exported.push(entry)
    }

    return { records, exported }
  }
}
