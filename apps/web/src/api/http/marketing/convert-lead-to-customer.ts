import type { Context as HonoContext } from "hono"
import type { z } from "zod"
import type { HonoEnv } from "@/bindings"
import { requireReadableFeature } from "@/api/http/features/require-readable-feature"
import type { leadConversionSchema } from "@/api/http/marketing/lead-conversion-input"
import { LeadConversionPlan } from "@/api/http/marketing/lead-conversion-plan"
import { toHttpException } from "@/lib/to-http-exception"
import { OpportunityChangeValue } from "@open-base/core/commerce/opportunity/domain/values/opportunity-change.value"
import { ReadCancelledOpportunityIds } from "@open-base/core/commerce/opportunity/interface/queries/read-cancelled-opportunity-ids"
import { OpportunityRepository } from "@open-base/core/commerce/opportunity/infrastructure/repositories/opportunity.repository"
import { ReadCounterpartyOfSubject } from "@open-base/core/external/counterparty/interface/queries/read-counterparty-of-subject"
import { OrganizationRepository } from "@open-base/core/external/organization/infrastructure/repositories/organization.repository"
import { PersonRepository } from "@open-base/core/external/person/infrastructure/repositories/person.repository"
import { toDerivedUuid } from "@open-base/core/lib/crypto/to-derived-uuid"
import type { Context } from "@open-base/core/lib/database/execution-context"
import { withRevisionAccess } from "@open-base/core/lib/database/with-revision-access"
import {
  ApplicationError,
  ConflictError,
  NotFoundError,
  UnexpectedError,
  UnprocessableError,
} from "@open-base/core/lib/errors"
import { LeadRepository } from "@open-base/core/marketing/lead/infrastructure/repositories/lead.repository"
import { ReadLastConvertedRevision } from "@open-base/core/marketing/lead/interface/queries/read-last-converted-revision"

type Props = Readonly<{
  id: string
  key: string
  conversion: z.infer<typeof leadConversionSchema>
}>

/**
 * リードの相手と取引を始める。組織、人物、所属、連絡先、取引先、商談を順に作るか使い回し、最後にリードを、取引を始めた
 * 状態にする。
 *
 * 一つのバッチにまとめず、記録ごとに確定する。識別子を元の記録から決めるので、途中で止まっても、もう一度呼べばできた所を
 * 飛ばして続きから進み、二人が同時に始めても、どの記録も一つになる。作る記録の権限と写す値は、何も書く前に全て確かめる。
 */
export async function convertLeadToCustomer(c: HonoContext<HonoEnv>, props: Props) {
  const actor = await c.var.requireEmployedActor("lead:write", "lead:read")
  const today = c.var.businessDateOf(actor.now.toISOString())
  const context = withRevisionAccess(c, actor)
  const loaded = await new LeadRepository(context).load(props.id, props.key)
  const lead = loaded.replay ?? loaded.latest

  if (lead === null) {
    throw toHttpException(new NotFoundError("lead_not_found"))
  }

  // 法人番号は新しく作る組織にだけ書く。渡されたらリードの指す組織を使わず、再送でも番号の違いを見分ける。
  const organizationId =
    props.conversion.organization_id ??
    (props.conversion.corporate_number === null ? lead.version.organization_id : null)
  const personId = props.conversion.person_id ?? lead.version.person_id
  const hasOrganization = (organizationId ?? lead.version.company_name) !== null
  const hasPerson = (personId ?? lead.version.person_name) !== null

  // 記録の有無を答える前に、関わる業務を全て読めることを確かめる。
  for (const [isInvolved, key] of [
    [hasOrganization, "organization"],
    [hasPerson, "person"],
    [hasOrganization && hasPerson, "affiliation"],
    [lead.version.contacts.length > 0, "contact"],
    [true, "counterparty"],
    [props.conversion.opportunity !== null, "opportunity"],
    [Boolean(props.conversion.opportunity?.campaign_id), "campaign"],
  ] as const) {
    if (isInvolved) {
      requireReadableFeature(c, actor, { key, message: `${key}_reference_forbidden` })
    }
  }

  const organization = await readParty(new OrganizationRepository(context), {
    ...props,
    type: "organization",
    chosenId: organizationId,
    name: lead.version.company_name,
    corporateNumber: props.conversion.corporate_number,
  })
  const person = await readParty(new PersonRepository(context), {
    ...props,
    type: "person",
    chosenId: personId,
    name: lead.version.person_name,
    corporateNumber: null,
  })
  const subject = organization ?? person

  if (subject === null) {
    throw toHttpException(new UnexpectedError("lead has neither a company nor a person"))
  }

  const counterpartyId = await new ReadCounterpartyOfSubject(context).execute(subject)
  const counterparty = {
    id: counterpartyId ?? (await toDerivedUuid(["counterparty", subject.type, subject.id])),
    isRecorded: counterpartyId !== null,
  }

  const opportunity =
    props.conversion.opportunity &&
    (await readOpportunity(context, {
      opportunity: props.conversion.opportunity,
      leadId: props.id,
      leadRevision: props.conversion.expected_revision,
      counterpartyId: counterparty.id,
      personId: person?.id ?? null,
    }))

  const answer = {
    id: props.id,
    revision: props.conversion.expected_revision + 1,
    organization_id: organization?.id ?? null,
    person_id: person?.id ?? null,
    counterparty_id: counterparty.id,
    opportunity_id: opportunity?.requested.id ?? null,
  }

  if (loaded.replay) {
    const isSame =
      loaded.replay.isConversionOf({ ...props.conversion, ...answer }) &&
      counterparty.isRecorded &&
      (opportunity === null || opportunity.recorded?.isRecordOf(opportunity.requested, null))

    if (!isSame) {
      throw toHttpException(new ConflictError("idempotency_key_reused"))
    }

    return answer
  }

  const refusal = lead.refuseConversion(props.conversion.expected_revision)

  if (refusal !== null) {
    throw toHttpException(refusal)
  }

  const plan = new LeadConversionPlan(c, {
    context,
    key: props.key,
    lead: lead.version,
    conversion: props.conversion,
    organization,
    person,
    subject,
    counterparty,
    opportunity,
    today,
  })

  const planned = await Promise.all(
    (await plan.records()).map(async (record) => ({
      ...record,
      context: withRevisionAccess(c, await c.var.requireEmployedActor(...record.permissions)),
    })),
  )

  const unfit = planned.flatMap((record) => record.unfit)

  if (unfit.length > 0) {
    throw toHttpException(
      new UnprocessableError(
        `取引を始めるときに写せない項目があります: ${unfit.join(", ")}`,
        "lead_unconvertible",
      ),
    )
  }

  for (const { record, isRecorded, context: recorder } of planned) {
    const result = await record(recorder)
    const isRefused =
      result instanceof ApplicationError &&
      !(result instanceof ConflictError && (await isRecorded()))

    if (isRefused) {
      throw toHttpException(result)
    }
  }

  return answer
}

/**
 * 相手の組織か人物。選んだものか、リードが指すものがあれば、記録されていることを確かめる。どちらも無ければ、リードと名前と
 * 法人番号から決めた識別子のものにする。名前と法人番号を含めるのは、どちらかを直して始め直したときに、前の相手の記録を
 * 使わないため。
 */
async function readParty<Type extends "organization" | "person">(
  repository: OrganizationRepository | PersonRepository,
  props: Readonly<{
    id: string
    key: string
    type: Type
    chosenId: string | null
    name: string | null
    corporateNumber: string | null
  }>,
) {
  const id =
    props.chosenId ??
    (props.name === null
      ? null
      : await toDerivedUuid([props.type, props.id, props.name, props.corporateNumber ?? ""]))

  if (id === null) {
    return null
  }

  const recorded = (await repository.load(id, props.key)).latest
  const name = recorded?.version.name ?? (props.chosenId === null ? props.name : null)

  if (name === null) {
    throw toHttpException(new ConflictError(`lead_${props.type}_unavailable`))
  }

  return { type: props.type, id, name, isRecorded: recorded !== null }
}

/**
 * 一緒に始める商談。頼まれた内容（`requested`）と、もう記録されていれば、その最初の版（`recorded`）。後で直された商談でも、
 * 頼まれた内容で作ったものかを比べられる。
 *
 * 識別子の元に、前に取引を始めていた最後の版を含める。取り消した後にもう一度始めたときに、前の商談を返さず、頼まれた商談を
 * 新しく作るため。今の版は含めない。途中で断られた後に、直されたリードを読み直して始めたときに、もうできた商談を使うため。
 */
async function readOpportunity(
  context: Context,
  props: Readonly<{
    opportunity: NonNullable<Props["conversion"]["opportunity"]>
    leadId: string
    leadRevision: number
    counterpartyId: string
    personId: string | null
  }>,
) {
  const converted = await new ReadLastConvertedRevision(context).execute({
    id: props.leadId,
    revision: props.leadRevision,
  })

  const requested = new OpportunityChangeValue({
    ...props.opportunity,
    id: await toDerivedUuid(["opportunity", props.leadId, String(converted), props.counterpartyId]),
    expected_revision: 0,
    customer_id: props.counterpartyId,
    stakeholders: props.personId === null ? [] : [{ person_id: props.personId, role: null }],
    lead_id: props.leadId,
  })

  const cancelled = await new ReadCancelledOpportunityIds(context).execute({ ids: [requested.id] })

  return {
    requested,
    recorded: await new OpportunityRepository(context).first(requested.id),
    isCancelled: cancelled.length > 0,
  }
}
