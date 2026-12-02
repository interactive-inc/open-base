import type {
  SystemClockContext,
  SystemDatabase,
  SystemDatabaseContext,
} from "@system/configuration/system-context"
import { systemAuthenticationAttempts } from "@system/infrastructure/schema/system-core"
import { LoginRateLimitKeyValue } from "@system/domain/values/auth/login-rate-limit-key.value"
import { AuthenticationAttemptIpValue } from "@system/domain/values/auth/authentication-attempt-ip.value"
import { hashAuthenticationAttemptKey } from "@system/lib/auth/hash-authentication-attempt-key"
import { and, asc, count, eq, gt, inArray, isNull, lte } from "drizzle-orm"

/**
 * ログイン総当たり防止のレートリミット。
 *
 * 失敗した認証試行を D1 の system_authentication_attempts に 1 行 1 件で記録し、窓 (15 分) 内の行数が上限以上なら
 * 拒否する分散カウンタ。全 isolate が同じテーブルを見るため、旧実装 (module-scope in-memory Map) で
 * 攻撃面が isolate 数だけ倍増していた問題を解消する。
 *
 * このファイルは 2 系統の API を持つ。
 *
 * 1. 単一キーの素朴な API (isLoginRateLimited / recordLoginAttempt / resetLoginAttempts)。
 *    keyはLoginRateLimitKeyValueが生成し、forgot-password (パスワードリセット要求) と
 *    internal-verify (外部認証の委譲検証) が使う。呼び出し側が「認証前に上限判定 →
 *    失敗した試行だけ記録 → 成功したらリセット」の順で呼ぶ、check-then-act の構成。
 *
 * 2. ログイン (login.ts) 専用の原子的ゲート (recordAndCheckLoginAttempt /
 *    resetLoginAttemptsForIdentifier)。単一の IP|識別子 bucket だけだと、IP を変えれば同一アカウントへの
 *    試行がリセットされ、識別子を変えれば同一 IP からの password spray が別 bucket に逃げられた。
 *    さらに check と increment が別クエリだと、並列リクエストが同時に上限未満判定を通過できる
 *    TOCTOU が残っていた。pair (IP+識別子) / account (識別子単独) / ip (IP単独) の
 *    3 バケットを、check の前に自分の試行行を insert してから 1 回の db.batch で count する
 *    insert-then-count に変えることで両方を解消する。
 *
 * 窓は「直近 WINDOW_MS の行数」で判定する sliding window。照合前に拒否する行は削除し、
 * その拒否だけで窓を延長しない。識別子単独の超過で照合へ進んだ行は残し、接続元の制限に数える。
 *
 * 保持期間 (RETENTION_MS) を過ぎた行は、試行を記録するたびに試行の時刻の索引で古い順に
 * EXPIRED_SWEEP_LIMIT 件まで消す。識別子も接続元も毎回変える試行は、同じキーや接続元の掃除では
 * 消えないため。1 回に消す件数を絞り、ログインの応答を遅くしない。消し切れなかった分は毎日の定期処理
 * (pruneExpired) がまとめて消す。この回収は制限の判定とは別の往復で行い、失敗しても判定を変えない。
 *
 * ログインゲートは表に記録できない入力を DB 操作前に拒否し、DB 障害だけを fail-open にする。
 * 入力の識別子は既存の2048文字までとし、用途を含むキーを固定長にハッシュして保存する。
 * 接続元は正規化前に255文字以内かを検査し、IPv6は同じ/64、IPv4埋め込みは元のIPv4へまとめる。
 * SQLite の length() は最初の NUL までしか数えないので、NUL を含む値も CHECK に入らないものとして拒否する。
 * record 系の best-effort な監査書き込み (record-auth-audit-log.ts) と同じく、
 * DB 障害によるレートリミットの読み書き失敗でログイン処理自体を巻き戻さない。
 * 正の認証は verifyPassword 側で行われる。D1 が実際に落ちていれば
 * ログインの identity 参照も同じ DB で失敗するため、fail-open が認証バイパスを生むことはない。
 * ここでの throw 禁止 (T | Error でなく boolean/void を返す) はこの best-effort 方針に合わせたもの。
 */

const WINDOW_MS = 15 * 60 * 1000
/**
 * この表で数える最長の窓 (同じ表を使うパスワード再設定の要求の 1 時間) より長く残す。
 * 端末ごとの時計のずれで、窓の中の行を先に消さないよう 10 分の余裕を足す。
 */
const RETENTION_MS = 70 * 60 * 1000
/** 1 回の試行で消す期限切れの行の上限。記録する 1 行より十分多く、古い行が溜まっても追い付ける。 */
const EXPIRED_SWEEP_LIMIT = 50
const MAX_ATTEMPTS = 10

type Db = SystemDatabase
type Context = SystemDatabaseContext & SystemClockContext

export class LoginRateLimitAdapter {
  constructor(private readonly c: Context) {}

  /** 保持期間を過ぎた記録を定期処理でまとめて削除する。試行の時刻の索引で探し、表全体を読まない。 */
  async pruneExpired(): Promise<number | Error> {
    try {
      const deletion = await this.c.var.database
        .delete(systemAuthenticationAttempts)
        .where(
          lte(
            systemAuthenticationAttempts.attemptedAt,
            new Date(this.c.var.now().getTime() - RETENTION_MS),
          ),
        )
      return deletion.meta.changes
    } catch (cause) {
      return cause instanceof Error ? cause : new Error("authentication_attempt_cleanup_failed")
    }
  }

  static loginKey(ip: string | null, identifier: string): string {
    return LoginRateLimitKeyValue.login(ip, identifier).toString()
  }

  static internalVerifyKey(ip: string | null, userId: string): string {
    return LoginRateLimitKeyValue.internalVerify(ip, userId).toString()
  }

  isLimited(props: Readonly<{ key: string; now?: number }>): Promise<boolean> {
    return isLoginRateLimited(
      this.c.var.database,
      props.key,
      props.now ?? this.c.var.now().getTime(),
    )
  }

  record(props: Readonly<{ key: string; now?: number }>): Promise<void> {
    return recordLoginAttempt(
      this.c.var.database,
      props.key,
      props.now ?? this.c.var.now().getTime(),
    )
  }

  reset(props: Readonly<{ key: string }>): Promise<void> {
    return resetLoginAttempts(this.c.var.database, props.key)
  }

  async recordAndCheck(
    props: Readonly<{
      identifier: string
      ip: string | null
      now?: number
      purpose?: "password" | "machine" | "passkey"
      allowAccountLimitVerification?: boolean
    }>,
  ): Promise<LoginRateLimitGateResult> {
    if (!isRecordableAttemptText(props.identifier, 2048)) {
      return { limited: true }
    }
    const identifier = await this.createAttemptKey(props)
    if (identifier === null) return { limited: true }

    return recordAndCheckLoginAttempt(this.c.var.database, {
      identifier,
      ip: props.ip,
      now: props.now ?? this.c.var.now().getTime(),
      allowAccountLimitVerification:
        props.allowAccountLimitVerification === true &&
        (props.purpose ?? "password") === "password",
    })
  }

  async resetForIdentifier(
    props: Readonly<{ identifier: string; purpose?: "password" | "machine" | "passkey" }>,
  ): Promise<void> {
    const identifier = await this.createAttemptKey(props)
    if (identifier === null) return

    return resetLoginAttemptsForIdentifier(this.c.var.database, identifier)
  }

  private async createAttemptKey(
    props: Readonly<{ identifier: string; purpose?: "password" | "machine" | "passkey" }>,
  ): Promise<string | null> {
    try {
      return await hashAuthenticationAttemptKey(props.identifier, props.purpose)
    } catch (cause) {
      console.error("authentication attempt key generation failed", cause)
      return null
    }
  }

  recordAndCheckPasswordReauthentication(
    props: Readonly<{ accountId: string; now?: number }>,
  ): Promise<LoginRateLimitGateResult> {
    return recordAndCheckPasswordReauthenticationAttempt(
      this.c.var.database,
      LoginRateLimitKeyValue.passwordReauthentication(props.accountId).toString(),
      props.now ?? this.c.var.now().getTime(),
    )
  }

  resetPasswordReauthentication(props: Readonly<{ accountId: string }>): Promise<void> {
    return resetPasswordReauthenticationAttempts(
      this.c.var.database,
      LoginRateLimitKeyValue.passwordReauthentication(props.accountId).toString(),
    )
  }

  /** 二段階目のコードの試行を Account 単位で数える。数え方は再認証と同じで、名前空間だけを分ける。 */
  recordAndCheckSecondFactor(
    props: Readonly<{ accountId: string; now?: number }>,
  ): Promise<LoginRateLimitGateResult> {
    return recordAndCheckPasswordReauthenticationAttempt(
      this.c.var.database,
      LoginRateLimitKeyValue.secondFactor(props.accountId).toString(),
      props.now ?? this.c.var.now().getTime(),
    )
  }

  resetSecondFactor(props: Readonly<{ accountId: string }>): Promise<void> {
    return resetPasswordReauthenticationAttempts(
      this.c.var.database,
      LoginRateLimitKeyValue.secondFactor(props.accountId).toString(),
    )
  }
}

/**
 * 保持期間を過ぎた行を、どのキー・接続元のものかを問わず古い順に EXPIRED_SWEEP_LIMIT 件まで消す。
 * 試行の時刻の索引だけで探せる形にし、D1 の 1 回の問い合わせで読む行を件数の上限までに抑える。
 */
function sweepExpiredAttempts(db: Db, now: number) {
  const expired = db
    .select({ id: systemAuthenticationAttempts.id })
    .from(systemAuthenticationAttempts)
    .where(lte(systemAuthenticationAttempts.attemptedAt, new Date(now - RETENTION_MS)))
    .orderBy(asc(systemAuthenticationAttempts.attemptedAt))
    .limit(EXPIRED_SWEEP_LIMIT)

  return db
    .delete(systemAuthenticationAttempts)
    .where(inArray(systemAuthenticationAttempts.id, expired))
}

/**
 * 制限の判定とは別の往復で回収する。D1 の batch は 1 つのトランザクションなので、同じ batch に入れると
 * 回収の文だけの失敗で記録と数える処理まで取り消され、ゲートが制限なしで通す側に倒れる。
 * 回収の失敗は記録するだけにし、判定と戻り値に影響させない。best-effort。
 */
async function sweepExpiredAttemptsBestEffort(db: Db, now: number): Promise<void> {
  try {
    await sweepExpiredAttempts(db, now)
  } catch (error) {
    console.error("authentication attempt sweep failed", error)
  }
}

function toIpPart(ip: string | null): string {
  return new AuthenticationAttemptIpValue(ip).toString()
}

/** 試行の表の CHECK (1 文字以上 maxLength 文字以下) に入る値か。NUL を含む値は SQLite の length() で短く数えられる。 */
function isRecordableAttemptText(value: string, maxLength: number): boolean {
  return value.length >= 1 && value.length <= maxLength && !value.includes("\u0000")
}

/**
 * ---------------------------------------------------------------------------
 * 単一キーの素朴な API (forgot-password / internal-verify 用)
 * ---------------------------------------------------------------------------
 */

/**
 * 認証を試みる前の上限判定。窓内の失敗数が上限に達していれば true (=拒否) を返す。
 * 副作用を持たない参照専用で、行の生成・削除はしない (掃除は recordLoginAttempt 側)。
 * DB エラー時は fail-open で false を返す。
 */
async function isLoginRateLimited(db: Db, key: string, now: number = Date.now()): Promise<boolean> {
  try {
    const rows = await db
      .select({ total: count() })
      .from(systemAuthenticationAttempts)
      .where(
        and(
          eq(systemAuthenticationAttempts.identifier, key),
          gt(systemAuthenticationAttempts.attemptedAt, new Date(now - WINDOW_MS)),
        ),
      )

    const total = rows[0]?.total ?? 0

    return total >= MAX_ATTEMPTS
  } catch (error) {
    console.error("login rate limit check failed", error)

    return false
  }
}

/**
 * 失敗した試行 1 回分を記録する。ログインでは失敗した試行だけ、パスワードリセット要求では
 * 毎リクエストを 1 回分として呼ぶ (数える対象の判断は呼び出し側の責務)。記録に続けて同 identifier の
 * 窓外の古い行と、ほかのキーの保持期間を過ぎた行を件数を絞って削除する。best-effort。
 */
async function recordLoginAttempt(db: Db, key: string, now: number = Date.now()): Promise<void> {
  try {
    await db.insert(systemAuthenticationAttempts).values({
      id: crypto.randomUUID(),
      identifier: key,
      attemptedAt: new Date(now),
    })

    await db
      .delete(systemAuthenticationAttempts)
      .where(
        and(
          eq(systemAuthenticationAttempts.identifier, key),
          lte(systemAuthenticationAttempts.attemptedAt, new Date(now - WINDOW_MS)),
        ),
      )

    await sweepExpiredAttempts(db, now)
  } catch (error) {
    console.error("login rate limit record failed", error)
  }
}

/**
 * 認証成功時に該当キーの試行行をすべて削除する。成功を境に窓をリセットすることで、直前に失敗が
 * 続いていても正規ログイン後の再試行がすぐ上限に当たらないようにする。best-effort。
 */
async function resetLoginAttempts(db: Db, key: string): Promise<void> {
  try {
    await db
      .delete(systemAuthenticationAttempts)
      .where(eq(systemAuthenticationAttempts.identifier, key))
  } catch (error) {
    console.error("login rate limit reset failed", error)
  }
}

/**
 * IP とログイン識別子 (メール or 社員番号) を組み合わせたキー。IP のみだと NAT 配下の正常ユーザを
 * 巻き込み、識別子のみだと単一アカウントを狙う攻撃者が同 IP から複数識別子を試して既存ユーザ列挙
 * できてしまうので、両方を結合する。
 *
 * 正規化は呼び出し側の責務。メールは normalizeEmail (trim + 小文字化)、社員番号は trim のみ
 * (英字入り社員番号の大文字を保つ) 済みの識別子を渡す。ここで一律に小文字化すると社員番号の
 * 大小を潰し Emp-A01 と emp-a01 が同一バケットに落ちるため、builder では小文字化しない
 * (internal verify key と同じく正規化済み前提)。
 */
/**
 * ---------------------------------------------------------------------------
 * ログイン専用の原子的ゲート
 * ---------------------------------------------------------------------------
 */

/**
 * account (識別子単独、IP を跨いで効く) の上限。パスワードの照合に進む要求では不一致の結果を
 * 上限超過として拒否し、正しい資格は他人の失敗だけで止めない。それ以外の用途は照合前に拒否する。
 */
const MAX_ATTEMPTS_PER_ACCOUNT = MAX_ATTEMPTS * 2

/**
 * ip (IP単独、識別子を跨いで効く) の上限。単一 IP からの password spray (識別子を変えながらの
 * 総当たり) を頭打ちにする一方、施設の NAT 共有で複数職員が同一 IP から失敗し得るため大きく緩める。
 */
const MAX_ATTEMPTS_PER_IP = 50

export type LoginRateLimitGateResult = Readonly<{
  limited: boolean
  /** この場合も必ずパスワードを照合し、不一致なら上限超過として拒否する。 */
  accountLimited?: boolean
}>

/**
 * ログイン専用の原子的レートリミットゲート。
 *
 * verifyPassword を呼ぶ前に必ず呼ぶ。まず試行行を 1 行 insert し、同じ db.batch 往復内で
 * pair (identifier+ip) / account (identifier 単独) / ip (ip 単独) の 3 バケットを、自分の行を
 * 含めて count する。D1 は 1 つの D1 database につき単一の SQLite 接続を直列実行するため、
 * db.batch でまとめた insert→count は 1 つの実行単位として他リクエストの書込と割り込まない。
 * 「上限確認 → (別リクエストの insert が割り込む) → 記録」の TOCTOU はこれで消える。
 *
 * いずれかのバケットが閾値を超えていれば、自分の行だけを削除して limited:true を返す
 * (呼び出し側は verifyPassword を呼ばない。高コストな PBKDF2 を上限到達後に走らせないためであり、
 * 429 が続いても行が残らないので窓も延びない)。閾値未満なら行を残したまま limited:false を返す。
 *
 * 呼び出し側 (login.ts) の後続の扱い:
 * - 認証失敗 → 何もしない (この行がそのまま失敗 1 回として残る)。
 * - 認証成功 → resetLoginAttemptsForIdentifier で該当 identifier の行を全削除する
 *   (この行も含めて消える。account/pair 双方がリセットされ、ip 単独バケットだけ残る)。
 *
 * 閾値の根拠:
 * - pair (IP+識別子) 10回/15分: 従来値を維持。
 * - account (識別子単独) 20回/15分: 明示したパスワード要求は照合後の拒否へ回し、それ以外は先に拒否。
 * - ip (IP単独) 50回/15分: 単一 IP からの password spray の上限。NAT 共有拠点の正常利用を
 *   巻き込まないよう pair より大きく緩める。
 *
 * 解除は窓 (15分) 経過による自動回復のみ。手動で解除したい場合は system_authentication_attempts の該当行を
 * 直接 DELETE する (専用の管理 API は用意しない)。
 *
 * DB エラー時は fail-open で limited:false を返す (他の関数と同じ best-effort 方針)。
 */
async function recordAndCheckLoginAttempt(
  db: Db,
  attempt: Readonly<{
    identifier: string
    ip: string | null
    now: number
    allowAccountLimitVerification: boolean
  }>,
): Promise<LoginRateLimitGateResult> {
  const identifier = attempt.identifier
  const ip = attempt.ip
  const now = attempt.now
  const rawIpPart = ip !== null && ip.length > 0 ? ip : "anonymous"
  if (!isRecordableAttemptText(identifier, 2048) || !isRecordableAttemptText(rawIpPart, 255)) {
    return { limited: true }
  }
  const ipPart = toIpPart(ip)
  const id = crypto.randomUUID()
  const attemptedAt = new Date(now)
  const windowStart = new Date(now - WINDOW_MS)

  try {
    const insert = db
      .insert(systemAuthenticationAttempts)
      .values({ id, identifier, ip: ipPart, attemptedAt })
    const pairCount = db
      .select({ total: count() })
      .from(systemAuthenticationAttempts)
      .where(
        and(
          eq(systemAuthenticationAttempts.identifier, identifier),
          eq(systemAuthenticationAttempts.ip, ipPart),
          gt(systemAuthenticationAttempts.attemptedAt, windowStart),
        ),
      )
    const accountCount = db
      .select({ total: count() })
      .from(systemAuthenticationAttempts)
      .where(
        and(
          eq(systemAuthenticationAttempts.identifier, identifier),
          gt(systemAuthenticationAttempts.attemptedAt, windowStart),
        ),
      )
    const ipCount = db
      .select({ total: count() })
      .from(systemAuthenticationAttempts)
      .where(
        and(
          eq(systemAuthenticationAttempts.ip, ipPart),
          gt(systemAuthenticationAttempts.attemptedAt, windowStart),
        ),
      )
    /** 同じ接続元の期限切れの行は件数を絞らずに消す。識別子も接続元も変える試行の行は sweep が消す。 */
    const cleanup = db
      .delete(systemAuthenticationAttempts)
      .where(
        and(
          eq(systemAuthenticationAttempts.ip, ipPart),
          lte(systemAuthenticationAttempts.attemptedAt, new Date(now - RETENTION_MS)),
        ),
      )

    const [, pairRows, accountRows, ipRows] = await db.batch([
      insert,
      pairCount,
      accountCount,
      ipCount,
      cleanup,
    ])

    const pairTotal = pairRows[0]?.total ?? 0
    const accountTotal = accountRows[0]?.total ?? 0
    const ipTotal = ipRows[0]?.total ?? 0

    const networkLimited = pairTotal > MAX_ATTEMPTS || ipTotal > MAX_ATTEMPTS_PER_IP
    const accountLimited = accountTotal > MAX_ATTEMPTS_PER_ACCOUNT
    const limited = networkLimited || (accountLimited && !attempt.allowAccountLimitVerification)

    if (limited) {
      await db.delete(systemAuthenticationAttempts).where(eq(systemAuthenticationAttempts.id, id))
    }
    // 拒否した試行の仮の行を消してから掃除する。掃除を待つ間に、その行がほかの試行の数に入らないようにする。
    await sweepExpiredAttemptsBestEffort(db, now)

    if (!limited && accountLimited) {
      // 照合へ進む試行も残し、接続元と組の上限を洗い流さない。
      return { limited: false, accountLimited: true }
    }

    return { limited }
  } catch (error) {
    console.error("login rate limit gate failed", error)

    return { limited: false }
  }
}

/**
 * 認証成功時に該当 identifier の試行行をすべて削除する。
 *
 * pair (identifier+ip) は identifier=X の部分集合なので、この 1 クエリで account・pair の
 * 両方がリセットされる。ip 単独バケットは削除条件に identifier を含まないため対象外のまま残り、
 * 攻撃者が手持ちの正規資格情報でログインして spray カウンタを洗い流す抜け道を防ぐ
 * (他の識別子が同じ IP から残した失敗行はそのまま残る)。
 */
async function resetLoginAttemptsForIdentifier(db: Db, identifier: string): Promise<void> {
  try {
    await db
      .delete(systemAuthenticationAttempts)
      .where(eq(systemAuthenticationAttempts.identifier, identifier))
  } catch (error) {
    console.error("login rate limit reset failed", error)
  }
}

/**
 * ---------------------------------------------------------------------------
 * パスワード再入力 (再認証・パスワード変更) の原子的ゲート
 * ---------------------------------------------------------------------------
 */

/**
 * 認証済みセッションから自分のパスワードを再入力する操作の、Account 単位の原子的ゲート。
 *
 * パスワードの検証より前に必ず呼ぶ。ログインのゲートと同じく、試行行を 1 行 insert してから同じ
 * db.batch の中で窓内の行数を数える insert-then-count なので、並行した試行でも上限を超えて通らない。
 * 上限を超えたら自分の行だけを削除して limited:true を返し、呼び出し側は検証に進まない
 * (拒否が続いても窓は延びない)。
 *
 * ログインとはカウンタを分ける。キーは passwordReauthentication の名前空間で、ip 列は NULL のまま
 * 入れ、数えるのも ip が NULL の行だけにする。ログインのゲートは ip を必ず埋める (無ければ anonymous)
 * ので、ログインの識別子にこのキーと同じ文字列を送られても、その行はここでは数えない。逆に、
 * ログインの ip バケットは NULL を数えず、account・pair バケットは識別子で数えるので、ここで入れた行は
 * ログインの上限を押し上げない。第三者のログイン失敗で正規の利用者の再入力が締め出されることはない。
 *
 * 呼び出し側は Account が認証済みであることを前提にするため、IP 単位・識別子横断のバケットは持たない。
 * 窓と上限はログインと同じ値 (WINDOW_MS / MAX_ATTEMPTS) を使う。成功したら
 * resetPasswordReauthentication で行を消し、失敗ならこの行をそのまま 1 回分として残す
 * (検証中の障害で失敗した試行も、ログインと同じく 1 回分として残る)。
 * DB エラー時はログインのゲートと同じく fail-open で limited:false を返す。
 */
async function recordAndCheckPasswordReauthenticationAttempt(
  db: Db,
  identifier: string,
  now: number,
): Promise<LoginRateLimitGateResult> {
  const id = crypto.randomUUID()
  const windowStart = new Date(now - WINDOW_MS)

  try {
    const insert = db
      .insert(systemAuthenticationAttempts)
      .values({ id, identifier, ip: null, attemptedAt: new Date(now) })
    const accountCount = db
      .select({ total: count() })
      .from(systemAuthenticationAttempts)
      .where(
        and(
          eq(systemAuthenticationAttempts.identifier, identifier),
          isNull(systemAuthenticationAttempts.ip),
          gt(systemAuthenticationAttempts.attemptedAt, windowStart),
        ),
      )
    const cleanup = db
      .delete(systemAuthenticationAttempts)
      .where(
        and(
          eq(systemAuthenticationAttempts.identifier, identifier),
          lte(systemAuthenticationAttempts.attemptedAt, windowStart),
        ),
      )

    const [, accountRows] = await db.batch([insert, accountCount, cleanup])
    const limited = (accountRows[0]?.total ?? 0) > MAX_ATTEMPTS

    if (limited) {
      await db.delete(systemAuthenticationAttempts).where(eq(systemAuthenticationAttempts.id, id))
    }
    await sweepExpiredAttemptsBestEffort(db, now)

    return { limited }
  } catch (error) {
    console.error("password reauthentication rate limit gate failed", error)

    return { limited: false }
  }
}

/**
 * パスワード再入力に成功したとき、そのキーの行を消す。数えるときと同じく ip が NULL の行だけを対象にし、
 * ログインのゲートが同じ文字列の識別子で入れた行には触れない。best-effort。
 */
async function resetPasswordReauthenticationAttempts(db: Db, identifier: string): Promise<void> {
  try {
    await db
      .delete(systemAuthenticationAttempts)
      .where(
        and(
          eq(systemAuthenticationAttempts.identifier, identifier),
          isNull(systemAuthenticationAttempts.ip),
        ),
      )
  } catch (error) {
    console.error("password reauthentication rate limit reset failed", error)
  }
}
