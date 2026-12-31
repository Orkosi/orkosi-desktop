/** The status route sends { kind, text, since }. Older servers send a string. */
export function progressText(progress) {
  const doing = progress?.doing_now;
  const text = typeof doing === 'string' ? doing : doing?.text;
  if (typeof text === 'string' && text.trim()) return text.trim();
  const step = progress?.step_label;
  return typeof step === 'string' ? step.trim() : '';
}
