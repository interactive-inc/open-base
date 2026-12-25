import type { Context } from "@open-base/core/lib/database/execution-context"
import { ReadPersonRefusals } from "@open-base/core/external/contact/interface/queries/read-person-refusals"
import { ReadLeadRefusals } from "@open-base/core/marketing/lead/interface/queries/read-lead-refusals"

type Member = Readonly<{ type: "lead" | "person"; id: string }>

/**
 * リードと社外の人物が、対象外か、電話と宣伝のメールを断ったかを読む。リードは自分の記録、人物は連絡先の記録で決まる。
 * 記録の無いリードは返さない。人物が記録されているかは確かめない。
 */
export async function readMemberRefusals(
  context: Context,
  members: ReadonlyArray<Member>,
  today: string,
) {
  const idsOf = (type: Member["type"]) => [
    ...new Set(members.filter((member) => member.type === type).map((member) => member.id)),
  ]

  const people = idsOf("person")

  const [leads, refusing] = await Promise.all([
    new ReadLeadRefusals(context).execute({ ids: idsOf("lead") }),
    new ReadPersonRefusals(context).execute({ people, on: today }),
  ])

  const refusals = new Map(refusing.map((person) => [person.id, person]))

  return [
    ...leads.map((lead) => ({
      type: "lead" as const,
      id: lead.id,
      isExcluded: lead.is_excluded,
      refusesCalls: lead.refuses_calls,
      refusesEmail: lead.refuses_email,
    })),
    ...people.map((id) => ({
      type: "person" as const,
      id,
      isExcluded: false,
      refusesCalls: refusals.get(id)?.refuses_calls ?? false,
      refusesEmail: refusals.get(id)?.refuses_email ?? false,
    })),
  ]
}
