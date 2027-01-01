import {
  configureIdentity,
  loginMiddleware,
} from './modules/identity-oidc/index.js';
import type { MiddlewareHandler } from 'hono';
import { createSessionMiddleware } from '@nocobase/session';
import { defineHttpMiddleware } from '@nocobase/app-server/router';
import { AuditProvider } from '@nocobase/audit/runtime';
import type { Application } from '@nocobase/app-server/application';
import { DatabaseProvider } from '@nocobase/app-server/database';
import { I18nProvider, i18nHttpMiddleware } from '@nocobase/app-server/i18n';
import { CachingProvider } from '@nocobase/app-server/caching';
import { DriveProvider } from '@nocobase/app-server/drive';
import { IdGeneratorProvider } from '@nocobase/app-server/id-generator';
import {
  LoggingProvider,
  requestLoggingMiddleware,
} from '@nocobase/app-server/logging';
import { QueueServiceProvider } from '@nocobase/app-server/queue';
import { RuntimeModulesProvider } from '@nocobase/app-server/runtime-modules';
import { SecretsProvider } from '@nocobase/app-server/secrets';
import { JobExecutorServiceProvider } from '@nocobase/app-server/jobs';
import { MessageBrokerServiceProvider } from '@nocobase/app-server/message-broker';
import {
  SessionProvider,
  sessionManagerToken,
} from '@nocobase/app-server/session';
import { healthCheckApiRoutes } from '@nocobase/app-server/router';
import {
  createAppFromRuntime,
  type AppRuntimeContext,
} from '@nocobase/app-server/runtime';
import { spaRootRoutes } from '@nocobase/app-server/spa';
import { accountPasswordMiddleware } from './providers/account-password.js';

export function createApp(runtime: AppRuntimeContext): Application {
  // 认证钩子在应用创建前注册，登录时才从当前实例获取数据库。
  const oidc = configureIdentity(runtime.config, () => app);
  const app = createAppFromRuntime(runtime);
  if (oidc) app.addApiMiddleware(loginMiddleware);

  app.addServiceProvider(DatabaseProvider);
  app.addServiceProvider(I18nProvider);
  app.addServiceProvider(LoggingProvider);
  app.addServiceProvider(CachingProvider);
  app.addServiceProvider(IdGeneratorProvider);
  app.addServiceProvider(SecretsProvider);
  app.addServiceProvider(SessionProvider);
  app.addServiceProvider(DriveProvider);
  app.addServiceProvider(QueueServiceProvider, {
    nodeEnv: runtime.env.NODE_ENV,
  });
  app.addServiceProvider(JobExecutorServiceProvider, {
    nodeEnv: runtime.env.NODE_ENV,
  });
  app.addServiceProvider(MessageBrokerServiceProvider);
  // Compiles front-end code plugins hold as data, such as approval node pages, against this application's build.
  app.addServiceProvider(RuntimeModulesProvider);
  app.addHttpMiddleware(requestLoggingMiddleware);
  // 签名接口不加载或续期浏览器会话，包括未启用时的 404。
  app.addHttpMiddleware(
    defineHttpMiddleware<Application>({
      name: 'app/browser-session',
      register(router, application) {
        const session = createSessionMiddleware(
          application.container.resolve(sessionManagerToken),
        );
        const browserSession: MiddlewareHandler = (context, next) =>
          new URL(context.req.url).pathname.startsWith('/api/appcenter/')
            ? next()
            : session(context, next);
        router.use('*', browserSession);
      },
    }),
  );
  app.addHttpMiddleware(i18nHttpMiddleware);
  app.addApiMiddleware(accountPasswordMiddleware);
  app.addRoutes(healthCheckApiRoutes);
  app.addRuntimeContributions(runtime);
  app.addRoutes(spaRootRoutes);
  app.addServiceProvider(AuditProvider);

  return app;
}
