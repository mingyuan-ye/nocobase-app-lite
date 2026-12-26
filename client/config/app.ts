import brand from '../../branding/brand.json' with { type: 'json' };
import { defineAppConfig, type AppConfigFactory } from '@nocobase/app-client';

/**
 * A logo given as one image for every place, or as its variants: `light` and `dark` are the full logo for the expanded
 * sidebar, `mark` and `markDark` the square mark for the collapsed sidebar, the sign-in pages and shared links. Each
 * is a path under `public/` (`/assets/...`) or an `https://` URL. `lib/shell-config.ts` resolves the fallbacks.
 */
export type AppLogoConfig =
  | string
  | {
      readonly light?: string;
      readonly dark?: string;
      readonly mark?: string;
      readonly markDark?: string;
    };

export interface AppBrandConfig {
  readonly title: string;
  /** Left out, the exported brand icon. */
  readonly logo?: AppLogoConfig;
  /** The browser tab's icon; left out, the one `index.html` names. */
  readonly favicon?: string;
  /**
   * The image behind the content: a path under `public/`, an `https://` URL or an inline image; `''` for none. Left
   * out, the NocoBase geometry. `true` and `false` show or hide the NocoBase geometry, as in earlier versions.
   */
  readonly watermark?: string | boolean;
}

// Only the title has a default here: the logo's variants fall back to one another, which a default merged under the
// configured object would prevent (`lib/shell-config.ts`).
const app: AppConfigFactory<AppBrandConfig> = defineAppConfig((_runtime) => ({
  title: brand.name,
}));
export default app;
