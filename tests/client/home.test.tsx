import { renderWithApp } from '@nocobase/app-testing/client';
import { screen } from '@testing-library/react';
import { expect, it } from 'vitest';

import enUS from '../../client/locales/en-US.js';
import jaJP from '../../client/locales/ja-JP.js';
import zhCN from '../../client/locales/zh-CN.js';
import HomePage from '../../client/pages/home/index.js';
import packageMetadata from '../../package.json' with { type: 'json' };

it.each([
  {
    locale: 'zh-CN',
    copy: zhCN,
    title: '项目管理工作台',
    overview: '项目概览',
    description: '这里将展示项目的关键数字和快捷入口。',
  },
  {
    locale: 'en-US',
    copy: enUS,
    title: 'Project Workspace',
    overview: 'Project overview',
    description: 'This is where project metrics and quick links will appear.',
  },
  {
    locale: 'ja-JP',
    copy: jaJP,
    title: 'プロジェクト管理',
    overview: 'プロジェクトの概要',
    description: 'ここにプロジェクトの主な指標とクイックリンクが表示されます。',
  },
])(
  'shows the configured application title and the overview in $locale',
  async ({ locale, copy, title, overview, description }) => {
    await renderWithApp(<HomePage />, {
      config: { app: { title } },
      locale,
      namespace: packageMetadata.name,
      namespaces: { [packageMetadata.name]: copy },
    });

    expect(
      screen.getByRole('heading', { level: 1, name: title }),
    ).toBeVisible();
    expect(
      screen.getByRole('heading', { level: 2, name: overview }),
    ).toBeVisible();
    expect(screen.getByText(description)).toBeVisible();
  },
);

it.each([
  { locale: 'zh-CN', copy: zhCN, heading: '欢迎使用' },
  { locale: 'en-US', copy: enUS, heading: 'Welcome' },
  { locale: 'ja-JP', copy: jaJP, heading: 'ようこそ' },
])(
  'shows a localized heading for the default template title in $locale',
  async ({ locale, copy, heading }) => {
    await renderWithApp(<HomePage />, {
      config: { app: { title: 'NocoBase' } },
      locale,
      namespace: packageMetadata.name,
      namespaces: { [packageMetadata.name]: copy },
    });

    expect(
      screen.getByRole('heading', { level: 1, name: heading }),
    ).toBeVisible();
  },
);
