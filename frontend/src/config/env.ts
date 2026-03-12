/// <reference types="vite/client" />

/**
 * env.ts
 * Responsibility : Typed environment variable loader — single point of access for all env vars
 * Pattern used   : Fail-fast config validation on startup
 * Dependencies   : import.meta.env (Vite)
 */

const requireVar = (name: string): string => {
  const value = (import.meta.env as Record<string, string | undefined>)[name]
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`)
  }
  return value
}

export const config = {
  API_BASE_URL: requireVar('VITE_API_BASE_URL'),
  KEYCLOAK_URL: requireVar('VITE_KEYCLOAK_URL'),
  KEYCLOAK_REALM: requireVar('VITE_KEYCLOAK_REALM'),
  KEYCLOAK_CLIENT_ID: requireVar('VITE_KEYCLOAK_CLIENT_ID'),
} as const
