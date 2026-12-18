import { randomUUID } from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import multer from 'multer';
import { requireAuth, requireManager } from '../http/auth.js';
import { asyncRoute, Errors, sendOk } from '../http/errors.js';

const here = path.dirname(fileURLToPath(import.meta.url));
export const uploadDir = path.resolve(here, '../../uploads');
const maxBytes = 2 * 1024 * 1024;

const allowed: Record<string, { extension: string; signature: number[] }> = {
  'image/png': { extension: 'png', signature: [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] },
  'image/jpeg': { extension: 'jpg', signature: [0xff, 0xd8, 0xff] },
  'image/webp': { extension: 'webp', signature: [0x52, 0x49, 0x46, 0x46] },
  'image/gif': { extension: 'gif', signature: [0x47, 0x49, 0x46, 0x38] },
};

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: maxBytes, files: 1 },
  fileFilter: (_req, file, callback) => {
    if (allowed[file.mimetype]) callback(null, true);
    else callback(new Error('UNSUPPORTED_TYPE'));
  },
}).single('image');

function uploadMiddleware(req: express.Request, res: express.Response, next: express.NextFunction): void {
  upload(req, res, (error: unknown) => {
    if (error instanceof multer.MulterError) {
      next(Errors.badRequest(error.code === 'LIMIT_FILE_SIZE' ? 'Görsel en fazla 2 MB olabilir.' : 'Görsel yüklenemedi.'));
      return;
    }
    if (error instanceof Error && error.message === 'UNSUPPORTED_TYPE') {
      next(Errors.badRequest('Yalnızca PNG, JPG, WEBP veya GIF yükleyebilirsin.'));
      return;
    }
    if (error) {
      next(Errors.badRequest('Görsel yüklenemedi.'));
      return;
    }
    next();
  });
}

function hasSignature(buffer: Buffer, signature: number[]): boolean {
  return signature.every((byte, index) => buffer[index] === byte);
}

export const uploadRoutes = express.Router();

uploadRoutes.post(
  '/image',
  requireAuth,
  requireManager,
  uploadMiddleware,
  asyncRoute(async (req, res) => {
    const file = req.file;
    if (!file) throw Errors.badRequest('Bir görsel seç.');

    const rule = allowed[file.mimetype];
    if (!rule || !hasSignature(file.buffer, rule.signature)) {
      throw Errors.badRequest('Görsel dosyası geçersiz veya bozuk.');
    }

    await fs.mkdir(uploadDir, { recursive: true });
    const filename = `${randomUUID()}.${rule.extension}`;
    await fs.writeFile(path.join(uploadDir, filename), file.buffer, { flag: 'wx' });
    sendOk(res, { url: `/uploads/${filename}` }, 201);
  }),
);
