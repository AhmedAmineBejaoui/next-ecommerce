export function allowMethod(req, res, methods) {
  if (methods.includes(req.method)) return true;
  res.setHeader('Allow', methods);
  res.status(405).json({ message: 'Method not allowed' });
  return false;
}

export function isObjectId(value) {
  return typeof value === 'string' && /^[0-9a-f]{24}$/i.test(value);
}

export function isRecord(value) {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
