/** _channels.js: the names of the channels a conversation comes from, and where the inbox lives. */
import { fmt } from '../../kit.jsx';

export const INBOX = '/marketing/inbox';
const NAMES = {
  instagram: 'Instagram',
  facebook: 'Facebook',
  x: 'X',
  bluesky: 'Bluesky',
  threads: 'Threads',
  linkedin: 'LinkedIn',
  youtube: 'YouTube',
  google_business: 'Google Business',
  telegram: 'Telegram',
  reddit: 'Reddit',
  mastodon: 'Mastodon',
  whatsapp: 'WhatsApp',
  sms: 'Text message',
  line: 'LINE',
  wechat: 'WeChat',
  imessage: 'iMessage',
  email: 'E-mail',
  rcs: 'RCS',
  slack: 'Slack',
  tiktok: 'TikTok',
  discord: 'Discord',
};
export const channelName = (id) => NAMES[id] || fmt.words(id);
export const whoOf = (t) => t.contact_name || t.contact?.display_name || t.title || 'Someone';
