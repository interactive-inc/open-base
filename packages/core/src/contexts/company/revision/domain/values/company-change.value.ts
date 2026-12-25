import { ResourceRevisionValue } from "@open-base/core/company/revision/domain/values/resource-revision.value"
import { CompanyResourceValidationError } from "@open-base/core/company/kernel/domain/errors"
import { CompanyOrganizationIdValue } from "@open-base/core/company/kernel/domain/values/company-organization-id.value"
import type { EvidenceReference } from "@open-base/core/company/revision/domain/values/evidence-reference.value"
import type { CompanyResourceCorrection } from "@open-base/core/company/revision/domain/values/company-resource-correction.value"
import type { CompanyResourceDraft } from "@open-base/core/company/revision/domain/values/company-resource-draft.value"

type Draft = Readonly<{
  commandId: string
  expectedRevision: number
  actorAccountId: string
  reason: string
  recordedAt: number
  evidenceReferences?: ReadonlyArray<EvidenceReference>
  corrections?: ReadonlyArray<CompanyResourceCorrection>
  resources: ReadonlyArray<CompanyResourceDraft>
}>

type Props = Omit<Draft, "resources"> &
  Readonly<{ resources: ReadonlyArray<ResourceRevisionValue> }>

/** 一つのコマンドで会社台帳に足す版の組。どの会社版を前提にしたかを持つ。訂正に根拠を求めるかは入口が決める。 */
export class CompanyChangeValue {
  /** 変わると組織の版を進める種類。部署、所属、上長、責任。 */
  private static readonly ORGANIZATION_TYPES: ReadonlyArray<ResourceRevisionValue["type"]> = [
    "organization-unit",
    "assignment",
    "reporting-relation",
    "responsibility-assignment",
  ]

  readonly #organizationId: string
  readonly commandId: string
  readonly expectedRevision: number
  readonly actorAccountId: string
  readonly reason: string
  readonly recordedAt: number
  readonly evidenceReferences: ReadonlyArray<EvidenceReference>
  readonly corrections: ReadonlyArray<CompanyResourceCorrection>
  readonly resources: ReadonlyArray<ResourceRevisionValue>

  private constructor(props: Props) {
    this.#organizationId = props.resources[0]!.organizationId
    this.commandId = props.commandId
    this.expectedRevision = props.expectedRevision
    this.actorAccountId = props.actorAccountId
    this.reason = props.reason
    this.recordedAt = props.recordedAt

    this.evidenceReferences = Object.freeze(
      (props.evidenceReferences ?? []).map((reference) => Object.freeze({ ...reference })),
    )

    this.corrections = Object.freeze(
      (props.corrections ?? []).map((correction) => Object.freeze({ ...correction })),
    )

    this.resources = Object.freeze([...props.resources])
    Object.freeze(this)
  }

  get organizationId() {
    return this.#organizationId
  }

  static isValid(input: unknown): input is CompanyChangeValue {
    return typeof input === "object" && input !== null && #organizationId in input
  }

  /** 組織の版を進める変更か。版を持つのは既定の会社だけになる。 */
  get affectsOrganization(): boolean {
    return (
      new CompanyOrganizationIdValue({ id: this.#organizationId }).isDefault &&
      this.resources.some((resource) =>
        CompanyChangeValue.ORGANIZATION_TYPES.includes(resource.type),
      )
    )
  }

  matches(
    action: "create" | "update" | "delete",
    types: readonly ResourceRevisionValue["type"][],
  ): boolean {
    if (action !== "create" && action !== "update" && action !== "delete") {
      return false
    }

    return this.resources.every(
      (resource) =>
        types.includes(resource.type) &&
        (action === "create" ? resource.revision === 1 : resource.revision > 1) &&
        resource.state === (action === "delete" ? "void" : "active"),
    )
  }

  static create(props: Draft): CompanyChangeValue | CompanyResourceValidationError {
    return CompanyChangeValue.validate(props, false)
  }

  /** 一つの確定事実が持つ連続した資源版を、同じ会社版へ保存する。 */
  static createHistoryBatch(props: Draft): CompanyChangeValue | CompanyResourceValidationError {
    return CompanyChangeValue.validate(props, true)
  }

  private static validate(
    props: Draft,
    historyBatch: boolean,
  ): CompanyChangeValue | CompanyResourceValidationError {
    if (
      !ResourceRevisionValue.isIdentifier(props.commandId) ||
      !ResourceRevisionValue.isIdentifier(props.actorAccountId) ||
      !Number.isSafeInteger(props.expectedRevision) ||
      props.expectedRevision < 0 ||
      !Number.isSafeInteger(props.recordedAt) ||
      props.recordedAt < 0 ||
      props.reason.length < 1 ||
      props.reason.length > 2_000 ||
      props.reason.trim() !== props.reason ||
      (props.evidenceReferences?.length ?? 0) > 100 ||
      props.evidenceReferences?.some((reference) =>
        ([reference.context, reference.kind, reference.id, reference.version] as const).some(
          (value, index) =>
            typeof value !== "string" ||
            value.length < 1 ||
            value.length > [100, 100, 512, 255][index]! ||
            value.trim() !== value,
        ),
      ) ||
      (props.corrections?.length ?? 0) > props.resources.length ||
      props.resources.length < 1 ||
      (!historyBatch && props.resources.length > 100)
    ) {
      return new CompanyResourceValidationError("invalid_change")
    }

    const resources: ResourceRevisionValue[] = []

    for (const resourceProps of props.resources) {
      const resource = ResourceRevisionValue.create(resourceProps)

      if (resource instanceof CompanyResourceValidationError) {
        return resource
      }

      resources.push(resource)
    }

    const organizationId = resources[0]?.organizationId
    const identities = new Map<string, number>()

    for (const resource of resources) {
      if (resource.organizationId !== organizationId) {
        return new CompanyResourceValidationError("invalid_change")
      }

      const identity = `${resource.type}\u0000${resource.id}`
      const previousRevision = identities.get(identity)

      if (
        previousRevision !== undefined &&
        (!historyBatch || resource.revision !== previousRevision + 1)
      ) {
        return new CompanyResourceValidationError("invalid_change")
      }

      identities.set(identity, resource.revision)
    }

    const corrections = new Set<string>()

    for (const correction of props.corrections ?? []) {
      const target = resources.find(
        (resource) =>
          resource.type === correction.type &&
          resource.id === correction.id &&
          resource.revision === correction.revision,
      )

      const key = `${correction.type}\u0000${correction.id}\u0000${correction.revision}`

      if (
        target === undefined ||
        corrections.has(key) ||
        !Number.isSafeInteger(correction.correctsRevision) ||
        correction.correctsRevision < 1 ||
        correction.correctsRevision >= correction.revision
      ) {
        return new CompanyResourceValidationError("invalid_change")
      }

      corrections.add(key)
    }

    return new CompanyChangeValue({ ...props, resources })
  }
}
