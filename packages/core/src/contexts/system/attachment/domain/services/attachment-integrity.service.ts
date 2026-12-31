type Representation = Readonly<{
  byteSize: number
  storedSha256: string
  storedSize: number
  encoding: string
}>

/** 受領した原本、保存した表現、その複製の証拠を混同しない。 */
export class AttachmentIntegrityService {
  /** 原本の識別子が同じと分かってから、同じ表現として再利用できるかを調べる。 */
  matchesRepresentation(current: Representation, candidate: Representation): boolean {
    return (
      current.byteSize === candidate.byteSize &&
      current.storedSize === candidate.storedSize &&
      current.encoding === candidate.encoding &&
      current.storedSha256 === candidate.storedSha256
    )
  }

  /** 変換して保存した場合は、復元した原本そのものの照合記録が必要。 */
  originalVerified(
    record: Readonly<{
      encoding: string
      checksumStatus: string
      originalVerifiedAt?: string | null | undefined
    }>,
  ): boolean {
    return (
      Boolean(record.originalVerifiedAt) ||
      (record.encoding === "identity" && record.checksumStatus === "stored_verified")
    )
  }

  /** 複製先が全体のハッシュを提供しない場合だけ、照合時の世代を別途確認する。 */
  copyEvidence(
    expected: Readonly<{ hash: string; size: number }>,
    copy: Readonly<{
      size: number
      sha256?: string | undefined
      generation: string
    }>,
    verifiedGeneration?: string | null,
  ): "verified" | "check_generation" | "unverified" {
    if (
      !Number.isSafeInteger(expected.size) ||
      expected.size < 0 ||
      copy.size !== expected.size ||
      !/^[a-f0-9]{64}$/u.test(expected.hash)
    ) {
      return "unverified"
    }

    if (copy.sha256 !== undefined) {
      return copy.sha256 === expected.hash ? "verified" : "unverified"
    }

    if (!copy.generation) {
      return "unverified"
    }

    if (verifiedGeneration === undefined) {
      return "check_generation"
    }

    return verifiedGeneration === copy.generation ? "verified" : "unverified"
  }
}
