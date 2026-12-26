import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { expect } from '@playwright/test';

/** Where Chrome is installed, as Playwright does not say. */
function installedChrome(): string {
  const { PROGRAMFILES, LOCALAPPDATA } = process.env;
  const windows = [PROGRAMFILES, process.env['PROGRAMFILES(X86)'], LOCALAPPDATA].map((dir) => `${dir}/Google/Chrome/Application/chrome.exe`);
  const others = ['/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', '/opt/google/chrome/chrome'];
  const found = [...windows, ...others].find((path) => existsSync(path));
  if (!found) throw new Error('Google Chrome is not installed');
  return found;
}

/**
 * One player's Chrome as it is without Playwright, which makes every page believe that it is in view and has the focus.
 * Here a tab is truly hidden when another one is opened in front of it: Chrome tells the page, stops its frames and
 * slows its timers. So it is spoken to over Chrome's own debugging port, with no more than the checks need.
 */
export class OwnChrome {
  private readonly answers = new Map<number, (answer: { result?: any; error?: { message: string } }) => void>();
  private sent = 0;
  private other: string | null = null;

  private constructor(
    private readonly chrome: ChildProcess,
    private readonly folder: string,
    private readonly port: string,
    private readonly tab: { id: string; socket: WebSocket },
  ) {
    tab.socket.addEventListener('message', (e) => {
      const answer = JSON.parse(String(e.data));
      this.answers.get(answer.id)?.(answer);
      this.answers.delete(answer.id);
    });
  }

  static async start(): Promise<OwnChrome> {
    const folder = await mkdtemp(join(tmpdir(), 'strange-turn-'));
    const chrome = spawn(
      installedChrome(),
      [
        `--user-data-dir=${folder}`,
        '--remote-debugging-port=0',
        '--no-first-run',
        '--no-default-browser-check',
        // A window that another one covers counts as hidden too, and here there are many windows.
        '--disable-features=CalculateNativeWinOcclusion,WebRtcHideLocalIpsWithMdns',
        '--allow-loopback-in-peer-connection',
        'about:blank',
      ],
      { stdio: ['ignore', 'ignore', 'pipe'] },
    );
    const port = await new Promise<string>((resolve, reject) => {
      let said = '';
      chrome.stderr!.on('data', (data) => {
        said += data;
        const found = /DevTools listening on ws:\/\/[^:]+:(\d+)/.exec(said);
        if (found) resolve(found[1]);
      });
      chrome.once('error', reject);
      chrome.once('exit', () => reject(new Error(`Chrome ended: ${said}`)));
    });
    let tabs: { id: string; type: string; webSocketDebuggerUrl: string }[] = [];
    await expect
      .poll(async () => (tabs = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()).filter((t: { type: string }) => t.type === 'page')).length)
      .toBeGreaterThan(0);
    const socket = new WebSocket(tabs[0].webSocketDebuggerUrl);
    await new Promise((resolve, reject) => {
      socket.addEventListener('open', resolve);
      socket.addEventListener('error', reject);
    });
    return new OwnChrome(chrome, folder, port, { id: tabs[0].id, socket });
  }

  async goto(url: string): Promise<void> {
    await this.send('Page.navigate', { url });
    await expect.poll(() => this.run(() => document.readyState).catch(() => '')).toBe('complete');
  }

  /** Runs a function in the page. */
  async run<A extends unknown[], R>(work: (...args: A) => R, ...args: A): Promise<Awaited<R>> {
    const expression = `(${work})(...${JSON.stringify(args)})`;
    const { result, exceptionDetails } = await this.send('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  }

  /** What the page says at the moment. */
  text(): Promise<string> {
    return this.run(() => document.getElementById('page')!.innerText);
  }

  async press(button: string): Promise<void> {
    const press = (name: string): boolean => {
      const found = [...document.querySelectorAll('button')].find((b) => b.innerText.includes(name) && b.ariaDisabled !== 'true');
      found?.click();
      return found !== undefined;
    };
    await expect.poll(() => this.run(press, button), { message: `a button ${button}` }).toBe(true);
  }

  async key(type: 'keyDown' | 'keyUp', code: string, key: string): Promise<void> {
    await this.send('Input.dispatchKeyEvent', { type, code, key, windowsVirtualKeyCode: key.toUpperCase().charCodeAt(0) });
  }

  async screenshot(): Promise<Buffer> {
    return Buffer.from((await this.send('Page.captureScreenshot', { format: 'png' })).data, 'base64');
  }

  /** Opens another tab in front of the page, as somebody does who looks something up. */
  async hide(): Promise<void> {
    const answer = await fetch(`http://127.0.0.1:${this.port}/json/new?about:blank`, { method: 'PUT' });
    this.other = (await answer.json()).id;
    await expect.poll(() => this.run(() => document.visibilityState)).toBe('hidden');
  }

  /** Goes back to the page. */
  async show(): Promise<void> {
    await fetch(`http://127.0.0.1:${this.port}/json/activate/${this.tab.id}`);
    await expect.poll(() => this.run(() => document.visibilityState), { intervals: [20] }).toBe('visible');
    if (this.other) await fetch(`http://127.0.0.1:${this.port}/json/close/${this.other}`);
    this.other = null;
  }

  async close(): Promise<void> {
    const ended = new Promise((resolve) => this.chrome.once('exit', resolve));
    void this.send('Browser.close');
    await ended;
    // Some of its processes take a moment longer to let go of their files.
    await rm(this.folder, { recursive: true, force: true, maxRetries: 20, retryDelay: 200 });
  }

  private send(method: string, params: object = {}): Promise<any> {
    return new Promise((resolve, reject) => {
      const id = ++this.sent;
      this.answers.set(id, ({ result, error }) => (error ? reject(new Error(`${method}: ${error.message}`)) : resolve(result)));
      this.tab.socket.send(JSON.stringify({ id, method, params }));
    });
  }
}
