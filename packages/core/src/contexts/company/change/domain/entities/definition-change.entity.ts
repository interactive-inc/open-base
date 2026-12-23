import { CompanyChangeValue } from "@open-base/core/company/revision/domain/values/company-change.value"
import {
  CompanyResourceValidationError,
  CompanyForbiddenError,
} from "@open-base/core/company/kernel/domain/errors"
import type { CompanyActorValue } from "@open-base/core/company/workforce/domain/values/company-actor.value"
import type { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import type { EvidenceReference } from "@open-base/core/company/revision/domain/values/evidence-reference.value"
import type { CompanyResourceCorrection } from "@open-base/core/company/revision/domain/values/company-resource-correction.value"
import type { CompanyResourceDraft } from "@open-base/core/company/revision/domain/values/company-resource-draft.value"

const resourceTypes: ReadonlyArray<ResourceRevisionValue["type"]> = [
  "site",
  "workplace",
  "job",
  "position",
  "grade",
  "organizational-office",
  "responsibility",
  "authority-scope",
  "collective-body",
]

/** 利用者が送った変更。記録する人は、送られた値ではなく認証した主体から決める。 */
type CompanyChangeRequest = Readonly<{
  commandId: string
  expectedRevision: number
  reason: string
  recordedAt: number
  evidenceReferences?: ReadonlyArray<EvidenceReference>
  corrections?: ReadonlyArray<CompanyResourceCorrection>
  resources: ReadonlyArray<CompanyResourceDraft>
}>

type Props = Readonly<{ entry: CompanyChangeValue }>

export class DefinitionChangeEntity {
  /**
   * 種別ごとに要求する権限。いずれか一つを持てば書き込める。組織の定義は組織かマスタの編集、等級と役職はそれぞれの
   * マスタの編集で開く。写像の無い種別は定義として扱わない。
   */
  private static readonly permissions: Readonly<
    Partial<Record<ResourceRevisionValue["type"], CompanyActorValue["permissions"]>>
  > = {
    site: ["org:write", "master:org:write"],
    workplace: ["org:write", "master:org:write"],
    job: ["org:write", "master:org:write"],
    "organizational-office": ["org:write", "master:org:write"],
    responsibility: ["org:write", "master:org:write"],
    "authority-scope": ["org:write", "master:org:write"],
    "collective-body": ["org:write", "master:org:write"],
    grade: ["master:grade:write"],
    position: ["master:position:write"],
  }

  readonly #entry: CompanyChangeValue
  readonly commandId: string
  readonly organizationId: string

  private constructor(props: Props) {
    this.#entry = props.entry
    this.commandId = props.entry.commandId
    this.organizationId = props.entry.organizationId
    Object.freeze(this)
  }

  get entry() {
    return this.#entry
  }

  static plan(
    action: "create" | "update" | "delete",
    actor: CompanyActorValue,
    change: CompanyChangeRequest,
  ) {
    const organizationId = change.resources[0]?.organizationId ?? ""

    if (
      !actor.canAccessOrganization(organizationId) ||
      change.resources.length === 0 ||
      !change.resources.every((resource) => DefinitionChangeEntity.canWrite(actor, resource.type))
    ) {
      return new CompanyForbiddenError()
    }

    const command = CompanyChangeValue.create({
      ...change,
      actorAccountId: actor.accountId,
    })

    if (command instanceof CompanyResourceValidationError) {
      return command
    }

    if (!command.matches(action, resourceTypes)) {
      return new CompanyResourceValidationError("invalid_change")
    }

    return new DefinitionChangeEntity({ entry: command })
  }

  /**
   * 会社全体の変更資格（company:write）だけでは通さない。従業員の編集から導かれる資格で、組織の定義を書き換えられない
   * ようにする。
   */
  private static canWrite(actor: CompanyActorValue, type: ResourceRevisionValue["type"]) {
    const permissions = DefinitionChangeEntity.permissions[type] ?? []

    return permissions.some((permission) => actor.hasPermission(permission))
  }
}
