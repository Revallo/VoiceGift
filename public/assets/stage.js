// Shared scaffolding for the three scenes (cake, bouquet, lanterns):
// a fixed-size coordinate "stage" scaled to fit its container, the finger-drawing layer,
// and the states every scene's items share (lit, active/speaking, mine, out).

export function div(cls, style) {
  const d = document.createElement('div');
  if (cls) d.className = cls;
  Object.assign(d.style, style);
  return d;
}

export function seeded(seed) {
  let s = seed;
  return () => { s = (s * 16807) % 2147483647; return (s - 1) / 2147483646; };
}

// Fonts for the name on the cake / the wrap / the lantern words (gift.cake.font). Picked in the decorate step.
export const NAME_FONTS = {
  script: { label: 'Script', css: { fontFamily: "'Pacifico', cursive", fontStyle: 'normal', fontWeight: '400' } },
  serif: { label: 'Classic', css: { fontFamily: "'Fraunces', Georgia, serif", fontStyle: 'italic', fontWeight: '600' } },
  hand: { label: 'Handwritten', css: { fontFamily: "'Caveat', cursive", fontStyle: 'normal', fontWeight: '700' } },
  round: { label: 'Playful', css: { fontFamily: "'Fredoka', sans-serif", fontStyle: 'normal', fontWeight: '600' } }
};
export const DEFAULT_FONT = 'script';
let fontsLinked = false;
function linkFonts() {
  if (fontsLinked) return;
  fontsLinked = true;
  const l = document.createElement('link');
  l.rel = 'stylesheet';
  l.href = 'https://fonts.googleapis.com/css2?family=Caveat:wght@700&family=Fraunces:ital,wght@0,600;1,600&family=Fredoka:wght@600&family=Pacifico&display=swap';
  document.head.append(l);
}

// The name text: its font, and (fit) shrinks the size until one line fits the width.
export function nameText(el, fit) {
  let max = 0;
  const refit = () => {
    if (!max) return;
    let s = max;
    el.style.fontSize = `${s}px`;
    if (!fit || !el.clientWidth) return;
    while (el.scrollWidth > el.clientWidth + 1 && s > 12) el.style.fontSize = `${--s}px`;
  };
  if (fit) {
    new ResizeObserver(refit).observe(el); // e.g. when a hidden screen is shown
    document.fonts?.addEventListener?.('loadingdone', refit);
  }
  return {
    setFont(key) { Object.assign(el.style, (NAME_FONTS[key] || NAME_FONTS[DEFAULT_FONT]).css); refit(); },
    setSize(px) { max = px; refit(); },
    refit
  };
}

// What stands behind the gift (gift.cake.backdrop). '' = the occasion's own colour.
export const BACKDROPS = {
  party: { label: 'Party', bg: '' },
  sunny: { label: 'Sunny', bg: 'linear-gradient(180deg, #8A6A3A, #7A4A38)' },
  bubblegum: { label: 'Bubblegum', bg: 'radial-gradient(circle at 20% 25%, #FFFFFF22 0 26px, transparent 27px), radial-gradient(circle at 82% 60%, #FFFFFF1A 0 38px, transparent 39px), linear-gradient(180deg, #7A4A68, #574A84)' },
  // Garden and Blue sky redrawn 2026-12-01 (a flower garden with a picket fence; cartoon clouds, a sun, birds)
  garden: { label: 'Garden', bg: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 390 330' preserveAspectRatio='xMidYMid slice'%3E%3Cdefs%3E%3ClinearGradient id='s' x1='0' y1='0' x2='0' y2='1'%3E%3Cstop offset='0' stop-color='%239FD8F5'/%3E%3Cstop offset='1' stop-color='%23E3F5FC'/%3E%3C/linearGradient%3E%3C/defs%3E%3Crect width='390' height='330' fill='url(%23s)'/%3E%3Ccircle cx='330' cy='52' r='26' fill='%23FFE27A' opacity='.9'/%3E%3Ccircle cx='0' cy='232' r='26' fill='%234C9A4C'/%3E%3Ccircle cx='38' cy='240' r='35' fill='%234C9A4C'/%3E%3Ccircle cx='76' cy='236' r='29' fill='%234C9A4C'/%3E%3Ccircle cx='114' cy='232' r='38' fill='%234C9A4C'/%3E%3Ccircle cx='152' cy='240' r='32' fill='%234C9A4C'/%3E%3Ccircle cx='190' cy='236' r='26' fill='%234C9A4C'/%3E%3Ccircle cx='228' cy='232' r='35' fill='%234C9A4C'/%3E%3Ccircle cx='266' cy='240' r='29' fill='%234C9A4C'/%3E%3Ccircle cx='304' cy='236' r='38' fill='%234C9A4C'/%3E%3Ccircle cx='342' cy='232' r='32' fill='%234C9A4C'/%3E%3Ccircle cx='380' cy='240' r='26' fill='%234C9A4C'/%3E%3Ccircle cx='418' cy='236' r='35' fill='%234C9A4C'/%3E%3Crect x='0' y='214' width='390' height='5' fill='%23FFFFFF'/%3E%3Crect x='0' y='234' width='390' height='5' fill='%23FFFFFF'/%3E%3Cpath d='M-4 250V206l7-8 7 8V250Z' fill='%23FFFFFF' stroke='%23D9D2C5' stroke-width='1'/%3E%3Cpath d='M16 250V206l7-8 7 8V250Z' fill='%23FFFFFF' stroke='%23D9D2C5' stroke-width='1'/%3E%3Cpath d='M36 250V206l7-8 7 8V250Z' fill='%23FFFFFF' stroke='%23D9D2C5' stroke-width='1'/%3E%3Cpath d='M56 250V206l7-8 7 8V250Z' fill='%23FFFFFF' stroke='%23D9D2C5' stroke-width='1'/%3E%3Cpath d='M76 250V206l7-8 7 8V250Z' fill='%23FFFFFF' stroke='%23D9D2C5' stroke-width='1'/%3E%3Cpath d='M96 250V206l7-8 7 8V250Z' fill='%23FFFFFF' stroke='%23D9D2C5' stroke-width='1'/%3E%3Cpath d='M116 250V206l7-8 7 8V250Z' fill='%23FFFFFF' stroke='%23D9D2C5' stroke-width='1'/%3E%3Cpath d='M136 250V206l7-8 7 8V250Z' fill='%23FFFFFF' stroke='%23D9D2C5' stroke-width='1'/%3E%3Cpath d='M156 250V206l7-8 7 8V250Z' fill='%23FFFFFF' stroke='%23D9D2C5' stroke-width='1'/%3E%3Cpath d='M176 250V206l7-8 7 8V250Z' fill='%23FFFFFF' stroke='%23D9D2C5' stroke-width='1'/%3E%3Cpath d='M196 250V206l7-8 7 8V250Z' fill='%23FFFFFF' stroke='%23D9D2C5' stroke-width='1'/%3E%3Cpath d='M216 250V206l7-8 7 8V250Z' fill='%23FFFFFF' stroke='%23D9D2C5' stroke-width='1'/%3E%3Cpath d='M236 250V206l7-8 7 8V250Z' fill='%23FFFFFF' stroke='%23D9D2C5' stroke-width='1'/%3E%3Cpath d='M256 250V206l7-8 7 8V250Z' fill='%23FFFFFF' stroke='%23D9D2C5' stroke-width='1'/%3E%3Cpath d='M276 250V206l7-8 7 8V250Z' fill='%23FFFFFF' stroke='%23D9D2C5' stroke-width='1'/%3E%3Cpath d='M296 250V206l7-8 7 8V250Z' fill='%23FFFFFF' stroke='%23D9D2C5' stroke-width='1'/%3E%3Cpath d='M316 250V206l7-8 7 8V250Z' fill='%23FFFFFF' stroke='%23D9D2C5' stroke-width='1'/%3E%3Cpath d='M336 250V206l7-8 7 8V250Z' fill='%23FFFFFF' stroke='%23D9D2C5' stroke-width='1'/%3E%3Cpath d='M356 250V206l7-8 7 8V250Z' fill='%23FFFFFF' stroke='%23D9D2C5' stroke-width='1'/%3E%3Cpath d='M376 250V206l7-8 7 8V250Z' fill='%23FFFFFF' stroke='%23D9D2C5' stroke-width='1'/%3E%3Cpath d='M396 250V206l7-8 7 8V250Z' fill='%23FFFFFF' stroke='%23D9D2C5' stroke-width='1'/%3E%3Crect x='0' y='250' width='390' height='80' fill='%237CC46A'/%3E%3Cpath d='M0 262Q100 252 200 262T390 258V330H0Z' fill='%236BB85A'/%3E%3Cpath d='M7 277V255' stroke='%233E8E41' stroke-width='2'/%3E%3Ccircle cx='10.6' cy='254.7' r='3.6' fill='%23FF6B8A'/%3E%3Ccircle cx='7.8' cy='258.5' r='3.6' fill='%23FF6B8A'/%3E%3Ccircle cx='3.4' cy='257.1' r='3.6' fill='%23FF6B8A'/%3E%3Ccircle cx='3.4' cy='252.4' r='3.6' fill='%23FF6B8A'/%3E%3Ccircle cx='7.8' cy='250.9' r='3.6' fill='%23FF6B8A'/%3E%3Ccircle cx='6.6' cy='254.7' r='2.4' fill='%23FFE27A'/%3E%3Cpath d='M24 275V253' stroke='%233E8E41' stroke-width='2'/%3E%3Ccircle cx='28.2' cy='253.3' r='3.6' fill='%23FFC93C'/%3E%3Ccircle cx='25.4' cy='257.1' r='3.6' fill='%23FFC93C'/%3E%3Ccircle cx='21.0' cy='255.7' r='3.6' fill='%23FFC93C'/%3E%3Ccircle cx='21.0' cy='251.0' r='3.6' fill='%23FFC93C'/%3E%3Ccircle cx='25.4' cy='249.5' r='3.6' fill='%23FFC93C'/%3E%3Ccircle cx='24.2' cy='253.3' r='2.4' fill='%23FFE27A'/%3E%3Cpath d='M38 281V259' stroke='%233E8E41' stroke-width='2'/%3E%3Ccircle cx='42.3' cy='258.6' r='3.6' fill='%23B57BFF'/%3E%3Ccircle cx='39.5' cy='262.4' r='3.6' fill='%23B57BFF'/%3E%3Ccircle cx='35.1' cy='260.9' r='3.6' fill='%23B57BFF'/%3E%3Ccircle cx='35.1' cy='256.2' r='3.6' fill='%23B57BFF'/%3E%3Ccircle cx='39.5' cy='254.8' r='3.6' fill='%23B57BFF'/%3E%3Ccircle cx='38.3' cy='258.6' r='2.4' fill='%23FFE27A'/%3E%3Cpath d='M49 283V261' stroke='%233E8E41' stroke-width='2'/%3E%3Ccircle cx='53.5' cy='261.1' r='3.6' fill='%23FF8A3D'/%3E%3Ccircle cx='50.7' cy='264.9' r='3.6' fill='%23FF8A3D'/%3E%3Ccircle cx='46.2' cy='263.5' r='3.6' fill='%23FF8A3D'/%3E%3Ccircle cx='46.2' cy='258.8' r='3.6' fill='%23FF8A3D'/%3E%3Ccircle cx='50.7' cy='257.3' r='3.6' fill='%23FF8A3D'/%3E%3Ccircle cx='49.5' cy='261.1' r='2.4' fill='%23FFE27A'/%3E%3Cpath d='M64 282V260' stroke='%233E8E41' stroke-width='2'/%3E%3Ccircle cx='68.3' cy='259.8' r='3.6' fill='%23FFFFFF'/%3E%3Ccircle cx='65.5' cy='263.6' r='3.6' fill='%23FFFFFF'/%3E%3Ccircle cx='61.1' cy='262.2' r='3.6' fill='%23FFFFFF'/%3E%3Ccircle cx='61.1' cy='257.5' r='3.6' fill='%23FFFFFF'/%3E%3Ccircle cx='65.5' cy='256.0' r='3.6' fill='%23FFFFFF'/%3E%3Ccircle cx='64.3' cy='259.8' r='2.4' fill='%23FFE27A'/%3E%3Cpath d='M80 276V254' stroke='%233E8E41' stroke-width='2'/%3E%3Ccircle cx='83.6' cy='253.6' r='3.6' fill='%235CC8FF'/%3E%3Ccircle cx='80.8' cy='257.4' r='3.6' fill='%235CC8FF'/%3E%3Ccircle cx='76.3' cy='256.0' r='3.6' fill='%235CC8FF'/%3E%3Ccircle cx='76.3' cy='251.3' r='3.6' fill='%235CC8FF'/%3E%3Ccircle cx='80.8' cy='249.8' r='3.6' fill='%235CC8FF'/%3E%3Ccircle cx='79.6' cy='253.6' r='2.4' fill='%23FFE27A'/%3E%3Cpath d='M97 289V267' stroke='%233E8E41' stroke-width='2'/%3E%3Ccircle cx='101.4' cy='266.9' r='3.6' fill='%23FF6B8A'/%3E%3Ccircle cx='98.6' cy='270.7' r='3.6' fill='%23FF6B8A'/%3E%3Ccircle cx='94.2' cy='269.2' r='3.6' fill='%23FF6B8A'/%3E%3Ccircle cx='94.2' cy='264.5' r='3.6' fill='%23FF6B8A'/%3E%3Ccircle cx='98.6' cy='263.1' r='3.6' fill='%23FF6B8A'/%3E%3Ccircle cx='97.4' cy='266.9' r='2.4' fill='%23FFE27A'/%3E%3Cpath d='M110 278V256' stroke='%233E8E41' stroke-width='2'/%3E%3Ccircle cx='114.0' cy='256.0' r='3.6' fill='%23FFC93C'/%3E%3Ccircle cx='111.2' cy='259.8' r='3.6' fill='%23FFC93C'/%3E%3Ccircle cx='106.8' cy='258.4' r='3.6' fill='%23FFC93C'/%3E%3Ccircle cx='106.8' cy='253.7' r='3.6' fill='%23FFC93C'/%3E%3Ccircle cx='111.2' cy='252.2' r='3.6' fill='%23FFC93C'/%3E%3Ccircle cx='110.0' cy='256.0' r='2.4' fill='%23FFE27A'/%3E%3Cpath d='M129 291V269' stroke='%233E8E41' stroke-width='2'/%3E%3Ccircle cx='133.0' cy='269.1' r='3.6' fill='%23B57BFF'/%3E%3Ccircle cx='130.3' cy='272.9' r='3.6' fill='%23B57BFF'/%3E%3Ccircle cx='125.8' cy='271.4' r='3.6' fill='%23B57BFF'/%3E%3Ccircle cx='125.8' cy='266.7' r='3.6' fill='%23B57BFF'/%3E%3Ccircle cx='130.3' cy='265.3' r='3.6' fill='%23B57BFF'/%3E%3Ccircle cx='129.0' cy='269.1' r='2.4' fill='%23FFE27A'/%3E%3Cpath d='M144 281V259' stroke='%233E8E41' stroke-width='2'/%3E%3Ccircle cx='147.6' cy='259.1' r='3.6' fill='%23FF8A3D'/%3E%3Ccircle cx='144.9' cy='262.9' r='3.6' fill='%23FF8A3D'/%3E%3Ccircle cx='140.4' cy='261.5' r='3.6' fill='%23FF8A3D'/%3E%3Ccircle cx='140.4' cy='256.8' r='3.6' fill='%23FF8A3D'/%3E%3Ccircle cx='144.9' cy='255.3' r='3.6' fill='%23FF8A3D'/%3E%3Ccircle cx='143.6' cy='259.1' r='2.4' fill='%23FFE27A'/%3E%3Cpath d='M162 275V253' stroke='%233E8E41' stroke-width='2'/%3E%3Ccircle cx='165.8' cy='252.8' r='3.6' fill='%23FFFFFF'/%3E%3Ccircle cx='163.0' cy='256.6' r='3.6' fill='%23FFFFFF'/%3E%3Ccircle cx='158.6' cy='255.2' r='3.6' fill='%23FFFFFF'/%3E%3Ccircle cx='158.6' cy='250.5' r='3.6' fill='%23FFFFFF'/%3E%3Ccircle cx='163.0' cy='249.0' r='3.6' fill='%23FFFFFF'/%3E%3Ccircle cx='161.8' cy='252.8' r='2.4' fill='%23FFE27A'/%3E%3Cpath d='M176 279V257' stroke='%233E8E41' stroke-width='2'/%3E%3Ccircle cx='179.9' cy='257.2' r='3.6' fill='%235CC8FF'/%3E%3Ccircle cx='177.1' cy='261.0' r='3.6' fill='%235CC8FF'/%3E%3Ccircle cx='172.6' cy='259.6' r='3.6' fill='%235CC8FF'/%3E%3Ccircle cx='172.6' cy='254.9' r='3.6' fill='%235CC8FF'/%3E%3Ccircle cx='177.1' cy='253.4' r='3.6' fill='%235CC8FF'/%3E%3Ccircle cx='175.9' cy='257.2' r='2.4' fill='%23FFE27A'/%3E%3Cpath d='M185 276V254' stroke='%233E8E41' stroke-width='2'/%3E%3Ccircle cx='189.2' cy='254.1' r='3.6' fill='%23FF6B8A'/%3E%3Ccircle cx='186.4' cy='257.9' r='3.6' fill='%23FF6B8A'/%3E%3Ccircle cx='181.9' cy='256.5' r='3.6' fill='%23FF6B8A'/%3E%3Ccircle cx='181.9' cy='251.8' r='3.6' fill='%23FF6B8A'/%3E%3Ccircle cx='186.4' cy='250.3' r='3.6' fill='%23FF6B8A'/%3E%3Ccircle cx='185.2' cy='254.1' r='2.4' fill='%23FFE27A'/%3E%3Cpath d='M201 289V267' stroke='%233E8E41' stroke-width='2'/%3E%3Ccircle cx='205.5' cy='266.7' r='3.6' fill='%23FFC93C'/%3E%3Ccircle cx='202.7' cy='270.5' r='3.6' fill='%23FFC93C'/%3E%3Ccircle cx='198.2' cy='269.0' r='3.6' fill='%23FFC93C'/%3E%3Ccircle cx='198.2' cy='264.3' r='3.6' fill='%23FFC93C'/%3E%3Ccircle cx='202.7' cy='262.9' r='3.6' fill='%23FFC93C'/%3E%3Ccircle cx='201.5' cy='266.7' r='2.4' fill='%23FFE27A'/%3E%3Cpath d='M215 284V262' stroke='%233E8E41' stroke-width='2'/%3E%3Ccircle cx='219.4' cy='262.5' r='3.6' fill='%23B57BFF'/%3E%3Ccircle cx='216.7' cy='266.3' r='3.6' fill='%23B57BFF'/%3E%3Ccircle cx='212.2' cy='264.8' r='3.6' fill='%23B57BFF'/%3E%3Ccircle cx='212.2' cy='260.1' r='3.6' fill='%23B57BFF'/%3E%3Ccircle cx='216.7' cy='258.7' r='3.6' fill='%23B57BFF'/%3E%3Ccircle cx='215.4' cy='262.5' r='2.4' fill='%23FFE27A'/%3E%3Cpath d='M234 281V259' stroke='%233E8E41' stroke-width='2'/%3E%3Ccircle cx='238.1' cy='258.7' r='3.6' fill='%23FF8A3D'/%3E%3Ccircle cx='235.3' cy='262.5' r='3.6' fill='%23FF8A3D'/%3E%3Ccircle cx='230.9' cy='261.1' r='3.6' fill='%23FF8A3D'/%3E%3Ccircle cx='230.9' cy='256.4' r='3.6' fill='%23FF8A3D'/%3E%3Ccircle cx='235.3' cy='254.9' r='3.6' fill='%23FF8A3D'/%3E%3Ccircle cx='234.1' cy='258.7' r='2.4' fill='%23FFE27A'/%3E%3Cpath d='M248 275V253' stroke='%233E8E41' stroke-width='2'/%3E%3Ccircle cx='252.4' cy='253.1' r='3.6' fill='%23FFFFFF'/%3E%3Ccircle cx='249.6' cy='256.9' r='3.6' fill='%23FFFFFF'/%3E%3Ccircle cx='245.1' cy='255.5' r='3.6' fill='%23FFFFFF'/%3E%3Ccircle cx='245.1' cy='250.8' r='3.6' fill='%23FFFFFF'/%3E%3Ccircle cx='249.6' cy='249.3' r='3.6' fill='%23FFFFFF'/%3E%3Ccircle cx='248.4' cy='253.1' r='2.4' fill='%23FFE27A'/%3E%3Cpath d='M259 278V256' stroke='%233E8E41' stroke-width='2'/%3E%3Ccircle cx='263.5' cy='255.7' r='3.6' fill='%235CC8FF'/%3E%3Ccircle cx='260.7' cy='259.5' r='3.6' fill='%235CC8FF'/%3E%3Ccircle cx='256.2' cy='258.1' r='3.6' fill='%235CC8FF'/%3E%3Ccircle cx='256.2' cy='253.4' r='3.6' fill='%235CC8FF'/%3E%3Ccircle cx='260.7' cy='251.9' r='3.6' fill='%235CC8FF'/%3E%3Ccircle cx='259.5' cy='255.7' r='2.4' fill='%23FFE27A'/%3E%3Cpath d='M279 282V260' stroke='%233E8E41' stroke-width='2'/%3E%3Ccircle cx='283.4' cy='259.7' r='3.6' fill='%23FF6B8A'/%3E%3Ccircle cx='280.7' cy='263.5' r='3.6' fill='%23FF6B8A'/%3E%3Ccircle cx='276.2' cy='262.0' r='3.6' fill='%23FF6B8A'/%3E%3Ccircle cx='276.2' cy='257.3' r='3.6' fill='%23FF6B8A'/%3E%3Ccircle cx='280.7' cy='255.9' r='3.6' fill='%23FF6B8A'/%3E%3Ccircle cx='279.4' cy='259.7' r='2.4' fill='%23FFE27A'/%3E%3Cpath d='M292 285V263' stroke='%233E8E41' stroke-width='2'/%3E%3Ccircle cx='295.5' cy='262.5' r='3.6' fill='%23FFC93C'/%3E%3Ccircle cx='292.7' cy='266.3' r='3.6' fill='%23FFC93C'/%3E%3Ccircle cx='288.3' cy='264.9' r='3.6' fill='%23FFC93C'/%3E%3Ccircle cx='288.3' cy='260.2' r='3.6' fill='%23FFC93C'/%3E%3Ccircle cx='292.7' cy='258.7' r='3.6' fill='%23FFC93C'/%3E%3Ccircle cx='291.5' cy='262.5' r='2.4' fill='%23FFE27A'/%3E%3Cpath d='M308 279V257' stroke='%233E8E41' stroke-width='2'/%3E%3Ccircle cx='311.6' cy='257.4' r='3.6' fill='%23B57BFF'/%3E%3Ccircle cx='308.9' cy='261.2' r='3.6' fill='%23B57BFF'/%3E%3Ccircle cx='304.4' cy='259.7' r='3.6' fill='%23B57BFF'/%3E%3Ccircle cx='304.4' cy='255.0' r='3.6' fill='%23B57BFF'/%3E%3Ccircle cx='308.9' cy='253.6' r='3.6' fill='%23B57BFF'/%3E%3Ccircle cx='307.6' cy='257.4' r='2.4' fill='%23FFE27A'/%3E%3Cpath d='M325 287V265' stroke='%233E8E41' stroke-width='2'/%3E%3Ccircle cx='329.4' cy='264.6' r='3.6' fill='%23FF8A3D'/%3E%3Ccircle cx='326.6' cy='268.4' r='3.6' fill='%23FF8A3D'/%3E%3Ccircle cx='322.1' cy='266.9' r='3.6' fill='%23FF8A3D'/%3E%3Ccircle cx='322.1' cy='262.2' r='3.6' fill='%23FF8A3D'/%3E%3Ccircle cx='326.6' cy='260.8' r='3.6' fill='%23FF8A3D'/%3E%3Ccircle cx='325.4' cy='264.6' r='2.4' fill='%23FFE27A'/%3E%3Cpath d='M336 284V262' stroke='%233E8E41' stroke-width='2'/%3E%3Ccircle cx='340.0' cy='262.3' r='3.6' fill='%23FFFFFF'/%3E%3Ccircle cx='337.2' cy='266.1' r='3.6' fill='%23FFFFFF'/%3E%3Ccircle cx='332.7' cy='264.7' r='3.6' fill='%23FFFFFF'/%3E%3Ccircle cx='332.7' cy='260.0' r='3.6' fill='%23FFFFFF'/%3E%3Ccircle cx='337.2' cy='258.5' r='3.6' fill='%23FFFFFF'/%3E%3Ccircle cx='336.0' cy='262.3' r='2.4' fill='%23FFE27A'/%3E%3Cpath d='M353 290V268' stroke='%233E8E41' stroke-width='2'/%3E%3Ccircle cx='357.2' cy='267.8' r='3.6' fill='%235CC8FF'/%3E%3Ccircle cx='354.4' cy='271.6' r='3.6' fill='%235CC8FF'/%3E%3Ccircle cx='350.0' cy='270.1' r='3.6' fill='%235CC8FF'/%3E%3Ccircle cx='350.0' cy='265.4' r='3.6' fill='%235CC8FF'/%3E%3Ccircle cx='354.4' cy='263.9' r='3.6' fill='%235CC8FF'/%3E%3Ccircle cx='353.2' cy='267.8' r='2.4' fill='%23FFE27A'/%3E%3Cpath d='M370 279V257' stroke='%233E8E41' stroke-width='2'/%3E%3Ccircle cx='373.8' cy='257.2' r='3.6' fill='%23FF6B8A'/%3E%3Ccircle cx='371.1' cy='261.0' r='3.6' fill='%23FF6B8A'/%3E%3Ccircle cx='366.6' cy='259.5' r='3.6' fill='%23FF6B8A'/%3E%3Ccircle cx='366.6' cy='254.8' r='3.6' fill='%23FF6B8A'/%3E%3Ccircle cx='371.1' cy='253.4' r='3.6' fill='%23FF6B8A'/%3E%3Ccircle cx='369.8' cy='257.2' r='2.4' fill='%23FFE27A'/%3E%3Cpath d='M387 276V254' stroke='%233E8E41' stroke-width='2'/%3E%3Ccircle cx='390.8' cy='254.1' r='3.6' fill='%23FFC93C'/%3E%3Ccircle cx='388.1' cy='257.9' r='3.6' fill='%23FFC93C'/%3E%3Ccircle cx='383.6' cy='256.5' r='3.6' fill='%23FFC93C'/%3E%3Ccircle cx='383.6' cy='251.8' r='3.6' fill='%23FFC93C'/%3E%3Ccircle cx='388.1' cy='250.3' r='3.6' fill='%23FFC93C'/%3E%3Ccircle cx='386.8' cy='254.1' r='2.4' fill='%23FFE27A'/%3E%3C/svg%3E") center / cover no-repeat` },
  sky: { label: 'Blue sky', bg: `url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 390 330' preserveAspectRatio='xMidYMid slice'%3E%3Cdefs%3E%3ClinearGradient id='b' x1='0' y1='0' x2='0' y2='1'%3E%3Cstop offset='0' stop-color='%234FA6E8'/%3E%3Cstop offset='1' stop-color='%23BFE4FB'/%3E%3C/linearGradient%3E%3CradialGradient id='g'%3E%3Cstop offset='0' stop-color='%23FFF6B0'/%3E%3Cstop offset='.55' stop-color='%23FFE066'/%3E%3Cstop offset='1' stop-color='%23FFE066' stop-opacity='0'/%3E%3C/radialGradient%3E%3C/defs%3E%3Crect width='390' height='330' fill='url(%23b)'/%3E%3Ccircle cx='62' cy='60' r='54' fill='url(%23g)'/%3E%3Ccircle cx='62' cy='60' r='24' fill='%23FFD93B' stroke='%23F5B800' stroke-width='2'/%3E%3Cg transform='translate(150 30) scale(1.1)'%3E%3Cpath d='M10 40C-4 40-6 22 8 20C8 6 28 2 34 14C40 0 66 2 66 20C82 18 86 40 70 40Z' fill='%23FFFFFF' stroke='%23D6E9F7' stroke-width='2'/%3E%3Cpath d='M14 34C30 38 56 38 70 34' stroke='%23E4F1FA' stroke-width='4' fill='none' stroke-linecap='round'/%3E%3C/g%3E%3Cg transform='translate(290 110) scale(0.9)'%3E%3Cpath d='M10 40C-4 40-6 22 8 20C8 6 28 2 34 14C40 0 66 2 66 20C82 18 86 40 70 40Z' fill='%23FFFFFF' stroke='%23D6E9F7' stroke-width='2'/%3E%3Cpath d='M14 34C30 38 56 38 70 34' stroke='%23E4F1FA' stroke-width='4' fill='none' stroke-linecap='round'/%3E%3C/g%3E%3Cg transform='translate(-10 150) scale(1.2)'%3E%3Cpath d='M10 40C-4 40-6 22 8 20C8 6 28 2 34 14C40 0 66 2 66 20C82 18 86 40 70 40Z' fill='%23FFFFFF' stroke='%23D6E9F7' stroke-width='2'/%3E%3Cpath d='M14 34C30 38 56 38 70 34' stroke='%23E4F1FA' stroke-width='4' fill='none' stroke-linecap='round'/%3E%3C/g%3E%3Cg transform='translate(220 220) scale(1.3)'%3E%3Cpath d='M10 40C-4 40-6 22 8 20C8 6 28 2 34 14C40 0 66 2 66 20C82 18 86 40 70 40Z' fill='%23FFFFFF' stroke='%23D6E9F7' stroke-width='2'/%3E%3Cpath d='M14 34C30 38 56 38 70 34' stroke='%23E4F1FA' stroke-width='4' fill='none' stroke-linecap='round'/%3E%3C/g%3E%3Cg transform='translate(40 250) scale(0.8)'%3E%3Cpath d='M10 40C-4 40-6 22 8 20C8 6 28 2 34 14C40 0 66 2 66 20C82 18 86 40 70 40Z' fill='%23FFFFFF' stroke='%23D6E9F7' stroke-width='2'/%3E%3Cpath d='M14 34C30 38 56 38 70 34' stroke='%23E4F1FA' stroke-width='4' fill='none' stroke-linecap='round'/%3E%3C/g%3E%3Cpath d='M250 70q5-5 10 0q5-5 10 0' stroke='%232E4A66' stroke-width='2' fill='none' stroke-linecap='round'/%3E%3Cpath d='M276 58q5-5 10 0q5-5 10 0' stroke='%232E4A66' stroke-width='2' fill='none' stroke-linecap='round'/%3E%3Cpath d='M230 90q5-5 10 0q5-5 10 0' stroke='%232E4A66' stroke-width='2' fill='none' stroke-linecap='round'/%3E%3C/svg%3E") center / cover no-repeat` },
  sunset: { label: 'Sunset', bg: 'linear-gradient(180deg, #342B60, #84455F 62%, #A8743F)' },
  night: { label: 'Starry night', bg: 'radial-gradient(circle at 16% 18%, #FFF 0 1.5px, transparent 2px), radial-gradient(circle at 68% 12%, #FFF 0 2px, transparent 2.5px), radial-gradient(circle at 88% 42%, #FFF 0 1.5px, transparent 2px), radial-gradient(circle at 36% 38%, #FFF 0 1.5px, transparent 2px), linear-gradient(180deg, #16215A, #3B3F8F)' },
  // Local backdrops, shown only for their country (gift.cake.local). Muted, so the gift stays the star.
  // Batik kawung: four oval "palm fruit" petals around a dot, in soga brown.
  kawung: { label: 'Batik kawung', local: 'id', bg: 'radial-gradient(circle at 50% 50%, #9A7448 0 2px, transparent 2.6px) 0 0 / 40px 40px, radial-gradient(ellipse 4.6px 7.6px at 50% 29%, #4E3826 94%, transparent) 0 0 / 40px 40px, radial-gradient(ellipse 4.6px 7.6px at 50% 71%, #4E3826 94%, transparent) 0 0 / 40px 40px, radial-gradient(ellipse 7.6px 4.6px at 29% 50%, #4E3826 94%, transparent) 0 0 / 40px 40px, radial-gradient(ellipse 7.6px 4.6px at 71% 50%, #4E3826 94%, transparent) 0 0 / 40px 40px, radial-gradient(circle at 0 0, #6B4E33 0 1.6px, transparent 2.2px) 0 0 / 40px 40px, linear-gradient(180deg, #33241A, #271B13)' },
  // Thai gold: a fine gold lattice on deep plum, like lacquer-and-gold work.
  thaigold: { label: 'Thai gold', local: 'th', bg: 'radial-gradient(circle, #E7B32E55 0 1.6px, transparent 2.2px) 0 0 / 22px 22px, repeating-linear-gradient(45deg, #E7B32E22 0 1px, transparent 1px 15.5px), repeating-linear-gradient(-45deg, #E7B32E22 0 1px, transparent 1px 15.5px), linear-gradient(180deg, #3A1D3E, #26142C)' },
  // Fiesta: a string of banderitas (paper bunting) across the top of the night.
  fiesta: { label: 'Fiesta', local: 'ph', bg: 'conic-gradient(from 150deg at 50% 0, #E85D75 0 60deg, transparent 0) 0 6px / 36px 20px repeat-x, conic-gradient(from 150deg at 50% 0, #F4C531 0 60deg, transparent 0) 12px 6px / 36px 20px repeat-x, conic-gradient(from 150deg at 50% 0, #4FB3D9 0 60deg, transparent 0) 24px 6px / 36px 20px repeat-x, linear-gradient(#FFFFFF55, #FFFFFF55) 0 5px / 100% 1px no-repeat, linear-gradient(180deg, #1E2B4A, #2C2244)' },
  // Imlek: deep lucky red, gold dragon scales along the bottom, soft gold clouds above.
  dragon: { label: 'Dragon red', bg: 'radial-gradient(circle at 50% 100%, transparent 9px, #F2C14E33 9.5px 10.5px, transparent 11px) 0 100% / 22px 12px repeat-x, radial-gradient(circle at 50% 100%, transparent 9px, #F2C14E33 9.5px 10.5px, transparent 11px) 11px calc(100% - 10px) / 22px 12px repeat-x, radial-gradient(ellipse 26px 9px at 22% 20%, #F2C14E2A 96%, transparent), radial-gradient(ellipse 18px 7px at 30% 15%, #F2C14E2A 96%, transparent), radial-gradient(ellipse 30px 10px at 78% 32%, #F2C14E24 96%, transparent), radial-gradient(ellipse 18px 7px at 70% 27%, #F2C14E24 96%, transparent), radial-gradient(ellipse at 50% 0, #C0242C, transparent 70%), linear-gradient(180deg, #8E1018, #5E0A10)' },
  // Tết: lucky red with small gold blossoms.
  tet: { label: 'Tết red', local: 'vn', bg: 'radial-gradient(circle at 30% 30%, #F6C445 0 1.6px, transparent 2.1px) 0 0 / 40px 40px, radial-gradient(circle at 75% 70%, #F6C44588 0 1.4px, transparent 1.9px) 0 0 / 40px 40px, radial-gradient(ellipse at 50% 0, #A3242A, transparent 70%), linear-gradient(180deg, #6E1218, #4A0C12)' }
};

// The thing standing on the gift (gift.cake.topper): an emoji, the age, or the couple's initials.
export function createTopper(parent, { x, base, size }) {
  const el = div('topper', { left: `${x}px`, top: `${base}px`, fontSize: `${size}px` });
  parent.append(el);
  return (topper, value) => {
    el.textContent = topper?.emoji || value || '';
    el.classList.toggle('topper-text', !topper?.emoji);
  };
}

export function createStage(host, W, H, cls = '') {
  linkFonts();
  const wrap = div('stage-wrap');
  const stage = div(`stage ${cls}`.trim(), { width: `${W}px`, height: `${H}px` });
  wrap.append(stage);
  host.append(wrap);
  const glow = div('glow');
  const body = div('scenebody');
  const layer = div('items', { position: 'absolute', inset: '0' }); // the items (candles, flowers, lanterns)
  stage.append(glow, body, layer);

  function fit() {
    const k = wrap.clientWidth / W || 1;
    stage.style.transform = `scale(${k})`;
    wrap.style.height = `${Math.round(H * k)}px`;
  }
  fit();
  new ResizeObserver(fit).observe(wrap);

  // Convert a pointer event to stage coordinates.
  const toStage = (e) => {
    const r = stage.getBoundingClientRect();
    const k = r.width / W;
    return { x: (e.clientX - r.left) / k, y: (e.clientY - r.top) / k };
  };
  // No backdrop picked: the gift stands on the page itself, nothing behind it. A picked backdrop is painted on the
  // stage as a plain rounded picture (gifts.css, 2026-12-03: no blurry edges, no frame).
  const setBackdrop = (key) => {
    const bg = BACKDROPS[key]?.bg || '';
    stage.style.background = bg;
    wrap.classList.toggle('with-backdrop', Boolean(bg));
  };
  return { wrap, stage, glow, body, layer, toStage, size: { w: W, h: H }, setBackdrop };
}

// Stickers on top of the scene, stored with the gift as [emoji, x, y] (centre, stage coordinates).
// Shown on every page; only the decorate step makes them movable (see create.js).
export function createStickers(stage) {
  const layer = div('stickers');
  stage.append(layer);
  let list = [];
  const st = {
    layer,
    onRender: null,
    set(l) { list = (Array.isArray(l) ? l : []).map((s) => [...s]); st.render(); },
    get() { return list.map((s) => [...s]); },
    render() {
      layer.textContent = '';
      list.forEach(([emoji, x, y], i) => {
        const el = div('sticker', { left: `${x}px`, top: `${y}px` });
        el.textContent = emoji;
        el.dataset.i = i;
        layer.append(el);
      });
      st.onRender?.();
    }
  };
  return st;
}

export const BRUSHES = ['#FFFFFF', '#F6B93B', '#FF5A5F', '#5CC8A8', '#6FB7FF', '#2A1328'];

// Dots drawn with a finger, stored with the gift as [x, y, colorIndex].
export function createDrawing(parent, W, H) {
  const canvas = document.createElement('canvas');
  canvas.className = 'draw';
  Object.assign(canvas.style, { width: `${W}px`, height: `${H}px` });
  const dpr = Math.min(3, window.devicePixelRatio || 1);
  canvas.width = W * dpr;
  canvas.height = H * dpr;
  parent.append(canvas);
  const g = canvas.getContext('2d');
  g.scale(dpr, dpr);
  let dots = [];

  function paint() {
    g.clearRect(0, 0, W, H);
    for (const [x, y, c] of dots) {
      g.fillStyle = BRUSHES[c] || BRUSHES[0];
      g.beginPath();
      g.arc(x, y, 3, 0, Math.PI * 2);
      g.fill();
    }
  }
  return {
    setDots(d) { dots = Array.isArray(d) ? d.slice() : []; paint(); },
    getDots() { return dots.slice(); },
    // join = this dot continues the previous stroke, so fill the gap between them
    addDot(x, y, c, join) {
      const last = dots[dots.length - 1];
      if (last && join) {
        const dx = x - last[0], dy = y - last[1];
        const n = Math.min(12, Math.floor(Math.hypot(dx, dy) / 4));
        for (let s = 1; s < n; s++) dots.push([Math.round(last[0] + (dx * s) / n), Math.round(last[1] + (dy * s) / n), c]);
      }
      dots.push([Math.round(x), Math.round(y), c]);
      if (dots.length > 2500) dots = dots.slice(-2500);
      paint();
    }
  };
}

// Item states shared by every scene. `items` is the live array of item elements in message order.
export function itemStates(items, glow) {
  const st = {
    light(i, on = true) {
      const c = items[i];
      if (c && !c.classList.contains('spot')) { c.classList.toggle('lit', on); if (on) c.classList.remove('out'); }
      st.updateGlow();
    },
    lightAll(on = true) { items.forEach((c, i) => st.light(i, on)); },
    // The finale for one item: candle blown out (keepLit false) or lantern released (keepLit true).
    out(i, keepLit = false) {
      const c = items[i];
      if (!c || !c.classList.contains('lit') || c.classList.contains('out')) return;
      c.classList.remove('active', 'speaking');
      if (!keepLit) c.classList.remove('lit');
      c.classList.add('out');
      st.updateGlow();
    },
    setActive(i, speaking = false) { items.forEach((c, k) => { c.classList.toggle('active', k === i); c.classList.toggle('speaking', k === i && speaking); }); },
    mark(i) { items[i]?.classList.add('mine'); },
    litCount() { return items.filter((c) => c.classList.contains('lit') && !c.classList.contains('out')).length; },
    updateGlow() {
      glow.style.opacity = items.length ? (st.litCount() / items.length).toFixed(2) : '0';
    }
  };
  return st;
}
