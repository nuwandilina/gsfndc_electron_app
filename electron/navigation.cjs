function resolveAppUrl({ applicationUrl, development = false }) {
  const value = applicationUrl || (development ? 'http://localhost:5173' : '');
  if (!value) {
    throw new Error('Set applicationUrl in electron/app-config.json before packaging, or set WMS_APP_URL to your hosted HTTPS application URL.');
  }

  const url = new URL(value);
  const loopback = ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
  if (url.username || url.password) {
    throw new Error('The application URL must not contain credentials.');
  }
  if (url.protocol !== 'https:' && !(development && loopback && url.protocol === 'http:')) {
    throw new Error('The application URL must use HTTPS. HTTP is allowed only for localhost during development.');
  }
  return url.href;
}

function isAppNavigation(target, applicationUrl) {
  try {
    const url = new URL(target);
    return !url.username && !url.password && url.origin === new URL(applicationUrl).origin;
  } catch {
    return false;
  }
}

module.exports = { resolveAppUrl, isAppNavigation };
