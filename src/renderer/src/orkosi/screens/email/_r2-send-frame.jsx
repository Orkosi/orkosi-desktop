/**
 * _r2-send-frame.jsx: an e-mail as the recipient gets it, drawn by the server in the product's brand. The customer's
 * brand is painted ONLY inside this sandboxed frame (no script, no form, no navigation, no same-origin reach); the
 * page around it stays Orkosi's. The frame is for the kit's own e-mails, drawn by our server from the product's brand
 * file: a message a stranger wrote is still read as text (_parts.jsx).
 */
import { Icon } from '../../kit.jsx';
import './r2-send.css';

export const DEVICES = [
  { id: 'desktop', label: 'Computer', icon: 'monitor' },
  { id: 'phone', label: 'Phone', icon: 'smartphone' },
];

/** Computer or phone width for the frame. */
export function DeviceSwitch({ value, onChange }) {
  return (
    <span className="r2-segments" role="group" aria-label="Screen size">
      {DEVICES.map((d) => (
        <button key={d.id} type="button" aria-pressed={value === d.id} onClick={() => onChange(d.id)}>
          <Icon name={d.icon} size={13} /> {d.label}
        </button>
      ))}
    </span>
  );
}

/** The drawn e-mail: its subject over the frame. `html` is the server's whole document. */
export function MailFrame({ title, subject, html, device = 'desktop' }) {
  return (
    <div className="r2-frame-wrap">
      {subject && (
        <p className="r2-frame-subject">
          <span className="muted">Subject: </span>
          <strong>{subject}</strong>
        </p>
      )}
      <iframe title={title} sandbox="" srcDoc={html || ''} className="r2-frame" data-device={device} data-testid="kit-preview-frame" />
    </div>
  );
}
