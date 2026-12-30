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

test('old sign-in guides open the protected authentication settings with the second factor off', async ({
  page,
}) => {
  await login(page, adminUsername!, adminPassword!);
  await expect(page).toHaveURL((url) => [base, `${base}/`].includes(url.href));
  for (const guide of ['two-factor', 'sso', 'passkey']) {
    await page.goto(
      `${base}/settings/authentication/${guide}?from=bookmark#security`,
    );
    await expect(page).toHaveURL(
      `${base}/settings/authentication?from=bookmark#security`,
    );
  }
  await expect(page.getByRole('main')).toContainText(
    /两步验证\s*已关闭|Two-factor authentication\s*Off/iu,
  );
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

function grant(action: string, ...ids: string[]) {
  const user = ids.length ? { type: 'records', ids } : 'allRecords';
  return { action, policy: { type: 'composite', scopes: { user } } };
}

async function grantRole(
  page: Page,
  suffix: string,
  actions: ReturnType<typeof grant>[],
) {
  const key = `password-role-${randomUUID().slice(0, 8)}`;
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
            actions,
          },
        ],
      })
    ).ok(),
  ).toBe(true);
  return role;
}

async function createAccount(page: Page, role: string, name?: string) {
  const username = `password${randomUUID().slice(0, 8)}`;
  const response = await post(page, 'users', {
    username,
    name: name ?? 'Account ' + username,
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

test('the editor exposes reset to read-and-reset roles and hides it from read-only roles', async ({
  browser,
  page,
}) => {
  await login(page, adminUsername!, adminPassword!);
  await expect(page).toHaveURL((url) => [base, `${base}/`].includes(url.href));
  const readerRole = await grantRole(page, 'reader', [grant('view')]);
  const subject = await createAccount(page, readerRole);
  await page.goto(`${base}/settings/roles/${readerRole}/edit`);
  await page
    .getByRole('tab', { name: /^(系统设置|System settings)$/u })
    .click();
  await expect(page.getByText(/^(重置密码|Reset password)$/u)).toBeVisible();
  for (const mayReset of [false, true]) {
    const role = mayReset
      ? await grantRole(page, 'resetter', [
          grant('view'),
          grant('resetPassword'),
        ])
      : readerRole;
    const { username } = await createAccount(page, role);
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

test('one operator sees reset only for the in-scope account in the list and drawer', async ({
  browser,
  page,
}) => {
  await login(page, adminUsername!, adminPassword!);
  await expect(page).toHaveURL((url) => [base, `${base}/`].includes(url.href));
  const allowed = await createAccount(page, 'member', 'Account A');
  const denied = await createAccount(page, 'member', 'Account B');
  const role = await grantRole(page, 'scoped', [
    grant('view', allowed.id, denied.id),
    grant('resetPassword', allowed.id),
  ]);
  const { username } = await createAccount(page, role);
  const operator = await browser.newPage();
  const capture = async (file: string) => {
    if (evidence)
      await operator.screenshot({
        path: `${evidence}/${file}.png`,
        animations: 'disabled',
      });
  };
  try {
    await login(operator, username, initial, '/settings/users');
    await expect(operator).toHaveURL(`${base}/change-password`);
    await changePassword(operator, initial, personalized);
    await expect(operator).toHaveURL(`${base}/settings/users`);

    const resetLabel = /^(重置密码|Reset password)$/u;
    const row = (name: string) =>
      operator.getByRole('row').filter({
        has: operator.getByText(name, { exact: true }),
      });
    const first = row('Account A');
    const second = row('Account B');
    const actions = first.getByRole('button', { name: /Account A/u });
    await expect(actions).toBeVisible();
    await expect(second).toBeVisible();
    // With reset as the only action, the out-of-scope row has no menu or editor link.
    await expect(second.getByRole('button')).toHaveCount(0);
    await expect(second.getByRole('link', { name: 'Account B' })).toHaveCount(
      0,
    );
    await actions.click();
    await expect(
      operator.getByRole('menuitem', { name: resetLabel }),
    ).toBeVisible();
    await capture('list');
    await operator.keyboard.press('Escape');

    await first.getByRole('link', { name: 'Account A' }).click();
    const drawer = operator.getByRole('dialog');
    const name = drawer.getByLabel(/^(姓名|名称|Name)/u);
    const button = drawer.getByRole('button', { name: resetLabel });
    await expect(name).toHaveValue('Account A');
    await expect(button).toBeVisible();
    await capture('drawer-a');

    await operator.goto(`${base}/settings/users/${denied.id}/edit`);
    await expect(name).toHaveValue('Account B');
    await expect(button).toHaveCount(0);
    await capture('drawer-b');
    const response = await post(operator, `users/${denied.id}/resetPassword`, {
      password: reset,
    });
    expect(response.status()).toBe(403);
  } finally {
    await operator.close();
  }
});
