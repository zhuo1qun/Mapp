/**
 * 开关仅控制使用本模块的旧版云服务（如 Playground）。
 * 协作房间由 VITE_ROOMS_ENABLED 单独控制，个人项目不自动同步。
 */
export function isSupabaseEnabled(): boolean {
  return import.meta.env.VITE_SUPABASE_ENABLED === 'true';
}

/** Supabase 项目 URL（Vite 注入） */
export function getSupabaseUrl(): string {
  return isSupabaseEnabled() ? import.meta.env.VITE_SUPABASE_URL || '' : '';
}

/**
 * 前端可用的「可公开」密钥：新版 `sb_publishable_...` 或旧版 JWT `anon`（eyJ...）
 * 见 https://supabase.com/docs/guides/api/api-keys
 */
export function getSupabasePublishableKey(): string {
  if (!isSupabaseEnabled()) return '';
  return (
    import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY ||
    import.meta.env.VITE_SUPABASE_ANON_KEY ||
    ''
  );
}

export function hasSupabaseClientConfig(): boolean {
  return isSupabaseEnabled() && Boolean(getSupabaseUrl() && getSupabasePublishableKey());
}
