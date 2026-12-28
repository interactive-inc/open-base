import { toSha256Hex } from "@open-base/core/lib/crypto/to-sha256-hex"

type OrganizationUnitCommand =
  | Readonly<{
      kind: "create"
      actorAccountId: string
      code: string
      officialName: string
      parentCode: string | null
    }>
  | Readonly<{
      kind: "update"
      expectedOrganizationRevision: number
      expectedAsOf: string
      actorAccountId: string
      code: string
      officialName: string
      parentCode: string | null
    }>
  | Readonly<{
      kind: "delete"
      expectedOrganizationRevision: number
      expectedAsOf: string
      actorAccountId: string
      code: string
    }>

export class FingerprintOrganizationUnitCommandService {
  /** 組織単位commandの利用者入力だけから、再送時も不変な指紋を作る。 */
  async fingerprint(command: OrganizationUnitCommand): Promise<string> {
    return toSha256Hex(JSON.stringify(command))
  }
}
