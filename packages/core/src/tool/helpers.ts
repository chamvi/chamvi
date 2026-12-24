/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { Tool, ToolSet } from 'ai';
import { toolContextSchema } from './constants.ts';

/** Whether the engine hands this tool the run's ToolContext (the marker is the schema reference). */
export function hasToolContext(tool: Tool): boolean {
    return tool.contextSchema === toolContextSchema;
}

/** The chamvi tools whose results no compaction touches (`retain`); a third-party tool's `retain` field is ignored. */
export function retainedToolNames(tools: ToolSet): ReadonlySet<string> {
    const names = new Set<string>();

    for (const [name, def] of Object.entries(tools)) {
        if (hasToolContext(def) && (def as { retain?: unknown }).retain === true) {
            names.add(name);
        }
    }

    return names;
}
