import { randomUUID } from 'node:crypto';
import { expect, test, type Page } from '@playwright/test';

const base = process.env.APP_URL?.replace(/\/$/u, '');
const adminUsername = process.env.APP_TEST_ADMIN_USERNAME;
const adminPassword = process.env.APP_TEST_ADMIN_PASSWORD;
const evidence = process.env.ACCOUNT_PASSWORD_EVIDENCE_DIR;
test.skip(
  !base || !adminUsername || !adminPassword,
  'Start an isolated app and set APP_URL and APP_TEST_ADMIN credentials.',
);

const origin = base && new URL(base).origin;
const initial = 'first-temporary-password';
const reset = 'reset-temporary-password';
const personalized = 'personalized-password';

async function login(
  page: Page,
  username: string,
  password: string,
  destination = '/',
) {
  await page.goto(`${base}/login?redirect=${encodeURIComponent(destination)}`);
  await page.locator('input[name="identifier"]').fill(username);
  await page.locator('input[name="password"]').fill(password);
  await page.getByRole('button', { name: /^(登录|Sign in)$/u }).click();
}

async function changePassword(page: Page, current: string, password: string) {
  await page.getByLabel(/^(当前密码|Current password)$/u).fill(current);
  await page.getByLabel(/^(新密码|New password)$/u).fill(password);
  await page.getByLabel(/^(确认新密码|Confirm new password)$/u).fill(password);
  await page
    .getByRole('button', { name: /^(修改密码|Change password)$/u })
    .click();
}

async function post(page: Page, path: string, data: unknown) {
  return page.request.post(`${base}/api/${path}`, {
    data,
    headers: {
      origin: origin!,
      'Idempotency-Key': `${Date.now()}.${randomUUID()}`,
    },
  });
}

test('a fresh browser sees a light Chinese sign-in page with registration disabled', async ({
  page,
}) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await page.goto(base + '/register');
  await expect(page).toHaveURL(base + '/login');
  await expect(
    page.getByRole('button', { name: '登录', exact: true }),
  ).toBeVisible();
  await expect(page.getByRole('link', { name: /注册/u })).toHaveCount(0);
  await expect(page.locator('html')).toHaveClass(/\blight\b/u);
});

test('an administrator resets a password and a member changes it before using the app', async ({
  browser,
  page,
}) => {
  const name = `password${randomUUID().slice(0, 8)}`;
  await login(page, adminUsername!, adminPassword!, '/settings/users');
  await expect(page).toHaveURL(`${base}/settings/users`);
  const created = await post(page, 'users', {
    username: name,
    name,
    email: `${name}@example.test`,
    password: initial,
  });
  expect(created.status()).toBe(201);
  const {
    data: { id },
  } = (await created.json()) as { data: { id: string } };

  const member = await browser.newPage({
    viewport: { width: 390, height: 844 },
  });
  try {
    await login(member, name, initial);
    await expect(member).toHaveURL(`${base}/change-password`);
    await expect(
      member.getByRole('heading', { name: /^(修改密码|Change password)$/u }),
    ).toBeVisible();
    await member.goto(`${base}/me/preferences`);
    await expect(member).toHaveURL(`${base}/change-password`);
    await expect(
      member.getByLabel(/^(当前密码|Current password)$/u),
    ).toBeVisible();
    await member.reload();
    await expect(
      member.getByLabel(/^(当前密码|Current password)$/u),
    ).toBeVisible();
    const blocked = await member.request.get(`${base}/api/healthz`);
    expect(blocked.status()).toBe(403);
    expect(await blocked.json()).toMatchObject({
      error: { reason: 'PASSWORD_CHANGE_REQUIRED' },
    });
    await member
      .getByRole('button', { name: /^(退出登录|Sign out)$/u })
      .click();
    await expect(member).toHaveURL(`${base}/login`);

    await login(member, name, initial);
    await expect(member).toHaveURL(`${base}/change-password`);
    await changePassword(member, initial, 'short');
    await expect(member.locator('input[name="newPassword"]')).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    await expect(
      member.getByRole('alert').filter({ hasText: /8[～–]128/u }),
    ).toBeVisible();
    if (evidence)
      await member.screenshot({ path: `${evidence}/first-login-password.png` });
    await changePassword(member, initial, personalized);
    await expect(member).toHaveURL((url) =>
      [base, `${base}/`].includes(url.href),
    );
    expect((await member.request.get(`${base}/api/healthz`)).ok()).toBe(true);

    await page.goto(`${base}/settings/users/${id}/edit`);
    await page
      .getByRole('button', { name: /^(重置密码|Reset password)$/u })
      .click();
    await expect(
      page.getByLabel(/^(临时密码|Temporary password)$/u),
    ).toBeVisible();
    const temporary = page.getByLabel(/^(临时密码|Temporary password)$/u);
    await temporary.fill('x'.repeat(129));
    await temporary.press('Enter');
    await expect(temporary).toHaveAttribute('aria-invalid', 'true');
    await expect(
      page.getByRole('alert').filter({ hasText: /8[～–]128/u }),
    ).toBeVisible();
    if (evidence)
      await page.screenshot({ path: `${evidence}/admin-reset-password.png` });
    await page.getByLabel(/^(临时密码|Temporary password)$/u).fill(reset);
    await page
      .getByRole('button', { name: /^(重置密码|Reset password)$/u })
      .click();
    await expect(
      page.getByLabel(/^(临时密码|Temporary password)$/u),
    ).toBeHidden();
    expect(
      await (await member.request.get(`${base}/api/auth/get-session`)).json(),
    ).toBeNull();

    await login(member, name, reset, '/me/preferences');
    await expect(member).toHaveURL(`${base}/change-password`);
    await changePassword(member, reset, personalized);
    await expect(member).toHaveURL(`${base}/me/preferences`);
  } finally {
    await member.close();
  }
});

test('the editor exposes reset to read-and-reset roles and hides it from read-only roles', async ({
  browser,
  page,
}) => {
  const key = `password-role-${randomUUID().slice(0, 8)}`;
  await login(page, adminUsername!, adminPassword!);
  await expect(page).toHaveURL((url) => [base, `${base}/`].includes(url.href));
  async function grantRole(suffix: string, actions: string[]) {
    const role = `${key}-${suffix}`;
    expect(
      (
        await post(page, 'authorization/permissionSets', {
          key: role,
          grants: [
            {
              resource: { type: 'page', id: 'settings.users' },
              actions: [{ action: 'access' }],
            },
            {
              resource: { type: 'resource', id: 'users' },
              actions: actions.map((action) => ({
                action,
                policy: { type: 'composite', scopes: { user: 'allRecords' } },
              })),
            },
          ],
        })
      ).ok(),
    ).toBe(true);
    return role;
  }
  async function createAccount(role: string) {
    const username = `password${randomUUID().slice(0, 8)}`;
    const response = await post(page, 'users', {
      username,
      name: 'Account ' + username,
      email: `${username}@example.test`,
      password: initial,
      roleScopes: { app: [role] },
    });
    expect(response.status()).toBe(201);
    const {
      data: { id },
    } = (await response.json()) as { data: { id: string } };
    return { id, username };
  }
  const readerRole = await grantRole('reader', ['view']);
  const subject = await createAccount(readerRole);
  await page.goto(`${base}/settings/roles/${readerRole}/edit`);
  await page
    .getByRole('tab', { name: /^(系统设置|System settings)$/u })
    .click();
  await expect(page.getByText(/^(重置密码|Reset password)$/u)).toBeVisible();
  for (const mayReset of [false, true]) {
    const role = mayReset
      ? await grantRole('resetter', ['view', 'resetPassword'])
      : readerRole;
    const { username } = await createAccount(role);
    const operator = await browser.newPage();
    try {
      await login(operator, username, initial, '/settings/users');
      await expect(operator).toHaveURL(`${base}/change-password`);
      await changePassword(operator, initial, personalized);
      await expect(operator).toHaveURL(`${base}/settings/users`);
      const link = operator.getByRole('link', {
        name: 'Account ' + subject.username,
      });
      if (mayReset) {
        await link.click();
      } else {
        await expect(
          operator.getByText('Account ' + subject.username, { exact: true }),
        ).toBeVisible();
        await expect(link).toHaveCount(0);
        await operator.goto(`${base}/settings/users/${subject.id}/edit`);
      }
      const drawer = operator.getByRole('dialog');
      await expect(drawer.getByLabel(/^(姓名|名称|Name)/u)).toBeVisible();
      const action = drawer.getByRole('button', {
        name: /^(重置密码|Reset password)$/u,
      });
      if (mayReset) {
        await expect(action).toBeVisible();
      } else {
        await expect(action).toHaveCount(0);
        expect(
          (
            await post(operator, `users/${subject.id}/resetPassword`, {
              password: reset,
            })
          ).status(),
        ).toBe(403);
      }
    } finally {
      await operator.close();
    }
  }
});
