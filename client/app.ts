import {
  ClientApplication,
  defineAppClientRenderConfig,
  type AppClientRenderConfig,
} from '@nocobase/app-client';
import { I18nProvider } from '@nocobase/i18n/client';
import type { AppRuntimeContext } from '@nocobase/app-client/runtime';
import {
  createElement,
  type PropsWithChildren,
  type ReactElement,
} from 'react';

import {
  createAppSidebarPreferenceStore,
  SidebarPreferenceProvider,
} from './layouts/use-sidebar-preference.js';
import { AppRouter } from './routing/app-router.js';
import { PASSWORD_CHANGE_REQUIRED } from './routing/password-change-gate.js';
export function createApp(runtime: AppRuntimeContext): ClientApplication {
  // Outermost, so every provider and page below can translate.
  const AppI18nProvider = ({ children }: PropsWithChildren): ReactElement =>
    createElement(I18nProvider, { runtime: runtime.i18n }, children);

  const sidebarPreference = createAppSidebarPreferenceStore(runtime.basename);
  const AppSidebarPreferenceProvider = ({
    children,
  }: PropsWithChildren): ReactElement =>
    createElement(
      SidebarPreferenceProvider,
      { value: sidebarPreference },
      children,
    );

  const apiEvents = new EventTarget();
  const app = new ClientApplication({
    fetch: async (input, init) => {
      const response = await fetch(input, init);
      if (response.status === 403) {
        void response
          .clone()
          .json()
          .then((body: { error?: { reason?: string } } | null) => {
            if (body?.error?.reason === PASSWORD_CHANGE_REQUIRED) {
              apiEvents.dispatchEvent(new Event(PASSWORD_CHANGE_REQUIRED));
            }
          })
          .catch(() => undefined);
      }
      return response;
    },
    runtime,
    createRenderConfig: (): AppClientRenderConfig =>
      defineAppClientRenderConfig({
        basename: runtime.basename,
        reactProviders: [
          AppI18nProvider,
          AppSidebarPreferenceProvider,
          ...runtime.reactProviders.map((provider) => provider.component),
        ],
        routes: createElement(AppRouter, {
          clientRoutes: runtime.routes,
          apiEvents,
        }),
      }),
  });
  runtime.app = app;
  return app;
}
