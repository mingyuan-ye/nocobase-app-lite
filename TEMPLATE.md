# NocoBase 精简模板

## 基线与默认设置

本仓库基于 NocoBase 3 官方模板 `@nocobase/app-template-default` `3.0.0-beta.18`。新项目保留八个插件：

- `authentication`、`authorization`、`authz-default-access`、`users` 提供登录、角色权限、默认数据范围和用户管理。
- `scheduler`、`i18n`、`concurrency`、`message-broker` 提供定时任务、多语言、并发控制和消息代理。

精简模板移除了官方默认启用的 `department`、`agents`、`notification`、`notification-in-app`、`notification-providers`、`notification-web-push`、`database-explorer`、`api-keys`、`foundation`、`authz-sharing-rules`、`authz-restriction-rules`、`file`、`config` 和 `template-print`，以及仅预装的 `approvals`、`auth-passkey`、`knowledge`、`mail`、`table-views`。官方已不再预装 `verification`。接入真实业务流程时再添加流程管理页面。

新项目默认使用简体中文和浅色主题。访客自助注册默认关闭，管理员可在“用户”中创建账号，或配置邮件发送后发出邀请。数据库默认使用 PostgreSQL，运行 `pnpm nocobase config init --dialect postgres` 后，在 `config.yml` 中填写实际连接。若本地项目使用 SQLite，初始化时改用 `--dialect sqlite`，示例配置也保留了 SQLite 注释。

用户管理沿用编辑抽屉内的重置密码操作。访问用户页需要 `settings.users` 页面权限，查看用户和重置密码分别需要 `users.view` 和 `users.resetPassword`，并受各自数据范围限制。旧版 `reset-password` 授权由官方迁移转换。升级已有应用前先停写并备份数据库和对应版本，核对迁移计划与校验和，升级后复核角色和授权。如需回退，代码和数据库须一起恢复。

从官方模板 `3.0.0-beta.9` 升级到 `3.0.0-beta.10` 时，先在备份副本上分别运行 `pnpm nocobase db apply --dry-run` 和 `pnpm nocobase db repair --dry-run`。后者可能列出 `202608220003_authentication_create_default_admin_user`，因为官方为初始管理员增加了密码长度和生产环境示例密码检查。默认配置下已执行的种子会跳过，已有账号密码不变。若项目严格校验，先核实每条差异并取得授权，再按 [数据库升级指引](.agents/skills/nocobase-app-upgrade/references/database-upgrades.md) 处理。新生产库首次启动前须配置独立的管理员密码。

从 `3.0.0-beta.10` 升级到 `3.0.0-beta.11` 时，先停写并备份数据库和对应代码。用上述两条预检命令核对调度插件的三条迁移（任务定义和执行记录、运行次数、重试次数）。调度任务随应用启动自动同步，已移除 `scheduler sync` 命令。运行历史默认每天清理，保留 90 天，每个任务默认保留最近 1000 条，保留期内失败和中断的记录不受条数限制。已有项目若需保留更久，请在首次启动前核对 `scheduler.retentionDays`、`scheduler.maxOccurrencesPerSchedule` 或关闭 `scheduler.autoPrune`。回退时应同时恢复数据库和对应代码。

从 `3.0.0-beta.11` 升级到 `3.0.0-beta.12` 时，照常备份并预检迁移和校验和。八插件基线无需新增迁移或修复历史记录。用户名、设备授权和 Bearer 登录方式改由 `auth.authenticators` 配置，保留应用配置的 CLI 客户端和 `nocobase-cli`。已有项目可继续使用代码配置的登录方式，同名配置以代码为准。迁移自定义登录方式时保留提供方 ID，并核对已有账号、会话及登录回调。回退时一并还原登录配置与对应代码。

从 `3.0.0-beta.12` 升级到 `3.0.0-beta.15` 时，照常备份并预检迁移和校验和。八插件基线无需新增迁移或修复历史记录。登录页会显示系统设置中已启用的登录方式。自定义登录页的项目应同时核对登录表单、登录按钮和认证插件注册选项，避免重复或遗漏入口。账号菜单新增日语，默认语言仍为简体中文。

从 `3.0.0-beta.15` 升级到 `3.0.0-beta.17` 时，先停写、备份数据库和对应代码，再预检迁移与校验和。八插件基线只新增认证迁移 `202612250001_create_two_factor`，无需修复历史校验和。它为用户增加两步验证标记，并创建验证信息表。已自行接入两步验证的项目应先核对已有表结构并保留原认证密钥。回退时同时恢复数据库和代码。

两步验证默认关闭。原指南地址 `/settings/authentication/two-factor` 现在转到「系统设置 → 身份认证」。精简模板没有启用配置存储，需要在 `config.yml` 中设置 `auth.authenticators.two-factor.enabled` 并重启才能开启。用户随后可在「个人设置 → 账号与安全」自行绑定。自定义登录页需同时处理密码登录开关和验证码输入步骤。

从 `3.0.0-beta.17` 升级到 `3.0.0-beta.18` 时，八插件基线没有新增迁移或种子，也无需修复历史校验和。已有项目仍需备份并执行迁移与校验和预检。认证插件移除了单点登录和通行密钥指南，原地址 `/settings/authentication/sso` 和 `/settings/authentication/passkey` 转到「系统设置 → 身份认证」，保留查询参数和锚点。自行接管过这两个页面的项目需检查路由和链接。精简模板未预装通行密钥插件，不显示启用提示。

## 项目首页

侧栏「首页」是登录后的默认落地页。模板首页显示应用标题（默认取自 `branding/brand.json`，可用 `client.app.title` 覆盖）和项目概览占位区。业务项目应按实际需求将占位区替换为本项目的关键数字和快捷入口，避免在业务首页恢复官方介绍页。

## 设置菜单

系统设置和个人设置默认平铺当前用户有权访问的页面。桌面端打开首个有权访问的页面，手机端先显示页面目录，系统设置支持搜索。要调整顺序、分组或子菜单，请编辑 [设置菜单配置](client/config/settings-menu.ts)。已有项目的 `client.layout.settingsMenuStyle` 不再控制菜单外观，可从 `config.yml` 移除。

系统设置、个人设置和独立模块的返回按钮位于侧栏顶部。跨区域访问时，点击返回会依次回到各区域上次访问的页面。刷新后保留返回路径，直接打开链接时返回首页。

主侧栏和独立模块侧栏在 [应用菜单配置](client/config/app-menu.ts) 中调整，页头按钮和账号菜单在 [页头菜单配置](client/config/header-menu.ts) 中调整。默认沿用已注册页面和已有权限。菜单组合函数从 `@nocobase/app-client` 导入。

## 应用版本与生产更新

展开侧栏后，NocoBase 品牌链接下方依次显示应用名称和当前部署的发版版本，例如 `v1.0.70`。名称默认取自 `branding/brand.json`，可用 `client.app.title` 覆盖。没有发版版本的本地和 PR 预览显示「预览 · 提交 SHA 前 7 位」。收起桌面侧栏后仅保留品牌图标，悬停或聚焦可查看品牌提示。社区版沿用应用名称与版本，专业版和企业版可自定义页脚文字。

服务端向页面公开 `app.version`，更新检查通过 `/api/appVersion` 读取同一发版值，缺省时接口返回 `null`。部署可通过 `APP_VERSION` 或 `app.version` 指定版本。Studio 在临时源码包安装依赖后写入待发版版本，构建仅识别这次写入，忽略源码自带的包版本和模板版本。Git 工作区直接读取 HEAD，在无 `.git` 的预览构建中用 `APP_COMMIT_SHA` 传入来源提交的完整 SHA。

生产页面每 60 秒查询运行版本，标签页恢复可见或窗口重新获得焦点时也会立即查询。版本接口无需登录，响应禁止缓存。查询失败时，页面顶部显示「系统正在更新，请稍候…」。查到当前版本后提示自动消失，查到不同版本后显示 30 秒倒计时，也可以点击「立即刷新」。刷新保留当前页面路径、参数和锚点，并重新请求页面以加载新构建。倒计时结束会强制刷新，未保存的页面编辑会丢失。

开发模式或页面版本未知时跳过更新检查。轮询间隔、倒计时和请求超时在 [`client/config/app-update.ts`](client/config/app-update.ts) 中集中配置。

## 按需添加插件

在应用根目录运行 `pnpm nocobase plugin register <完整包名>`。例如，需要接收上传时运行：

```bash
pnpm nocobase plugin register @nocobase/app-plugin-file
pnpm nocobase skills sync
```

下表中的名称都使用 `@nocobase/app-plugin-` 前缀。注册前查阅目标版本的插件 Skill 和依赖要求，注册后按 Skill 配置服务和权限，运行 `pnpm nocobase db apply` 应用数据库变更，再验证新增能力。

| 插件                                             | 用途                                                                      |
| ------------------------------------------------ | ------------------------------------------------------------------------- |
| `auth-passkey`                                   | 通过设备解锁或安全密钥登录，建议在 HTTPS 域名固定并有账号恢复方案后启用   |
| `department`                                     | 部门树、成员和职务管理，适用于按部门选择成员或限定数据范围的项目          |
| `approvals`                                      | 审批表单设计、版本化审批流程和审批中心，适用于有独立审批业务的项目        |
| `file`                                           | 上传图片和文件                                                            |
| `agents`、`knowledge`                            | 应用内 AI 和知识库，按插件说明先启用 `file` 等依赖                        |
| `notification`、`notification-in-app`            | 通知和站内收件箱                                                          |
| `notification-providers`                         | 邮件、短信、群机器人等通知渠道                                            |
| `notification-web-push`                          | 浏览器后台通知，需要通知插件、HTTPS、VAPID 密钥和用户授权，按业务需要启用 |
| `template-print`                                 | 通过受信任的 DOCX 模板合并已授权的业务数据，按单据生成需求启用            |
| `mail`                                           | 连接和管理业务邮箱                                                        |
| `api-keys`                                       | 为外部系统提供受权限约束的 API 访问                                       |
| `authz-sharing-rules`、`authz-restriction-rules` | 共享记录或进一步限制数据访问                                              |
| `database-explorer`、`foundation`                | 数据库浏览和插件清单                                                      |
| `config`                                         | 查看应用配置，在系统设置中管理应用名称、标志、主题、布局和默认语言        |

## 开发指引与项目记忆

[AGENTS.md](AGENTS.md) 限制在 8 KB 以内。按任务从索引进入 [开发规则](docs/development/) 和应用专用规则。升级模板时保留索引、大小与链接检查、测试脚本和本项目已填写的记忆。

新项目从 [.nb-studio/memory/](.nb-studio/memory/) 的三份骨架起步。实现者按文件内说明补充模块调用关系、已跑通的测试命令和可复现的坑。修改时更新 `modified`，只保留核实过的事实，不写任务过程或敏感信息。用 `studio-memory` 的 `scripts/check.mjs` 校验后随代码提交。

开发时用 `pnpm test:changed` 检查本地改动，传入 `origin/main` 可包含分支提交。需要全量验证时，交付前运行一次 `pnpm test:summary`。终端显示失败用例、统计和日志路径。每次运行将完整日志和 JSON 结果写入 `storage/test-results/` 下的独立目录，测试失败返回非零退出码。详见 [测试命令](.nb-studio/memory/test-commands.md)。

## 跟进官方模板升级

1. 按应用内的 [模板升级 Skill](.agents/skills/nocobase-app-upgrade/SKILL.md) 选择目标版本，在独立目录准备新官方模板。对照旧官方模板和当前精简模板，识别上游更新与团队改动。
2. 在新模板上重放本页的插件裁剪。先清理专用源码、配置及测试中的引用，保留插件注册和依赖声明交给 CLI 处理。先适配 Users 补丁和可选依赖配置。移除 `mail` 和 `notification-web-push` 后才能移除 `api-keys`，再移除 `notification`。每个包先用 `pnpm nocobase package remove <完整包名> --dry-run` 查看影响，再去掉 `--dry-run` 执行。保留项目概览首页，并恢复简体中文、浅色、关闭注册和 PostgreSQL 默认值，然后依次运行 `pnpm install`、`pnpm dedupe` 和 `pnpm nocobase skills sync`。
3. 对比裁剪前后的差异，核对依赖、锁文件、插件注册与页面，保留已有应用的业务代码和已执行迁移。运行 `pnpm check` 和 `pnpm build --target linux-x64 --node-version 24 --tar`，并在本地 PostgreSQL 验证登录、系统设置、管理员重置密码和首次登录改密后更新基线。

## Studio 新项目初始化提示

把以下整段粘贴到 Studio 新建项目的“根据提示词”初始化方式。提示词使用模板仓库中版本号最大的 `vX.Y.Z` 标签。

```text
先核对末尾登录方式必填项。用 https://github.com/mingyuan-ye/nocobase-app-lite.git 中版本号最大的 vX.Y.Z 标签初始化当前 Studio 项目。先用 git ls-remote --tags 列出标签并选定版本号最大的一个，再用 git archive 导出它的受版本控制文件，原样解包到当前新仓库根目录。保留当前新仓库的 .git，不复制模板仓库的 .git，也不覆盖已有业务文件。不要改用 main 或重新运行官方脚手架。

把 package.json 的 name 改为符合 npm 命名规则的新项目名，并把以下两处模板包名 nocobase-app-lite 改为同一个新项目名：client/runtime.ts 中的 packageName，client/service-provider.ts 中的 name（形如 `<新项目名>/client`）。改完后确认 client、server、database、cli 目录下不再出现 nocobase-app-lite。把 displayName 和 branding/brand.json 中的 name 改为 Studio 新项目的显示名称。按 README.MD 的「设置项目品牌」替换品牌素材。运行 pnpm install 生成或更新 pnpm-lock.yaml，运行 pnpm branding 导出图标和清单，按末尾答案配置登录方式，再运行 pnpm test 并确认全部通过（tests/project/template-package-name.test.ts 会检查上述改名），保留模板的插件清单和默认设置。把源码和锁文件提交并推送到 Studio 为本次初始化指定的分支，回报实际使用的模板标签和推送的提交。

【登录方式（必填）】
- OIDC 登录（toy666.me 邮箱）：是 / 否
- 准入方式（开 OIDC 时填）：授权名单 / 全员
- 接入应用中心：是 / 否（选"是"时 OIDC 必须为"是"）
- 系统管理员邮箱（开 OIDC 时填）：
初始化时运行 pnpm nocobase identity setup 并传入以上答案。
有任何一项没填或填错，就停止初始化，把任务设为"阻塞"，并在任务评论里列出缺少的项，不要替负责人决定。
```

## 版本记录

- `v1.19.0`（待发布）新增默认关闭的[应用中心连接器](README.MD#应用中心连接器)，支持签名调用、邮箱授权、角色同步、会话撤销和权限审计。系统设置和 CLI 均可查看连接状态。
- `v1.18.0`（待发布）内置默认关闭的公司邮箱登录、邮箱授权和初始化命令，预留应用中心配置。启用前参见[登录方式规则](.agents/rules/identity-and-appcenter.md)。

- 待发布的 `v1.17.0` 同步官方模板 `3.0.0-beta.18`。官方启用 22 个插件、预装 5 个，新增预装的 `auth-passkey` 未加入精简模板。保留八个插件、原菜单、四项默认设置和账号密码规则。侧栏、面包屑和手机抽屉支持从右向左布局，登录按钮可使用认证方式提供的完整文案。
- `v1.16.0` 同步官方模板 `3.0.0-beta.17`。官方启用 22 个插件、预装 4 个，无新增。精简模板仍保留八个插件、原页面入口、四项默认设置及账号密码规则。更新登录方式、列表空状态与错误提示、表单校验和手机端抽屉手势。
- `v1.13.0` 同步官方模板 `3.0.0-beta.15`，更新登录入口、侧栏返回、手机页头和弹窗按钮布局，增加日语支持。官方仍启用 22 个插件、预装 4 个插件，无新增。精简模板保留八个插件、原有页面、四项默认设置和账号密码规则。
- `v1.12.0` 同步官方模板 `3.0.0-beta.12`，更新登录方式配置、设置导航、表格筛选和弹层，保留项目概览、应用版本与账号安全行为。官方将 `template-print` 从预装改为服务端启用，将 `mail` 从启用改为预装。精简模板仍不包含这两项。
- `v1.11.0` 同步官方模板 `3.0.0-beta.11`，更新侧栏、页头和账号菜单配置、审计日志保留设置与定时任务管理。官方新增的 `department` 和预装的 `approvals` 均未加入。保留八个插件、原有页面、四项默认设置和账号安全行为。
- `v1.10.0` 同步官方模板 `3.0.0-beta.10`，更新手机端弹层返回、设置目录、个人偏好和水印配置。官方 24 个插件均仅升级版本，无新增或移除。精简模板保留八个插件、原有页面、团队默认设置和账号安全行为。
- `v1.9.0` 同步官方模板 `3.0.0-beta.9`，更新设置菜单、站点图标和打包依赖。官方未新增插件，保留八个插件、原有页面、团队默认设置和账号安全行为。
- `v1.8.0` 同步官方模板 `3.0.0-beta.6`，支持插件扩展账户菜单、即时应用默认语言和自定义 CLI 登录标识。系统设置入口与首页菜单行对齐，保留应用名称与版本页脚。插件和页面清单不变。
- `v1.7.0` 同步官方模板 `3.0.0-beta.4`，保留八个插件、页面与团队默认设置，适配新版用户授权和个人偏好，继续保留重置密码和首次登录改密。
- 待发布（合并后打下一个次版本标签）：精简开发入口，保留按需阅读的完整规则，加入三份项目记忆骨架、关联测试和全量测试摘要命令。
- 待发布：同步官方模板 `3.0.0-beta.1`，沿用八个插件，并让重置密码与首次改密表单按当前语言显示密码长度错误。
- 待发布：Studio 初始化提示词改用最新版本标签，并补上 `client/runtime.ts`、`client/service-provider.ts` 的包名改名和 `pnpm test` 检查，避免新项目首次部署时因 template-package-name 测试失败而中止。
- 待发布：侧栏显示应用名称和发布版本，生产页面在停机时显示更新提示，检测到版本变化后倒计时刷新。
- `v1.2.0`：将官方介绍首页替换为项目概览占位页，移除示例提示词和内置能力展示。
