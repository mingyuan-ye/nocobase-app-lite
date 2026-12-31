import { AppCommand } from '@nocobase/app-cli';
import {
  callbackDescription,
  identityInfo,
} from '../../../server/modules/identity-oidc/status.js';

export default class IdentityInfo extends AppCommand {
  static override summary = '查看公司邮箱登录状态和回调地址';
  override async run() {
    const info = await this.withApp(async ({ app }) =>
      identityInfo(app.config),
    );
    this.log('公司邮箱登录  ' + (info.enabled ? '已开启' : '已关闭'));
    this.log('回调地址  ' + callbackDescription(info.redirectUri));
    this.log('签发方  ' + info.issuer);
    this.log('Client ID 前四位  ' + (info.clientIdPrefix || '—'));
    this.log('准入方式  ' + info.admission);
    this.log('系统管理员  ' + (info.systemAdmins || '—'));
    if (info.missing.length) this.log('缺少变量  ' + info.missing.join('、'));
    if (info.appCenterWarning) this.log('接入应用中心需要先开启公司邮箱登录');
    return info;
  }
}
