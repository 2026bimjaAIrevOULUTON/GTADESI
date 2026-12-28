import { mount, run } from './studio.js';

const $ = (q) => document.querySelector(q);
mount($('#view'));
const fill = (sel, items, label) => { sel.innerHTML = `<option value="">${label}</option>` + items.map((i) => `<option>${i}</option>`).join(''); };
const say = (r) => { $('#out').textContent = JSON.stringify(r, (k, v) => (typeof v === 'string' && v.length > 200 ? v.slice(0, 60) + '… (' + v.length + ' characters)' : v), 1); return r; };
async function refresh() { const r = await run({ do: 'list' }); if (!r.ok) return; fill($('#clip'), r.clips.map((c) => c.name), 'Motion'); fill($('#pose'), r.poses, 'Pose'); fill($('#face'), r.faces, 'Face'); fill($('#shot'), r.shots, 'Camera'); $('#name').textContent = r.character.name || ''; }
async function open(o) { $('#name').textContent = 'Loading…'; say(await run({ do: 'load', ...o })); refresh(); }

$('#clip').onchange = (e) => e.target.value && run({ do: 'play', clip: e.target.value }).then(say);
$('#pose').onchange = (e) => e.target.value && run({ do: 'pose', name: e.target.value }).then(say);
$('#face').onchange = (e) => e.target.value && run({ do: 'face', name: e.target.value }).then(say);
$('#shot').onchange = (e) => e.target.value && run({ do: 'camera', shot: e.target.value }).then(say);
$('#file').onchange = async (e) => { const f = e.target.files[0]; if (f) open({ buffer: await f.arrayBuffer() }); };
$('#snap').onclick = async () => { const r = await run({ do: 'snapshot', type: 'png' }); if (r.ok) { const a = document.createElement('a'); a.href = r.image; a.download = 'character.png'; a.click(); } };
$('#send').onclick = async () => { try { say(await run(JSON.parse($('#cmd').value))); refresh(); } catch (e) { say({ ok: false, error: 'That is not valid JSON: ' + e.message }); } };
$('#helpb').onclick = () => run({ do: 'help' }).then(say);
addEventListener('studio', (e) => { if (e.detail.do === 'load' || e.detail.do === 'savePose') refresh(); });
addEventListener('dragover', (e) => e.preventDefault());
addEventListener('drop', async (e) => { e.preventDefault(); const f = e.dataTransfer.files[0]; if (f) open({ buffer: await f.arrayBuffer() }); });

const q = new URLSearchParams(location.search);
(async () => { if (q.get('model')) await open({ url: q.get('model') }); if (q.get('run')) say(await run(q.get('run'))); window.studioReady = true; })();
