import type { AppResource } from './en-US.js';
import systemZhCN from './system/zh-CN.js';

const zhCN: AppResource = {
  // The template's own copy; see `./en-US.ts`.
  ...systemZhCN,
  home: {
    welcome: '欢迎使用',
    overview: '项目概览',
    overviewDescription: '这里将展示项目的关键数字和快捷入口。',
  },
  password: {
    changeTitle: '修改密码',
    required: '请先修改临时密码，再继续使用应用。',
    current: '当前密码',
    temporary: '临时密码',
    policy: '请输入 8～128 个字符，并使用与当前密码不同的新密码。',
    unchanged: '新密码不能与当前密码相同。',
    invalidCurrent: '当前密码不正确。',
    changeFailed: '无法修改密码，请重试。',
    changing: '正在修改密码…',
    cancel: '取消',
    resetTitle: '重置密码',
    resetHint:
      '请输入 8～128 个字符。用户将被退出登录，并在下次登录时修改此密码。',
    resetSuccess: '密码已重置',
    resetFailed: '无法重置密码，请确认权限后重试。',
  },
  overrides: {
    '@nocobase/app-plugin-authentication': {
      errors: { PASSWORD_UNCHANGED: '新密码不能与当前密码相同。' },
    },
    '@nocobase/app-plugin-authorization': {
      settings: { resetUserPassword: '重置密码' },
    },
  },
};

export default zhCN;
