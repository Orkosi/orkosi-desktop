/**
 * Product › Preview — the product as visitors see it: is it live, at which address, what was deployed there last, and
 * the template behind it. The site is shown as a picture Orkosi takes of it; to use it, it opens in the person's browser.
 *
 *   GET  /api/customer-apps/:app/hosting                                  the environments: state, address, last deploy
 *   GET  /api/customer-apps/:app/editor/project                           whether the project has a page at all
 *   POST /api/customer-apps/:app/hosting/environments/:env/pause|resume   (dev, prod)
 *   GET  /api/customer-apps/:app/site-shot?url=…&version=…&viewport=…     a picture of the site as it is now
 *   and the routes of the template: _template.jsx
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { useOrkosi } from '../../context.js';
import { Badge, Copy, Empty, Facts, Icon, Load, Out, Page, Panel, Picture, Tabs, fmt, useLoad } from '../../kit.jsx';
import { DeployBadge, addressOf, appPath, bare, commitTitle, envWords, openOut, triggerWords, withApp } from './_parts.jsx';
import { PauseButton } from './_environment.jsx';
import { TemplatePanel } from './_template.jsx';

/** The site as it looks now, on a computer or a phone. A site that cannot be photographed says so in its place. */
function SitePicture({ app, env, name }) {
  const [viewport, setViewport] = useState('desktop');
  // (Orkosi photographs the address it hosts, not the person's own domain; a new deploy is a new picture)
  const query = new URLSearchParams({
    url: env.url,
    viewport,
    ...(env.current_deployment?.commit_sha ? { version: env.current_deployment.commit_sha } : {}),
  });
  return (
    <Panel
      title="The site now"
      actions={
        <Tabs
          label="Screen"
          value={viewport}
          onChange={setViewport}
          items={[
            { id: 'desktop', label: 'Computer' },
            { id: 'tablet', label: 'Tablet' },
            { id: 'mobile', label: 'Phone' },
          ]}
        />
      }
    >
      <Picture
        src={`/api${appPath(app)}/site-shot?${query}`}
        alt={`${name} on a ${{ desktop: 'computer', tablet: 'tablet', mobile: 'phone' }[viewport]}`}
        className="pd-shot"
        fit="contain"
        fallback="No picture could be taken of the site right now. Open it in the browser to see it."
      />
    </Panel>
  );
}

function Environment({ app, env, label, noPage, reload }) {
  const words = envWords(env, label);
  const url = addressOf(env);
  const last = env?.current_deployment;
  return (
    <Panel label={label}>
      <div className="pd-env">
        <div className="pd-env-head">
          <h3>{words.title}</h3>
          <Badge tone={words.tone}>{env ? fmt.words(env.status) : 'Not set up'}</Badge>
        </div>
        {words.text && <p className="muted">{words.text}</p>}
        {env?.status === 'paused' && env.paused_reason && <p className="muted">{env.paused_reason}</p>}
        {noPage && words.tone === 'ok' && (
          <p className="muted">This project is an API or a service: it answers requests at its address and has no page to look at.</p>
        )}
        {url && (
          <div className="pd-bar">
            <span className="pd-address">
              <Out href={url}>{bare(url)}</Out>
            </span>
            <Copy text={url} label="Copy address" />
            {env.status === 'running' && !noPage && (
              <button type="button" className="btn btn-sm btn-primary" onClick={() => openOut(url)}>
                Open the site in the browser <Icon name="external-link" size={12} />
              </button>
            )}
            {env && <PauseButton app={app} env={env} label={label} onDone={reload} />}
          </div>
        )}
        <Facts
          items={[
            ['Last deploy', last && <DeployBadge status={last.status} />],
            ['What changed', last && commitTitle({ task_title: last.task_title, message: last.commit_message })],
            ['When', last && fmt.ago(last.finished_at || last.started_at || last.created_at)],
            ['Started by', last && triggerWords(last.trigger)],
            ['Health', env?.status === 'running' && env.health && env.health !== 'unknown' ? fmt.words(env.health) : null],
          ]}
        />
      </div>
    </Panel>
  );
}

function Preview({ app }) {
  const { product, go } = useOrkosi();
  const [which, setWhich] = useState('prod');
  const hosting = useLoad(() => api.get(`${appPath(app)}/hosting`).then(itemOf), [app.id], { every: 30000 });
  const project = useLoad(() => api.get(`${appPath(app)}/editor/project`).then(itemOf), [app.id]);
  const noPage = project.data?.project?.has_page === false;
  return (
    <Page
      hint={
        noPage
          ? 'This project is an API or a service: it has no page to preview. Development is where new work lands first.'
          : 'Your product as visitors see it. Development is where new work lands first.'
      }
      actions={
        <button type="button" className="btn" onClick={() => go('environments')}>
          <Icon name="layers" /> Environments
        </button>
      }
    >
      <Load
        state={hosting}
        isEmpty={(d) => !d?.environments?.length}
        empty={
          <Empty icon="monitor-play" title={`${product.name} is not online yet`}>
            The preview appears here as soon as an environment is live.
          </Empty>
        }
      >
        {(data) => {
          const env = data.environments.find((e) => e.env === which);
          const label = which === 'prod' ? 'Production' : 'Development';
          return (
            <>
              <Tabs
                label="Environment"
                value={which}
                onChange={setWhich}
                items={[
                  { id: 'prod', label: 'Production' },
                  { id: 'dev', label: 'Development' },
                ]}
              />
              <Environment app={app} env={env} label={label} noPage={noPage} reload={hosting.reload} />
              {env?.status === 'running' && env.url && !noPage && <SitePicture app={app} env={env} name={product.name} />}
            </>
          );
        }}
      </Load>
      <TemplatePanel app={app} />
    </Page>
  );
}

export default withApp(Preview);
