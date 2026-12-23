import multiparty from 'multiparty';
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { randomUUID } from 'node:crypto';
import { isAdminRequest } from "@/pages/api/auth/[...nextauth]";
import { allowMethod } from "@/lib/api-safety.mjs";
import { getStorageConfig, detectImage, MAX_UPLOAD_BYTES, MAX_UPLOAD_FILES } from "@/lib/upload-safety.mjs";

export default async function handle(req, res) {
  if (!allowMethod(req, res, ['POST'])) return;
  if (!await isAdminRequest(req, res)) return;
  const storage = getStorageConfig();
  if (!storage) return res.status(503).json({ message: 'Image storage is not configured' });

  let directory;
  let client;
  try {
    directory = await mkdtemp(join(tmpdir(), 'ecommerce-upload-'));
    const form = new multiparty.Form({
      uploadDir: directory,
      maxFilesSize: MAX_UPLOAD_BYTES,
      maxFields: MAX_UPLOAD_FILES + 5,
      maxFieldsSize: 16 * 1024,
    });
    let files;
    try {
      files = await new Promise((resolve, reject) => {
        form.parse(req, (err, _fields, parsed) => err ? reject(err) : resolve(parsed));
      });
    } catch (error) {
      const tooLarge = error?.statusCode === 413;
      return res.status(tooLarge ? 413 : 400).json({ message: tooLarge ? 'Upload too large' : 'Invalid upload' });
    }
    if (!files || Object.keys(files).some(key => key !== 'file') ||
        !Array.isArray(files.file) || !files.file.length || files.file.length > MAX_UPLOAD_FILES) {
      return res.status(400).json({ message: 'Upload between one and five image files' });
    }

    const images = [];
    let bytes = 0;
    for (const file of files.file) {
      if (typeof file.path !== 'string' || dirname(file.path) !== directory ||
          !Number.isSafeInteger(file.size) || file.size <= 0 || file.size > MAX_UPLOAD_BYTES) {
        return res.status(400).json({ message: 'Invalid upload file' });
      }
      bytes += file.size;
      if (bytes > MAX_UPLOAD_BYTES) return res.status(413).json({ message: 'Upload too large' });
      const data = await readFile(file.path);
      if (data.length !== file.size) return res.status(400).json({ message: 'Invalid upload file' });
      const image = detectImage(data);
      if (!image) return res.status(415).json({ message: 'Only PNG, JPEG and WebP images are accepted' });
      images.push({ data, ...image });
    }

    client = new S3Client({ region: storage.region, ...(storage.credentials ? { credentials: storage.credentials } : {}) });
    const links = [];
    for (const image of images) {
      const key = randomUUID() + '.' + image.extension;
      await client.send(new PutObjectCommand({
        Bucket: storage.bucket,
        Key: key,
        Body: image.data,
        ContentType: image.type,
      }));
      links.push(storage.publicBaseUrl + '/' + key);
    }
    return res.json({ links });
  } catch {
    return res.status(502).json({ message: 'Image upload failed' });
  } finally {
    if (client) client.destroy();
    if (directory) {
      try {
        await rm(directory, { recursive: true, force: true });
      } catch {
        console.error('Temporary image upload cleanup failed');
      }
    }
  }
}

export const config = {
  api: { bodyParser: false },
};
