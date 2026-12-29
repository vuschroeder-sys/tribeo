# Tribeo server

The application core and its database (`docs/adr/0006`). So far only the database exists.

- `npm install`: once, to fetch the packages.
- `npm run db`: starts the development database on port 54329 and brings its tables up to date. Data stays in `.pgdata`.
- `npm test`: runs the tests against a fresh, temporary PostgreSQL.
- `npm run typecheck`: checks the types.

Docker is not needed. The tables are defined in `migrations/`; once a migration has been shared, change the tables through a new file, never by editing the old one.
