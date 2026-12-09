// GET /api/gift?slug=…  → public info for the friend and recipient pages (never the messages: only how many, and how
// each voice's item looks on the gift, so the friends' page draws the gift as the dashboard and the recipient see it)
// Kept by Vercel's edge for 30 s: counting the voices lists the gift's folder, a costly Blob operation, and this
// is asked on every visit to a friend's or the recipient's page. Nothing secret is in it.
import { route, send, query } from '../lib/http.js';
import { loadGift, publicGift, loadMessages } from '../lib/gifts.js';

export default route({
  async GET(req, res) {
    const { slug } = query(req);
    const gift = await loadGift(slug);
    const saved = (await loadMessages(gift.slug, gift)).filter((m) => m.finalText || m.demo); // as countMessages()
    const count = saved.length;
    const looks = saved.map((m) => ({ candle: m.candle || null, flower: m.flower || null, lantern: m.lantern || null, dish: m.dish || null, item: m.item || null }));
    send(res, 200, { gift: publicGift(gift), count, looks, now: new Date().toISOString() }, {
      'Cache-Control': 'public, max-age=0, s-maxage=30, stale-while-revalidate=60'
    });
  }
});
