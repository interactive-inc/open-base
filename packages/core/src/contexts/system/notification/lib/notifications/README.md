# 通知の識別子と参照

通知種別、発生元と配送識別子を検証します。通知の保存や配送は扱いません。

notification-reference の `notificationSourceReferenceSchema` を直接利用できます。

検証には `pnpm --dir apps/web exec vitest run system/notification/lib/notifications` を使います。
