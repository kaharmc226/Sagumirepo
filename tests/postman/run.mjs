#!/usr/bin/env node
/**
 * One-command runner for the Sagumi AI Service Postman suite.
 *
 * It builds the collection, warms up FastAPI (Render cold start), runs Newman,
 * writes JUnit/HTML/JSON reports, prints a production-oriented summary, and
 * exits non-zero on any failure.
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';

import {
  COLLECTION_NAME,
  COLLECTION_PATH,
  FOLDERS,
  PROFILES,
  writeCollection,
} from './build-collection.mjs';

const require = createRequire(import.meta.url);
const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(__dirname, '../..');

const HELP = `
Sagumi AI Service — Postman/Newman runner

Usage:
  node tests/postman/run.mjs [options]

Options:
  --env <local|staging|prod|path>  Environment file (default: local)
  --profile <full|smoke|gateway|resilience>
                                   Folder profile (default: full)
  --folder <name>                  Run a specific folder (repeatable)
  --iterations <n>                 Newman iterations (default: 1)
  --delay <ms>                     Delay between requests (default: 0)
  --timeout <ms>                   Per-request timeout (default: 60000)
  --bail                           Stop on the first failure
  --no-warmup                      Skip the FastAPI health warm-up
  --warmup-timeout <ms>            Warm-up budget (default: 30s local / 120s remote)
  --ai-base <url>                  Override AI base URL
  --api-base <url>                 Override Express base URL
  --key <value>                    Override X-Internal-API-Key
  --allow-writes                   Enable gateway write tests (chat_messages)
  --no-writes                      Disable gateway write tests
  --expect-generative <true|false> Require Gemini (not local fallback)
  --expect-auth <true|false>       Require internal API key protection
  --report-dir <path>              Report output directory
  --rate-limit                     Probe Express 429 handling after the suite
  --load                           Run the k6 load test instead of Newman
  --vus <n>                        k6 VUs (default: 10)
  --duration <duration>            k6 duration (default: 30s)
  --load-chat                      Include low-volume chat load scenario
  --load-chat-vus <n>              k6 chat VUs (default: 1)
  --load-chat-duration <duration>  k6 chat duration (default: 15s)
  --list                           List folders and profiles
  --help                           Show this help

Environment variables (used when CLI flags are absent):
  AI_BASE_URL, API_BASE_URL, AI_INTERNAL_API_KEY, REPORT_DIR,
  ALLOW_WRITES, EXPECT_GENERATIVE, EXPECT_INTERNAL_AUTH

Examples:
  npm run test:postman
  npm run test:postman:smoke
  AI_BASE_URL=https://sagumi-ai-745269415767.asia-southeast3.run.app \\
  API_BASE_URL=https://sagumi-api.vercel.app \\
  AI_INTERNAL_API_KEY=... npm run test:postman:prod
  AI_BASE_URL=https://sagumi-ai-staging.onrender.com \\
  API_BASE_URL=https://sagumi-api-staging.onrender.com \\
  AI_INTERNAL_API_KEY=... npm run test:postman:staging
`;

function parseArgs(argv) {
  const args = {
    env: 'local',
    profile: 'full',
    folders: [],
    iterations: 1,
    delay: 0,
    timeout: 60000,
    bail: false,
    warmup: true,
    warmupTimeout: undefined,
    aiBase: undefined,
    apiBase: undefined,
    key: undefined,
    allowWrites: undefined,
    expectGenerative: undefined,
    expectInternalAuth: undefined,
    expectModelsLoaded: undefined,
    runCorsTest: undefined,
    reportDir: undefined,
    rateLimit: false,
    load: false,
    vus: 10,
    duration: '30s',
    loadChat: false,
    loadChatVus: 1,
    loadChatDuration: '15s',
    list: false,
    help: false,
  };

  for (let index = 0; index < argv.length; index += 1) {
    let arg = argv[index];
    let inlineValue;

    if (arg.startsWith('--') && arg.includes('=')) {
      const separator = arg.indexOf('=');
      inlineValue = arg.slice(separator + 1);
      arg = arg.slice(0, separator);
    }

    const takeValue = () => {
      if (inlineValue !== undefined) return inlineValue;
      const value = argv[++index];
      if (value === undefined) throw new Error(`Missing value for ${arg}`);
      return value;
    };

    const takeBoolean = () => {
      if (inlineValue !== undefined) {
        return !['false', '0', 'no'].includes(inlineValue.toLowerCase());
      }
      const next = argv[index + 1];
      if (next === 'true' || next === 'false') {
        index += 1;
        return next === 'true';
      }
      return true;
    };

    switch (arg) {
      case '--env':
        args.env = takeValue();
        break;
      case '--profile':
        args.profile = takeValue();
        break;
      case '--folder':
        args.folders.push(takeValue());
        break;
      case '--iterations':
        args.iterations = Number(takeValue());
        break;
      case '--delay':
        args.delay = Number(takeValue());
        break;
      case '--timeout':
        args.timeout = Number(takeValue());
        break;
      case '--bail':
        args.bail = takeBoolean();
        break;
      case '--no-warmup':
        args.warmup = false;
        break;
      case '--warmup-timeout':
        args.warmupTimeout = Number(takeValue());
        break;
      case '--ai-base':
        args.aiBase = takeValue();
        break;
      case '--api-base':
        args.apiBase = takeValue();
        break;
      case '--key':
        args.key = takeValue();
        break;
      case '--allow-writes':
        args.allowWrites = takeBoolean();
        break;
      case '--no-writes':
        args.allowWrites = false;
        break;
      case '--expect-generative':
        args.expectGenerative = takeValue();
        break;
      case '--expect-auth':
        args.expectInternalAuth = takeValue();
        break;
      case '--expect-models':
        args.expectModelsLoaded = takeValue();
        break;
      case '--cors':
        args.runCorsTest = takeValue();
        break;
      case '--report-dir':
        args.reportDir = takeValue();
        break;
      case '--rate-limit':
        args.rateLimit = takeBoolean();
        break;
      case '--load':
        args.load = takeBoolean();
        break;
      case '--vus':
        args.vus = Number(takeValue());
        break;
      case '--duration':
        args.duration = takeValue();
        break;
      case '--load-chat':
        args.loadChat = takeBoolean();
        break;
      case '--load-chat-vus':
        args.loadChatVus = Number(takeValue());
        break;
      case '--load-chat-duration':
        args.loadChatDuration = takeValue();
        break;
      case '--list':
        args.list = true;
        break;
      case '--help':
        args.help = true;
        break;
      default:
        throw new Error(`Unknown option: ${arg}`);
    }
  }

  return args;
}

function loadDotEnv(file) {
  const result = {};
  if (!existsSync(file)) return result;

  for (const rawLine of readFileSync(file, 'utf8').split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line || line.startsWith('#')) continue;
    const match = line.match(
      /^(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/,
    );
    if (!match) continue;

    let value = match[2].trim();
    if (
      (value.startsWith('"') && value.endsWith('"')) ||
      (value.startsWith("'") && value.endsWith("'"))
    ) {
      value = value.slice(1, -1);
    }
    result[match[1]] = value;
  }

  return result;
}

const DOTENV = loadDotEnv(join(ROOT, '.env'));

function envValue(key) {
  return process.env[key] !== undefined ? process.env[key] : DOTENV[key];
}

function resolveEnvironmentFile(name) {
  if (name.endsWith('.json') || name.includes('/') || name.includes('\\')) {
    return resolve(process.cwd(), name);
  }

  const aliases = {
    local: 'Local',
    staging: 'Staging',
    stage: 'Staging',
    prod: 'Prod',
    production: 'Prod',
  };
  const label =
    aliases[name.toLowerCase()] ||
    `${name.charAt(0).toUpperCase()}${name.slice(1)}`;
  return join(__dirname, `Sagumi-${label}.postman_environment.json`);
}

function mergeEnvironment(base, overrides) {
  const values = new Map(
    (base.values || []).map((item) => [item.key, { ...item }]),
  );

  for (const [key, value] of Object.entries(overrides)) {
    if (value === undefined || value === null) continue;
    const existing = values.get(key);
    if (existing) {
      existing.value = String(value);
      existing.enabled = true;
    } else {
      values.set(key, {
        key,
        value: String(value),
        type: key === 'internalApiKey' ? 'secret' : 'default',
        enabled: true,
      });
    }
  }

  return { ...base, values: [...values.values()] };
}

function environmentValue(environment, key, fallback) {
  const item = (environment.values || []).find((entry) => entry.key === key);
  if (item === undefined || item.value === undefined || item.value === null) {
    return fallback;
  }
  return item.value === '' ? fallback : item.value;
}

function resolveFolders(args) {
  const available = new Set(Object.values(FOLDERS));

  if (args.folders.length > 0) {
    for (const folder of args.folders) {
      if (!available.has(folder)) {
        throw new Error(
          `Unknown folder "${folder}". Use --list to see the exact folder names.`,
        );
      }
    }
    return args.folders;
  }

  const profile = PROFILES[args.profile];
  if (!profile) {
    throw new Error(
      `Unknown profile "${args.profile}". Choose: ${Object.keys(PROFILES).join(', ')}`,
    );
  }
  return profile;
}

function sleep(ms) {
  return new Promise((resolvePromise) => setTimeout(resolvePromise, ms));
}

async function waitForAi(baseUrl, timeoutMs) {
  const startedAt = Date.now();
  let attempts = 0;
  let lastMessage = 'not attempted';

  while (Date.now() - startedAt < timeoutMs) {
    attempts += 1;
    try {
      const response = await fetch(`${baseUrl.replace(/\/+$/, '')}/health`, {
        signal: AbortSignal.timeout(Math.min(10000, timeoutMs)),
      });
      const body = await response.json().catch(() => null);
      lastMessage = `HTTP ${response.status}, status=${body?.status ?? 'unknown'}`;
      if (response.ok && body?.status === 'ok') {
        return {
          ok: true,
          attempts,
          durationMs: Date.now() - startedAt,
          message: lastMessage,
        };
      }
    } catch (error) {
      lastMessage = error?.message || String(error);
    }

    const delay = Math.min(8000, 1000 * 2 ** Math.min(attempts - 1, 3));
    if (Date.now() + delay - startedAt > timeoutMs) break;

    console.log(
      `  warmup attempt ${attempts}: ${lastMessage}; retrying in ${Math.round(delay / 1000)}s`,
    );
    await sleep(delay);
  }

  return {
    ok: false,
    attempts,
    durationMs: Date.now() - startedAt,
    message: lastMessage,
  };
}

function loadNewman() {
  try {
    return require('newman');
  } catch {
    console.error(
      'Newman is not installed. Run `npm install` at the repository root first.',
    );
    process.exit(1);
  }
}

function reporterAvailability() {
  try {
    require.resolve('newman-reporter-htmlextra');
    return true;
  } catch {
    return false;
  }
}

function percentile(values, p) {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const index = Math.min(
    sorted.length - 1,
    Math.max(0, Math.ceil((p / 100) * sorted.length) - 1),
  );
  return sorted[index];
}

function buildRunReport(summary, context) {
  const stats = summary.run.stats || {};
  const assertionStats = stats.assertions || {};
  const requestStats = stats.requests || {};
  const executions = summary.run.executions || [];

  const failures = [];
  const timings = [];

  for (const execution of executions) {
    if (execution.skipped) continue;

    const requestName = execution.item?.name || 'unknown request';
    const responseTime = execution.response?.responseTime;
    if (typeof responseTime === 'number') {
      timings.push({ request: requestName, responseTimeMs: responseTime });
    }

    for (const assertion of execution.assertions || []) {
      if (assertion.error) {
        failures.push({
          request: requestName,
          assertion: assertion.assertion || 'assertion',
          error: assertion.error.message || String(assertion.error),
        });
      }
    }

    if (!execution.response || execution.response.code === undefined) {
      failures.push({
        request: requestName,
        assertion: 'request did not produce a response',
        error: execution.response?.status || 'no response',
      });
    }
  }

  const totalAssertions = Number(assertionStats.total || 0);
  const failedAssertions = Number(assertionStats.failed || 0);
  const totalRequests = Number(requestStats.total || 0);
  const failedRequests = Number(requestStats.failed || 0);

  const responseTimes = timings.map((item) => item.responseTimeMs);
  const slowest = [...timings]
    .sort((a, b) => b.responseTimeMs - a.responseTimeMs)
    .slice(0, 5);

  const hardFailures = [
    ...failures,
    ...(totalRequests === 0
      ? [
          {
            request: 'runner',
            assertion: 'no requests executed',
            error:
              'Check --profile/--folder. The selected folders produced zero requests.',
          },
        ]
      : []),
    ...(summary.run.failures || [])
      .filter((failure) => {
        const message = failure.error?.message || String(failure.error || '');
        return (
          message &&
          !failures.some((item) => item.error === message)
        );
      })
      .map((failure) => ({
        request: failure.at || 'runner',
        assertion: failure.source?.name || 'runner failure',
        error: failure.error?.message || String(failure.error),
      })),
  ];

  const passed = Math.max(0, totalAssertions - failedAssertions);
  const result = hardFailures.length === 0 ? 'PASS' : 'FAIL';

  const report = {
    collection: COLLECTION_NAME,
    environment: context.environmentName,
    profile: context.profile,
    result,
    startedAt: context.startedAt,
    finishedAt: new Date().toISOString(),
    durationMs: context.durationMs,
    baseUrls: context.baseUrls,
    warmup: context.warmup,
    rateLimit: context.rateLimit || null,
    folders: context.folders,
    redactedReports: context.redactedReports || [],
    stats: {
      requests: totalRequests,
      failedRequests,
      assertions: totalAssertions,
      passedAssertions: passed,
      failedAssertions,
      hardFailures: hardFailures.length,
    },
    latency: {
      averageMs:
        responseTimes.length > 0
          ? Math.round(
              responseTimes.reduce((total, value) => total + value, 0) /
                responseTimes.length,
            )
          : null,
      p95Ms: percentile(responseTimes, 95),
      maxMs: responseTimes.length > 0 ? Math.max(...responseTimes) : null,
    },
    slowest,
    failures: hardFailures,
    reports: {
      json: join(context.reportDir, 'report.json'),
      junit: join(context.reportDir, 'junit.xml'),
      html: reporterAvailability()
        ? join(context.reportDir, 'report.html')
        : null,
      summaryJson: join(context.reportDir, 'summary.json'),
      summaryMarkdown: join(context.reportDir, 'summary.md'),
    },
  };

  return report;
}

function writeSummary(report, reportDir) {
  mkdirSync(reportDir, { recursive: true });

  writeFileSync(
    join(reportDir, 'summary.json'),
    `${JSON.stringify(report, null, 2)}\n`,
    'utf8',
  );

  const failureRows =
    report.failures.length === 0
      ? '| — | — | No failures |'
      : report.failures
          .map(
            (failure) =>
              `| ${escapeCell(failure.request)} | ${escapeCell(failure.assertion)} | ${escapeCell(failure.error)} |`,
          )
          .join('\n');

  const slowRows =
    report.slowest.length === 0
      ? '| — | — |'
      : report.slowest
          .map(
            (item) =>
              `| ${escapeCell(item.request)} | ${item.responseTimeMs} ms |`,
          )
          .join('\n');

  const markdown = `# Sagumi AI Service — Test Summary

- **Result:** ${report.result}
- **Environment:** ${report.environment}
- **Profile:** ${report.profile}
- **Started:** ${report.startedAt}
- **Duration:** ${(report.durationMs / 1000).toFixed(1)}s
- **FastAPI:** ${report.baseUrls.ai}
- **Express:** ${report.baseUrls.api}
- **Warm-up:** ${report.warmup.skipped ? 'skipped' : report.warmup.ok ? 'ready' : 'NOT READY'} (${report.warmup.attempts} attempts, ${(report.warmup.durationMs / 1000).toFixed(1)}s)
${report.redactedReports.length ? `- **Secret redaction:** ${report.redactedReports.join(', ')}\n` : ''}

## Results

| Metric | Value |
|---|---|
| Requests | ${report.stats.requests} |
| Failed requests | ${report.stats.failedRequests} |
| Assertions | ${report.stats.assertions} |
| Passed assertions | ${report.stats.passedAssertions} |
| Failed assertions | ${report.stats.failedAssertions} |
| Hard failures | ${report.stats.hardFailures} |
| Average latency | ${report.latency.averageMs ?? '—'} ms |
| p95 latency | ${report.latency.p95Ms ?? '—'} ms |
| Max latency | ${report.latency.maxMs ?? '—'} ms |

## Failures

| Request | Assertion | Error |
|---|---|---|
${failureRows}

## Slowest requests

| Request | Response time |
|---|---|
${slowRows}

${report.rateLimit ? `## Rate limit probe\n\n- Hit 429: ${report.rateLimit.hit}\n- Unexpected 200: ${report.rateLimit.unexpected200}\n- Statuses: ${report.rateLimit.statuses.join(', ')}\n` : ''}
`;

  writeFileSync(join(reportDir, 'summary.md'), markdown, 'utf8');
}

function escapeCell(value) {
  return String(value ?? '')
    .replace(/\|/g, '\\|')
    .replace(/\n/g, ' ');
}

/**
 * Newman embeds the resolved environment and request headers in its JSON/HTML
 * reports. CI uploads those files as artifacts, so remove any secret material
 * before the reports leave the machine.
 */
function redactArtifacts(reportDir, secretValues) {
  const secrets = [...new Set(secretValues)]
    .filter((value) => typeof value === 'string' && value.length >= 4)
    .sort((a, b) => b.length - a.length);

  if (secrets.length === 0) return [];

  const redactedFiles = [];

  for (const file of ['report.json', 'report.html', 'junit.xml']) {
    const filePath = join(reportDir, file);
    if (!existsSync(filePath)) continue;

    if (file === 'report.json') {
      const data = JSON.parse(readFileSync(filePath, 'utf8'));

      const scrub = (value) => {
        if (Array.isArray(value)) {
          value.forEach(scrub);
          return;
        }
        if (!value || typeof value !== 'object') return;

        for (const [key, entry] of Object.entries(value)) {
          if (typeof entry === 'string') {
            if (
              secrets.includes(entry) ||
              /^(x-internal-api-key)$/i.test(key) ||
              /(api[-_]?key|secret|token|password)/i.test(key)
            ) {
              value[key] = '[REDACTED]';
            }
          } else {
            scrub(entry);
          }
        }
      };

      scrub(data);
      writeFileSync(
        filePath,
        `${JSON.stringify(data, null, 2)}\n`,
        'utf8',
      );
    } else {
      let text = readFileSync(filePath, 'utf8');
      for (const secret of secrets) {
        text = text.split(secret).join('[REDACTED]');
      }
      writeFileSync(filePath, text, 'utf8');
    }

    redactedFiles.push(file);
  }

  return redactedFiles;
}

function printSummary(report) {
  const line = '='.repeat(72);
  console.log('');
  console.log(line);
  console.log(' Sagumi AI Service — Test Summary');
  console.log(line);
  console.log(` Environment : ${report.environment} (${report.profile})`);
  console.log(` FastAPI     : ${report.baseUrls.ai}`);
  console.log(` Express     : ${report.baseUrls.api}`);
  console.log(
    ` Warm-up     : ${report.warmup.skipped ? 'skipped' : report.warmup.ok ? 'ready' : 'NOT READY'} (${report.warmup.attempts} attempts, ${(report.warmup.durationMs / 1000).toFixed(1)}s)`,
  );
  console.log(
    ` Result      : ${report.result} — ${report.stats.passedAssertions}/${report.stats.assertions} assertions passed`,
  );
  console.log(
    ` Latency     : avg ${report.latency.averageMs ?? '—'} ms, p95 ${report.latency.p95Ms ?? '—'} ms, max ${report.latency.maxMs ?? '—'} ms`,
  );
  console.log(` Reports     : ${report.reports.summaryMarkdown}`);
  console.log(line);

  if (report.failures.length > 0) {
    console.log(' Failures:');
    for (const failure of report.failures.slice(0, 20)) {
      console.log(`  - ${failure.request} · ${failure.assertion}`);
      console.log(`    ${failure.error}`);
    }
    if (report.failures.length > 20) {
      console.log(`  ... and ${report.failures.length - 20} more`);
    }
  }

  if (report.slowest.length > 0) {
    console.log(' Slowest requests:');
    for (const item of report.slowest) {
      console.log(`  - ${item.responseTimeMs} ms  ${item.request}`);
    }
  }

  console.log('');
}

async function runRateLimitProbe(apiBaseUrl, environment) {
  const base = apiBaseUrl.replace(/\/+$/, '');
  const configuredMax = Number(
    environmentValue(environment, 'chatRateLimitMax', '20'),
  );
  const attempts = Math.max(25, configuredMax + 5);
  const statuses = [];

  for (let index = 0; index < attempts; index += 1) {
    try {
      const response = await fetch(`${base}/api/v1/chat`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
        signal: AbortSignal.timeout(10000),
      });
      statuses.push(response.status);
      if (response.status === 429) break;
    } catch (error) {
      statuses.push(`ERR:${error?.message || error}`);
      break;
    }
  }

  return {
    hit: statuses.includes(429),
    unexpected200: statuses.includes(200),
    statuses,
    attempts: statuses.length,
    configuredMax,
  };
}

async function runLoad(args, environment, reportDir) {
  const aiBaseUrl = environmentValue(environment, 'aiBaseUrl');
  const apiKey = environmentValue(environment, 'internalApiKey', '');
  mkdirSync(reportDir, { recursive: true });
  const summaryPath = join(reportDir, 'k6-summary.json');

  const k6Check = spawnSync('k6', ['version'], { encoding: 'utf8' });
  if (k6Check.error) {
    console.error(
      'k6 is not installed. Install it from https://k6.io/docs/get-started/installation/ and rerun `npm run test:postman:load`.',
    );
    process.exit(1);
  }

  console.log(`Running k6 load test against ${aiBaseUrl}`);
  const result = spawnSync(
    'k6',
    [
      'run',
      '--summary-export',
      summaryPath,
      join(ROOT, 'tests/load/k6-ai.js'),
    ],
    {
      cwd: ROOT,
      stdio: 'inherit',
      env: {
        ...process.env,
        AI_BASE_URL: aiBaseUrl,
        AI_INTERNAL_API_KEY: apiKey,
        K6_VUS: String(args.vus),
        K6_DURATION: args.duration,
        K6_ENABLE_CHAT: args.loadChat ? 'true' : 'false',
        K6_CHAT_VUS: String(args.loadChatVus),
        K6_CHAT_DURATION: args.loadChatDuration,
      },
    },
  );

  process.exit(result.status ?? 1);
}

async function main() {
  const args = parseArgs(process.argv.slice(2));

  if (args.help) {
    console.log(HELP.trim());
    return;
  }

  if (args.list) {
    console.log('Folders:');
    for (const name of Object.values(FOLDERS)) console.log(`  - ${name}`);
    console.log('\nProfiles:');
    for (const [name, folders] of Object.entries(PROFILES)) {
      console.log(`  - ${name}: ${folders.join(', ')}`);
    }
    return;
  }

  const environmentFile = resolveEnvironmentFile(args.env);
  if (!existsSync(environmentFile)) {
    throw new Error(`Environment file not found: ${environmentFile}`);
  }

  const baseEnvironment = JSON.parse(
    readFileSync(environmentFile, 'utf8'),
  );

  const aiBaseOverride = args.aiBase || envValue('AI_BASE_URL');
  const apiBaseOverride = args.apiBase || envValue('API_BASE_URL');
  const keyOverride =
    args.key !== undefined ? args.key : envValue('AI_INTERNAL_API_KEY');

  const overrides = {
    aiBaseUrl: aiBaseOverride,
    apiBaseUrl: apiBaseOverride,
    internalApiKey: keyOverride,
    allowWrites:
      args.allowWrites !== undefined
        ? String(args.allowWrites)
        : envValue('ALLOW_WRITES'),
    expectGenerative:
      args.expectGenerative !== undefined
        ? args.expectGenerative
        : envValue('EXPECT_GENERATIVE'),
    expectInternalAuth:
      args.expectInternalAuth !== undefined
        ? args.expectInternalAuth
        : envValue('EXPECT_INTERNAL_AUTH'),
    expectModelsLoaded: args.expectModelsLoaded,
    runCorsTest: args.runCorsTest,
  };

  if (
    overrides.internalApiKey &&
    args.expectInternalAuth === undefined &&
    envValue('EXPECT_INTERNAL_AUTH') === undefined
  ) {
    overrides.expectInternalAuth = 'true';
  }

  const environment = mergeEnvironment(baseEnvironment, overrides);
  const aiBaseUrl = environmentValue(environment, 'aiBaseUrl');
  const apiBaseUrl = environmentValue(environment, 'apiBaseUrl');
  const reportDir = resolve(
    args.reportDir || envValue('REPORT_DIR') || join(__dirname, 'reports'),
  );
  const folders = resolveFolders(args);

  if (!aiBaseUrl || !apiBaseUrl) {
    throw new Error(
      'aiBaseUrl and apiBaseUrl must be configured in the environment or via AI_BASE_URL / API_BASE_URL.',
    );
  }

  if (args.load) {
    await runLoad(args, environment, reportDir);
    return;
  }

  const newman = loadNewman();
  mkdirSync(reportDir, { recursive: true });

  console.log('Sagumi AI Service — Postman/Newman runner');
  console.log(`  environment : ${baseEnvironment.name || args.env}`);
  console.log(`  profile     : ${args.profile}`);
  console.log(`  folders     : ${folders.join(' | ')}`);
  console.log(`  FastAPI     : ${aiBaseUrl}`);
  console.log(`  Express     : ${apiBaseUrl}`);
  console.log(
    `  internal key: ${environmentValue(environment, 'internalApiKey', '') ? 'set (hidden)' : 'not set'}`,
  );

  writeCollection(COLLECTION_PATH);

  const startedAt = new Date().toISOString();
  const startedMs = Date.now();
  let warmup = {
    ok: false,
    skipped: true,
    attempts: 0,
    durationMs: 0,
    message: 'skipped',
  };

  if (args.warmup) {
    const localDefaults = String(args.env).toLowerCase().includes('local');
    const warmupTimeout =
      args.warmupTimeout || (localDefaults ? 30000 : 120000);
    console.log(
      `\nWarming up FastAPI (budget ${(warmupTimeout / 1000).toFixed(0)}s)...`,
    );
    warmup = await waitForAi(aiBaseUrl, warmupTimeout);
    if (warmup.ok) {
      console.log(
        `  ready after ${(warmup.durationMs / 1000).toFixed(1)}s (${warmup.attempts} attempts)`,
      );
    } else {
      console.warn(
        `  WARNING: FastAPI not ready after ${(warmup.durationMs / 1000).toFixed(1)}s (${warmup.message}). The suite will still run so the report captures evidence.`,
      );
    }
  }

  const htmlReporter = reporterAvailability();
  const reporters = ['cli', 'json', 'junit'];
  if (htmlReporter) reporters.push('htmlextra');

  const secretValues = (environment.values || [])
    .filter((item) => /(api[-_]?key|secret|token|password)/i.test(item.key))
    .map((item) => item.value);

  let run;
  try {
    run = await new Promise((resolveRun, rejectRun) => {
      newman.run(
        {
          collection: COLLECTION_PATH,
          environment,
          folder: folders,
          iterationCount: args.iterations,
          delayRequest: args.delay,
          timeoutRequest: args.timeout,
          bail: args.bail,
          reporters,
          reporter: {
            json: { export: join(reportDir, 'report.json') },
            junit: { export: join(reportDir, 'junit.xml') },
            ...(htmlReporter
              ? {
                  htmlextra: {
                    export: join(reportDir, 'report.html'),
                    title: 'Sagumi AI Service — Test Report',
                    showOnlyFails: false,
                    darkTheme: true,
                  },
                }
              : {}),
          },
        },
        (error, summary) => {
          if (error) rejectRun(error);
          else resolveRun(summary);
        },
      );
    });
  } catch (error) {
    // Newman may have already written partial reports before failing.
    redactArtifacts(reportDir, secretValues);
    throw error;
  }

  const redactedReports = redactArtifacts(reportDir, secretValues);
  if (redactedReports.length > 0) {
    console.log(
      `  redacted key material from reports: ${redactedReports.join(', ')}`,
    );
  }

  let rateLimit = null;
  if (args.rateLimit) {
    console.log('\nProbing Express rate limit with invalid payloads...');
    rateLimit = await runRateLimitProbe(apiBaseUrl, environment);
    console.log(
      `  429 hit: ${rateLimit.hit}; unexpected 200: ${rateLimit.unexpected200}; statuses: ${rateLimit.statuses.join(', ')}`,
    );
  }

  const report = buildRunReport(run, {
    environmentName: baseEnvironment.name || args.env,
    profile: args.profile,
    folders,
    baseUrls: {
      ai: aiBaseUrl,
      api: apiBaseUrl,
    },
    warmup,
    rateLimit,
    redactedReports,
    startedAt,
    durationMs: Date.now() - startedMs,
    reportDir,
  });

  if (rateLimit && (!rateLimit.hit || rateLimit.unexpected200)) {
    report.result = 'FAIL';
    report.failures.push({
      request: 'rate limit probe',
      assertion: 'Express returns 429 RATE_LIMITED',
      error: `hit=${rateLimit.hit}, unexpected200=${rateLimit.unexpected200}, statuses=${rateLimit.statuses.join(',')}`,
    });
    report.stats.hardFailures = report.failures.length;
  }

  writeSummary(report, reportDir);
  printSummary(report);

  if (args.warmup && !warmup.ok) {
    console.warn(
      'WARNING: FastAPI did not report status=ok during warm-up. Check the health failures above.',
    );
  }

  const failed = report.failures.length > 0;
  process.exit(failed ? 1 : 0);
}

main().catch((error) => {
  console.error(`\nFATAL: ${error?.stack || error?.message || error}`);
  process.exit(1);
});
