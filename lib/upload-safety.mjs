export const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;
export const MAX_UPLOAD_FILES = 5;

export function getStorageConfig(env = process.env) {
  const { S3_BUCKET, S3_REGION, S3_PUBLIC_BASE_URL, S3_ACCESS_KEY, S3_SECRET_ACCESS_KEY } = env;
  if (typeof S3_BUCKET !== 'string' || !/^[a-z0-9][a-z0-9.-]{1,61}[a-z0-9]$/.test(S3_BUCKET) ||
      typeof S3_REGION !== 'string' || !/^[a-z0-9-]+$/.test(S3_REGION) ||
      typeof S3_PUBLIC_BASE_URL !== 'string' || Boolean(S3_ACCESS_KEY) !== Boolean(S3_SECRET_ACCESS_KEY)) {
    return null;
  }
  let url;
  try {
    url = new URL(S3_PUBLIC_BASE_URL);
  } catch {
    return null;
  }
  if (url.protocol !== 'https:' || url.username || url.password || url.search || url.hash) return null;
  return {
    bucket: S3_BUCKET,
    region: S3_REGION,
    publicBaseUrl: url.href.replace(/\/+$/, ''),
    ...(S3_ACCESS_KEY ? { credentials: { accessKeyId: S3_ACCESS_KEY, secretAccessKey: S3_SECRET_ACCESS_KEY } } : {}),
  };
}

// Do not derive an executable suffix or MIME type from the supplied filename.
export function detectImage(buffer) {
  if (!Buffer.isBuffer(buffer)) return null;
  if (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89,0x50,0x4e,0x47,0x0d,0x0a,0x1a,0x0a]))) {
    return { extension: 'png', type: 'image/png' };
  }
  if (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { extension: 'jpg', type: 'image/jpeg' };
  }
  if (buffer.length >= 12 && buffer.toString('ascii', 0, 4) === 'RIFF' && buffer.toString('ascii', 8, 12) === 'WEBP') {
    return { extension: 'webp', type: 'image/webp' };
  }
  return null;
}
