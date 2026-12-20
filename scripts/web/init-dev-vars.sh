#!/usr/bin/env bash
# ローカル開発用の web/.env を生成する。秘密値は毎回ランダムに作る。
# 公開リポジトリに実際に使える秘密値を置かないため、.env.example は
# 秘密値を空にしてある。api はプレースホルダのままの値を実行時に拒否する。
set -euo pipefail

cd "$(dirname "$0")/../../apps/web"

TARGET=".env"

generate_secret() {
  openssl rand -base64 32 | tr -d '\n'
}

if [ -f "$TARGET" ]; then
  if ! grep -q '^BETTER_AUTH_SECRET=' "$TARGET"; then
    printf '\nBETTER_AUTH_SECRET="%s"\n' "$(generate_secret)" >>"$TARGET"
    echo "$TARGET にセッション署名用の秘密値を追加した。"
  fi
  # 通報の中身と健康の記録の暗号鍵は、用途ごとに別のランダム値にする。
  for name in WHISTLEBLOWING_CONTENT_KEYS HEALTH_RECORD_KEYS; do
    if ! grep -q "^$name=" "$TARGET"; then
      printf "\n%s='{\"1\": \"%s\"}'\n" "$name" "$(generate_secret)" >>"$TARGET"
      echo "$TARGET に $name を追加した。"
    fi
  done
  exit 0
fi

umask 077
cat >"$TARGET" <<EOF
JWT_SECRET="$(generate_secret)"
BETTER_AUTH_SECRET="$(generate_secret)"
PEPPER_SECRET="$(generate_secret)"
AUDIT_HMAC_SECRET="$(generate_secret)"
ATTACHMENT_KEKS='{"1": "$(generate_secret)"}'
WHISTLEBLOWING_CONTENT_KEYS='{"1": "$(generate_secret)"}'
HEALTH_RECORD_KEYS='{"1": "$(generate_secret)"}'
COMPANY_TIME_ZONE="Asia/Tokyo"
IDENTITY_JWKS=
IDENTITY_AUDIENCE="https://app.base.localhost"
API_ORIGIN="https://base.localhost"
BOOTSTRAP_TOKEN="$(generate_secret)"
EOF

chmod 600 "$TARGET"

echo "$TARGET を生成した。署名・暗号鍵と初期化tokenはランダム値。"
