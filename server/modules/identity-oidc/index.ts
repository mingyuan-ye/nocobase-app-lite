import { lockAccess } from './access.js';
import { lockMailbox } from './mailbox.js';
import { callbackDescription, identityInfo } from './status.js';
import { AsyncLocalStorage } from 'node:async_hooks';
import { createHash, randomUUID } from 'node:crypto';
import {
  authenticatorTypesToken,
  authTransactionConnection,
  userAdministrationServiceToken,
  type AuthConfig,
} from '@nocobase/app-plugin-authentication/server';
import { authorizationToken } from '@nocobase/app-plugin-authorization/server';
import { PermissionSetLastAssignmentError } from '@nocobase/authorization';
import type { Application } from '@nocobase/app-server/application';
import { defineHttpMiddleware } from '@nocobase/app-server/router';
import { databaseManagerToken } from '@nocobase/db';
import type { Knex } from 'knex';
import { APIError, createAuthMiddleware } from 'better-auth/api';
import { ServiceProvider } from '@nocobase/service-provider';
import { APP_NS } from '@nocobase/i18n';
import { loggingToken } from '@nocobase/app-server/logging';
import { auditServiceToken, type AuditEvent } from '@nocobase/audit';
import type { AppConfig } from '@nocobase/app-server/config';
import {
  admins,
  identitySchema,
  normalizedEmail,
  parseRoles,
  type IdentitySettings,
} from './settings.js';
import { createRemoteJWKSet, jwtVerify, type JWTPayload } from 'jose';

const providerId = 'toy666';
// Better Auth hooks run inside the request. Never share an app or a verified
// subject between concurrent callbacks (including embedded applications).
const login = new AsyncLocalStorage<{
  app: Application;
  admittedId?: string;
  denied?: boolean;
}>();

export const loginMiddleware = defineHttpMiddleware<Application>({
  name: 'company-login',
  register(router, app) {
    router.use('/auth/*', (context, next) =>
      login.run({ app }, async () => {
        await next();
        if (login.getStore()?.denied && context.res.status === 302) {
          const base = app.config.get<string>('app.publicBasePath') ?? '';
          context.header(
            'Location',
            base.replace(/\/$/u, '') + '/login?admission=denied',
          );
        }
      }),
    );
  },
});

// 只包装本次请求的适配器。Cookie、Bearer、OAuth 令牌操作及实时连接
// 都通过同一会话查询，不能信任会话里缓存的用户快照。
export const guardVerification = createAuthMiddleware(async (ctx) => {
  if (['/link-social', '/unlink-account', '/change-email'].includes(ctx.path))
    throw new APIError('FORBIDDEN');
  const { adapter, internalAdapter } = ctx.context;
  // 设备授权的版本号不在 Better Auth 的 deviceCode 模型里，只能直接读写表。
  async function connection() {
    const tx = await authTransactionConnection();
    if (tx) return tx;
    const scope = login.getStore();
    if (!scope) throw new APIError('FORBIDDEN');
    return scope.app.container.resolve(databaseManagerToken).connection();
  }
  async function verification(userId: string) {
    // 注册等流程可能已持有 SQLite 连接，沿用认证事务读取未提交的用户。
    const tx = await authTransactionConnection();
    return tx
      ? await tx.query
          .selectFrom('user')
          .select(['verificationRevokedAt', 'verificationEpoch'])
          .where('id', '=', userId)
          .executeTakeFirst()
      : await adapter.findOne<{
          verificationRevokedAt: Date | null;
          verificationEpoch: number | null;
        }>({
          model: 'user',
          where: [{ field: 'id', value: userId }],
          select: ['verificationRevokedAt', 'verificationEpoch'],
        });
  }
  // 本次兑换消费的设备授权，签发会话时仍要比对它批准时的版本号。
  let grant: { userId: string; epoch: number | null } | undefined;
  async function check(userId: string, token?: string) {
    const user = await verification(userId);
    if (
      user &&
      user.verificationRevokedAt == null &&
      (!grant ||
        (grant.userId === userId &&
          grant.epoch !== null &&
          Number(user.verificationEpoch ?? 0) === grant.epoch))
    )
      return;
    if (token) await internalAdapter.deleteSession(token);
    throw new APIError('UNAUTHORIZED', {
      code: 'VERIFICATION_REVOKED',
      message: 'Cloud Mail verification required.',
    });
  }
  ctx.context.internalAdapter = {
    ...internalAdapter,
    async findSession(token) {
      const result = await internalAdapter.findSession(token);
      if (result) await check(result.session.userId, token);
      return result;
    },
    async createSession(...args) {
      await check(args[0]);
      const session = await internalAdapter.createSession(...args);
      // 设备码消费与会话落库之间可能已完成失效甚至重新验证，签发前必须再读一次。
      if (session) await check(session.userId, session.token);
      return session;
    },
  };
  if (ctx.path === '/device/approve') {
    ctx.context.adapter = {
      ...adapter,
      async update(request) {
        const update = request.update as { status?: string; userId?: string };
        const id = request.where.find((w) => w.field === 'id')?.value;
        if (
          request.model === 'deviceCode' &&
          update.status === 'approved' &&
          typeof id === 'string' &&
          update.userId
        ) {
          // 先写版本号再改为已批准；期间若邮箱失效，授权已被删除，两步都不生效。
          const epoch = (await verification(update.userId))?.verificationEpoch;
          const { query } = await connection();
          await query
            .updateTable('deviceCode')
            .set({ verificationEpoch: Number(epoch ?? 0) })
            .where('id', '=', id)
            .execute();
        }
        return adapter.update(request);
      },
    };
  }
  if (ctx.path === '/device/token') {
    ctx.context.adapter = {
      ...adapter,
      async consumeOne<T>(request: Parameters<typeof adapter.consumeOne>[0]) {
        if (request.model !== 'deviceCode') return adapter.consumeOne(request);
        const id = request.where.find((w) => w.field === 'id')?.value;
        const { query } = await connection();
        // 批准后版本号不再变化，消费前读取即可。
        const row =
          typeof id === 'string'
            ? await query
                .selectFrom('deviceCode')
                .select('verificationEpoch')
                .where('id', '=', id)
                .executeTakeFirst()
            : undefined;
        const claimed = await adapter.consumeOne<T>(request);
        const userId = (claimed as { userId?: string } | null)?.userId;
        if (!userId) return claimed;
        grant = {
          userId,
          epoch:
            row?.verificationEpoch == null
              ? null
              : Number(row.verificationEpoch),
        };
        const user = await verification(userId);
        // 授权已被消费即删除；失效前批准的授权在重新验证后也永久作废。
        if (
          !user ||
          grant.epoch === null ||
          Number(user.verificationEpoch ?? 0) !== grant.epoch
        )
          throw new APIError('BAD_REQUEST', {
            error: 'invalid_grant',
            error_description: 'Invalid device code',
          });
        return claimed;
      },
    };
  }
});

function invalidPassword() {
  return new APIError('FORBIDDEN', {
    code: 'INVALID_EMAIL_OR_PASSWORD',
    message: 'Invalid email or password',
  });
}

// 停用提供方不删除历史绑定。只检查密码登录，保留普通账号和设备授权的原有流程。
const passwordHooks = {
  session: {
    create: {
      async before(this: void, { userId }, context) {
        if (
          context?.path !== '/sign-in/email' &&
          context?.path !== '/sign-in/username'
        )
          return;
        const bound = await context.context.adapter.findOne({
          model: 'account',
          where: [
            { field: 'userId', value: userId },
            { field: 'providerId', value: providerId },
          ],
          select: ['id'],
        });
        if (bound) throw invalidPassword();
      },
    },
  },
} satisfies AuthConfig['databaseHooks'];

export const loginHooks = {
  session: {
    create: {
      async before(this: void, { userId }, context) {
        const scope = login.getStore();
        if (
          context?.path.startsWith('/callback/') ||
          context?.path === '/sign-in/social'
        ) {
          if (scope?.admittedId !== userId) throw new APIError('FORBIDDEN');
        }
        if (context?.path === '/device/token' || scope?.admittedId === userId)
          return;
        if (!scope) throw new APIError('FORBIDDEN');
        const { query } = scope.app.container
          .resolve(databaseManagerToken)
          .connection();
        const admin = await query
          .selectFrom('authorizationPermissionSetAssignments')
          .select('id')
          .where('subjectType', '=', 'user')
          .where('subjectId', '=', userId)
          .where('permissionSetKey', '=', 'root')
          .executeTakeFirst();
        // A password added by an operator must not bypass Cloud Mail verification.
        if (
          scope.app.config.get('identity.oidc.passwordLogin') !==
            'admin-only' ||
          !admin ||
          (await query
            .selectFrom('account')
            .select('id')
            .where('userId', '=', userId)
            .where('providerId', '=', providerId)
            .executeTakeFirst())
        )
          throw invalidPassword();
      },
    },
  },
} satisfies AuthConfig['databaseHooks'];

export function configureIdentity(
  config: AppConfig,
  application: () => Application,
) {
  const info = identityInfo(config);
  if (!config.get('identity')) return false;
  const hooks =
    config.get<AuthConfig['databaseHooks']>('auth.databaseHooks')?.session;
  const create = hooks?.create;
  const update = hooks?.update;
  const connection = async () =>
    (await authTransactionConnection()) ??
    application().container.resolve(databaseManagerToken).connection();
  const checkSession = info.enabled
    ? loginHooks.session.create.before
    : passwordHooks.session.create.before;
  config.overrideRuntimeValues({
    'identity.oidc.active': info.enabled,
    'identity.oidc.warning': !!info.missing.length || info.appCenterWarning,
    'auth.databaseHooks.session.create.before': async (
      ...args: Parameters<typeof checkSession>
    ) => {
      await checkSession(...args);
      return create?.before?.(...args);
    },
    'auth.databaseHooks.session.create.after': async (
      ...args: Parameters<NonNullable<NonNullable<typeof create>['after']>>
    ) => {
      await create?.after?.(...args);
      // 登录钩子可能乱序完成。用同一条语句处理首次登录和冲突，时间只能往后推进。
      const { userId, createdAt: lastLoginAt } = args[0];
      const db = await connection();
      const client = await db.client<Knex>();
      const later = db.dialect === 'postgres' ? 'greatest' : 'max';
      const time = lastLoginAt.toISOString();
      await client.raw(
        `insert into app_center_logins (user_id, last_login_at, last_active_at) values (?, ?, ?)
         on conflict (user_id) do update set
           last_login_at = excluded.last_login_at,
           last_active_at = ${later}(app_center_logins.last_active_at, excluded.last_active_at)
         where app_center_logins.last_login_at < excluded.last_login_at`,
        [userId, time, time],
      );
    },
    'auth.databaseHooks.session.update.after': async (
      ...args: Parameters<NonNullable<NonNullable<typeof update>['after']>>
    ) => {
      await update?.after?.(...args);
      // 续期只推进活动时间，不能覆盖登录时间或较晚的活动。
      const { userId, updatedAt } = args[0];
      const db = await connection();
      await db.query
        .updateTable('appCenterLogins')
        .set({ lastActiveAt: updatedAt })
        .where('userId', '=', userId)
        .where('lastActiveAt', '<', updatedAt)
        .execute();
    },
  });
  if (!info.enabled) return false;
  const result = identitySchema.safeParse(config.get('identity'));
  if (!result.success)
    throw new Error(
      '公司邮箱登录配置无效，请检查 identity 的域名、准入方式、角色及客户端配置',
    );
  const { oidc, systemAdmins } = result.data;

  admins(systemAdmins, oidc.allowedEmailDomain);
  if (oidc.defaultRoles.some((role) => oidc.adminRoles.includes(role)))
    throw new Error('默认角色与管理员角色不能重复');
  config.overrideRuntimeValues({
    'auth.authenticators.toy666': { type: 'cloud-mail', enabled: true },
    'auth.account.accountLinking': { enabled: false },
    'auth.emailAndPassword.disableSignUp': true,
    'auth.emailAndPassword.enabled': oidc.passwordLogin === 'admin-only',
    ...(oidc.passwordLogin === 'off'
      ? { 'auth.authenticators.username.enabled': false }
      : {}),
    'auth.hooks.before': guardVerification,
    'auth.user.additionalFields.verificationRevokedAt': {
      type: 'date',
      required: false,
      input: false,
      returned: false,
    },
    'auth.user.additionalFields.verificationEpoch': {
      type: 'number',
      required: false,
      defaultValue: 0,
      input: false,
      returned: false,
    },
  });
  return true;
}
async function admit(
  issuer: string,
  claims: JWTPayload,
  oidc: IdentitySettings['oidc'],
) {
  const scope = login.getStore();
  if (!scope || typeof claims.sub !== 'string' || !claims.sub.trim())
    return null;
  const { container } = scope.app;
  const db = container.resolve(databaseManagerToken).connection();
  const sets = container.resolve(authorizationToken).permissionSets;
  const users = container.resolve(userAdministrationServiceToken);
  const accountId = createHash('sha256')
    .update(JSON.stringify([issuer, claims.sub]))
    .digest('hex');
  const address = normalizedEmail(claims.email);
  const eligible =
    claims.email_verified === true &&
    address !== null &&
    address.split('@')[1] === oidc.allowedEmailDomain;
  // user.email is required and unique. A rejected claim belongs only to
  // the issuer/subject binding and must never reserve a mailbox.
  const placeholder = accountId + '@toy666.invalid';
  const userEmail = eligible ? address : placeholder;

  // Persist the identity, disabled state and per-user grants atomically before
  // Better Auth can mint a session. Never look up an existing user by email to link.
  const id = await db.transaction(async (tx) => {
    const { query } = tx;
    if (eligible) await lockMailbox(tx, address);
    const account = await query
      .selectFrom('account')
      .select(['id', 'userId', 'pendingEmail', 'oidcAdminRoles'])
      .where('providerId', '=', providerId)
      .where('accountId', '=', accountId)
      .executeTakeFirst();
    const userId = account ? String(account.userId) : randomUUID();
    const subject = { type: 'user', id: userId };
    const roles = sets.withTransaction(tx);
    const now = new Date();
    const emailTaken = () =>
      query
        .selectFrom('user')
        .select('id')
        .where((eb) => eb(eb.fn.lower('email'), '=', userEmail))
        .executeTakeFirst();

    async function collision() {
      const existing = await emailTaken();
      if (!existing) return false;
      const event: AuditEvent = {
        requestId: randomUUID(),
        resource: 'identityInvitations',
        action: 'emailConflict',
        operationName: 'OIDC email conflict',
        targets: [{ collection: 'user', key: existing.id }],
        actor: { type: 'anonymous' },
        roles: [],
        outcome: 'denied',
        status: 403,
        durationMs: Date.now() - now.getTime(),
        occurredAt: now.toISOString(),
        metadata: { providerId, accountId },
      };
      // 审计目标默认未启用，应用日志也记录脱敏后的冲突事件。
      container
        .resolve(loggingToken)
        .getLogger('identity')
        .warn({ accountId, userId: existing.id }, 'OIDC email conflict');
      const audit = container.resolve(auditServiceToken) as {
        record?: (event: AuditEvent) => Promise<void>;
      };
      await audit.record?.(event);
      return true;
    }
    // 只有真正首次准入时才消费。占位账号即便被管理员启用也必须通过准入。
    async function firstRoles() {
      if (!eligible) return [];
      const fallback = oidc.admission === 'domain' ? oidc.defaultRoles : null;
      const invitation = await query
        .selectFrom('identityInvitations')
        .select(['id', 'roles', 'createdBy'])
        .where('email', '=', address)
        .where('consumedAt', 'is', null)
        .executeTakeFirst();
      if (
        !invitation ||
        (oidc.admission === 'domain' && invitation.createdBy !== 'appcenter')
      )
        return fallback;
      const claim = await query
        .updateTable('identityInvitations')
        .set({ consumedAt: now, consumedUserId: userId })
        .where('id', '=', invitation.id)
        .where('consumedAt', 'is', null)
        .where((eb) =>
          eb.or([eb('expiresAt', 'is', null), eb('expiresAt', '>', now)]),
        )
        .execute();
      if (claim.updatedCount !== 1) return fallback;
      const assigned = parseRoles(invitation.roles);
      return invitation.createdBy === 'appcenter'
        ? [...new Set(['member', ...assigned])]
        : assigned;
    }
    let initial: string[] | null = [];
    if (account) {
      const user = await query
        .selectFrom('user')
        .select(['email', 'disabledAt', 'deletedAt', 'verificationRevokedAt'])
        .where('id', '=', userId)
        .executeTakeFirst();
      if (!user || user.deletedAt) return;
      const pending =
        account.pendingEmail != null || user.email === placeholder;
      if (
        !eligible ||
        (pending
          ? account.pendingEmail !== address || user.email !== placeholder
          : user.email !== address)
      ) {
        const lastAssignment = await lockAccess(container, tx, userId);
        // 标记与版本号在同一条 UPDATE 中由数据库原子加一，并发失效不会丢失增量。
        // 重新验证只清除标记，不回退版本号，失效前批准的设备授权永久作废。
        await tx.repository('user').updateOne({
          filter: { id: userId },
          values: {
            verificationRevokedAt: now,
            verificationEpoch: { increment: 1 },
          },
        });
        // 设备授权在兑换前还没有会话，必须在最后一名 root 保护分支之前一并作废。
        await query
          .deleteFrom('deviceCode')
          .where('userId', '=', userId)
          .execute();
        if (!user.disabledAt) {
          if (lastAssignment) {
            // 最后一名系统管理员受平台保护，但失效的邮箱不能继续使用旧会话。
            await users.withConnection(tx).revokeSessions(userId);
            return;
          }
          await users.withConnection(tx).disable(userId);
        }
        // 验证失效也要收回后台分配的 root 和自定义角色。
        const assigned = await query
          .selectFrom('authorizationPermissionSetAssignments')
          .where('subjectType', '=', 'user')
          .where('subjectId', '=', userId)
          .pluck('permissionSetKey');
        await roles.replaceSubjectAssignments({
          subject,
          managedPermissionSets: [
            ...new Set(['member', ...assigned.map(String)]),
          ],
          permissionSets: [],
        });
        return;
      }
      if (user.disabledAt) return;
      if (pending || user.verificationRevokedAt)
        await lockAccess(container, tx, userId);
      // Only an operator can re-enable a pending user. Require fresh proof
      // and the same collision check as for a first sign-in.
      if (pending) {
        if (await collision()) return;
        initial = await firstRoles();
        if (!initial) return;
        await query
          .updateTable('user')
          .set({ email: address, emailVerified: true, updatedAt: now })
          .where('id', '=', userId)
          .execute();
        await query
          .updateTable('account')
          .set({ pendingEmail: null, updatedAt: now })
          .where('id', '=', account.id)
          .execute();
      }
      if (user.verificationRevokedAt) {
        // 重新验证前写入的迟到会话不能随标记清除而恢复。
        await users.withConnection(tx).revokeSessions(userId);
        await query
          .updateTable('user')
          .set({ verificationRevokedAt: null })
          .where('id', '=', userId)
          .execute();
      }
    } else {
      if (await collision()) return;
      initial = await firstRoles();
      if (!initial) return;
      await query
        .insertInto('user')
        .values({
          id: userId,
          name: (address ?? placeholder).split('@')[0],
          email: userEmail,
          emailVerified: eligible,
          disabledAt: eligible ? null : now,
          verificationRevokedAt: eligible ? null : now,
          createdAt: now,
          updatedAt: now,
        })
        .execute();
      await query
        .insertInto('account')
        .values({
          id: randomUUID(),
          userId,
          providerId,
          accountId,
          pendingEmail: eligible ? null : (address ?? ''),
          createdAt: now,
          updatedAt: now,
        })
        .execute();
    }

    if (!eligible) return;
    const previous = account?.oidcAdminRoles
      ? parseRoles(account.oidcAdminRoles)
      : [];
    const isAdmin = admins(
      scope.app.config.get<string>('identity.systemAdmins') ?? '',
      oidc.allowedEmailDomain,
    ).has(address);
    const granted = isAdmin ? oidc.adminRoles : [];
    const managedPermissionSets = [
      ...new Set(['root', ...previous, ...oidc.adminRoles, ...initial]),
    ];
    const permissionSets = [
      ...initial.filter((key) => !oidc.adminRoles.includes(key)),
      ...granted,
    ];
    if (isAdmin) permissionSets.push('root');
    try {
      await roles.replaceSubjectAssignments({
        subject,
        managedPermissionSets,
        permissionSets,
      });
    } catch (error) {
      if (!(error instanceof PermissionSetLastAssignmentError) || isAdmin)
        throw error;
      await roles.replaceSubjectAssignments({
        subject,
        managedPermissionSets,
        permissionSets: [...permissionSets, 'root'],
      });
    }
    if (JSON.stringify(previous) !== JSON.stringify(granted)) {
      await query
        .updateTable('account')
        .set({ oidcAdminRoles: granted })
        .where('providerId', '=', providerId)
        .where('accountId', '=', accountId)
        .execute();
    }
    return userId;
  });
  if (!id || !eligible) {
    scope.denied = true;
    return null;
  }
  scope.admittedId = id;
  return {
    id: accountId,
    email: address,
    emailVerified: true,
    name: address.split('@')[0],
  };
}

export default class CloudMailProvider extends ServiceProvider<Application> {
  readonly name = 'app/cloud-mail';
  private release?: () => void;
  override async boot() {
    const { container, config } = this.app;
    if (!container.has(authenticatorTypesToken)) return;
    const info = identityInfo(config);
    const logger = container.resolve(loggingToken).getLogger('identity');
    const callback = callbackDescription(info.redirectUri);
    logger.info('公司邮箱登录回调地址 ' + callback);
    if (info.missing.length || info.appCenterWarning)
      logger.warn(
        '公司邮箱登录未开启。' +
          (info.missing.length
            ? '缺少 ' + info.missing.join('、') + '。'
            : '') +
          (info.appCenterWarning
            ? '接入应用中心需要先开启公司邮箱登录。'
            : '') +
          '回调地址 ' +
          callback,
      );
    if (!info.enabled) return;
    if (config.get('identity.oidc.admission') === 'allowlist') {
      container.resolve(authorizationToken).resources.define({
        id: 'identityInvitations',
        surface: 'settings',
        usedOn: ['settings.users'],
        title: { key: 'identity.title', ns: APP_NS },
        actions: {
          manage: {
            title: { key: 'identity.manage', ns: APP_NS },
            risk: 'sensitive',
          },
        },
      });
    }
    this.release = container.resolve(authenticatorTypesToken).register({
      type: 'cloud-mail',
      multiple: false,
      build: (_entry, { name }) => {
        if (name !== providerId) throw new Error('公司邮箱登录仅支持 toy666');
        const { oidc } = identitySchema.parse(config.get('identity'));
        const { clientId, clientSecret, issuer } = oidc;
        const discoveryUrl = issuer + '/.well-known/openid-configuration';
        let userInfoUrl: string | undefined;
        let keys: ReturnType<typeof createRemoteJWKSet> | undefined;
        return {
          publicSignIn: { label: oidc.allowedEmailDomain },
          oauth: {
            providerId,
            name: 'Cloud Mail',
            clientId,
            clientSecret,
            discoveryUrl,
            // 无固定公开源址时由 Better Auth 使用本次请求的源址。
            ...(info.redirectUri.startsWith('/')
              ? {}
              : { redirectURI: info.redirectUri }),
            scopes: ['openid', 'profile', 'email'],
            pkce: true,
            disableSignUp: true,
            // OIDC defaults to the token's bare sub. Use the issuer-scoped
            // account key returned by admit() for the lookup as well.
            accountSubject: ({ profile }) => profile.id ?? '',
            async getUserInfo({ idToken, accessToken }) {
              if (!idToken) return null;
              if (!keys) {
                const response = await fetch(discoveryUrl, {
                  signal: AbortSignal.timeout(5000),
                });
                if (!response.ok) return null;
                const discovery = (await response.json()) as {
                  issuer: string;
                  jwks_uri: string;
                  userinfo_endpoint?: string;
                };
                if (
                  discovery.issuer !== issuer ||
                  !discovery.jwks_uri?.startsWith('https://')
                )
                  return null;
                userInfoUrl = discovery.userinfo_endpoint;
                keys = createRemoteJWKSet(new URL(discovery.jwks_uri));
              }
              const { payload } = await jwtVerify(idToken, keys, {
                issuer,
                audience: clientId,
                algorithms: ['RS256'],
                requiredClaims: ['sub', 'exp', 'iat'],
              });
              if (
                (payload.azp !== undefined ||
                  (Array.isArray(payload.aud) && payload.aud.length > 1)) &&
                payload.azp !== clientId
              )
                return null;
              // Only a complete UserInfo proof can fill a missing claim.
              // An explicit false or malformed flag is final.
              if (
                (payload.email === undefined ||
                  payload.email_verified === undefined) &&
                (payload.email_verified === undefined ||
                  payload.email_verified === true) &&
                accessToken &&
                userInfoUrl?.startsWith('https://')
              ) {
                const response = await fetch(userInfoUrl, {
                  headers: { Authorization: 'Bearer ' + accessToken },
                  redirect: 'error',
                  signal: AbortSignal.timeout(5000),
                });
                if (!response.ok) return null;
                const info = (await response.json()) as JWTPayload;
                const infoEmail = normalizedEmail(info?.email);
                if (
                  info?.sub === payload.sub &&
                  infoEmail !== null &&
                  (payload.email === undefined ||
                    infoEmail === normalizedEmail(payload.email))
                ) {
                  return admit(issuer, info, oidc);
                }
              }
              return admit(issuer, payload, oidc);
            },
          },
        };
      },
    });
  }
  override async shutdown() {
    this.release?.();
  }
}
