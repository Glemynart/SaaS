import type { NextConfig } from 'next';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const appDir = dirname(fileURLToPath(import.meta.url));
const workspaceDir = resolve(appDir, '../..');
const standaloneOutput = process.env.DUSEMA_STANDALONE_OUTPUT === '1';

const nextConfig: NextConfig = {
  // Keep Vercel's normal output by default; Docker opts into standalone.
  output: standaloneOutput ? 'standalone' : undefined,
  outputFileTracingRoot: standaloneOutput ? workspaceDir : undefined,
  serverExternalPackages: ['isomorphic-dompurify'],
  turbopack: {
    root: workspaceDir,
  },
  async headers() {
    return ['/restablecer', '/reset-password'].map((source) => ({
      source,
      headers: [{ key: 'Referrer-Policy', value: 'no-referrer' }],
    }));
  },
};

export default nextConfig;
