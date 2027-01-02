import { z } from "zod"
import { CollectionDefinitionValue } from "@open-base/core/collection/collection/domain/values/collection-definition.value"

const extensionIds = ["ext:customer", "ext:offering"]

const schema = z
  .strictObject({
    id: z.string().refine((value) => AppDefinitionValue.isApplicationId(value)),
    label: z.string().trim().min(1).max(100),
    collections: z
      .array(
        z.unknown().transform((input, context) => {
          const collection = CollectionDefinitionValue.parse(input)

          if (collection === null) {
            context.addIssue({ code: "custom", message: "invalid collection" })

            return z.NEVER
          }

          return collection
        }),
      )
      .min(1)
      .max(24),
  })
  .refine((definition) => AppDefinitionValue.isConsistent(definition))

type Props = z.output<typeof schema>

/** アプリ一つの版の定義。入れ物どうしの参照は、三段までで循環しない。 */
export class AppDefinitionValue {
  readonly id

  readonly label

  readonly collections: readonly CollectionDefinitionValue[]

  private constructor(props: Props) {
    this.id = props.id
    this.label = props.label
    this.collections = Object.freeze(props.collections)
    Object.freeze(this)
  }

  /** 定義の形と約束事を満たさなければ null を返す。 */
  static parse(input: unknown): AppDefinitionValue | null {
    const parsed = schema.safeParse(input)

    return parsed.success ? new AppDefinitionValue(parsed.data) : null
  }

  /** 保存した定義を読み戻す。読めない定義は保存の壊れとして止める。 */
  static restore(json: string): AppDefinitionValue {
    return new AppDefinitionValue(schema.parse(JSON.parse(json)))
  }

  /** アプリの識別子か。ほかの業務の台帳に項目を足すアプリは、決めた名前だけを使える。 */
  static isApplicationId(this: void, value: string): boolean {
    return CollectionDefinitionValue.isKey(value) || extensionIds.includes(value)
  }

  /** 台帳に足す項目の入れ物は一つだけで、参照先は見える範囲にあり、深さが三段までか。 */
  static isConsistent(
    this: void,
    definition: Readonly<{
      id: string
      collections: readonly Readonly<{
        id: string
        access: CollectionDefinitionValue["access"]
        fields: readonly Readonly<{ visibility: string; target?: string | undefined }>[]
      }>[]
    }>,
  ): boolean {
    if (definition.id.startsWith("ext:")) {
      const only = definition.collections[0]

      if (
        definition.collections.length !== 1 ||
        !only ||
        only.id !== "fields" ||
        only.access === "self"
      ) {
        return false
      }
    }

    const collections = new Map(
      definition.collections.map((collection) => [collection.id, collection]),
    )

    if (collections.size !== definition.collections.length) {
      return false
    }

    const visiting = new Set<string>()

    const depths = new Map<string, number>()

    // 循環と見えない参照先は無限の深さとして数え、上限の判定で一緒に拒否する。
    function depth(id: string): number {
      const cached = depths.get(id)

      if (cached !== undefined) {
        return cached
      }

      const collection = collections.get(id)

      if (!collection || visiting.has(id)) {
        return Infinity
      }

      visiting.add(id)

      let longest = 0

      for (const field of collection.fields) {
        if (!field.target) {
          continue
        }

        const target = collections.get(field.target)

        if (
          !target ||
          (collection.access !== "managers" &&
            field.visibility !== "managers" &&
            target.access !== "members")
        ) {
          return Infinity
        }

        longest = Math.max(longest, 1 + depth(field.target))
      }

      visiting.delete(id)
      depths.set(id, longest)

      return longest
    }

    return definition.collections.every((collection) => depth(collection.id) <= 3)
  }

  findCollection(id: string | undefined): CollectionDefinitionValue | undefined {
    return this.collections.find((collection) => collection.id === id)
  }
}
