import { Router } from 'express';
import { supabase } from '../supabase.js';
import { sendLicenseEmail } from '../email.js';
import { markLicensesEmailed } from '../licenses.js';
import { log } from '../logger.js';

const router = Router();

async function licensesForOrder(orderId) {
  const { data, error } = await supabase
    .from('licenses')
    .select('*')
    .eq('order_id', orderId)
    .order('id');

  if (error) throw error;
  return data;
}

function baseLog(orderId, licenses) {
  return {
    source: 'system',
    targetType: 'order',
    targetId: `gid://shopify/Order/${orderId}`,
    targetTitle: licenses[0]?.order_name ?? `Order ${orderId}`,
  };
}

function backToLogs(res, licenses) {
  const orderName = licenses[0]?.order_name ?? '';
  res.redirect(303, `/logs?q=${encodeURIComponent(orderName)}`);
}

/**
 * Skicka licensmejlet igen
 */
router.post('/orders/:orderId/resend-email', async (req, res, next) => {
  try {
    const orderId = String(req.params.orderId).replace(/\D/g, '');
    const licenses = await licensesForOrder(orderId);
    const base = baseLog(orderId, licenses);

    if (!licenses.length) {
      await log({ ...base, action: 'email.resend_failed', status: 'error', message: 'Ordern har inga licenser' });
      return res.redirect(303, '/logs?status=error');
    }

    const to = licenses[0].customer_email;
    if (!to) {
      await log({ ...base, action: 'email.resend_failed', status: 'error', message: 'Ordern saknar e-postadress' });
      return backToLogs(res, licenses);
    }

    try {
      const emailId = await sendLicenseEmail({
        order: { name: licenses[0].order_name },
        licenses,
        to,
      });
      await markLicensesEmailed(licenses.map((license) => license.id));

      await log({
        ...base,
        action: 'email.resent',
        message: `Licensmejl skickat igen till ${to}`,
        after: { to, resendId: emailId, licenses: licenses.length },
      });
    } catch (error) {
      await log({ ...base, action: 'email.resend_failed', status: 'error', message: error.message });
    }

    backToLogs(res, licenses);
  } catch (error) {
    next(error);
  }
});

/**
 * Återställ nedladdningsräknaren för alla licenser på ordern
 */
router.post('/orders/:orderId/reset-downloads', async (req, res, next) => {
  try {
    const orderId = String(req.params.orderId).replace(/\D/g, '');
    const licenses = await licensesForOrder(orderId);
    const base = baseLog(orderId, licenses);

    if (!licenses.length) {
      await log({ ...base, action: 'download.reset_failed', status: 'error', message: 'Ordern har inga licenser' });
      return res.redirect(303, '/logs?status=error');
    }

    const before = Object.fromEntries(licenses.map((l) => [l.license_key, l.download_count]));

    const { error } = await supabase
      .from('licenses')
      .update({ download_count: 0 })
      .eq('order_id', orderId);

    if (error) {
      await log({ ...base, action: 'download.reset_failed', status: 'error', message: error.message });
    } else {
      await log({
        ...base,
        action: 'download.reset',
        message: `Nedladdningar återställda för ${licenses.length} licens(er)`,
        before: { download_count: before },
        after: { download_count: Object.fromEntries(licenses.map((l) => [l.license_key, 0])) },
      });
    }

    backToLogs(res, licenses);
  } catch (error) {
    next(error);
  }
});

export default router;