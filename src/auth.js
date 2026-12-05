import { timingSafeEqual } from 'node:crypto';

function safeEqual(a = '', b = '') {
  const bufferA = Buffer.from(a);
  const bufferB = Buffer.from(b);
  return bufferA.length === bufferB.length && timingSafeEqual(bufferA, bufferB);
}

/**
 * Skyddar adminsidor med Basic Auth (ADMIN_USER / ADMIN_PASSWORD).
 */
export function requireAdmin(req, res, next) {
  const [scheme, encoded] = (req.headers.authorization ?? '').split(' ');

  if (scheme === 'Basic' && encoded) {
    const [user, ...rest] = Buffer.from(encoded, 'base64').toString().split(':');
    const password = rest.join(':');

    if (
      process.env.ADMIN_PASSWORD &&
      safeEqual(user, process.env.ADMIN_USER) &&
      safeEqual(password, process.env.ADMIN_PASSWORD)
    ) {
      return next();
    }
  }

  res.set('WWW-Authenticate', 'Basic realm="13jel Studio", charset="UTF-8"');
  res.status(401).send('Inloggning krävs');
}