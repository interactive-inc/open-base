import { InvalidOidcClientRegistryError } from "@open-base/core/system/identity/domain/errors"

export type OidcClient = Readonly<{
  id: string
  name: string
  redirectUris: ReadonlyArray<string>
}>

export type OidcClientRegistryProps = Readonly<Record<string, ReadonlyArray<OidcClient>>>

type ResolveProps = Readonly<{ issuer: string; clientId: string; redirectUri: string }>

const maximumIssuers = 1_000
const maximumClientsPerIssuer = 1_000
const maximumRedirectUrisPerClient = 100

type Props = Readonly<{ clientsByIssuer: Readonly<Record<string, ReadonlyArray<OidcClient>>> }>

/** 許可済みOIDC client snapshotと完全一致解決を所有するValue Object。 */
export class OidcClientRegistryValue {
  readonly #clientsByIssuer: Readonly<Record<string, ReadonlyArray<OidcClient>>>

  private constructor(props: Props) {
    this.#clientsByIssuer = props.clientsByIssuer
    Object.freeze(this)
  }

  static restore(input: unknown): OidcClientRegistryValue | InvalidOidcClientRegistryError {
    if (!OidcClientRegistryValue.isPlainRecord(input)) {
      return new InvalidOidcClientRegistryError()
    }

    const descriptors = Object.getOwnPropertyDescriptors(input)
    if (Object.keys(descriptors).length > maximumIssuers) {
      return new InvalidOidcClientRegistryError()
    }
    const registry: Record<string, ReadonlyArray<OidcClient>> = Object.create(null)
    for (const entry of Object.entries(descriptors)) {
      if (
        entry[0].length < 1 ||
        entry[0].length > 2_048 ||
        !("value" in entry[1]) ||
        !Array.isArray(entry[1].value) ||
        entry[1].value.length > maximumClientsPerIssuer
      ) {
        return new InvalidOidcClientRegistryError()
      }

      const clients: OidcClient[] = []
      const clientIds = new Set<string>()
      for (const value of entry[1].value) {
        const client = OidcClientRegistryValue.parseClient(value)
        if (client === null || clientIds.has(client.id)) {
          return new InvalidOidcClientRegistryError()
        }
        clientIds.add(client.id)
        clients.push(client)
      }
      registry[entry[0]] = Object.freeze(clients)
    }

    return new OidcClientRegistryValue({ clientsByIssuer: Object.freeze(registry) })
  }

  resolve(props: ResolveProps): OidcClient | null {
    if (
      !OidcClientRegistryValue.isPlainRecord(props) ||
      typeof props.redirectUri !== "string" ||
      props.redirectUri.length < 1 ||
      props.redirectUri.length > 2_048
    ) {
      return null
    }

    const client = this.find({ issuer: props.issuer, clientId: props.clientId })
    return client?.redirectUris.includes(props.redirectUri) === true ? client : null
  }

  /** issuerに登録されたclientを、redirect URIを問わずに引く。redirect URIの照合は呼び出し側が行う。 */
  find(props: Readonly<{ issuer: string; clientId: string }>): OidcClient | null {
    if (
      !OidcClientRegistryValue.isPlainRecord(props) ||
      typeof props.issuer !== "string" ||
      props.issuer.length < 1 ||
      props.issuer.length > 2_048 ||
      typeof props.clientId !== "string" ||
      props.clientId.length < 1 ||
      props.clientId.length > 255
    ) {
      return null
    }

    const clients = Object.hasOwn(this.#clientsByIssuer, props.issuer)
      ? this.#clientsByIssuer[props.issuer]
      : undefined
    return clients?.find((candidate) => candidate.id === props.clientId) ?? null
  }

  private static parseClient(value: unknown): OidcClient | null {
    if (!OidcClientRegistryValue.isPlainRecord(value)) return null
    const descriptors = Object.getOwnPropertyDescriptors(value)
    const id = OidcClientRegistryValue.readString(descriptors, "id")
    const name = OidcClientRegistryValue.readString(descriptors, "name")
    const redirectUris = OidcClientRegistryValue.readDataValue(descriptors, "redirectUris")
    if (
      id === null ||
      id.length < 1 ||
      id.length > 255 ||
      name === null ||
      name.trim().length < 1 ||
      name.length > 200 ||
      !Array.isArray(redirectUris) ||
      redirectUris.length < 1 ||
      redirectUris.length > maximumRedirectUrisPerClient
    ) {
      return null
    }

    const parsedRedirectUris: string[] = []
    for (const redirectUri of redirectUris) {
      if (
        typeof redirectUri !== "string" ||
        !OidcClientRegistryValue.isAllowedRedirectUri(redirectUri) ||
        parsedRedirectUris.includes(redirectUri)
      ) {
        return null
      }
      parsedRedirectUris.push(redirectUri)
    }
    return Object.freeze({ id, name, redirectUris: Object.freeze(parsedRedirectUris) })
  }

  private static isAllowedRedirectUri(value: string): boolean {
    if (value.length < 1 || value.length > 2_048) return false
    let parsed: URL
    try {
      parsed = new URL(value)
    } catch {
      return false
    }
    if (parsed.username !== "" || parsed.password !== "" || parsed.hash !== "") return false
    if (parsed.protocol === "https:") return true
    return (
      parsed.protocol === "http:" &&
      (parsed.hostname === "127.0.0.1" ||
        parsed.hostname === "::1" ||
        parsed.hostname === "localhost")
    )
  }

  private static readString(descriptors: PropertyDescriptorMap, key: string): string | null {
    const value = OidcClientRegistryValue.readDataValue(descriptors, key)
    return typeof value === "string" ? value : null
  }

  private static readDataValue(descriptors: PropertyDescriptorMap, key: string): unknown {
    const descriptor = descriptors[key]
    return descriptor !== undefined && "value" in descriptor ? descriptor.value : undefined
  }

  private static isPlainRecord(value: unknown): value is Readonly<Record<string, unknown>> {
    if (value === null || typeof value !== "object" || Array.isArray(value)) return false
    const prototype = Object.getPrototypeOf(value)
    return prototype === Object.prototype || prototype === null
  }
}
