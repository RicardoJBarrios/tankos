import { z } from 'zod/mini';

/** Current password required to reauthenticate a sensitive account operation. */
export const AuthnCurrentPasswordSchema = z.string().check(z.minLength(1));
