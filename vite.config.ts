import { execSync } from 'node:child_process';
import react from '@vitejs/plugin-react';
import { defineConfig, type Plugin } from 'vite';

/**
 * Deployment addresses. In GitHub Actions all three come from the repository
 * itself, so a fork deploys correctly with nothing to edit.
 *
 *   BASE_PATH      /africa-power-clock/   path the site is served from
 *   SITE_URL       https://user.github.io/africa-power-clock/
 *   VITE_REPO_URL  https://github.com/user/africa-power-clock
 */
const withSlash = (value: string) => (value.endsWith('/') ? value : `${value}/`);
const base = process.env.BASE_PATH ? withSlash(process.env.BASE_PATH) : './';
const siteUrl = process.env.SITE_URL ? withSlash(process.env.SITE_URL) : '';

function repositoryUrl(): string {
  if (process.env.VITE_REPO_URL) return process.env.VITE_REPO_URL;
  try {
    const remote = execSync('git config --get remote.origin.url', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
    const match = remote.match(/github\.com[:/](.+?)(?:\.git)?$/);
    return match ? `https://github.com/${match[1]}` : '';
  } catch {
    return '';
  }
}

/** Canonical and Open Graph addresses must be absolute, so add them only when known. */
function absoluteMetadata(): Plugin {
  return {
    name: 'absolute-metadata',
    transformIndexHtml() {
      const image = `${siteUrl}social-preview.png`;
      return [
        { tag: 'meta', attrs: { property: 'og:image', content: image }, injectTo: 'head' },
        { tag: 'meta', attrs: { name: 'twitter:image', content: image }, injectTo: 'head' },
        ...(siteUrl
          ? [
              { tag: 'link', attrs: { rel: 'canonical', href: siteUrl }, injectTo: 'head' as const },
              { tag: 'meta', attrs: { property: 'og:url', content: siteUrl }, injectTo: 'head' as const },
            ]
          : []),
      ];
    },
  };
}

export default defineConfig({
  base,
  plugins: [react(), absoluteMetadata()],
  define: { 'import.meta.env.VITE_REPO_URL': JSON.stringify(repositoryUrl()) },
  build: { target: 'es2022', assetsInlineLimit: 0 },
});
