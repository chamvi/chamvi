/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

// @vitest-environment happy-dom

import {
    afterEach,
    describe,
    expect,
    it,
} from 'vitest';
import type { UiConfig } from '@chamvi/ui-kit';
import { ApiError } from '@chamvi/http-kit';
import { RouteName } from '../../../../app/router/constants.ts';
import LoginCallbackView from '../../../../app/views/LoginCallbackView.vue';
import LoginView from '../../../../app/views/LoginView.vue';
import { fakeClient } from '../../../utils/client.ts';
import { renderedText } from '../../../utils/text.ts';
import { mountView, settle } from '../../../utils/view.ts';

/*
 * The rendered text of the sign-in page (every auth mode, the field's issue,
 * a refused and a failed sign-in, the footer) and of the authup callback,
 * pinned before their strings move into the catalogs: the conversion must
 * leave every line as it is.
 */

const AUTHUP: UiConfig['auth']['authup'] = { url: 'https://auth.example.com/api', clientId: 'chamvi' };

let unmount: (() => void) | undefined;

afterEach(() => {
    unmount?.();
    unmount = undefined;
});

async function openLogin(auth: UiConfig['auth'], session: Record<string, unknown> = {}) {
    const view = await mountView(LoginView, {
        path: '/login',
        pattern: '/login',
        name: RouteName.LOGIN,
        client: fakeClient(),
        names: [],
        config: { auth },
        session: { principal: { value: undefined }, ...session },
    });

    unmount = view.unmount;

    return view;
}

async function submit(root: HTMLElement, token: string) {
    const input = root.querySelector<HTMLInputElement>('input[name="token"]')!;

    input.value = token;
    input.dispatchEvent(new Event('input'));
    await settle();
    root.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    await settle(30);
}

describe('the rendered text of the sign-in page', () => {
    it('offers the token sign-in', async () => {
        const { root } = await openLogin({ tokens: true });

        expect(renderedText(root)).toMatchInlineSnapshot(`
          "chamvi
          Dashboard
          Sign in
          Bearer token
          Use token
          A static token from
          staticTokens()
          . Kept in sessionStorage for this tab only.
          chamvi 0.0 · self-hosted at localhost:3000
          [placeholder=paste a static token]"
        `);
    });

    it('offers authup and the token sign-in', async () => {
        const { root } = await openLogin({ tokens: true, authup: AUTHUP });

        expect(renderedText(root)).toMatchInlineSnapshot(`
          "chamvi
          Dashboard
          Sign in
          Continue with authup
          Redirects to auth.example.com and back (OIDC code flow).
          or paste a token
          Bearer token
          Use token
          A static token from
          staticTokens()
          . Kept in sessionStorage for this tab only.
          chamvi 0.0 · self-hosted at localhost:3000
          [placeholder=paste a static token]"
        `);
    });

    it('offers authup only', async () => {
        const { root } = await openLogin({ tokens: false, authup: AUTHUP });

        expect(renderedText(root)).toMatchInlineSnapshot(`
          "chamvi
          Dashboard
          Sign in
          Continue with authup
          Redirects to auth.example.com and back (OIDC code flow).
          chamvi 0.0 · self-hosted at localhost:3000"
        `);
    });

    it('asks for a token', async () => {
        const { root } = await openLogin({ tokens: true });

        await submit(root, '  ');

        expect(renderedText(root.querySelector('form')!)).toMatchInlineSnapshot(`
          "Bearer token
          The value is required
          Use token
          A static token from
          staticTokens()
          . Kept in sessionStorage for this tab only.
          [placeholder=paste a static token]"
        `);
    });

    it('says the API refused an invalid token', async () => {
        const { root } = await openLogin({ tokens: true }, {
            signInWithToken: async () => {
                throw new ApiError(401, 'unauthorized', 'unauthorized');
            },
        });

        await submit(root, 'wrong-token');

        expect(renderedText(root.querySelector('[role="alert"]')!)).toMatchInlineSnapshot('"The API refused this token."');
    });

    it('says a sign-in failed', async () => {
        const { root } = await openLogin({ tokens: true }, {
            signInWithToken: async () => {
                throw new Error('offline');
            },
        });

        await submit(root, 'a-token');

        expect(renderedText(root.querySelector('[role="alert"]')!)).toMatchInlineSnapshot('"Sign-in failed: offline"');
    });

    it('says an authup sign-in failed', async () => {
        const { root } = await openLogin({ tokens: false, authup: AUTHUP }, {
            startAuthup: async () => {
                throw new Error('no discovery');
            },
        });

        Array.from(root.querySelectorAll('button')).find((button) => button.textContent?.includes('authup'))!.click();
        await settle(30);

        expect(renderedText(root.querySelector('[role="alert"]')!)).toMatchInlineSnapshot('"Sign-in failed: no discovery"');
    });
});

describe('the rendered text of the authup callback', () => {
    async function openCallback(path: string, session: Record<string, unknown>) {
        const view = await mountView(LoginCallbackView, {
            path,
            pattern: '/login/callback',
            name: RouteName.LOGIN_CALLBACK,
            client: fakeClient(),
            names: [],
            session: { principal: { value: undefined }, ...session },
        });

        unmount = view.unmount;
        await settle();

        return view;
    }

    it('says it completes the sign-in', async () => {
        const { root } = await openCallback('/login/callback?code=c&state=s', { completeAuthup: () => new Promise(() => {}) });

        expect(renderedText(root)).toMatchInlineSnapshot(`
          "chamvi
          Dashboard
          Signing in
          Completing the authup sign-in."
        `);
    });

    it('shows a refused sign-in with a way back', async () => {
        const { root } = await openCallback('/login/callback?error=access_denied&error_description=The%20user%20declined', { completeAuthup: async () => '/' });

        expect(renderedText(root)).toMatchInlineSnapshot(`
          "chamvi
          Dashboard
          Sign-in failed
          The user declined
          Back to sign-in"
        `);
    });
});
