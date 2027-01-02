import type { Context } from "@open-base/core/lib/database/execution-context"
import { ReadPersonRefusals } from "@open-base/core/external/contact/interface/queries/read-person-refusals"
import { ReadPersonStatuses } from "@open-base/core/external/person/interface/queries/read-person-statuses"
import { ReadLeadRefusals } from "@open-base/core/marketing/lead/interface/queries/read-lead-refusals"

type Member = Readonly<{ type: "lead" | "person"; id: string }>

/**
 * リードと社外の人物が、対象外か、電話とFAXを断ったか、宣伝のメールを受け取れないかを読む。リードはリードの記録で、人物は
 * 利用状態と連絡先の記録で決まる。記録の無い相手は返さない。
 */
export async function readMemberRefusals(
  context: Context,
  members: ReadonlyArray<Member>,
  today: string,
) {
  const idsOf = (type: Member["type"]) => [
    ...new Set(members.filter((member) => member.type === type).map((member) => member.id)),
  ]

  const [leads, people, refusing] = await Promise.all([
    new ReadLeadRefusals(context).execute({ ids: idsOf("lead"), on: today }),
    new ReadPersonStatuses(context).execute({ ids: idsOf("person") }),
    new ReadPersonRefusals(context).execute({ people: idsOf("person"), on: today }),
  ])

  const refusals = new Map(refusing.map((person) => [person.id, person]))

  return [
    ...leads.map((lead) => ({ type: "lead" as const, ...lead })),
    ...people.map((person) => ({
      type: "person" as const,
      id: person.id,
      is_excluded: person.status === "inactive",
      refuses_calls: refusals.get(person.id)?.refuses_calls ?? false,
      refuses_fax: refusals.get(person.id)?.refuses_fax ?? false,
      cannot_receive_email: refusals.get(person.id)?.cannot_receive_email ?? false,
    })),
  ]
}
