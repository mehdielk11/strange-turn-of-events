import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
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

const run = promisify(execFile);

/** Stops a program and all that it started from running at all, or lets them go on. */
async function setAsleep(root: number, asleep: boolean): Promise<void> {
  if (process.platform !== 'win32') {
    const { stdout } = await run('ps', ['-A', '-o', 'pid=,ppid=']);
    const parents = stdout.trim().split('\n').map((line) => line.trim().split(/\s+/).map(Number));
    const family = [root];
    for (const member of family) family.push(...parents.filter(([, parent]) => parent === member).map(([id]) => id));
    for (const id of family) process.kill(id, asleep ? 'SIGSTOP' : 'SIGCONT');
    return;
  }
  // Windows has no command for it, only this function, which debuggers use.
  const script = `
    $nt = Add-Type -PassThru -Name Nt -Namespace Sleep -MemberDefinition '
      [DllImport("ntdll.dll")] public static extern int NtSuspendProcess(IntPtr process);
      [DllImport("ntdll.dll")] public static extern int NtResumeProcess(IntPtr process);'
    $all = Get-CimInstance Win32_Process -Property ProcessId, ParentProcessId, Name
    $family = [Collections.ArrayList]@(${root})
    for ($i = 0; $i -lt $family.Count; $i++) {
      $all | Where-Object { $_.ParentProcessId -eq $family[$i] -and $_.Name -eq 'chrome.exe' } | ForEach-Object { [void]$family.Add([int]$_.ProcessId) }
    }
    foreach ($id in $family) { [void]$nt::${asleep ? 'NtSuspendProcess' : 'NtResumeProcess'}((Get-Process -Id $id).Handle) }
    $family.Count`;
  const { stdout } = await run('powershell', ['-NoProfile', '-NonInteractive', '-Command', script]);
  // The window, the graphics, the network and the page are programs of their own.
  expect(Number(stdout)).toBeGreaterThan(3);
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
  private isAsleep = false;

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
        // Out of the way of whoever works at this computer.
        '--window-position=-32000,-32000',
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

  /** The whole browser stands still, as when its computer sleeps: it says nothing to anyone, and closes nothing. */
  async sleep(): Promise<void> {
    this.isAsleep = true;
    await setAsleep(this.chrome.pid!, true);
  }

  async wake(): Promise<void> {
    await setAsleep(this.chrome.pid!, false);
    this.isAsleep = false;
  }

  async close(): Promise<void> {
    if (this.isAsleep) await this.wake();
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
