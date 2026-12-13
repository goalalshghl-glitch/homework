import webpush from 'web-push';

export const SB_URL = 'https://rqqnygiwefduusngbeho.supabase.co';
export const SB_KEY = 'sb_publishable_R9iAxJe28x1oACsy4qwxUw_0LAMU-IT';
export const SITE = 'https://goalalshghl-glitch.github.io/homework/index.html';

export function need(name) {
  const v = process.env[name];
  if (!v) { console.error(`ناقص السر ${name} في إعدادات GitHub (Settings ← Secrets and variables ← Actions).`); process.exit(1); }
  return v;
}

export async function rpc(fn, args) {
  const r = await fetch(`${SB_URL}/rest/v1/rpc/${fn}`, {
    method: 'POST',
    headers: { apikey: SB_KEY, 'Content-Type': 'application/json' },
    body: JSON.stringify(args)
  });
  const text = await r.text();
  if (!r.ok) throw new Error(`${fn}: ${r.status} ${text.slice(0, 200)}`);
  return text ? JSON.parse(text) : null;
}

// يرسل إشعار لكل أجهزتك المشتركة، ويشيل الاشتراكات اللي انتهت
export async function notifyAll(token, ctx, payload) {
  const subs = ctx.subs || [];
  if (!subs.length) { console.log('ما فيه أجهزة مفعّل فيها الإشعارات.'); return 0; }
  webpush.setVapidDetails(SITE, ctx.vapid.vapid_public, ctx.vapid.vapid_private);
  let sent = 0;
  for (const s of subs) {
    try { await webpush.sendNotification(s.sub, JSON.stringify(payload), { TTL: 60 * 60 * 24, urgency: 'high' }); sent++; }
    catch (e) {
      if (e.statusCode === 404 || e.statusCode === 410) await rpc('bot_drop_sub', { p_token: token, p_endpoint: s.endpoint }).catch(() => {});
      else console.log('تعذّر إرسال إشعار لجهاز:', e.statusCode || e.message);
    }
  }
  console.log(`انرسل الإشعار لـ ${sent} جهاز.`);
  return sent;
}
