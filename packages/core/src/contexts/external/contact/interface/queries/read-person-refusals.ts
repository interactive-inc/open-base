import type { Context } from "@open-base/core/lib/database/execution-context"
import { ReadPersonAffiliations } from "@open-base/core/external/affiliation/interface/queries/read-person-affiliations"
import { ContactRepository } from "@open-base/core/external/contact/infrastructure/repositories/contact.repository"

/** 一度に読む人物の数。人物と所属の識別子の並びを、D1の一つの値の上限（2MB）に収める。 */
const PEOPLE_AT_ONCE = 5_000

type Props = Readonly<{
  people: readonly string[]
  /** 使える連絡先と、続いている所属を決める、会社の暦日。 */
  on: string
}>

/**
 * 電話かFAXを断ったか、宣伝のメールを受け取れない人物だけを返す。人物と、その人物の所属が持つ番号とアドレスを見て、断られた
 * ものがあり、断られていない使えるものが一つも残っていないときに、断ったとみなす。宣伝のメールは、届かなかったアドレスも、
 * 断られたのと同じに数える。番号、アドレス、断った理由は返さない。
 */
export class ReadPersonRefusals {
  constructor(private readonly c: Context) {
    Object.freeze(this)
  }

  async execute(props: Props) {
    const contacts = new ContactRepository(this.c)
    const refusals: Awaited<ReturnType<ContactRepository["refusals"]>> = []

    for (let start = 0; start < props.people.length; start += PEOPLE_AT_ONCE) {
      const people = props.people.slice(start, start + PEOPLE_AT_ONCE)

      const affiliations = await new ReadPersonAffiliations(this.c).execute({
        people,
        on: props.on,
      })

      refusals.push(...(await contacts.refusals({ people, affiliations, on: props.on })))
    }

    return refusals
  }
}
