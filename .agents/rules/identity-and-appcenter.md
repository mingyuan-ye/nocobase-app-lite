# 登录方式与应用中心

初始化用 `pnpm nocobase identity setup --oidc yes --admission allowlist --appcenter no --admins a@toy666.me`。只同步 .nb-studio/project.json 和 config.example.yml，已有部署另同步 config.yml 并重启。用 `pnpm test tests/project/feature-config.test.ts` 核对。

注入 AUTH_TOY666_CLIENT_ID 和 AUTH_TOY666_CLIENT_SECRET 自动启用，AUTH_TOY666_ENABLED=false 强制关闭。回调为 APP_PUBLIC_ORIGIN + APP_BASE_PATH + /api/auth/callback/toy666，代理改写时用 AUTH_TOY666_REDIRECT_URI。默认 allowlist 先登记邮箱（含管理员），domain 允许已验证的本域邮箱。只按 issuer 和 sub 绑定，禁止按邮箱接管。systemAdmins 登录同步 root 和 adminRoles。绑定后禁用密码，未绑定 root 可应急，关闭密码前确认管理员能登录。

连接器默认关闭。需 OIDC 生效、APPCENTER_ENABLED=true 和至少 32 字节的 APPCENTER_CONNECTOR_SECRET。禁止提交或展示密钥，预览保持关闭。系统设置 → 身份认证和 `pnpm nocobase identity info` 核对状态。签名见 [README](../../README.MD#应用中心连接器)，不用会话，不信任外来转发头，不关闭防重放。

APPCENTER_ALLOWED_IPS 限制 IP/CIDR，APPCENTER_ASSIGNABLE_ROLES 限制角色。禁止通过连接器授撤 root 或 adminRoles。授权只改已绑定账号或待用邀请，保留 member，不自动启用。先锁受保护角色，再锁用户。撤权和启用遇到 root 或 adminRoles 返回 422，唯独撤销最后一名有效 root 时仅作废会话和设备授权。保留应用内角色编辑，升级 Users 和 Authorization 时核对 server/overrides/ 下的事务审计。运行 `pnpm test tests/server/appcenter.test.ts`。
