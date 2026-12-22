import Database from '@tauri-apps/plugin-sql';

let connection: Promise<Database> | undefined;

// 首次打开和迁移只执行一次。初始化失败后允许用户重试。
export function getDb(): Promise<Database> {
  connection ??= Database.load('sqlite:inkisle.db').catch((error: unknown) => {
    connection = undefined;
    throw error;
  });
  return connection;
}
