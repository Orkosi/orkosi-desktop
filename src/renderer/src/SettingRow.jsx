/**
 * SettingRow.jsx — one setting of the app: a short name, the sentence that explains it under the name, and its
 * control at the right. What is on or off is a switch.
 */

/** @param {{ name: any, help?: any, children: any }} props */
export function Setting({ name, help, children }) {
  return (
    <div className="setting">
      <div className="setting-words">
        <span className="setting-name">{name}</span>
        {help && <span className="setting-help">{help}</span>}
      </div>
      <div className="setting-control">{children}</div>
    </div>
  );
}

/** @param {{ label: string, checked: boolean, disabled?: boolean, onChange: (on: boolean) => void }} props */
export function Switch({ label, checked, disabled = false, onChange }) {
  return (
    <label className={`switch ${disabled ? 'is-off' : ''}`}>
      <input
        type="checkbox"
        role="switch"
        aria-label={label}
        checked={Boolean(checked)}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span className="switch-track" aria-hidden="true" />
    </label>
  );
}
