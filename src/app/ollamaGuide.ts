import { h, clear } from '../ui/dom';
import { toast } from '../ui/overlays';

/**
 * Step-by-step Ollama setup, for Windows, Mac and Linux, with commands to copy.
 * Only models whose licence allows this use are suggested (Qwen: Apache 2.0).
 */

type OS = 'windows' | 'mac' | 'linux';

function guessOS(): OS {
  const p = `${navigator.platform} ${navigator.userAgent}`.toLowerCase();
  if (/win/.test(p)) return 'windows';
  if (/mac|iphone|ipad/.test(p)) return 'mac';
  return 'linux';
}

/** A suggested model for this computer. Browsers only say "at least 8 GB" at most, so it's a rough guide. */
export function suggestModel(memGB = (navigator as any).deviceMemory as number | undefined): { model: string; why: string } {
  if (memGB !== undefined && memGB < 8) return { model: 'qwen3:1.7b', why: 'This computer seems to have less than 8 GB of memory, so a small model is best.' };
  return { model: 'qwen3:4b', why: 'A good start for most laptops. With 16 GB of memory or more, qwen3:8b is smarter.' };
}

function cmd(text: string) {
  const code = h('code', { style: 'flex:1;white-space:pre-wrap;word-break:break-all' }, text);
  return h('div', { class: 'cmd', style: 'display:flex;gap:8px;align-items:flex-start;background:var(--surface-2);border-radius:8px;padding:8px 10px;margin:6px 0' },
    code,
    h('button', {
      class: 'btn ghost',
      style: 'height:28px;padding:0 8px;flex:none',
      onclick: () => navigator.clipboard.writeText(text).then(() => toast('Copied'), () => toast('Select the text and copy it')),
    }, 'Copy'));
}

export function ollamaGuide(origin: string, onModel: (m: string) => void) {
  let os = guessOS();
  const pick = suggestModel();
  const body = h('div');
  const tabs = h('div', { class: 'seg', style: 'margin:8px 0' });
  const li = (...kids: any[]) => h('li', { style: 'margin-bottom:8px' }, ...kids);

  const render = () => {
    clear(tabs);
    for (const [id, label] of [['windows', 'Windows'], ['mac', 'Mac'], ['linux', 'Linux']] as [OS, string][]) {
      tabs.append(h('button', { class: os === id ? 'active' : '', onclick: () => { os = id; render(); } }, label));
    }
    clear(body);
    const memHow = os === 'windows' ? 'Settings → System → About, next to “Installed RAM”'
      : os === 'mac' ? 'Apple menu → About This Mac, next to “Memory”'
        : 'run free -h in a terminal and look at “Mem: total”';
    const install = os === 'linux'
      ? [li('Install Ollama (free). Open a terminal and run:', cmd('curl -fsSL https://ollama.com/install.sh | sh'))]
      : [li('Download Ollama (free) from ', h('a', { href: 'https://ollama.com/download', target: '_blank', rel: 'noopener' }, 'ollama.com/download'), ' and install it like any other app.')];
    const allow = os === 'windows'
      ? li('Let this website talk to Ollama. Open the Start menu, search for “Edit environment variables for your account”, press New, and add:',
        cmd('OLLAMA_ORIGINS'), 'with the value', cmd(origin), 'Then quit Ollama (right-click its icon by the clock → Quit) and open it again.')
      : os === 'mac'
        ? li('Let this website talk to Ollama. In Terminal, run this, then quit Ollama (menu bar icon → Quit) and open it again:',
          cmd(`launchctl setenv OLLAMA_ORIGINS "${origin}"`), h('span', { class: 'help' }, 'After a restart of the Mac, run it again.'))
        : li('Let this website talk to Ollama. Run these three lines (they ask for your password):',
          cmd(`sudo mkdir -p /etc/systemd/system/ollama.service.d\nprintf '[Service]\\nEnvironment="OLLAMA_ORIGINS=${origin}"\\n' | sudo tee /etc/systemd/system/ollama.service.d/website.conf\nsudo systemctl daemon-reload && sudo systemctl restart ollama`),
          h('span', { class: 'help' }, 'This keeps working after a restart.'));
    body.append(h('ol', { style: 'margin:4px 0 0;padding-left:20px;font-size:13.5px;line-height:1.55;color:var(--text-2)' },
      ...install,
      li('Get a model. ', pick.why, ' (To see your memory: ', memHow, '.)', cmd(`ollama pull ${pick.model}`),
        h('button', { class: 'btn ghost', style: 'height:28px;padding:0 8px', onclick: () => onModel(pick.model) }, `Use ${pick.model} here`)),
      allow,
      li('Press Connect above. If the browser asks to let this site use devices on your local network, choose Allow: that is how it reaches Ollama on your computer.'),
      li('Safari may refuse to reach Ollama from a website. If so, use Chrome, Edge or Firefox.'),
    ));
  };
  render();
  return h('div', null, tabs, body);
}
