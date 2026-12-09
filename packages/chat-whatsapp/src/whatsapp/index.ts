/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

export {
    WHATSAPP_ADAPTER_NAME,
    WHATSAPP_AUTH_ERROR_CODE,
    WHATSAPP_CONNECTION_ERROR_CODE,
    WHATSAPP_LOGGED_OUT_ERROR_CODE,
    WHATSAPP_RECONNECT,
    WHATSAPP_SHUTDOWN_TIMEOUT_MS,
    WHATSAPP_VERSION_LOOKUP_TIMEOUT_MS,
} from './constants.ts';
export { createWhatsAppChat } from './module.ts';
export type {
    IWhatsAppAuthProvider,
    WhatsAppAcquireOptions,
    WhatsAppAuthLease,
    WhatsAppChatOptions,
    WhatsAppChatSetup,
    WhatsAppConnectionStatus,
    WhatsAppConversationInput,
    WhatsAppIdentity,
    WhatsAppMediaDownload,
    WhatsAppMediaDownloadOptions,
    WhatsAppPairing,
    WhatsAppPolicy,
    WhatsAppSocket,
    WhatsAppSocketFactory,
    WhatsAppVersionLookup,
} from './types.ts';
