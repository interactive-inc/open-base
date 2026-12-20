import {
  personCommandSchema,
  type PersonCommand,
} from "@open-base/core/external/person/domain/person-command"

export type PersonFailure = "person_revision_conflict" | "invalid_person_transition"

/** 社外の人物の版。版は一つずつ足し、識別子は変えない。 */
export class PersonEntity {
  private constructor(readonly snapshot: Readonly<PersonCommand>) {
    Object.freeze(this)
  }

  static change(
    previous: PersonCommand | null,
    input: PersonCommand,
  ): PersonEntity | PersonFailure {
    const next = Object.freeze(personCommandSchema.parse(input))
    if ((previous?.expected_revision ?? -1) + 1 !== next.expected_revision)
      return "person_revision_conflict"
    if (previous && previous.id !== next.id) return "invalid_person_transition"
    return new PersonEntity(next)
  }
}
