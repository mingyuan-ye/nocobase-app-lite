import { expect, test } from '@playwright/test';

// 仅用于本地测试应用。邮箱提供方的授权页由浏览器拦截，不向公司邮箱发送测试请求。
const base = process.env.APP_URL?.replace(/\/$/u, '');
const mode = process.env.IDENTITY_TEST_MODE;
test.skip(
  !base || !mode,
  'Start an isolated app with APP_URL and IDENTITY_TEST_MODE (on, half, off or forced).',
);
test('the login page follows the effective provider and starts SSO once', async ({
  page,
}) => {
  const label = '使用 toy666.me 邮箱登录';
  await page.route('https://mail.toy666.me/**', (route) =>
    route.fulfill({ contentType: 'text/html', body: 'OIDC authorization' }),
  );
  await page.goto(base + '/login');
  await expect(page.locator('[name=identifier]')).toBeVisible();
  const button = page.getByRole('button', { name: label });
  if (mode !== 'on') {
    const providers = await page.request.get(
      base + '/api/authentication/signIn',
    );
    expect(await providers.text()).not.toContain('toy666');
    await expect(button).toHaveCount(0);
    return;
  }
  await expect(button).toBeVisible();
  await page.goto(base + '/login?admission=denied');
  await expect(
    page.getByText('你还没有此应用的权限，请联系管理员'),
  ).toBeVisible();
  await page.goto(base + '/login?sso=1');
  await page.waitForURL('https://mail.toy666.me/**');
  expect(new URL(page.url()).searchParams.get('redirect_uri')).toBe(
    base + '/api/auth/callback/toy666',
  );
});
