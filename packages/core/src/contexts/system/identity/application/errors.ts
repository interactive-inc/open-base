/**
 * application 層のエラー基底。HTTP status と応答 body を持ち、interface が onError で JSON 化する。
 * 製品に依存しない基盤なので system が所有し、全 context がここから継承する。
 */
type ApplicationErrorBody = Readonly<{ error: string; message: string } & Record<string, unknown>>

type ApplicationErrorStatus =
  | 400
  | 401
  | 403
  | 404
  | 409
  | 413
  | 415
  | 422
  | 423
  | 429
  | 500
  | 502
  | 503

type ApplicationErrorOptions = Readonly<{ cause?: unknown }>

export class ApplicationError extends Error {
  readonly layer = "application"
  readonly status: ApplicationErrorStatus
  readonly body: ApplicationErrorBody

  constructor(
    status: ApplicationErrorStatus,
    body: ApplicationErrorBody,
    options: ApplicationErrorOptions = {},
  ) {
    super(body.message, { cause: options.cause })
    this.name = new.target.name
    this.status = status
    this.body = body
  }
}

export class ApplicationBadRequestError extends ApplicationError {
  constructor(input: ApplicationErrorBody, options?: ApplicationErrorOptions) {
    super(400, input, options)
  }
}

class ApplicationInternalError extends ApplicationError {
  constructor(input: ApplicationErrorBody, options?: ApplicationErrorOptions) {
    super(500, input, options)
  }
}

export class PasswordResetRequestApplicationError extends ApplicationInternalError {
  constructor(cause?: unknown) {
    super(
      {
        error: "password_reset_request_failed",
        message: "再設定メールの受付処理に失敗しました。時間をおいてもう一度お試しください。",
      },
      { cause },
    )
  }
}

export class PasswordResetTokenInvalidApplicationError extends ApplicationBadRequestError {
  constructor(cause?: unknown) {
    super(
      {
        error: "reset.token_invalid",
        message: "再設定リンクが正しくありません。もう一度メールを発行してください。",
        item: null,
      },
      { cause },
    )
  }
}

export class PepperSecretMissingApplicationError extends ApplicationInternalError {
  constructor() {
    super({
      error: "pepper_secret_missing",
      message: "パスワード機能の設定に問題があります。管理者にお問い合わせください。",
    })
  }
}

export class SystemAuthPersistenceApplicationError extends ApplicationInternalError {
  constructor(cause?: unknown) {
    super(
      {
        error: "authentication_persistence_failed",
        message: "認証情報を保存できませんでした。時間をおいてもう一度お試しください。",
      },
      { cause },
    )
  }
}
