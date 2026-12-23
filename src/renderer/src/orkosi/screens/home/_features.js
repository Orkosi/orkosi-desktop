/**
 * _features.js — the big features of the plan in the website's words: the page of each, and for every step of its
 * setup (the ids are the server's) `[what it is once done, what the button that does it says, its own page]`.
 */
export const FEATURES = {
  hosting: {
    title: 'Hosting',
    page: 'hosting',
    steps: {
      site: ['A website on Orkosi', 'Add your website'],
      live: ['Live for visitors', 'Finish the launch', 'launch-readiness'],
      domain: ['Your own domain', 'Connect your domain', 'hosting-domains'],
    },
  },
  seo: {
    title: 'SEO',
    page: 'seo',
    steps: {
      site: ['Website added', 'Add your website'],
      audit: ['First audit run', 'Run the first audit'],
      keywords: ['Keywords tracked', 'Track your keywords'],
      article: ['First article written from a keyword', 'Write an article from a keyword'],
      search_console: ['Search Console connected', 'Connect Search Console'],
    },
  },
  blog: {
    title: 'Blog',
    page: 'blog',
    steps: {
      article: ['First article written', 'Write the first article'],
      destination: ['A place to publish', 'Connect your blog'],
      published: ['First article published', 'Publish an article'],
    },
  },
  social: {
    title: 'Social media',
    page: 'social',
    steps: {
      account: ['Account connected', 'Connect an account'],
      scheduled: ['First post planned', 'Plan the first post'],
      published: ['First post published', 'Publish a post'],
    },
  },
  ads: {
    title: 'Ads',
    page: 'ads',
    steps: {
      account: ['Ad account connected', 'Connect an ad account'],
      campaign: ['First campaign created', 'Create a campaign'],
      running: ['A campaign running', 'Start a campaign'],
    },
  },
  phone: {
    title: 'Phone number',
    page: 'marketing-phone',
    steps: { number: ['Number chosen', 'Get a number'], call: ['First call received', 'Open phone numbers'] },
  },
  email: {
    title: 'Email',
    page: 'email',
    steps: {
      sender: ['Sending address verified', 'Verify your address', 'email-sender'],
      contacts: ['Contacts added', 'Add your contacts', 'email-contacts'],
      sent: ['First campaign sent', 'Send a campaign', 'email-campaigns'],
    },
  },
  radar: {
    title: 'Brand radar',
    page: 'marketing-brand-radar',
    steps: {
      monitor: ['Brand and website watched', 'Say what to watch'],
      scan: ['First scan run', 'Run the first scan'],
      reviewed: ['First mention reviewed', 'Review a mention'],
    },
  },
};
