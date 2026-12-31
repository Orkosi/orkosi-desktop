'use strict';

const { APP_SCHEME } = require('./config');

// The OS default is global. Source, staged and automation launches must never
// redirect callbacks intended for the installed production bundle.
function protocolOwner(app, env, vars = process.env) {
  const production =
    app.isPackaged &&
    env.id === 'production' &&
    !vars.ORKOSI_DESKTOP_USER_DATA &&
    !vars.ORKOSI_DESKTOP_DEV_URL &&
    !vars.ORKOSI_DESKTOP_ORIGIN &&
    (!vars.ORKOSI_DESKTOP_ENV || vars.ORKOSI_DESKTOP_ENV === 'production');
  if (!production) return false;
  try {
    if (!app.isDefaultProtocolClient(APP_SCHEME)) app.setAsDefaultProtocolClient(APP_SCHEME);
    return app.isDefaultProtocolClient(APP_SCHEME);
  } catch {
    return false;
  }
}

function ensureBrowserReturn(app, env, vars = process.env) {
  if (vars.ORKOSI_DESKTOP_USER_DATA && ['127.0.0.1', 'localhost', '[::1]'].includes(new URL(env.origin).hostname)) return;
  if (!protocolOwner(app, env, vars))
    throw new Error(
      'This copy cannot receive browser sign-ins. Open the installed Orkosi app and set it as the default for orkosi links, or sign in with e-mail here.',
    );
}

module.exports = { protocolOwner, ensureBrowserReturn };
