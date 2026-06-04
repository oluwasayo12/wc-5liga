/**
 * Vitest setup for the pipeline package.
 *
 * The pipeline modules import `./db` which constructs a real Supabase
 * client at module-eval time (and reads SUPABASE_URL / SUPABASE_SERVICE_KEY
 * from env). For unit tests we don't want network or env dependencies, so
 * we both:
 *   1. Set safe placeholder env vars before any module is loaded.
 *   2. Mock the `./db` module to expose a no-op `supabase` object whose
 *      `.from(...).insert(...)` chain is a happy-path stub.
 */
import { vi, beforeEach } from "vitest";

process.env.SUPABASE_URL ??= "http://localhost:54321";
process.env.SUPABASE_SERVICE_KEY ??= "test-service-key";

// Reset call history between tests
beforeEach(() => {
  vi.clearAllMocks();
});

vi.mock("../db", () => {
  const insert = vi.fn().mockResolvedValue({ data: null, error: null, count: 0 });
  const del = vi.fn().mockReturnValue({
    eq: vi.fn().mockReturnValue({
      eq: vi.fn().mockReturnValue({
        eq: vi.fn().mockReturnValue({
          eq: vi.fn().mockResolvedValue({ data: null, error: null }),
        }),
      }),
    }),
  });
  return {
    supabase: {
      from: vi.fn().mockReturnValue({
        insert,
        delete: del,
      }),
    },
  };
});

vi.mock("../logger", () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  },
}));
