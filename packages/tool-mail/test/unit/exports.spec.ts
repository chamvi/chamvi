/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import {
    describe,
    expect,
    expectTypeOf,
    it,
} from 'vitest';
import type { IDestinationGuard } from '@chamvi/core';
import * as mail from '@chamvi/tool-mail';
import * as module from '@chamvi/tool-mail/module';

describe('public api', () => {
    it('exports the tools, the client, the context pair and the limits', () => {
        expect(mail.mailTools).toBeTypeOf('function');
        expect(mail.createMailClient).toBeTypeOf('function');
        expect(mail.createMailWriteClient).toBeTypeOf('function');
        expect(mail.provideMailContext).toBeTypeOf('function');
        expect(mail.injectMailContext).toBeTypeOf('function');
        expect(mail.encodeMailId).toBeTypeOf('function');
        expect(mail.parseMailId).toBeTypeOf('function');
        expect(mail.MAIL_REQUEST_ERROR_CODE).toBe('mail_request');
        expect(mail.MAIL_TIMEOUT_MS).toBe(30_000);
        expect(mail.MAIL_SEARCH_DATE_CANDIDATES).toBe(1000);
        expect(mail.MAIL_SEARCH_DEFAULT_LIMIT).toBe(20);
        expect(mail.MAIL_SEARCH_MAX_LIMIT).toBe(50);
        expect(mail.MAIL_THREAD_MAX_REFERENCES).toBe(10);
        expect(mail.MAIL_BODY_MAX_CHARS).toBe(50_000);
        expect(mail.MAIL_ATTACHMENT_MAX_CHARS).toBe(20_000);
        expect(mail.MAIL_PDF_MAX_PAGES).toBe(50);
        expect(mail.MAIL_ZIP_PART_MAX_BYTES).toBe(10 * 1024 * 1024);
        expect(mail.MAIL_HTML_MAX_CHARS).toBe(1_000_000);
        expect(mail.MAIL_FETCH_MAX_BYTES).toBe(25 * 1024 * 1024);
        expect(mail.MAIL_ZIP_TOTAL_MAX_BYTES).toBe(20 * 1024 * 1024);
        expect(mail.MAIL_OOXML_MAX_SLIDES).toBe(200);
        expect(mail.MAIL_XLSX_MAX_COLUMNS).toBe(256);
        expect(mail.MAIL_SUBJECT_MAX_CHARS).toBe(1000);
        expect(mail.MAIL_ADDRESSES_MAX_CHARS).toBe(2000);
        expect(mail.MAIL_INVITE_FIELD_MAX_CHARS).toBe(500);
        expect(mail.MAIL_INVITES_MAX).toBe(10);
        expect(mail.mailWriteTools).toBeTypeOf('function');
        expect(mail.provideMailWriteContext).toBeTypeOf('function');
        expect(mail.injectMailWriteContext).toBeTypeOf('function');
        expect(mail.MAIL_EFFECT_HEADER).toBe('X-Chamvi-Effect');
        expect(mail.MAIL_SEND_MAX_RECIPIENTS).toBe(50);
        expect(mail.MAIL_SEND_SUBJECT_MAX_CHARS).toBe(500);
        expect(mail.MAIL_SEND_TEXT_MAX_CHARS).toBe(100_000);
        expect(mail.MAIL_ADDRESS_PATTERN).toEqual(/^[^\s@<>(),;:"\\]+@[^\s@<>(),;:"\\]+\.[^\s@<>(),;:"\\]+$/);
        expect(mail).not.toHaveProperty('mailDeleteLimit');
        expect(mail.MAIL_DELETE_MAX_IDS).toBe(20);
        expect(mail.MAIL_DELETE_LIMIT_MAX).toBe(20);
        expect(mail.MAIL_DELETE_LIMIT_WINDOW_MS).toBe(3_600_000);
        expect(mail.MAIL_DELETE_LIMIT_BUCKET).toBe('deletes');
    });

    it('keeps the internals internal', () => {
        expect(Object.keys(mail).sort()).toEqual([
            'MAIL_ADDRESSES_MAX_CHARS',
            'MAIL_ADDRESS_PATTERN',
            'MAIL_ATTACHMENT_MAX_CHARS',
            'MAIL_BODY_MAX_CHARS',
            'MAIL_DELETE_LIMIT_BUCKET',
            'MAIL_DELETE_LIMIT_MAX',
            'MAIL_DELETE_LIMIT_WINDOW_MS',
            'MAIL_DELETE_MAX_IDS',
            'MAIL_EFFECT_HEADER',
            'MAIL_FETCH_MAX_BYTES',
            'MAIL_HTML_MAX_CHARS',
            'MAIL_INVITES_MAX',
            'MAIL_INVITE_FIELD_MAX_CHARS',
            'MAIL_OOXML_MAX_SLIDES',
            'MAIL_PDF_MAX_PAGES',
            'MAIL_REQUEST_ERROR_CODE',
            'MAIL_SEARCH_DATE_CANDIDATES',
            'MAIL_SEARCH_DEFAULT_LIMIT',
            'MAIL_SEARCH_MAX_LIMIT',
            'MAIL_SEND_MAX_RECIPIENTS',
            'MAIL_SEND_SUBJECT_MAX_CHARS',
            'MAIL_SEND_TEXT_MAX_CHARS',
            'MAIL_SUBJECT_MAX_CHARS',
            'MAIL_THREAD_MAX_REFERENCES',
            'MAIL_TIMEOUT_MS',
            'MAIL_XLSX_MAX_COLUMNS',
            'MAIL_ZIP_PART_MAX_BYTES',
            'MAIL_ZIP_TOTAL_MAX_BYTES',
            'createMailClient',
            'createMailWriteClient',
            'encodeMailId',
            'injectMailContext',
            'injectMailWriteContext',
            'mailTools',
            'mailWriteTools',
            'parseMailId',
            'provideMailContext',
            'provideMailWriteContext',
        ]);
    });

    it('exports the write account types', () => {
        expectTypeOf<mail.MailSmtpSettings>().toEqualTypeOf<{
            host: string;
            port?: number;
            security?: 'tls' | 'starttls' | 'plain';
            destinationGuard?: IDestinationGuard
        }>();
        expectTypeOf<mail.MailWriteAccount>().toEqualTypeOf<mail.MailAccount & { smtp?: mail.MailSmtpSettings }>();
        expectTypeOf<mail.MailSmtpNormalized>().toEqualTypeOf<{
            host: string;
            port: number;
            security: 'tls' | 'starttls' | 'plain';
            destinationGuard?: IDestinationGuard
        }>();
        expectTypeOf<mail.MailWriteAccountView>().toEqualTypeOf<{
            id: string;
            address: string;
            gmail: boolean;
            smtp: boolean;
        }>();
        expectTypeOf<mail.MailSendResult>().toEqualTypeOf<{
            account: string;
            messageId: string;
            filed: boolean;
            refused: string[]
        }>();
        expectTypeOf<mail.MailReplyHeaders>().toEqualTypeOf<{
            messageId: string;
            references: string[];
            from: string;
            subject: string;
        }>();
        expectTypeOf<mail.MailSendRequest['marker']>().toEqualTypeOf<string>();
        expectTypeOf<ReturnType<typeof mail.createMailWriteClient>>().toEqualTypeOf<mail.IMailWriteClient>();
        expectTypeOf<mail.MailWriteToolsOptions['client']>().toEqualTypeOf<mail.IMailWriteClient | undefined>();
        expectTypeOf<mail.MailWriteToolsOptions['accounts']>().toEqualTypeOf<mail.MailWriteAccount[] | undefined>();
        expectTypeOf<mail.MailSendInput>().toEqualTypeOf<{
            account: string;
            to: string[];
            cc?: string[];
            bcc?: string[];
            subject: string;
            text: string;
            inReplyTo?: string;
        }>();
        expectTypeOf<mail.MailDeleteInput>().toEqualTypeOf<{ ids: string[] }>();
        expectTypeOf<mail.MailDeleteLimitSettings>().toEqualTypeOf<{
            max?: number;
            windowMs?: number;
            bucket?: string;
        }>();
        expectTypeOf<mail.MailWriteToolsOptions['deleteLimit']>().toEqualTypeOf<mail.MailDeleteLimitSettings | false | undefined>();
        expectTypeOf<NonNullable<module.ToolMailModuleOptions['accounts']>>().toEqualTypeOf<mail.MailWriteAccount[]>();
    });

    it('exports the module, its name and variable, never the env helpers', () => {
        expect(module.MAIL_ACCOUNTS_VARIABLE).toBe('MAIL_ACCOUNTS');
        expect(module.MAIL_CONNECTION_TYPE).toBe('mail');
        expect(module.TOOL_MAIL_MODULE_NAME).toBe('chamvi:tool-mail');
        expect(Object.keys(module).sort()).toEqual([
            'MAIL_ACCOUNTS_VARIABLE',
            'MAIL_CONNECTION_TYPE',
            'TOOL_MAIL_MODULE_NAME',
            'ToolMailModule',
            'toolMailModule',
        ]);
    });
});
