import { config as loadDotenv } from 'dotenv';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';
import { assertLocalDatabaseUrl, isReleaseRuntime } from './local-only.js';

export {
  assertLocalDatabaseUrl,
  assertLocalDatabaseUrlIfSet,
  NonLocalDatabaseError,
} from './local-only.js';

/**
 * The redesign has its own environment file. The root `.env` points at
 * production and is never read on this branch (docs/redesign/GROUND_RULES.md, 1.4).
 */
const ENV_FILE = '.env.redesign';

let envLoaded = false;

function ensureEnvLoaded(): void {
  if (envLoaded || process.env.SKIP_ENV_FILE === 'true') {
    return;
  }

  const candidates = [
    resolve(process.cwd(), ENV_FILE),
    resolve(process.cwd(), '../..', ENV_FILE),
    resolve(process.cwd(), '../../..', ENV_FILE),
  ];

  for (const path of candidates) {
    if (existsSync(path)) {
      loadDotenv({ path });
      envLoaded = true;
      return;
    }
  }

  envLoaded = true;
}

const nodeEnvSchema = z.enum(['development', 'test', 'production']);

const baseEnvSchema = z.object({
  NODE_ENV: nodeEnvSchema.default('development'),
  DATABASE_URL: z.string().url(),
  REDIS_URL: z.string().url(),
  S3_ENDPOINT: z.string().url(),
  S3_ACCESS_KEY: z.string().min(1),
  S3_SECRET_KEY: z.string().min(1),
  S3_BUCKET: z.string().min(1),
  S3_REGION: z.string().default('us-east-1'),
  S3_FORCE_PATH_STYLE: z
    .string()
    .optional()
    .transform((v) => v === 'true' || v === '1'),
  S3_ALLOW_REMOTE: z
    .string()
    .optional()
    .transform((v) => v === 'true' || v === '1'),
  API_PORT: z.coerce.number().int().positive().default(3001),
  API_HOST: z.string().default('0.0.0.0'),
  API_BASE_PATH: z.string().default('/api/v1'),
  CORS_ORIGINS: z
    .string()
    .default('http://localhost:3000')
    .transform((v) => v.split(',').map((s) => s.trim())),
  SENTRY_DSN: z.string().optional(),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace']).default('info'),
  WEB_URL: z.string().url().default('http://localhost:3000'),
  NEXT_PUBLIC_API_URL: z.string().url().default('http://localhost:3001/api/v1'),
  BETTER_AUTH_SECRET: z.string().min(32),
  BETTER_AUTH_URL: z.string().url().default('http://localhost:3001'),
  AUTH_LOCKOUT_MAX_ATTEMPTS: z.coerce.number().int().positive().default(5),
  AUTH_LOCKOUT_WINDOW_SECONDS: z.coerce.number().int().positive().default(900),
  // Browser tests sign in many times a minute from one address. This lifts the
  // per-minute limits on sign-in requests for them; it is ignored in production.
  AUTH_RELAX_RATE_LIMITS: z.enum(['true', 'false']).default('false'),
  // Local development and the browser tests have no payment provider. This
  // gives them a test checkout that moves no money; it is ignored in production.
  PAYMENTS_TEST_CHECKOUT: z.enum(['true', 'false']).default('false'),
  MAIL_FROM: z
    .string()
    .refine(
      (value) => {
        const match = value.match(/^(.+?\s*)?<([^>]+)>$/);
        const email = (match?.[2] ?? value).trim();
        return z.string().email().safeParse(email).success;
      },
      { message: 'Invalid MAIL_FROM address' },
    )
    .default('OpenConferences <noreply@example.com>'),
  MAIL_FROM_NAME: z.string().optional(),
  ZEPTO_MAIL_API_KEY: z.string().optional(),
  ZEPTO_MAIL_API_URL: z.string().url().default('https://api.zeptomail.in/v1.1/email'),
  ZEPTO_WEBHOOK_SECRET: z.string().optional(),
  NOTIFICATION_RETENTION_DAYS: z.coerce.number().int().positive().default(365),
  SUBMISSION_ALERT_EMAIL: z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    z.string().email().optional(),
  ),
  /** Address shown in every email footer for questions, and used as the acceptance reply-to. */
  MAIL_CONTACT_EMAIL: z.preprocess(
    (value) => (typeof value === 'string' && value.trim() === '' ? undefined : value),
    // No default: a deployment names its own address, and each organisation
    // and conference can name theirs in its profile.
    z.union([z.string().email(), z.literal('')]).default(''),
  ),
  TURNSTILE_SECRET_KEY: z.string().optional(),
  CLAMAV_ENABLED: z
    .string()
    .optional()
    .transform((v) => v === 'true' || v === '1'),
  CLAMAV_HOST: z.string().default('127.0.0.1'),
  CLAMAV_PORT: z.coerce.number().int().positive().default(3310),
  RAZORPAY_KEY_ID: z.string().optional(),
  RAZORPAY_KEY_SECRET: z.string().optional(),
  RAZORPAY_WEBHOOK_SECRET: z.string().optional(),
  REGISTRATION_ADDITIONAL_GRACE_DAYS: z.coerce.number().int().nonnegative().default(7),
  PAYMENT_WEBHOOK_REPLAY_WINDOW_SECONDS: z.coerce.number().int().positive().default(300),
  SES_REGION: z.string().default('us-east-1'),
  SES_ACCESS_KEY_ID: z.string().optional(),
  SES_SECRET_ACCESS_KEY: z.string().optional(),
  OUTREACH_SES_ENABLED: z
    .string()
    .optional()
    .transform((v) => v === 'true' || v === '1'),
  OUTREACH_MAIL_PROVIDER: z.enum(['log', 'ses', 'resend']).optional(),
  OUTREACH_FROM_NAME: z.string().min(1).default('OpenConferences Outreach'),
  OUTREACH_FROM_EMAIL: z.string().email().default('outreach@example.com'),
  OUTREACH_REPLY_TO_EMAIL: z.string().email().optional(),
  OUTREACH_SES_CONFIGURATION_SET: z.string().optional(),
  OUTREACH_MAX_RECIPIENTS: z.coerce.number().int().positive().max(500).default(500),
  OUTREACH_RESEND_API_KEY: z.string().optional(),
  OUTREACH_RESEND_WEBHOOK_SECRET: z.string().optional(),
  OUTREACH_RESEND_RATE_PER_SECOND: z.coerce.number().positive().max(100).default(10),
});

export type AppConfig = {
  nodeEnv: z.infer<typeof nodeEnvSchema>;
  databaseUrl: string;
  redisUrl: string;
  s3: {
    endpoint: string;
    accessKey: string;
    secretKey: string;
    bucket: string;
    region: string;
    forcePathStyle: boolean;
  };
  api: {
    port: number;
    host: string;
    basePath: string;
    corsOrigins: string[];
  };
  sentryDsn?: string;
  logLevel: string;
  webUrl: string;
  nextPublicApiUrl: string;
  auth: {
    secret: string;
    url: string;
    basePath: string;
    lockoutMaxAttempts: number;
    lockoutWindowSeconds: number;
    /** True only in browser tests: the per-minute limits on sign-in requests are off. */
    relaxRateLimits: boolean;
  };
  mail: {
    from: string;
    fromName?: string;
    zeptoApiKey?: string;
    zeptoApiUrl: string;
    zeptoWebhookSecret?: string;
    retentionDays: number;
    submissionAlertEmail?: string;
    contactEmail: string;
  };
  turnstileSecretKey?: string;
  clamav: {
    enabled: boolean;
    host: string;
    port: number;
  };
  razorpay: {
    keyId?: string;
    keySecret?: string;
    webhookSecret?: string;
  };
  billing: {
    additionalGraceDays: number;
    webhookReplayWindowSeconds: number;
    /** True only in local development and browser tests: a checkout that moves no money. */
    testCheckout: boolean;
  };
  outreach: {
    provider: 'log' | 'ses' | 'resend';
    fromName: string;
    fromEmail: string;
    replyToEmail: string;
    maxRecipients: number;
    ses: {
      region: string;
      accessKeyId?: string;
      secretAccessKey?: string;
      configurationSet?: string;
    };
    resend: {
      apiKey?: string;
      webhookSecret?: string;
      ratePerSecond: number;
    };
  };
  isDev: boolean;
  isTest: boolean;
  isProd: boolean;
};

let cachedConfig: AppConfig | null = null;

/** Ensure node-pg fails fast instead of hanging for minutes on unreachable hosts. */
function withConnectTimeout(databaseUrl: string, seconds = 15): string {
  try {
    const url = new URL(databaseUrl);
    if (!url.searchParams.has('connect_timeout')) {
      url.searchParams.set('connect_timeout', String(seconds));
    }
    return url.toString();
  } catch {
    return databaseUrl;
  }
}

/** Compose MinIO defaults that match docker-compose.yml + CI. */
export const LOCAL_MINIO_S3 = {
  endpoint: 'http://localhost:9000',
  accessKey: 'minioadmin',
  secretKey: 'minioadmin',
  bucket: 'openconferences',
  region: 'us-east-1',
  forcePathStyle: true,
} as const;

export function isRemoteObjectStore(endpoint: string): boolean {
  try {
    const { hostname } = new URL(endpoint);
    return !['localhost', '127.0.0.1', '0.0.0.0', 'minio', 'host.docker.internal'].includes(
      hostname,
    );
  } catch {
    return true;
  }
}

function resolveS3Config(data: z.infer<typeof baseEnvSchema>): AppConfig['s3'] {
  const configured: AppConfig['s3'] = {
    endpoint: data.S3_ENDPOINT,
    accessKey: data.S3_ACCESS_KEY,
    secretKey: data.S3_SECRET_KEY,
    bucket: data.S3_BUCKET,
    region: data.S3_REGION,
    forcePathStyle: data.S3_FORCE_PATH_STYLE ?? true,
  };

  if (
    data.NODE_ENV === 'development' &&
    !data.S3_ALLOW_REMOTE &&
    isRemoteObjectStore(configured.endpoint)
  ) {
    return { ...LOCAL_MINIO_S3 };
  }

  return configured;
}

/** Use the configured bucket in local dev so prod FileAsset.bucket rows do not target R2/S3. */
export function resolveStorageBucket(
  storedBucket?: string | null,
  config: AppConfig = getConfig(),
): string {
  if (config.isDev) {
    return config.s3.bucket;
  }
  return storedBucket?.trim() ? storedBucket : config.s3.bucket;
}

function parseEnv(env: Record<string, string | undefined> = process.env): AppConfig {
  ensureEnvLoaded();
  const result = baseEnvSchema.safeParse(env);

  if (!result.success) {
    const formatted = result.error.issues
      .map((issue) => `  - ${issue.path.join('.')}: ${issue.message}`)
      .join('\n');
    throw new Error(`Invalid environment configuration:\n${formatted}`);
  }

  const data = result.data;
  // Redesign guard: stop before anything can connect to a non-local database.
  if (!isReleaseRuntime(env)) assertLocalDatabaseUrl(data.DATABASE_URL);
  const databaseUrl = withConnectTimeout(data.DATABASE_URL);
  // Prisma and other libs read process.env.DATABASE_URL directly.
  process.env.DATABASE_URL = databaseUrl;

  return {
    nodeEnv: data.NODE_ENV,
    databaseUrl,
    redisUrl: data.REDIS_URL,
    s3: resolveS3Config(data),
    api: {
      port: data.API_PORT,
      host: data.API_HOST,
      basePath: data.API_BASE_PATH,
      corsOrigins: data.CORS_ORIGINS,
    },
    sentryDsn: data.SENTRY_DSN,
    logLevel: data.LOG_LEVEL,
    webUrl: data.WEB_URL,
    nextPublicApiUrl: data.NEXT_PUBLIC_API_URL,
    auth: {
      secret: data.BETTER_AUTH_SECRET,
      url: data.BETTER_AUTH_URL,
      basePath: `${data.API_BASE_PATH.replace(/\/$/, '')}/auth`,
      lockoutMaxAttempts: data.AUTH_LOCKOUT_MAX_ATTEMPTS,
      lockoutWindowSeconds: data.AUTH_LOCKOUT_WINDOW_SECONDS,
      relaxRateLimits: data.AUTH_RELAX_RATE_LIMITS === 'true' && data.NODE_ENV !== 'production',
    },
    mail: {
      from: data.MAIL_FROM,
      fromName: data.MAIL_FROM_NAME,
      zeptoApiKey: data.ZEPTO_MAIL_API_KEY,
      zeptoApiUrl: data.ZEPTO_MAIL_API_URL,
      zeptoWebhookSecret: data.ZEPTO_WEBHOOK_SECRET,
      retentionDays: data.NOTIFICATION_RETENTION_DAYS,
      submissionAlertEmail: data.SUBMISSION_ALERT_EMAIL,
      contactEmail: data.MAIL_CONTACT_EMAIL,
    },
    turnstileSecretKey: data.TURNSTILE_SECRET_KEY,
    clamav: {
      enabled: data.CLAMAV_ENABLED ?? false,
      host: data.CLAMAV_HOST,
      port: data.CLAMAV_PORT,
    },
    razorpay: {
      keyId: data.RAZORPAY_KEY_ID,
      keySecret: data.RAZORPAY_KEY_SECRET,
      webhookSecret: data.RAZORPAY_WEBHOOK_SECRET,
    },
    billing: {
      additionalGraceDays: data.REGISTRATION_ADDITIONAL_GRACE_DAYS,
      webhookReplayWindowSeconds: data.PAYMENT_WEBHOOK_REPLAY_WINDOW_SECONDS,
      testCheckout: data.PAYMENTS_TEST_CHECKOUT === 'true' && data.NODE_ENV !== 'production',
    },
    outreach: buildOutreachConfig(data),
    isDev: data.NODE_ENV === 'development',
    isTest: data.NODE_ENV === 'test',
    isProd: data.NODE_ENV === 'production',
  };
}

export function getConfig(env?: Record<string, string | undefined>): AppConfig {
  if (env) {
    return parseEnv(env);
  }
  if (!cachedConfig) {
    cachedConfig = parseEnv();
  }
  return cachedConfig;
}

function resolveOutreachProvider(data: z.infer<typeof baseEnvSchema>): 'log' | 'ses' | 'resend' {
  if (data.OUTREACH_MAIL_PROVIDER) {
    return data.OUTREACH_MAIL_PROVIDER;
  }
  if (data.OUTREACH_SES_ENABLED || (data.SES_ACCESS_KEY_ID && data.SES_SECRET_ACCESS_KEY)) {
    return 'ses';
  }
  return 'log';
}

function buildOutreachConfig(data: z.infer<typeof baseEnvSchema>): AppConfig['outreach'] {
  const provider = resolveOutreachProvider(data);
  if (provider === 'resend' && !data.OUTREACH_RESEND_API_KEY?.trim()) {
    throw new Error(
      'Invalid environment configuration:\n  - OUTREACH_RESEND_API_KEY: required when OUTREACH_MAIL_PROVIDER=resend',
    );
  }

  return {
    provider,
    fromName: data.OUTREACH_FROM_NAME,
    fromEmail: data.OUTREACH_FROM_EMAIL,
    replyToEmail: data.OUTREACH_REPLY_TO_EMAIL ?? data.OUTREACH_FROM_EMAIL,
    maxRecipients: data.OUTREACH_MAX_RECIPIENTS,
    ses: {
      region: data.SES_REGION,
      accessKeyId: data.SES_ACCESS_KEY_ID,
      secretAccessKey: data.SES_SECRET_ACCESS_KEY,
      configurationSet: data.OUTREACH_SES_CONFIGURATION_SET,
    },
    resend: {
      apiKey: data.OUTREACH_RESEND_API_KEY,
      webhookSecret: data.OUTREACH_RESEND_WEBHOOK_SECRET,
      ratePerSecond: data.OUTREACH_RESEND_RATE_PER_SECOND,
    },
  };
}

export function resetConfig(): void {
  cachedConfig = null;
}

export { baseEnvSchema };
