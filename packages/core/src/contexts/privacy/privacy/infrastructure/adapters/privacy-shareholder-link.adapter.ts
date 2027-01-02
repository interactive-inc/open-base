import type { Context } from "@open-base/core/lib/database/execution-context"
import { ReadShareholdersLinkedTo } from "@open-base/core/governance/shareholder/interface/queries/read-shareholders-linked-to"

type Props = Readonly<{ personId: string; shareholderId: string }>

/**
 * 株主名簿の記載が、請求者の人物に今結び付いているかを確かめる。請求者は保存済みの請求を読むまで分からないので、入口では
 * 確かめられない。
 */
export class PrivacyShareholderLinkAdapter {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const linked = await new ReadShareholdersLinkedTo(this.c).execute({
      subject: { type: "person", person_id: props.personId },
    })

    return linked.some((link) => link.shareholder_id === props.shareholderId)
  }
}
