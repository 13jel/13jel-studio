import { Router } from 'express';
import { supabase } from '../supabase.js';
import { log } from '../logger.js';
import { LICENSE_KEY_PATTERN } from '../licenses.js';
import {
  DOWNLOAD_LIMIT,
  licenseExpiresAt,
  createSignedFileUrl,
  registerDownload,
} from '../downloads.js';
import { renderDownloadMessage } from '../views/download-page.js';

const router = Router();

/**
 * Publik nedladdning. Licensnyckeln fungerar som hemlig token.
 */
router.get('/download/:key', async (req, res, next) => {
  try {
    const key = String(req.params.key).toUpperCase();

    if (!LICENSE_KEY_PATTERN.test(key)) {
      return res.status(404).send(
        renderDownloadMessage({ title: 'Länken fungerar inte', text: 'Kontrollera att du har kopierat hela länken från mejlet.' })
      );
    }

    const { data: license, error } = await supabase
      .from('licenses')
      .select('*')
      .eq('license_key', key)
      .maybeSingle();

    if (error) throw error;

    if (!license) {
      await log({ source: 'download', action: 'download.not_found', status: 'info', message: `Okänd licensnyckel ${key}` });
      return res.status(404).send(
        renderDownloadMessage({ title: 'Licensen hittades inte', text: 'Kontrollera att du har kopierat hela länken från mejlet.' })
      );
    }

    const base = {
      source: 'download',
      targetType: 'order',
      targetId: license.order_id,
      targetTitle: `${license.order_name} · ${license.product_title}`,
    };

    // Utgången?
    if (Date.now() > licenseExpiresAt(license).getTime()) {
      await log({ ...base, action: 'download.expired', status: 'info', message: `${license.license_key} har gått ut` });
      return res.status(410).send(
        renderDownloadMessage({ title: 'Länken har gått ut', text: 'Nedladdningslänken gällde i 30 dagar. Hör av dig med ditt ordernummer så skickar vi en ny.' })
      );
    }

    // Gränsen nådd?
    if (license.download_count >= DOWNLOAD_LIMIT) {
      await log({ ...base, action: 'download.limit_reached', status: 'info', message: `${license.license_key} har laddats ner ${license.download_count} gånger` });
      return res.status(429).send(
        renderDownloadMessage({ title: 'Max antal nedladdningar', text: `Mönstret har redan laddats ner ${DOWNLOAD_LIMIT} gånger. Hör av dig om du behöver ladda ner det igen.` })
      );
    }

    // Skapa tillfällig länk och räkna nedladdningen
    let signed;
    try {
      signed = await createSignedFileUrl(license);
    } catch (fileError) {
      await log({ ...base, action: 'download.failed', status: 'error', message: fileError.message });
      return res.status(500).send(
        renderDownloadMessage({ title: 'Något gick fel', text: 'Filen kunde inte hämtas just nu. Hör av dig så löser vi det.' })
      );
    }

    await registerDownload(license);
    await log({
      ...base,
      action: 'download.started',
      message: `Nedladdning ${license.download_count + 1} av ${DOWNLOAD_LIMIT}`,
      after: { license_key: license.license_key, file: signed.path },
    });

    res.redirect(303, signed.url);
  } catch (error) {
    next(error);
  }
});

export default router;