/**
 * _hosting-size.jsx — how much memory and speed one environment has, and changing it.
 *
 *   GET    /api/hosting/environments/:id/sizes   { current, plan_default, sizes, billing }
 *   PUT    /api/hosting/environments/:id/size    { step }
 *   DELETE /api/hosting/environments/:id/size    back to the size of the plan
 */
import { useState } from 'react';
import { api, itemOf } from '../../api.js';
import { Badge, Facts, Load, Modal, Panel, fmt, useAct, useConfirm, useLoad } from '../../kit.jsx';
import { Btn, useCanManage } from './_parts.jsx';
import { envWord } from './_words.js';

const memory = (mb) => (mb ? fmt.bytes(mb * 1024 * 1024) : '');
const month = (cents, currency) => (cents ? `${fmt.money(cents, currency)} a month` : 'Included in your plan');
const about = (size) =>
  [
    memory(size.memory_mb),
    size.speed_factor ? `${size.speed_factor}x speed` : size.cpu_count ? `${size.cpu_count} CPU` : '',
    size.always_on || size.warm_instances ? 'always awake' : '',
  ]
    .filter(Boolean)
    .join(', ');

export function Size({ env }) {
  const can = useCanManage();
  const { run, busy } = useAct();
  const [confirm, asking] = useConfirm();
  const [choosing, setChoosing] = useState(false);
  const [step, setStep] = useState(null);
  const state = useLoad(async () => itemOf(await api.get(`/hosting/environments/${env.id}/sizes`)), [env.id]);

  const change = async (data) => {
    const size = data.sizes.find((s) => s.step === step);
    const currency = data.billing?.currency;
    setChoosing(false);
    const pay = size.month_already_charged
      ? 'This month is already paid for.'
      : `${month(size.monthly_price_cents, currency)}, taken from your balance. The first charge is now and is for the whole month; it is not given back if you change the size again.`;
    if (
      !(await confirm({
        title: `Change ${envWord(env.env)} to ${size.name}?`,
        body: `${about(size)}. ${size.monthly_price_cents ? pay : ''} The site stays up while it changes.`,
        yes: 'Change the size',
      }))
    )
      return;
    if (await run(() => api.put(`/hosting/environments/${env.id}/size`, { step }), 'The size is changed.')) state.reload();
  };
  const back = async (data) => {
    if (
      !(await confirm({
        title: 'Go back to the size of your plan?',
        body: `${envWord(env.env)} gets ${memory(data.plan_default?.memory_mb)} of memory. The monthly charge for the larger size stops; what is paid for this month is not given back.`,
        yes: 'Go back',
      }))
    )
      return;
    if (await run(() => api.del(`/hosting/environments/${env.id}/size`), 'Back to the size of your plan.')) state.reload();
  };

  return (
    <Panel title="Size" hint="More memory and speed for a product that needs it.">
      {asking}
      <Load state={state}>
        {(data) => (
          <div className="ok-stack">
            <Facts
              items={[
                ['Now', data.current?.is_plan_default ? 'The size of your plan' : data.current?.size?.name || data.current?.step],
                ['Memory', memory(data.current?.memory_mb)],
                ['Speed', data.current?.speed_factor ? `${data.current.speed_factor}x` : ''],
                ['Price', month(data.current?.monthly_price_cents, data.billing?.currency)],
              ]}
            />
            {can && (
              <div className="row">
                <Btn
                  icon="cpu"
                  busy={busy}
                  onClick={() => {
                    setStep(data.current?.step || null);
                    setChoosing(true);
                  }}
                >
                  Change the size
                </Btn>
                {!data.current?.is_plan_default && (
                  <Btn busy={busy} onClick={() => back(data)}>
                    Back to the size of my plan
                  </Btn>
                )}
              </div>
            )}
            {choosing && (
              <Modal
                title={`The size of ${envWord(env.env)}`}
                onClose={() => setChoosing(false)}
                onSubmit={() => change(data)}
                yes="Continue"
                disabled={!step || step === data.current?.step}
                wide
              >
                <fieldset className="ho-choices" aria-label="Size">
                  {data.sizes.map((s) => {
                    const off = !s.allowed || !s.available;
                    return (
                      <label key={s.step} className={`ho-choice ${step === s.step ? 'is-on' : ''} ${off ? 'is-off' : ''}`}>
                        <input
                          type="radio"
                          name="size"
                          value={s.step}
                          checked={step === s.step}
                          disabled={off}
                          onChange={() => setStep(s.step)}
                        />
                        <span>
                          <strong>{s.name}</strong> {s.current && <Badge tone="ok">Now</Badge>}
                          <small>{about(s)}</small>
                          {off && (
                            <small>
                              {s.unavailable_reason ||
                                (s.plans?.length ? `With the ${s.plans.map((p) => p.name).join(' or ')} plan` : 'Not in your plan')}
                            </small>
                          )}
                        </span>
                        <span>{month(s.monthly_price_cents, data.billing?.currency)}</span>
                      </label>
                    );
                  })}
                </fieldset>
              </Modal>
            )}
          </div>
        )}
      </Load>
    </Panel>
  );
}
