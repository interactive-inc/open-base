import { hasUniqueKeys, sameJson } from "@open-base/core/lib/utils"
import { FileLinkValue } from "@open-base/core/knowledge/file/domain/values/file-link.value"
import { z } from "zod"

type Props = Readonly<{
  id: string
  expected_revision: number
  name: string
  folder?: string | null
  visibility?: "any" | "all"
  attachment_id: string
  sha256: string
  file_name: string
  content_type: string
  byte_size: number
  links: ReadonlyArray<Readonly<{ type: string; id: string }>>
}>

const id = z.uuid().lowercase()

const schema = z
  .strictObject({
    id,
    expected_revision: z.number().int().min(0).max(2147483646),
    /** 一覧に一行で出し、ファイル名をそのまま題名にもできる長さにする。 */
    name: z.string().trim().min(1).max(255),
    folder: z
      .string()
      .normalize()
      .refine((folder) => FileChangeValue.isFolder(folder))
      .nullable()
      .optional(),
    visibility: z.enum(["any", "all"]).optional(),
    attachment_id: id,
    sha256: z.string().regex(/^[a-f0-9]{64}$/),
    file_name: z.string().min(1).max(255),
    content_type: z.string().min(1).max(255),
    byte_size: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
    links: z.array(z.strictObject({ type: z.string(), id: z.string() })),
  })
  .refine((file) => FileChangeValue.isConsistent(file), "inconsistent file")

/**
 * ファイルの一つの版。題名と、その版の本体になる添付を持つ。付け先（`links`）は、最初の版だけが持つ。その後は付ける操作と
 * 外す操作だけが変えるので、版には残さない。
 */
export class FileChangeValue {
  readonly id
  readonly expected_revision
  readonly name
  readonly folder
  readonly visibility
  readonly attachment_id
  readonly sha256
  readonly file_name
  readonly content_type
  readonly byte_size
  readonly links: ReadonlyArray<FileLinkValue>

  constructor(props: Props) {
    const value = schema.parse(props)

    this.id = value.id
    this.expected_revision = value.expected_revision
    this.name = value.name
    this.folder = value.folder
    this.visibility = value.visibility
    this.attachment_id = value.attachment_id
    this.sha256 = value.sha256
    this.file_name = value.file_name
    this.content_type = value.content_type
    this.byte_size = value.byte_size
    this.links = value.links.map((link) => new FileLinkValue(link))
    Object.freeze(this)
  }

  /** 保管先の鍵とは無関係な分類名。空の区切りや相対参照を許さない。 */
  static isFolder(this: void, folder: string) {
    return (
      folder.length <= 255 &&
      folder
        .split("/")
        .every(
          (part) =>
            part.length > 0 &&
            part === part.trim() &&
            part !== "." &&
            part !== ".." &&
            !part.includes("\\") &&
            !/\p{Cc}/u.test(part),
        )
    )
  }

  /** この版を足した後の版の番号。 */
  get revision() {
    return this.expected_revision + 1
  }

  /** 項目が全て同じか。同じ依頼の再送を見分ける。 */
  equals(other: FileChangeValue) {
    return sameJson(this, other)
  }

  /** 同じ添付を本体にしているか。添付の中身の控えが一つでも違えば、別の添付とみなす。 */
  hasSameAttachment(other: FileChangeValue) {
    return (
      this.attachment_id === other.attachment_id &&
      this.sha256 === other.sha256 &&
      this.file_name === other.file_name &&
      this.content_type === other.content_type &&
      this.byte_size === other.byte_size
    )
  }

  /**
   * 付け先の持ち方が合うか。どの記録にも付かないファイルは、だれが見てよいかが決まらないので、最初の版は付け先を一つ以上持つ。
   */
  static isConsistent(this: void, file: Pick<Props, "expected_revision" | "links">) {
    return (
      (file.expected_revision === 0) === file.links.length > 0 &&
      hasUniqueKeys(file.links, (link) => `${link.type}:${link.id}`)
    )
  }
}
