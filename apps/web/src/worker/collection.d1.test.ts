import { endEmployment } from "@tests/company/end-employment.test-support"
import { createContext } from "@open-base/core/lib/database/create-context"
import { URL } from "node:url"
import { readFile as readLocalFile } from "node:fs/promises"
import { AgentGrantRepository } from "@open-base/core/collection/collection/infrastructure/repositories/agent-grant.repository"
import { appInputSchema } from "@/api/http/app/app-input"
import { createCompanyAssignmentResourceTestContext } from "@tests/company/company-assignment-resource.test-support"
import { RevisionFixture } from "@open-base/core/company/revision/test/revision-fixture.test-support"
import { remindReviews } from "@/api/http/app/remind-reviews"
import { AuditCheckpointValue } from "@open-base/core/collection/collection/domain/values/audit-checkpoint.value"
import { AuditArchiveAdapter } from "@open-base/core/collection/collection/infrastructure/adapters/audit-archive.adapter"
import { receiveAudit } from "./receive-audit"
import { archivePort } from "@/api/http/app/archive-port"
import { flushArchive } from "@/api/http/app/flush-archive"
import { monitorArchive } from "@/api/http/app/monitor-archive"
import { SystemSecretValue } from "@open-base/core/access/identity/domain/values/system-secret.value"
import { z } from "zod"
import { createGovernanceTaskTestContext } from "@tests/company/governance-task.test-support"
import { expect, test, vi } from "vitest"
import { createSystemExternalAccessToken } from "@tests/system/create-system-external-access-token.test-support"
import { createSystemIdentityTestKey } from "@tests/system/create-system-identity-test-key.test-support"
import { createLocalD1Database } from "@tests/system/create-local-d1-database.test-support"
import { gateway } from "./gateway"
import { withOrganizationSubject } from "@tests/external-subject"
import type { Environment } from "./environment"

const origin = "https://base.localhost"
const issuer = "https://identity.example.com"

const audience = origin + "/api"
const ctx = { waitUntil() {}, passThroughOnException() {}, props: {} }

async function expectRejected(result: Promise<unknown>, message?: string) {
  const failure = await result.then(
    () => null,
    (error: unknown) => error,
  )
  expect(failure).toBeInstanceOf(Error)
  if (message && failure instanceof Error) {
    expect(failure.message).toContain(message)
  }
}

async function setup(withTeams = false) {
  const DB = await createLocalD1Database()
  const key = await createSystemIdentityTestKey()
  const teams = withTeams ? await createCompanyAssignmentResourceTestContext(DB) : null
  const { people, write, resources } = teams
    ? { ...teams, write: teams.writeRevision }
    : await createGovernanceTaskTestContext(DB)
  const admin = people[0]!
  const member = people[1]!
  const observer = people[2]!
  const role = crypto.randomUUID()
  await DB.batch([
    DB.prepare(
      "INSERT INTO system_role_bindings(id,account_id,role_id,created_at) SELECT ?,?,id,0 FROM system_iam_roles WHERE key='company:root'",
    ).bind(crypto.randomUUID(), admin.accountId),
    DB.prepare(
      "INSERT INTO system_iam_roles(id,key,kind,name,created_at,updated_at) VALUES (?,'apps:member','custom','Member',0,0)",
    ).bind(role),
    DB.prepare(
      "INSERT INTO system_iam_role_permissions(role_id,permission_key) VALUES (?,'collection:read'),(?,'collection:write')",
    ).bind(role, role),
    DB.prepare(
      "INSERT INTO system_role_bindings(id,account_id,role_id,created_at) VALUES (?,?,?,0)",
    ).bind(crypto.randomUUID(), member.accountId, role),
  ])
  await DB.prepare(
    "INSERT INTO system_role_bindings(id,account_id,role_id,created_at) VALUES (?,?,?,0)",
  )
    .bind(crypto.randomUUID(), observer.accountId, role)
    .run()
  const env: Environment = {
    DB,
    ENABLED_OPT_IN_APPS: "collection",
    API_ORIGIN: origin,
    ACCESS_MODE: "local",
    CONNECTION_PROFILE: "both",
    CONNECTOR_METADATA_URL: issuer + "/resource",
    IDENTITY_ACCESS_TOKEN_ISSUER: issuer,
    IDENTITY_ACCESS_TOKEN_AUDIENCE: audience,
    IDENTITY_JWKS: key.jwks,
    JWT_SECRET: "test-only-credential-for-gateway-test",
    AUDIT_HMAC_SECRET: "test-only-audit-key-for-gateway-test",
    COMPANY_TIME_ZONE: "Asia/Tokyo",
  }
  const issue = (subject: string, resource = audience) =>
    createSystemExternalAccessToken({
      signingKey: key.signingKey,
      keyId: key.keyId,
      now: new Date(),
      subject,
      issuer,
      audience: resource,
      claims: { email: "you@example.com", email_verified: true, name: "Example" },
    })

  const issueFor = async (account: string, resource = audience) => {
    const subject = await DB.prepare(
      "SELECT subject FROM system_identity_bindings WHERE account_id=?",
    )
      .bind(account)
      .first<string>("subject")
    if (!subject) {
      throw new Error("missing subject")
    }
    return issue(subject, resource)
  }
  const invoke = async (account: string, name: string, args: object) => {
    return invokeToken(await issueFor(account), name, args)
  }
  const invokeToken = async (token: string, name: string, args: object, path = "/mcp") => {
    const response = await gateway.fetch(
      new Request(origin + path, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          accept: "application/json, text/event-stream",
          "cf-ray": "0123456789abcdef-AAA",
          authorization: "Bearer " + token,
        },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "tools/call",
          params: { name, arguments: args },
        }),
      }),
      env,
      ctx,
    )
    expect(response.status).toBe(200)
    const body = z
      .object({
        result: z.object({
          isError: z.boolean().optional(),
          content: z.array(z.object({ text: z.string() })).min(1),
        }),
      })
      .parse(await response.json())
    const text = body.result.content[0]!.text
    if (body.result.isError) {
      throw new Error(text)
    }
    return JSON.parse(text)
  }
  const change = (commandId: string, command: object, who = admin.accountId) =>
    invoke(who, "change_collection", {
      command: { appId: "library", commandId, reason: "test", ...command },
    })
  const draft = appInputSchema.parse(
    JSON.parse(
      await readLocalFile(new URL("../../../../examples/library.json", import.meta.url), "utf8"),
    ),
  )
  if (draft.action !== "draft") {
    throw new Error("Expected a draft")
  }
  const definition = draft.definition
  expect(await invoke(admin.accountId, "change_collection", { command: draft })).toMatchObject({
    sequence: 1,
  })
  expect(
    await change("publish", { action: "publish", version: 1, expectedPublishedVersion: 0 }),
  ).toMatchObject({ sequence: 2 })
  expect(
    await change("book", {
      action: "create",
      version: 1,
      collectionId: "books",
      recordId: "b1",
      values: { title: "Book" },
    }),
  ).toMatchObject({ sequence: 3 })
  return {
    DB,
    env,
    admin,
    member,
    observer,
    role,
    invoke,
    invokeToken,
    issueFor,
    change,
    definition,
    write,
    resources,
    teams,
  }
}
test("公開した台帳をMCPから検索し貸出・再送・返却を行う", async () => {
  const { DB, admin, member, observer, role, invoke, change, definition } = await setup()
  const loan = { version: 1, collectionId: "loans", recordId: "L1" }
  const borrow = () =>
    change(
      "loan",
      { ...loan, action: "create", values: { book: "b1", due: "2030-01-15" } },
      member.accountId,
    )
  const failure = async (promise: Promise<unknown>) =>
    promise.then(
      () => false,
      () => true,
    )
  expect(
    await failure(
      change(
        "fake",
        { ...loan, action: "create", values: { book: "b1", borrower: observer.employeeId } },
        member.accountId,
      ),
    ),
  ).toBe(true)
  await DB.prepare(
    "CREATE TRIGGER stop_app_audit BEFORE INSERT ON system_audit_events WHEN NEW.action='apps.create' BEGIN SELECT RAISE(ABORT,'audit_unavailable'); END",
  ).run()
  expect(await failure(borrow())).toBe(true)
  expect(
    await DB.prepare("SELECT count(*) AS n FROM collection_events WHERE command_id='loan'").first(
      "n",
    ),
  ).toBe(0)
  expect(
    await DB.prepare("SELECT count(*) AS n FROM collection_values WHERE claim IS NOT NULL").first(
      "n",
    ),
  ).toBe(0)
  await DB.prepare("DROP TRIGGER stop_app_audit").run()
  expect(await borrow()).toMatchObject({ sequence: 4 })
  expect(await borrow()).toMatchObject({ sequence: 4, replayed: true })
  expect(
    await DB.prepare(
      "SELECT count(*) AS n FROM system_audit_events WHERE action='apps.replay' AND json_extract(metadata_json,'$.command_id')='loan' AND json_extract(metadata_json,'$.sequence')=4",
    ).first<number>("n"),
  ).toBe(1)
  const withNames = (who: string) =>
    invoke(who, "search_collection", {
      query: {
        appId: "library",
        collectionId: "loans",
        references: [
          { field: "book", display: "title", contains: "B" },
          { field: "borrower", display: "official_name", order: "asc" },
        ],
      },
    })
  expect(await withNames(admin.accountId)).toMatchObject({
    records: [{ references: { book: ["Book"], borrower: ["Member 1"] } }],
  })
  await DB.prepare(
    "UPDATE system_role_bindings SET revoked_at=? WHERE account_id=? AND role_id<>? AND revoked_at IS NULL",
  )
    .bind(Date.now(), member.accountId, role)
    .run()
  expect(
    await withNames(member.accountId).catch((error: unknown) =>
      error instanceof Error ? error.message : null,
    ),
  ).toContain("403")
  const availability = () =>
    invoke(observer.accountId, "search_collection", {
      query: {
        appId: "library",
        collectionId: "books",
        occupancy: { collectionId: "loans", field: "book" },
      },
    })
  expect(
    await failure(
      change("wrong_return", { ...loan, action: "close", revision: 1 }, observer.accountId),
    ),
  ).toBe(true)
  const taken = await availability()
  expect(taken).toMatchObject({ records: [{ occupied: true }] })
  expect(JSON.stringify(taken)).not.toContain(member.employeeId)
  expect(
    await invoke(observer.accountId, "search_collection", {
      query: { appId: "library", collectionId: "loans" },
    }),
  ).toMatchObject({ records: [] })
  const search = () =>
    invoke(member.accountId, "search_collection", {
      query: { appId: "library", collectionId: "loans" },
    })
  const active = await search()
  expect(typeof active.records[0].createdAt).toBe("number")
  expect(active).toMatchObject({
    records: [
      {
        endedAt: null,
        values: { borrower: member.employeeId, due: "2030-01-15" },
      },
    ],
  })
  const closed = () =>
    invoke(member.accountId, "search_collection", {
      query: { appId: "library", collectionId: "loans", state: "closed" },
    })
  expect(
    await change("return", { ...loan, action: "close", revision: 1 }, member.accountId),
  ).toMatchObject({ sequence: 5 })
  expect(await search()).toMatchObject({ records: [] })
  const returned = await closed()
  expect(returned.records[0].createdAt).toBe(active.records[0].createdAt)
  expect(returned.records[0].endedAt).toBeGreaterThanOrEqual(active.records[0].createdAt)
  expect(await availability()).toMatchObject({ records: [{ occupied: false }] })
  const inspect = (account: string, query: object) =>
    invoke(account, "inspect_collection", { query })
  expect(await inspect(member.accountId, { view: "catalog" })).toMatchObject({
    apps: [{ id: "library", version: 1 }],
  })
  expect(await inspect(admin.accountId, { view: "definition", appId: "library" })).toMatchObject({
    published: 1,
  })
  const history = { view: "history", appId: "library", collectionId: "loans", recordId: "L1" }
  expect(await inspect(admin.accountId, history)).toMatchObject({
    history: [
      { sequence: 5, action: "close" },
      { sequence: 4, action: "create", snapshot: { row: { owner: member.employeeId } } },
    ],
  })
  expect(
    await inspect(member.accountId, history).catch((error: unknown) =>
      error instanceof Error ? error.message : null,
    ),
  ).toContain("403")
  expect(
    await DB.prepare(
      "SELECT count(*) AS n FROM system_audit_events WHERE action='apps.history' AND actor_account_id=?",
    )
      .bind(admin.accountId)
      .first("n"),
  ).toBe(1)
  expect(await failure(DB.prepare("DELETE FROM collection_events WHERE sequence=5").run())).toBe(
    true,
  )
  expect(
    await failure(
      DB.prepare("UPDATE collection_events SET reason='changed' WHERE sequence=1").run(),
    ),
  ).toBe(true)
  const next = {
    ...definition,
    collections: [
      {
        ...definition.collections[0],
        fields: [
          ...definition.collections[0]!.fields,
          { id: "code", kind: "number", label: "番号", visibility: "members", required: true },
        ],
      },
      definition.collections[1],
    ],
  }
  expect(
    await change("draft2", { action: "draft", expectedVersion: 1, definition: next }),
  ).toMatchObject({ sequence: 6 })
  expect(await inspect(admin.accountId, { view: "definition", appId: "library" })).toMatchObject({
    version: 2,
    published: 1,
    sequence: 6,
    impact: {
      supported: true,
      migrationRequired: true,
      accessChanged: false,
      collections: [
        {
          collectionId: "books",
          fields: [{ fieldId: "code", before: null, after: { required: true } }],
        },
      ],
    },
  })
  expect(
    await change("migrate", {
      action: "publish",
      version: 2,
      expectedPublishedVersion: 1,
      migration: { expectedSequence: 6, defaults: { books: { code: 100 } } },
    }),
  ).toMatchObject({ sequence: 7 })
  expect(await closed()).toMatchObject({
    records: [{ createdAt: active.records[0].createdAt, endedAt: returned.records[0].endedAt }],
  })
  expect(await availability()).toMatchObject({ version: 2, records: [{ values: { code: 100 } }] })
  await DB.prepare("UPDATE system_role_bindings SET revoked_at=? WHERE account_id=? AND role_id=?")
    .bind(Date.now(), member.accountId, role)
    .run()
  expect(await failure(search())).toBe(true)
  await DB.prepare(
    "CREATE TRIGGER refuse_app_audit BEFORE INSERT ON system_audit_events WHEN NEW.action='apps.request' BEGIN SELECT RAISE(ABORT,'audit unavailable'); END",
  ).run()
  try {
    await expectRejected(search(), "503")
  } finally {
    await DB.prepare("DROP TRIGGER refuse_app_audit").run()
  }
  expect(
    await DB.prepare(
      "SELECT count(*) AS n FROM system_audit_events WHERE actor_account_id=? AND action='apps.request' AND outcome='denied' AND json_extract(authorization_json,'$.channel')='mcp'",
    )
      .bind(member.accountId)
      .first<number>("n"),
  ).toBeGreaterThan(0)
  expect(
    await DB.prepare(
      "SELECT count(*) AS n FROM system_audit_events WHERE actor_account_id=? AND action='apps.request' AND outcome='failed'",
    )
      .bind(member.accountId)
      .first<number>("n"),
  ).toBeGreaterThan(0)
  const proxyLoan = (id: string, borrower: string) =>
    change(id, {
      ...loan,
      version: 2,
      recordId: id,
      action: "create",
      values: { book: "b1", borrower },
    })
  expect(await proxyLoan("proxy", observer.employeeId)).toMatchObject({ sequence: 8 })
  expect(
    await change("correct", {
      ...loan,
      version: 2,
      recordId: "proxy",
      action: "correct",
      revision: 1,
      values: { book: "b1" },
    }),
  ).toMatchObject({ sequence: 9 })
  expect(
    await invoke(observer.accountId, "search_collection", {
      query: { appId: "library", collectionId: "loans" },
    }),
  ).toMatchObject({ records: [{ values: { borrower: observer.employeeId } }] })
  await endEmployment(DB, observer.employeeId)
  expect(await failure(availability())).toBe(true)
  expect(await withNames(admin.accountId)).toMatchObject({
    records: [{ references: { borrower: [] } }],
  })
  expect(
    await change("returned_by_admin", {
      ...loan,
      version: 2,
      recordId: "proxy",
      action: "close",
      revision: 2,
    }),
  ).toMatchObject({ sequence: 10 })
  expect(await failure(proxyLoan("after_end", observer.employeeId))).toBe(true)
  expect(await inspect(admin.accountId, { ...history, recordId: "proxy" })).toMatchObject({
    history: [
      { sequence: 10 },
      { sequence: 9 },
      { sequence: 8, snapshot: { row: { owner: observer.employeeId } } },
    ],
  })
}, 30000)

test("機械資格の対象・代理元・取消を要求ごとに再検証し、自律実行に人の権限を移さない", async () => {
  const { DB, env, admin, role, invoke, invokeToken, resources, definition, change } = await setup()
  const secret = () =>
    crypto.randomUUID().replaceAll("-", "") + crypto.randomUUID().replaceAll("-", "")
  const step = secret()
  const hash = await new SystemSecretValue({ value: step }).hash()
  if (hash instanceof Error) {
    throw hash
  }
  await DB.prepare(
    "INSERT INTO system_step_up_grants(id,account_id,token_hash,method,issued_at,expires_at) VALUES (?,?,?,'external_identity',?,?)",
  )
    .bind(crypto.randomUUID(), admin.accountId, hash, Date.now(), Date.now() + 60000)
    .run()
  const agent = async () => {
    const account = crypto.randomUUID(),
      principalId = crypto.randomUUID(),
      credentialId = crypto.randomUUID(),
      grantId = crypto.randomUUID()
    const raw = secret()
    const digest = await new SystemSecretValue({ value: raw }).hash()
    if (digest instanceof Error) {
      throw digest
    }
    await DB.batch([
      DB.prepare(
        "INSERT INTO system_accounts(id,status,token_version,created_at,updated_at) VALUES (?,'active',0,0,0)",
      ).bind(account),
      DB.prepare(
        "INSERT INTO system_principals(id,account_id,kind,name,revision,created_at,updated_at) VALUES (?,?,'agent','Agent',1,0,0)",
      ).bind(principalId, account),
      DB.prepare(
        "INSERT INTO system_machine_credentials(id,principal_id,name,secret_hash,status,created_at,updated_at) VALUES (?,?,'Key',?,'active',0,0)",
      ).bind(credentialId, principalId, digest),
      DB.prepare(
        "INSERT INTO system_role_bindings(id,account_id,role_id,created_at) VALUES (?,?,?,0)",
      ).bind(crypto.randomUUID(), account, role),
    ])
    const session = await gateway.fetch(
      new Request(origin + "/api/system/machine-sessions", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ credential_id: credentialId, secret: raw }),
      }),
      env,
      ctx,
    )
    expect(session.status).toBe(201)
    const token = z.object({ access_token: z.string() }).parse(await session.json()).access_token
    const call = (name: string, args: object) => invokeToken(token, name, args)
    const expiresAt = Date.now() + 60000
    const grant = (mode: string, collectionId: string, operations: string[], channel = "mcp") =>
      invoke(admin.accountId, "set_collection_agent_access", {
        step_up_token: step,
        command: {
          action: "grant",
          appId: "library",
          version: 1,
          collectionId,
          operations,
          channel,
          mode,
          grantId,
          principalId,
          credentialId,
          reason: "test",
          expiresAt,
        },
      })
    return { call, grant, grantId, account, credentialId, token, expiresAt, principalId }
  }
  const delegated = await agent()
  const get = (collectionId: string) =>
    delegated.call("search_collection", { query: { appId: "library", collectionId } })
  const denied = async (promise: Promise<unknown>) =>
    expect(await promise.catch((e: unknown) => (e instanceof Error ? e.message : null))).toContain(
      "403",
    )
  await denied(get("loans"))
  const { service: archiveService, pair } = await testArchive()
  env.APP_AUDIT_PUBLIC_KEY = JSON.stringify(await crypto.subtle.exportKey("jwk", pair.publicKey))
  env.APP_AUDIT_ARCHIVE = { fetch: async () => new Response(null, { status: 503 }) }
  await expectRejected(delegated.grant("delegated", "loans", ["search", "create"]), "503")
  await denied(get("loans"))
  env.APP_AUDIT_ARCHIVE = archiveService
  await delegated.grant("delegated", "loans", ["search", "create"])
  expect(
    await DB.prepare(`SELECT count(*) AS n FROM collection_audit_queue result
  JOIN collection_audit_queue intent ON intent.event_id=json_extract(json_extract(result.envelope,'$.metadataJson'),'$.intent_id')
  JOIN collection_audit_receipts r ON r.sequence=intent.sequence
  WHERE json_extract(result.envelope,'$.action')='apps.grant' AND intent.sequence<result.sequence`).first<number>(
      "n",
    ),
  ).toBe(1)
  await delegated.grant("delegated", "loans", ["search", "create"])
  await expectRejected(delegated.grant("delegated", "loans", ["search"]), "409")
  expect(
    await DB.prepare("SELECT count(*) n FROM collection_agent_grants").first<number>("n"),
  ).toBe(1)
  await denied(get("books"))
  const command = {
    appId: "library",
    collectionId: "loans",
    recordId: "L2",
    version: 1,
    commandId: "loan2",
    reason: "test",
    action: "create",
    values: { book: "b1" },
  }
  expect(await delegated.call("change_collection", { command })).toMatchObject({ sequence: 4 })
  expect(await get("loans")).toMatchObject({
    records: [{ values: { borrower: admin.employeeId } }],
  })
  expect((await directSearch(env, delegated.token, "loans")).status).toBe(403)
  const actor = await DB.prepare(
    "SELECT actor_json FROM collection_events WHERE command_id='loan2'",
  ).first<string>("actor_json")
  expect(JSON.parse(actor!)).toMatchObject({
    accountId: delegated.account,
    credentialId: delegated.credentialId,
    grant: { id: delegated.grantId, sponsorId: admin.accountId },
  })
  await denied(
    delegated.call("set_collection_agent_access", {
      step_up_token: step,
      command: { action: "revoke", grantId: delegated.grantId, appId: "library", reason: "denied" },
    }),
  )
  const grants = new AgentGrantRepository(createContext(DB))
  const scope = {
    organizationId: resources[0]!.organizationId,
    credentialId: delegated.credentialId,
    principalId: delegated.principalId,
    channel: "mcp",
    action: "search",
    appId: "library",
    collectionId: "loans",
    now: delegated.expiresAt - 1,
  }
  const valid = await grants.resolve(scope)
  expect(valid?.id).toBe(delegated.grantId)
  expect(await grants.resolve({ ...scope, now: delegated.expiresAt })).toBeNull()
  expect(await grants.resolve({ ...scope, organizationId: crypto.randomUUID() })).toBeNull()
  const revoke = () =>
    invoke(admin.accountId, "set_collection_agent_access", {
      step_up_token: step,
      command: { action: "revoke", grantId: delegated.grantId, appId: "library", reason: "done" },
    })
  await revoke()
  await expectRejected(valid!.guard.all(), "app_grant_changed")
  await revoke()
  await expectRejected(delegated.grant("delegated", "loans", ["search", "create"]), "409")
  await denied(get("loans"))
  const autonomous = await agent()
  await autonomous.grant("autonomous", "books", ["search", "create"])
  const create = () =>
    autonomous.call("change_collection", {
      command: {
        ...command,
        collectionId: "books",
        recordId: "b2",
        commandId: "book2",
        values: { title: "B" },
      },
    })
  await denied(create())
  expect(
    await autonomous.call("search_collection", {
      query: { appId: "library", collectionId: "books" },
    }),
  ).toMatchObject({ records: [{ recordId: "b1" }] })
  const management = crypto.randomUUID()
  await DB.batch([
    DB.prepare(
      "INSERT INTO system_iam_roles(id,key,kind,name,created_at,updated_at) VALUES (?,'apps:automation','custom','Automation',0,0)",
    ).bind(management),
    DB.prepare(
      "INSERT INTO system_iam_role_permissions(role_id,permission_key) VALUES (?,'collection:manage')",
    ).bind(management),
    DB.prepare(
      "INSERT INTO system_role_bindings(id,account_id,role_id,created_at) VALUES (?,?,?,0)",
    ).bind(crypto.randomUUID(), autonomous.account, management),
  ])
  expect(await create()).toMatchObject({ sequence: 5 })
  const attribution = await DB.prepare(
    "SELECT actor_json FROM collection_events WHERE command_id='book2'",
  ).first<string>("actor_json")
  expect(JSON.parse(attribution!)).toMatchObject({
    accountId: autonomous.account,
    employeeId: null,
    grant: { mode: "autonomous", sponsorId: admin.accountId },
  })
  await DB.prepare("UPDATE system_role_bindings SET revoked_at=? WHERE account_id=? AND role_id=?")
    .bind(Date.now(), autonomous.account, management)
    .run()
  await denied(create())
  const apiOnly = await agent()
  await apiOnly.grant("delegated", "loans", ["search"], "api")
  expect((await directSearch(env, apiOnly.token, "loans")).status).toBe(200)
  await denied(
    apiOnly.call("search_collection", { query: { appId: "library", collectionId: "loans" } }),
  )
  await change("new_draft", {
    action: "draft",
    expectedVersion: 1,
    definition: { ...definition, label: "図書室" },
  })
  await change("publish_new", { action: "publish", version: 2, expectedPublishedVersion: 1 })
  expect((await directSearch(env, apiOnly.token, "loans")).status).toBe(403)
  await denied(
    autonomous.call("search_collection", { query: { appId: "library", collectionId: "books" } }),
  )
}, 30000)

test("監査記録の保管は受領証の消失後も再送でき、改変と欠落を検出する", async () => {
  const { DB, env } = await setup()
  const adapter = new AuditArchiveAdapter(createContext(DB))
  const { pair, data, service } = await testArchive()
  const port = archivePort(service)
  await expectRejected(adapter.guard(0).all())
  await expectRejected(
    adapter.deliver(
      {
        ...port,
        append: async (...args) => {
          await port.append(...args)
          throw new Error("offline")
        },
      },
      pair.publicKey,
    ),
    "offline",
  )
  expect(data.size).toBe(1)
  expect(await adapter.verifyNext(port, pair.publicKey)).toBe(0)
  await expectRejected(
    adapter.deliver(
      {
        ...port,
        append: async (...args) => {
          const receipt = await port.append(...args)
          return new AuditCheckpointValue({
            sequence: receipt.sequence,
            digest: receipt.digest,
            signature: "0".repeat(128),
          })
        },
      },
      pair.publicKey,
    ),
    "signature",
  )
  const flush = async () =>
    flushArchive({
      ...env,
      APP_AUDIT_ARCHIVE: service,
      APP_AUDIT_PUBLIC_KEY: JSON.stringify(await crypto.subtle.exportKey("jwk", pair.publicKey)),
    })
  await Promise.all([flush(), flush()])
  expect(data.size).toBe(3)
  expect(await adapter.verifyNext(port, pair.publicKey)).toBe(3)
  await adapter.guard(0).all()
  await expectRejected(port.append(1, "0".repeat(64), "changed"))
  await expectRejected(port.append(3, "0".repeat(64), "gap"))
  await expectRejected(DB.prepare("DELETE FROM collection_audit_queue").run())
  expect(await adapter.verifyNext(port, pair.publicKey, 1)).toBe(1)
  const original = data.get("2")!
  data.set("2", JSON.stringify({ ...JSON.parse(original), envelope: "{}" }))
  await expectRejected(adapter.verifyNext(port, pair.publicKey), "Invalid archive entry")
  const notices: unknown[] = []
  env.APP_AUDIT_ARCHIVE = service
  env.APP_AUDIT_PUBLIC_KEY = JSON.stringify(await crypto.subtle.exportKey("jwk", pair.publicKey))
  env.APP_AUDIT_NOTIFY = {
    fetch: async (req) => {
      notices.push(await req.json())
      return new Response(null, { status: 204 })
    },
  }
  await expectRejected(monitorArchive(env, "verify"))
  expect(notices).toMatchObject([{ action: "audit_failure", operation: "verify" }])
  await expectRejected(adapter.guard(900000).all())
  data.set("2", original)
  expect(await adapter.verifyNext(port, pair.publicKey, 1)).toBe(2)
  await adapter.guard(900000).all()
  expect(await adapter.verifyNext(port, pair.publicKey, 1)).toBe(3)
  expect(await adapter.verifyNext(port, pair.publicKey, 1)).toBe(1)
  expect(await adapter.verifyNext(port, pair.publicKey)).toBe(3)
  const head = data.get("1")!
  data.delete("1")
  await expectRejected(adapter.verifyNext(port, pair.publicKey), "Missing archive")
  data.set("1", head)
  // 復元したローカル DB に末尾だけが欠けた状態を再現する。
  await DB.batch(
    [
      "DROP TRIGGER collection_audit_receipts_block_DELETE",
      "DROP TRIGGER collection_audit_queue_block_DELETE",
      "DELETE FROM collection_audit_receipts WHERE sequence=3",
      "DELETE FROM collection_audit_queue WHERE sequence=3",
    ].map((sql) => DB.prepare(sql)),
  )
  await expectRejected(adapter.verifyNext(port, pair.publicKey), "Local audit tail missing")
})

async function testArchive() {
  const pair = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, [
    "sign",
    "verify",
  ])) as CryptoKeyPair
  const data = new Map<string, string>()
  const store = {
    get: async (id: string) => data.get(id) ?? null,
    create: async (id: string, value: string) => {
      if (data.has(id)) {
        return false
      }
      data.set(id, value)
      return true
    },
  }
  const service = { fetch: (request: Request) => receiveAudit(request, store, pair.privateKey) }
  return { pair, data, service }
}

test("緊急閲覧は通知・受領・再認証を要求し、一人一回に限定する", async () => {
  const { DB, env, invoke, admin, member, observer, change } = await setup()
  const { service, pair } = await testArchive()
  env.APP_AUDIT_ARCHIVE = service
  env.APP_AUDIT_PUBLIC_KEY = JSON.stringify(await crypto.subtle.exportKey("jwk", pair.publicKey))
  const caller = async (account: string) => {
    const step = crypto.randomUUID().replaceAll("-", "") + crypto.randomUUID().replaceAll("-", "")
    const hash = await new SystemSecretValue({ value: step }).hash()
    if (hash instanceof Error) {
      throw hash
    }
    await DB.prepare(
      "INSERT INTO system_step_up_grants(id,account_id,token_hash,method,issued_at,expires_at) VALUES (?,?,?,'external_identity',?,?)",
    )
      .bind(crypto.randomUUID(), account, hash, Date.now(), Date.now() + 60000)
      .run()
    return (command: object) =>
      invoke(account, "manage_collection_history_exception", { command, step_up_token: step })
  }
  const issue = await caller(admin.accountId),
    read = await caller(member.accountId),
    other = await caller(observer.accountId)
  const base = { appId: "library", exceptionId: crypto.randomUUID(), reason: "incident" }
  const request = {
    ...base,
    action: "issue",
    incident: "case1",
    recipient: member.accountId,
    recordSequence: 3,
    collectionId: "books",
    recordId: "b1",
    expiresAt: Date.now() + 60000,
  }
  const use = { ...base, action: "read" }
  await expectRejected(issue(request), "503")
  await expectRejected(read(use), "403")
  env.APP_AUDIT_NOTIFY = { fetch: async () => new Response(null, { status: 204 }) }
  await expectRejected(issue({ ...request, recipient: admin.accountId }), "403")
  await expectRejected(issue({ ...request, expiresAt: Date.now() + 1000000 }), "403")
  await issue(request)
  const pending = { action: "pending", appId: "library", reason: "Review pending incidents" }
  await expectRejected(read(pending), "403")
  await expectRejected(other(pending), "403")
  await expectRejected(
    invoke(admin.accountId, "manage_collection_history_exception", {
      command: pending,
      step_up_token: "0".repeat(64),
    }),
  )
  delete env.APP_AUDIT_ARCHIVE
  delete env.APP_AUDIT_PUBLIC_KEY
  await expectRejected(issue(pending), "503")
  env.APP_AUDIT_ARCHIVE = service
  env.APP_AUDIT_PUBLIC_KEY = JSON.stringify(await crypto.subtle.exportKey("jwk", pair.publicKey))
  expect(await issue(pending)).toEqual({ items: [], after: null })
  await expectRejected(other(use), "403")
  await expectRejected(issue({ ...base, action: "review" }), "403")
  const results = await Promise.allSettled([read(use), read(use)])
  expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1)
  expect(results.find((r) => r.status === "fulfilled")).toMatchObject({
    value: { history: [{ sequence: 3, row: { recordId: "b1" } }] },
  })
  expect(await issue({ ...pending, status: "used", collectionId: "books" })).toMatchObject({
    items: [
      {
        exceptionId: base.exceptionId,
        status: "used",
        usedAt: expect.any(Number),
        revokedAt: null,
        issuer: admin.accountId,
        recipient: member.accountId,
        incident: request.incident,
        expiresAt: request.expiresAt,
      },
    ],
    after: null,
  })
  expect(await issue({ ...pending, collectionId: "other" })).toEqual({ items: [], after: null })
  expect(await issue({ ...pending, appId: "other" })).toEqual({ items: [], after: null })
  await issue({ ...base, action: "review" })
  await expectRejected(issue({ ...base, action: "review" }), "403")
  expect(await issue(pending)).toEqual({ items: [], after: null })
  const second = { ...request, exceptionId: crypto.randomUUID() }
  await issue(second)
  await issue({ ...base, action: "revoke", exceptionId: second.exceptionId })
  await expectRejected(read({ ...use, exceptionId: second.exceptionId }), "403")
  const expired = crypto.randomUUID()
  await DB.prepare(
    `INSERT INTO collection_history_exceptions SELECT ?,organization_id,app_id,collection_id,record_id,record_sequence,issuer,recipient,incident,reason,1,2 FROM collection_history_exceptions WHERE id=?`,
  )
    .bind(expired, base.exceptionId)
    .run()
  await expectRejected(read({ ...use, exceptionId: expired }), "403")
  const firstPage = z
    .object({
      items: z.array(z.record(z.string(), z.unknown())),
      after: z.object({ expiresAt: z.number(), exceptionId: z.string() }),
    })
    .parse(await issue({ ...pending, limit: 1 }))
  expect(firstPage).toMatchObject({
    items: [{ exceptionId: expired, status: "expired", usedAt: null, revokedAt: null }],
    after: { expiresAt: 2, exceptionId: expired },
  })
  expect(firstPage.items[0]).not.toHaveProperty("history")
  expect(firstPage.items[0]).not.toHaveProperty("reason")
  expect(await issue({ ...pending, after: firstPage.after, limit: 1 })).toMatchObject({
    items: [
      {
        exceptionId: second.exceptionId,
        status: "revoked",
        revokedAt: expect.any(Number),
        revokedBy: admin.accountId,
        usedAt: null,
      },
    ],
    after: null,
  })
  expect(await issue({ ...pending, status: "expired" })).toMatchObject({
    items: [{ exceptionId: expired }],
    after: null,
  })
  expect(
    await DB.prepare(
      "SELECT count(*) AS n FROM system_audit_events WHERE action='apps.exception.pending' AND outcome='succeeded' AND target_id=? AND json_extract(metadata_json,'$.reason')=? AND json_extract(metadata_json,'$.status')='expired' AND json_extract(metadata_json,'$.intent_id') IS NOT NULL",
    )
      .bind(pending.appId, pending.reason)
      .first<number>("n"),
  ).toBe(1)
  const notifications: unknown[] = []
  env.APP_AUDIT_NOTIFY = {
    fetch: async (req) => {
      notifications.push(await req.json())
      return new Response(null, { status: 204 })
    },
  }
  await remindReviews(env)
  expect(notifications).toMatchObject([{ action: "pending_reviews", items: [{ id: expired }] }])
  await issue({ ...base, exceptionId: expired, action: "review" })
  await remindReviews(env)
  expect(notifications).toHaveLength(1)
  await DB.prepare(
    `INSERT INTO collection_history_exceptions SELECT ?,organization_id,app_id,collection_id,record_id,record_sequence,recipient,issuer,incident,reason,1,2 FROM collection_history_exceptions WHERE id=?`,
  )
    .bind(crypto.randomUUID(), base.exceptionId)
    .run()
  expect(await issue({ ...pending, status: "expired" })).toEqual({ items: [], after: null })
  // 同じ期限の許可が並び、最初の一件を確認した後も次の一件を取りこぼさない。
  const sameExpiry = crypto.randomUUID()
  await issue({ ...request, exceptionId: sameExpiry })
  await issue({ ...base, exceptionId: sameExpiry, action: "revoke" })
  const ids = [sameExpiry, second.exceptionId].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0))
  const revoked = { ...pending, status: "revoked", limit: 1 }
  const cursor = { expiresAt: request.expiresAt, exceptionId: ids[0] }
  expect(await issue(revoked)).toMatchObject({ items: [{ exceptionId: ids[0] }], after: cursor })
  await issue({ ...base, exceptionId: ids[0], action: "review" })
  expect(await issue({ ...revoked, after: cursor })).toMatchObject({
    items: [{ exceptionId: ids[1] }],
    after: null,
  })
  const stale = { ...request, exceptionId: crypto.randomUUID() }
  await issue(stale)
  await change("correct_book", {
    action: "correct",
    collectionId: "books",
    recordId: "b1",
    version: 1,
    revision: 1,
    values: { title: "Updated" },
  })
  await expectRejected(read({ ...use, exceptionId: stale.exceptionId }), "403")
  const interrupted = { ...request, recordSequence: 4, exceptionId: crypto.randomUUID() }
  let notified = false
  env.APP_AUDIT_NOTIFY = {
    fetch: async () => {
      await DB.prepare(
        "UPDATE system_role_bindings SET revoked_at=? WHERE account_id=? AND revoked_at IS NULL",
      )
        .bind(Date.now(), admin.accountId)
        .run()
      notified = true
      return new Response(null, { status: 204 })
    },
  }
  await expectRejected(issue(interrupted), "403")
  expect(
    await DB.prepare(
      "SELECT outcome FROM system_audit_events WHERE action='apps.request' AND json_extract(metadata_json,'$.exceptionId')=?",
    )
      .bind(interrupted.exceptionId)
      .first<string>("outcome"),
  ).toBe("denied")
  expect(notified).toBe(true)
  expect(
    await DB.prepare("SELECT id FROM collection_history_exceptions WHERE id=?")
      .bind(interrupted.exceptionId)
      .first(),
  ).toBeNull()
  await expectRejected(read({ ...use, exceptionId: interrupted.exceptionId }), "403")
}, 30000)

test("同姓同名の借り手を改名・兼務・異動後も従業員IDで区別する", async () => {
  const { DB, admin, member, observer, change, invoke, write, resources, teams } = await setup(true)
  const organizationId = resources[0]!.organizationId
  const found = await new RevisionFixture({ database: DB }).findMany({
    organizationId,
    types: ["person"],
  })
  if (!found.ok) {
    throw found.cause
  }
  const person = found.resources.find((r) => r.attributes.officialName === "Member 2")!
  const rename = async (revision: number, officialName: string) =>
    write([
      {
        organizationId,
        id: person.id,
        type: person.type,
        state: person.state,
        effectiveFrom: person.effectiveFrom,
        effectiveTo: person.effectiveTo,
        revision,
        attributes: { ...person.attributes, officialName },
      },
    ])
  await change("b2", {
    action: "create",
    collectionId: "books",
    recordId: "b2",
    version: 1,
    values: { title: "Book Two" },
  })
  for (const [book, who] of [
    ["b1", member],
    ["b2", observer],
  ] as const) {
    await change(
      "loan_" + book,
      {
        action: "create",
        collectionId: "loans",
        recordId: "loan_" + book,
        version: 1,
        values: { book },
      },
      who.accountId,
    )
  }
  const names = () =>
    invoke(admin.accountId, "search_collection", {
      query: {
        appId: "library",
        collectionId: "loans",
        references: [{ field: "borrower", display: "official_name", order: "asc" }],
      },
    })
  const first = {
    recordId: "loan_b1",
    values: { borrower: member.employeeId },
    references: { borrower: ["Member 1"] },
  }
  const second = (name: string) => ({
    recordId: "loan_b2",
    values: { borrower: observer.employeeId },
    references: { borrower: [name] },
  })
  await rename(2, "Member 1")
  expect(await names()).toMatchObject({ records: [first, second("Member 1")] })
  await rename(3, "Example")
  expect(await names()).toMatchObject({ records: [second("Example"), first] })
  const root = await DB.prepare(
    "SELECT id FROM company_units WHERE kind='COMPANY' LIMIT 1",
  ).first<string>("id")
  const employmentId = await DB.prepare("SELECT employment_id FROM company_employees WHERE id=?")
    .bind(observer.employeeId)
    .first<string>("employment_id")
  if (!root || !employmentId) {
    throw new Error("Missing employment")
  }
  const base = {
    organizationId,
    revision: 1,
    state: "active" as const,
    effectiveFrom: person.effectiveFrom,
    effectiveTo: null,
  }
  const team = (code: string) => ({
    ...base,
    type: "organization-unit" as const,
    id: crypto.randomUUID(),
    attributes: {
      organizationUnitId: crypto.randomUUID(),
      code,
      officialName: code,
      kind: "TEAM",
      parentOrganizationUnitId: root,
    },
  })
  const a = team("TEAM-A"),
    b = team("TEAM-B"),
    c = team("TEAM-C")
  await write([a, b, c])
  await teams!.assignEmployeeCode(observer.employeeId)
  const assignment = (unit: typeof a, assignmentType: string) => ({
    ...base,
    type: "assignment" as const,
    id: crypto.randomUUID(),
    attributes: {
      employeeId: observer.employeeId,
      employmentId,
      organizationUnitId: unit.attributes.organizationUnitId,
      assignmentType,
      positionTitle: "Coordinator",
    },
  })
  const primary = assignment(a, "PRIMARY")
  await write([primary, assignment(b, "CONCURRENT")])
  expect(await names()).toMatchObject({ records: [second("Example"), first] })
  await write([
    {
      ...primary,
      revision: 2,
      attributes: { ...primary.attributes, organizationUnitId: c.attributes.organizationUnitId },
    },
  ])
  expect(await names()).toMatchObject({ records: [second("Example"), first] })
  const projected = await DB.prepare(
    `SELECT type,unit_id FROM company_assignments WHERE employee_id=? ORDER BY type`,
  )
    .bind(observer.employeeId)
    .all()
  expect(projected.results).toEqual([
    { type: "concurrent", unit_id: b.attributes.organizationUnitId },
    { type: "primary", unit_id: c.attributes.organizationUnitId },
  ])
  const logged = await DB.prepare(
    "SELECT metadata_json FROM system_audit_events WHERE action='apps.search' ORDER BY occurred_at DESC LIMIT 1",
  ).first<string>("metadata_json")
  expect(JSON.parse(logged!)).toMatchObject({
    disclosure: {
      version: 1,
      records: [
        { recordId: "loan_b2", revision: 1 },
        { recordId: "loan_b1", revision: 1 },
      ],
    },
  })
  expect(logged).not.toContain("Example")
  await DB.prepare(
    "CREATE TRIGGER deny_disclosure BEFORE INSERT ON system_audit_events WHEN NEW.action='apps.search' BEGIN SELECT RAISE(ABORT,'audit_unavailable'); END",
  ).run()
  await expectRejected(names())
}, 30000)

test("公開差分の確認後に表示範囲を変更し、元の定義で復旧しても更新内容は残る", async () => {
  const { env, invoke, admin, member, change, definition } = await setup()
  const inspect = () =>
    invoke(admin.accountId, "inspect_collection", {
      query: { appId: "library", view: "definition" },
    })
  const search = () =>
    invoke(member.accountId, "search_collection", {
      query: { appId: "library", collectionId: "books" },
    })
  const restricted = structuredClone(definition)
  const title = restricted.collections[0]!.fields[0]!
  title.visibility = "managers"
  title.label = "題名"
  await change("restrict", { action: "draft", expectedVersion: 1, definition: restricted })
  expect(await inspect()).toMatchObject({
    impact: {
      migrationRequired: true,
      accessChanged: true,
      collections: [
        {
          collectionId: "books",
          fields: [
            {
              fieldId: "title",
              before: { label: "書名", visibility: "members" },
              after: { label: "題名", visibility: "managers" },
            },
          ],
        },
      ],
    },
  })
  const publish = (version: number, expectedSequence: number, confirmAccessChange: boolean) =>
    change("publish_" + version, {
      action: "publish",
      version,
      expectedPublishedVersion: version - 1,
      migration: { expectedSequence, confirmAccessChange },
    })
  await expectRejected(publish(2, 4, false), "422")
  await expectRejected(publish(2, 4, true), "503")
  expect(await search()).toMatchObject({ version: 1, records: [{ values: { title: "Book" } }] })
  const { pair, service } = await testArchive()
  env.APP_AUDIT_ARCHIVE = service
  env.APP_AUDIT_PUBLIC_KEY = JSON.stringify(await crypto.subtle.exportKey("jwk", pair.publicKey))
  expect(await publish(2, 4, true)).toMatchObject({ sequence: 5 })
  const hidden = await search()
  expect(JSON.stringify(hidden)).not.toContain("Book")
  await change("update_title", {
    action: "correct",
    collectionId: "books",
    recordId: "b1",
    revision: 2,
    version: 2,
    values: { title: "Second edition" },
  })
  await change("restore", { action: "draft", expectedVersion: 2, definition })
  expect(await inspect()).toMatchObject({
    impact: { accessChanged: true },
    version: 3,
    published: 2,
    sequence: 7,
  })
  await publish(3, 7, true)
  expect(await search()).toMatchObject({
    version: 3,
    records: [{ recordId: "b1", values: { title: "Second edition" } }],
  })
}, 30000)

function directSearch(env: Environment, token: string, collectionId: string) {
  return gateway.fetch(
    new Request(origin + "/api/app/collections/search", {
      method: "POST",
      headers: {
        "content-type": "application/json",
        authorization: "Bearer " + token,
        "x-request-channel": "mcp",
      },
      body: JSON.stringify({ appId: "library", collectionId }),
    }),
    env,
    ctx,
  )
}

test("直接APIと二つのMCP入口で本人の範囲を保ち、資格の宛先と権限取消を再検査する", async () => {
  const { DB, env, member, observer, admin, issueFor, invokeToken, change } = await setup()
  await change(
    "mine",
    { action: "create", version: 1, collectionId: "loans", recordId: "L1", values: { book: "b1" } },
    member.accountId,
  )
  const query = { appId: "library", collectionId: "loans" }
  const direct = await issueFor(member.accountId)
  const connector = await issueFor(member.accountId, origin + "/connector")
  const result = await directSearch(env, direct, "loans")
  expect(result.status).toBe(200)
  const records = await result.json()
  expect(records).toMatchObject({
    records: [{ recordId: "L1", values: { borrower: member.employeeId } }],
  })
  expect(await invokeToken(direct, "search_collection", { query })).toEqual(records)
  expect(await invokeToken(connector, "search_collection", { query }, "/connector")).toEqual(
    records,
  )
  expect((await directSearch(env, connector, "loans")).status).toBe(401)
  expect(
    await (await directSearch(env, await issueFor(observer.accountId), "loans")).json(),
  ).toMatchObject({ records: [] })
  expect(
    await (await directSearch(env, await issueFor(admin.accountId), "loans")).json(),
  ).toMatchObject({ records: [{ recordId: "L1" }] })
  const channels = await DB.prepare(
    "SELECT DISTINCT json_extract(authorization_json,'$.actor.channel') AS channel FROM system_audit_events WHERE actor_account_id=? AND action='apps.search' ORDER BY channel",
  )
    .bind(member.accountId)
    .all()
  expect(channels.results).toEqual([
    { channel: "api" },
    { channel: "connector" },
    { channel: "mcp" },
  ])
  await DB.prepare(
    "UPDATE system_role_bindings SET revoked_at=? WHERE account_id=? AND revoked_at IS NULL",
  )
    .bind(Date.now(), member.accountId)
    .run()
  expect((await directSearch(env, direct, "loans")).status).toBe(403)
  await expectRejected(invokeToken(direct, "search_collection", { query }), "403")
  await expectRejected(invokeToken(connector, "search_collection", { query }, "/connector"), "403")
}, 30000)

test("MCPの内側の拒否と検索負荷を入力値なしで監査に関連付ける", async () => {
  const { env, DB, member, invoke } = await setup()
  const events: string[] = []
  const log = vi.spyOn(console, "log").mockImplementation((value) => events.push(String(value)))
  try {
    const query = {
      appId: "library",
      collectionId: "books",
      filters: [{ field: "title", operator: "contains", value: "private-search-term" }],
    }
    await invoke(member.accountId, "search_collection", { query })
    expect(events).toHaveLength(0)
    env.APP_OPERATION_LOGS = "1"
    await invoke(member.accountId, "search_collection", { query })
    await expectRejected(
      invoke(member.accountId, "inspect_collection", {
        query: {
          view: "history",
          appId: "library",
          collectionId: "books",
          recordId: "private-record",
        },
      }),
      "403",
    )
  } finally {
    log.mockRestore()
  }
  const data = events.map((line) => JSON.parse(line))
  expect(data).toHaveLength(3)
  const [measurement, read, denied] = data
  expect(measurement.event).toBe("app_search_query")
  expect(measurement.rows_read).toBeGreaterThan(0)
  expect(measurement.rows_written).toBe(0)
  expect(measurement.request_id).toBe(read.request_id)
  expect(read).toMatchObject({
    event: "app_operation",
    channel: "mcp",
    operation: "collection_search",
    status: 200,
    ray_id: "0123456789abcdef",
  })
  expect(denied).toMatchObject({
    channel: "mcp",
    operation: "collection_inspect",
    status: 403,
    outcome: "denied",
  })
  for (const entry of [read, denied]) {
    expect(
      await DB.prepare(
        "SELECT outcome FROM system_audit_events WHERE json_extract(metadata_json,'$.request_id')=?",
      )
        .bind(entry.request_id)
        .first<string>("outcome"),
    ).toBe(entry.outcome)
  }
  expect(events.join("")).not.toContain("private-")
  expect(events.join("")).not.toContain(member.accountId)
  expect(events.join("")).not.toContain("Bearer")
}, 30000)

test("未導入の現場アプリはどの入口でも無効になり、再有効化で以前のデータが読める", async () => {
  const { env, issueFor, member, invokeToken } = await setup()
  const direct = await issueFor(member.accountId)
  const connector = await issueFor(member.accountId, origin + "/connector")
  env.ENABLED_OPT_IN_APPS = "none"
  const args = { query: { appId: "library", collectionId: "books" } }
  expect((await directSearch(env, direct, "books")).status).toBe(404)
  await expectRejected(invokeToken(direct, "search_collection", args), "not found")
  await expectRejected(invokeToken(connector, "search_collection", args, "/connector"), "not found")
  env.ENABLED_OPT_IN_APPS = "collection"
  expect(await invokeToken(direct, "search_collection", args)).toMatchObject({
    records: [{ recordId: "b1" }],
  })
}, 30000)

test("二人の同時貸出と返却中の訂正は各一件だけ確定し、応答を失った本人だけが同じ結果を再取得できる", async () => {
  const { member, observer, admin, change, invoke, DB } = await setup()
  const loan = { collectionId: "loans", version: 1 }
  const borrow = (who: typeof member.accountId, id: string) =>
    change(id, { ...loan, action: "create", recordId: id, values: { book: "b1" } }, who)
  const contenders = [
    [member, "first"],
    [observer, "second"],
  ] as const
  const raced = await Promise.allSettled(contenders.map(([who, id]) => borrow(who.accountId, id)))
  expect(raced.filter((r) => r.status === "fulfilled")).toHaveLength(1)
  const index = raced.findIndex((r) => r.status === "fulfilled")
  const [winner, id] = contenders[index]!
  const [other] = contenders[1 - index]!
  expect(await borrow(winner.accountId, id)).toMatchObject({ sequence: 4, replayed: true })
  await expectRejected(borrow(other.accountId, id), "409")
  const current = { ...loan, recordId: id, revision: 1 }
  const results = await Promise.allSettled([
    change("return_mine", { ...current, action: "close" }, winner.accountId),
    change(
      "update_due",
      { ...current, action: "correct", values: { due: "2030-02-01" } },
      admin.accountId,
    ),
  ])
  expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1)
  expect(
    await DB.prepare(
      "SELECT revision FROM collection_records WHERE collection_id='loans' AND record_id=?",
    )
      .bind(id)
      .first<number>("revision"),
  ).toBe(2)
  const occupancy = await invoke(other.accountId, "search_collection", {
    query: {
      appId: "library",
      collectionId: "books",
      occupancy: { collectionId: "loans", field: "book" },
    },
  })
  expect(occupancy).toMatchObject({ records: [{ occupied: results[0]!.status === "rejected" }] })
  expect(JSON.stringify(occupancy)).not.toContain(winner.employeeId)
}, 30000)

test("全体の運用ログは同時に呼ぶ二つのMCPの成否と内部APIを区別し、集計障害で処理を止めない", async () => {
  const { env, issueFor, invokeToken, member } = await setup()
  const direct = await issueFor(member.accountId)
  const connector = await issueFor(member.accountId, origin + "/connector")
  const logs: string[] = []
  const metrics: unknown[] = []
  env.OPERATION_LOGS = "1"
  env.OPERATION_METRICS = {
    writeDataPoint(point) {
      metrics.push(point)
    },
  }
  const log = vi.spyOn(console, "log").mockImplementation((value) => logs.push(String(value)))
  const query = {
    appId: "library",
    collectionId: "books",
    filters: [{ field: "title", operator: "contains", value: "sensitive-input" }],
  }
  try {
    await Promise.all([
      invokeToken(direct, "search_collection", { query }),
      expectRejected(
        invokeToken(
          connector,
          "inspect_collection",
          {
            query: {
              view: "history",
              appId: "library",
              collectionId: "books",
              recordId: "sensitive-record",
            },
          },
          "/connector",
        ),
        "403",
      ),
    ])
    const events = logs.map((line) => JSON.parse(line))
    for (const [channel, tool, status] of [
      ["mcp", "search_collection", 200],
      ["connector", "inspect_collection", 403],
    ] as const) {
      const operation = events.find((e) => e.event === "app_operation" && e.channel === channel)
      const call = events.find((e) => e.event === "mcp_tool" && e.channel === channel)
      expect(operation.status).toBe(status)
      expect(call.tool).toBe(tool)
      expect(call.call_id).toBe(operation.call_id)
      expect(call.outcome).toBe(status === 200 ? "succeeded" : "failed")
    }
    expect(new Set(events.filter((e) => e.event === "mcp_tool").map((e) => e.call_id)).size).toBe(2)
    expect(metrics).toHaveLength(5)
    env.OPERATION_METRICS = {
      writeDataPoint() {
        throw new Error("sensitive-error")
      },
    }
    expect(await invokeToken(direct, "search_collection", { query })).toMatchObject({ records: [] })
  } finally {
    log.mockRestore()
  }
  const serialized = JSON.stringify({ logs, metrics })
  for (const secret of ["sensitive-", direct, connector, member.accountId]) {
    expect(serialized).not.toContain(secret)
  }
}, 30000)

test("取引先と商品の拡張を標準項目で絞り、未登録行を含めて追加項目順に取得する", async () => {
  const { DB, env, admin, member, invoke, change } = await setup()
  env.ENABLED_OPT_IN_APPS = "collection,counterparty,organization,offering"
  for (const [key, ledger] of [
    ["customer", "counterparty"],
    ["offering", "offering"],
  ]) {
    const appId = "ext:" + key
    const collectionId = "fields"
    const query = { appId, collectionId }
    const search = (options: object = {}, account = admin.accountId) =>
      invoke(account, "search_collection", { query: { ...query, ...options } })
    await change("draft", {
      appId,
      action: "draft",
      expectedVersion: 0,
      definition: {
        id: appId,
        label: "追加",
        collections: [
          {
            id: collectionId,
            label: "項目",
            access: "members",
            fields: [
              { id: "rank", label: "順位", kind: "number", required: false, visibility: "members" },
            ],
          },
        ],
      },
    })
    await change("publish", { appId, action: "publish", version: 1, expectedPublishedVersion: 0 })
    const recordId = crypto.randomUUID()
    const create = { ...query, version: 1, recordId, action: "create", values: { rank: 2 } }
    await expectRejected(change("missing", create))
    for (const id of [recordId, crypto.randomUUID()]) {
      const record = {
        id,
        name: "Sample",
        expected_revision: 0,
        reason: "test",
        status: "active",
        ...(key === "offering" ? { type: "product", code: id } : {}),
      }
      await invoke(admin.accountId, ledger + "_save", {
        record:
          key === "offering" ? record : await withOrganizationSubject(DB, admin.accountId, record),
        idempotency_key: crypto.randomUUID(),
      })
    }
    await change("add", create)
    expect(await change("add", create)).toMatchObject({ replayed: true })
    await expectRejected(change("duplicate", create))
    await expectRejected(
      change("void", { ...query, recordId, action: "void", version: 1, revision: 1 }),
    )
    env.ENABLED_OPT_IN_APPS = "collection"
    await expectRejected(search())
    env.ENABLED_OPT_IN_APPS = "collection,counterparty,organization,offering"
    await expectRejected(search({}, member.accountId))
    expect(
      await search({
        standard: { name: "sample", status: "active" },
        sort: { field: "rank", direction: "asc" },
      }),
    ).toMatchObject({
      records: [
        { recordId, standard: { name: "Sample", revision: 1 }, values: { rank: 2 } },
        { revision: 0, values: {} },
      ],
    })
    expect(await search({ standard: { name: "other" } })).toMatchObject({ records: [] })
    expect(await search({ filters: [{ field: "rank", operator: "eq", value: 2 }] })).toMatchObject({
      records: [{ recordId }],
    })
    const correction = { ...create, action: "correct", revision: 1, values: { rank: null } }
    await change("clear", correction)
    await expectRejected(change("stale", correction))
    expect(
      await search({
        filters: [{ field: "rank", operator: "cleared" }],
        standard: { orderByName: "asc" },
      }),
    ).toMatchObject({ records: [{ recordId, revision: 2 }] })
  }
})

test("日々の確認はMCPの本人の資格を毎回使い、権限のない作業をゼロ件と答えない", async () => {
  const { DB, member, role, invoke } = await setup()
  const today = () => invoke(member.accountId, "get_my_workday", {})
  const limited = await today()
  expect(limited).toMatchObject({
    applications: { status: "checked", total: 0, items: [] },
    work: { status: "not_permitted" },
    notifications: { status: "checked", unread_count: 0 },
  })
  await DB.prepare(
    "INSERT INTO system_iam_role_permissions(role_id,permission_key) VALUES (?,'system:work:read')",
  )
    .bind(role)
    .run()
  expect(await today()).toMatchObject({ work: { status: "checked", items: [], next: null } })
  await DB.prepare(
    "DELETE FROM system_iam_role_permissions WHERE role_id=? AND permission_key='system:work:read'",
  )
    .bind(role)
    .run()
  expect(await today()).toEqual(limited)
})
