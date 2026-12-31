# 登录方式与应用中心

- 两项关闭时，未绑定账号沿用原有密码登录、重置和首次改密。已绑定账号即使重置密码、停用 OIDC 或缺少凭据，也不能用密码登录。
- 只开 OIDC 时，默认 allowlist 要求先在「系统设置 → 用户 → 邮箱授权」登记邮箱，包括系统管理员。domain 允许本域已验证邮箱首次登录并授予 defaultRoles。撤销已使用的授权不影响用户，收回访问权须禁用用户。
- 两项开启时沿用相同准入，应用中心仅记录 granted 并校验依赖，不提供连接器。禁止单独开启应用中心。

初始化时收齐负责人答案后执行 `pnpm nocobase identity setup --oidc yes --admission allowlist --appcenter no --admins a@toy666.me`，或交互执行。关闭用 `--oidc no --appcenter no`。命令只同步 .nb-studio/project.json 和 config.example.yml，已有部署另行同步 config.yml 并重启。用环境变量注入 AUTH_TOY666_CLIENT_ID 和 AUTH_TOY666_CLIENT_SECRET。禁止把 Secret 写进源码或示例。回调为应用地址下的 `/api/auth/callback/toy666`。

只按 issuer 和 sub 绑定，不得按邮箱关联、放宽域名或验证条件。systemAdmins 每次登录同步 root 和 adminRoles，勿与普通角色混用。仅未绑定的 root 可用应急密码。设 passwordLogin 为 off 前，先确认有可用的管理员身份。运行 `pnpm test tests/project/feature-config.test.ts` 核对配置。

双凭据齐全自动开启，AUTH_TOY666_ENABLED=false 强制关闭。缺项时保持密码登录，管理员检查顶部提示及「系统设置 → 身份认证」卡片，或执行 `pnpm nocobase identity info`。PR 预览地址不固定，不登记回调、不填邮箱变量，用测试管理员密码登录。

未配置公开源址时，回调随请求变化。登记前设置 APP_PUBLIC_ORIGIN，代理改写路径时用 AUTH_TOY666_REDIRECT_URI 指定完整地址。
