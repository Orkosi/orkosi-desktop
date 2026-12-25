import { file, refuse } from './index.mjs';
const editor = '/customer-apps/:id/editor';
const canvas = '/creative/canvas/boards';
const memory = '/settings/preferences/memory';
const choices = [{ id: 'default', label: 'Default' }];
const white = (state) => ({
  settings: state.connectDesign,
  catalogue: {
    banners: choices,
    icons: choices,
    backgrounds: choices,
    button_texts: choices,
    texts: [{ key: 'title', label: 'Heading', max: 100 }],
  },
});
export const seed = () => ({
  parityMemory: [],
  parityStyle: { language: 'English', tone: 'neutral' },
  connectDesign: {
    welcome_always: false,
    app_title: 'Harbor Cafe',
    terms_url: null,
    privacy_url: null,
    design: {
      button: '',
      accent: '',
      radius: 8,
      banner: 'default',
      button_text: 'default',
      icon_one: 'default',
      icon_two: 'default',
      background: 'default',
    },
    texts: { title: 'Welcome' },
    redirect_origins: [],
  },
  sharedBoards: [],
  branchSettings: { branch_mode: 'ask', working_branch: null },
  sharedBranches: ['dev', 'main'],
  sharedFile: { path: 'index.html', content: '<h1>Welcome</h1>', sha: 'a'.repeat(40) },
});
export const routes = {
  ['POST ' + memory]: ({ body, state }) => {
    const item = { id: 'memory-1', text: body.text };
    state.parityMemory.push(item);
    return { data: { item, chat_memory: state.parityMemory } };
  },
  ['PATCH ' + memory + '/:id']: ({ body, state, params }) => {
    state.parityMemory.find((m) => m.id === params.id).text = body.text;
    return { data: { chat_memory: state.parityMemory } };
  },
  ['DELETE ' + memory + '/:id']: ({ state, params }) => {
    state.parityMemory = state.parityMemory.filter((m) => m.id !== params.id);
    return { data: { chat_memory: state.parityMemory } };
  },
  'GET /white-label/settings': ({ state }) => white(state),
  'PUT /white-label/settings': ({ body, state }) => {
    state.connectDesign = body;
    return white(state);
  },
  'POST /white-label/logo': ({ state }) => {
    state.connectDesign.logo_url = '/logo';
    return { settings: state.connectDesign };
  },
  'DELETE /white-label/logo': ({ state }) => {
    state.connectDesign.logo_url = null;
    return { settings: state.connectDesign };
  },
  'GET /referrals/summary': () => ({
    data: {
      code: 'REF-00ABCDEF',
      stats: { joined: 1, pending: 1, confirmed: 0, credits_earned: 0 },
      program: { enabled: true, friend_credits: 5, referrer_credits: 10 },
      referrals: [{ id: 1, friend: 'f***@test.org', status: 'pending', credits_awarded: 0 }],
    },
  }),
  'GET /settings/data-export': () => file('application/zip', 'archive.zip', 'sample'),
  'POST /auth/refresh/logout': ({ body, state }) => {
    state.endedAll = body.all_devices;
    return { success: true };
  },
  'GET /tools/registry': () => ({
    data: {
      tools: [
        {
          slug: 'word-count',
          name: 'Word count',
          category: 'text',
          short: 'Count the words in a paragraph.',
          kind: 'compute',
          compute: {
            inputs: [{ type: 'textarea', name: 'text', label: 'Paragraph', required: true }],
            output: [{ type: 'stats', fields: [{ key: 'count', label: 'Words' }] }],
          },
        },
      ],
    },
  }),
  'POST /tools/run/:slug': ({ body }) => ({ data: { result: { count: body.input.text.trim().split(/\s+/).length } } }),
  ['GET ' + canvas]: ({ state, query }) => ({ data: state.sharedBoards.filter((b) => b.product_slug === query.product_slug) }),
  ['POST ' + canvas]: ({ body, state }) => {
    const data = { id: 'board-1', items: 0, revision: 1, ...body };
    state.sharedBoards.push(data);
    return [201, { data }];
  },
  ['GET ' + canvas + '/:id']: ({ state, params }) => ({ data: state.sharedBoards.find((b) => b.id === params.id) }),
  ['PUT ' + canvas + '/:id']: ({ body, state, params }) => {
    const data = state.sharedBoards.find((b) => b.id === params.id);
    if (data.revision !== body.revision) throw refuse(409, 'STALE_REVISION', 'This board changed.');
    data.name = body.name;
    data.revision++;
    return { data };
  },
  ['DELETE ' + canvas + '/:id']: ({ state, params }) => {
    state.sharedBoards = state.sharedBoards.filter((b) => b.id !== params.id);
    return { data: { id: params.id, deleted: true } };
  },
  ['GET ' + editor + '/tree']: ({ query, state }) => ({
    data: { branch: query.branch, entries: [{ path: state.sharedFile.path, type: 'file', editable: true }] },
  }),
  ['GET ' + editor + '/settings']: ({ state }) => ({ data: { settings: state.branchSettings } }),
  ['PATCH ' + editor + '/settings']: ({ state, body }) => {
    state.branchSettings = { ...state.branchSettings, ...body };
    return { data: { settings: state.branchSettings } };
  },
  ['GET ' + editor + '/branches']: ({ state }) => ({
    data: { dev: 'dev', prod: 'main', branches: state.sharedBranches.map((name) => ({ name })) },
  }),
  ['POST ' + editor + '/branches']: ({ body, state }) => {
    state.sharedBranches.push(body.name);
    return [201, { data: { branch: { name: body.name, from: body.from } } }];
  },
  ['GET ' + editor + '/file']: ({ state }) => ({ data: state.sharedFile }),
  ['PUT ' + editor + '/file']: ({ state, body }) => {
    if (body.sha !== state.sharedFile.sha) throw refuse(409, 'FILE_CHANGED', 'This file changed on another device.');
    if (body.branch === 'main') throw refuse(403, 'PROTECTED_BRANCH', 'Read only.');
    state.lastCloudCommit = body;
    state.sharedFile = { path: body.path, content: body.content, sha: 'b'.repeat(40) };
    return [201, { data: { commit: { branch: body.branch }, file: state.sharedFile } }];
  },
};
