/**
 * Optional dsh-conversation-purge integration hook.
 * Configure in the purge plugin: forgetSessionHook: '/abs/path/to/node_modules/dsh-requirement-memory/purge-hook.mjs'
 * The same DSH process already applied this package with its real workspace config; forgetSessions()
 * reuses that applied config, removes only the permanently deleted session IDs from the ledger,
 * recovery markers and local vault, and clears this process's live memory. Idempotent.
 */
import { forgetSessions } from './index.js';
export { forgetSessions };
export default async function forgetSessionsForPurge(sessionIds) {
  return forgetSessions(sessionIds);
}
