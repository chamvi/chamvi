/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { isObject } from 'smob';
import {
    FOREIGN_LOCKFILES,
    MISE_CONFIGS,
    VERIFY_TASKS,
    VERSION_FILES,
} from './constants.ts';
import type {
    Ecosystem,
    RootFiles,
    ToolNeed,
    VerifyCommand,
} from './types.ts';

const JAVA: ToolNeed = { binary: 'java', tool: 'java@17' };

/** A table header, optionally followed by a comment. */
const TABLE_HEADER = /^\[\s*([^\]]*?)\s*\]\s*(?:#.*)?$/;
const TASK_TABLE = /^tasks\s*\.\s*["']?([\w-]+)["']?$/;
const TASK_KEY = /^["']?([\w-]+)["']?\s*=/;
const DOTTED_TASK = /^tasks\s*\.\s*["']?([\w-]+)["']?\s*=/;

/** The tasks a mise config defines: `[tasks.<name>]`, a key of `[tasks]` or a top-level `tasks.<name> = ...`. */
function miseTaskNames(source: string): Set<string> {
    const names = new Set<string>();
    let table = '';

    for (const raw of source.split('\n')) {
        const line = raw.trim();
        const header = TABLE_HEADER.exec(line);
        let name: string | undefined;

        if (header) {
            table = header[1] as string;
            name = TASK_TABLE.exec(table)?.[1];
        } else if (table === 'tasks') {
            name = TASK_KEY.exec(line)?.[1];
        } else if (table === '') {
            name = DOTTED_TASK.exec(line)?.[1];
        }

        if (name !== undefined) {
            names.add(name);
        }
    }

    return names;
}

function parseManifest(source: string): Record<string, unknown> {
    try {
        const manifest: unknown = JSON.parse(source);

        return isObject(manifest) ? manifest : {};
    } catch {
        return {};
    }
}

/** The node version `engines.node` asks for: a major, `latest` for an open lower bound (its floor is often end-of-life), else `lts`. */
function nodeVersionOf(manifest: Record<string, unknown>): string {
    const range = isObject(manifest.engines) ? manifest.engines.node : undefined;

    if (typeof range !== 'string') {
        return 'lts';
    }

    const first = (range.split('||')[0] as string).trim();

    if (first.startsWith('>') && !first.includes('<')) {
        return 'latest';
    }

    return /^(?:>=|[\^~=v])?\s*v?(\d{1,3})(?:\.[\dx*]+)*(?:\s+<.*)?$/.exec(first)?.[1] ?? 'lts';
}

function npmEcosystem(files: RootFiles): Ecosystem | undefined {
    const source = files['package.json'];
    const foreign = FOREIGN_LOCKFILES.some((file) => file in files);

    // npm would install other versions than the lockfile's: a wrong verdict is worse than none
    if (source === undefined || foreign) {
        return undefined;
    }

    const manifest = parseManifest(source);
    const scripts = isObject(manifest.scripts) ? manifest.scripts : {};
    const names = VERIFY_TASKS.filter((name) => typeof scripts[name] === 'string');

    if (names.length === 0) {
        return undefined;
    }

    const locked = 'package-lock.json' in files || 'npm-shrinkwrap.json' in files;

    return {
        needs: [{ binary: 'npm', tool: `node@${nodeVersionOf(manifest)}` }],
        commands: [locked ? 'npm ci' : 'npm install --no-package-lock', ...names.map((name) => `npm run ${name}`)],
    };
}

function ecosystemsOf(files: RootFiles): Ecosystem[] {
    const ecosystems: Ecosystem[] = [];
    const npm = npmEcosystem(files);

    if (npm) {
        ecosystems.push(npm);
    }

    if ('Cargo.toml' in files) {
        ecosystems.push({ needs: [{ binary: 'cargo', tool: 'rust@latest' }], commands: ['cargo build', 'cargo test'] });
    }

    if ('go.mod' in files) {
        ecosystems.push({ needs: [{ binary: 'go', tool: 'go@latest' }], commands: ['go build ./...', 'go test ./...'] });
    }

    if ('build.sbt' in files) {
        ecosystems.push({ needs: [JAVA, { binary: 'sbt', tool: 'sbt@latest' }], commands: ['sbt -batch test'] });
    }

    if ('pom.xml' in files) {
        ecosystems.push({ needs: [JAVA, { binary: 'mvn', tool: 'maven@latest' }], commands: ['mvn -B verify'] });
    }

    if ('build.gradle' in files || 'build.gradle.kts' in files) {
        ecosystems.push('gradlew' in files ?
            { needs: [JAVA], commands: ['sh gradlew build'] } :
            { needs: [JAVA, { binary: 'gradle', tool: 'gradle@latest' }], commands: ['gradle build'] });
    }

    return ecosystems;
}

/**
 * The commands that build and test a repository with these root files: the
 * versions it pins, each missing tool, then its own mise tasks or else the
 * commands of every ecosystem found. Empty when nothing would be checked.
 */
export function detectVerifyCommands(files: RootFiles): VerifyCommand[] {
    const ecosystems = ecosystemsOf(files);
    const tasks = new Set(MISE_CONFIGS.flatMap((file) => Array.from(miseTaskNames(files[file] ?? ''))));
    const own = VERIFY_TASKS.filter((name) => tasks.has(name)).map((name) => `mise run ${name}`);
    const checks = own.length > 0 ? own : ecosystems.flatMap((ecosystem) => ecosystem.commands);

    if (checks.length === 0) {
        return [];
    }

    const needs = new Map(ecosystems.flatMap((ecosystem) => ecosystem.needs).map((need) => [need.binary, need.tool]));
    const pinned = VERSION_FILES.some((file) => file in files);

    return [
        ...(pinned ? [{ name: 'mise install', command: 'mise install' }] : []),
        ...Array.from(needs, ([binary, tool]) => ({
            name: `${binary}, else mise use -g ${tool}`,
            command: `command -v ${binary} >/dev/null || mise use -g ${tool}`,
        })),
        ...checks.map((command) => ({ name: command, command })),
    ];
}
