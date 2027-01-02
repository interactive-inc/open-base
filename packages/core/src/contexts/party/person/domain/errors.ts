import { ConflictError } from "@open-base/core/lib/errors"

/** 渡した外部リンクが別々の人物に付いている。どれかを選ばず、何も書かない。 */
export class PersonAmbiguousError extends ConflictError {
  constructor(readonly personIds: readonly string[]) {
    super("person_ambiguous")

    this.name = "PersonAmbiguousError"
  }
}
