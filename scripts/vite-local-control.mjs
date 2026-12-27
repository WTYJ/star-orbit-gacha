import fs from 'node:fs';
import path from 'node:path';

/**
 * 仅在通过本地启动脚本（GACHA_LOCAL_CONTROL=1）运行时启用的本地优雅关停中间件。
 * 生产静态构建时 enabled=false，页面不显示退出服务按钮。
 */
export function createLocalControlPlugin() {
  const enabled = process.env.GACHA_LOCAL_CONTROL === '1';

  const attachMiddleware = (server) => {
    if (!enabled) return;
    server.middlewares.use('/__local/shutdown', (req, res) => {
      if (req.method !== 'POST') {
        res.statusCode = 405;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ ok: false, message: 'Method Not Allowed' }));
        return;
      }

      const host = String(req.headers.host || '');
      const origin = String(req.headers.origin || '');
      const secFetchSite = String(req.headers['sec-fetch-site'] || '');
      const controlHeader = String(req.headers['x-gacha-local-control'] || '');
      const remote = String(req.socket?.remoteAddress || '');
      const isLoopbackHost = /^((127\.0\.0\.1)|(localhost))(?::\d+)?$/i.test(host);
      const isLoopbackRemote =
        remote === '127.0.0.1' || remote === '::1' || remote === '::ffff:127.0.0.1' || remote === '';
      const isValidOrigin = !origin || origin === `http://${host}`;
      const isSameOriginRequest = controlHeader === '1' && isValidOrigin && secFetchSite !== 'cross-site';

      if (!isLoopbackHost || !isLoopbackRemote || !isSameOriginRequest) {
        res.statusCode = 403;
        res.setHeader('Content-Type', 'application/json; charset=utf-8');
        res.end(JSON.stringify({ ok: false, message: 'Forbidden: same-origin loopback control header required' }));
        return;
      }

      res.statusCode = 200;
      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.end(JSON.stringify({ ok: true, message: 'Server shutting down' }));

      setTimeout(() => {
        try {
          const runtimeDir = path.resolve(process.cwd(), '.runtime');
          const pidFile = path.join(runtimeDir, 'server.pid');
          const portFile = path.join(runtimeDir, 'server.port');
          if (fs.existsSync(pidFile)) {
            const saved = fs.readFileSync(pidFile, 'utf8').trim();
            if (!saved || Number(saved) === process.pid) {
              fs.rmSync(pidFile, { force: true });
              fs.rmSync(portFile, { force: true });
            }
          }
          fs.rmSync('/tmp/gacha-lab-node-runtime', { force: true });
        } catch {
          // 忽略清理异常
        }

        const exitTimer = setTimeout(() => process.exit(0), 600);
        exitTimer.unref?.();
        if (typeof server.close === 'function') {
          Promise.resolve(server.close()).finally(() => process.exit(0));
        } else if (server.httpServer && typeof server.httpServer.close === 'function') {
          server.httpServer.close(() => process.exit(0));
        } else {
          process.exit(0);
        }
      }, 120);
    });
  };

  return {
    enabled,
    plugin: {
      name: 'gacha-local-control',
      configureServer: attachMiddleware,
      configurePreviewServer: attachMiddleware,
    },
  };
}
