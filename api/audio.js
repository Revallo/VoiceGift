// GET /api/audio?slug=…&id=…&k=…  or  …&token=…
// Streams one recording: to the logged-in recipient (k = the recipient's key + pin), to the person who recorded it (token). Never to the organizer.
import { route, send, query, HttpError } from '../lib/http.js';
import { loadGift, openWith, tookBack, findMessage, loadAudio } from '../lib/gifts.js';
import { currentUser } from '../lib/accounts.js';
import { SAMPLE_SLUG, sampleMessages, demoAudio } from '../lib/demo.js';

export default route({
  async GET(req, res) {
    const q = query(req);
    let buf;
    if (q.slug === SAMPLE_SLUG) {
      // the sample gift: a demo recording (TTS), open to anyone. No stored voice can be reached this way.
      const demo = (await sampleMessages()).find((m) => m.id === String(q.id || ''));
      buf = demo && await demoAudio(demo);
    } else {
      const gift = await loadGift(q.slug);
      const { msg } = await findMessage(gift.slug, String(q.id || ''), gift);
      const own = q.token && q.token === msg.token;
      const user = await currentUser(req);
      if (!own && gift.ownerId && user?.id === gift.ownerId) throw new HttpError(403, 'Friends’ voices are only for the recipient');
      if (!own && (!user || tookBack(gift, user) || !(await openWith(gift, user, q.k, q.pin)))) throw new HttpError(403, 'Not allowed');
      buf = await loadAudio(msg);
    }
    if (!buf) throw new HttpError(404, 'Recording not found');

    const headers = { 'Content-Type': 'audio/wav', 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, max-age=3600' };
    const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
    if (range) {
      // iOS Safari asks for byte ranges before playing audio.
      let start = range[1] === '' ? buf.length - Number(range[2]) : Number(range[1]);
      let end = range[1] !== '' && range[2] !== '' ? Number(range[2]) : buf.length - 1;
      start = Math.max(0, start);
      end = Math.min(buf.length - 1, end);
      if (start > end) return send(res, 416, null, { 'Content-Range': `bytes */${buf.length}` });
      return send(res, 206, buf.subarray(start, end + 1), { ...headers, 'Content-Range': `bytes ${start}-${end}/${buf.length}`, 'Content-Length': String(end - start + 1) });
    }
    send(res, 200, buf, { ...headers, 'Content-Length': String(buf.length) });
  }
});
