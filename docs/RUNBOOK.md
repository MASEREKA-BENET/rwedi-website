# RAANET dashboard operations

Run `npm start` from the repository root. Open http://localhost:10000/admin/ and enter the administrator email. For first access, choose **Set or reset password**, enter the code from Neon and choose a password of at least 12 characters. Sign in with that password. Public signup is disabled. Never share a recovery code.

The connected project is `raanet-website` (`autumn-frost-82223133`), database `raanet`, PostgreSQL 17 in Frankfurt. The dashboard currently uses the `development` branch (`br-odd-moon-bgoj71gj`). Its public identifiers are in `js/config.js`. The original `main` database branch is a separate environment.

## Staff access

An administrator opens **Staff access → Grant access**, enters the staff email and selects Editor or Admin. The staff function verifies the caller's role, resolves or creates the Neon Auth identity, then the dashboard grants membership through RLS. If a save is interrupted, repeat the grant using the same email. New staff use the password setup flow. Clear **Enabled** to revoke CMS access. For owner recovery, a Neon project administrator can grant an existing identity access using `CMS_ADMIN_EMAIL` and `_scripts/database.cjs`.

## Site deployment

`npm run build` creates the static site in `dist/`, including `admin/` and the generic page shell under `p/`. Render builds this folder; Vercel's configured output is also `dist/`. On GitHub Pages the site can be served from the repository subpath. Keep the public assets, scripts and directories together. Register each new origin with Neon Auth, the Data API CORS settings and the two Functions before publishing there. The approved production website is `https://rwedi-website.onrender.com`. All four public endpoints intentionally use the Neon branch named `development` (`br-odd-moon-bgoj71gj`), which contains the accepted CMS records. Render builds Git branch `main`; the Neon branch named `main` is separate. A frontend release uses the existing backend and requires no database migration or reseeding.

Both Functions use `NEON_DATA_API_URL`. The staff Function also uses `NEON_BRANCH_ID`, `PROJECT_ID`, and the secret `IDENTITY_PROVISIONING_KEY`. Media uses `AWS_ENDPOINT_URL_S3`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, and `AWS_REGION` for the existing `raanetmedia` bucket. Both Functions accept optional additional exact origins in `SITE_ORIGINS`. Keep secret values in Neon.

### Verify production CMS access

Open the Render homepage in a fresh browser session and inspect Network. Confirm the deployed `js/config.js` matches the approved branch endpoints. The public client fetches an anonymous token from Auth, then posts to `rpc/cms_published` on the Data API. On that POST, check for HTTP 200, a records array, and `Access-Control-Allow-Origin: https://rwedi-website.onrender.com`. Confirm the page renders the published records. A working static fallback can otherwise mask an API failure. Keep tokens and response contents out of shared logs.

Check the OPTIONS preflight separately. On 28 December 2026 the direct Neon endpoint intermittently returned a wildcard on OPTIONS. The actual POST echoed the allowed origin with `Vary: Origin`. A control POST with an unlisted Origin received no allow-origin header. A wildcard on a data-bearing response, a browser CORS error, or a missing CMS snapshot requires investigation. Capture timestamps, HTTP method, status, origin and CORS headers before changing settings. Check `server_cors_allowed_origins` for the exact branch and database using `neon data-api get`. The frontend build copies its static configuration into `dist/js/config.js`.

## Database and recovery

Apply numbered migrations from `db/migrations/` in order. For a new database, run 001, the content seed, then the remaining migrations. `_scripts/database.cjs --migrate --test` does this using `pg` and an operator-supplied `DATABASE_URL`. It targets a fresh database. Use numbered upgrades individually for an existing database. The content seed uses deterministic IDs and ignores existing rows on conflict. `python _scripts/seed.py` rebuilds the initial data and trusted template catalog from the original six HTML files.

Before a production migration, branch the current database. To recover, restore to a separate branch from a known good timestamp within the project's retention window, run the policy checks, inspect the restored content and media, then switch public endpoints after review. Store longer-lived exports according to the organisation's retention needs.

## Image storage and secrets

The media function checks the current CMS role via the Data API, accepts a bounded JPEG body, decodes and re-encodes the image, then writes a unique object to the public-read `raanetmedia` bucket. Keep sensitive documents outside this bucket. Removing a media library entry removes its catalog record. The object remains in storage for manual recovery and cleanup.

The staff function keeps its project-scoped Neon provisioning key in Function environment settings. To rotate it, create a replacement key limited to the RAANET project, redeploy the staff function with the new secret and revoke the old key after verification. Upload credentials are injected by Neon. Keep database URLs, API keys, passwords and recovery codes out of the frontend.

## Checks

Run `npm run build` and the SQL checks in `db/policies/check.sql` on the target branch. For browser regression checks, supply `playwright-core` through Node's module resolution and set `CHROMIUM_PATH` to a local Chromium executable. Start the site, then run `node _scripts/dashboard-smoke.cjs`. The test uses a fresh browser context and isolated preview data. It exercises a 360px viewport, desktop editing, publication, slug redirects, hiding, deletion and public fallback. To test the live release separately, use a staff account and verify sign-in, an image upload, a published change, and sign-out.
