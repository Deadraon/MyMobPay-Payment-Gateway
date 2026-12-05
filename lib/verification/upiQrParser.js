import jsQR from 'jsqr';

function isValidUpiVpaFormat(vpa) {
  if (!vpa || typeof vpa !== 'string') return false;
  const clean = vpa.trim();
  if (clean === 'pending@upi' || clean.startsWith('pending@')) return false;
  return /^[a-zA-Z0-9._-]+@[a-zA-Z0-9.-]+$/.test(clean);
}

function isValidMidFormat(mid) {
  if (!mid || typeof mid !== 'string') return false;
  return /^[A-Za-z0-9_-]{8,40}$/.test(mid.trim());
}

/**
 * Parses a decoded QR text payload (typically `upi://pay?pa=...&pn=...`)
 * and extracts UPI ID, payee name, and optional MID metadata.
 */
export function parseUpiQrPayload(rawPayload) {
  if (!rawPayload || typeof rawPayload !== 'string') {
    return null;
  }

  const trimmed = rawPayload.trim();
  if (!trimmed) return null;

  let queryStr = '';
  if (/^upi:\/\//i.test(trimmed)) {
    const qIdx = trimmed.indexOf('?');
    queryStr = qIdx >= 0 ? trimmed.slice(qIdx + 1) : '';
  } else if (trimmed.includes('pa=')) {
    const qIdx = trimmed.indexOf('?');
    queryStr = qIdx >= 0 ? trimmed.slice(qIdx + 1) : trimmed;
  } else if (isValidUpiVpaFormat(trimmed)) {
    const upiId = trimmed;
    const isPaytmQr =
      /^paytmqr/i.test(upiId) ||
      /@(?:paytm|ptybl|ptaxis|pthdfc|ptsbi|pticici)$/i.test(upiId);
    return {
      upiId,
      payeeName: '',
      mid: '',
      paytmQrCode: '',
      isPaytmQr,
      raw: trimmed,
    };
  } else {
    return null;
  }

  const params = new URLSearchParams(queryStr);
  const pa = (params.get('pa') || '').trim();
  if (!isValidUpiVpaFormat(pa)) {
    return null;
  }

  const pn = (params.get('pn') || '').trim();
  const rawMid = (params.get('mid') || params.get('merchantId') || '').trim();
  const mid = isValidMidFormat(rawMid) ? rawMid : '';
  const paytmQrCode = (params.get('paytmqr') || '').trim();
  const isPaytmQr = Boolean(
    paytmQrCode ||
      /^paytmqr/i.test(pa) ||
      /@(?:paytm|ptybl|ptaxis|pthdfc|ptsbi|pticici)$/i.test(pa)
  );

  return {
    upiId: pa,
    payeeName: pn,
    mid,
    paytmQrCode,
    isPaytmQr,
    raw: trimmed,
  };
}

function scanCanvasRegion(ctx, sx, sy, sw, sh, targetMaxDim = 900) {
  const scale = Math.min(1, targetMaxDim / Math.max(sw, sh));
  const w = Math.max(1, Math.round(sw * scale));
  const h = Math.max(1, Math.round(sh * scale));

  const tempCanvas = document.createElement('canvas');
  tempCanvas.width = w;
  tempCanvas.height = h;
  const tCtx = tempCanvas.getContext('2d', { willReadFrequently: true });
  if (!tCtx) return null;

  tCtx.fillStyle = '#ffffff';
  tCtx.fillRect(0, 0, w, h);
  tCtx.drawImage(ctx.canvas, sx, sy, sw, sh, 0, 0, w, h);

  const imgData = tCtx.getImageData(0, 0, w, h);
  const direct = jsQR(imgData.data, w, h, { inversionAttempts: 'attemptBoth' });
  if (direct?.data) return direct.data;

  // High-contrast threshold pass for low-contrast / screenshot QRs
  const data = imgData.data;
  for (let i = 0; i < data.length; i += 4) {
    const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
    const v = lum < 140 ? 0 : 255;
    data[i] = v;
    data[i + 1] = v;
    data[i + 2] = v;
    data[i + 3] = 255;
  }
  const binarized = jsQR(data, w, h, { inversionAttempts: 'attemptBoth' });
  return binarized?.data || null;
}

/**
 * Decodes a QR code from an uploaded image File in the browser and extracts UPI details.
 */
export async function decodeUpiQrFromImageFile(file) {
  if (!file) {
    throw new Error('No image file selected.');
  }
  if (!file.type?.startsWith('image/')) {
    throw new Error('Please upload a valid image file (PNG, JPG, WebP).');
  }

  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise((resolve, reject) => {
      const image = new Image();
      image.onload = () => resolve(image);
      image.onerror = () => reject(new Error('Could not read the uploaded image file.'));
      image.src = objectUrl;
    });

    let rawText = null;

    // 1. Try native browser BarcodeDetector first if available (handles standee screenshots well)
    if (typeof window !== 'undefined' && 'BarcodeDetector' in window) {
      try {
        const detector = new window.BarcodeDetector({ formats: ['qr_code'] });
        const detected = await detector.detect(img);
        if (detected && detected.length > 0 && detected[0]?.rawValue) {
          rawText = detected[0].rawValue;
        }
      } catch {
        // Fall back to jsQR
      }
    }

    // 2. Pure-JS jsQR fallback (full image + center-crop passes for phone screenshots/standees)
    if (!rawText) {
      const srcW = img.naturalWidth || img.width;
      const srcH = img.naturalHeight || img.height;
      if (!srcW || !srcH) {
        throw new Error('Uploaded image has invalid dimensions.');
      }

      const baseCanvas = document.createElement('canvas');
      baseCanvas.width = srcW;
      baseCanvas.height = srcH;
      const ctx = baseCanvas.getContext('2d', { willReadFrequently: true });
      if (!ctx) {
        throw new Error('Canvas is unavailable in this browser.');
      }
      ctx.drawImage(img, 0, 0, srcW, srcH);

      rawText =
        scanCanvasRegion(ctx, 0, 0, srcW, srcH, 1000) ||
        scanCanvasRegion(
          ctx,
          Math.round(srcW * 0.12),
          Math.round(srcH * 0.15),
          Math.round(srcW * 0.76),
          Math.round(srcH * 0.65),
          900
        ) ||
        scanCanvasRegion(
          ctx,
          Math.round(srcW * 0.15),
          Math.round(srcH * 0.25),
          Math.round(srcW * 0.7),
          Math.round(srcH * 0.5),
          900
        );
    }

    if (!rawText) {
      throw new Error(
        'Could not detect a QR code in this image. Please upload a clearer or cropped Paytm Business QR screenshot.'
      );
    }

    const parsed = parseUpiQrPayload(rawText);
    if (!parsed) {
      throw new Error(
        'A QR code was found, but it does not contain a valid UPI payment ID (pa=...).'
      );
    }

    return { rawText, parsed };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
