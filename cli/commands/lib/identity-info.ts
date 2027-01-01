import { connectorStatus } from '../../../server/modules/appcenter-connector/status.js';
import { AppCommand } from '@nocobase/app-cli';
import {
  callbackDescription,
  identityInfo,
} from '../../../server/modules/identity-oidc/status.js';

export default class IdentityInfo extends AppCommand {
  static override summary = '查看公司邮箱登录、回调地址和应用中心连接器状态';
  override async run() {
    const info = await this.withApp(async ({ app }) => {
      await app.registerProviders();
      return {
        ...identityInfo(app.config),
        connector: await connectorStatus(app),
      };
    });
    this.log('公司邮箱登录  ' + (info.enabled ? '已开启' : '已关闭'));
    this.log('回调地址  ' + callbackDescription(info.redirectUri));
    this.log('签发方  ' + info.issuer);
    this.log('Client ID 前四位  ' + (info.clientIdPrefix || '—'));
    this.log('准入方式  ' + info.admission);
    this.log('系统管理员  ' + (info.systemAdmins || '—'));
    if (info.missing.length) this.log('缺少变量  ' + info.missing.join('、'));
    if (info.appCenterWarning) this.log('接入应用中心需要先开启公司邮箱登录');
    const { connector } = info;
    this.log('应用中心  ' + (connector.enabled ? '已开启' : '已关闭'));
    this.log('连接器版本  ' + connector.connectorVersion);
    this.log('最近调用  ' + (connector.lastCalledAt ?? '暂无调用'));
    this.log(
      '调用结果  ' +
        (connector.lastStatus ? 'HTTP ' + connector.lastStatus : '—'),
    );
    if (connector.secretWarning) this.log('请配置至少 32 字节的连接器密钥');
    return info;
  }
}
