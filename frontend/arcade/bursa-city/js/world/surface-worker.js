/** Unpacks the pictures of the surface map beside the main thread: {urls, w, h, strip} in, the bytes out. */
import { loadAsset } from '../core/asset.js';
import { firstBytes } from './blocks.js';

onmessage = async ({ data: { urls, w, h, strip } }) => {
  try {
    const out = new Uint8Array(w * h);
    const c = new OffscreenCanvas(w, strip);
    const x = c.getContext('2d', { willReadFrequently: true });
    const files = urls.map((u) => loadAsset(u, 'blob'));
    for (const f of files) f.catch(() => {});
    for (let k = 0; k < files.length; k++) {
      const img = await createImageBitmap(await files[k], { colorSpaceConversion: 'none' });
      x.drawImage(img, 0, 0);
      firstBytes(x.getImageData(0, 0, w, img.height).data, out, k * strip * w);
      img.close();
    }
    postMessage(out, [out.buffer]);
  } catch (e) {
    postMessage(String(e?.message ?? e));
  }
};
