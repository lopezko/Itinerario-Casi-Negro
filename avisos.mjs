// Envía los avisos del itinerario. Lo ejecuta GitHub cada 10 minutos (ver .github/workflows/avisos.yml).
// La clave del usuario "avisos" vive en los secretos de GitHub, nunca en este archivo.
process.env.TZ = 'America/Bogota';
const PERSONAS = ['Miguel', 'Martín', 'Juan Diego'], MIN = 60000;
const iso = d => [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
const mas = (f, n) => { const d = new Date(f + 'T12:00:00'); d.setDate(d.getDate() + n); return iso(d); };
const diaSem = f => (new Date(f + 'T12:00:00').getDay() + 6) % 7 + 1;
const hora12 = h => { const [a, b] = h.split(':').map(Number); return (a % 12 || 12) + ':' + String(b).padStart(2, '0') + (a < 12 ? ' a. m.' : ' p. m.'); };
const para = x => { const r = Array.isArray(x.responsables) ? x.responsables : [x.responsable]; const q = r.filter(p => PERSONAS.includes(p)); return q.length ? q : PERSONAS; };
const vio = p => 'vio_' + p.normalize('NFD').replace(/[^A-Za-z]/g, '');
const ocurre = (a, f) => f === a.fecha || (f > a.fecha && (a.repite === 'dia' || (a.repite === 'laboral' && diaSem(f) < 6) || (a.repite === 'semana' && diaSem(f) === diaSem(a.fecha))));

function avance(m, f, D) {
  let a = f, b = f;
  if (m.periodo === 'mes') { a = f.slice(0, 7) + '-01'; b = f.slice(0, 7) + '-31'; } else if (m.periodo !== 'dia') { a = mas(f, 1 - diaSem(f)); b = mas(a, 6); }
  return m.canal ? D.videos.filter(v => v.estado === 'publicado' && v.fecha >= a && v.fecha <= b && (m.canal === '*' || v.canal === m.canal)).reduce((n, v) => n + (Number(v.n) || 1), 0) : D.avances.find(x => x.meta === m.id && x.semana === a)?.n || 0;
}
export function delDia(f, D) {
  const xs = D.agenda.filter(a => ocurre(a, f) && !(a.cumplidas || []).includes(f)).map(a => ({ id: a.id, titulo: a.titulo, tipo: { reunion: 'Reunión', jornada: 'Jornada' }[a.tipo] || 'Objetivo', hora: a.hora, aviso: a.aviso, para: para(a), ir: 'agenda' }));
  for (const t of D.tareas) if (t.fecha === f && t.estado !== 'hecha') xs.push({ id: t.id, titulo: t.tarea, tipo: 'Tarea', hora: t.hora, aviso: t.aviso, para: para(t), ir: 'tareas' });
  for (const m of D.metas) if (m.hora && (m.periodo === 'dia' || (m.periodo === 'mes' ? mas(f, 1).slice(8) === '01' : diaSem(f) === Number(m.diasem || 7))) && avance(m, f, D) < m.meta) xs.push({ id: m.id, titulo: m.titulo, tipo: 'Meta', hora: m.hora, aviso: m.aviso, para: para(m), ir: 'metas' });
  return xs;
}
// Devuelve lo que toca avisar desde ahora hasta "hasta" (y lo que se haya atrasado hasta una hora)
export function pendientes(D, ahora, hasta, enviados) {
  const hoy = iso(new Date(ahora)), sale = [], ya = new Set(enviados);
  const pon = (clave, cuando, x) => { for (const p of x.para) { const k = clave + '|' + p; if (!ya.has(k)) { ya.add(k); sale.push({ ...x, clave: k, persona: p, cuando }); } } };
  for (const f of [hoy, mas(hoy, 1)]) for (const e of delDia(f, D)) {
    if (!e.hora || e.aviso === '' || e.aviso == null) continue;
    const ev = new Date(f + 'T' + e.hora).getTime(), c = ev - Number(e.aviso) * MIN;
    if (c <= hasta && ahora <= Math.max(c, ev) + 60 * MIN) pon([e.id, f, e.hora, e.aviso].join('|'), Math.max(c, ahora), { titulo: e.titulo, texto: e.tipo + ' · ' + (f === hoy ? 'hoy' : 'mañana') + ' a las ' + hora12(e.hora), para: e.para, ir: e.ir });
  }
  for (const n of D.notas) for (const p of n.para || []) if (!n[vio(p)] && ahora - n.cuando < 2 * 864e5) pon('nota|' + n.id, ahora, { titulo: n.autor + ' dejó una nota', texto: String(n.texto).slice(0, 140), para: [p], ir: '' });
  for (const a of D.actividad) if (a.para && ahora - a.cuando < 60 * MIN) pon('act|' + a.id, ahora, { titulo: 'Casi Negro', texto: a.quien + ' ' + a.que, para: a.para.filter(p => p !== a.quien && PERSONAS.includes(p)), ir: 'tareas' });
  const h = new Date(ahora).getHours();
  if (h >= 8 && h < 11) for (const p of PERSONAS) {
    const xs = delDia(hoy, D).filter(e => e.para.includes(p)).sort((a, b) => (a.hora || '99').localeCompare(b.hora || '99')), atras = D.tareas.filter(t => t.fecha && t.fecha < hoy && t.estado !== 'hecha' && para(t).includes(p)).length;
    const venc = D.suscripciones.filter(s => !s.pausa && !s.pendiente && s.cobro >= hoy && s.cobro <= mas(hoy, 2) && s.paga === p).map(s => s.nombre + ' vence ' + (s.cobro === hoy ? 'hoy' : s.cobro === mas(hoy, 1) ? 'mañana' : 'en 2 días'));
    const t = [xs.slice(0, 3).map(e => (e.hora ? hora12(e.hora) + ' ' : '') + e.titulo).join(', ') + (xs.length > 3 ? ' y ' + (xs.length - 3) + ' más' : ''), atras ? atras + (atras === 1 ? ' tarea atrasada' : ' tareas atrasadas') : '', ...venc].filter(Boolean).join('. ');
    if (t) pon('dia|' + hoy, ahora, { titulo: 'Tu día en Casi Negro', texto: t, para: [p], ir: 'agenda' });
  }
  // lo que vence mañana y no tiene hora, en la tarde
  if (h >= 17 && h < 21) for (const p of PERSONAS) {
    const ms = D.tareas.filter(t => t.fecha === mas(hoy, 1) && !t.hora && t.estado !== 'hecha' && para(t).includes(p));
    if (ms.length) pon('manana|' + hoy, ahora, { titulo: ms.length === 1 ? 'Mañana vence una tarea' : 'Mañana vencen ' + ms.length + ' tareas', texto: ms.slice(0, 3).map(t => t.tarea).join(', ') + (ms.length > 3 ? ' y ' + (ms.length - 3) + ' más' : ''), para: [p], ir: 'tareas' });
  }
  // turno que lleva más de 8 horas en lo mismo
  for (const t of D.turnos || []) { const x = (t.tramos || []).find(x => !x.b); if (!t.fin && x && ahora - x.a > 480 * MIN && PERSONAS.includes(t.quien)) pon('turno|' + t.id + '|' + x.a, ahora, { titulo: '¿Sigues trabajando?', texto: 'Tu turno lleva más de 8 horas abierto. Si olvidaste salir, corrígelo.', para: [t.quien], ir: 'turnos' }); }
  return sale;
}

async function principal() {
  const { initializeApp } = await import('firebase/app'), { getAuth, signInWithEmailAndPassword } = await import('firebase/auth');
  const { getFirestore, collection, getDocs, getDoc, doc, setDoc, deleteDoc, query, where } = await import('firebase/firestore');
  const webpush = (await import('web-push')).default;
  if (!process.env.AVISOS_CLAVE) throw new Error('Falta el secreto AVISOS_CLAVE en GitHub.');
  const app = initializeApp({ apiKey: 'AIzaSyCcp60fkM-r49qlK1M5Twa-bkDRGZqftbo', authDomain: 'casi--itinerario.firebaseapp.com', projectId: 'casi--itinerario', appId: '1:785115049103:web:13e57b8a8af403d17194fa' });
  try { await signInWithEmailAndPassword(getAuth(app), 'avisos@example.com', process.env.AVISOS_CLAVE); }
  catch (e) { throw new Error('El usuario avisos@example.com no pudo entrar. Revisa que exista en Firebase y que la clave sea la misma del secreto. (' + e.code + ')'); }
  const db = getFirestore(app), lee = async (c, ...f) => (await getDocs(query(collection(db, c), ...f))).docs.map(d => ({ ...d.data(), id: d.id }));
  const push = (await getDoc(doc(db, 'ajustes', 'push'))).data();
  if (!push?.priv) { console.log('Todavía nadie ha activado las notificaciones en la página.'); return; }
  webpush.setVapidDetails('https://lopezko.github.io/Itinerario-Casi-Negro/', push.pub, push.priv);
  const eq = (await lee('dispositivos')); console.log('Dispositivos:', eq.length); if (!eq.length) return;
  const manda = async a => { for (const d of eq.filter(d => d.quien === a.persona)) {
    try { await webpush.sendNotification(JSON.parse(d.sub), JSON.stringify({ titulo: a.titulo, texto: a.texto, clave: a.clave, ir: a.ir }), { TTL: 3600, urgency: 'high' }); }
    catch (e) { if (e.statusCode === 404 || e.statusCode === 410) await deleteDoc(doc(db, 'dispositivos', d.id)); else console.log('No llegó a un dispositivo:', e.statusCode || e.message); } } };
  if (process.env.PRUEBA === 'true') { for (const p of PERSONAS) await manda({ persona: p, titulo: 'Casi Negro', texto: 'Las notificaciones funcionan.', clave: 'prueba' }); console.log('Aviso de prueba enviado.'); return; }
  const ahora = Date.now(), hoy = iso(new Date(ahora)), D = {};
  [D.agenda, D.metas, D.notas, D.suscripciones, D.avances, D.tareas, D.actividad, D.videos] = await Promise.all([lee('agenda'), lee('metas'), lee('notas'), lee('suscripciones'), lee('avances', where('semana', '>=', mas(hoy, -31))), lee('tareas', where('fecha', '>', '')), lee('actividad', where('cuando', '>', ahora - 60 * MIN)), lee('videos', where('fecha', '>=', mas(hoy, -31)))]);
  D.turnos = await lee('turnos', where('fin', '==', 0));
  const ref = doc(db, 'ajustes', 'avisos'); let enviados = (await getDoc(ref)).data()?.enviados || [];
  const xs = pendientes(D, ahora, ahora + 11 * MIN, enviados).sort((a, b) => a.cuando - b.cuando); console.log('Avisos por mandar:', xs.length);
  for (const a of xs) { const t = a.cuando - Date.now(); if (t > 0) await new Promise(ok => setTimeout(ok, t)); await manda(a); enviados = [...enviados, a.clave].slice(-500); await setDoc(ref, { enviados }); }
}
if (process.env.GITHUB_ACTIONS) principal().then(() => process.exit(0), e => { const t = String(e.message).replace(/\s+/g, ' '); console.error(t); console.log('::error title=Avisos::' + t); process.exit(1); }); // el motivo sale en la página de Actions, sin claves
