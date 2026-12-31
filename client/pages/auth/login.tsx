import brand from '../../../branding/brand.json' with { type: 'json' };
import {
  useAuthenticatorSignInButtons,
  useAuthenticatorSignInMethods,
  usePasswordResetCapability,
  usePasswordSignInAvailable,
  useSignUpAvailable,
  useTwoFactorChallenge,
} from '@nocobase/app-plugin-authentication/client';
import { usePasswordLogin } from '@nocobase/app-plugin-authentication/client/actions';
import { useTranslation } from '@nocobase/i18n/client';
import { useEffect, useRef, type ReactElement } from 'react';
import { useLocation } from 'react-router';
import { MailIcon } from 'lucide-react';
import { Link } from 'react-router';

import { PasswordLoginForm } from '#extensions/nocobase-auth-forms/password-login-form';
import { AuthMethods } from '#extensions/nocobase-auth-methods/auth-methods';

import { AuthPage } from './shared.js';

export default function LoginPage(): ReactElement {
  const { t } = useTranslation();
  const login = usePasswordLogin();
  // The password form follows the server: it is left out while password sign-in is turned off.
  const passwordAvailable = usePasswordSignInAvailable();
  // So does the sign-up link: it is hidden while `auth.emailAndPassword` turns sign-up off.
  const signUpAvailable = useSignUpAvailable();
  const resetCapability = usePasswordResetCapability();
  // The password form, then every authenticator turned on in System settings › Authentication: a tab for one with a form,
  // a button for one that signs in elsewhere. Add a method or button of your own to either list; the guest route
  // redirects once the session exists.
  const methods = useAuthenticatorSignInMethods(
    passwordAvailable
      ? [
          {
            content: (
              <PasswordLoginForm
                error={login.error?.message}
                footer={
                  signUpAvailable ? (
                    <>
                      {t('auth.noAccount')}{' '}
                      <Link to='/register'>{t('auth.signUp')}</Link>
                    </>
                  ) : undefined
                }
                forgotPasswordLink={
                  resetCapability.data?.passwordResetAvailable === true ? (
                    <Link to='/forgot-password'>{t('auth.forgotLink')}</Link>
                  ) : undefined
                }
                labels={{
                  hidePassword: t('auth.hidePassword'),
                  identifier: t('auth.identifier'),
                  password: t('auth.password'),
                  showPassword: t('auth.showPassword'),
                  submit: t('auth.signIn'),
                  submitting: t('auth.signingIn'),
                }}
                onSubmit={login.submit}
                submitting={login.isPending}
              />
            ),
            id: 'password',
            label: t('auth.password'),
          },
        ]
      : [],
  );
  const providers = useAuthenticatorSignInButtons();
  // Set while a password waits for its second factor, whose form is then the only one in `methods`.
  const twoFactor = useTwoFactorChallenge();
  const search = new URLSearchParams(useLocation().search);
  const company = providers.find((provider) => provider.id === 'toy666');
  const denied = search.get('admission') === 'denied';
  // 回调失败时插件会清除 error，一次页面加载最多发起一次自动登录。
  const auto = useRef(
    search.get('sso') === '1' && !search.has('error') && !denied,
  );
  useEffect(() => {
    if (!auto.current || !company?.onClick || company.disabled) return;
    auto.current = false;
    company.onClick();
  }, [company]);

  return (
    <AuthPage
      className='auth-login-page'
      description={passwordAvailable && !twoFactor ? brand.subtitle : ''}
      title={twoFactor?.title ?? t('auth.welcome')}
    >
      {denied && company ? (
        <p role='alert' className='mb-4 text-sm text-destructive'>
          {t('identity.denied')}
        </p>
      ) : null}
      <AuthMethods
        labels={{
          continueWith: t('auth.continueWith'),
          methods: t('auth.methods'),
          separator: t('auth.or'),
        }}
        methods={methods}
        providers={providers.map((provider) =>
          provider === company
            ? {
                ...provider,
                text: t('identity.login', { domain: provider.label }),
                icon: <MailIcon className='size-4' />,
              }
            : provider,
        )}
      />
    </AuthPage>
  );
}
