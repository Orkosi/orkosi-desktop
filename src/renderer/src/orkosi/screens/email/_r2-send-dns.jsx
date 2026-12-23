/**
 * _r2-send-dns.jsx: the e-mail records of a domain bought here, as the server reports them (identity.managed_dns of
 * services/domains/email-records.js): what each record is for, whether we published it, and in plain words why one
 * was left alone. Nothing is editable here: the records are ours while the domain is used for e-mail.
 */
import { Badge, Icon, Panel } from '../../kit.jsx';
import { managedRecord, managedWords } from './_r2-send-model.js';
import './r2-send.css';

export function ManagedDns({ identity }) {
  const words = managedWords(identity);
  const rows = (identity.managed_dns || []).map(managedRecord);
  return (
    <Panel title={words.title} flush>
      <div className={`r2-dns-lead r2-tone-${words.tone}`}>
        <Icon name={words.tone === 'ok' ? 'circle-check' : words.tone === 'warn' ? 'clock' : 'circle-alert'} />
        <p className="em-sentence">{words.sentence}</p>
      </div>
      {rows.length ? (
        <ul className="r2-dns" aria-label="E-mail records of the domain">
          {rows.map((r, n) => (
            <li key={`${r.purpose}-${r.type}-${n}`} data-state={identity.managed_dns[n]?.state}>
              <div className="r2-dns-head">
                <span>
                  {r.purpose} <span className="muted">({r.type})</span>
                </span>
                <Badge tone={r.tone} status={identity.managed_dns[n]?.state}>
                  {r.state}
                </Badge>
              </div>
              <code className="r2-dns-name">{r.name}</code>
              {r.reason && <p className="r2-dns-reason">{r.reason}</p>}
            </li>
          ))}
        </ul>
      ) : (
        <p className="ok-none muted">The records are being published. Nothing to copy.</p>
      )}
    </Panel>
  );
}
