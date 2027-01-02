import { useCan } from '@nocobase/app-plugin-authorization/client';
import { actionAccess } from '@nocobase/authorization/core';
import { useListData } from '#hooks/use-list-data';

declare module '@nocobase/app-client' {
  interface PublicAppConfig {
    identity: {
      oidc: {
        active?: boolean;
        warning?: boolean;
        admission?: string;
        allowedEmailDomain?: string;
      };
    };
  }
}
interface Info {
  enabled: boolean;
  redirectUri: string;
  issuer: string;
  systemAdmins: string;
  clientIdPrefix: string;
  admission: string;
  missing: string[];
  appCenterWarning: boolean;
  connector: {
    enabled: boolean;
    connectorVersion: number;
    lastCalledAt: string | null;
    lastStatus: number | null;
    secretWarning: boolean;
  };
}
export function useIdentityInfo() {
  const { can } = useCan(actionAccess('authentication.settings', 'read'));
  const { data, error } = useListData<{ data: Info }>('identity/info', {
    active: can,
  });
  return { info: can ? data?.data : undefined, error: can && error };
}
