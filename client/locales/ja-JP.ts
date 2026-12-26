import type { PartialLocaleResource } from '@nocobase/i18n';

import type enUS from './en-US.js';
import systemJaJP from './system/ja-JP.js';

// Copy the application has not written in Japanese may be left out: the browser shows it in the default language, then
// in English. A key `./en-US.ts` does not have is still an error.
const jaJP: PartialLocaleResource<typeof enUS> = {
  // The template's own copy; see `./en-US.ts`.
  ...systemJaJP,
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
