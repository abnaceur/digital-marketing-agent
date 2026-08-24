import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdir, mkdtemp, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import { homedir, tmpdir } from 'node:os';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';

export interface AiEngineUsage {
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  cachedInputTokens: number;
}

export interface AiEngineTrace {
  provider: 'codex-cli';
  threadId: string;
  model: string;
  logReference: string;
  usage: AiEngineUsage;
}

export interface CodexStructuredRequest {
  prompt: string;
  outputSchema: Record<string, unknown>;
  artifacts?: string[];
  images?: string[];
  sandbox?: 'read-only' | 'workspace-write' | 'danger-full-access';
  workingDirectory?: string;
}

export interface CodexStructuredResult<T> {
  output: T;
  trace: AiEngineTrace;
  artifacts?: Record<string, Buffer>;
}

export interface CodexStructuredEngine {
  runStructured<T>(request: CodexStructuredRequest): Promise<CodexStructuredResult<T>>;
}

export interface CodexCliEngineOptions {
  executable?: string;
  model?: string;
  generatedRoot?: string;
  timeoutMs?: number;
  commandRunner?: CodexCommandRunner;
  codexHome?: string;
}

interface CommandResult {
  exitCode: number;
  stdout: string;
  stderr: string;
}

export type CodexCommandRunner = (input: {
  executable: string;
  args: string[];
  cwd: string;
  stdin?: string;
  timeoutMs: number;
}) => Promise<CommandResult>;

interface CodexEvent {
  type?: string;
  thread_id?: string;
  usage?: {
    input_tokens?: number;
    cached_input_tokens?: number;
    output_tokens?: number;
  };
  item?: {
    type?: string;
    text?: string;
  };
}

/**
 * Runs Codex as a local, device-authenticated subprocess. Prompts are sent over stdin rather than
 * command-line arguments, and the child receives a small environment allowlist so application
 * credentials cannot accidentally appear in Codex commands or JSONL logs.
 */
export class CodexCliEngine implements CodexStructuredEngine {
  private readonly executable: string;
  private readonly model: string | undefined;
  private readonly generatedRoot: string;
  private readonly timeoutMs: number;
  private readonly commandRunner: CodexCommandRunner;
  private readonly codexHome: string;
  private authenticationCheck: Promise<void> | undefined;

  constructor(options: CodexCliEngineOptions = {}) {
    this.executable = options.executable ?? process.env.CODEX_CLI_PATH ?? 'codex';
    this.model = options.model ?? nonEmpty(process.env.CODEX_MODEL);
    this.generatedRoot = resolve(
      options.generatedRoot ?? process.env.GENERATED_ROOT ?? './generated',
    );
    this.timeoutMs = options.timeoutMs ?? numberFromEnv('CODEX_TIMEOUT_MS', 300_000);
    this.commandRunner = options.commandRunner ?? runCommand;
    this.codexHome = resolve(
      options.codexHome ?? process.env.CODEX_HOME ?? join(homedir(), '.codex'),
    );
  }

  async runStructured<T>(request: CodexStructuredRequest): Promise<CodexStructuredResult<T>> {
    await this.assertDeviceAuthentication();
    const temporaryRoot = await mkdtemp(join(tmpdir(), '1122-codex-'));
    const workingDirectory = resolve(request.workingDirectory ?? temporaryRoot);
    const schemaPath = join(temporaryRoot, 'output-schema.json');
    await writeFile(schemaPath, `${JSON.stringify(request.outputSchema)}\n`, {
      encoding: 'utf8',
      flag: 'wx',
    });

    const args = [
      'exec',
      '--ephemeral',
      '--json',
      '--color',
      'never',
      '--dangerously-bypass-approvals-and-sandbox',
      '--skip-git-repo-check',
      '--output-schema',
      schemaPath,
      '--cd',
      workingDirectory,
    ];
    if (this.model) args.push('--model', this.model);
    const images = await Promise.all(
      (request.images ?? []).map((image, index) => materializeImage(image, temporaryRoot, index)),
    );
    for (const image of images) args.push('--image', image);
    args.push('-');

    const runId = randomUUID();
    const logReference = join('ai-runs', new Date().toISOString().slice(0, 10), `${runId}.jsonl`);
    const logPath = resolve(this.generatedRoot, logReference);
    let commandResult: CommandResult | undefined;
    try {
      commandResult = await this.commandRunner({
        executable: this.executable,
        args,
        cwd: workingDirectory,
        stdin: request.prompt,
        timeoutMs: this.timeoutMs,
      });
      await persistLogs(logPath, commandResult);
      if (commandResult.exitCode !== 0) {
        throw new Error(
          `Codex execution failed with exit code ${commandResult.exitCode}; log: ${logReference}${stderrSuffix(commandResult.stderr)}`,
        );
      }
      const events = parseEvents(commandResult.stdout, logReference);
      const finalMessage = [...events]
        .reverse()
        .find((event) => event.type === 'item.completed' && event.item?.type === 'agent_message')
        ?.item?.text;
      if (!finalMessage)
        throw new Error(`Codex returned no final agent message; log: ${logReference}`);
      const completed = [...events].reverse().find((event) => event.type === 'turn.completed');
      const inputTokens = completed?.usage?.input_tokens ?? 0;
      const outputTokens = completed?.usage?.output_tokens ?? 0;
      const threadId = events.find((event) => event.type === 'thread.started')?.thread_id ?? runId;
      const artifacts = request.artifacts?.length
        ? await readRequestedArtifacts(
            workingDirectory,
            request.artifacts,
            threadId,
            this.codexHome,
          )
        : undefined;
      return {
        output: JSON.parse(finalMessage) as T,
        trace: {
          provider: 'codex-cli',
          threadId,
          model: this.model ?? 'configured-default',
          logReference,
          usage: {
            inputTokens,
            outputTokens,
            totalTokens: inputTokens + outputTokens,
            cachedInputTokens: completed?.usage?.cached_input_tokens ?? 0,
          },
        },
        ...(artifacts ? { artifacts } : {}),
      };
    } catch (error) {
      if (commandResult) await persistLogs(logPath, commandResult);
      throw error;
    } finally {
      await rm(temporaryRoot, { recursive: true, force: true });
    }
  }

  private async assertDeviceAuthentication(): Promise<void> {
    this.authenticationCheck ??= this.commandRunner({
      executable: this.executable,
      args: ['login', 'status'],
      cwd: tmpdir(),
      timeoutMs: Math.min(this.timeoutMs, 30_000),
    }).then((result) => {
      const status = `${result.stdout}\n${result.stderr}`;
      if (result.exitCode !== 0 || !/logged in using chatgpt/i.test(status)) {
        throw new Error(
          'Codex device authentication is required. Run `codex login --device-auth`, then retry.',
        );
      }
    });
    return this.authenticationCheck;
  }
}

async function readRequestedArtifacts(
  workingDirectory: string,
  requestedPaths: string[],
  threadId: string,
  codexHome: string,
): Promise<Record<string, Buffer>> {
  const artifacts: Record<string, Buffer> = {};
  for (const requestedPath of requestedPaths) {
    if (!requestedPath.trim() || isAbsolute(requestedPath)) {
      throw new Error(`Codex artifact path must be relative: ${requestedPath}`);
    }
    const artifactPath = resolve(workingDirectory, requestedPath);
    const relativePath = relative(workingDirectory, artifactPath);
    if (relativePath.startsWith('..') || isAbsolute(relativePath)) {
      throw new Error(`Codex artifact path escapes the working directory: ${requestedPath}`);
    }
    let resolvedArtifactPath = artifactPath;
    let metadata = await stat(artifactPath).catch(() => undefined);
    if (!metadata && requestedPaths.length === 1) {
      const recovered = await newestGeneratedImage(codexHome, threadId);
      if (recovered) {
        resolvedArtifactPath = recovered;
        metadata = await stat(recovered);
      }
    }
    if (!metadata) throw new Error(`Codex artifact was not created: ${requestedPath}`);
    if (!metadata.isFile()) throw new Error(`Codex artifact is not a file: ${requestedPath}`);
    if (metadata.size > 50 * 1024 * 1024) {
      throw new Error(`Codex artifact exceeds the 50 MB limit: ${requestedPath}`);
    }
    artifacts[requestedPath] = await readFile(resolvedArtifactPath);
  }
  return artifacts;
}

async function newestGeneratedImage(codexHome: string, threadId: string): Promise<string | null> {
  if (!/^[a-zA-Z0-9-]{8,100}$/u.test(threadId)) return null;
  const directory = resolve(codexHome, 'generated_images', threadId);
  const relativeDirectory = relative(resolve(codexHome, 'generated_images'), directory);
  if (relativeDirectory.startsWith('..') || isAbsolute(relativeDirectory)) return null;
  const entries = await readdir(directory, { withFileTypes: true }).catch(() => []);
  const candidates = await Promise.all(
    entries
      .filter((entry) => entry.isFile() && /\.png$/iu.test(entry.name))
      .map(async (entry) => {
        const path = resolve(directory, entry.name);
        return { path, modifiedAt: (await stat(path)).mtimeMs };
      }),
  );
  return candidates.sort((left, right) => right.modifiedAt - left.modifiedAt)[0]?.path ?? null;
}

async function runCommand(input: {
  executable: string;
  args: string[];
  cwd: string;
  stdin?: string;
  timeoutMs: number;
}): Promise<CommandResult> {
  return new Promise((resolvePromise, reject) => {
    const child = spawn(input.executable, input.args, {
      cwd: input.cwd,
      env: codexEnvironment(),
      stdio: ['pipe', 'pipe', 'pipe'],
    });
    const stdout: Buffer[] = [];
    const stderr: Buffer[] = [];
    child.stdout.on('data', (chunk: Buffer) => stdout.push(chunk));
    child.stderr.on('data', (chunk: Buffer) => stderr.push(chunk));
    child.once('error', reject);
    const timer = setTimeout(() => child.kill('SIGTERM'), input.timeoutMs);
    child.once('close', (code) => {
      clearTimeout(timer);
      resolvePromise({
        exitCode: code ?? 1,
        stdout: Buffer.concat(stdout).toString('utf8'),
        stderr: Buffer.concat(stderr).toString('utf8'),
      });
    });
    child.stdin.end(input.stdin ?? '');
  });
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

async function persistLogs(logPath: string, result: CommandResult): Promise<void> {
  await mkdir(dirname(logPath), { recursive: true });
  await writeFile(logPath, normalizeNewline(result.stdout), 'utf8');
  if (result.stderr.trim()) await writeFile(`${logPath}.stderr.log`, result.stderr, 'utf8');
}

function parseEvents(stdout: string, logReference: string): CodexEvent[] {
  return stdout
    .split(/\r?\n/u)
    .filter(Boolean)
    .map((line, index) => {
      try {
        return JSON.parse(line) as CodexEvent;
      } catch {
        throw new Error(`Invalid Codex JSONL event at line ${index + 1}; log: ${logReference}`);
      }
    });
}

function normalizeNewline(value: string): string {
  return value && !value.endsWith('\n') ? `${value}\n` : value;
}

function stderrSuffix(stderr: string): string {
  const summary = stderr.trim().slice(-2_000);
  return summary ? `; stderr: ${summary}` : '';
}

function nonEmpty(value: string | undefined): string | undefined {
  return value?.trim() || undefined;
}

function numberFromEnv(key: string, fallback: number): number {
  const parsed = Number(process.env[key]);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

async function materializeImage(
  value: string,
  temporaryRoot: string,
  index: number,
): Promise<string> {
  const match = value.match(/^data:image\/(png|jpeg);base64,([A-Za-z0-9+/=]+)$/u);
  if (!match) return resolve(value);
  const extension = match[1] === 'jpeg' ? 'jpg' : 'png';
  const path = join(temporaryRoot, `input-${index}.${extension}`);
  await writeFile(path, Buffer.from(match[2] ?? '', 'base64'), { flag: 'wx' });
  return path;
}
