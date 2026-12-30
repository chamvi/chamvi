/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

/** The checks run when they exist, in this order: npm scripts and mise tasks. */
export const VERIFY_TASKS: readonly string[] = ['lint', 'typecheck', 'test', 'build'];

/** The mise configs whose tasks are read. */
export const MISE_CONFIGS: readonly string[] = ['mise.toml', '.mise.toml'];

/** The version files `mise install` reads. */
export const VERSION_FILES: readonly string[] = [
    ...MISE_CONFIGS,
    '.tool-versions',
    '.nvmrc',
    '.node-version',
    '.python-version',
    '.ruby-version',
    '.go-version',
    '.java-version',
    '.sdkmanrc',
    'rust-toolchain.toml',
    'rust-toolchain',
];

/** Lockfiles of package managers other than npm. */
export const FOREIGN_LOCKFILES: readonly string[] = ['pnpm-lock.yaml', 'yarn.lock', 'bun.lock', 'bun.lockb'];

/** The root files the checks are picked from. */
export const VERIFY_FILES: readonly string[] = [
    ...VERSION_FILES,
    ...FOREIGN_LOCKFILES,
    'package.json',
    'package-lock.json',
    'npm-shrinkwrap.json',
    'Cargo.toml',
    'go.mod',
    'build.sbt',
    'pom.xml',
    'build.gradle',
    'build.gradle.kts',
    'gradlew',
];

/** The root files whose text matters; of the others only that they exist. */
export const VERIFY_TEXT_FILES: readonly string[] = [...MISE_CONFIGS, 'package.json'];

/** Prints which of its arguments are files. */
export const EXISTING_FILES_SCRIPT = 'for f do if [ -f "$f" ]; then printf \'%s\\n\' "$f"; fi; done';

/**
 * The inner shell of a check (in place of `INNER_SCRIPT`): it neither
 * restores nor saves the state of `bash`, so an export of the agent never
 * decides a check. mise's shims resolve the version again at run time, so
 * every check gets the list of idiomatic version files.
 */
export const VERIFY_INNER_SCRIPT = 'export CI=true MISE_IDIOMATIC_VERSION_FILE_ENABLE_TOOLS=node,python,ruby,go,java,rust; eval "$1"';

/** The default time of all checks together. */
export const VERIFY_TIMEOUT_MS = 25 * 60_000;

/** Characters of the end of each stream a failed check shows. */
export const VERIFY_OUTPUT_MAX_CHARS = 4_000;
