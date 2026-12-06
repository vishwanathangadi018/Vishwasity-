import fs from 'node:fs';
import path from 'node:path';
import dotenv from 'dotenv';
import express from 'express';
import { eq } from 'drizzle-orm';
import { db } from './src/db/index.ts';
import { uploadedFiles } from './src/db/schema.ts';
import { registerSseClient } from './src/server/realtime.ts';
import { adminRouter, UPLOADS_ROOT } from './src/server/routesAdmin.ts';
import { publicStudentRouter } from './src/server/routesPublicStudent.ts';

dotenv.config();

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT || 3000);

  app.use(express.json({ limit: '5mb' }));
  app.use(express.urlencoded({ extended: true }));

  // Ensure API responses always return fresh Admin -> Student changes across instances
  app.use('/api', (_req, res, next) => {
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    next();
  });

  // Serve uploaded PDFs and images from Cloud SQL (shared across all instances) with disk cache fallback
  app.get('/uploads/:bucket/:filename', async (req, res) => {
    const bucket = String(req.params.bucket || '').replace(/[^a-z0-9_-]/gi, '');
    const filename = String(req.params.filename || '').replace(/[^a-z0-9._-]/gi, '');
    if (!bucket || !filename) {
      res.status(404).json({ error: 'File not found.' });
      return;
    }

    const bucketDir = path.resolve(UPLOADS_ROOT, bucket);
    const resolved = path.resolve(bucketDir, filename);

    if (resolved.startsWith(bucketDir + path.sep) && fs.existsSync(resolved)) {
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.sendFile(resolved);
      return;
    }

    try {
      const fileId = `${bucket}/${filename}`;
      const rows = await db
        .select({
          mimeType: uploadedFiles.mimeType,
          content: uploadedFiles.content,
        })
        .from(uploadedFiles)
        .where(eq(uploadedFiles.id, fileId))
        .limit(1);

      if (!rows[0]) {
        res.status(404).json({ error: 'File not found.' });
        return;
      }

      const buf = Buffer.isBuffer(rows[0].content)
        ? rows[0].content
        : Buffer.from(rows[0].content);

      // Populate local ephemeral cache for fast repeat reads
      try {
        if (resolved.startsWith(bucketDir + path.sep)) {
          fs.mkdirSync(bucketDir, { recursive: true });
          fs.writeFileSync(resolved, buf);
        }
      } catch {
        // Ignore read-only disk errors
      }

      res.setHeader('Content-Type', rows[0].mimeType);
      res.setHeader('Content-Length', String(buf.length));
      res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
      res.send(buf);
    } catch (error) {
      console.error('Failed to serve uploaded file:', error);
      res.status(500).json({ error: 'Failed to load uploaded file.' });
    }
  });

  // Real-time Server-Sent Events stream for instant Admin -> Student synchronization
  app.get('/api/realtime', (_req, res) => {
    registerSseClient(res);
  });

  // Mount API routes
  app.use('/api', publicStudentRouter);
  app.use('/api/admin', adminRouter);

  // Multer & JSON error handler
  app.use((err: Error, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    res.status(400).json({ error: err.message || 'Bad request.' });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Vishwasity server running on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Vishwasity server:', err);
  process.exit(1);
});
