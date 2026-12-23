/**
 * _campaign-golive.jsx — the one question before a campaign spends, asked from the campaign's page and from its row
 * in the list. The server is asked what is true now (the account, who pays, the budget, what is missing), that is
 * said, and the same terms are sent back with the yes. `action`: 'publish', 'resume', or 'ads' (the ads a running
 * campaign does not have live yet: the publish with `force`, which leaves the running ads alone).
 *
 *   GET  /api/marketing/ads/campaigns/:id/go-live            the terms; `problems` is what to fix first
 *   POST /api/marketing/ads/campaigns/:id/publish | resume   `{ confirm, force? }`: starts spending, in steps
 */
import { api, itemOf } from '../../api.js';
import { Facts, Load, Modal, Skeleton, useAct, useLoad } from '../../kit.jsx';
import { money, networkWords, untilDone } from './_parts.jsx';

export default function GoLive({ campaign, action, count = 0, onClose, onDone }) {
  const network = networkWords(campaign.provider);
  const read = useLoad(() => api.get(`/marketing/ads/campaigns/${campaign.id}/go-live`), [campaign.id]);
  const { run, busy } = useAct();
  const terms = itemOf(read.data);
  const problems = (terms?.problems || []).map((p) => p.message);
  if (terms && !terms.account) problems.push('Connect an ad account under Ad accounts first.');
  const ready = terms && terms.ready !== false && !problems.length && !terms.refused;
  const b = terms?.budget || {};
  const path = action === 'ads' ? 'publish' : action;
  const body = action === 'ads' ? { confirm: terms?.confirm, force: true } : { confirm: terms?.confirm };
  const said =
    action === 'resume'
      ? `"${campaign.name}" is running again on ${network}.`
      : action === 'ads'
        ? `${count === 1 ? 'The ad is' : `The ${count} ads are`} live on ${network}.`
        : `"${campaign.name}" is live on ${network}. It can spend from now.`;
  const go = async () => {
    const send = () => api.post(`/marketing/ads/campaigns/${campaign.id}/${path}`, body);
    if (!(await run(() => untilDone(send), said))) {
      read.reload(); // (the terms changed since they were read: they are shown again)
      return;
    }
    onDone();
    onClose();
  };
  const title =
    action === 'resume'
      ? `Resume "${campaign.name}"?`
      : action === 'ads'
        ? `Put ${count === 1 ? 'the ad' : `${count} ads`} live on ${network}?`
        : `Publish "${campaign.name}" to ${network}?`;
  const yes = action === 'resume' ? 'Resume and start spending' : action === 'ads' ? 'Put them live' : 'Publish and start spending';
  return (
    <Modal title={title} onClose={onClose} onSubmit={go} yes={yes} busy={busy} disabled={!ready}>
      <Load state={read} skeleton={<Skeleton lines={4} />}>
        {() => (
          <>
            <Facts
              items={[
                ['Ad account', terms.account?.name || 'None'],
                [
                  'Budget',
                  b.daily_cents > 0
                    ? `${money(b.daily_cents, b.currency)} a day`
                    : b.lifetime_cents > 0
                      ? `${money(b.lifetime_cents, b.currency)} in total`
                      : 'None',
                ],
              ]}
            />
            <p className="muted">
              {terms.paid_from === 'credits'
                ? `Orkosi pays ${network} and you pay with your credits: each day the campaign runs, that day's budget is taken before the ads start, and you get back what they did not spend.`
                : `${network} bills you directly for what the ads spend. None of it is taken from your credits.`}
            </p>
            {ready ? (
              <p>
                <strong>
                  {action === 'ads'
                    ? 'The campaign is running: these ads spend from its budget as soon as you confirm.'
                    : 'It starts spending as soon as you confirm.'}
                </strong>
              </p>
            ) : (
              <div className="ad-problems" role="alert">
                <strong>{terms.refused?.message || 'Not ready to go live. Fix this first:'}</strong>
                <ul>
                  {problems.map((p) => (
                    <li key={p}>{p}</li>
                  ))}
                </ul>
              </div>
            )}
          </>
        )}
      </Load>
    </Modal>
  );
}
