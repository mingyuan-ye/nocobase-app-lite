import { defineAppConfig, type AppConfigFactory } from '@nocobase/app-client';

/** Where the System settings entry is: the bottom of the sidebar, the header beside the account menu, or nowhere. */
export type SystemSettingsEntry = 'sidebar' | 'header' | 'none';

export interface SystemSettingsConfig {
  readonly entry: SystemSettingsEntry;
  /** `false` removes the `/settings` pages altogether; `entry: none` only hides the entry. */
  readonly enabled: boolean;
}

/** Custom text in place of the application name and version; `href` makes the title a link. */
export interface SidebarFooterText {
  readonly title: string;
  readonly subtitle?: string;
  readonly href?: string;
}

/**
 * Show the application name and version on two lines (default), on one line (compact), hide the footer
 * (false), or show custom text.
 */
export type SidebarFooterConfig =
  'default' | 'compact' | false | SidebarFooterText;

export const systemSettings: AppConfigFactory<SystemSettingsConfig> =
  defineAppConfig((_runtime) => ({ entry: 'sidebar', enabled: true }));

/**
 * The sidebar's container, shadcn's `<Sidebar variant>`: against the page's edge (`sidebar`), a floating card
 * (`floating`), or set into the sidebar's ground with the page as a raised card beside it (`inset`).
 */
export type SidebarVariant = 'sidebar' | 'floating' | 'inset';

export interface LayoutConfig {
  readonly sidebarFooter: SidebarFooterConfig;
  readonly sidebarVariant: SidebarVariant;
}

export const layout: AppConfigFactory<LayoutConfig> = defineAppConfig(
  (_runtime) => ({
    sidebarFooter: 'default',
    sidebarVariant: 'sidebar',
  }),
);
