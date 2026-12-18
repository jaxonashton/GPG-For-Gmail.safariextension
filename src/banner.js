// Shows a "new version available" notice on the extension's own pages.
import { api, send } from './browser-api.js';

const el = document.getElementById('update');
if (el) {
  send({ type: 'checkUpdate' }).then((res) => {
    if (!res || !res.available) return;
    el.textContent = '';
    const link = document.createElement('a');
    link.href = res.url;
    link.target = '_blank';
    link.rel = 'noopener';
    link.textContent = `GPGmail ${res.version} is available. Download it`;
    el.append(link);
    el.hidden = false;
  }).catch(() => {});
}
