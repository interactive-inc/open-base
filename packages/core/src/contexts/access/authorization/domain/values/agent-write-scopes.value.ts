import { z } from "zod"

const identifier = z.string().min(1).max(512)
const target = z.strictObject({
  operation: identifier,
  params: z.record(identifier, identifier),
  body_id: identifier.optional(),
  expires_at: z.iso.datetime({ offset: true }),
})

const rule = z.union([
  target.extend({ credential_id: identifier }),
  target.extend({ account_id: identifier, session_family_id: identifier }),
])

type Props = Readonly<{ json: string }>

type Request = Readonly<{
  delegation?: Readonly<{ accountId: string; sessionFamilyId: string | null }>
  credentialId: string | null
  operation: string
  params: Readonly<Record<string, string>>
  body: unknown
  now: Date
}>

/** 機械資格または委任に使うセッションで既に許された操作の上限。経路の全引数を固定し、本文の id を指定すればその対象にも限る。 */
export class AgentWriteScopesValue {
  private readonly rules: readonly z.infer<typeof rule>[]

  constructor(props: Props) {
    let parsed: unknown

    try {
      parsed = JSON.parse(props.json)
    } catch {
      parsed = null
    }

    const result = z.array(rule).safeParse(parsed)

    this.rules = result.success ? result.data : []
    Object.freeze(this)
  }

  match(request: Request) {
    const params = Object.entries(request.params)

    return this.rules.find(
      (scope) =>
        ("credential_id" in scope
          ? !request.delegation && scope.credential_id === request.credentialId
          : request.credentialId === null &&
            request.delegation?.accountId === scope.account_id &&
            request.delegation.sessionFamilyId === scope.session_family_id) &&
        scope.operation === request.operation &&
        request.now.getTime() < Date.parse(scope.expires_at) &&
        Object.keys(scope.params).length === params.length &&
        params.every(
          (entry) => Object.hasOwn(scope.params, entry[0]) && scope.params[entry[0]] === entry[1],
        ) &&
        (scope.body_id === undefined ||
          (typeof request.body === "object" &&
            request.body !== null &&
            "id" in request.body &&
            request.body.id === scope.body_id)),
    )
  }
}
