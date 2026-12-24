/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import { ChamviError, ErrorCode } from '@chamvi/errors';
import type { DestinationRefusal } from '../address/types.ts';

/** Fixed sentences: none names the host, the URL or a value. */
const MESSAGES: Record<DestinationRefusal, string> = {
    private: 'The destination is not a public address.',
    unresolved: 'The destination host cannot be resolved.',
    cleartext: 'A connection saved in the dashboard must use an encrypted transport.',
    unsupported: 'The destination must be an http or https URL.',
    redirect: 'The destination redirected too often or to an unsupported URL.',
};

/** A destination guard refused where a connection would go. */
export class DestinationRefusedError extends ChamviError {
    readonly reason: DestinationRefusal;

    constructor(reason: DestinationRefusal) {
        super({
            message: MESSAGES[reason],
            code: ErrorCode.DESTINATION_REFUSED,
        });
        this.reason = reason;
    }
}
