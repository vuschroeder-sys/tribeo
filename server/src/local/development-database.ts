/** The database that `npm run db` starts. Local only and made-up data only, so the password is not a secret. */
export const DEVELOPMENT_DATABASE_PORT = 54329;
export const DEVELOPMENT_DATABASE_URL = `postgres://postgres:local@localhost:${DEVELOPMENT_DATABASE_PORT}/tribeo`;
