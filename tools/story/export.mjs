// Writes the story as one JSON file and as two readable Markdown files, all from src/story.
// Usage: node tools/story/export.mjs <output folder>
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import * as S from '../../src/story/index.js';

const out = process.argv[2];
if (!out) throw new Error('Usage: node tools/story/export.mjs <output folder>');
mkdirSync(out, { recursive: true });

const name = Object.fromEntries(S.CAST.map((c) => [c.id, c.name.split(' ')[0]]));
const row = (...cells) => `| ${cells.map((c) => String(c).replaceAll('|', '/')).join(' | ')} |`;
const table = (head, rows) => [row(...head), row(...head.map(() => '---')), ...rows.map((r) => row(...r))].join('\n');
const signed = (n) => (n > 0 ? `+${n}` : `${n}`);
const METER = { naam: 'Naam', garmi: 'Garmi', udhaar: 'Udhaar', bharosaS: 'Sukriti\'s trust', bharosaA: 'Arush\'s trust' };

const bible = `# Raat Ki EMI: story bible

*Aadmi bhi kishton mein bikta hai.*

Arush Dahiya, a broke lighting technician in Sector 76, Noida, clears his last EMI with drug money and goes back for more. Over one winter he gains a fortune, opens his marriage, loses it, and finds out that the EMI was never his own idea. His wife Sukriti has the whole thing on tape.

There are ${S.SEASONS.length} seasons, ${S.CHAPTERS.length} chapters, ${S.CAST.length} characters and two endings per player story: one for the crime, one for the marriage. The game opens on day 76 of the marriage, 25 November, and closes on day 176, the evening of Holi.

## The seven seasons

${table(['Season', 'When', 'What happens'], S.SEASONS.map((s) => [`**${s.n}. ${s.title}** (${s.mean})`, s.dates, s.arc]))}

## Who is tied to whom

![Relationship map](map.png)

Follow three lines first. **The debt:** Devyani ruined Omveer, then lent to his son. **The paper:** Jasbir signed a blank sheet, Orbit wrote Dinesh's name on it, and Arush is asked to sign the next one. **The secret:** Mei's cover is an affair with Arush, so protecting her costs him Sukriti.

## The three secrets under the story

1. **The six names.** The red ledger has six workers crossed out. Raghu is one. Another, generator operator Dinesh Rawat, died in a locked shed.
2. **The lamps.** Orbit lends equipment money to technicians in trouble, then moves its drug inside their flight cases. Arush has been a courier since his first instalment.
3. **The tape.** On the night Raghu fell, Sukriti recorded Devyani saying "Guest likh do. Dinesh wala format."

${table(['Crossed-out name', 'Job', 'What happened'], S.LEDGER.map((l) => [l.name, l.job, l.fate]))}

## Names, old and new

${table(['Old name', 'New name', 'Alias', 'Why the alias'], S.CAST.map((c) => [c.was, `**${c.name}**`, c.alias, c.why]))}

## The cast

${S.CAST.map((c) => `### ${c.name}, "${c.alias}"

**Age ${c.age}. ${c.role}.** ${c.who}

- **Wants:** ${c.wants} **Needs:** ${c.needs}
- **Secret:** ${c.secret}
- **Tell:** ${c.tell}
- **Links:** ${c.links.map(([to, t]) => `${name[to]} (${t.replace(/\.$/, '')})`).join('; ')}

> ${c.line}`).join('\n\n')}

## Winter wardrobe

Everything is glamorous and opaque. Velvet, satin, wool, boots and long coats.

${table(['Character', 'Look', 'Outfit'], S.CAST.flatMap((c) => Object.entries(c.outfits).map(([k, v], i) => [i ? '' : `**${c.name}**`, k[0].toUpperCase() + k.slice(1), v])))}

## Playing it as a couple

One player is Arush, the other is Sukriti. Each has a private information channel, and the best moments come from what one knows and the other only suspects. In single player you switch between them.

- Before each romance chapter both players are asked privately. If either says no, a plain version plays, nothing is lost, and nobody is told who declined.
- Everyone in those stories is an adult who can say "bas" at any time. The camera stops at the door and cuts to what comes after.
- The three rules go on the fridge in season 4 and stay in view to the end: **pehle poochna, ghar saath jaana, sach breakfast pe.**

${table(['Meter', 'What it does'], Object.entries(S.METERS).map(([k, v]) => [METER[k], v]))}

## Endings

The crime ending and the marriage ending are decided separately, which gives sixteen pairs.

${table(['Crime ending', 'How you get it', 'What happens'], S.CRIME_ENDINGS.map((e) => [`**${e.title}**`, e.how, e.text]))}

If more than one fits, the first in the table wins.

${table(['Marriage ending', 'How you get it', 'What happens'], S.MARRIAGE_ENDINGS.map((e) => [`**${e.title}**`, e.how, e.text]))}

${S.FINAL_IMAGE}
`;

const VARIANT = { bahi_kept: 'If the ledger went to Mallika', bahi_sold: 'If the ledger was sold', tomar_paid: 'If you paid Tomar' };
const NEEDS = { told_by_partner: 'only if Sukriti shares her secret', raghu_consented: 'only if Raghu gave permission' };
const WHO = { arush: 'Only Arush knows', sukriti: 'Only Sukriti knows', both: 'Both players' };

const chapterMd = (s, c, i) => `### ${s.n}.${i + 1} ${c.title}

*Day ${c.day}, ${c.time}. ${c.where}.${c.pov === 'sukriti' ? ' Played as Sukriti.' : ''}*

${c.story}

**You play**

${c.play.map((p) => `- ${p}`).join('\n')}

**Co-op.** Arush: ${c.coop.arush} Sukriti: ${c.coop.sukriti} **${WHO[c.coop.secret.who]}:** ${c.coop.secret.text}
${(c.variants ?? []).map((v) => `\n**${VARIANT[v.if]}:** ${v.text}\n`).join('')}${c.cut ? `\n**The camera cuts.** ${c.cut}\n` : ''}${c.skip ? `\n**If either player declines.** ${c.skip}\n` : ''}
**Choice: ${c.choice.ask}**

${c.choice.options.map((o) => `- **${o.text}**${o.needs ? ` (${NEEDS[o.needs]})` : ''}: ${o.then}${o.add ? ` *${Object.entries(o.add).map(([k, v]) => `${METER[k]} ${signed(v)}`).join(', ')}.*` : ''}`).join('\n')}
${c.after ? `\n${c.after}\n` : ''}
> ${c.line[0]}: "${c.line[1]}"`;

const chapters = `# The chapters

${S.SEASONS.map((s) => `## Season ${s.n}: ${s.title}

*${s.dates}. "${s.line}"*

${s.arc}${s.note ? `\n\n${s.note}` : ''}

${s.chapters.map((c, i) => chapterMd(s, c, i)).join('\n\n')}`).join('\n\n')}
`;

writeFileSync(join(out, 'bible.md'), bible);
writeFileSync(join(out, 'chapters.md'), chapters);
writeFileSync(join(out, 'story.json'), JSON.stringify({
  title: S.TITLE, meters: S.METERS, cast: S.CAST, ledger: S.LEDGER, seasons: S.SEASONS,
  endings: { crime: S.CRIME_ENDINGS, marriage: S.MARRIAGE_ENDINGS, finalImage: S.FINAL_IMAGE },
}, null, 1));
console.log(`${S.CHAPTERS.length} chapters and ${S.CAST.length} characters written to ${out}`);
