/** _setup.js — the words of a product's setup: its stages, where it stands, how long a stage takes. */
import { fmt } from '../../kit.jsx';

/** The stages in their order: what each one is called, does, and is for. */
export const STAGES = [
  [
    'database',
    'Database',
    'Creating your database',
    'Your product keeps its own data here: accounts, content, orders. No other product can read it.',
  ],
  [
    'code_repo',
    'Code repository',
    'Creating the code repository from your template',
    "Your product's code lives in its own repository. Every task you ask for later is a change to it, with history.",
  ],
  ['website_copy', 'Website copy', 'Copying your website', 'The pages of your website, brought over to your product.'],
  ['s3_storage', 'File storage', 'Preparing file storage', 'A place for your files: images, uploads and exports.'],
  ['dns', 'Web address', 'Registering the web address', 'The address people type to reach your product.'],
  ['hosting', 'Hosting', 'Building and deploying your app', 'The servers that run your product. This is the longest step.'],
  [
    'env_vars',
    'Configuration',
    'Writing the configuration',
    'The settings your product needs to run: your brand, its address and its keys.',
  ],
  ['verify', 'Verification', 'Verifying the deployment', 'We open your product the way a visitor would and check that every page answers.'],
  ['activate', 'Activation', 'Activating your product', 'Your product is switched on at its address.'],
].map(([key, label, doing, why]) => ({ key, label, doing, why }));

/** 95 → "1 min 35 s" */
export function lasted(seconds) {
  const s = Math.max(0, Math.round(Number(seconds) || 0));
  if (s < 60) return `${s} s`;
  const m = Math.floor(s / 60);
  if (m < 60) return s % 60 && m < 10 ? `${m} min ${s % 60} s` : `${m} min`;
  return `${Math.floor(m / 60)} h ${m % 60} min`;
}
const between = (from, to) => (from && to ? (new Date(to).getTime() - new Date(from).getTime()) / 1000 : null);

/** The stages of this setup: the ones that never apply to it are left out. */
export function stagesOf(status) {
  const usual = status.eta?.per_step || {};
  return STAGES.map((stage) => ({ ...stage, ...(status.steps?.[stage.key] || { status: 'pending' }), label: stage.label }))
    .filter(
      (s) => !(s.key === 'website_copy' && ['skipped', 'pending'].includes(s.status)) && !(s.status === 'done' && s.details?.deferred_to),
    )
    .map((s) => ({ ...s, line: lineOf(s, usual[s.key]) }));
}
function lineOf(step, usual) {
  if (step.status === 'done') {
    const took = between(step.started_at, step.completed_at);
    return `Finished ${fmt.time(step.completed_at)}${took !== null && took >= 0 ? `, took ${lasted(took)}` : ''}`.trim();
  }
  if (step.status === 'failed') return step.error || 'This step did not finish.';
  if (step.status === 'skipped') return 'Not needed for this product.';
  const seconds = Number(usual);
  const about = seconds > 0 ? ` Usually about ${lasted(seconds)}.` : '';
  return step.status === 'running' ? `${step.doing}.${about}` : `${step.why}${about}`;
}
export const STAGE_LOOK = {
  done: { icon: 'circle-check', tone: 'ok', word: 'Done' },
  running: { icon: 'loader-circle', tone: 'info', word: 'In progress' },
  failed: { icon: 'circle-alert', tone: 'bad', word: 'Failed' },
  skipped: { icon: 'circle', tone: '', word: 'Skipped' },
  pending: { icon: 'circle', tone: '', word: 'Waiting' },
};

/** Where the setup stands, in one word and one sentence. */
export function standing(status) {
  const setup = status.setup || {};
  if (status.provisioning_status === 'done' || setup.state === 'done')
    return { word: 'Live', tone: 'ok', line: 'Setup finished. Your app is live.', done: true };
  if (setup.cancelled) return { word: 'Cancelled', tone: 'bad', line: setup.message || 'The copy of your website was cancelled.' };
  if (status.paused) return { word: 'Paused', tone: 'warn', line: status.paused.note || setup.message || 'The setup is paused.' };
  if (setup.state === 'failed' || status.provisioning_status === 'failed')
    return { word: 'Failed', tone: 'bad', line: setup.message || setup.reason || 'The setup did not finish.', stopped: true };
  if (setup.state === 'retrying')
    return {
      word: 'Retrying',
      tone: 'warn',
      line: `Orkosi retries by itself${setup.retry_at ? ` at ${fmt.time(setup.retry_at)}` : ''}. Nothing to do on your side.`,
      moving: true,
    };
  if (setup.state === 'queued_stuck')
    return { word: 'Delayed', tone: 'warn', line: setup.message || 'The setup waits longer than usual to begin.', moving: true };
  if (status.provisioning_status === 'running') {
    const left = Number(status.eta?.remaining_seconds);
    return {
      word: 'In progress',
      tone: 'info',
      line: `${status.current_step?.doing || 'Setting up your product'}.${left > 0 ? ` About ${lasted(left)} left.` : ''}`,
      moving: true,
    };
  }
  if (setup.state === 'queued')
    return {
      word: 'Queued',
      tone: 'warn',
      line: status.queue_position > 0 ? `Waiting for a setup slot, number ${status.queue_position} in line.` : 'Waiting for a setup slot.',
      moving: true,
    };
  return { word: 'Not started', tone: 'muted', line: 'Setup starts automatically when the product is launched.' };
}

export const RUN_WORDS = {
  succeeded: ['Finished', 'ok'],
  done: ['Finished', 'ok'],
  failed: ['Did not finish', 'bad'],
  running: ['Running', 'info'],
};
export const FIRST_TASK = {
  done: ['Done', 'ok'],
  running: ['Being built', 'info'],
  in_progress: ['Being built', 'info'],
  stopped: ['Stopped', 'bad'],
  waiting: ['Waiting', 'muted'],
  listed: ['Yours to start', 'muted'],
};

/** Where in the app a step of the launch list is done: by the step itself, else by the website's section. */
const STEP_PAGES = {
  domain: 'hosting-domains',
  payments: 'payments',
  first_deploy: 'deploys',
  analytics: 'analytics-visitors',
  logo: 'brand',
};
const SECTION_PAGES = {
  hosting: 'hosting',
  payments: 'payments',
  dashboard: 'dashboard',
  brand: 'brand',
  domains: 'hosting-domains',
  deploy: 'deploys',
};
export function placeOfStep(item) {
  if (item.task_id) return ['tasks', { task: Number(item.task_id) }];
  if (item.kind === 'task' && item.status !== 'done') return null;
  const page = STEP_PAGES[item.key] || SECTION_PAGES[item.section];
  return page ? [page] : null;
}
