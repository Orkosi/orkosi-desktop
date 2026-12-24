/**
 * _doors.js — the doors of the overview, in the website's three groups and words, and the first connections. The
 * website's first door, its code editor, is not a page of the app: the door here is Code, where the product's files
 * are read; they are changed on this computer, in the Build place.
 */
export const DOORS = [
  {
    title: 'Your site',
    doors: [
      ['code', 'braces', 'Code', 'The files of your product, read here and changed on this computer'],
      ['preview', 'monitor-play', 'Preview', 'See it as your visitors do'],
      ['brand', 'palette', 'Brand kit', 'Logo, colours and type'],
      ['hosting', 'boxes', 'Hosting', 'Where your site runs and how it is doing'],
      ['hosting-domains', 'globe', 'Domain', 'Connect your own address'],
    ],
  },
  {
    title: 'Get customers',
    doors: [
      ['ads', 'target', 'Launch an ad', 'Create a campaign and see what it brings'],
      ['social', 'at-sign', 'Launch a post', 'Write, plan and publish to your accounts'],
      ['blog', 'newspaper', 'Write an article', 'Articles on your site, written or drafted for you'],
      ['email', 'mail', 'Open email', 'Your contacts, your campaigns and the address you send from'],
      ['seo', 'search', 'Check your SEO', 'Audit the site and track the keywords worth ranking for'],
      ['marketing-phone', 'phone', 'Phone number', 'Your business number, its calls and its texts'],
      ['marketing-brand-radar', 'scan-search', 'Brand radar', 'What is said about your business across the web'],
    ],
  },
  {
    title: 'Run the business',
    doors: [
      ['payments', 'credit-card', 'Payments', 'Connect your payment account'],
      ['bookings', 'calendar-days', 'Bookings', 'Your agenda and the page where clients book by themselves'],
      ['email-inbox', 'reply', 'Email inbox', "Replies and messages people send to your product's address"],
      ['user-chats', 'message-square', 'Customer chats', 'Messages from the people using your product'],
      ['marketing-inbox', 'inbox', 'Social inbox', 'Messages, comments and reviews from your social accounts and texts'],
      ['leads', 'contact', 'Leads', 'Messages visitors sent through the contact form of your site'],
      ['analytics-visitors', 'eye', 'Visitors', 'Who visits your site and where they come from'],
      ['integrations', 'plug', 'Integrations', 'Built-in services, your tools and channels'],
    ],
  },
];

/** `feature` and `step`: the setup step of the journey that is the connection. */
const link = (feature, step, page, icon, label, hint, todo) => ({ feature, step, page, icon, label, hint, todo });
export const LINKS = [
  link('social', 'account', 'social', 'at-sign', 'Social accounts', 'Instagram, Facebook, TikTok, LinkedIn and more: publish from here'),
  link(
    'email',
    'sender',
    'email-sender',
    'mail',
    'Email marketing',
    'Newsletters and campaigns, sent from here',
    'Set your sending address',
  ),
  link(
    'seo',
    'site',
    'seo',
    'search',
    'Organic SEO',
    'Your website on Google: an audit, your rankings and the keywords to win',
    'Add your website',
  ),
  link('seo', 'search_console', 'seo', 'chart-column', 'Google Search Console', 'The searches that bring people in'),
  link('blog', 'destination', 'blog', 'newspaper', 'Your blog', 'Where your articles are published', 'Connect your blog'),
  link('ads', 'account', 'ads', 'target', 'Ad accounts', 'Create campaigns and see what they bring'),
  link('phone', 'number', 'marketing-phone', 'phone', 'Phone number', 'A business number for calls and texts', 'Get a number'),
  link(
    'radar',
    'monitor',
    'marketing-brand-radar',
    'scan-search',
    'Brand mentions',
    'What is said about you across the web',
    'Say what to watch',
  ),
  link('hosting', 'domain', 'hosting-domains', 'globe', 'Your domain', 'The address people type'),
];
