# Qt TS Translation Catalog

Small web app for uploading Qt Linguist `.ts` files and previewing their messages in a table.

## Stack

- **Client:** Vite + React (JavaScript, ES modules) in `client/`
- **Server:** Express (JavaScript, ES modules) in `server/`
- **Database:** PostgreSQL 16 (`pg` + raw SQL)
- **Parsing:** `fast-xml-parser` (preserve document order)

## Prerequisites

- Node.js 20+
- Docker (for local PostgreSQL) or a running PostgreSQL 16 instance

## Setup

1. Start PostgreSQL (Docker):

   ```bash
   docker compose up -d
   ```

   The compose file starts only PostgreSQL and mounts `server/db/schema.sql` and `server/db/seed_demo.sql` for first-time initialization.

2. Create the server env file:

   ```bash
   cp server/.env.example server/.env
   ```

   Adjust values if needed.

3. Install dependencies:

   ```bash
   cd server && npm install
   cd ../client && npm install
   ```

4. Initialize/seed the database (when running against an existing Postgres instance):

   ```bash
   cd server
   npm run db:init
   npm run db:seed
   ```

   `db:init` runs `server/db/schema.sql`. `db:seed` runs `server/db/seed_demo.sql`.

5. Run the app (two terminals):

   ```bash
   cd server && npm run dev
   ```

   ```bash
   cd client && npm run dev
   ```

   - API: http://localhost:3001
   - Client: http://localhost:5173 (proxies `/api` to the server)

## Tests / lint / build

Server (parser, error, and upload integration tests):

```bash
cd server
npm test
npm run lint
```

The upload integration tests use `TEST_DATABASE_URL` and recreate the schema for each run. If `TEST_DATABASE_URL` is not set or unreachable, the DB integration suite is skipped; parser and error tests still run.

Client:

```bash
cd client
npm run lint
npm run build
```

## Folder structure

```
qt-translation-web/
  docker-compose.yml          # PostgreSQL 16 for local dev
  samples/
    application_en.ts         # Sample Qt Linguist file used by tests
  server/
    .env.example
    db/
      schema.sql              # DB schema (replace with provided schema)
      seed_demo.sql           # Demo seed (replace with provided seed)
    src/
      app.js                  # Express app wiring
      index.js                # Server entry point
      config.js               # Env/config (PORT, DB URLs, STORAGE_DIR, limits)
      db/
        pool.js               # pg Pool
        queries.js            # ALL SQL queries (single module)
        run-sql.js            # Runs a .sql file (db:init/db:seed)
      middleware/
        asyncHandler.js       # Async route wrapper
        errorHandler.js       # Single error response middleware
      routes/
        meta.js               # /api/applications, firmwares, versions, languages
        sourceFiles.js        # /api/source-files endpoints
      services/
        sourceFileService.js  # Upload/delete business flow
      utils/
        AppError.js           # AppError class
        parser.js             # .ts XML validation + parsing
    tests/
      parser.test.js
      error.test.js
      upload.test.js
  client/
    src/
      api/
        client.js             # Single API client (normalizes errors)
      components/
        Alert.jsx             # Alert + AlertStack (only alert markup)
        Button.jsx
        Input.jsx
        Select.jsx
        Table.jsx
      constants/
        text.js               # All user-facing text + small UI config
      hooks/
        useAlert.jsx          # Alert provider/hook (only way to show messages)
        useAsync.js           # Loading/error state hook
      styles/
        tokens.css            # Design tokens (colors, spacing, sizes)
        components.css        # Template/component/layout classes
      App.jsx                 # Translations screen
      main.jsx                # Entry point
```

## Where to change things

- **Add/change a color, spacing value, or size:** `client/src/styles/tokens.css` (CSS variables). Components/styles consume these tokens.
- **Add/change a reusable visual class (button/input/select/table/alert/layout):** `client/src/styles/components.css`.
- **Add/change user-facing text:** `client/src/constants/text.js` (`TEXT` object). UI components read from it.
- **Add/change an error type / error response shape:** `server/src/utils/AppError.js` (error type) and `server/src/middleware/errorHandler.js` (single response format). The client normalizes errors in `client/src/api/client.js`.
- **Add/change a SQL query:** `server/src/db/queries.js` only (all SQL stays in this module).
- **Add/change .ts parsing/validation rules:** `server/src/utils/parser.js`.

## Notes

- `server/db/schema.sql` and `server/db/seed_demo.sql` are placeholders in this workspace; replace them with the provided files (used exactly as supplied).
- Uploaded source files are stored under `STORAGE_DIR/sources/<uuid>.ts`. The upload flow writes the file, then runs a DB transaction; on failure the transaction rolls back and the file is removed.
- Deleting a source file removes the `sc_files` row (DB cascades remove entries/translations) and then removes the stored file from disk. A disk-delete failure is logged but does not fail the API response.
