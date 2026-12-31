import { z } from 'zod';

export function normalizedEmail(email: unknown) {
  return typeof email === 'string' &&
    z.email().max(320).safeParse(email).success &&
    email.split('@')[0].length <= 64
    ? email.toLowerCase()
    : null;
}

export function admins(value: string, domain: string) {
  const list = value.trim()
    ? value.split(',').map((email) => normalizedEmail(email.trim()))
    : [];
  if (
    !list.every(
      (email): email is string =>
        email !== null && email.split('@')[1] === domain,
    )
  )
    throw new Error('系统管理员必须填写本域邮箱，多个邮箱用逗号分隔');
  return new Set(list);
}

export const rolesSchema = z
  .array(
    z
      .string()
      .min(1)
      .max(128)
      .refine((role) => role !== 'root'),
  )
  .max(100);
export const identitySchema = z.object({
  oidc: z.object({
    enabled: z.boolean(),
    activation: z.string(),
    redirectUri: z.union([z.literal(''), z.url({ protocol: /^https?$/u })]),
    issuer: z
      .url({ protocol: /^https$/u })
      .transform((s) => s.replace(/\/$/u, '')),
    clientId: z.string().trim(),
    clientSecret: z.string(),
    allowedEmailDomain: z
      .string()
      .toLowerCase()
      .refine(
        (domain) =>
          normalizedEmail('user@' + domain) !== null &&
          domain !== 'toy666.invalid',
      ),
    admission: z.enum(['allowlist', 'domain']),
    defaultRoles: rolesSchema,
    adminRoles: rolesSchema,
    passwordLogin: z.enum(['admin-only', 'off']),
  }),
  systemAdmins: z.string(),
});
export type IdentitySettings = z.infer<typeof identitySchema>;
export function parseRoles(value: unknown) {
  return rolesSchema.parse(
    typeof value === 'string' ? JSON.parse(value) : value,
  );
}
