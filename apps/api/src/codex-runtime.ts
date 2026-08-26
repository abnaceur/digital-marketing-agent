import { execFile, spawn, type ChildProcess } from 'node:child_process';
import { readdir, readFile, stat } from 'node:fs/promises';
import { promisify } from 'node:util';
import { join, resolve } from 'node:path';

const execFileAsync = promisify(execFile);
const MAX_LOGIN_OUTPUT = 12_000;
const MAX_LOG_OUTPUT = 8_000;

export interface CodexRuntimeStatus {
  loggedIn: boolean;
  method: 'chatgpt' | 'api-key' | 'unknown';
  checkedAt: string;
  login: {
    running: boolean;
    output: string;
    verificationUrl?: string;
    userCode?: string;
    exitCode?: number | null;
  };
}

export interface CodexRuntimeLog {
  path: string;
  modifiedAt: string;
  content: string;
}

export class CodexRuntime {
  private loginProcess: ChildProcess | undefined;
  private loginOutput = '';
  private loginExitCode: number | null | undefined;

  constructor(
    private readonly options: {
      executable?: string;
      generatedRoot?: string;
    } = {},
  ) {}

  async status(): Promise<CodexRuntimeStatus> {
    let loggedIn = false;
    let method: CodexRuntimeStatus['method'] = 'unknown';
    try {
      const result = await execFileAsync(this.executable, ['login', 'status'], {
        cwd: '/tmp',
        env: codexEnvironment(),
        timeout: 30_000,
        maxBuffer: 256_000,
      });
      const output = `${result.stdout}\n${result.stderr}`;
      loggedIn = /logged in using chatgpt/i.test(output);
      method = loggedIn
        ? 'chatgpt'
        : /logged in using api key/i.test(output)
          ? 'api-key'
          : 'unknown';
    } catch (error) {
      const output = errorOutput(error);
      loggedIn = /logged in using chatgpt/i.test(output);
      method = loggedIn
        ? 'chatgpt'
        : /logged in using api key/i.test(output)
          ? 'api-key'
          : 'unknown';
    }
    const safeLoginOutput = redact(this.loginOutput);
    return {
      loggedIn,
      method,
      checkedAt: new Date().toISOString(),
      login: {
        running: Boolean(this.loginProcess),
        output: safeLoginOutput,
        ...loginDetails(safeLoginOutput),
        ...(this.loginProcess || this.loginExitCode === undefined
          ? {}
          : { exitCode: this.loginExitCode }),
      },
    };
  }

  startLogin(): CodexRuntimeStatus['login'] {
    if (this.loginProcess) {
      return { running: true, output: redact(this.loginOutput) };
    }
    this.loginOutput = '';
    this.loginExitCode = undefined;
    const child = spawn(this.executable, ['login', '--device-auth'], {
      cwd: '/tmp',
      env: codexEnvironment(),
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    this.loginProcess = child;
    const append = (chunk: Buffer) => {
      this.loginOutput = `${this.loginOutput}${chunk.toString('utf8')}`.slice(-MAX_LOGIN_OUTPUT);
    };
    child.stdout?.on('data', append);
    child.stderr?.on('data', append);
    child.once('error', (error) => append(Buffer.from(error.message)));
    child.once('close', (code) => {
      this.loginExitCode = code;
      this.loginProcess = undefined;
    });
    return { running: true, output: '' };
  }

  async logout(): Promise<void> {
    const loginProcess = this.loginProcess;
    if (loginProcess) {
      loginProcess.kill('SIGTERM');
      await new Promise<void>((resolvePromise) =>
        loginProcess.once('close', () => resolvePromise()),
      );
    }
    await execFileAsync(this.executable, ['logout'], {
      cwd: '/tmp',
      env: codexEnvironment(),
      timeout: 30_000,
      maxBuffer: 256_000,
    });
    this.loginProcess = undefined;
    this.loginOutput = '';
    this.loginExitCode = undefined;
  }

  async logs(limit = 20): Promise<{ items: CodexRuntimeLog[] }> {
    const root = resolve(this.options.generatedRoot ?? process.env.GENERATED_ROOT ?? './generated');
    const aiRuns = join(root, 'ai-runs');
    let dates;
    try {
      dates = await readdir(aiRuns, { withFileTypes: true });
    } catch {
      return { items: [] };
    }
    const paths: Array<{ path: string; modifiedAt: Date }> = [];
    for (const date of dates.filter((entry) => entry.isDirectory())) {
      const files = await readdir(join(aiRuns, date.name), { withFileTypes: true });
      for (const file of files.filter(
        (entry) => entry.isFile() && /\.log$|\.jsonl$/u.test(entry.name),
      )) {
        const absolute = join(aiRuns, date.name, file.name);
        const metadata = await stat(absolute);
        paths.push({ path: join('ai-runs', date.name, file.name), modifiedAt: metadata.mtime });
      }
    }
    paths.sort((left, right) => right.modifiedAt.getTime() - left.modifiedAt.getTime());
    const items = await Promise.all(
      paths.slice(0, Math.max(1, Math.min(limit, 50))).map(async (entry) => ({
        path: entry.path,
        modifiedAt: entry.modifiedAt.toISOString(),
        content: redact((await readFile(join(root, entry.path), 'utf8')).slice(-MAX_LOG_OUTPUT)),
      })),
    );
    return { items };
  }

  private get executable(): string {
    return this.options.executable ?? process.env.CODEX_CLI_PATH ?? 'codex';
  }
}

export function loginDetails(output: string): { verificationUrl?: string; userCode?: string } {
  // ANSI CSI escape sequences are intentionally stripped before parsing device-login output.
  // eslint-disable-next-line no-control-regex
  const plain = output.replace(/\u001b\[[0-?]*[ -/]*[@-~]/gu, '');
  const verificationUrl = plain.match(/https:\/\/[^\s]+/u)?.[0]?.replace(/[),.;]+$/u, '');
  const userCode =
    plain.match(/(?:enter|code(?: is)?)[^A-Z0-9]{0,80}([A-Z0-9]{4,6}(?:-[A-Z0-9]{4,6})+)/iu)?.[1] ??
    plain.match(/\b[A-Z0-9]{4,6}(?:-[A-Z0-9]{4,6})+\b/u)?.[0];
  return {
    ...(verificationUrl ? { verificationUrl } : {}),
    ...(userCode ? { userCode: userCode.toUpperCase() } : {}),
  };
}

function codexEnvironment(): NodeJS.ProcessEnv {
  const allowed = [
    'PATH',
    'HOME',
    'CODEX_HOME',
    'USER',
    'LOGNAME',
    'LANG',
    'LC_ALL',
    'TERM',
    'TMPDIR',
    'XDG_RUNTIME_DIR',
    'SSL_CERT_FILE',
    'SSL_CERT_DIR',
  ];
  return Object.fromEntries(
    allowed.flatMap((key) => (process.env[key] === undefined ? [] : [[key, process.env[key]]])),
  );
}

function errorOutput(error: unknown): string {
  if (!error || typeof error !== 'object') return String(error ?? '');
  const value = error as { stdout?: unknown; stderr?: unknown; message?: unknown };
  return [value.stdout, value.stderr, value.message]
    .filter((item) => typeof item === 'string')
    .join('\n');
}

function redact(value: string): string {
  return value
    .replace(/sk-[A-Za-z0-9_-]{20,}/gu, '[redacted-api-key]')
    .replace(/(Bearer\s+)[A-Za-z0-9._-]+/giu, '$1[redacted-token]')
    .replace(/(api[_-]?key\s*[:=]\s*)[^\s,}]+/giu, '$1[redacted]');
}
