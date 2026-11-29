/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

/** The longest account id of a create: the longest connection name, which is never shorter than the name built from it. */
export const CONNECTION_ACCOUNT_ID_MAX_LENGTH = 64;

/** The longest generation of a save: the row's id. */
export const CONNECTION_GENERATION_MAX_LENGTH = 64;

/** The draft key (and the create body's issue path) of the account id in a connection form while adding. */
export const CONNECTION_FORM_ACCOUNT_KEY = 'account';
