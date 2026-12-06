/** Keep the HTTP bootstrap and preflight regression checks on the same CORS policy. */
export function apiCorsOptions(origins: string[]) {
  return {
    origin: origins,
    credentials: true,
    // Browsers may remember the answer to a permission check for ten minutes,
    // so a save does not ask again each time.
    maxAge: 600,
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'cf-turnstile-response',
      'X-Requested-With',
      'Idempotency-Key',
    ],
  };
}
