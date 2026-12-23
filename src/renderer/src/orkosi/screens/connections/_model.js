/**
 * _model.js — the words of the Connections list: its families, what is connected on a page of its own, what each
 * messaging service asks for, and a state said in words. The website's own (pages/Marketing/connections, messaging).
 */
export const FAMILIES = [
  { id: 'social', label: 'Social media' },
  { id: 'ads', label: 'Ad accounts' },
  { id: 'messaging', label: 'Messaging' },
  { id: 'apps', label: 'Apps' },
  { id: 'reach', label: 'Email and phone' },
  { id: 'site', label: 'Website and search' },
  { id: 'business', label: 'Payments and bookings' },
  { id: 'assistants', label: 'Assistants' },
  { id: 'developers', label: 'Code and developers' },
];

/** What is connected on a page of its own: the row opens that page of the app. */
export const ELSEWHERE = [
  [
    'reach',
    'phone',
    'Phone number',
    'A number for calls and texts: buy one, or bring your own Twilio account.',
    'marketing-phone',
    'twilio call sms',
  ],
  [
    'reach',
    'shield-check',
    'Sending domain',
    'The domain your campaigns are sent from, proven by DNS records so your mail arrives signed.',
    'email-sender',
    'dkim spf dns',
  ],
  [
    'reach',
    'mail',
    'Outreach mailbox',
    'Your own mailbox for outreach: Gmail, Google Workspace, Fastmail, iCloud or any other.',
    'marketing-prospects',
    'gmail outlook imap',
  ],
  [
    'reach',
    'mail-open',
    'Your own e-mail provider',
    'The e-mails your products send leave through your own Amazon SES, SendGrid, Resend or SMTP account.',
    'settings:email-provider',
    'ses sendgrid smtp',
  ],
  [
    'site',
    'globe',
    'Your own domain',
    'The address of your site: connect a domain you already own, move one here, or buy one.',
    'hosting-domains',
    'dns url address',
  ],
  [
    'site',
    'search',
    'Google Search Console',
    'Connected per website, on the SEO page: clicks, impressions and the searches people find you with.',
    'seo',
    'google gsc',
  ],
  [
    'site',
    'radar',
    'Tracking pixels',
    'Meta, Google Ads, TikTok and the other ad networks are told about your conversions.',
    'ads-tracking',
    'pixel conversions',
  ],
  [
    'site',
    'newspaper',
    'WordPress, Webflow and other sites',
    'Articles you publish are sent to a site hosted elsewhere.',
    'blog',
    'ghost wix shopify blogger',
  ],
  [
    'site',
    'code-xml',
    'A website hosted elsewhere',
    'A site that is not hosted here gets the analytics, the chat, the blog and the cookie notice through one tag.',
    'install',
    'tag script embed',
  ],
  [
    'site',
    'cookie',
    'CookieScript',
    'Show the banner of your own CookieScript account instead of the built-in one.',
    'widget-cookie-consent',
    'consent gdpr banner',
  ],
  [
    'business',
    'credit-card',
    'Stripe',
    'Payments belong to one product: connect Stripe on its Payments page.',
    'payments',
    'checkout card payout',
  ],
  [
    'business',
    'calendar-days',
    'Google Calendar',
    'Each person of the team connects their own calendar: appointments are written to it.',
    'bookings',
    'agenda appointments',
  ],
  [
    'business',
    'map-pin',
    'Google Search and Maps',
    'A Book button on your business in Google Search and Maps.',
    'bookings',
    'reserve listing',
  ],
  [
    'business',
    'receipt',
    'InvoiceXpress',
    'Certified invoices from the till, issued in your own InvoiceXpress account.',
    'bookings',
    'invoice vat',
  ],
  [
    'business',
    'credit-card',
    'Stripe card reader',
    'A card reader at the counter: take a card payment for an appointment or a sale.',
    'bookings',
    'terminal pos till',
  ],
  [
    'assistants',
    'send',
    'Telegram',
    'Talk to your assistant on Telegram. Each person links their own account.',
    'settings:channels',
    'chat bot',
  ],
  [
    'developers',
    'github',
    'GitHub',
    'Where the code of your products is kept. Each person connects their own account, on their profile.',
    'settings:profile',
    'git repository',
  ],
  [
    'developers',
    'key-round',
    'API keys',
    'Keys for your own code and scripts, and the address another system calls to open a task.',
    'api-keys',
    'token sdk',
  ],
  ['developers', 'webhook', 'Webhooks', 'Your own server is told when something happens.', 'settings:webhooks', 'endpoint events'],
  [
    'developers',
    'variable',
    'Keys of other services',
    'The keys and addresses of any other service the code of your product calls.',
    'config-vars',
    'environment variables secrets',
  ],
].map(([family, icon, title, sub, page, words]) => ({ id: `${family}:${title}`, family, icon, title, sub, page, words }));

/** The messaging services: what they are for, how to get what they ask, and the fields. */
export const MESSAGING = {
  whatsapp: {
    label: 'WhatsApp',
    about: 'Answer customers who write to your WhatsApp Business number, and write to them first with a template.',
    site: ['Open Meta for Developers', 'https://developers.facebook.com/apps/'],
    steps: [
      'In your Meta app, open WhatsApp, then API Setup. Under your number you find the phone number ID and the WhatsApp Business Account ID.',
      'In Meta Business settings, open System users. Create a token that never expires for a user with full control of the WhatsApp account, with the two WhatsApp permissions.',
      'In the Meta app, open App settings, then Basic, and copy the app secret.',
    ],
    fields: [
      { key: 'phone_number_id', label: 'Phone number ID', hint: 'Only digits. It is not the phone number itself.' },
      { key: 'waba_id', label: 'WhatsApp Business Account ID', hint: 'Only digits. Shown next to the phone number ID.' },
      {
        key: 'access_token',
        label: 'Access token',
        hint: 'Use one that never expires, or the number stops working when it does.',
        secret: true,
      },
      { key: 'app_secret', label: 'App secret', hint: 'Proves that a message really comes from WhatsApp.', secret: true },
    ],
  },
  line: {
    label: 'LINE',
    about: 'Answer people who write to your LINE Official Account.',
    site: ['Open the LINE Developers Console', 'https://developers.line.biz/console/'],
    steps: [
      'In the LINE Developers Console, open the Messaging API channel of your LINE Official Account.',
      'On the Basic settings tab, copy the channel ID and the channel secret.',
    ],
    fields: [
      { key: 'channel_id', label: 'Channel ID', hint: 'Only digits.' },
      { key: 'channel_secret', label: 'Channel secret', hint: 'On the Basic settings tab of the channel.', secret: true },
    ],
  },
  wechat: {
    label: 'WeChat',
    about: 'Answer people who write to your WeChat Official Account. WeChat lets you reply for 48 hours after a person writes.',
    site: ['Open the WeChat platform', 'https://mp.weixin.qq.com/'],
    steps: [
      'You need a verified WeChat Service Account. Open Settings and development, then Basic configuration.',
      'Copy the developer ID (AppID) and the developer password (AppSecret). WeChat shows the AppSecret only once.',
    ],
    fields: [
      { key: 'app_id', label: 'AppID', hint: 'The developer ID of the account. It starts with wx.' },
      { key: 'app_secret', label: 'AppSecret', hint: 'The developer password of the account.', secret: true },
      {
        key: 'token',
        label: 'Token',
        hint: '3 to 32 letters and digits that you choose. Leave it empty and one is made for you.',
        optional: true,
      },
      {
        key: 'encoding_aes_key',
        label: 'EncodingAESKey',
        hint: 'Only when the account encrypts its messages.',
        secret: true,
        optional: true,
      },
    ],
  },
  imessage: {
    label: 'iMessage',
    about: 'Answer people who text your iMessage number, and write to them first. The number comes from your own Sendblue account.',
    site: ['Open the Sendblue dashboard', 'https://dashboard.sendblue.com/'],
    steps: ['In your Sendblue dashboard, open the API keys and copy the API key ID and the API secret key.'],
    fields: [
      { key: 'api_key_id', label: 'API key ID', hint: 'Sendblue calls it sb-api-key-id.', secret: true },
      { key: 'api_secret_key', label: 'API secret key', hint: 'Sendblue calls it sb-api-secret-key.', secret: true },
      {
        key: 'phone_number',
        label: 'Sendblue number',
        hint: 'With its country code. Leave it empty when the account has one number.',
        optional: true,
      },
    ],
  },
  slack: {
    label: 'Slack',
    about: 'Bring the channels of your team into the same inbox as your customers, and answer them from here.',
    site: ['Open your Slack apps', 'https://api.slack.com/apps'],
    steps: [
      'Create an app for your workspace (Create New App, From scratch).',
      'Under OAuth & Permissions, add these Bot Token Scopes: chat:write, channels:history, groups:history, im:history, mpim:history, channels:read, groups:read, im:read, mpim:read, users:read. Then choose Install to Workspace.',
      'Copy the Bot User OAuth Token from that page and the Signing Secret from Basic Information.',
      'After saving, you get an address: paste it under Event Subscriptions as the Request URL and subscribe to the bot events message.channels, message.groups, message.im and message.mpim.',
    ],
    fields: [
      { key: 'bot_token', label: 'Bot token', hint: 'It starts with xoxb-.', secret: true },
      { key: 'signing_secret', label: 'Signing secret', hint: 'Under Basic Information, App Credentials.', secret: true },
    ],
  },
};

const STATES = {
  active: ['Connected', 'ok'],
  connected: ['Connected', 'ok'],
  paused: ['Paused', 'warn'],
  expired: ['Login expired', 'bad'],
  error: ['Needs attention', 'bad'],
  pending: ['Finish setup', 'warn'],
  disabled: ['Switched off by the network', 'warn'],
  disconnected: ['Disconnected', 'muted'],
  saved_unverified: ['Saved, not checked', 'warn'],
};
/** A state as `[words, tone]`; `receiving` false: a messaging channel that is set up and gets nothing yet. */
export function stateOf(status, { receiving } = {}) {
  if (status === 'connected' && receiving === false) return ['Not receiving yet', 'warn'];
  return STATES[status] || ['Needs attention', 'warn'];
}

/** Every word typed is somewhere in the row. */
export const matches = (row, words) => {
  const text = [row.title, row.sub, row.words, FAMILIES.find((f) => f.id === row.family)?.label].filter(Boolean).join(' ').toLowerCase();
  return words
    .toLowerCase()
    .split(/\s+/)
    .every((w) => text.includes(w));
};
