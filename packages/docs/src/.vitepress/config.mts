/*
 * Copyright (c) 2026.
 * Author Peter Placzek (tada5hi)
 * For the full copyright and license information,
 * view the LICENSE file that was distributed with this source code.
 */

import tailwindcss from '@tailwindcss/vite';
import type { UserConfig } from 'vitepress';
import { defineConfig, postcssIsolateStyles } from 'vitepress';
import { chamviCodeTheme } from './shiki-theme';

// a plugin as the vite bundled with VitePress types it
type VitePressVitePlugin = NonNullable<NonNullable<UserConfig['vite']>['plugins']>[number];

export default defineConfig({
    title: 'chamvi',
    description: 'A TypeScript framework for self-hosted, channel-driven AI agents on the Vercel AI SDK: durable runs, checkpoints, approvals and a pluggable store.',
    base: '/',
    sitemap: { hostname: 'https://chamvi.dev' },
    cleanUrls: true,
    lastUpdated: true,

    vite: {
        // @tailwindcss/vite is typed against the workspace's newer vite (via
        // vitest), VitePress bundles vite 5; the plugin supports both at runtime.
        plugins: [tailwindcss() as unknown as VitePressVitePlugin],
        css: {
            postcss: {
                plugins: [
                    // VitePress base + doc styles are unlayered and would override
                    // Tailwind utilities, so exclude them inside `.vp-raw` subtrees.
                    postcssIsolateStyles({ includeFiles: [/base\.css/, /vp-doc\.css/] }),
                ],
            },
        },
    },

    markdown: {
        // code blocks sit on a fixed-dark surface in both color modes
        theme: chamviCodeTheme,
    },

    head: [
        ['link', {
            rel: 'icon',
            type: 'image/svg+xml',
            href: '/logo.svg',
        }],
        ['meta', { name: 'theme-color', content: '#0c0d10' }],
        ['meta', { property: 'og:type', content: 'website' }],
        ['meta', { property: 'og:url', content: 'https://chamvi.dev/' }],
        ['meta', { property: 'og:title', content: 'chamvi' }],
        ['meta', {
            property: 'og:description',
            content: 'Self-hosted, channel-driven AI agents on the Vercel AI SDK.',
        }],
    ],

    themeConfig: {
        logo: { src: '/logo.svg', alt: 'chamvi' },

        nav: [
            {
                text: 'Getting Started',
                link: '/getting-started/',
                activeMatch: '/getting-started/',
            },
            {
                text: 'Guide',
                link: '/guide/',
                activeMatch: '/guide/',
            },
            {
                text: 'Stores & repositories',
                link: '/repositories/',
                activeMatch: '/repositories/',
            },
            {
                text: 'Deployment',
                link: '/deployment/',
                activeMatch: '/deployment/',
            },
            {
                text: 'Reference',
                link: '/reference/',
                activeMatch: '/reference/',
            },
            {
                text: 'Roadmap',
                link: '/roadmap',
            },
        ],

        sidebar: {
            '/getting-started/': [
                {
                    text: 'Getting Started',
                    items: [
                        { text: 'Introduction', link: '/getting-started/' },
                        { text: 'Installation', link: '/getting-started/installation' },
                        { text: 'Quick Start', link: '/getting-started/quick-start' },
                        { text: 'Your First Agent', link: '/guide/first-agent' },
                        { text: 'Compared with Other Runtimes', link: '/getting-started/comparison' },
                    ],
                },
            ],
            '/guide/': [
                {
                    text: 'Concepts',
                    items: [
                        { text: 'Overview', link: '/guide/' },
                        { text: 'Your First Agent', link: '/guide/first-agent' },
                        { text: 'Agents', link: '/guide/agents' },
                        { text: 'Channels & the Envelope', link: '/guide/channels' },
                        { text: 'Run Lifecycle', link: '/guide/run-lifecycle' },
                    ],
                },
                {
                    text: 'Execution',
                    items: [
                        { text: 'Execution & Checkpoints', link: '/guide/execution' },
                        { text: 'Budgets & Timeouts', link: '/guide/budgets' },
                        { text: 'Context Window & Prompt Cache', link: '/guide/context-management' },
                        { text: 'Tools & Tool Errors', link: '/guide/tools' },
                        { text: 'Approved Local Skills', link: '/guide/skills' },
                        { text: 'Effect Tools & Reconciliation', link: '/guide/effect-tools' },
                        { text: 'Approvals & Hooks', link: '/guide/approvals' },
                        { text: 'Dispatch', link: '/guide/dispatch' },
                        { text: 'Remote Agents', link: '/guide/remote-agents' },
                        { text: 'Agent State', link: '/guide/state' },
                        { text: 'Conversation Memory', link: '/guide/conversations' },
                        { text: 'Knowledge', link: '/guide/knowledge' },
                        { text: 'Mail & Calendar Tools', link: '/guide/tools#mail-and-calendar-tools' },
                        { text: 'Workspaces & Coding', link: '/guide/workspaces' },
                        { text: 'Claude Code', link: '/guide/claude-code' },
                    ],
                },
                {
                    text: 'Operations',
                    items: [
                        { text: 'Apps & Modules', link: '/guide/app' },
                        { text: 'Pick a Model', link: '/guide/models' },
                        { text: 'Agent Settings & Models', link: '/guide/agent-settings' },
                        { text: 'Agent Folders', link: '/guide/agent-folders' },
                        { text: 'Agent Packages', link: '/guide/agent-packages' },
                        { text: 'Concurrency, Leases & Multi-Replica', link: '/guide/concurrency' },
                        { text: 'Cancel, Drain & Recovery', link: '/guide/recovery' },
                        { text: 'Cron Scheduling', link: '/guide/scheduler' },
                        { text: 'HTTP API & MCP', link: '/guide/http' },
                        { text: 'Controllers', link: '/guide/controllers' },
                        { text: 'Database', link: '/guide/database' },
                        { text: 'Permissions & authup', link: '/guide/permissions' },
                        { text: 'Dashboard', link: '/guide/ui' },
                        { text: 'Testing', link: '/guide/testing' },
                        { text: 'Errors', link: '/guide/errors' },
                        { text: 'Upgrading', link: '/guide/upgrading' },
                    ],
                },
            ],
            '/repositories/': [
                {
                    text: 'Stores & repositories',
                    items: [
                        { text: 'Repository Contract', link: '/repositories/' },
                        { text: 'Memory store', link: '/repositories/memory' },
                        { text: 'Writing a Repository', link: '/repositories/writing-a-repository' },
                        { text: 'Database store', link: '/repositories/database' },
                    ],
                },
            ],
            '/deployment/': [
                {
                    text: 'Deployment',
                    items: [
                        { text: 'Overview', link: '/deployment/' },
                        { text: 'Docker Image', link: '/deployment/docker' },
                        { text: 'Kubernetes & Flux', link: '/deployment/kubernetes' },
                        { text: 'Multiple Replicas', link: '/deployment/replicas' },
                        { text: 'OpenClaw', link: '/deployment/openclaw' },
                        { text: 'WhatsApp', link: '/deployment/whatsapp' },
                        { text: 'Discord', link: '/deployment/discord' },
                        { text: 'Telegram', link: '/deployment/telegram' },
                        { text: 'GitHub App', link: '/deployment/github-app' },
                    ],
                },
            ],
            '/reference/': [
                {
                    text: 'Reference',
                    items: [
                        { text: '@chamvi/core', link: '/reference/' },
                        { text: '@chamvi/access', link: '/reference/access' },
                        { text: '@chamvi/app', link: '/reference/app' },
                        { text: '@chamvi/channel-cron', link: '/reference/channel-cron' },
                        { text: '@chamvi/channel-openclaw', link: '/reference/channel-openclaw' },
                        { text: '@chamvi/chat', link: '/reference/chat' },
                        { text: '@chamvi/chat-discord', link: '/deployment/discord#creatediscordchat' },
                        { text: '@chamvi/chat-telegram', link: '/deployment/telegram#createtelegramchat' },
                        { text: '@chamvi/chat-whatsapp', link: '/deployment/whatsapp#createwhatsappchat' },
                        { text: '@chamvi/cli', link: '/reference/cli' },
                        { text: '@chamvi/coding', link: '/reference/coding' },
                        { text: '@chamvi/coding-claude-code', link: '/guide/claude-code' },
                        { text: '@chamvi/github', link: '/reference/github' },
                        { text: '@chamvi/http', link: '/reference/http' },
                        { text: '@chamvi/knowledge', link: '/reference/knowledge' },
                        { text: '@chamvi/model-gateway', link: '/guide/claude-code#the-model-gateway' },
                        { text: '@chamvi/sandbox', link: '/reference/sandbox' },
                        { text: '@chamvi/skills', link: '/reference/skills' },
                        { text: '@chamvi/store-db-vector', link: '/guide/knowledge#storage' },
                        { text: '@chamvi/test-kit', link: '/reference/test-kit' },
                        { text: '@chamvi/tool-calendar', link: '/reference/tool-calendar' },
                        { text: '@chamvi/tool-files', link: '/reference/tool-files' },
                        { text: '@chamvi/tool-mail', link: '/reference/tool-mail' },
                        { text: '@chamvi/tool-utils', link: '/reference/tool-utils' },
                        { text: '@chamvi/tool-web', link: '/reference/tool-web' },
                        { text: '@chamvi/ui', link: '/reference/ui' },
                    ],
                },
            ],
        },

        socialLinks: [
            { icon: 'github', link: 'https://github.com/chamvi/chamvi' },
        ],

        editLink: {
            pattern: 'https://github.com/chamvi/chamvi/edit/master/packages/docs/src/:path',
            text: 'Edit this page on GitHub',
        },

        search: { provider: 'local' },
    },
});
