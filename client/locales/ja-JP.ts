import type { PartialLocaleResource } from '@nocobase/i18n';

import type enUS from './en-US.js';
import systemJaJP from './system/ja-JP.js';

// Copy the application has not written in Japanese may be left out: the browser shows it in the default language, then
// in English. A key `./en-US.ts` does not have is still an error.
const jaJP: PartialLocaleResource<typeof enUS> = {
  // The template's own copy; see `./en-US.ts`.
  ...systemJaJP,
  identity: {
    login: '{{domain}} メールでログイン',
    denied:
      'このアプリのアクセス権がありません。管理者にお問い合わせください。',
    title: '会社のメールでログイン',
    enabled: '有効',
    disabled: '無効',
    uri: 'コールバック URL',
    issuer: '発行者',
    prefix: 'Client ID の先頭4文字',
    admission: 'アクセス制限',
    admins: 'システム管理者',
    domain: 'ドメイン全員',
    allowlist: '許可リスト',
    copy: 'URL をコピー',
    copied: 'コピーしました',
    copyError: 'URL を選択して手動でコピーしてください。',
    missing:
      '会社のメールでのログインは無効です。{{variables}} を設定し、以下の URL を Cloud Mail に登録してください。',
    connector: 'アプリセンター',
    connectorVersion: 'コネクターのバージョン',
    lastCall: '最終呼び出し',
    noCalls: '呼び出しなし',
    callResult: '結果',
    secretWarning: '32 バイト以上のコネクターシークレットを設定してください。',
    httpStatus: 'HTTP {{status}}',
    appCenter: 'アプリセンターの利用には会社のメールでのログインが必要です。',
    users: 'ユーザー',
    invitations: 'メール招待',
    manage: 'メール招待の管理',
    hint: '確認済みの会社メールで初めてログインすると、アカウントとロールが付与されます。',
    create: '招待を追加',
    email: '会社のメール',
    note: 'メモ',
    roles: '初期ロール',
    days: '有効日数（空欄は無期限）',
    expiry: '期限',
    never: '無期限',
    status: '状態',
    consumed: '使用済み',
    pending: '未使用',
    expired: '期限切れ',
    revoke: '招待を取り消す',
    confirm: '{{email}} の招待を取り消しますか？',
    warning:
      '既存のユーザーには影響しません。アクセスを取り消すにはユーザーを無効にしてください。',
    cancel: 'キャンセル',
    failed: '操作に失敗しました。確認して再試行してください。',
    invalid: '有効な {{domain}} メールを入力してください。',
    badDays: '1～3650 の整数を入力してください。',
    duplicate: 'このメールはすでに招待されています。',
    actions: '{{email}} の操作',
    search: 'メールまたはメモを検索',
    saved: '招待を追加しました',
    removed: '招待を取り消しました',
  },
  home: {
    welcome: 'ようこそ',
    overview: 'プロジェクトの概要',
    overviewDescription:
      'ここにプロジェクトの主な指標とクイックリンクが表示されます。',
  },
  appUpdate: {
    preview: 'プレビュー · {{commit}}',
    buildVersion: 'ビルドバージョン v{{version}}',
    unavailable: 'システムを更新しています。しばらくお待ちください。',
    available:
      '新しいバージョン v{{version}} が利用可能です。ページは自動的に再読み込みされます。',
    countdown_one:
      'バージョン v{{version}} に更新されました。{{count}} 秒後に再読み込みします。',
    countdown_other:
      'バージョン v{{version}} に更新されました。{{count}} 秒後に再読み込みします。',
    refresh: '今すぐ再読み込み',
  },
  password: {
    changeTitle: 'パスワードの変更',
    required: '続行するには仮パスワードを変更してください。',
    current: '現在のパスワード',
    temporary: '仮パスワード',
    policy:
      '現在のパスワードとは異なる 8～128 文字のパスワードを入力してください。',
    length: '8～128 文字で入力してください。',
    unchanged: '現在のパスワードとは異なるパスワードを入力してください。',
    invalidCurrent: '現在のパスワードが正しくありません。',
    changeFailed: 'パスワードを変更できませんでした。もう一度お試しください。',
    changing: 'パスワードを変更中…',
    cancel: 'キャンセル',
    resetTitle: 'パスワードのリセット',
    resetHint:
      '8～128 文字で入力してください。ユーザーはログアウトされ、次回ログイン時にパスワードの変更が必要になります。',
    resetSuccess: 'パスワードをリセットしました',
    resetFailed:
      'パスワードをリセットできませんでした。権限を確認してもう一度お試しください。',
  },
  overrides: {
    '@nocobase/app-plugin-authentication': {
      errors: {
        PASSWORD_UNCHANGED:
          '現在のパスワードとは異なるパスワードを入力してください。',
      },
    },
  },
};

export default jaJP;
