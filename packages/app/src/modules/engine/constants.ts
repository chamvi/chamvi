/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

/**
 * Logged (warn) once per model agent whose context window is unknown; `ref`
 * is its model string, absent for a LanguageModel object (no setting names it).
 */
export const NO_CONTEXT_WINDOW_MESSAGE = (name: string, ref?: string): string => {
    const setting = ref === undefined ? '' : `modelSettings["${ref}"].contextWindow in chamvi.json or `;

    return `Agent "${name}": no context window is known for its model, so its runs are not compacted. Set ${setting}context.contextWindow on the agent.`;
};
