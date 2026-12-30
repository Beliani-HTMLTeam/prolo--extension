import { defineConfig } from 'wxt';
import { LINK_PREVIEW_DOMAINS } from './src/config/linkPreview';

// See https://wxt.dev/api/config.html
export default defineConfig({
  srcDir: 'src',
  modules: ['@wxt-dev/module-react'],
  manifest: {
    key: 'MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8AMIIBCgKCAQEA4kjsaFaJIAOasJYoxNqcfIdoO4w/0IjrECIoC9lc32SRoBeu7q/+iyViclAaeeeNSjrjd0h+/fGfcgWTgSpQuHhsub88MxzyzTz8mQpDS8DZcX4aps4NTOXBF0DWhgBh7iGJqDDT8lYQGyX321iON7ULKE5/2zwXt7LAHEIrhG+7t/RujufgCEIMXOk8bI6E798Ar2Da2vbG/Dq+OEvNDImScOQUr8LCBUrQkbKDf3zyqeljkaz/DYXrbiqW4CWwF36LAnyogArax00eXmFeNdStHhKSxDJFk+bzfYNlQ+K70/ALEwIpBx7OVGNieQDn2mhMPWM5W0pukx4aKoVqIwIDAQAB',
    permissions: [
      'identity',
      'tabs',
      'scripting',
      'activeTab',
      'storage',
      'notifications',
      'declarativeNetRequestWithHostAccess',
    ],
    host_permissions: ['*://*.prologistics.info/*', ...LINK_PREVIEW_DOMAINS.map(domain => `*://*.${domain}/*`)],
    declarative_net_request: {
      // see shop_cat.content/page/location.ts
      rule_resources: [{ id: 'shop_cat', enabled: true, path: 'rules/shop_cat.json' }],
    },
    oauth2: {
      client_id: '620476405318-l5rhlmosiumfh3i514o0dg9ip8u30ole.apps.googleusercontent.com',
      scopes: ['https://www.googleapis.com/auth/calendar.readonly', 'https://www.googleapis.com/auth/userinfo.profile'],
    },
    browser_specific_settings: {
      gecko: {
        id: 'prolo--extension@beliani',
        strict_min_version: '140.0',
        data_collection_permissions: {
          required: [
            'authenticationInfo',
            'personalCommunications',
            'personallyIdentifyingInfo',
            'browsingActivity',
            'websiteContent',
          ],
        },
      },
    },
  },
  hooks: {
    'build:manifestGenerated': (wxt, manifest) => {
      if (wxt.config.mode === 'development') {
        // add (DEV) suffix to extension's name in dev mode
        manifest.name += ' (DEV)';
      }
    },
  },
  vite: () => ({
    plugins: [
      {
        // Chrome refuses scripting.executeScript files containing Unicode noncharacters ("isn't UTF-8 encoded");
        // the minifier writes CodeMirror's U+FFFF as a raw character. Escape them back (valid in strings,
        // templates and regexes). Needed by the runtime-injected popup-preview editor.
        name: 'escape-unicode-noncharacters',
        // generateBundle runs after minification (renderChunk is too early)
        generateBundle(_options: unknown, bundle: Record<string, { type: string; code?: string }>) {
          for (const chunk of Object.values(bundle)) {
            if (chunk.type !== 'chunk' || !chunk.code) continue;
            chunk.code = chunk.code.replace(
              /[\uFDD0-\uFDEF\uFFFE\uFFFF]/g,
              c => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`,
            );
          }
        },
      },
    ],
  }),
  webExt: {
    disabled: true, // toggle if needed
    startUrls: ['https://prologistics.info', 'https://prolodev.prologistics.info'],
  },
});
