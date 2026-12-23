import { z } from "zod"

const sourceSchema = z
  .object({
    sourceNamespace: z.string().regex(/^\S{1,255}$/),
    ownerContext: z.string().regex(/^[a-z][a-z0-9-]{0,99}$/),
    recordKind: z.string().regex(/^[a-z][a-z0-9_.:-]{0,199}$/),
    formatId: z.string().regex(/^\S{1,255}$/),
    formatVersion: z.number().int().positive().safe(),
    recordId: z
      .string()
      .min(1)
      .max(1000)
      .refine((value) => value.trim().length > 0),
    sourceRevision: z.string().min(1).max(255).nullable(),
    sourceRecordedAt: z.string().datetime().nullable(),
    capturedAt: z.string().datetime(),
    contentDigest: z.string().regex(/^[0-9a-f]{64}$/),
  })
  .strict()

type Props = z.output<typeof sourceSchema>

/** 元記録の識別と来歴を、保全時の取得情報から区別する。 */
export class PreservedRecordSourceValue {
  readonly sourceNamespace
  readonly ownerContext
  readonly recordKind
  readonly formatId
  readonly formatVersion
  readonly recordId
  readonly sourceRevision
  readonly sourceRecordedAt
  readonly capturedAt
  readonly contentDigest

  private constructor(props: Props) {
    this.sourceNamespace = props.sourceNamespace
    this.ownerContext = props.ownerContext
    this.recordKind = props.recordKind
    this.formatId = props.formatId
    this.formatVersion = props.formatVersion
    this.recordId = props.recordId
    this.sourceRevision = props.sourceRevision
    this.sourceRecordedAt = props.sourceRecordedAt
    this.capturedAt = props.capturedAt
    this.contentDigest = props.contentDigest
    Object.freeze(this)
  }

  fields(): Readonly<Props> {
    return Object.freeze({
      sourceNamespace: this.sourceNamespace,
      ownerContext: this.ownerContext,
      recordKind: this.recordKind,
      formatId: this.formatId,
      formatVersion: this.formatVersion,
      recordId: this.recordId,
      sourceRevision: this.sourceRevision,
      sourceRecordedAt: this.sourceRecordedAt,
      capturedAt: this.capturedAt,
      contentDigest: this.contentDigest,
    })
  }

  static create(input: unknown): PreservedRecordSourceValue | Error {
    const parsed = sourceSchema.safeParse(input)

    if (!parsed.success) {
      return parsed.error
    }

    const source = parsed.data

    if (source.sourceRevision !== null && source.sourceRevision.trim().length === 0) {
      return new Error("source revision must be supplied or explicitly unavailable")
    }

    if (
      source.sourceRecordedAt !== null &&
      Date.parse(source.sourceRecordedAt) > Date.parse(source.capturedAt)
    ) {
      return new Error("source recorded time must not follow capture time")
    }

    return new PreservedRecordSourceValue(source)
  }

  matchesSource(other: PreservedRecordSourceValue): boolean {
    return (
      this.sourceNamespace === other.sourceNamespace &&
      this.ownerContext === other.ownerContext &&
      this.recordKind === other.recordKind &&
      this.formatId === other.formatId &&
      this.formatVersion === other.formatVersion &&
      this.recordId === other.recordId &&
      this.sourceRevision === other.sourceRevision &&
      this.sourceRecordedAt === other.sourceRecordedAt &&
      this.contentDigest === other.contentDigest
    )
  }
}
