# 账号密码默认能力

从精简模板生成的应用默认提供管理员重置密码和首次登录强制改密。初始化、模板升级和后续修改都保留这两项能力。

- 用户编辑抽屉通过 Users 的 `editAction` 插槽注入重置表单。用户页需要 `settings.users` 页面权限，读取账号需要 `users.view`。重置入口需要 `users.resetPassword`（原 `reset-password`），服务端按该动作的数据范围检查目标账号，继续使用 Users 的重置接口、目标账号检查和会话撤销。角色编辑器将该动作标记为敏感权限，保持显式授予。
- 管理员创建密码账号或重置密码时，在凭据事务内将 `user.mustChangePassword` 置为 true。迁移为旧账号设置默认 false。邀请接受、资料更新和服务账号沿用原有路径。本人提供正确的当前密码并成功换密后，在同一事务清除标记。重置与本人改密使用相同的用户行锁。
- 待改密账号只允许 `GET /api/auth/get-session`、`POST /api/auth/change-password` 和 `POST /api/auth/sign-out`。其余 API 返回 403 和 `PASSWORD_CHANGE_REQUIRED`。应用路由先检查待改密状态，再挂载业务页面。
- HTTP 请求通过认证服务读取会话，在原有用户查询中读取待改密状态，并将同一请求的认证结果交给路由鉴权。Users 和 Authorization 在组合认证中间件时用 `withHttpSessionGuard` 标记可续期的请求，确保同一次会话查询可以续期。Realtime 在握手及身份复核时读取同一状态，待改密账号无法订阅用户专属主题。
- 两条换密路径都验证 8～128 个字符，并用密码验证器拒绝与当前密码相同的新密码。
- 升级 Users、Authentication 或 Authorization 时，核对 `patches/` 中的补丁和新版本的公开扩展点，复验重置授权、已有用户登录、首次改密拦截、迁移及并发换密。模板打包保留补丁。

Users 的个人偏好和接受邀请接口都检查 API 密钥会话。精简模板将 API Keys 声明为可选依赖。Users 补丁对照所有请求头的值和会话令牌，覆盖默认和自定义密钥请求头。安装 API Keys 时，接受邀请还会通过插件检查凭据范围。升级时核对上游判定，验证未安装 API Keys 时已登录用户仍可接受邀请，偏好接口仍拒绝 API 密钥会话。
