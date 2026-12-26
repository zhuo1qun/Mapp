import { shareText, type SharePoint } from './pointCode';
import { getPreferences } from '../preferences/store';
import { translateEnglish } from '../messages';

export async function copyPoints(notes: SharePoint[]) {
  let code: string;
  try { code = shareText(notes); }
  catch (error) {
    const reason = (error as Error).message;
    alert(getPreferences().locale === 'en' ? translateEnglish(reason) : reason);
    return false;
  }
  try { await navigator.clipboard.writeText(code); return true; }
  catch { window.prompt(getPreferences().locale === 'en' ? 'Copy the content manually' : '请手动复制分享内容', code); return false; }
}
