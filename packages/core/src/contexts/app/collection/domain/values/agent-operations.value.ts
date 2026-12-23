import { z } from "zod"

const schema = z.object({
  names: z
    .array(z.enum(["search", "create", "close", "correct", "void", "draft", "definition"]))
    .min(1)
    .max(7)
    .refine((names) => new Set(names).size === names.length),
})

type Props = z.input<typeof schema>

/** エージェントに許す操作の範囲。許す側も、同じ操作に要る権限を持っていなければならない。 */
export class AgentOperationsValue {
  readonly names

  constructor(props: Props) {
    this.names = Object.freeze(schema.parse(props).names)
    Object.freeze(this)
  }

  includes(action: string): boolean {
    return this.names.some((name) => name === action)
  }

  /** 範囲の操作に要る権限を全て持っているか。 */
  isCoveredBy(permissions: ReadonlySet<string>): boolean {
    return this.names.every((name) =>
      this.requiredPermissionsFor(name).every((key) => permissions.has(key)),
    )
  }

  /** 定義の操作はアプリ全体に、記録の操作は一つの入れ物に許す。範囲の取り方が操作と合っているか。 */
  fitsCollection(collectionId: string | undefined): boolean {
    return this.names.every((name) =>
      name === "draft" || name === "definition" ? collectionId === undefined : !!collectionId,
    )
  }

  /** 本人の代わりをするエージェントには許さない、訂正と取消を含むか。 */
  get needsAutonomy(): boolean {
    return this.names.includes("correct") || this.names.includes("void")
  }

  requiredPermissionsFor(action: string): readonly string[] {
    if (action === "draft") {
      return ["collection:design"]
    }

    if (action === "definition") {
      return ["collection:read", "collection:design"]
    }

    if (action === "search") {
      return ["collection:read"]
    }

    return ["collection:write"]
  }
}
