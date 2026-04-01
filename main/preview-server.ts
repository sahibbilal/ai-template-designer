import * as path from 'path';
import * as fs from 'fs';
import { createServer } from 'http';
import { WebSocketServer, WebSocket } from 'ws';
import * as chokidar from 'chokidar';

let httpServer: ReturnType<typeof createServer> | null = null;
let wss: WebSocketServer | null = null;
let watcher: ReturnType<typeof chokidar.watch> | null = null;
let serveDir = '';

export function startPreviewServer(outputDir: string, port?: number): Promise<number> {
  return new Promise((resolve, reject) => {
    if (httpServer) {
      try {
        watcher?.close();
        wss?.close();
        httpServer.close();
      } catch {
        //
      }
      httpServer = null;
      wss = null;
      watcher = null;
    }

    serveDir = path.resolve(outputDir);
    if (!fs.existsSync(serveDir)) {
      fs.mkdirSync(serveDir, { recursive: true });
    }

    const clients = new Set<WebSocket>();

    httpServer = createServer((req, res) => {
      let file = req.url === '/' || req.url === '' ? 'index.html' : (req.url || '').replace(/^\//, '');
      if (file.includes('..')) {
        res.writeHead(403).end();
        return;
      }
      const filePath = path.join(serveDir, file);
      if (!fs.existsSync(filePath)) {
        const indexPath = path.join(serveDir, 'index.html');
        if (fs.existsSync(indexPath)) {
          res.writeHead(200, { 'Content-Type': 'text/html' });
          res.end(fs.readFileSync(indexPath));
          return;
        }
        res.writeHead(404).end('Not found');
        return;
      }
      const ext = path.extname(filePath);
      const types: Record<string, string> = {
        '.html': 'text/html',
        '.css': 'text/css',
        '.js': 'application/javascript',
        '.png': 'image/png',
        '.jpg': 'image/jpeg',
        '.svg': 'image/svg+xml',
        '.ico': 'image/x-icon',
      };
      res.setHeader('Content-Type', types[ext] || 'application/octet-stream');
      let content = fs.readFileSync(filePath);
      if (ext === '.html') {
        const liveReloadScript = '<script>(function(){var u="ws://"+location.host+"/__live";var w=new WebSocket(u);w.onmessage=function(){location.reload();};})();</script></body>';
        const str = content.toString();
        const bodyEnd = str.lastIndexOf('</body>');
        if (bodyEnd >= 0) {
          content = Buffer.from(str.slice(0, bodyEnd) + liveReloadScript + str.slice(bodyEnd), 'utf-8');
        }
      }
      res.end(content);
    });

    wss = new WebSocketServer({ noServer: true });
    wss.on('connection', (ws: WebSocket) => {
      clients.add(ws);
      ws.on('close', () => clients.delete(ws));
    });

    httpServer.on('upgrade', (request, socket, head) => {
      const pathname = request.url || '';
      if (pathname === '/__live') {
        wss!.handleUpgrade(request, socket, head, (ws: WebSocket) => {
          wss!.emit('connection', ws, request);
        });
      } else {
        socket.destroy();
      }
    });

    watcher = chokidar.watch(serveDir, { ignoreInitial: true });
    watcher.on('change', () => {
      clients.forEach((c) => {
        if (c.readyState === 1) c.send('reload');
      });
    });

    const listenPort = port ?? 3847;
    httpServer.listen(listenPort, '127.0.0.1', () => {
      resolve(listenPort);
    });
    httpServer.on('error', (err) => reject(err));
  });
}

export function stopPreviewServer(): void {
  watcher?.close();
  watcher = null;
  wss?.close();
  wss = null;
  if (httpServer) {
    httpServer.close();
    httpServer = null;
  }
}
