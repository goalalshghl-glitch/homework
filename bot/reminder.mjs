// تذكير ترتيب الجدول (السبت إلى الأربعاء، الساعة ٨:٣٩ الليل)
import { need, rpc, notifyAll } from './lib.mjs';

const token = need('BOT_TOKEN');
const ctx = await rpc('bot_context', { p_token: token });
await notifyAll(token, ctx, {
  title: 'لا تنسى ترتب الجدول 📚',
  body: 'جهّز شنطتك وكتب بكرة، وشيك على واجباتك.',
  url: 'index.html#timetable',
  tag: 'tt-reminder'
});
