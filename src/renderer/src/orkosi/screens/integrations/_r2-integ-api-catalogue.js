/**
 * _r2-integ-api-catalogue.js — what the Orkosi API offers: what a program can call today and what opens next, each
 * area with what it does, who it is for, how it is paid and the key permissions it asks for. The website's
 * `lib/api-catalogue.js`, carried over as it is so both pages print the same rows. Pure: no React.
 */

/** Where the public API is mounted. */
export const API_BASE_PATH = '/api/v1/public';
/** The machine-readable document of the live API. */
export const API_OPENAPI_PATH = `${API_BASE_PATH}/openapi.json`;
/** The public docs page of the API. */
export const API_DOCS_SLUG = 'public-api';
/** The heading of that page's list of what opens next. */
export const API_SOON_ANCHOR = 'coming-soon';

/** How an area is paid. Only stated where the platform already says it; `null` = follows the plan, nothing to add. */
export const API_CHARGE_LABELS = Object.freeze({
  credits: 'Uses credits',
  free: 'No credits',
});

const NONE = Object.freeze([]);
const area = (row) => Object.freeze({ charge: null, docsAnchor: null, tags: NONE, paths: NONE, events: NONE, scopes: NONE, ...row });

/** Every area of the API, live first, in the order the pages print them. */
export const API_AREAS = Object.freeze([
  area({
    id: 'account',
    status: 'live',
    name: 'Sign up and identity',
    summary: 'Create an account and its first key in one call, then ask what a key may do and how many credits are left.',
    useCase: 'An onboarding flow or an AI assistant that opens an account for a person.',
    tags: ['account'],
    docsAnchor: 'signup',
  }),
  area({
    id: 'products',
    status: 'live',
    name: 'Products',
    summary: 'Create a product, read its status, its analytics and its revenue by source, then pause or archive it.',
    useCase: 'An agency that runs its client sites from its own tool.',
    tags: ['products'],
    scopes: ['products:read', 'products:write'],
    docsAnchor: 'products',
  }),
  area({
    id: 'tasks',
    status: 'live',
    name: 'Tasks',
    summary: 'Open a work order on a product, follow it, approve or answer it when it waits for you, and read its report.',
    useCase: 'A support desk or a backlog tool that turns a request into shipped work.',
    charge: 'credits',
    tags: ['tasks'],
    scopes: ['tasks:read', 'tasks:write'],
    docsAnchor: 'tasks',
  }),
  area({
    id: 'workspace',
    status: 'live',
    name: 'Workspace actions',
    summary:
      'What the assistant in the app can do: brand kit, deploy status, build log, analytics, team, contacts, support inbox and blog.',
    useCase: 'Your own assistant or back office doing the daily work of a workspace.',
    tags: ['workspace'],
    scopes: ['workspace:read', 'workspace:write'],
    docsAnchor: 'actions',
  }),
  area({
    id: 'agents',
    status: 'live',
    name: 'Agents, protocols and runs',
    summary: 'Create agents and their templates, run a protocol and read every run.',
    useCase: 'A team that starts its own agents on a schedule and audits what they did.',
    tags: ['agents', 'templates', 'protocols', 'runs'],
    scopes: ['agents:read', 'agents:write', 'protocols:read', 'protocols:write', 'monitoring:read'],
  }),
  area({
    id: 'companies',
    status: 'live',
    name: 'Companies and members',
    summary: 'List and create companies, and add or remove their members.',
    useCase: 'A staff directory that keeps who has access in step with who works there.',
    tags: ['companies'],
    scopes: ['products:read', 'products:write', 'teams:read', 'teams:write'],
  }),
  area({
    id: 'billing',
    status: 'live',
    name: 'Credits and spend',
    summary: 'Read the credit balance, the charges per task and the spend summary of the workspace.',
    useCase: 'A finance sheet or a client invoice that needs the cost of each piece of work.',
    tags: ['billing'],
    scopes: ['billing:read'],
  }),
  area({
    id: 'tools',
    status: 'live',
    name: 'Free tools',
    summary: 'Run the free tools of the public site (SEO, text, data, developer, business) from a program.',
    useCase: 'A script or an assistant that needs a quick check without starting a task.',
    charge: 'free',
    tags: ['tools'],
    scopes: ['products:read'],
  }),
  area({
    id: 'social',
    status: 'live',
    name: 'Social publishing',
    summary: 'Draft, schedule and publish posts to the social accounts of the workspace, then read how each post did.',
    useCase: 'A content tool or a script that posts for a business without anyone opening the app.',
    charge: 'credits',
    tags: ['social'],
    scopes: ['social:read', 'social:write'],
    docsAnchor: 'social',
  }),
  area({
    id: 'ads',
    status: 'live',
    name: 'Ads',
    summary: 'Create Meta campaigns with their audiences, ads and creatives, put them live, pause them and read the spend.',
    useCase: 'A reporting sheet or a tool that starts and stops campaigns by its own rules.',
    charge: 'credits',
    tags: ['ads'],
    scopes: ['ads:read', 'ads:write'],
    docsAnchor: 'ads',
  }),
  area({
    id: 'radar',
    status: 'live',
    name: 'Brand radar',
    summary: 'Read what is said about a business on the web, Reddit and X, the harmful mentions marked, and who is behind each website.',
    useCase: 'A support or reputation tool that opens a ticket the moment a harmful mention appears.',
    charge: 'credits',
    tags: ['radar'],
    scopes: ['radar:read', 'radar:write'],
    docsAnchor: 'radar',
  }),
  area({
    id: 'bookings',
    status: 'live',
    name: 'Bookings',
    summary: 'Read the services and free times of a booking page, book a client into a free time, and move or cancel an appointment.',
    useCase: 'A phone assistant, a reception system or a website of your own that books into the same agenda.',
    tags: ['bookings'],
    scopes: ['bookings:read', 'bookings:write'],
    docsAnchor: 'bookings',
  }),
  area({
    id: 'mcp',
    status: 'live',
    name: 'MCP server',
    summary: 'The same API as tools for Claude, ChatGPT, Cursor or any assistant that speaks MCP.',
    useCase: 'A person who wants to run their products from the assistant they already use.',
    tags: ['mcp'],
    docsAnchor: 'mcp',
  }),
  area({
    id: 'creative-images',
    status: 'soon',
    name: 'Images by API',
    summary: 'Ask for an image by what it is for and get the finished file in the brand of your product, with the price quoted first.',
    useCase: 'A shop or a marketing tool that needs on-brand pictures for every listing or post.',
    charge: 'credits',
    paths: ['/creative/images', '/creative/images/estimate', '/creative/images/{id}'],
    scopes: ['creative:read', 'creative:write'],
  }),
  area({
    id: 'creative-videos',
    status: 'soon',
    name: 'Videos by API',
    summary:
      'Ask for a finished video (from text, from an image, a social short or an ad) and get the file with its captions and posting copy.',
    useCase: 'A content or ads team that turns a product catalogue into videos without opening a studio.',
    charge: 'credits',
    paths: ['/creative/videos', '/creative/videos/estimate', '/creative/videos/{id}', '/creative/videos/{id}/cancel'],
    scopes: ['creative:read', 'creative:write'],
  }),
  area({
    id: 'creative-controls',
    status: 'soon',
    name: 'Webhooks and a spend limit per key',
    summary: 'A signed call to your address when a result is ready or has failed, and a monthly limit on what one key may spend.',
    useCase: 'A product that runs unattended and must never spend more than its budget.',
    events: ['creative.image.completed', 'creative.image.failed', 'creative.video.completed', 'creative.video.failed'],
  }),
]);

/** Area id → area. */
export const API_AREA_BY_ID = Object.freeze(Object.fromEntries(API_AREAS.map((a) => [a.id, a])));

/** @param {'live'|'soon'} status @returns the areas in that state, in page order */
export const areasByStatus = (status) => API_AREAS.filter((a) => a.status === status);

/**
 * The creative API as the server answered it for this workspace (GET /settings/api-keys/scopes → `creative`): open
 * for it before everyone, with the permissions a key can be given; else null and the areas stay "soon".
 */
export function creativeAccessOf(form) {
  const creative = form?.creative;
  const named = Array.isArray(creative?.scopes) ? creative.scopes.filter((s) => typeof s === 'string' && s) : [];
  return creative?.open === true && named.length > 0 ? { ...creative, scopes: named } : null;
}

/** "13 areas you can call today and 3 coming soon" (or "in early access"). */
export function summaryLine(earlyAccess = false) {
  const live = areasByStatus('live').length;
  const soon = areasByStatus('soon').length;
  return `${live} area${live === 1 ? '' : 's'} you can call today and ${soon} ${earlyAccess ? 'in early access' : 'coming soon'}.`;
}
