/**
 * Test stub for @tanstack/react-start/server. Only server-function handlers
 * read the request (src/lib/loginSessionsServer.ts); Vite strips those from
 * the browser build, but a plain bundler would follow the import into
 * TanStack's server entry, which cannot build outside Vite.
 */
export const getRequestHeader = (_name: string): string | undefined => undefined;
export const getRequestIP = (_opts?: { xForwardedFor?: boolean }): string | undefined => undefined;
