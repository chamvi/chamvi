/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { ValidationError } from '@chamvi/errors';
import { mapToolResults } from 'ai';
import type { FilePart, ModelMessage, ToolResultPart } from 'ai';
import { isObject } from 'smob';
import type { Artifact, ArtifactInput, ArtifactRecord } from '@chamvi/core-kit';
import { ArtifactNotFoundError } from '../errors/index.ts';
import type { IArtifactService } from './types.ts';
import { ARTIFACT_KEY_MAX_LENGTH, ARTIFACT_URI_PREFIX } from './constants.ts';
import { isArtifactMediaType } from '@chamvi/core-kit';

/** Throws ValidationError unless `input` is an ArtifactInput (`what` names it in the message). */
export function assertArtifactInput(input: unknown, what = 'artifact'): asserts input is ArtifactInput {
    if (!isObject(input)) {
        throw new ValidationError(`The ${what} must be an object.`);
    }

    if (!isArtifactMediaType(input.mediaType)) {
        throw new ValidationError(`The ${what} needs a mediaType of the form type/subtype.`);
    }

    if (input.filename !== undefined && typeof input.filename !== 'string') {
        throw new ValidationError(`The ${what} filename must be a string.`);
    }

    if (!(input.data instanceof Uint8Array)) {
        throw new ValidationError(`The ${what} data must be a Uint8Array.`);
    }

    if (input.key !== undefined) {
        if (
            typeof input.key !== 'string' ||
            input.key.length === 0 ||
            input.key.length > ARTIFACT_KEY_MAX_LENGTH ||
            input.key.includes('\0')
        ) {
            throw new ValidationError(
                `The ${what} key must be a string of 1 to ${ARTIFACT_KEY_MAX_LENGTH} characters without NUL.`,
            );
        }
    }
}

/** The file part a checkpoint keeps for an artifact: the marker instead of the bytes. */
export function toFilePart(artifact: Artifact): FilePart {
    return {
        type: 'file',
        mediaType: artifact.mediaType,
        ...(artifact.filename === undefined ? {} : { filename: artifact.filename }),
        data: `${ARTIFACT_URI_PREFIX}${artifact.id}`,
    };
}

function markerIdOf(data: unknown): string | undefined {
    if (typeof data !== 'string' || !data.startsWith(ARTIFACT_URI_PREFIX)) {
        return undefined;
    }

    return data.slice(ARTIFACT_URI_PREFIX.length);
}

/** The artifact id of a file part whose data is the marker (a prompt's `toFilePart()`). */
function artifactIdOf(part: unknown): string | undefined {
    if (!isObject(part) || part.type !== 'file') {
        return undefined;
    }

    return markerIdOf(part.data);
}

/** The artifact id of a tool result's file item whose tagged data is the marker (`artifactFilePart()`). */
function toolFileIdOf(item: unknown): string | undefined {
    if (!isObject(item) || item.type !== 'file' || !isObject(item.data) || item.data.type !== 'data') {
        return undefined;
    }

    return markerIdOf(item.data.data);
}

/** The items of a tool-result part's content output; empty for any other part. */
function toolContentOf(part: unknown): unknown[] {
    if (!isObject(part) || part.type !== 'tool-result' || !isObject(part.output)) {
        return [];
    }

    const { output } = part;

    return output.type === 'content' && Array.isArray(output.value) ? output.value : [];
}

/**
 * A copy of a tool-result output whose marked file items (`artifactFilePart()`)
 * carry the bytes; undefined (untouched) for an output without one.
 */
function hydrateToolOutput(output: ToolResultPart['output'], bytes: Map<string, Uint8Array>): ToolResultPart['output'] | undefined {
    if (output.type !== 'content') {
        return undefined;
    }

    const marked = output.value.some((item) => toolFileIdOf(item) !== undefined);

    if (!marked) {
        return undefined;
    }

    return {
        ...output,
        value: output.value.map((item) => {
            const id = toolFileIdOf(item);

            if (id === undefined || item.type !== 'file') {
                return item;
            }

            return { ...item, data: { type: 'data', data: bytes.get(id)! } };
        }),
    };
}

/**
 * A copy of `messages` for the model: every file part whose data is an
 * artifact marker carries the artifact's bytes instead, also a file item of
 * a tool result's content (`artifactFilePart()`, also a provider-executed
 * result in an assistant message). `messages` is not changed; without a
 * marker it is returned as is, and a message without one keeps its
 * reference. Throws ArtifactNotFoundError for a marker whose artifact is gone.
 */
export async function hydrateMessages(messages: ModelMessage[], artifacts: Pick<IArtifactService, 'read'>): Promise<ModelMessage[]> {
    const ids = new Set<string>();

    for (const message of messages) {
        if (typeof message.content === 'string') {
            continue;
        }

        for (const part of message.content) {
            const id = artifactIdOf(part);

            if (id !== undefined) {
                ids.add(id);
            }

            for (const item of toolContentOf(part)) {
                const toolId = toolFileIdOf(item);

                if (toolId !== undefined) {
                    ids.add(toolId);
                }
            }
        }
    }

    if (ids.size === 0) {
        return messages;
    }

    const bytes = new Map<string, Uint8Array>();

    for (const id of ids) {
        const data = await artifacts.read(id);

        if (!data) {
            throw new ArtifactNotFoundError(id);
        }

        bytes.set(id, data);
    }

    const withFiles = messages.map((message) => {
        if (typeof message.content === 'string') {
            return message;
        }

        const marked = message.content.some((part) => artifactIdOf(part) !== undefined);

        if (!marked) {
            return message;
        }

        return {
            ...message,
            content: message.content.map((part) => {
                const id = artifactIdOf(part);

                return id === undefined ? part : { ...part, data: bytes.get(id)! };
            }),
        } as ModelMessage;
    });

    return mapToolResults(withFiles, ({ output }) => hydrateToolOutput(output, bytes));
}

/** A stored artifact as the service returns it: the metadata only, a property set to `undefined` left out. */
export function readArtifact(record: ArtifactRecord): Artifact {
    const output: Partial<ArtifactRecord> = { ...record };

    delete output.key;
    delete output.data;

    for (const key of Object.keys(output) as (keyof Artifact)[]) {
        if (output[key] === undefined) {
            delete output[key];
        }
    }

    return output as Artifact;
}
