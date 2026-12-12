import dotenv from 'dotenv';
import { z } from 'zod';

dotenv.config();

const booleanString = z
  .enum(['true', 'false'])
  .transform((v) => v === 'true');

const envSchema = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(4000),
    APP_ORIGIN: z.string().url().default('http://localhost:5173'),
    DATABASE_URL: z.string().min(1, 'DATABASE_URL is required'),
    SESSION_SECRET: z
      .string()
      .min(32, 'SESSION_SECRET must be at least 32 characters long'),
    SESSION_TTL_HOURS: z.coerce.number().int().min(1).max(168).default(12),
    COOKIE_SAME_SITE: z.enum(['lax', 'strict', 'none']).default('lax'),
    COOKIE_SECURE: booleanString.optional(),
    STORAGE_DRIVER: z.enum(['local', 'r2']).default('local'),
    LOCAL_STORAGE_PATH: z.string().default('./storage'),
    MAX_FILE_SIZE_BYTES: z.coerce
      .number()
      .int()
      .min(1024)
      .max(52428800)
      .default(10 * 1024 * 1024),
    R2_ACCOUNT_ID: z.string().optional(),
    R2_ACCESS_KEY_ID: z.string().optional(),
    R2_SECRET_ACCESS_KEY: z.string().optional(),
    R2_BUCKET_NAME: z.string().optional(),
    R2_ENDPOINT: z.string().optional(),
    AUTH_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(15 * 60 * 1000),
    AUTH_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(10),
    USER_LOOKUP_RATE_LIMIT_WINDOW_MS: z.coerce
      .number()
      .int()
      .positive()
      .default(15 * 60 * 1000),
    USER_LOOKUP_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(15),
    API_RATE_LIMIT_WINDOW_MS: z.coerce.number().int().positive().default(60 * 1000),
    API_RATE_LIMIT_MAX: z.coerce.number().int().positive().default(120),
  })
  .superRefine((data, ctx) => {
    if (data.STORAGE_DRIVER === 'r2') {
      const requiredR2: Array<[keyof typeof data, string]> = [
        ['R2_ACCESS_KEY_ID', 'R2_ACCESS_KEY_ID is required when STORAGE_DRIVER=r2'],
        ['R2_SECRET_ACCESS_KEY', 'R2_SECRET_ACCESS_KEY is required when STORAGE_DRIVER=r2'],
        ['R2_BUCKET_NAME', 'R2_BUCKET_NAME is required when STORAGE_DRIVER=r2'],
      ];
      for (const [key, message] of requiredR2) {
        if (!data[key]) {
          ctx.addIssue({ code: z.ZodIssueCode.custom, path: [key], message });
        }
      }
      if (!data.R2_ENDPOINT && !data.R2_ACCOUNT_ID) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['R2_ENDPOINT'],
          message: 'Either R2_ENDPOINT or R2_ACCOUNT_ID is required when STORAGE_DRIVER=r2',
        });
      }
    }

    if (data.NODE_ENV === 'production') {
      if (data.COOKIE_SAME_SITE === 'none' && data.COOKIE_SECURE === false) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ['COOKIE_SECURE'],
          message: 'COOKIE_SECURE must be true when COOKIE_SAME_SITE=none',
        });
      }
    }
  });

export type EnvConfig = Omit<z.infer<typeof envSchema>, 'COOKIE_SECURE'> & {
  COOKIE_SECURE: boolean;
};

let cachedEnv: EnvConfig | null = null;

export function getEnv(): EnvConfig {
  if (cachedEnv) {
    return cachedEnv;
  }

  const parsed = envSchema.safeParse(process.env);
  if (!parsed.success) {
    const details = parsed.error.issues
      .map((issue) => `${issue.path.join('.') || 'env'}: ${issue.message}`)
      .join('; ');
    throw new Error(`Invalid environment configuration: ${details}`);
  }

  const cookieSecure =
    parsed.data.COOKIE_SECURE ?? parsed.data.NODE_ENV === 'production';

  cachedEnv = {
    ...parsed.data,
    COOKIE_SECURE: cookieSecure,
  };
  return cachedEnv;
}

export function resetEnvCache(): void {
  cachedEnv = null;
}
