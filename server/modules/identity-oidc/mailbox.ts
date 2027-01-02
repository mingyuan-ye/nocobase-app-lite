import type { DatabaseConnection } from '@nocobase/db';
import type { Knex } from 'knex';

// 邮箱首次授权时还没有可锁定的用户行。与首次准入共用事务锁，避免消费过程中覆盖授权。
// SQLite 只有一个写入者，PostgreSQL 的事务结束即自动释放此锁。
export async function lockMailbox(tx: DatabaseConnection, email: string) {
  if (tx.dialect === 'postgres') {
    const client = await tx.client<Knex>();
    await client.raw('select pg_advisory_xact_lock(hashtext(?))', [
      'identity:' + email,
    ]);
  }
}
