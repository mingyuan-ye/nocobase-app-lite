import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createInterface } from 'node:readline/promises';
import { AppCommand, CommandError } from '@nocobase/app-cli';
import { Flags } from '@oclif/core';
import { parseDocument, isScalar } from 'yaml';
import { admins } from '../../../server/modules/identity-oidc/settings.js';

type Answers = {
  oidc?: string;
  admission?: string;
  appcenter?: string;
  admins?: string;
};
function yes(value?: string) {
  if (value !== 'yes' && value !== 'no')
    throw new Error('OIDC 和应用中心必须分别选择 yes 或 no');
  return value === 'yes';
}
export async function setup(root: string, answers: Answers) {
  const oidcLogin = yes(answers.oidc);
  const appCenter = yes(answers.appcenter);
  if (appCenter && !oidcLogin)
    throw new Error('接入应用中心必须先开启 OIDC 登录');
  const oidcAdmission =
    answers.admission ?? (!oidcLogin ? 'allowlist' : undefined);
  if (oidcAdmission !== 'allowlist' && oidcAdmission !== 'domain')
    throw new Error('准入方式必须选择 allowlist 或 domain');
  const projectFile = join(root, '.nb-studio/project.json');
  const example = join(root, 'config.example.yml');
  const project = JSON.parse(await readFile(projectFile, 'utf8'));
  let source = await readFile(example, 'utf8');
  const doc = parseDocument(source);
  if (
    doc.errors.length ||
    doc.getIn(['identity', 'oidc', 'clientSecret']) !== ''
  )
    throw new Error('配置示例格式错误或包含密钥');
  const list = admins(
    answers.admins ?? '',
    String(doc.getIn(['identity', 'oidc', 'allowedEmailDomain'])).toLowerCase(),
  );
  if (oidcLogin && !list.size) throw new Error('请填写系统管理员邮箱');
  const features = {
    ...project.features,
    oidcLogin,
    oidcAdmission,
    appCenter,
    appCenterAccessMode: 'granted',
  };
  const updates = {
    'identity.oidc.enabled': oidcLogin,
    'identity.oidc.admission': oidcAdmission,
    ...(oidcLogin ? { 'identity.systemAdmins': [...list].join(',') } : {}),
    'appcenter.enabled': appCenter,
    'appcenter.accessMode': 'granted',
  };
  // 只替换标量，保留其余配置、注释和格式。
  const edits = Object.entries(updates).map(([key, value]) => {
    const field = doc.getIn(key.split('.'), true);
    if (!isScalar(field) || !field.range)
      throw new Error('配置示例缺少 ' + key);
    const [start, end] = field.range;
    return {
      start,
      end,
      value:
        typeof value === 'boolean' ||
        value === 'allowlist' ||
        value === 'domain' ||
        value === 'granted'
          ? String(value)
          : "'" + value.replaceAll("'", "''") + "'",
    };
  });
  for (const { start, end, value } of edits.sort((a, b) => b.start - a.start))
    source = source.slice(0, start) + value + source.slice(end);
  await writeFile(example, source);
  await writeFile(
    projectFile,
    JSON.stringify({ ...project, features }, null, 2) + '\n',
  );
  return features;
}

export default class IdentitySetup extends AppCommand {
  static override summary = '设置项目登录方式和应用中心开关';
  static override flags = {
    oidc: Flags.string({ description: '开启 OIDC 登录 (yes/no)' }),
    admission: Flags.string({ description: '准入方式 (allowlist/domain)' }),
    appcenter: Flags.string({ description: '接入应用中心 (yes/no)' }),
    admins: Flags.string({ description: '系统管理员邮箱，逗号分隔' }),
  };
  override async run() {
    const { flags } = await this.parse(IdentitySetup);
    const answers: Answers = { ...flags };
    if (!flags.json && process.stdin.isTTY) {
      const input = createInterface({
        input: process.stdin,
        output: process.stdout,
      });
      try {
        answers.oidc ??= await input.question('开启公司邮箱登录？(yes/no) ');
        if (answers.oidc === 'yes')
          answers.admission ??= await input.question(
            '准入方式 (allowlist/domain) ',
          );
        answers.appcenter ??= await input.question('接入应用中心？(yes/no) ');
        if (answers.oidc === 'yes')
          answers.admins ??=
            await input.question('系统管理员邮箱（逗号分隔） ');
      } finally {
        input.close();
      }
    }
    try {
      const result = await setup(this.rootDir, answers);
      this.log('已更新 .nb-studio/project.json 和 config.example.yml');
      return result;
    } catch (error) {
      throw new CommandError(
        error instanceof Error ? error.message : '设置失败',
        { code: 'IDENTITY_SETUP_FAILED' },
      );
    }
  }
}
