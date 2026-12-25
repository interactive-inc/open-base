import { Readable } from "node:stream"
import { GetObjectCommand, ListObjectsV2Command, S3Client } from "@aws-sdk/client-s3"
import { Upload } from "@aws-sdk/lib-storage"

/** 添付本体のobject key。Systemは `att/{uuid}` だけを作り、ファイル名を含めない。 */
export const ATTACHMENT_OBJECT_KEY = /^att\/[0-9A-Za-z-]{1,128}$/

type AttachmentObjectSummary = Readonly<{ key: string; lastModified: Date | null }>

/** 運用scriptが使うS3互換storageの最小操作。製品は特定のvendorを前提にしない。本体は流れで渡し、大きさによらず溜めない。 */
export type AttachmentObjectStorage = Readonly<{
  list(input: {
    prefix: string
    continuationToken?: string
  }): Promise<{ objects: ReadonlyArray<AttachmentObjectSummary>; nextContinuationToken?: string }>
  read(key: string): Promise<Readable>
  write(key: string, body: Readable): Promise<void>
}>

const STORAGE_VARIABLES = ["ENDPOINT", "BUCKET", "ACCESS_KEY_ID", "SECRET_ACCESS_KEY"] as const

/**
 * `<prefix>_ENDPOINT`、`_BUCKET`、`_ACCESS_KEY_ID`、`_SECRET_ACCESS_KEY`、任意の`_REGION`から
 * S3互換storageの接続設定を読む。全て未設定ならnull、一部だけの設定はErrorを返す。
 */
export function readAttachmentStorageConfig(
  env: Readonly<Record<string, string | undefined>>,
  prefix: string,
) {
  const values = STORAGE_VARIABLES.map((name) => env[`${prefix}_${name}`]?.trim() ?? "")
  if (values.every((value) => value === "")) {
    return null
  }
  const missing = STORAGE_VARIABLES.filter((_, index) => values[index] === "")
  if (missing.length > 0) {
    return new Error(`${missing.map((name) => `${prefix}_${name}`).join(", ")} is not set`)
  }
  const [endpoint, bucket, accessKeyId, secretAccessKey] = values as [
    string,
    string,
    string,
    string,
  ]
  if (!URL.canParse(endpoint)) {
    return new Error(`${prefix}_ENDPOINT is not a URL`)
  }
  const region = env[`${prefix}_REGION`]?.trim()
  return {
    endpoint,
    bucket,
    accessKeyId,
    secretAccessKey,
    region: region === undefined || region === "" ? "auto" : region,
  }
}

export function createS3AttachmentObjectStorage(
  config: Exclude<ReturnType<typeof readAttachmentStorageConfig>, Error | null>,
): AttachmentObjectStorage {
  const { bucket: Bucket, endpoint, region, accessKeyId, secretAccessKey } = config
  const client = new S3Client({
    endpoint,
    region,
    credentials: { accessKeyId, secretAccessKey },
    forcePathStyle: true,
  })
  return {
    async list(input) {
      const response = await client.send(
        new ListObjectsV2Command({
          Bucket,
          Prefix: input.prefix,
          ContinuationToken: input.continuationToken,
        }),
      )
      if (response.IsTruncated && !response.NextContinuationToken) {
        throw new Error("Missing continuation token")
      }
      return {
        objects: (response.Contents ?? []).map((object) => {
          if (!object.Key) {
            throw new Error("Missing object key")
          }
          return { key: object.Key, lastModified: object.LastModified ?? null }
        }),
        nextContinuationToken: response.IsTruncated ? response.NextContinuationToken : undefined,
      }
    },
    async read(Key) {
      const { Body } = await client.send(new GetObjectCommand({ Bucket, Key }))
      if (!(Body instanceof Readable)) {
        throw new Error("Missing object")
      }
      return Body
    },
    /** 部品に分けて送る。失敗した部品だけを送り直し、流れが途中で切れたら、送った部品を捨ててobjectを作らない。 */
    async write(Key, Body) {
      const params = { Bucket, Key, Body, ContentType: "application/octet-stream" }
      await new Upload({ client, params }).done()
    },
  }
}
