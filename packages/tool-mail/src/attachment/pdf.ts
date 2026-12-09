/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { extractText } from 'unpdf';
import { MAIL_PDF_MAX_PAGES } from '../text/constants.ts';

/** The page numbers unpdf reads: the first `MAIL_PDF_MAX_PAGES` (numbers past the last page are skipped). */
const PAGES = Array.from({ length: MAIL_PDF_MAX_PAGES }, (_, index) => index + 1);

/**
 * The text of the first `MAIL_PDF_MAX_PAGES` pages, one entry per page joined by a line break.
 * The document gets a copy of the bytes (pdf.js transfers, and so detaches, its input). `signal` is
 * checked before and after the extraction, not between pages.
 */
export async function extractPdfText(data: Uint8Array, signal?: AbortSignal): Promise<string> {
    signal?.throwIfAborted();

    const { text } = await extractText(data.slice(), { pages: PAGES });

    signal?.throwIfAborted();

    return text.join('\n');
}
