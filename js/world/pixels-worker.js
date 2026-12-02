// A picture's one channel read off the page's own thread: fetched, decoded and drawn here, and the page handed its
// numbers. The cities' maps of where a house stands (cities/<city>-built.png, 2 m a pixel: 3,000 by 3,500 pixels and
// more) had each held the walk still for a tenth of a second as the cities came in (cityblocks.js).
// In: { url, channel (0 red .. 3 alpha), over }. Out: { w, h, px: Uint8Array } or { error }; with `over` a number,
// { w, h, bits: Uint8Array } - a bit a pixel, pixel k's in byte k >> 3 at bit k & 7, set where the channel is over
// `over`: the cities' built maps, of which the walk asks no more (cityblocks.js packBits), an eighth of the bytes.
// (a picture the host fails to send is asked for again: again.js; where that cannot be had, asked once, as before)
try { importScripts('../again.js'); } catch { /* (asked once) */ }
self.onmessage = async (e) => {
  const { url, channel = 0, over = null } = e.data;
  try {
    const blob = await (await fetch(url)).blob();
    const bmp = await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    const c = new OffscreenCanvas(bmp.width, bmp.height), g = c.getContext('2d', { willReadFrequently: true });
    g.drawImage(bmp, 0, 0);
    const d = g.getImageData(0, 0, bmp.width, bmp.height).data, n = bmp.width * bmp.height;
    if (typeof over === 'number') {
      const bits = new Uint8Array((n + 7) >> 3);
      for (let k = 0; k < n; k++) if (d[k * 4 + channel] > over) bits[k >> 3] |= 1 << (k & 7);
      self.postMessage({ w: bmp.width, h: bmp.height, bits }, [bits.buffer]);
    } else {
      const px = new Uint8Array(n);
      for (let k = 0; k < n; k++) px[k] = d[k * 4 + channel];
      self.postMessage({ w: bmp.width, h: bmp.height, px }, [px.buffer]);
    }
    bmp.close?.();
  } catch (err) {
    self.postMessage({ error: String(err) });
  }
};
