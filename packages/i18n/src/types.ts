/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import type { PluralNode } from 'ilingo';
import type { LOCALES } from './locales.ts';

export type LocaleDescriptor = {
    code: string,
    nativeName: string,
};

/** The supported locale codes, derived from `LOCALES`. */
export type LocaleCode = typeof LOCALES[number]['code'];

/**
 * A namespace's translation map, keyed exhaustively by the namespace's key
 * union `K`: a missing or an extra key is a compile error, the compile-time
 * half of the locale parity. Leaves are plain strings or ilingo plural nodes.
 */
export type NamespaceTranslations<K extends string> = Record<K, string | PluralNode>;
