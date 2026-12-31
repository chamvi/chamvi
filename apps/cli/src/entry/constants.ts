/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

/** The default entry of the source commands (dev, build, start --dev). */
export const SOURCE_ENTRY = 'src/index.ts';

/** The default entry of the built commands (start, run-job, migrate). */
export const BUILT_ENTRY = 'dist/index.mjs';

/** Written to stderr when a command runs the default app, there being no entry file. */
export const DEFAULT_APP_NOTICE = 'no entry file: running the default app (agents from ./agents or AGENTS_DIR, agent packages from chamvi.json or AGENTS)\n';

/** DEFAULT_APP_NOTICE for `migrate`, which loads no agent. */
export const MIGRATE_DEFAULT_APP_NOTICE = 'no entry file: migrating the store of the default app\n';

/** DEFAULT_APP_NOTICE for `migration`: the default app has no database module. */
export const MIGRATION_DEFAULT_APP_NOTICE = 'no entry file: the default app has no database module\n';

/** DEFAULT_APP_NOTICE for `connections`, which loads no agent. */
export const CONNECTIONS_DEFAULT_APP_NOTICE = 'no entry file: using the store of the default app\n';
