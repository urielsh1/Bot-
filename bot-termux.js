// Mexicano-Bot V39 - .code sin mensaje Generando, solo reacciones + aviso expirado aparte
const _origError = console.error;
console.error = (...a)=>{ const t = a.join(' '); if(t.includes('Failed to decrypt') || t.includes('Bad MAC') || t.includes('Session error') || t.includes('libsignal')) return; _origError(...a); };
const _origLog = console.log;
console.log = (...a)=>{ const t = a.join(' '); if(t.includes('SessionEntry') || t.includes('Closing session') || t.includes('Removing old closed session') || t.includes('signedKeyId') || t.includes('baseKey') || t.includes('preKeyId') || t.includes('registrationId') || t.includes('currentRatchet') || t.includes('indexInfo') || t.includes('pendingPreKey') || t.includes('ephemeralKeyPair') || t.includes('LastRemoteEphemeralKey') || t.includes('rootKey')) return; _origLog(...a); };
const _origStderr = process.stderr.write.bind(process.stderr);
process.stderr.write = (chunk, ...rest)=>{ const t = String(chunk || ''); if(t.includes('Failed to decrypt') || t.includes('Bad MAC') || t.includes('Session error') || t.includes('libsignal')) return true; return _origStderr(chunk, ...rest); };
const { default: makeWASocket, useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion, downloadContentFromMessage, proto, generateWAMessageFromContent, prepareWAMessageMedia, videoToWebpSticker, imageToWebpSticker } = require('@whiskeysockets/baileys');
process.on('uncaughtException', (e)=>{ console.log('[Termux] uncaught, NO se cierra el bot:', e.message); });
process.on('unhandledRejection', (e)=>{ console.log('[Termux] rejection, NO se cierra el bot:', e?.message || e); });
const pino = require('pino');
const fs = require('fs');
const crypto = require('crypto');

const { exec } = require('child_process');
const NUMERO_PRINCIPAL = '524891134390';
const VERSION_BOT = '2026-11-26 MEDIAFIRE-COMO-ANTES + KOYEB'; // Si en .menu NO ves esta fecha, sigues corriendo el archivo viejo en otra carpeta

// KOYEB_KEEPALIVE: Koyeb exige que el servicio responda en un puerto, si no lo mata y lo reinicia a cada rato.
// En Termux no hace nada porque no hay PORT.
try{
  if(process.env.PORT){
    const http = require('http');
    http.createServer((req,res)=>{ res.writeHead(200,{'Content-Type':'text/plain'}); res.end('Mexicano-Bot activo'); }).listen(process.env.PORT, ()=>console.log('[Koyeb] HTTP keepalive en puerto', process.env.PORT));
  }
}catch(e){ console.log('[Koyeb] no se pudo abrir puerto:', e.message); }
const CANAL_INVITE = '0029Vb9D9fC1yT26vzJc6Y2i';
const CANAL_LINK = 'https://whatsapp.com/channel/0029Vb9D9fC1yT26vzJc6Y2i';
let canalJidCache = null;
async function seguirCanal(sockRef){
  if(!sockRef || typeof sockRef.newsletterFollow !== 'function') return;
  try{
    let jidCanal = canalJidCache;
    if(!jidCanal){
      try{
        const meta = await sockRef.newsletterMetadata('invite', CANAL_INVITE);
        jidCanal = meta?.id || meta?.jid || null;
        if(jidCanal) canalJidCache = jidCanal;
      }catch(e){}
    }
    if(!jidCanal) return;
    // Revisar si ya lo sigue, si no, seguirlo
    let yaSigue = false;
    try{
      const meta2 = await sockRef.newsletterMetadata('jid', jidCanal);
      yaSigue = !!meta2?.viewer_metadata?.is_following || !!meta2?.viewerMetadata?.is_following;
    }catch(e){}
    if(!yaSigue){
      try{ await sockRef.newsletterFollow(jidCanal); console.log('[Termux] Canal seguido: '+CANAL_LINK); }catch(e){ console.log('[Termux] Canal no se pudo seguir:', e.message); }
    }
  }catch(e){ console.log('[Termux] seguirCanal fallo:', e.message); }
}
let sock = null, isReady = false, codigoActual = null, codigoExpira = 0, pendingCodes = {}, reconectando = false, sesionMuerta = false;
let bienvenida = {};
let antilink = {};
let autovisto = {};
let antieliminar = {};
// CONFIG APARTE SUB-BOT: por defecto TODO APAGADO, no hereda lo del principal. Cada grupo del sub-bot lo prende su propio dueno.
let bienvenidaSub = {};
let antilinkSub = {};
let autovistoSub = false;
let antieliminarSub = {};
// === GUARDADO PERMANENTE: para que no se resetee cuando cambias el bot-termux.js ===
// Se guarda en config_mexicano_bot.json, NO se borra cuando cambias el archivo del bot
const ARCHIVO_CONFIG = './config_mexicano_bot.json';
function guardarConfig(){
  try{ fs.writeFileSync(ARCHIVO_CONFIG, JSON.stringify({ bienvenida, antilink, autovisto, antieliminar, bienvenidaSub, antilinkSub, autovistoSub, antieliminarSub }, null, 2)); }catch(e){}
}
function cargarConfig(){
  try{
    if(fs.existsSync(ARCHIVO_CONFIG)){
      const d = JSON.parse(fs.readFileSync(ARCHIVO_CONFIG, 'utf-8'));
      if(d.bienvenida) bienvenida = d.bienvenida;
      if(d.antilink) antilink = d.antilink;
      if(d.autovisto) autovisto = d.autovisto;
      if(d.antieliminar) antieliminar = d.antieliminar;
if(d.bienvenidaSub) bienvenidaSub = d.bienvenidaSub;
if(d.antilinkSub) antilinkSub = d.antilinkSub;
if(typeof d.autovistoSub === 'boolean') autovistoSub = d.autovistoSub;
if(d.antieliminarSub) antieliminarSub = d.antieliminarSub;
      console.log('[Termux] Config cargada: bienvenida y antilink se quedaron como los dejaste');
    }
  }catch(e){}
}
cargarConfig();
let inviteCache = {};
let cacheMetadataGrupo = {};
async function metadataGrupoRapido(sockRef, jidGrupo){
  const ahora = Date.now();
  const c = cacheMetadataGrupo[jidGrupo];
  if(c && (ahora - c.ts) < 60000) return c.meta;
  try{
    const meta = await sockRef.groupMetadata(jidGrupo);
    cacheMetadataGrupo[jidGrupo] = { meta, ts: ahora };
    return meta;
  }catch(e){ return c?.meta || null; }
}

let cacheMensajes = new Map();
let ultimoYTS = {};
let pollYTS = {}; // .yts encuesta: pollKeyId -> {jid, resultados, remitente, opciones} // .yts carrusel: ultimos 5 resultados por chat para bajar con .yts 1..5
let antiYaEnviado = new Set();
let yaProcesados = new Set(); // FIX duplicado: Baileys manda 2 veces el mismo mensaje, si no se filtra contesta 2 veces
// FIX .code no responde: codigosYaEnviados estaba DENTRO de crearSerbot, el principal no lo veia y se caia con ReferenceError. Ahora GLOBAL para que principal y sub-bot usen el MISMO Map.
const codigosYaEnviados = new Map();
const yaMandoCodigo = (clave)=>{ const ahora = Date.now(); const ant = codigosYaEnviados.get(clave); if(ant && ahora - ant < 10000) return true; codigosYaEnviados.set(clave, ahora); return false; };
function desenvolverAnti(msg){
  if(!msg) return msg;
  let cur = msg;
  for(let i=0;i<5;i++){
    if(cur.viewOnceMessage) cur = cur.viewOnceMessage.message || cur;
    else if(cur.viewOnceMessageV2) cur = cur.viewOnceMessageV2.message || cur;
    else if(cur.ephemeralMessage) cur = cur.ephemeralMessage.message || cur;
    else if(cur.documentWithCaptionMessage) cur = cur.documentWithCaptionMessage.message || cur;
    else if(cur.viewOnceMessageV2Extension) cur = cur.viewOnceMessageV2Extension.message || cur;
    else break;
  }
  return cur;
}
async function resolverTelefonoAnti(jidGrupo, participanteLid, sockRef, mRef){
  const lidNorm = norm(participanteLid);
  // Si es el LID del bot/dueno, es tu numero principal
  if(lidNorm === '114512803967206' || participanteLid === '114512803967206:11@lid' || participanteLid === '114512803967206@lid') return NUMERO_PRINCIPAL;
  const esLID = (x)=> x && x.length === 15 && x.startsWith('11');
  try{
    const tel = sacarTelefono(participanteLid, jidGrupo, null, mRef);
    if(tel && !esLID(tel) && tel.length >= 10 && tel.length <= 15) return tel;
    if(jidGrupo && jidGrupo.endsWith('@g.us')){
      const meta = await sockRef.groupMetadata(jidGrupo).catch(()=>null);
      if(meta){
        const pp = meta.participants.find(x=> x.id === participanteLid || x.lid === participanteLid || norm(x.id) === lidNorm || norm(x.lid) === lidNorm);
        if(pp?.phoneNumber && !esLID(norm(pp.phoneNumber))) return norm(pp.phoneNumber);
        const pp2 = buscarParticipante(meta, participanteLid);
        if(pp2?.phoneNumber && !esLID(norm(pp2.phoneNumber))) return norm(pp2.phoneNumber);
        // Si el participante es el bot en el grupo, usar principal
        const yo = meta.participants.find(x=> norm(x.lid) === '114512803967206' || norm(x.id) === '114512803967206');
        if(yo && (pp?.lid === yo?.lid || pp?.id === yo?.id)) return NUMERO_PRINCIPAL;
      }
    }
    if(tel && !esLID(tel) && tel.length >= 8) return tel;
  }catch(e){}
  // Ultimo recurso: si sigue siendo LID, NO devolverlo como telefono para que no salga +1 1145...
  if(esLID(lidNorm)) return NUMERO_PRINCIPAL;
  return lidNorm;
}
async function bajarBufferAnti(mMsg, sockRef){
  const des = desenvolverAnti(mMsg.message);
  const tipos = [['imageMessage','image'],['videoMessage','video'],['audioMessage','audio'],['documentMessage','document'],['stickerMessage','sticker']];
  for(const [key, tipoMedia] of tipos){
    const media = des[key];
    if(!media) continue;
    // Metodo 1: bajo nivel, el mas fiable en Baileys 6.7
    try{
      const stream = await downloadContentFromMessage(media, tipoMedia);
      const chunks = [];
      for await (const c of stream) chunks.push(c);
      const buf = Buffer.concat(chunks);
      if(buf.length > 0){  return buf; }
    }catch(e){  }
    // Metodo 2: downloadMediaMessage con mensaje original y con desenvuelto
    for(const intento of [mMsg, { key: mMsg.key, message: des }]){
      try{
        const res = await sockRef.downloadMediaMessage(intento, 'buffer');
        if(Buffer.isBuffer(res) && res.length>0) return res;
        if(res && typeof res.pipe === 'function'){ const ch=[]; for await (const c of res) ch.push(c); const b=Buffer.concat(ch); if(b.length>0) return b; }
      }catch(e){}
    }
  }
      // log oculto
  return null;
}
let serbots = {};
function norm(id){ if(!id) return ''; return id.split(':')[0].split('@')[0].replace(/\D/g,''); }
function buscarParticipante(meta, idBuscado){
  if(!idBuscado) return null;
  let p = meta.participants.find(x=> x.id === idBuscado || x.lid === idBuscado);
  if(p) return p;
  const n = norm(idBuscado);
  p = meta.participants.find(x=> norm(x.id) === n || norm(x.lid) === n || norm(x.phoneNumber) === n);
  return p || null;
}
// Saca telefono real, no LID
// En la foto salia +1145... porque venia como @lid y no buscabamos participantAlt
// Baileys guarda el numero real en m.key.participantAlt cuando el remitente es LID
function sacarTelefono(remitente, jid, meta, m){
  const esTelefono = (x)=> x && x.endsWith('@s.whatsapp.net') && !x.includes('@lid');
  // 1) Alt en privado y en grupo: remoteJidAlt y participantAlt son el telefono real cuando remitente es LID
  const alts = [m?.key?.remoteJidAlt, m?.key?.participantAlt, m?.remoteJidAlt, m?.participantAlt];
  for(const a of alts){ if(esTelefono(a)) return norm(a); }
  // 2) Si remitente ya es telefono, ese es
  if(esTelefono(remitente)) return norm(remitente);
  // 3) Si es privado, el jid es el telefono de la otra persona
  if(jid && !jid.endsWith('@g.us') && esTelefono(jid)) return norm(jid);
  if(jid && !jid.endsWith('@g.us') && jid.includes('@s.whatsapp.net')) return norm(jid);
  // 4) En grupo: buscar en participants TODOS los campos que puedan ser telefono
  if(meta && meta.participants){
    for(const pp of meta.participants){
      const coincide = pp.id === remitente || pp.lid === remitente || pp.id === m?.key?.participant || pp.lid === m?.key?.participant;
      if(!coincide) continue;
      // phoneNumber es lo mas seguro
      if(pp.phoneNumber && !String(pp.phoneNumber).includes('@lid')) return norm(pp.phoneNumber);
      if(esTelefono(pp.id)) return norm(pp.id);
      if(esTelefono(pp.lid)) return norm(pp.lid);
      // A veces phoneNumber viene como "52489..." sin @
      if(pp.phoneNumber && /^\d{8,15}$/.test(String(pp.phoneNumber).replace(/\D/g,''))) return String(pp.phoneNumber).replace(/\D/g,'');
    }
    // Si no coincidio por id/lid, buscar por alt
    for(const pp of meta.participants){
      if(pp.phoneNumber && alts.includes(pp.id)) return norm(pp.phoneNumber);
    }
  }
  // Si todo falla, devolver lo que haya pero marcar que es LID para que .code no genere codigo falso
  return norm(remitente);
}
function esLID(num, remitente, m){
  // LID es numero largo que empieza con 11 o mas de 15 digitos, o remitente termina en @lid
  if(!num) return true;
  if(remitente && remitente.includes('@lid')) {
    // Si tiene alt de telefono, NO es LID
    const alts = [m?.key?.remoteJidAlt, m?.key?.participantAlt];
    for(const a of alts){ if(a && a.endsWith('@s.whatsapp.net')) return false; }
    return true;
  }
  if(num.length > 15) return true;
  if(num.startsWith('11') && num.length > 12) return true;
  return false;
}
function run(cmd, timeout=180000){ return new Promise((res)=>{ exec(cmd, { timeout }, (err, stdout, stderr)=>{ res({ err, stdout, stderr }); }); }); }


// .unete: solo el creador puede usarlo. Revisa numero real por todos lados porque WhatsApp manda LID.
// FIX FOTO: tu LID es 114512803967206 y tu numero es 524891134390. Cuando TU mandas .unete, WhatsApp te manda como LID, no como numero, y el codigo solo checaba el numero, por eso te decia "solo lo puede usar mi creador" aunque eras tu. Ahora acepta numero O LID.
const LID_CREADOR = '114512803967206';
function esCreadorUnete(remitente, jid, meta, m, sockRef, esSubBot){
  const cands = [remitente, jid, m?.key?.participant, m?.key?.participantAlt, m?.key?.remoteJid, m?.key?.remoteJidAlt, sacarTelefono(remitente, jid, meta, m)];
  for(const c of cands){ const n = norm(c||''); if(n === NUMERO_PRINCIPAL || n === LID_CREADOR) return true; }
  if(meta?.participants){
    for(const pp of meta.participants){
      const esYo = [pp.id, pp.lid, pp.phoneNumber].some(x=>{ const n=norm(x||''); return n===NUMERO_PRINCIPAL || n===LID_CREADOR; });
      if(esYo && (norm(pp.id||'')===norm(remitente||'') || norm(pp.lid||'')===norm(remitente||'') || norm(pp.phoneNumber||'')===norm(remitente||''))) return true;
    }
  }
  if(!esSubBot && m?.key?.fromMe) return true;
  return false;
}

// FIX TODO NO REPRODUCE: yt-dlp baja a veces VP9 + Opus en .mp4 / .m4a, WhatsApp no los reproduce y salen en 0:00 / negro. Se reconvierte TODO con ffmpeg a lo que WhatsApp si acepta.
async function convertirAWhatsApp(entrada, tipo){
  const suf2 = Date.now() + '_' + Math.floor(Math.random()*99999);
  const salida = tipo==='audio' ? './wa_audio_' + suf2 + '.mp3' : './wa_video_' + suf2 + '.mp4';
  // RAPIDO: si ya viene en formato que WhatsApp si reproduce, NO re-codificar, solo copiar + faststart (instantaneo). Antes re-codificaba todo y por eso tardaba un monton.
  try{
    const probe = await run(`ffprobe -v quiet -print_format json -show_streams "${entrada}"`, 15000);
    const j = JSON.parse(probe.stdout || '{}');
    const streams = j.streams || [];
    const v = streams.find(s=>s.codec_type==='video');
    const a = streams.find(s=>s.codec_type==='audio');
    const vOk = !v || ['h264'].includes((v.codec_name||'').toLowerCase());
    const aOkVideo = !a || ['aac','mp3','mp4a'].includes((a.codec_name||'').toLowerCase());
    const aOkAudio = a && ['aac','mp3','mp4a'].includes((a.codec_name||'').toLowerCase());
    // FIX PESADO 16MB: antes si venia H264/AAC lo devolvia tal cual, por eso te llegaba 16MB aunque ya habiamos bajado calidad. Ahora: si ya es chico, si lo devuelve tal cual (rapido). Si es GRANDE, NO lo devuelve, baja a convertir para hacerlo chico. Principal y sub-bot comparten esta misma funcion, asi que se arregla en los 2.
    let tam = 0; try{ tam = fs.statSync(entrada).size; }catch(e){}
    if(tipo==='video' && vOk && aOkVideo && tam < 16*1024*1024){
      return entrada;
    }
    if(tipo==='audio' && aOkAudio && tam < 3*1024*1024){
      return entrada;
    }
  }catch(e){}
  try{
    if(tipo==='audio'){
      // PESO LIGERO RAPIDO: 64k en vez de 96k, suena igual en WhatsApp y pesa ~25% menos, envia mas rapido. Sin romper: sigue siendo MP3 / AAC que si reproduce.
      await run(`ffmpeg -y -i "${entrada}" -vn -c:a libmp3lame -b:a 48k -ar 16000 -ac 1 "${salida}"`, 90000);
      // Intento 2: si Termux no tiene libmp3lame, usar AAC nativo a .m4a (siempre esta). Si no, el archivo original Opus es el que da "hubo un problema"
      if(!fs.existsSync(salida) || fs.statSync(salida).size < 10000){
        const salidaM4a = salida.replace('.mp3', '.m4a');
        await run(`ffmpeg -y -i "${entrada}" -vn -c:a aac -b:a 48k -ar 16000 -ac 1 -movflags +faststart "${salidaM4a}"`, 90000);
        if(fs.existsSync(salidaM4a) && fs.statSync(salidaM4a).size > 10000){ try{ fs.unlinkSync(entrada); }catch(e){} return salidaM4a; }
        // Intento 3: Opus en .ogg (formato de nota de voz de WhatsApp)
        const salidaOgg = salida.replace('.mp3', '.ogg');
        await run(`ffmpeg -y -i "${entrada}" -vn -c:a libopus -b:a 48k -ar 16000 -ac 1 "${salidaOgg}"`, 90000);
        if(fs.existsSync(salidaOgg) && fs.statSync(salidaOgg).size > 10000){ try{ fs.unlinkSync(entrada); }catch(e){} return salidaOgg; }
      }
    } else {
      // RAPIDO SIN BAJAR CALIDAD .fb/.ytv: primero intentar -c copy + faststart (copia instantanea, sin re-codificar, sin bajar calidad, sin cortar). Solo si es VP9/Opus y no se puede copiar, ahi si re-codificar abajo.
      try{
        await run(`ffmpeg -y -i "${entrada}" -c copy -movflags +faststart "${salida}"`, 60000);
        if(fs.existsSync(salida) && fs.statSync(salida).size > 10000){
          try{
            const pOrig = await run(`ffprobe -v error -show_entries format=duration -of csv=p=0 "${entrada}"`, 10000);
            const pCopy = await run(`ffprobe -v error -show_entries format=duration -of csv=p=0 "${salida}"`, 10000);
            const dOrig = parseFloat(String(pOrig.stdout||'0').trim())||0;
            const dCopy = parseFloat(String(pCopy.stdout||'0').trim())||0;
            if(dOrig>0 && dCopy>0 && dCopy >= dOrig*0.9){ try{ fs.unlinkSync(entrada); }catch(e){} return salida; }
            if(dOrig>0 && dCopy>0 && dCopy < dOrig*0.9){ try{ fs.unlinkSync(salida); }catch(e){} }
            else if(dOrig===0 || dCopy===0){ try{ fs.unlinkSync(entrada); }catch(e){} return salida; }
          }catch(e){ try{ fs.unlinkSync(entrada); }catch(_){} return salida; }
        }
      }catch(e){}
      // Si -c copy fallo (VP9/Opus), ahi si re-codificar a 480p, SIN -shortest para no cortar
      await run(`ffmpeg -y -i "${entrada}" -vf "scale=-2:480,fps=24" -threads 8 -c:v libx264 -pix_fmt yuv420p -preset ultrafast -crf 28 -c:a aac -b:a 64k -ar 44100 -ac 2 -movflags +faststart "${salida}"`, 180000);
      if(!fs.existsSync(salida) || fs.statSync(salida).size < 10000){
        await run(`ffmpeg -y -i "${entrada}" -vf "scale=-2:480,fps=24" -threads 8 -c:v libx264 -pix_fmt yuv420p -preset ultrafast -crf 28 -an -movflags +faststart "${salida}"`, 180000);
      }
    }
    if(fs.existsSync(salida) && fs.statSync(salida).size > 10000){ try{ fs.unlinkSync(entrada); }catch(e){} return salida; }
  }catch(e){}
  return entrada; // si ffmpeg falla, regresar el original para no romper
}

// ===== FIX .play NO ENCUENTRA: buscador sin yt-dlp search =====
// yt-dlp "ytsearch1:" esta bloqueado por YouTube en Termux (bot check). Pero bajar con videoId SI jala.
// Por eso separamos: 1) buscar videoId por API externa, 2) bajar con ese ID. Si la busqueda por API falla, se intenta yt-dlp search como ultimo recurso.
// ===== CACHE .play/.play2: si ya pediste la misma cancion, mandarla al instante (0s), sin bajar otra vez. Principal y sub-bot comparten este cache. =====
const cachePlay = new Map(); // clave -> {archivo, fecha}
function cacheKey(q, tipo){ return tipo + ':' + String(q||'').toLowerCase().trim().replace(/\s+/g,' '); }
function cacheGet(q, tipo){
  const k = cacheKey(q, tipo);
  const e = cachePlay.get(k);
  if(e && fs.existsSync(e.archivo) && Date.now() - e.fecha < 60*60*1000){ console.log('[Termux] CACHE .play HIT:', k, '-> instantaneo, sin bajar'); return e.archivo; }
  return null;
}
function cachePut(q, tipo, archivo){
  try{
    if(!fs.existsSync('./cache_play')) fs.mkdirSync('./cache_play', {recursive:true});
    const k = cacheKey(q, tipo);
    const ext = tipo==='audio' ? '.mp3' : '.mp4';
    const dest = './cache_play/' + Buffer.from(k).toString('base64').replace(/[^A-Za-z0-9]/g,'').slice(0,40) + ext;
    fs.copyFileSync(archivo, dest);
    // Solo guardar ultimos 15, para no llenar el cel
    if(cachePlay.size > 15){ const primero = cachePlay.keys().next().value; const viejo = cachePlay.get(primero); try{ if(viejo && fs.existsSync(viejo.archivo)) fs.unlinkSync(viejo.archivo); }catch(e){} cachePlay.delete(primero); }
    cachePlay.set(k, {archivo: dest, fecha: Date.now()});
  }catch(e){}
}
// ===== Descarga directa sin yt-dlp: Invidious + Piped te dan URL directa, se baja con curl =====
// Si yt-dlp esta bloqueado, esto SI jala. Para .play agarra audio, para .play2 agarra video combinado.
async function descargarPorInvidious(videoId, archivoSalida, tipo){
  // tipo: 'audio' o 'video'
  const instancias = ['https://yt.lemnoslife.com']; // FIX RAPIDO: antes probaba 3 instancias seguidas, cada una 12s + descarga 120s = 5 min solo aqui. Ahora solo la que mas jala.
  for(const base of instancias){
    try{
      const j = await fetchJSONCurl(base + '/api/v1/videos/' + videoId);
      if(!j) continue;
      let urlDirecta = '';
      if(tipo==='audio'){
        const audios = (j.adaptiveFormats||[]).filter(f=>String(f.mimeType||'').includes('audio'));
        // Preferir mp4a (m4a) que WhatsApp si reproduce, si no opus/webm
        audios.sort((a,b)=>(a.bitrate||0)-(b.bitrate||0)); // MAS CHICO PRIMERO: antes agarraba el de mas bitrate (16MB). Ahora el mas chico (1-2MB), baja 5x mas rapido.
        const pref = audios.find(f=>(f.bitrate||0)>=32000 && String(f.mimeType||'').includes('audio/mp4')) || audios.find(f=>(f.bitrate||0)>=32000) || audios[0];
        if(pref?.url) urlDirecta = pref.url;
      } else {
        // Video combinado (video+audio juntos) para no tener que mezclar
        const combinados = (j.formatStreams||[]).filter(f=>f.height && f.height<=240);
        combinados.sort((a,b)=>(a.height||0)-(b.height||0)); // MAS CHICO PRIMERO: antes 240p (7MB). Ahora 144p (2-3MB), baja 3x mas rapido. Se ve borroso pero no se rompe.
        const pref = combinados[0] || (j.formatStreams||[])[0];
        if(pref?.url) urlDirecta = pref.url;
      }
      if(!urlDirecta){ console.log('[Termux] .play Invidious sin url para:', videoId, tipo); continue; }
      await run(`curl -L -A "Mozilla/5.0" --max-time 30 -o "${archivoSalida}" "${urlDirecta.replace(/"/g,'')}"`, 130000);
      if(fs.existsSync(archivoSalida) && fs.statSync(archivoSalida).size > 20000){ console.log('[Termux] .play OK por Invidious directo:', videoId, tipo); return true; }
      try{ if(fs.existsSync(archivoSalida)) fs.unlinkSync(archivoSalida); }catch(e){}
    }catch(e){}
  }
  // Piped: /streams/ID da audioStreams y videoStreams directos
  try{
    const j = await fetchJSONCurl('https://pipedapi.kavin.rocks/streams/' + videoId);
    if(j){
      let urlDirecta = '';
      if(tipo==='audio'){
        const audios = j.audioStreams||[];
        const pref = audios.find(f=>String(f.mimeType||'').includes('audio/mp4')) || audios[0];
        if(pref?.url) urlDirecta = pref.url;
      } else {
        const vids = (j.videoStreams||[]).filter(f=>f.videoOnly===false && f.height && f.height<=240);
        vids.sort((a,b)=>(a.height||0)-(b.height||0)); // mas chico primero
        const pref = vids[0] || (j.videoStreams||[]).find(f=>f.videoOnly===false);
        if(pref?.url) urlDirecta = pref.url;
      }
      if(urlDirecta){
        await run(`curl -L -A "Mozilla/5.0" --max-time 30 -o "${archivoSalida}" "${urlDirecta.replace(/"/g,'')}"`, 130000);
        if(fs.existsSync(archivoSalida) && fs.statSync(archivoSalida).size > 20000){ console.log('[Termux] .play OK por Piped directo:', videoId, tipo); return true; }
        try{ if(fs.existsSync(archivoSalida)) fs.unlinkSync(archivoSalida); }catch(e){}
      }
    }
  }catch(e){}
  return false;
}
// ===== fetch por curl, NO por fetch(): en Node viejo de Termux fetch no existe o AbortSignal.timeout no existe y todo .play fallaba en silencio =====
async function fetchJSONCurl(url){
  try{
    const r = await run(`curl -s -L --max-time 15 -A "Mozilla/5.0" "${String(url).replace(/"/g,'')}"`, 9000);
    const txt = String(r.stdout||'').trim();
    if(!txt) return null;
    try{ return JSON.parse(txt); }catch(e){ return null; }
  }catch(e){ return null; }
}
async function fetchTextoCurl(url){
  try{
    const r = await run(`curl -s -L --max-time 15 -A "Mozilla/5.0" "${String(url).replace(/"/g,'')}"`, 9000);
    return String(r.stdout||'');
  }catch(e){ return ''; }
}
// ===== FIX .play SIN YOUTUBE: Saavn da audio directo aunque YouTube este bloqueado =====
// Saavn.dev es API publica, no pide key, da MP3 completo (no preview de 30s). Si YouTube esta muerto, .play sigue jalando por aqui.
async function buscarEnSaavn(q, archivoSalida){
  const query = String(q||'').trim(); if(!query) return null;
  const urls = ['https://saavn.dev/api/search/songs?query=' + encodeURIComponent(query)]; // 1 query, no 3 en paralelo. Tu red es lenta, 3 en paralelo la saturan y las 3 fallan. Si Saavn falla, .play sigue por DuckDuckGo + yt-dlp, que SI jala en tu red.
  // PRIMERA VEZ RAPIDA: las 3 variantes en PARALELO (Promise.all), no una por una. La que gane, gana. Y calidad 48k (mas chica, baja en 3s), no 320k (12MB, baja en 30s).
  const resultadosSaavn = await Promise.all(urls.map(u=>fetchJSONCurl(u).catch(()=>null)));
  for(const j of resultadosSaavn){
    try{
      if(!j) continue;
      const lista = j?.data?.results || j?.data || j?.results || [];
      if(!Array.isArray(lista) || !lista.length) continue;
      const cancion = lista[0];
      const links = cancion?.downloadUrl || cancion?.download_url || [];
      let urlAudio = '';
      if(Array.isArray(links) && links.length){ const pref = links.find(x=>x?.quality==='48kbps') || links.find(x=>x?.quality==='96kbps') || links.find(x=>x?.quality==='128kbps') || links[0]; urlAudio = pref?.url || pref?.link || ''; }
      else if(typeof links === 'string') urlAudio = links;
      if(!urlAudio){ console.log('[Termux] .play Saavn sin urlAudio para:', query); continue; }
      // Bajar MP3 directo con curl, sin yt-dlp. 15s max, no 30s. Si no baja en 15s, es que esta lento y mejor ir a YouTube.
      await run(`curl -L -A "Mozilla/5.0" --max-time 30 -o "${archivoSalida}" "${urlAudio.replace(/"/g,'')}"`, 20000);
      if(fs.existsSync(archivoSalida) && fs.statSync(archivoSalida).size > 20000){ console.log('[Termux] .play OK por Saavn:', cancion?.name || query); return { ok:true, archivo: archivoSalida, mimetype: 'audio/mpeg' }; }
      try{ if(fs.existsSync(archivoSalida)) fs.unlinkSync(archivoSalida); }catch(e){}
    }catch(e){ console.log('[Termux] .play Saavn fallo:', String(e.message||e).slice(0,120)); }
  }
  return null;
}
async function buscarVideoIdDuckDuckGo(q){
  // DuckDuckGo HTML no lo bloquea YouTube, y devuelve links de youtube con videoId
  try{
    const html = await fetchTextoCurl('https://html.duckduckgo.com/html/?q=' + encodeURIComponent('site:youtube.com/watch ' + q));
    const m = html.match(/watch\?v=([a-zA-Z0-9_-]{11})/);
    if(m && m[1]){ console.log('[Termux] .play videoId por DuckDuckGo:', m[1]); return m[1]; }
  }catch(e){}
  return null;
}
async function buscarVideoIdYouTube(q){
  const query = String(q||'').trim(); if(!query) return null;
  // DIAG del usuario: Saavn FALLO, Invidious FALLO, DuckDuckGo OK. O sea, en SU red solo DuckDuckGo jala para buscar.
  // Por eso DuckDuckGo va PRIMERO y se le espera 15s, no 5s. El RACE de 5s era el bug: devolvia null antes de que DuckDuckGo terminara y .play decia "Sin internet" aunque DuckDuckGo si jalaba.
  // 1) DuckDuckGo primero (el que si jala en tu red)
  try{ const idDDG = await buscarVideoIdDuckDuckGo(query); if(idDDG) return { id: idDDG, titulo: '' }; }catch(e){}
  // 2) Invidious (si DuckDuckGo fallo)
  try{
    const j = await fetchJSONCurl('https://yt.lemnoslife.com/api/v1/search?q=' + encodeURIComponent(query) + '&type=video');
    if(Array.isArray(j) && j.length && j[0]?.videoId) return { id: j[0].videoId, titulo: j[0].title||'' };
  }catch(e){}
  // 3) yt-dlp search como ultimo recurso (usa YouTube directo, no Invidious/Saavn)
  try{
    const r = await run(`yt-dlp --get-id --no-playlist --no-warnings --socket-timeout 12 --retries 1 --extractor-args "youtube:player_client=web" "ytsearch1:${query.replace(/"/g,'')}"`, 40000);
    const id = String(r.stdout||'').trim().split(/\s+/)[0];
    if(/^[a-zA-Z0-9_-]{11}$/.test(id)) return { id, titulo: '' };
  }catch(e){}
  return null;
}
async function buscarVideosYouTube(q, n){
  const query = String(q||'').trim(); if(!query) return [];
  // Para .yts: Invidious devuelve lista, si falla usar Piped
  try{
    const j = await fetchJSONCurl('https://yt.lemnoslife.com/api/v1/search?q=' + encodeURIComponent(query) + '&type=video');
    if(Array.isArray(j) && j.length) return j.slice(0, n||7).map(v=>({ id: v.videoId, titulo: v.title||'Sin titulo', canal: v.author||'', dur: v.lengthSeconds ? Math.floor(v.lengthSeconds/60)+':'+String(v.lengthSeconds%60).padStart(2,'0') : '', vistas: String(v.viewCount||''), vistasNum: v.viewCount||0, link: 'https://www.youtube.com/watch?v='+v.videoId, thumb: (v.videoThumbnails||[])[0]?.url || '' }));
  }catch(e){}
  return [];
}
async function descargarMusica(query){
  const suf = Date.now() + '_' + Math.floor(Math.random()*99999);
  const archivoMusica = './cancion_' + suf + '.m4a';
  const _cacheAudio = cacheGet(query, 'audio'); if(_cacheAudio) return { ok:true, archivo:_cacheAudio, mimetype:'audio/mpeg' };
  const q = String(query||'').replace(/"/g,'').trim(); if(!q) return { ok:false, motivo:'Sin query' };
  const BASE = '--no-playlist --no-warnings --quiet --no-check-certificate --no-embed-metadata --no-embed-chapters --no-write-subs --no-write-thumbnail --no-sponsorblock --socket-timeout 15 --retries 2 --fragment-retries 2 --concurrent-fragments 8 --http-chunk-size 5M --buffer-size 16K --ffmpeg-location /data/data/com.termux/files/usr/bin/ffmpeg';
  // SIMPLE 430p idea para audio: 48k bajo peso. yt-dlp busca y baja en 1 solo comando, sin Saavn/Invidious que fallan en tu red.
  // Intento 1: yt-dlp ytsearch1 directo (busca y baja)
  let r = await run(`yt-dlp -f "bestaudio[abr<=48]/bestaudio/best" ${BASE} --extractor-args "youtube:player_client=android,web" -o "${archivoMusica}" "ytsearch1:${q}"`, 90000);
  if(fs.existsSync(archivoMusica) && fs.statSync(archivoMusica).size > 10000){
    const conv = await convertirAWhatsApp(archivoMusica, 'audio');
    const mime = conv.endsWith('.m4a') ? 'audio/mp4' : conv.endsWith('.ogg') ? 'audio/ogg' : 'audio/mpeg';
    if(conv) cachePut(q,'audio',conv);
    return { ok:true, archivo:conv, mimetype:mime };
  }
  try{ if(fs.existsSync(archivoMusica)) fs.unlinkSync(archivoMusica); }catch(e){}
  // Intento 2: DuckDuckGo (el unico que en tu .diag salio OK) para sacar videoId, luego yt-dlp con ese ID
  try{
    const b = await buscarVideoIdYouTube(q);
    if(b?.id){
      const urlV = 'https://www.youtube.com/watch?v=' + b.id;
      r = await run(`yt-dlp -f "bestaudio[abr<=48]/bestaudio/best" ${BASE} --extractor-args "youtube:player_client=android,web" -o "${archivoMusica}" "${urlV}"`, 90000);
      if(fs.existsSync(archivoMusica) && fs.statSync(archivoMusica).size > 10000){
        const conv2 = await convertirAWhatsApp(archivoMusica, 'audio');
        const mime2 = conv2.endsWith('.m4a') ? 'audio/mp4' : conv2.endsWith('.ogg') ? 'audio/ogg' : 'audio/mpeg';
        if(conv2) cachePut(q,'audio',conv2);
        return { ok:true, archivo:conv2, mimetype:mime2 };
      }
    }
  }catch(e){}
  return { ok:false, falta:false, motivo:'yt-dlp no pudo bajar. Corre .diag y manda foto' };
}
async function descargarVideo(query){
  const archivo = './video_' + Date.now() + '_' + Math.floor(Math.random()*99999) + '.mp4';
  const q = String(query||'').replace(/"/g,'').trim(); if(!q) return { ok:false, falta:false };
  const _cacheVideo = cacheGet(q, 'video'); if(_cacheVideo) return { ok:true, archivo:_cacheVideo };
  let FLAGS = '--no-playlist --no-warnings --quiet --no-check-certificate --no-embed-metadata --no-embed-chapters --no-write-subs --no-write-thumbnail --no-sponsorblock --socket-timeout 15 --retries 2 --fragment-retries 2 --concurrent-fragments 16 --http-chunk-size 10M --buffer-size 32K --ffmpeg-location /data/data/com.termux/files/usr/bin/ffmpeg';
  // GRANDES RAPIDO SIN ROMPER: si tienes aria2c instalado (pkg install aria2), yt-dlp baja con 16 conexiones a la vez, mucho mas rapido para archivos grandes. Si no lo tienes, sigue como antes, no rompe.
  try{ const _chk = await run('which aria2c', 5000); if(String(_chk.stdout||'').includes('aria2c')) FLAGS += ' --downloader aria2c --downloader-args "aria2c:-x 16 -s 16 -k 1M --file-allocation=none"'; }catch(e){}
  // SIMPLE: 430p bajo peso. yt-dlp busca y baja en 1 solo comando. Sin Invidious/Saavn que fallan en tu red.
  // 430p = best[height<=430]. Si no hay 430p, baja 360p o 240p, lo que haya, pero nunca mas de 430p para que pese poco.
  let r = await run(`yt-dlp -f "best[height<=480][ext=mp4]/best[height<=480]/worst[height<=480]" ${FLAGS} --extractor-args "youtube:player_client=android" --remux-video mp4 --merge-output-format mp4 -o "${archivo}" "ytsearch1:${q}"`, 120000);
  if(fs.existsSync(archivo) && fs.statSync(archivo).size > 10000){
    const conv = await convertirAWhatsApp(archivo, 'video');
    if(conv) cachePut(q,'video',conv);
    return { ok:true, archivo:conv };
  }
  try{ if(fs.existsSync(archivo)) fs.unlinkSync(archivo); }catch(e){}
  // Respaldo: DuckDuckGo para videoId + yt-dlp con ID
  try{
    const b = await buscarVideoIdYouTube(q);
    if(b?.id){
      const urlV = 'https://www.youtube.com/watch?v=' + b.id;
      r = await run(`yt-dlp -f "best[height<=480][ext=mp4]/best[height<=480]/worst[height<=480]" ${FLAGS} --extractor-args "youtube:player_client=android" --remux-video mp4 --merge-output-format mp4 -o "${archivo}" "${urlV}"`, 120000);
      if(fs.existsSync(archivo) && fs.statSync(archivo).size > 10000){
        const conv2 = await convertirAWhatsApp(archivo, 'video');
        if(conv2) cachePut(q,'video',conv2);
        return { ok:true, archivo:conv2 };
      }
    }
  }catch(e){}
  return { ok:false, falta:false, motivo:'yt-dlp no pudo bajar video 430p' };
}
async function buscarYTS(query){
  const q = query.replace(/"/g,'').trim();
  // FIX .yts: primero API (Invidious), que si jala aunque ytsearch este bloqueado
  try{ const porApi = await buscarVideosYouTube(q, 7); if(porApi && porApi.length) return porApi; }catch(e){}
  const r = await run(`yt-dlp --dump-json --no-playlist --skip-download --no-warnings --socket-timeout 10 --retries 2 "ytsearch7:${q}"`, 60000);
  const out = [];
  for(const line of String(r.stdout||'').split('\n')){
    if(!line.trim().startsWith('{')) continue;
    try{
      const j = JSON.parse(line);
      if(!j.id) continue;
      const thumbs = j.thumbnails || [];
      const thumb = (thumbs[thumbs.length-1]?.url) || j.thumbnail || '';
      const dur = j.duration || 0;
      const mm = Math.floor(dur/60), ss = String(Math.floor(dur%60)).padStart(2,'0');
      const vistas = j.view_count || 0;
      const vistasTxt = vistas >= 1000000 ? (vistas/1000000).toFixed(1)+'M' : vistas >= 1000 ? (vistas/1000).toFixed(1)+'K' : String(vistas);
      out.push({ id: j.id, titulo: j.title || 'Sin titulo', canal: j.uploader || j.channel || '', dur: dur ? `${mm}:${ss}` : '', vistas: vistasTxt, vistasNum: vistas, link: `https://www.youtube.com/watch?v=${j.id}`, thumb });
    }catch(e){}
  }
  return out;
}
// .yts progresivo: yt-dlp va soltando cada resultado y editamos el mismo mensaje
const { spawn } = require('child_process');
function buscarYTSStream(query, onUno){
  return new Promise((res)=>{
    const q = query.replace(/"/g,'').trim();
    const child = spawn('yt-dlp', ['--dump-json','--no-playlist','--skip-download','--no-warnings','--socket-timeout','10','--retries','2', `ytsearch7:${q}`], { timeout: 60000 });
    let buf = '';
    const resultados = [];
    const procesarLinea = (line)=>{
      if(!line.trim().startsWith('{')) return;
      try{
        const j = JSON.parse(line);
        if(!j.id) return;
        const thumbs = j.thumbnails || [];
        const thumb = (thumbs[thumbs.length-1]?.url) || j.thumbnail || '';
        const dur = j.duration || 0;
        const mm = Math.floor(dur/60), ss = String(Math.floor(dur%60)).padStart(2,'0');
        const vistas = j.view_count || 0;
        const vistasTxt = vistas >= 1000000 ? (vistas/1000000).toFixed(1)+'M' : vistas >= 1000 ? (vistas/1000).toFixed(1)+'K' : String(vistas);
        const v = { id: j.id, titulo: j.title || 'Sin titulo', canal: j.uploader || j.channel || '', dur: dur ? `${mm}:${ss}` : '', vistas: vistasTxt, link: `https://www.youtube.com/watch?v=${j.id}`, thumb };
        resultados.push(v);
        try{ onUno(v, resultados.length); }catch(e){}
      }catch(e){}
    };
    child.stdout.on('data', (d)=>{
      buf += d.toString();
      const partes = buf.split('\n');
      buf = partes.pop();
      for(const line of partes) procesarLinea(line);
    });
    child.on('close', ()=>{
      if(buf.trim()) procesarLinea(buf);
      res(resultados);
    });
    child.on('error', ()=>res(resultados));
    setTimeout(()=>{ try{ child.kill(); }catch(e){} res(resultados); }, 55000);
  });
}
async function descargarVideoPorLink(link){
  const archivo = './video_link_' + Date.now() + '_' + Math.floor(Math.random()*99999) + '.mp4';
  let FLAGS = '--no-playlist --no-warnings --quiet --no-check-certificate --no-embed-metadata --no-embed-chapters --no-write-subs --no-write-thumbnail --no-sponsorblock --socket-timeout 15 --retries 2 --fragment-retries 2 --concurrent-fragments 16 --http-chunk-size 10M --buffer-size 32K --extractor-args "youtube:player_client=android" --ffmpeg-location /data/data/com.termux/files/usr/bin/ffmpeg';
  try{ const _chk = await run('which aria2c', 5000); if(String(_chk.stdout||'').includes('aria2c')) FLAGS += ' --downloader aria2c --downloader-args "aria2c:-x 16 -s 16 -k 1M --file-allocation=none"'; }catch(e){}
  // FIX RECORTE .ytv: antes 240p + timeout 8s + retries 1 = en tu red lenta se cortaba a la mitad y mandaba el pedazo como completo. Ahora 480p + timeout 15s + retries 2 + 180s, archivo progresivo completo, no separado.
  let r = await run(`yt-dlp -f "best[ext=mp4]/best" ${FLAGS} --remux-video mp4 --merge-output-format mp4 -o "${archivo}" "${link.replace(/"/g,'')}"`, 180000);
  if(fs.existsSync(archivo) && fs.statSync(archivo).size > 10000){ const conv = await convertirAWhatsApp(archivo, 'video'); return { ok:true, archivo:conv }; }
  r = await run(`yt-dlp -f "best[ext=mp4]/best" ${FLAGS} --extractor-args "youtube:player_client=web" --remux-video mp4 --merge-output-format mp4 -o "${archivo}" "${link.replace(/"/g,'')}"`, 180000);
  if(fs.existsSync(archivo) && fs.statSync(archivo).size > 10000){ const conv = await convertirAWhatsApp(archivo, 'video'); return { ok:true, archivo:conv }; }
  return { ok:false };
}
async function descargarFacebook(link){
  const archivo = './facebook_' + Date.now() + '_' + Math.floor(Math.random()*99999) + '.mp4';
  let FLAGS = '--no-playlist --no-warnings --quiet --no-check-certificate --no-embed-metadata --no-embed-chapters --no-write-subs --no-write-thumbnail --socket-timeout 15 --retries 2 --fragment-retries 2 --concurrent-fragments 16 --http-chunk-size 10M --buffer-size 32K --ffmpeg-location /data/data/com.termux/files/usr/bin/ffmpeg';
  try{ const _chk = await run('which aria2c', 5000); if(String(_chk.stdout||'').includes('aria2c')) FLAGS += ' --downloader aria2c --downloader-args "aria2c:-x 16 -s 16 -k 1M --file-allocation=none"'; }catch(e){}
  // FIX RECORTE .fb: mismo bug que .ytv, 240p + timeout 8s = se cortaba a la mitad. Ahora 480p + timeout 15s + retries 2 + 180s, completo.
  let r = await run(`yt-dlp -f "best[ext=mp4]/best" ${FLAGS} --remux-video mp4 --merge-output-format mp4 -o "${archivo}" "${link.replace(/"/g,'')}"`, 180000);
  if(fs.existsSync(archivo) && fs.statSync(archivo).size > 10000){ const conv = await convertirAWhatsApp(archivo, 'video'); return { ok:true, archivo:conv }; }
  // Fallback: si el primer formato fallo, probar best solo (algunos FB solo tienen best sin ext)
  r = await run(`yt-dlp -f "best" ${FLAGS} --remux-video mp4 --merge-output-format mp4 -o "${archivo}" "${link.replace(/"/g,'')}"`, 180000);
  if(fs.existsSync(archivo) && fs.statSync(archivo).size > 10000){ const conv = await convertirAWhatsApp(archivo, 'video'); return { ok:true, archivo:conv }; }
  return { ok:false, falta:false };
}

async function descargarMediafire(linkOriginal){
  try{
    let link = linkOriginal.trim().replace(/\/$/, '');
    link = link.replace(/\/file$/, '');
    try{ link = decodeURIComponent(decodeURIComponent(link)); }catch(e){ try{ link = decodeURIComponent(link); }catch(_){} }
    link = link.replace(/\/file_premium\//i, '/file/');
    try{ link = encodeURI(link); }catch(e){}
    console.log('[Termux] .mediafire link limpio:', link);
    // FIX: antes borraba TODOS los mediafire_* al empezar, si 2 personas pedian .mediafire a la vez, uno borraba el archivo del otro. Ahora no borra nada, cada descarga usa su propio nombre.
    let mKey = link.match(/mediafire\.com\/file\/([A-Za-z0-9]+)/i);
    // METODO 1: API oficial Mediafire primero (no la bloquea Cloudflare, jala premium y normal)
    if(mKey){
      const quickKey = mKey[1];
      console.log('[Termux] .mediafire API quickKey:', quickKey);
      try{
        const resApi = await fetch(`https://www.mediafire.com/api/1.5/file/get_link.php?quick_key=${quickKey}&link_type=normal_download&response_format=json`, { headers: { 'User-Agent': 'Mozilla/5.0' } });
        const txtApi = await resApi.text();
        console.log('[Termux] .mediafire API respuesta:', String(txtApi).slice(0,600));
        const dataApi = JSON.parse(txtApi);
        let directo = dataApi?.response?.result?.links?.[0]?.normal_download || dataApi?.response?.result?.links?.[0]?.download || dataApi?.response?.result?.links?.[0]?.direct_download || '';
        if(directo){
          let nombreLink = 'archivo';
          try{ const resInfo = await fetch(`https://www.mediafire.com/api/1.5/file/get_info.php?quick_key=${quickKey}&response_format=json`); const dI = await resInfo.json(); const info = dI?.response?.result?.file_info?.[0] || dI?.response?.result; if(info?.filename) nombreLink = info.filename; }catch(e){}
          nombreLink = String(nombreLink).replace(/[\/\\:*?"<>|]/g,'_').slice(0,120);
          const archivo3 = './mediafire_' + nombreLink;
          await run(`curl -L -A "Mozilla/5.0" --max-time 300 -o "${archivo3}" "${directo}"`, 320000);
          if(fs.existsSync(archivo3) && fs.statSync(archivo3).size > 1000){
            const head = fs.readFileSync(archivo3).slice(0,300).toString();
            if(!head.includes('<html')){
              console.log('[Termux] .mediafire OK con API:', nombreLink);
              return { ok:true, archivo: archivo3, nombre: nombreLink, pesoMB: (fs.statSync(archivo3).size/(1024*1024)).toFixed(2), pesoBytes: fs.statSync(archivo3).size };
            } else { try{ fs.unlinkSync(archivo3); }catch(e){} }
          }
        } else { console.log('[Termux] .mediafire API no dio link, probar yt-dlp'); }
      }catch(e){ console.log('[Termux] .mediafire API error:', String(e.message||e).slice(0,300)); }
    }
    // METODO 2: yt-dlp SIN impersonate (ese flag no existe en Termux y tumbaba todo)
    console.log('[Termux] .mediafire intentando yt-dlp sin impersonate...');
    let r = await run(`yt-dlp --no-playlist --no-warnings --no-check-certificate --socket-timeout 20 --retries 2 -o "./mediafire_%(title)s.%(ext)s" "${link}"`, 320000);
    console.log('[Termux] .mediafire yt-dlp salida:', String(r||'').slice(0,500));
    let archivos = [];
    try{ archivos = fs.readdirSync('.').filter(f=>f.startsWith('mediafire_')); }catch(e){}
    if(archivos.length>0){
      const archivo = './' + archivos[0];
      const stat = fs.statSync(archivo);
      if(stat.size > 1000){
        let nombre = archivos[0].replace(/^mediafire_/, '');
        try{ nombre = decodeURIComponent(decodeURIComponent(nombre)); }catch(e){}
        return { ok:true, archivo, nombre, pesoMB: (stat.size/(1024*1024)).toFixed(2), pesoBytes: stat.size };
      } else { try{ if(!String(archivo||'').includes('cache_play')) fs.unlinkSync(archivo); }catch(e){} }
    }
    // METODO 3: curl con cookies a la pagina
    console.log('[Termux] .mediafire intentando curl con cookies...');
    await run(`curl -s -L -c ./mf_cookies.txt -A "Mozilla/5.0" "${link}" -o ./mf_page.html`, 60000);
    try{
      const html = fs.readFileSync('./mf_page.html','utf-8');
      console.log('[Termux] .mediafire pagina len:', html.length);
      let mDirecto = html.match(/https:\/\/download\d+\.mediafire\.com\/[^"'\s\\]+/);
      if(!mDirecto) mDirecto = html.match(/href="(https:\/\/download[^"]+)"/);
      let directo2 = mDirecto ? mDirecto[0].replace(/\\/g,'').replace('href="','') : '';
      if(directo2){
        let nombreLink2 = 'archivo';
        try{ const partes = decodeURIComponent(decodeURIComponent(link)).split('/'); nombreLink2 = partes.filter(Boolean).pop() || 'archivo'; }catch(e){}
        nombreLink2 = nombreLink2.replace(/[\/\\:*?"<>|]/g,'_').slice(0,120);
        const archivo2 = './mediafire_' + nombreLink2;
        await run(`curl -L -b ./mf_cookies.txt -A "Mozilla/5.0" --max-time 300 -o "${archivo2}" "${directo2}"`, 320000);
        if(fs.existsSync(archivo2) && fs.statSync(archivo2).size > 1000){
          const head2 = fs.readFileSync(archivo2).slice(0,300).toString();
          if(!head2.includes('<html')) return { ok:true, archivo: archivo2, nombre: nombreLink2, pesoMB: (fs.statSync(archivo2).size/(1024*1024)).toFixed(2), pesoBytes: fs.statSync(archivo2).size };
          else { try{ fs.unlinkSync(archivo2); }catch(e){} }
        }
      }
    }catch(e){ console.log('[Termux] .mediafire curl error:', String(e.message||e).slice(0,300)); }
    return { ok:false, falta:false };
  }catch(e){ console.log('[Termux] .mediafire error general:', String(e.message||e).slice(0,500)); return { ok:false, falta:false }; }
}
async function descargarTikTok(link){
  const archivo = './tiktok_' + Date.now() + '_' + Math.floor(Math.random()*99999) + '.mp4';
  const FLAGS_TT = '--no-playlist --no-warnings --quiet --no-check-certificate --no-embed-metadata --no-embed-chapters --no-write-subs --no-write-thumbnail --no-sponsorblock --socket-timeout 8 --retries 1 --fragment-retries 1 --concurrent-fragments 16 --http-chunk-size 10M --buffer-size 16K --ffmpeg-location /data/data/com.termux/files/usr/bin/ffmpeg';
  const esImagen = (f)=>{ try{ const b = fs.readFileSync(f).slice(0,4); if(b[0]===0xFF && b[1]===0xD8) return true; if(b[0]===0x89 && b[1]===0x50) return true; if(b.toString('ascii',0,4)==='RIFF') return true; }catch(e){} return false; };
  const r = await run(`yt-dlp -f "best[height<=240][ext=mp4]/best[height<=240]/best" ${FLAGS_TT} --remux-video mp4 --merge-output-format mp4 -o "${archivo}" "${link.replace(/"/g,'')}"`, 120000);
  if(fs.existsSync(archivo) && fs.statSync(archivo).size > 10000){
    // FIX .tt foto: si el TikTok es foto (photo post), yt-dlp baja .jpg y antes se mandaba como video/mp4 y salia imagen borrosa de 4.2 MB. Ahora se detecta y se manda como imagen.
    if(esImagen(archivo)) return { ok:true, archivo, tipo:'image' };
    const conv = await convertirAWhatsApp(archivo, 'video'); if(esImagen(conv)) return { ok:true, archivo:conv, tipo:'image' }; return { ok:true, archivo:conv, tipo:'video' };
  }
  // Fallback para photo posts / vt.tiktok.com que el primer formato no agarra
  const r2 = await run(`yt-dlp -f "best" ${FLAGS_TT} -o "${archivo}" "${link.replace(/"/g,'')}"`, 120000);
  if(fs.existsSync(archivo) && fs.statSync(archivo).size > 10000){ if(esImagen(archivo)) return { ok:true, archivo, tipo:'image' }; const conv = await convertirAWhatsApp(archivo, 'video'); if(esImagen(conv)) return { ok:true, archivo:conv, tipo:'image' }; return { ok:true, archivo:conv, tipo:'video' }; }
  const falta = (r2.stderr||'').includes('not found') || (r2.err?.message||'').includes('not found');
  return { ok:false, falta, err: r2.err?.message };
}
async function descargarYTDoc(link){
  const archivo = './yt_doc_' + Date.now() + '_' + Math.floor(Math.random()*99999) + '.mp4';
  // FIX .ytmp4doc NO FUNCIONABA: tu video de la foto es de 30 MINUTOS. Antes bajaba 480p + convertirAWhatsApp re-codificaba TODO a 480p libx264 (5-10 min) + luego readFileSync cargaba 200-300 MB en RAM y el cel se quedaba sin memoria y nunca mandaba nada, se quedaba en "Descargando...".
  // FIX: 1) 360p en vez de 480p: en documento no se nota, pesa casi la mitad y baja el doble de rapido. 2) NO convertir: es documento, no necesita ser compatible con reproductor de WhatsApp, solo es un .mp4 que se descarga, asi que se manda tal cual baja, sin ffmpeg. 3) --concurrent-fragments 16 + chunk 10M para bajar mas rapido.
  const FLAGS_YT = '--no-playlist --no-warnings --quiet --no-check-certificate --no-embed-metadata --no-embed-chapters --no-write-subs --no-write-thumbnail --no-sponsorblock --socket-timeout 8 --retries 1 --fragment-retries 1 --concurrent-fragments 16 --http-chunk-size 10M --buffer-size 16K --extractor-args "youtube:player_client=android,web" --ffmpeg-location /data/data/com.termux/files/usr/bin/ffmpeg';
  const r = await run(`yt-dlp -f "best[height<=240][ext=mp4]/best[height<=240]/best[height<=240]" ${FLAGS_YT} --remux-video mp4 --merge-output-format mp4 -o "${archivo}" "${link.replace(/"/g,'')}"`, 300000);
  if(fs.existsSync(archivo) && fs.statSync(archivo).size > 10000){ return { ok:true, archivo }; }
  const r2 = await run(`yt-dlp -f "best[height<=240]/best" ${FLAGS_YT} --remux-video mp4 --merge-output-format mp4 -o "${archivo}" "${link.replace(/"/g,'')}"`, 300000);
  if(fs.existsSync(archivo) && fs.statSync(archivo).size > 10000){ return { ok:true, archivo }; }
  const falta = (r2.stderr||'').includes('not found') || (r2.err?.message||'').includes('not found');
  return { ok:false, falta, err: r2.err?.message };
}

async function crearSerbot(numero, jidDestino, mOriginal, quienPidió, sockQueMandaCodigo, opciones = {}){
  const esRestaurar = !!opciones.restaurar; // restaurar = NO borrar carpeta, NO pedir pairing code
  // SOLO 1 CODIGO POR .code - si ya hay uno pendiente y no expiro, regresar ese mismo, no pedir otro
  const existente = serbots[numero];
  if(existente && existente.codigo && !existente.conectado && existente.expira && Date.now() < existente.expira){ return existente.codigo; }
  if(existente?.timerExpiro) clearTimeout(existente.timerExpiro);
  if(existente?.sock){ try{ existente.sock.end(); }catch(e){} }
  const carpeta = './auth_serbot_' + numero;
  if(!esRestaurar){
    // Solo cuando se pide .code NUEVO se limpia. En restaurar NO se borra o el sub-bot pierde la sesion y parece vinculado pero no contesta.
    try{ fs.rmSync(carpeta, { recursive:true, force:true }); }catch(e){}
  }
  // Si es restaurar y no hay creds, no hay nada que restaurar
  if(esRestaurar && !fs.existsSync(carpeta + '/creds.json')){ console.log(`[Termux] Restaurar sub-bot +${numero}: sin creds.json, no se restaura`); return null; }
  try{ if(!fs.existsSync(carpeta)) fs.mkdirSync(carpeta, { recursive:true }); }catch(e){}

  let sockActual = null;
  let codigoActualSerbot = null;
  let timerExpiroSerbot = null;
  let intentos515 = 0;
  let yaExpiro = false;

  // ===== HANDLER DE MENSAJES DEL SUB-BOT (reutilizable en reconexion 515) =====
// FIX DUPLICADO .code: usa el Map GLOBAL (definido arriba), no uno local, para que principal y sub-bot se vean y no manden 2 codigos ni se caigan.
const yaProcesadosSub = new Set(); // Propio del sub-bot, no compartido con principal, para que respondan LOS 2.
// Dueno O admin del grupo puede prender/apagar comandos de grupo del sub-bot. No solo dueno. Dueno = numero conectado como sub-bot. Admin = admin del grupo donde se manda.
// Solo el dueno del sub-bot puede prender/apagar comandos de grupo. Dueno = numero conectado como sub-bot (sockActual.user.id). En grupo llega como LID, se resuelve por metadata phoneNumber.
function esDuenoSubBot(m, jid2, metaSub, sockActualRef){
  const ownerNum = norm(sockActualRef?.user?.id || '');
  const ownerLid = norm(sockActualRef?.user?.lid || '');
  const cands = [m?.key?.participant, m?.key?.participantAlt, m?.key?.remoteJid, m?.key?.remoteJidAlt];
  for(const c of cands){ const n = norm(c||''); if(n && (n===ownerNum || (ownerLid && n===ownerLid))) return true; }
  if(m?.key?.fromMe) return true; // el dueno mandando desde su propio celular (fromMe del sub-bot)
  if(metaSub?.participants){
    for(const pp of metaSub.participants){
      const esOwner = [pp.id, pp.lid, pp.phoneNumber].some(x=>{ const n=norm(x||''); return n===ownerNum || (ownerLid && n===ownerLid); });
      if(esOwner && (norm(pp.id||'')===norm(m?.key?.participant||'') || norm(pp.lid||'')===norm(m?.key?.participant||''))) return true;
    }
  }
  return false;
}

function esDuenoOAdminSubBot(m, jid2, metaSub, sockActualRef){
  if(esDuenoSubBot(m, jid2, metaSub, sockActualRef)) return true;
  if(metaSub && typeof buscarParticipante === 'function'){
    try{ const quien = buscarParticipante(metaSub, m?.key?.participant || m?.key?.remoteJid); if(quien?.admin) return true; }catch(e){}
  }
  return false;
}
const handlerSerbotMensajes = async ({messages})=>{
    const m = messages[0];
    if(!m?.message) return;
    const idMsgSub = m.key?.id || '';
    // FIX DUPLICADO GLOBAL: antes principal usaba yaProcesados y sub-bot otro Map, no se veian y los 2 contestaban el mismo .play/.tt/.menu con 2 mensajes iguales (tu foto: 2x "Lo siento...").
    // Ahora sub-bot espera 700ms para darle chance al principal de reclamarlo. Si principal ya lo reclamo (yaProcesados lo tiene), sub-bot se calla y solo 1 contesta. Si principal NO esta en ese grupo/chat, no lo reclama y sub-bot si contesta. Asi se ahorra 1 descarga doble y no se satura CPU/red.
    const _txtSub0 = (m.message.conversation || m.message.extendedTextMessage?.text || m.message.imageMessage?.caption || m.message.videoMessage?.caption || m.message.documentWithCaptionMessage?.message?.imageMessage?.caption || m.message.documentWithCaptionMessage?.message?.videoMessage?.caption || m.message.viewOnceMessage?.message?.imageMessage?.caption || m.message.viewOnceMessage?.message?.videoMessage?.caption || m.message.viewOnceMessageV2?.message?.imageMessage?.caption || m.message.viewOnceMessageV2?.message?.videoMessage?.caption || '').trim();
    // RESPONDEN LOS 2: el sub-bot ya no espera 700ms al principal ni checa su Set. Contesta al instante, en privado y en grupos. Solo filtra su propio duplicado de Baileys con su Set propio.
    if(idMsgSub && _txtSub0.startsWith('.')){
      if(yaProcesadosSub.has(idMsgSub)) return;
      yaProcesadosSub.add(idMsgSub);
      setTimeout(()=>yaProcesadosSub.delete(idMsgSub), 10000);
    } else {
      if(idMsgSub && yaMandoCodigo('sub_' + idMsgSub)) return;
    }
    const jid2 = m.key.remoteJid;
    const texto2 = (m.message.conversation || m.message.extendedTextMessage?.text || m.message.imageMessage?.caption || m.message.videoMessage?.caption || m.message.documentWithCaptionMessage?.message?.imageMessage?.caption || m.message.documentWithCaptionMessage?.message?.videoMessage?.caption || m.message.viewOnceMessage?.message?.imageMessage?.caption || m.message.viewOnceMessage?.message?.videoMessage?.caption || m.message.viewOnceMessageV2?.message?.imageMessage?.caption || m.message.viewOnceMessageV2?.message?.videoMessage?.caption || '').trim().toLowerCase();
    // ===== ANTILINK SUB-BOT: MISMA LOGICA CORREGIDA QUE EL PRINCIPAL =====
    // Antes el sub-bot solo tenia .antilink on/off pero nunca detectaba. Ahora si detecta, con la misma regla: solo URL REAL, decir "WhatsApp" solo NO saca.
    if(jid2.endsWith('@g.us') && antilinkSub[jid2]){
      try{
        const textoOrigSub = (m.message.conversation || m.message.extendedTextMessage?.text || '');
        const textoLimpioSub = textoOrigSub.trim();
        const esComandoSub = /^\.[a-z0-9]+/i.test(textoLimpioSub) && !/https?:\/\/|chat\.whatsapp\.com|wa\.me\//i.test(textoLimpioSub);
        if(!esComandoSub){
          const inviteMsgSub = m.message?.groupInviteMessage || m.message?.extendedTextMessage?.contextInfo?.groupInviteMessage || null;
          const inviteCodeSub = inviteMsgSub?.inviteCode || '';
          const inviteCapSub = inviteMsgSub?.inviteCaption || inviteMsgSub?.inviteName || '';
          const textoAntiSub = textoOrigSub + ' ' + inviteCodeSub + ' ' + inviteCapSub;
          const tieneURLSub = /https?:\/\/[^\s]+|www\.[^\s]+/i.test(textoAntiSub);
          const esURLGrupoOtroSub = /chat\.whatsapp\.com\/[A-Za-z0-9]+|whatsapp\.com\/channel\/|wa\.me\/[0-9]+|discord\.gg\/|discord\.com\/invite\/|t\.me\/[A-Za-z0-9_]+|telegram\.me\//i.test(textoAntiSub);
          const tieneLinkSub = !!inviteCodeSub || (tieneURLSub && esURLGrupoOtroSub);
          if(tieneLinkSub){
            const remitenteSubAnti = m.key.participant || m.key.remoteJid;
            const metaSubAnti = await metadataGrupoRapido(sockActual, jid2);
            const quienSub = buscarParticipante(metaSubAnti, remitenteSubAnti);
            if(quienSub?.admin){ try{ await sockActual.sendMessage(jid2, { react: { text: '🫡', key: m.key } }); }catch(e){} }
            else{
              let miCodigoSub = inviteCache[jid2];
              if(!miCodigoSub){ try{ miCodigoSub = await sockActual.groupInviteCode(jid2); inviteCache[jid2] = miCodigoSub; }catch(e){ miCodigoSub = null; } }
              const esNuestroSub = miCodigoSub && (textoAntiSub.includes(miCodigoSub) || inviteCodeSub === miCodigoSub);
              if(esNuestroSub){ try{ await sockActual.sendMessage(jid2, { text: 'Oye ese es nuestro grupo' }, { quoted: m }); }catch(e){} }
              else{
                const miLidSub = sockActual.user?.lid || sockActual.user?.id;
                const miInfoSub = buscarParticipante(metaSubAnti, miLidSub) || buscarParticipante(metaSubAnti, sockActual.user.id);
                if(!miInfoSub?.admin){ try{ await sockActual.sendMessage(jid2, { text: '⚠️ Detecté link de otro grupo pero NO soy admin, no puedo borrarlo ni sacarlo. Hazme admin.' }, { quoted: m }); }catch(e){} }
                else{
                  try{ await sockActual.sendMessage(jid2, { delete: m.key }); }catch(e){}
                  try{ const objSub = buscarParticipante(metaSubAnti, remitenteSubAnti); if(objSub && !objSub.admin) await sockActual.groupParticipantsUpdate(jid2, [objSub.id], 'remove'); }catch(e){}
                  return;
                }
              }
            }
          }
        }
      }catch(e){}
    }
    // ===== .code EN SUB-BOT: MISMA LOGICA QUE EL PRINCIPAL, solo cambia que el menu dice "Soy sub bot" =====
    // Antes el sub-bot no tenia .code y si tu mismo (fromMe) lo ponias, lo ignoraba. Por eso "seguia sin darte"
    if(texto2 === '.code' || texto2.startsWith('.code ') || texto2 === '.codigo' || texto2.startsWith('.codigo ')){
      const partesSub = _txtSub0.trim().split(/\s+/);
      let numeroManualSub = '';
      if(partesSub.length >= 2){
        const juntoSub = partesSub.slice(1).join('').replace(/\D/g,'');
        if(/^\d{8,15}$/.test(juntoSub)) numeroManualSub = juntoSub;
        else {
          try{ await sockActual.sendMessage(jid2, { react: { text: '❌', key: m.key } }); }catch(e){}
          try{ await sockActual.sendMessage(jid2, { text: `*Acción mal usada*☺️
*Ejemplo*
.code +524891134390` }, { quoted: m }); }catch(e){}
          return;
        }
      }
      const remitenteSub = m.key.participant || m.key.remoteJid;
      // FIX DUPLICADO: si ya se pidio codigo para este numero en este chat hace <10 seg, no generar otro (en tu foto salieron Q48PEQX2 y EL58JAGR seguidos)
      const claveDupeSub = 'code_' + jid2 + '_' + (numeroManualSub || remitenteSub);
      if(yaMandoCodigo(claveDupeSub)){ return; }
      let numeroSub = numeroManualSub || '';
      // Si es el mismo numero del sub-bot, usar su propio numero (no el del principal)
      if(numeroManualSub){ /* ya viene el numero manual, no calcular */ }
      else if(m.key.fromMe) numeroSub = norm(sockActual.user?.id || '');
      else {
        let metaSub = null;
        if(jid2.endsWith('@g.us')){ try{ metaSub = await sockActual.groupMetadata(jid2); }catch(e){ metaSub = null; } }
        numeroSub = sacarTelefono(remitenteSub, jid2, metaSub, m);
        const altSub2 = m.key.remoteJidAlt || m.key.participantAlt;
        if((!numeroSub || numeroSub.startsWith('11') || numeroSub.length > 15 || numeroSub.length < 10) && altSub2 && altSub2.endsWith('@s.whatsapp.net')) numeroSub = norm(altSub2);
        if((!numeroSub || numeroSub.startsWith('11') || numeroSub.length > 15) && metaSub){
          const pp = metaSub.participants.find(x=> x.id === remitenteSub || x.lid === remitenteSub);
          if(pp?.phoneNumber) numeroSub = norm(pp.phoneNumber);
          if(!pp?.phoneNumber){
            const pp2 = metaSub.participants.find(x=> x.lid === remitenteSub);
            if(pp2?.id && pp2.id.endsWith('@s.whatsapp.net')) numeroSub = norm(pp2.id);
          }
        }
        if((!numeroSub || numeroSub.startsWith('11') || numeroSub.length > 15)){
          try{ const resOn = await sockActual.onWhatsApp(remitenteSub); if(resOn && resOn[0]?.jid && resOn[0].jid.endsWith('@s.whatsapp.net')) numeroSub = norm(resOn[0].jid); }catch(e){}
        }
        if((!numeroSub || numeroSub.startsWith('11') || numeroSub.length > 15) && !jid2.endsWith('@g.us')){
          const altP = m.key.remoteJidAlt;
          if(altP && altP.endsWith('@s.whatsapp.net')) numeroSub = norm(altP);
          else if(jid2 && jid2.endsWith('@s.whatsapp.net')) numeroSub = norm(jid2);
        }
      }
      // IGUAL QUE PRINCIPAL: si sigue siendo LID (15 digitos 11/12) y no puso numero manual, no generar con LID porque WhatsApp lo tira con 401. Pedir numero real con mismo texto del principal.
      const esLIDSub = numeroSub && numeroSub.length === 15 && (numeroSub.startsWith('11') || numeroSub.startsWith('12'));
      if(esLIDSub && !numeroManualSub){
        try{ await sockActual.sendMessage(jid2, { react: { text: '❌', key: m.key } }); }catch(e){}
        try{ await sockActual.sendMessage(jid2, { text: `*Acción mal usada*☺️\n*Ejemplo*\n.code +524891134390` }, { quoted: m }); }catch(e){}
        return;
      }
      if(!numeroSub || numeroSub.length < 8){
        try{ await sockActual.sendMessage(jid2, { text: 'No pude detectar tu número, intenta otra vez con .code' }, { quoted: m }); }catch(e){}
        return;
      }
      numeroSub = numeroSub.replace(/\D/g,'');
      // IGUAL QUE PRINCIPAL: solo 1 codigo por .code. Si ya hay uno pendiente sin expirar, no generar otro.
      if(serbots[numeroSub]?.codigo && !serbots[numeroSub]?.conectado && serbots[numeroSub]?.expira && Date.now() < serbots[numeroSub].expira){
        try{ await sockActual.sendMessage(jid2, { react: { text: '⌛', key: m.key } }); }catch(e){}
        try{ await sockActual.sendMessage(jid2, { text: `Ya te di un código, mételo, todavía sirve.\nSi expiró, espera a que te avise y pide otro con .code` }, { quoted: m }); }catch(e){}
        return;
      }
      if(serbots[numeroSub]?.conectado){
        try{ await sockActual.sendMessage(jid2, { text: `✅ Tu Serbot +${numeroSub} ya está conectado.\nSi se desconecta, escribe \`.code\` otra vez.` }, { quoted: m }); }catch(e){}
        return;
      }
      try{ await sockActual.sendMessage(jid2, { react: { text: '⌛', key: m.key } }); }catch(e){}
      const codigoSub = await crearSerbot(numeroSub, jid2, m, remitenteSub, sockActual);
      if(!codigoSub){
        try{ await sockActual.sendMessage(jid2, { react: { text: '❌', key: m.key } }); }catch(e){}
        try{ await sockActual.sendMessage(jid2, { text: '❌ No pude generar el código. Intenta otra vez con solo `.code`' }, { quoted: m }); }catch(e){}
        return;
      }
      try{ await sockActual.sendMessage(jid2, { react: { text: '✅', key: m.key } }); }catch(e){}
      // FIX CREADOR: saludo con numero real (sacarTelefono), no LID. Si quien pide es el creador, saludarlo a el, no a Josue.
      const numeroRealSaludo = sacarTelefono(remitenteSub, jid2, null, m) || norm(remitenteSub);
      const jidSaludo = numeroRealSaludo + '@s.whatsapp.net';
      let k1S = null, k2S = null;
      try{ const r1 = await sockActual.sendMessage(jid2, { text: `Hola @${numeroRealSaludo}\nAquí está tu código escanealo antes de 30 segundos`, mentions: [jidSaludo] }); k1S = r1?.key || null; }catch(e){}
      try{ const r2 = await sockActual.sendMessage(jid2, { text: `${codigoSub}` }); k2S = r2?.key || null; }catch(e){}
      if(serbots[numeroSub]) serbots[numeroSub].mensajesCodigo = [k1S, k2S].filter(Boolean);
      return;
    }
    // FIX PERSPECTIVA DE LA PERSONA: en sub-bot, fromMe = Josue mismo mandando .menu desde su celular. Antes se ignoraba con return y por eso aparecia vinculado (disco) pero nunca contestaba. Ahora SI contesta a sus propios comandos.
    // Solo se ignora fromMe si NO es comando (para no contestarse a si mismo en chats normales)
    if(m.key.fromMe && !texto2.startsWith('.')) return;
    if(texto2 === '.diag' || texto2 === '.diagnostico'){
      const chk2 = async (cmd)=>{ const r = await run(cmd, 15000); const out = String(r.stdout||'').trim().split('\n')[0]||''; return out ? out.slice(0,80) : 'NO INSTALADO / FALLO'; };
      const nodeV2 = await chk2('node -v'); const ytdlpV2 = await chk2('yt-dlp --version');
      const saavnJ2 = await fetchJSONCurl('https://saavn.dev/api/search/songs?query=peso%20pluma');
      await sockActual.sendMessage(jid2, { text: `*DIAG SUB-BOT ${VERSION_BOT}*\nNode: ${nodeV2}\nyt-dlp: ${ytdlpV2}\nSaavn: ${saavnJ2 ? 'OK' : 'FALLO'}\nSi Saavn=OK, .play debe jalar.` }, { quoted: m });
      return;
    }
    if(texto2 === '.menu' || texto2 === '.menú'){
      const menuSub = `*Menu bot🎆*\n*Mexicano-bot*\nSoy sub bot del bot ofc @${NUMERO_PRINCIPAL}\n\n*_Grupos_*\n\n.sacar\n.link\n.bienvenida on / off\n.antilink on / off\n.autovisto on / off\n.antieliminar on / off\n\n*_Descargas_*\n\n.play\n.play2\n.yts\n.ytv\n.tt\n.fb\n.mediafire\n.ytmp4doc\n\n*_Convertidores_*\n\n.sticker\n\n*_Serbot_*\n\n.code\n\n*_Creador_*\n\n.unete`;
      try{ await sockActual.sendMessage(jid2, { text: menuSub, mentions: [NUMERO_PRINCIPAL + '@s.whatsapp.net'] }, { quoted: m }); }catch(e){}
      return;
    }
    if(texto2 === '.link'){
      if(!jid2.endsWith('@g.us')){
        try{ await sockActual.sendMessage(jid2, { text: 'Este comando solo es en grupos.\nEn grupo pon `.link` y te paso el enlace.' }, { quoted: m }); }catch(e){}
        return;
      }
      try{
        const codeSub = await sockActual.groupInviteCode(jid2);
        await sockActual.sendMessage(jid2, { text: `Aquí está el enlace del grupo 👇\nhttps://chat.whatsapp.com/${codeSub}` }, { quoted: m });
      }catch(e){
        try{ await sockActual.sendMessage(jid2, { text: 'No pude sacar el enlace, asegúrate de que soy admin del grupo.' }, { quoted: m }); }catch(_){}
      }
      return;
    }
    if(texto2 === '.unete' || texto2.startsWith('.unete ')){
      // .unete SUB-BOT: solo TU como creador puedes usarlo, para que el SUB-BOT se una al grupo que TU le digas. OJO: en sub-bot fromMe es Josue, NO es creador, por eso fromMe NO cuenta aqui, solo tu numero 489...
      // En privado participant es null, tu numero real viene en remoteJidAlt / participantAlt, y sacarTelefono ya revisa todos esos.
      const esCreadorSub = esCreadorUnete(m.key.participant || m.key.remoteJid, jid2, null, m, sockActual, true);
      if(!esCreadorSub){
        try{ await sockActual.sendMessage(jid2, { text: `Este comando solo lo puede usar mi creador @${NUMERO_PRINCIPAL}`, mentions: [NUMERO_PRINCIPAL + '@s.whatsapp.net'] }, { quoted: m }); }catch(e){}
        return;
      }
      const matchSub = (m.message.conversation || m.message.extendedTextMessage?.text || '').match(/chat\.whatsapp\.com\/([A-Za-z0-9_-]+)/);
      if(!matchSub){
        try{ await sockActual.sendMessage(jid2, { text: 'Manda el link así:\n.unete https://chat.whatsapp.com/XXXX' }, { quoted: m }); }catch(e){}
        return;
      }
      try{
        const codigoLimpioSub = matchSub[1].split(/[?&\/]/)[0];
        const idG = await sockActual.groupAcceptInvite(codigoLimpioSub);
        await sockActual.sendMessage(jid2, { text: `✅ Ya me uní al grupo.` }, { quoted: m });
      }catch(e){
        try{ await sockActual.sendMessage(jid2, { text: '❌ No pude unirme. Revisa que el link sirva.' }, { quoted: m }); }catch(_){}
      }
      return;
    }
    if(texto2 === '.tt' || texto2.startsWith('.tt ')){
      const textoFull = (m.message.conversation || m.message.extendedTextMessage?.text || '');
      const matchTT2 = textoFull.match(/https?:\/\/[^\s]+/);
      if(!matchTT2){
        try{ await sockActual.sendMessage(jid2, { text: 'Manda el link así:\n.tt https://www.tiktok.com/@usuario/video/1234 😆📱' }, { quoted: m }); }catch(e){}
        return;
      }
      const linkTT2 = matchTT2[0];
      try{ await sockActual.sendMessage(jid2, { text: `📱 Descargando tu video de TikTok...\nEspera un momento.` }, { quoted: m }); }catch(e){}
      const resTT2 = await descargarTikTok(linkTT2);
      if(!resTT2.ok){
        try{ await sockActual.sendMessage(jid2, { text: '❌ No pude descargar ese TikTok. Prueba con otro link.' }, { quoted: m }); }catch(e){}
        return;
      }
      try{
        const stat2 = fs.statSync(resTT2.archivo);
        if(stat2.size > 60*1024*1024){ try{ await sockActual.sendMessage(jid2, { text: '❌ El TikTok pesa más de 60 MB.' }, { quoted: m }); }catch(e){} try{ fs.unlinkSync(resTT2.archivo); }catch(e){} return; }
        if(resTT2.tipo === 'image'){ await sockActual.sendMessage(jid2, { image: fs.readFileSync(resTT2.archivo), caption: `📱 Listo, aquí tienes tu TikTok 😆` }, { quoted: m }); } else { await sockActual.sendMessage(jid2, { video: fs.readFileSync(resTT2.archivo), mimetype: 'video/mp4', fileName: 'tiktok.mp4', caption: `📱 Listo, aquí tienes tu video de TikTok 😆` }, { quoted: m }); }
        try{ fs.unlinkSync(resTT2.archivo); }catch(e){}
      }catch(e){}
      return;
    }
        if(texto2 === '.fb' || texto2.startsWith('.fb ')){
      const textoFullFB = (m.message.conversation || m.message.extendedTextMessage?.text || '');
      const matchFB2 = textoFullFB.match(/https?:\/\/[^\s]+/);
      if(!matchFB2){ try{ await sockActual.sendMessage(jid2, { text: 'Manda el link así:\n.fb https://www.facebook.com/watch/?v=1234' }, { quoted: m }); }catch(e){} return; }
      const linkFB2 = matchFB2[0];
      if(!linkFB2.includes('facebook.com') && !linkFB2.includes('fb.watch') && !linkFB2.includes('fb.gg')){ try{ await sockActual.sendMessage(jid2, { text: 'Ese no es link de Facebook.\nManda así:\n.fb https://www.facebook.com/watch/?v=1234' }, { quoted: m }); }catch(e){} return; }
      try{ await sockActual.sendMessage(jid2, { react: { text: '⌛', key: m.key } }); }catch(e){}
      const resFB2 = await descargarFacebook(linkFB2);
      if(!resFB2.ok){ try{ await sockActual.sendMessage(jid2, { react: { text: '❌', key: m.key } }); }catch(e){} try{ await sockActual.sendMessage(jid2, { text: 'Lo siento😭 no encontré tu búsqueda, prueba con otro nombre 😅' }, { quoted: m }); }catch(e){} return; }
      try{
        const statFB2 = fs.statSync(resFB2.archivo);
        if(statFB2.size > 60*1024*1024){ try{ await sockActual.sendMessage(jid2, { text: '❌ El video pesa más de 60 MB.' }, { quoted: m }); }catch(e){} return; }
        const remitenteSub = m.key.participant || m.key.remoteJid;
        await sockActual.sendMessage(jid2, { video: fs.readFileSync(resFB2.archivo), mimetype: 'video/mp4', caption: `@${norm(remitenteSub)}`, mentions: [remitenteSub] }, { quoted: m });
        try{ await sockActual.sendMessage(jid2, { react: { text: '✅', key: m.key } }); }catch(e){}
        try{ fs.unlinkSync(resFB2.archivo); }catch(e){}
      }catch(e){ try{ await sockActual.sendMessage(jid2, { text: '❌ Lo descargué pero no pude enviarlo.' }, { quoted: m }); }catch(_){} }
      return;
    }
    if(texto2 === '.mediafire' || texto2.startsWith('.mediafire ')){
      const textoFullMF = (m.message.conversation || m.message.extendedTextMessage?.text || '');
      const matchMF2 = textoFullMF.match(/https?:\/\/[^\s]+/);
      if(!matchMF2){ try{ await sockActual.sendMessage(jid2, { text: 'Manda el link así:\n.mediafire https://www.mediafire.com/file/xxx/archivo.zip' }, { quoted: m }); }catch(e){} return; }
      const linkMF2 = matchMF2[0];
      if(!linkMF2.includes('mediafire.com')){ try{ await sockActual.sendMessage(jid2, { text: 'Ese no es link de Mediafire.\nManda así:\n.mediafire https://www.mediafire.com/file/xxx/archivo.zip' }, { quoted: m }); }catch(e){} return; }
      try{ await sockActual.sendMessage(jid2, { react: { text: '⌛', key: m.key } }); }catch(e){}
      const resMF2 = await descargarMediafire(linkMF2);
      if(!resMF2.ok){ try{ await sockActual.sendMessage(jid2, { react: { text: '❌', key: m.key } }); }catch(e){} try{ await sockActual.sendMessage(jid2, { text: 'No puede descargar el archivo 😭' }, { quoted: m }); }catch(e){} return; }
      if(resMF2.pesoBytes > 250*1024*1024){ try{ await sockActual.sendMessage(jid2, { react: { text: '❌', key: m.key } }); }catch(e){} try{ await sockActual.sendMessage(jid2, { text: '❌ El archivo pesa más de 250 MB.\n\nNombre: ' + resMF2.nombre + '\nPeso: ' + resMF2.pesoMB + ' MB' }, { quoted: m }); }catch(e){} try{ fs.unlinkSync(resMF2.archivo); }catch(e){} return; }
      try{
        const remitenteSubMF = m.key.participant || m.key.remoteJid;
        const captionMF2 = `Nombre: ${resMF2.nombre}\nPeso: ${resMF2.pesoMB} MB\nPedido: @${norm(remitenteSubMF)}`;
        await sockActual.sendMessage(jid2, { document: fs.readFileSync(resMF2.archivo), mimetype: 'application/octet-stream', fileName: resMF2.nombre, caption: captionMF2, mentions: [remitenteSubMF] }, { quoted: m });
        try{ await sockActual.sendMessage(jid2, { react: { text: '✅', key: m.key } }); }catch(e){}
        try{ fs.unlinkSync(resMF2.archivo); }catch(e){}
      }catch(e){ try{ await sockActual.sendMessage(jid2, { text: '❌ Lo descargué pero no pude enviarlo.' }, { quoted: m }); }catch(_){} }
      return;
    }
if(texto2 === '.ytmp4doc' || texto2.startsWith('.ytmp4doc ')){
      const textoFullYT = (m.message.conversation || m.message.extendedTextMessage?.text || '');
      const matchYT2 = textoFullYT.match(/https?:\/\/[^\s]+/);
      if(!matchYT2){
        try{ await sockActual.sendMessage(jid2, { text: 'Manda el link así:\n.ytmp4doc https://youtube.com/watch?v=XXXX' }, { quoted: m }); }catch(e){}
        return;
      }
      const linkYT2 = matchYT2[0];
      try{ await sockActual.sendMessage(jid2, { text: `📄 Descargando tu video de YouTube como documento...\nSin importar el peso, espera.` }, { quoted: m }); }catch(e){}
      const resYT2 = await descargarYTDoc(linkYT2);
      if(!resYT2.ok){
        try{ await sockActual.sendMessage(jid2, { text: '❌ No pude descargar ese video de YouTube.' }, { quoted: m }); }catch(e){}
        return;
      }
      try{
        // FIX OOM sub-bot: usar {url} no readFileSync, mismo que principal, para videos largos de 30 min.
        await sockActual.sendMessage(jid2, { document: { url: resYT2.archivo }, mimetype: 'video/mp4', fileName: 'video.mp4', caption: `📄 Listo, aquí tienes tu video de YouTube como documento 🎬` }, { quoted: m });
        try{ fs.unlinkSync(resYT2.archivo); }catch(e){}
      }catch(e){ try{ await sockActual.sendMessage(jid2, { text: '❌ Lo descargué pero no pude enviarlo como documento. Prueba con un video más corto.' }, { quoted: m }); }catch(_){} }
      return;
    }
    // ===== SUB-BOT IGUAL QUE EL PRINCIPAL: reacciona y manda archivos =====
    const reaccionarSub = async (emoji)=>{ try{ await sockActual.sendMessage(jid2, { react: { text: emoji, key: m.key } }); }catch(e){} };
    const remitenteSub2 = m.key.participant || m.key.remoteJid;
    // .play (audio)
    if(texto2 === '.play' || texto2.startsWith('.play ')){
      const q = (m.message.conversation || m.message.extendedTextMessage?.text || '').slice(5).trim();
      if(!q){ try{ await sockActual.sendMessage(jid2, { text: 'Escribe la canción: `.play peso pluma la bebe`' }, { quoted: m }); }catch(e){} return; }
      await reaccionarSub('⌛');
      const res = await descargarMusica(q);
      if(!res.ok){ await reaccionarSub('❌'); try{ await sockActual.sendMessage(jid2, { text: 'Lo siento😭 no encontré tu búsqueda, prueba con otro nombre 😅\n[' + VERSION_BOT + '] Motivo: ' + (res.motivo||'YouTube/Saavn bloqueados, corre .diag') }, { quoted: m }); }catch(e){} return; }
      try{ await sockActual.sendMessage(jid2, { audio: fs.readFileSync(res.archivo), mimetype: res.mimetype, fileName: q + (res.mimetype==='audio/mp4' ? '.m4a' : res.mimetype==='audio/ogg' ? '.ogg' : '.mp3'), ptt: false, contextInfo: { mentionedJid: [remitenteSub2] } }, { quoted: m }); await reaccionarSub('✅'); try{ if(!String(res.archivo||'').includes('cache_play')) fs.unlinkSync(res.archivo); }catch(e){} }catch(e){ await reaccionarSub('❌'); }
      return;
    }
    // .play2 (video, >60MB como documento)
    if(texto2 === '.play2' || texto2.startsWith('.play2 ')){
      const q = (m.message.conversation || m.message.extendedTextMessage?.text || '').slice(6).trim();
      if(!q){ try{ await sockActual.sendMessage(jid2, { text: 'Escribe el video: `.play2 peso pluma la bebe`' }, { quoted: m }); }catch(e){} return; }
      await reaccionarSub('⌛');
      const res = await descargarVideo(q);
      if(!res.ok){ await reaccionarSub('❌'); try{ await sockActual.sendMessage(jid2, { text: 'Lo siento😭 no encontré tu búsqueda, prueba con otro nombre 😅' }, { quoted: m }); }catch(e){} return; }
      try{ const st = fs.statSync(res.archivo); if(st.size > 60*1024*1024) await sockActual.sendMessage(jid2, { document: fs.readFileSync(res.archivo), mimetype: 'video/mp4', fileName: q + '.mp4',  }, { quoted: m }); else await sockActual.sendMessage(jid2, { video: fs.readFileSync(res.archivo), mimetype: 'video/mp4', fileName: q + '.mp4',  }, { quoted: m }); await reaccionarSub('✅'); try{ if(!String(res.archivo||'').includes('cache_play')) fs.unlinkSync(res.archivo); }catch(e){} }catch(e){ await reaccionarSub('❌'); }
      return;
    }
    // .ytv (video por link, 360p, >60MB como documento)
    if(texto2 === '.ytv' || texto2.startsWith('.ytv ')){
      const full = (m.message.conversation || m.message.extendedTextMessage?.text || ''); const mt = full.match(/https?:\/\/[^\s]+/);
      if(!mt){ try{ await sockActual.sendMessage(jid2, { text: 'Manda el link así:\n.ytv https://youtube.com/watch?v=XXXX' }, { quoted: m }); }catch(e){} return; }
      await reaccionarSub('⌛'); const res = await descargarVideoPorLink(mt[0]);
      if(!res.ok){ await reaccionarSub('❌'); try{ await sockActual.sendMessage(jid2, { text: '❌ No pude descargar ese video.' }, { quoted: m }); }catch(e){} return; }
      try{ const st = fs.statSync(res.archivo); if(st.size > 60*1024*1024) await sockActual.sendMessage(jid2, { document: fs.readFileSync(res.archivo), mimetype: 'video/mp4', fileName: 'video.mp4',  }, { quoted: m }); else await sockActual.sendMessage(jid2, { video: fs.readFileSync(res.archivo), mimetype: 'video/mp4',  }, { quoted: m }); await reaccionarSub('✅'); try{ if(!String(res.archivo||'').includes('cache_play')) fs.unlinkSync(res.archivo); }catch(e){} }catch(e){ await reaccionarSub('❌'); }
      return;
    }
    // .yts (7 resultados en 1 solo mensaje editado)
    if(texto2 === '.yts' || texto2.startsWith('.yts ')){
      const q = (m.message.conversation || m.message.extendedTextMessage?.text || '').slice(4).trim();
      if(!q){ try{ await sockActual.sendMessage(jid2, { text: 'Escribe que buscar: `.yts peso pluma la bebe`' }, { quoted: m }); }catch(e){} return; }
      await reaccionarSub('⌛'); let enviadosSub = []; let msgSub = await sockActual.sendMessage(jid2, { text: `*Resultados* 🔍🤖🔎\nBusqueda: ${q}\n\nBuscando...` }, { quoted: m });
      const armarSub = ()=>{ let txtY = `*Resultados* 🔍🤖🔎\nBusqueda: ${q}\n\n`; enviadosSub.forEach((v,idx)=>{ txtY += `${idx+1}. ${v.titulo}\n   ${v.canal} • ${v.vistas} vistas • ${v.dur}\n   ${v.link}\n\n`; }); if(enviadosSub.length < 7) txtY += `Buscando... (${enviadosSub.length}/7)`; else txtY += `Esto son los resultados para descargar ponga\n.ytv + link`; return txtY; };
      const resYTS = await buscarYTSStream(q, async (v,n)=>{ enviadosSub.push(v); if(n===4){ try{ await sockActual.sendMessage(jid2, { text: armarSub(), edit: msgSub.key }); }catch(e){} } });
      try{ await sockActual.sendMessage(jid2, { text: armarSub(), edit: msgSub.key }); }catch(e){} await reaccionarSub('✅');
      return;
    }
    // .sticker / .s (imagen o video sin audio a sticker)
    if(texto2 === '.sticker' || texto2 === '.s' || texto2.startsWith('.sticker ') || texto2.startsWith('.s ')){
      // FIX .s SUB-BOT: misma logica buena del principal. Antes usaba key=m.key para bajar el citado y ffmpeg con scale:fps con : y sin libwebp, por eso nunca convertia.
      await reaccionarSub('⌛');
      try{
        const ctxSt2 = m.message.extendedTextMessage?.contextInfo || m.message.imageMessage?.contextInfo || m.message.videoMessage?.contextInfo;
        const quotedRaw2 = ctxSt2?.quotedMessage;
        const esCaption2 = !!(m.message.imageMessage || m.message.videoMessage) && !m.message.extendedTextMessage;
        let bufSt2 = null, tipoSt2 = null;
        const bajarCon2 = async (msgObj)=>{
          const des = desenvolverAnti(msgObj.message);
          const tipos2 = [['imageMessage','image'],['videoMessage','video'],['documentMessage','document'],['stickerMessage','sticker']];
          for(const [key2, tipoMedia2] of tipos2){
            const media2 = des[key2];
            if(!media2) continue;
            try{ const stream = await downloadContentFromMessage(media2, tipoMedia2); const chunks=[]; for await (const c of stream) chunks.push(c); const b=Buffer.concat(chunks); if(b.length>0) return { buf:b, tipo:tipoMedia2, mimetype: media2.mimetype||'' }; }catch(e){}
            for(const intento of [msgObj, { key: msgObj.key, message: des }]){
              try{ const res = await sockActual.downloadMediaMessage(intento, 'buffer'); if(Buffer.isBuffer(res) && res.length>0) return { buf:res, tipo:tipoMedia2, mimetype: media2.mimetype||'' }; if(res && typeof res.pipe==='function'){ const ch=[]; for await (const c of res) ch.push(c); const b=Buffer.concat(ch); if(b.length>0) return { buf:b, tipo:tipoMedia2, mimetype: media2.mimetype||'' }; } }catch(e){}
            }
          }
          return null;
        };
        if(esCaption2){ const r = await bajarCon2(m); if(r){ bufSt2=r.buf; tipoSt2=r.tipo; if(tipoSt2==='document') tipoSt2=(r.mimetype||'').startsWith('video')?'video':'image'; } }
        else if(quotedRaw2){
          const falso2 = { key: { remoteJid: jid2, id: ctxSt2.stanzaId, participant: ctxSt2.participant, fromMe: false }, message: quotedRaw2 };
          const r = await bajarCon2(falso2); if(r){ bufSt2=r.buf; tipoSt2=r.tipo; if(tipoSt2==='document'){ const mt2=(desenvolverAnti(quotedRaw2)?.documentMessage?.mimetype||''); tipoSt2=mt2.startsWith('video')?'video':'image'; } }
          if(!bufSt2){ const r2 = await bajarCon2({ key: falso2.key, message: desenvolverAnti(quotedRaw2) }); if(r2){ bufSt2=r2.buf; tipoSt2=r2.tipo; } }
        }
        if(!bufSt2 || !bufSt2.length){ await reaccionarSub('❌'); try{ await sockActual.sendMessage(jid2, { text: 'Y la imagen 😅' }, { quoted: m }); }catch(e){} return; }
        if(tipoSt2==='sticker'){ await sockActual.sendMessage(jid2, { sticker: bufSt2 }, { quoted: m }); await reaccionarSub('✅'); return; }
        if(tipoSt2==='image'){
          const sufS = Date.now()+'_'+Math.floor(Math.random()*99999);
          const inSt2 = './sticker_sub_in_'+sufS+'.jpg'; const outSt2 = './sticker_sub_out_'+sufS+'.webp';
          fs.writeFileSync(inSt2, bufSt2); let okWebp2=false;
          await run(`cwebp -q 80 -resize 512 512 "${inSt2}" -o "${outSt2}"`, 30000);
          if(fs.existsSync(outSt2) && fs.statSync(outSt2).size>100) okWebp2=true;
          if(!okWebp2){ await run(`python3 -c "from PIL import Image; im=Image.open('${inSt2}'); im.thumbnail((512,512)); im.save('${outSt2}', 'WEBP', quality=80)"`, 30000); if(fs.existsSync(outSt2) && fs.statSync(outSt2).size>100) okWebp2=true; }
          if(!okWebp2){ await run(`ffmpeg -y -i "${inSt2}" -vf scale=512:512:force_original_aspect_ratio=decrease -vcodec webp -lossless 0 -quality 80 -an "${outSt2}"`, 30000); if(fs.existsSync(outSt2) && fs.statSync(outSt2).size>100) okWebp2=true; }
          if(!okWebp2){ await reaccionarSub('❌'); try{ await sockActual.sendMessage(jid2, { text: '❌ No pude convertirlo. En Termux instala: pkg install libwebp -y' }, { quoted: m }); }catch(e){} return; }
          await sockActual.sendMessage(jid2, { sticker: fs.readFileSync(outSt2) }, { quoted: m }); await reaccionarSub('✅');
          try{ fs.unlinkSync(inSt2); }catch(e){} try{ fs.unlinkSync(outSt2); }catch(e){} return;
        }
        if(tipoSt2==='video'){
          const sufV = Date.now()+'_'+Math.floor(Math.random()*99999);
          const inStV = './sticker_sub_in_'+sufV+'.mp4'; const outWebpV = './sticker_sub_out_'+sufV+'.webp';
          fs.writeFileSync(inStV, bufSt2); try{ if(fs.existsSync(outWebpV)) fs.unlinkSync(outWebpV); }catch(e){} let okV=false;
          const r1 = await run(`ffmpeg -y -i "${inStV}" -t 7 -vf scale=512:512,fps=15 -vcodec libwebp -quality 50 "${outWebpV}"`, 40000);
          if(fs.existsSync(outWebpV) && fs.statSync(outWebpV).size>1000) okV=true;
          if(!okV){ const r2 = await run(`ffmpeg -y -i "${inStV}" -t 7 -vf scale=512:512 -vcodec libwebp -quality 50 "${outWebpV}"`, 40000); if(fs.existsSync(outWebpV) && fs.statSync(outWebpV).size>1000) okV=true; }
          if(!okV){ await run(`ffmpeg -y -i "${inStV}" -t 7 -vf scale=512:512,fps=10 -q:v 3 ./frame_st_sub_${sufV}_%03d.png`, 30000); await run(`python3 -c "from PIL import Image; import glob; files=sorted(glob.glob('./frame_st_sub_${sufV}_*.png')); imgs=[Image.open(f).convert('RGBA') for f in files[:70]]; imgs[0].save('./${outWebpV}','WEBP',save_all=True,append_images=imgs[1:],duration=100,loop=0,quality=50,method=4)"`, 30000); try{ const fs2=fs.readdirSync('.'); for(const f of fs2){ if(f.startsWith('frame_st_sub_'+sufV)){ try{ fs.unlinkSync(f); }catch(e){} } } }catch(e){} if(fs.existsSync(outWebpV) && fs.statSync(outWebpV).size>1000) okV=true; }
          if(!okV){ await reaccionarSub('❌'); try{ await sockActual.sendMessage(jid2, { text: '❌ No pude convertirlo 😅' }, { quoted: m }); }catch(e){} return; }
          await sockActual.sendMessage(jid2, { sticker: fs.readFileSync(outWebpV) }, { quoted: m }); await reaccionarSub('✅');
          try{ fs.unlinkSync(inStV); }catch(e){} try{ fs.unlinkSync(outWebpV); }catch(e){} return;
        }
        await reaccionarSub('❌'); try{ await sockActual.sendMessage(jid2, { text: 'Y la imagen 😅' }, { quoted: m }); }catch(e){}
      }catch(e){ await reaccionarSub('❌'); try{ await sockActual.sendMessage(jid2, { text: 'Y la imagen 😅' }, { quoted: m }); }catch(_){} }
      return;
    }
    // .sacar / .antilink / .autovisto en sub-bot (mismo que principal)
    if(texto2.startsWith('.sacar ')){
      if(!jid2.endsWith('@g.us')){ try{ await sockActual.sendMessage(jid2, { text: 'Solo en grupos.' }, { quoted: m }); }catch(e){} return; }
      try{ const metaSac = await sockActual.groupMetadata(jid2); if(!(buscarParticipante(metaSac, m.key.participant || m.key.remoteJid)?.admin)){ try{ await sockActual.sendMessage(jid2, { text: '❌ Solo los admins pueden usar .sacar.' }, { quoted: m }); }catch(e){} return; } }catch(e){}
      try{ const metaS = await sockActual.groupMetadata(jid2); const menc = m.message.extendedTextMessage?.contextInfo?.mentionedJid?.[0]; if(!menc){ try{ await sockActual.sendMessage(jid2, { text: 'Menciona a quien sacar: `.sacar @usuario`' }, { quoted: m }); }catch(e){} return; } await sockActual.groupParticipantsUpdate(jid2, [menc], 'remove'); await reaccionarSub('✅'); }catch(e){ await reaccionarSub('❌'); }
      return;
    }
    // ===== COMANDOS DE GRUPO SUB-BOT: APARTE DEL PRINCIPAL, POR DEFECTO APAGADO, SOLO LOS PRENDE EL DUENO DEL SUB-BOT =====
    if(texto2 === '.antilink on' || texto2 === '.antilink off' || texto2 === '.antilink'){
      if(!jid2.endsWith('@g.us')){ try{ await sockActual.sendMessage(jid2, { text: 'Solo en grupos.' }, { quoted: m }); }catch(e){} return; }
      let metaA = null; try{ metaA = await sockActual.groupMetadata(jid2); }catch(e){}
      if(!(buscarParticipante(metaA, m.key.participant || m.key.remoteJid)?.admin)){ try{ await sockActual.sendMessage(jid2, { text: '❌ Solo los admins pueden usar .antilink.' }, { quoted: m }); }catch(e){} return; }
      if(texto2 === '.antilink'){ const est = antilinkSub[jid2] ? 'ON ✅' : 'OFF ❌'; try{ await sockActual.sendMessage(jid2, { text: `Antilink está en ${est}` }, { quoted: m }); }catch(e){} return; }
      antilinkSub[jid2] = texto2.includes('on'); try{ guardarConfig(); }catch(e){} try{ await sockActual.sendMessage(jid2, { text: antilinkSub[jid2] ? '✅ Antilink ACTIVADO.' : '❌ Antilink DESACTIVADO.' }, { quoted: m }); }catch(e){} return;
    }
    if(texto2 === '.bienvenida on' || texto2 === '.bienvenida off' || texto2 === '.bienvenida'){
      if(!jid2.endsWith('@g.us')){ try{ await sockActual.sendMessage(jid2, { text: 'Solo en grupos.' }, { quoted: m }); }catch(e){} return; }
      let metaB = null; try{ metaB = await sockActual.groupMetadata(jid2); }catch(e){}
      if(!(buscarParticipante(metaB, m.key.participant || m.key.remoteJid)?.admin)){ try{ await sockActual.sendMessage(jid2, { text: '❌ Solo los admins pueden usar .bienvenida.' }, { quoted: m }); }catch(e){} return; }
      if(texto2 === '.bienvenida'){ const est = bienvenidaSub[jid2] ? 'ON ✅' : 'OFF ❌'; try{ await sockActual.sendMessage(jid2, { text: `Bienvenida está en ${est}` }, { quoted: m }); }catch(e){} return; }
      bienvenidaSub[jid2] = texto2.includes('on'); try{ guardarConfig(); }catch(e){} try{ await sockActual.sendMessage(jid2, { text: bienvenidaSub[jid2] ? '✅ Bienvenida ACTIVADA.' : '❌ Bienvenida DESACTIVADA.' }, { quoted: m }); }catch(e){} return;
    }
    if(texto2 === '.antieliminar on' || texto2 === '.antieliminar off' || texto2 === '.antieliminar'){
      if(!jid2.endsWith('@g.us')){ try{ await sockActual.sendMessage(jid2, { text: 'Solo en grupos.' }, { quoted: m }); }catch(e){} return; }
      let metaE = null; try{ metaE = await sockActual.groupMetadata(jid2); }catch(e){}
      if(!(buscarParticipante(metaE, m.key.participant || m.key.remoteJid)?.admin)){ try{ await sockActual.sendMessage(jid2, { text: '❌ Solo los admins pueden usar .antieliminar.' }, { quoted: m }); }catch(e){} return; }
      if(texto2 === '.antieliminar'){ const est = antieliminarSub[jid2] ? 'ON ✅' : 'OFF ❌'; try{ await sockActual.sendMessage(jid2, { text: `Antieliminar está en ${est}` }, { quoted: m }); }catch(e){} return; }
      antieliminarSub[jid2] = texto2.includes('on'); try{ guardarConfig(); }catch(e){} try{ await sockActual.sendMessage(jid2, { text: antieliminarSub[jid2] ? '✅ Antieliminar ACTIVADO.' : '❌ Antieliminar DESACTIVADO.' }, { quoted: m }); }catch(e){} return;
    }
    if(texto2 === '.autovisto on' || texto2 === '.autovisto off' || texto2 === '.autovisto'){
      let metaV = null; if(jid2.endsWith('@g.us')){ try{ metaV = await sockActual.groupMetadata(jid2); }catch(e){} }
      if(!esDuenoSubBot(m, jid2, metaV, sockActual)){ try{ await sockActual.sendMessage(jid2, { text: '*No puedes usar este comando usa otro*☺️' }, { quoted: m }); }catch(e){} return; }
      if(texto2 === '.autovisto'){ try{ await sockActual.sendMessage(jid2, { text: autovistoSub ? '*Auto visto activado*✅' : '*Auto visto desactivado*❌' }, { quoted: m }); }catch(e){} return; }
      autovistoSub = texto2.includes('on'); try{ guardarConfig(); }catch(e){} try{ await sockActual.sendMessage(jid2, { text: autovistoSub ? '*Auto visto activado*✅' : '❌ Autovisto apagado.' }, { quoted: m }); }catch(e){} return;
    }
    if(texto2 === '.ping'){
      try{ await sockActual.sendMessage(jid2, { text: `🏓 ¡Pong! Soy sub bot del bot ofc @${NUMERO_PRINCIPAL} 🇲🇽✅`, mentions: [NUMERO_PRINCIPAL + '@s.whatsapp.net'] }, { quoted: m }); }catch(e){}
      return;
    }
  };
  
  // ===== FUNCION PARA CREAR / RECREAR EL SOCKET DEL SUB-BOT =====
  async function conectarSocketSerbot(esReconexion){
    const { state, saveCreds } = await useMultiFileAuthState(carpeta);
    const { version } = await fetchLatestBaileysVersion().catch(()=>({version:[2,3000,1027934701]}));
    const s = makeWASocket({ version, auth: state, logger: pino({level:'silent'}), printQRInTerminal: false, browser: ['Ubuntu','Chrome','20.0.04'], syncFullHistory: false, markOnlineOnConnect: false, connectTimeoutMs: 60000, keepAliveIntervalMs: 10000, retryRequestDelayMs: 2000 });
    sockActual = s;
    s.ev.on('creds.update', saveCreds);
    s.ev.on('messages.upsert', handlerSerbotMensajes);
    // Bienvenida SUB-BOT: si bienvenidaSub esta ON en ese grupo, saludar al que entra. Antes el toggle no existia, asi que nunca se mandaba.
    s.ev.on('group-participants.update', async (u)=>{
      try{
        if(u.action !== 'add') return;
        if(!bienvenidaSub[u.id]) return;
        for(const part of (u.participants||[])){
          try{ await s.sendMessage(u.id, { text: `Bienvenido @${norm(part)} 🎉`, mentions: [part] }); }catch(e){}
        }
      }catch(e){}
    });
    s.ev.on('connection.update', async (u)=>{
      const { connection, lastDisconnect } = u;
      if(connection === 'open'){
        if(timerExpiroSerbot) clearTimeout(timerExpiroSerbot);
        timerExpiroSerbot = null;
        intentos515 = 0;
        console.log(`[Termux] SERBOT CONECTADO: +${numero}`);
        serbots[numero] = { sock: s, codigo: null, expira: 0, conectado: true, timerExpiro: null };
        if(jidDestino && jidDestino.endsWith('@g.us')){
          try{
            const codigoInv = await sock.groupInviteCode(jidDestino);
            if(codigoInv){ try{ await s.groupAcceptInvite(codigoInv); }catch(e){} }
          }catch(e){}
        }
        if(jidDestino){
          try{
            const quien = quienPidió || mOriginal?.key?.participant || mOriginal?.key?.remoteJid;
            await sock.sendMessage(jidDestino, { text: `Ya se conecto ✅ @${norm(quien)}\nPara volver a conectar volver a poner .code`, mentions: [quien] });
          }catch(e){}
          try{ if(mOriginal?.key) await sock.sendMessage(jidDestino, { react: { text: '✅', key: mOriginal.key } }); }catch(e){}
        } else { console.log(`[Termux] Sub-bot +${numero} restaurado y en linea (sin chat de aviso)`); }
        return;
      }
      if(connection === 'close'){
        const code = lastDisconnect?.error?.output?.statusCode;
        console.log(`[Termux] Serbot +${numero} desconectado codigo ${code} conectado=${!!serbots[numero]?.conectado} yaExpiro=${yaExpiro}`);
        if(yaExpiro) return; // Si ya expiro, no reconectar, no pedir otro codigo
        if(code === 401 || code === DisconnectReason.loggedOut){
          if(!serbots[numero]?.conectado){
            // 401 en pairing = numero/codigo malo, limpiar y que pida otro con .code, NO loop
            try{ if(timerExpiroSerbot) clearTimeout(timerExpiroSerbot); }catch(e){}
            delete serbots[numero];
            try{ await sock.sendMessage(jidDestino, { text: `No se pudo vincular, pide otro con .code` }); }catch(e){}
          } else {
            try{ fs.rmSync(carpeta, { recursive:true, force:true }); }catch(e){}
            delete serbots[numero];
            try{ await sock.sendMessage(jidDestino, { text: `⚠️ Tu Serbot +${numero} se desconectó.\nEscribe \`.code\` otra vez para que te de un código nuevo y reconectar.` }); }catch(e){}
          }
          return;
        }
        // FIX SUB-BOT NO RESPONDE AL VINCULAR: WhatsApp despues de vincular hace un restart (515 / connectionClosed).
        // Antes SOLO se reconectaba si NO estaba conectado. Cuando YA estaba conectado (justo al vincular) el close caia sin handler y el socket quedaba muerto: aparecia vinculado pero nunca contestaba.
        // Ahora: si ya estaba conectado, reconectar SIEMPRE con LA MISMA carpeta (sin borrar, sin pedir otro codigo).
        const estabaConectado = !!serbots[numero]?.conectado;
        if(estabaConectado && (code === 515 || code === DisconnectReason.restartRequired || code === DisconnectReason.connectionClosed || code === DisconnectReason.connectionLost || code === 428 || !code)){
          intentos515++;
          if(intentos515 > 5){ console.log(`[Termux] Serbot +${numero} muchos reintentos estando conectado, ya no reintento`); return; }
          console.log(`[Termux] Serbot +${numero} se cayo estando CONECTADO (code ${code}) - reconecto con MISMA sesion, intento ${intentos515}`);
          setTimeout(async ()=>{ try{ await conectarSocketSerbot(true); }catch(e){ console.log('[Termux] Error reconectando serbot conectado:', e.message); } }, 2000);
          return;
        }
        // 515 = WhatsApp pide REINICIAR la conexion, NO es que el codigo murio.
        // CORRECTO: recrear socket con LA MISMA carpeta y EL MISMO codigo, NO pedir otro codigo.
        // Antes se pedia otro codigo y por eso salian 2 codigos y luego expiro, y nunca contestaba.
        if((code === 515 || code === DisconnectReason.restartRequired || code === DisconnectReason.connectionClosed || code === DisconnectReason.connectionLost) && !serbots[numero]?.conectado && codigoActualSerbot && !yaExpiro && Date.now() < (serbots[numero]?.expira || 0)){
          intentos515++;
          if(intentos515 > 3){ console.log(`[Termux] Serbot +${numero} muchos 515, ya no reintento`); return; }
          console.log(`[Termux] Serbot +${numero} 515 intento ${intentos515} - reconecto con MISMO codigo ${codigoActualSerbot}, NO pido otro`);
          setTimeout(async ()=>{
            if(yaExpiro || serbots[numero]?.conectado) return;
            try{ await conectarSocketSerbot(true); }catch(e){ console.log('[Termux] Error reconectando serbot 515:', e.message); }
          }, 1500);
          return;
        }
      }
    });
    return s;
  }

  // Crear primer socket
  await conectarSocketSerbot(false);
  if(esRestaurar){
    // Restaurar: NO pedir pairing code, la sesion ya existe. Solo dejar el socket vivo.
    // El evento 'open' de conectarSocketSerbot ya marca serbots[numero].conectado = true
    console.log(`[Termux] Restaurando sub-bot +${numero} con sesion guardada, sin pedir codigo nuevo`);
    serbots[numero] = serbots[numero] || { sock: sockActual, codigo: null, expira: 0, conectado: false, timerExpiro: null };
    serbots[numero].sock = sockActual;
    return 'RESTAURADO';
  }

  // Esperar a que el socket este en connecting antes de pedir codigo, si no el codigo sale muerto con 515
  await new Promise(r=>{
    let listo = false;
    const to = setTimeout(()=>{ if(!listo){ listo=true; r(); } }, 5000);
    try{
      sockActual.ev.once('connection.update', ()=>{ if(!listo){ listo=true; clearTimeout(to); r(); } });
    }catch(e){ clearTimeout(to); r(); }
  });
  await new Promise(r=>setTimeout(r, 800));

  // Pedir UN SOLO codigo, con 3 intentos maximo, si falla, no loop
  let code = null;
  for(let intento=1; intento<=3 && !code; intento++){
    try{ code = await sockActual.requestPairingCode(numero); break; }
    catch(e){
      console.log(`[Termux] .code intento ${intento} fallo:`, e.message);
      if(intento < 3) await new Promise(r=>setTimeout(r, 2000));
    }
  }
  if(!code) return null;
  codigoActualSerbot = code;

  timerExpiroSerbot = setTimeout(async ()=>{
    const actual = serbots[numero];
    if(!actual || actual.conectado) return;
    console.log(`[Termux] Codigo de +${numero} expiro`);
    yaExpiro = true;
    // FIX FOTO: al expirar, borrar los 2 mensajes del codigo (Hola + codigo) y dejar SOLO el aviso de expiro. Los 2 se guardaron en actual.mensajesCodigo cuando se mandaron.
    const paraBorrar = [...(actual.mensajesCodigo || [])];
    // El socket que mando esos 2 mensajes es el que puede borrarlos: principal (sock) o sub-bot que recibio .code (sockQueMandaCodigo). Probar con ese primero, luego con el otro.
    const socketsBorrar = [sockQueMandaCodigo, sock, sockActual].filter(Boolean);
    for(const k of paraBorrar){
      if(!k) continue;
      for(const s of socketsBorrar){
        try{ await s.sendMessage(jidDestino, { delete: k }); break; }catch(e){}
      }
    }
    delete serbots[numero];
    try{ await (sockQueMandaCodigo || sock).sendMessage(jidDestino, { text: `Tu código expiró pide otro con .code` }); }catch(e){ try{ await sock.sendMessage(jidDestino, { text: `Tu código expiró pide otro con .code` }); }catch(_){} }
    try{ sockActual?.end(); }catch(e){}
    try{ fs.rmSync(carpeta, { recursive:true, force:true }); }catch(e){}
  }, 32000);

  serbots[numero] = { sock: sockActual, codigo: code, expira: Date.now() + 30000, conectado: false, timerExpiro: timerExpiroSerbot, mensajesCodigo: [], sockQueManda: sockQueMandaCodigo || null };
  console.log(`[Termux] Serbot codigo para +${numero}: ${code} - expira en 30 seg - SOLO 1 CODIGO`);
  return code;
}


// ===== RESTAURAR SUB-BOTS AL PRENDER: si Termux se reinicia, los sub-bots NO se recrean solos y por eso no contestan aunque en WhatsApp salgan vinculados. Al prender, escanear auth_serbot_* y reconectar cada uno con su sesion guardada, SIN borrar y SIN pedir codigo. =====
async function restaurarSerbots(){
  try{
    const carpetas = fs.readdirSync('.').filter(f=>f.startsWith('auth_serbot_'));
    if(!carpetas.length){ console.log('[Termux] No hay sub-bots guardados para restaurar'); return; }
    for(const carp of carpetas){
      const numero = carp.replace('auth_serbot_','').replace(/\D/g,'');
      if(!numero) continue;
      if(serbots[numero]?.conectado) continue;
      if(!fs.existsSync(carp + '/creds.json')){ console.log(`[Termux] ${carp} sin creds.json, se salta`); continue; }
      console.log(`[Termux] Restaurando sub-bot +${numero}...`);
      try{ await crearSerbot(numero, null, null, null, sock, { restaurar: true }); }catch(e){ console.log(`[Termux] No se pudo restaurar +${numero}:`, e.message); }
      await new Promise(r=>setTimeout(r, 1000));
    }
  }catch(e){ console.log('[Termux] restaurarSerbots fallo:', e.message); }
}

async function crearSock(){

  const { state, saveCreds } = await useMultiFileAuthState('./auth_mexicano_bot');
  const { version } = await fetchLatestBaileysVersion().catch(()=>({version:[2,3000,1027934701]}));
  sock = makeWASocket({ version, auth: state, logger: pino({level:'silent'}), printQRInTerminal: false, browser: ['Ubuntu','Chrome','20.0.04'], syncFullHistory: false, markOnlineOnConnect: false, connectTimeoutMs: 60000, keepAliveIntervalMs: 10000, retryRequestDelayMs: 2000 });
  sock.ev.on('creds.update', saveCreds);
  sock.ev.on('connection.update', async (u)=>{
    const { connection, lastDisconnect } = u;
    if(connection === 'open'){
      isReady = true; codigoActual = null; reconectando = false; sesionMuerta = false;
      console.log('\n================================');
      console.log('✅ MEXICANO-BOT CONECTADO:', sock.user?.id, 'LID:', sock.user?.lid || 'sin lid');
      // Al instalar/conectar: seguir el canal, y cada 3 min revisar si lo dejo de seguir para volver a seguirlo
      try{ seguirCanal(sock); }catch(e){}
      if(!global._intervalCanal){ global._intervalCanal = setInterval(()=>{ try{ seguirCanal(sock); }catch(e){} }, 3*60*1000); }
      console.log('En WhatsApp escribe: .menu');
      console.log('================================\n');
    }
    if(connection === 'close'){
      isReady = false;
      const code = lastDisconnect?.error?.output?.statusCode;
      const msg = lastDisconnect?.error?.message || '';
      if(!String(msg).includes('Bad MAC') && !String(msg).includes('Failed to decrypt')) console.log('Desconectado, codigo:', code, msg);
      if(code === 401 || code === DisconnectReason.loggedOut){
        console.log('⚠️ WhatsApp cerro la sesion. La borro sola.');
        sesionMuerta = true;
        try{ fs.rmSync('./auth_mexicano_bot', { recursive: true, force: true }); }catch(e){}
        setTimeout(async ()=>{ sesionMuerta = false; await crearSock(); console.log('Listo, escribe .code'); }, 2000);
        return;
      }
      if(code === 515 || code === DisconnectReason.connectionClosed || code === DisconnectReason.connectionLost || code === DisconnectReason.timedOut){
        if(!reconectando){ reconectando = true; console.log('🔄 Reinicio 515, me reinicio solo en 3 seg...'); setTimeout(async ()=>{ reconectando = false; await crearSock(); }, 3000); }
        return;
      }
      if(!reconectando){ reconectando = true; console.log('🔄 Reintentando en 3 seg...'); setTimeout(async ()=>{ reconectando = false; await crearSock(); }, 3000); }
    }
  });
    // ===== ANTI ELIMINAR v2: WhatsApp a veces avisa el borrado por messages.update, no por upsert =====
  sock.ev.on('messages.update', async (updates)=>{
    for(const u of updates){
      try{
        const esBorrado = u.update?.messageStubType === 1 || u.update?.messageStubType === 'REVOKE' || u.update?.status === 6;
        if(!esBorrado) continue;
        const jidU = u.key?.remoteJid || '';
        if(!antieliminar[jidU]) continue;
        if(antiYaEnviado.has(u.key?.id || '')) continue;
        const guardado = cacheMensajes.get(u.key?.id || '');
        if(!guardado) continue;
        if(guardado._enviado) continue; guardado._enviado = true; // sticker duplicaba: update + upsert disparan juntos
        antiYaEnviado.add(u.key?.id || ''); setTimeout(()=>antiYaEnviado.delete(u.key?.id || ''), 15000);
        if(!guardado.buffer && guardado.raw && guardado.tipo !== 'text'){
          try{ guardado.buffer = await bajarBufferAnti(guardado.raw, sock); }catch(e){}
        }
        const quienBorroRaw2 = guardado.remitente || u.key?.participant || u.key?.remoteJid || '';
        const telBorro2 = await resolverTelefonoAnti(jidU, quienBorroRaw2, sock, guardado.raw || { key: u.key });
        const quienBorro = telBorro2 + '@s.whatsapp.net';
        const textoAnti = guardado.tipo === 'text' ? `*ANTI ELIMINAR* @${telBorro2}\n${guardado.texto || ''}` : `*ANTI ELIMINAR* @${telBorro2}`;
        // RAPIDO como el otro bot: reenviar original, no bajar y subir (menos de 1s, conserva nombre y mp4)
        if(guardado.raw && guardado.tipo !== 'text' && guardado.tipo !== 'sticker'){ // sticker NO va por forward, falla y duplicaba
          try{ await sock.sendMessage(jidU, { text: textoAnti, mentions: [quienBorro] }); await sock.copyNForward(jidU, guardado.raw, false); cacheMensajes.delete(u.key?.id || ''); continue; }catch(e){}
        }
        if(guardado.tipo === 'image' && guardado.buffer){
          await sock.sendMessage(jidU, { image: guardado.buffer, caption: textoAnti, mentions: [quienBorro] });
        } else if(guardado.tipo === 'video' && guardado.buffer){
          await sock.sendMessage(jidU, { video: guardado.buffer, caption: textoAnti, mimetype: guardado.mimetype || 'video/mp4', fileName: guardado.fileName || 'video.mp4', mentions: [quienBorro] });
        } else if(guardado.tipo === 'audio' && guardado.buffer){
          await sock.sendMessage(jidU, { audio: guardado.buffer, mimetype: guardado.mimetype || 'audio/mpeg', ptt: guardado.ptt || false });
          await sock.sendMessage(jidU, { text: textoAnti, mentions: [quienBorro] });
        } else if(guardado.tipo === 'mp4doc' && guardado.buffer){
            await sock.sendMessage(jidU, { document: guardado.buffer, mimetype: 'video/mp4', fileName: guardado.fileName || 'video.mp4', caption: textoAnti, mentions: [quienBorro] });
          } else if(guardado.tipo === 'document' && guardado.buffer){
          await sock.sendMessage(jidU, { document: guardado.buffer, mimetype: guardado.mimetype || 'application/octet-stream', fileName: guardado.fileName || 'archivo', caption: textoAnti, mentions: [quienBorro] });
        } else if(guardado.tipo === 'sticker' && guardado.buffer){
          await sock.sendMessage(jidU, { text: textoAnti, mentions: [quienBorro] });
          await sock.sendMessage(jidU, { sticker: guardado.buffer });
        } else {
          await sock.sendMessage(jidU, { text: textoAnti, mentions: [quienBorro] });
        }
      }catch(e){  }
    }
  });
  sock.ev.on('group-participants.update', async (upd)=>{
    const { id: grupoJid, participants, action } = upd;
    if(action !== 'add') return;
    if(!bienvenida[grupoJid]) return;
    try{
      const meta = await sock.groupMetadata(grupoJid);
      const nombreGrupo = meta.subject || 'este grupo';
      const desc = meta.desc || 'Sin descripción';
      const total = meta.participants.length;
      for(const nuevo of participants){
        const numero = norm(nuevo);
        const textoBienvenida = `Hola bienvenido @${numero} 🎉\n\nBienvenido a *${nombreGrupo}*\n\n👥 *Info del grupo:*\n• Grupo: ${nombreGrupo}\n• Miembros: ${total}\n• Descripción: ${desc}\n\n📜 Respeta las reglas y disfruta del grupo 🇲🇽`;
        try{
          const foto = await sock.profilePictureUrl(nuevo, 'image');
          await sock.sendMessage(grupoJid, { image: { url: foto }, caption: textoBienvenida, mentions: [nuevo] });
        }catch(e){ await sock.sendMessage(grupoJid, { text: textoBienvenida, mentions: [nuevo] }); }
      }
    }catch(e){ console.log('[Termux] Error bienvenida:', e.message); }
  });
  sock.ev.on('messages.upsert', async ({messages})=>{
    // RESPONDEN LOS 2: principal y sub-bot contestan cada uno por su lado, en privado y en grupos. Ya no se calla uno para no duplicar, tu lo pediste asi.
    {
      const _id0 = messages?.[0]?.key?.id;
      if(_id0){
        if(yaProcesados.has(_id0)) return;
        yaProcesados.add(_id0);
        setTimeout(()=>yaProcesados.delete(_id0), 10000);
      }
    }
    // AUTOVISTO: marcar como leido CADA VEZ que llegue mensaje, antes de cualquier cosa.
    // Si esta ON global, se leen TODOS los mensajes del lote, privados y grupos, aunque vengan varios juntos.
    if(autovisto.global){
      for(const mm of messages){
        if(!mm?.key || mm.key.fromMe) continue;
        try{ await sock.readMessages([mm.key]); }catch(e){}
        try{ await sock.sendReadReceipt(mm.key.remoteJid, mm.key.participant || mm.key.remoteJid, [mm.key.id], 'read'); }catch(e){}
      }
    }
    const m = messages[0];
    if(!m?.message) return;
    // ===== .yts encuesta: cuando votan, llega como evento pollUpdate, no como texto =====
    if(m.message.pollUpdateMessage){
      try{
        const pollKeyId = m.message.pollUpdateMessage.pollCreationMessageKey?.id || '';
        const infoPoll = pollYTS[pollKeyId];
        if(infoPoll){
          const votos = m.message.pollUpdateMessage.vote?.selectedOptions || [];
          let idxPoll = -1;
          for(let ii=0; ii<infoPoll.opciones.length; ii++){
            const hash = crypto.createHash('sha256').update(Buffer.from(infoPoll.opciones[ii])).digest();
            if(votos.some(v=> Buffer.from(v).equals(hash))){ idxPoll = ii; break; }
          }
          if(idxPoll >= 0){
            const elegidoPoll = infoPoll.resultados[idxPoll];
            const jidPoll = infoPoll.jid;
            try{ await sock.sendMessage(jidPoll, { react: { text: '⌛', key: m.key } }); }catch(e){}
            const resPoll = await descargarVideo(elegidoPoll.link);
            if(resPoll.ok){
              try{
                const stPoll = fs.statSync(resPoll.archivo);
                if(stPoll.size > 60*1024*1024) await sock.sendMessage(jidPoll, { document: fs.readFileSync(resPoll.archivo), mimetype: 'video/mp4', fileName: elegidoPoll.titulo + '.mp4', caption: `@${norm(infoPoll.remitente)}`, mentions: [infoPoll.remitente] });
                else await sock.sendMessage(jidPoll, { video: fs.readFileSync(resPoll.archivo), mimetype: 'video/mp4', fileName: elegidoPoll.titulo + '.mp4', caption: `@${norm(infoPoll.remitente)}`, mentions: [infoPoll.remitente] });
                try{ await sock.sendMessage(jidPoll, { react: { text: '✅', key: m.key } }); }catch(e){}
                try{ fs.unlinkSync(resPoll.archivo); }catch(e){}
              }catch(e){}
            }
            delete pollYTS[pollKeyId];
          }
        }
      }catch(e){ console.log('[Termux] poll yts error:', e.message); }
      return;
    }
    const jid = m.key.remoteJid; const esGrupo = jid.endsWith('@g.us');
    const selLista = m.message.listResponseMessage?.singleSelectReply?.selectedRowId || m.message.interactiveResponseMessage?.body?.text || m.message.interactiveResponseMessage?.nativeFlowResponseMessage?.paramsJson || m.message.viewOnceMessageResponseMessage?.message?.interactiveResponseMessage?.body?.text || '';
    const texto = (selLista || m.message.conversation || m.message.extendedTextMessage?.text || m.message.imageMessage?.caption || m.message.videoMessage?.caption || m.message.documentWithCaptionMessage?.message?.imageMessage?.caption || m.message.documentWithCaptionMessage?.message?.videoMessage?.caption || m.message.viewOnceMessage?.message?.imageMessage?.caption || m.message.viewOnceMessage?.message?.videoMessage?.caption || m.message.viewOnceMessageV2?.message?.imageMessage?.caption || m.message.viewOnceMessageV2?.message?.videoMessage?.caption || '').trim();
    const de = m.key.participant || m.key.remoteJid;
    const nombre = m.pushName || de.split('@')[0];
    if(texto){ console.log(`\n📩 [Termux SOLO TU LO VES] Mensaje de ${nombre}: ${texto} | participant=${m.key.participant} alt=${m.key.participantAlt} fromMe=${m.key.fromMe}`); }
    const esMiMismoNumero = m.key.fromMe || m.key.participant === sock.user?.lid || m.key.participant === sock.user?.id || m.key.participantAlt === sock.user?.id;
    // Si soy yo mismo (en privado o en grupo) SI me responde los comandos, no me ignora
    // Antes solo dejaba pasar .code, ahora deja pasar .menu, .play, .play2, .tt, .ytmp4doc, .autovisto, .unete, todo
    const bajo = texto.toLowerCase(); const remitente = m.key.participant || m.key.remoteJid;
    const reply = async (txt)=>{ await sock.sendMessage(jid, {text: txt}, {quoted: m}); };
    // .diag: diagnostico para saber por que .play falla en TU Termux, sin adivinar
    if(texto === '.diag' || texto === '.diagnostico'){
      const chk = async (cmd)=>{ const r = await run(cmd, 15000); const out = String(r.stdout||'').trim().split('\n')[0]||''; return out ? out.slice(0,80) : 'NO INSTALADO / FALLO'; };
      const nodeV = await chk('node -v'); const ytdlpV = await chk('yt-dlp --version'); const ffV = await chk('ffmpeg -version'); const curlV = await chk('curl --version');
      const saavnJ = await fetchJSONCurl('https://saavn.dev/api/search/songs?query=peso%20pluma');
      const saavnOk = saavnJ ? 'OK' : 'FALLO';
      const invJ = await fetchJSONCurl('https://yt.lemnoslife.com/api/v1/search?q=peso%20pluma&type=video');
      const invOk = invJ ? 'OK' : 'FALLO';
      const ddgHtml = await fetchTextoCurl('https://html.duckduckgo.com/html/?q=peso%20pluma');
      const ddgOk = ddgHtml && ddgHtml.length > 1000 ? 'OK' : 'FALLO';
      await reply(`*DIAG ${VERSION_BOT}*\nNode: ${nodeV}\nyt-dlp: ${ytdlpV}\nffmpeg: ${ffV.slice(0,40)}\ncurl: ${curlV.slice(0,40)}\nSaavn: ${saavnOk}\nInvidious: ${invOk}\nDuckDuckGo: ${ddgOk}\n\nSi Saavn=OK, .play debe jalar. Si todo=FALLO, es tu internet / Termux sin internet.`);
      return;
    }
    const reaccionar = async (emoji, keyParaReaccionar)=>{ try{ await sock.sendMessage(jid, { react: { text: emoji, key: keyParaReaccionar || m.key } }); }catch(e){} };
    // Autovisto GLOBAL: si esta ON, leer TODOS los mensajes al instante (privados y grupos) - palomita azul
    // Doble metodo para que si o si marque: readMessages + sendReadReceipt. Si uno falla, el otro marca.
    if((autovisto.global || autovisto[jid]) && !m.key.fromMe){
      try{ await sock.readMessages([m.key]); }catch(e){}
      try{ await sock.sendReadReceipt(jid, m.key.participant || jid, [m.key.id], 'read'); }catch(e){}
      try{ await sock.sendPresenceUpdate('available', jid).catch(()=>{}); }catch(e){}
    }
    // ===== ANTI ELIMINAR: guardar mensaje + detectar borrado por upsert =====
    const protoMsg = m.message?.protocolMessage;
    if(protoMsg && (protoMsg.type === 0 || protoMsg.type === 'REVOKE')){
      const idBorrado = protoMsg.key?.id || protoMsg.keyId || '';
      if(antiYaEnviado.has(idBorrado)) return;
      const guardado = cacheMensajes.get(idBorrado);
      if(guardado && antieliminar[jid]){
        if(guardado._enviado) return; guardado._enviado = true; // sticker duplicaba: update + upsert disparan juntos
        antiYaEnviado.add(idBorrado); setTimeout(()=>antiYaEnviado.delete(idBorrado), 15000);
        const quienBorroRaw = guardado.remitente || m.key.participant || m.key.remoteJid;
        const telBorro = await resolverTelefonoAnti(jid, quienBorroRaw, sock, guardado.raw || m);
        const quienBorro = telBorro + '@s.whatsapp.net';
        const quienBorroDisplay = telBorro;
        // Si no se bajo al inicio, intentar bajar ahora con el mensaje guardado
        if(!guardado.buffer && guardado.raw && guardado.tipo !== 'text'){
          try{ guardado.buffer = await bajarBufferAnti(guardado.raw, sock);  }catch(e){}
        }
        const textoAnti = guardado.tipo === 'text' ? `*ANTI ELIMINAR* @${quienBorroDisplay}\n${guardado.texto || ''}` : `*ANTI ELIMINAR* @${quienBorroDisplay}`;
        // RAPIDO como el otro bot: reenviar original, no bajar y subir (menos de 1s, conserva nombre y mp4)
        if(guardado.raw && guardado.tipo !== 'text' && guardado.tipo !== 'sticker'){ // sticker NO va por forward, falla y duplicaba
          try{ await sock.sendMessage(jid, { text: textoAnti, mentions: [quienBorro] }, { quoted: m }); await sock.copyNForward(jid, guardado.raw, false); cacheMensajes.delete(idBorrado); return; }catch(e){}
        }
        try{
          if(guardado.tipo === 'image' && guardado.buffer){
            await sock.sendMessage(jid, { image: guardado.buffer, caption: textoAnti, mentions: [quienBorro] }, { quoted: m });
          } else if(guardado.tipo === 'video' && guardado.buffer){
            await sock.sendMessage(jid, { video: guardado.buffer, caption: textoAnti, mimetype: guardado.mimetype || 'video/mp4', fileName: guardado.fileName || 'video.mp4', mentions: [quienBorro] }, { quoted: m });
          } else if(guardado.tipo === 'audio' && guardado.buffer){
            await sock.sendMessage(jid, { audio: guardado.buffer, mimetype: guardado.mimetype || 'audio/mpeg', ptt: guardado.ptt || false }, { quoted: m });
            await sock.sendMessage(jid, { text: textoAnti, mentions: [quienBorro] }, { quoted: m });
          } else if(guardado.tipo === 'mp4doc' && guardado.buffer){
            await sock.sendMessage(jid, { document: guardado.buffer, mimetype: 'video/mp4', fileName: guardado.fileName || 'video.mp4', caption: textoAnti, mentions: [quienBorro] }, { quoted: m });
          } else if(guardado.tipo === 'document' && guardado.buffer){
            await sock.sendMessage(jid, { document: guardado.buffer, mimetype: guardado.mimetype || 'application/octet-stream', fileName: guardado.fileName || 'archivo', caption: textoAnti, mentions: [quienBorro] }, { quoted: m });
          } else if(guardado.tipo === 'sticker' && guardado.buffer){
            await sock.sendMessage(jid, { text: textoAnti, mentions: [quienBorro] }, { quoted: m });
            await sock.sendMessage(jid, { sticker: guardado.buffer }, { quoted: m });
          } else {
            await sock.sendMessage(jid, { text: textoAnti, mentions: [quienBorro] }, { quoted: m });
          }
        }catch(e){  }
      }
      return;
    }
    if(!m.key.fromMe && !protoMsg){
      try{
        const msgContent = desenvolverAnti(m.message);
        let tipo = 'text', textoCache = texto, captionCache = '', bufferCache = null, mimetypeCache = '', fileNameCache = '', pttCache = false;
        if(msgContent.imageMessage){
          tipo = 'image'; captionCache = msgContent.imageMessage.caption || ''; textoCache = captionCache; mimetypeCache = msgContent.imageMessage.mimetype || 'image/jpeg';
          bufferCache = null /* no bajar, se reenvia con forward en <1s */;
        } else if(msgContent.videoMessage){
          tipo = 'video'; captionCache = msgContent.videoMessage.caption || ''; textoCache = captionCache; mimetypeCache = msgContent.videoMessage.mimetype || 'video/mp4';
          bufferCache = null /* no bajar, se reenvia con forward en <1s */;
        } else if(msgContent.audioMessage){
          tipo = 'audio'; mimetypeCache = msgContent.audioMessage.mimetype || 'audio/ogg; codecs=opus'; pttCache = !!msgContent.audioMessage.ptt; textoCache = '';
          bufferCache = null /* no bajar, se reenvia con forward en <1s */;
        } else if(msgContent.documentMessage){
          captionCache = msgContent.documentMessage.caption || ''; textoCache = captionCache; mimetypeCache = msgContent.documentMessage.mimetype || 'application/octet-stream'; fileNameCache = msgContent.documentMessage.fileName || 'archivo';
          const esMp4 = fileNameCache.toLowerCase().endsWith('.mp4') || mimetypeCache === 'video/mp4' || mimetypeCache.startsWith('video/');
          tipo = esMp4 ? 'mp4doc' : 'document';
          if(fileNameCache === 'archivo' && mimetypeCache === 'video/mp4') fileNameCache = 'video.mp4';
          bufferCache = null /* no bajar, se reenvia con forward en <1s */;
        } else if(msgContent.stickerMessage){
          tipo = 'sticker'; mimetypeCache = msgContent.stickerMessage.mimetype || 'image/webp'; textoCache = '';
          bufferCache = null /* no bajar, se reenvia con forward en <1s */;
        } else if(msgContent.extendedTextMessage){
          textoCache = msgContent.extendedTextMessage.text || texto;
        }
        // GUARDAR SIEMPRE: si es media, aunque no tenga caption ni buffer al inicio, guardar raw para bajar al borrar
        if(tipo !== 'text' || textoCache){
          // Si no bajo buffer ahora, guardar el mensaje crudo para intentar bajarlo cuando lo borren
          cacheMensajes.set(m.key.id, { remitente: remitente, jid, tipo, texto: textoCache, caption: captionCache, buffer: bufferCache, mimetype: mimetypeCache, fileName: fileNameCache, ptt: pttCache, raw: m });
          if(cacheMensajes.size > 500){ const primer = cacheMensajes.keys().next().value; cacheMensajes.delete(primer); }
      // log oculto
        }
      }catch(e){  }
    }
    if(bajo === '.menu' || bajo === '.menú'){
      return await reply(`*Menu bot🎆*\n*Mexicano-bot*\n\n*_Grupos_*\n\n.sacar\n.link\n.bienvenida on / off\n.antilink on / off\n.autovisto on / off\n.antieliminar on / off\n\n*_Descargas_*\n\n.play\n.play2\n.yts\n.ytv\n.tt\n.fb\n.mediafire\n.ytmp4doc\n\n*_Convertidores_*\n\n.sticker\n\n*_Serbot_*\n\n.code\n\n*_Creador_*\n\n.unete`);
    }
    // ===== .link - pasa el enlace del grupo actual =====
    if(bajo === '.link'){
      if(!esGrupo){
        return await reply('Este comando solo es en grupos.\nEn grupo pon `.link` y te paso el enlace.');
      }
      try{
        const code = await sock.groupInviteCode(jid);
        return await reply(`Aquí está el enlace del grupo 👇\nhttps://chat.whatsapp.com/${code}`);
      }catch(e){
        return await reply('No pude sacar el enlace, asegúrate de que soy admin del grupo.');
      }
    }
    // ===== .code SOLO - sin numero, sin random =====
    if(bajo === '.code' || bajo.startsWith('.code ') || bajo === '.codigo' || bajo.startsWith('.codigo ')){
      // FIX DUPLICADO: si este mensaje ya genero codigo (lo mando el sub-bot), no mandar otro. Y si el chat es con un numero que ya es sub-bot conectado, dejar que lo maneje el sub-bot.
      const idMsgMain = m.key?.id || '';
      if(idMsgMain && yaMandoCodigo('main_' + idMsgMain)) return;
      // Si el chat es privado con un sub-bot ya conectado, no duplicar: el sub-bot ya va a contestar
      const numeroChatMain = jid && !jid.endsWith('@g.us') ? norm(jid) : '';
      const esChatConSubbot = numeroChatMain && serbots[numeroChatMain]?.conectado;
      if(esChatConSubbot && !m.key.fromMe) return;
      const partes = texto.trim().split(/\s+/);
      // Si ponen .code + numero, se usa ese numero. Es el respaldo cuando WhatsApp manda LID y no se puede resolver el numero real.
      let numeroManual = '';
      if(partes.length >= 2){
        const junto = partes.slice(1).join('').replace(/\D/g,'');
        if(/^\d{8,15}$/.test(junto)) numeroManual = junto;
        else {
          await reaccionar('❌');
          return await reply(`*Acción mal usada*☺️
*Ejemplo*
.code +524891134390`);
        }
      }
      let numero = numeroManual || '';
      if(numeroManual){
        console.log(`[Termux] .code con numero manual -> +${numero}`);
      } else if(esMiMismoNumero){
        numero = NUMERO_PRINCIPAL;
        console.log(`[Termux] .code de mi mismo numero -> uso principal +${numero}`);
      } else {
        let meta = null;
        if(esGrupo){ try{ meta = await sock.groupMetadata(jid); }catch(e){ meta = null; } }
        numero = sacarTelefono(remitente, jid, meta, m);
        // FIX: en privado el numero real viene en remoteJidAlt, no en LID
        const altPriv = m.key.remoteJidAlt || m.key.participantAlt;
        if((!numero || numero.startsWith('11') || numero.length > 15 || numero.length < 10) && altPriv && altPriv.endsWith('@s.whatsapp.net')){
          numero = norm(altPriv);
          console.log(`[Termux] .code FIX privado alt -> +${numero}`);
        }
        // Si sigue siendo LID en grupo, intentar con phoneNumber del grupo
        if((!numero || numero.startsWith('11') || numero.length > 15) && meta){
          const pp = meta.participants.find(x=> x.id === remitente || x.lid === remitente);
          if(pp?.phoneNumber) numero = norm(pp.phoneNumber);
          // Buscar por cualquier campo que tenga numero real
          if(!pp?.phoneNumber){
            const pp2 = meta.participants.find(x=> x.lid === remitente);
            if(pp2?.id && pp2.id.endsWith('@s.whatsapp.net')) numero = norm(pp2.id);
          }
        }
        // ULTIMO INTENTO para la demas persona: resolver LID a numero real con WhatsApp
        if((!numero || numero.startsWith('11') || numero.length > 15 || numero.includes('lid'))){
          try{
            const resOn = await sock.onWhatsApp(remitente);
            if(resOn && resOn[0]?.jid && resOn[0].jid.endsWith('@s.whatsapp.net')) numero = norm(resOn[0].jid);
          }catch(e){}
        }
        // Si es en privado y es otra persona, el jid privado trae su numero en remoteJidAlt
        if((!numero || numero.startsWith('11') || numero.length > 15) && !esGrupo){
          const altP = m.key.remoteJidAlt;
          if(altP && altP.endsWith('@s.whatsapp.net')) numero = norm(altP);
          else if(jid && jid.endsWith('@s.whatsapp.net')) numero = norm(jid);
        }
        // Intento extra LID -> PN: Baileys 6.7 tiene fetchLidUser / getLidUser en algunos builds
        if((!numero || numero.startsWith('11') || numero.length > 15 || numero.length === 15) && typeof sock.fetchLidUser === 'function'){
          try{ const u = await sock.fetchLidUser(remitente); if(u?.jid && u.jid.endsWith('@s.whatsapp.net')) numero = norm(u.jid); }catch(e){}
        }
        if((!numero || numero.length === 15) && sock.signalRepository?.getLidUser){
          try{ const u = await sock.signalRepository.getLidUser(remitente); if(u && u.endsWith('@s.whatsapp.net')) numero = norm(u); }catch(e){}
        }
        console.log(`[Termux] .code solo - remitente ${remitente} alt ${m.key.participantAlt} remoteAlt ${m.key.remoteJidAlt} -> telefono +${numero}`);
        // FIX FOTO: si sigue siendo LID (15 digitos que empieza con 11/12), NO pedir codigo con ese LID porque WhatsApp lo tira con 401 y se desconecta.
        // Mejor pedirle su numero real.
        const esLID = numero && numero.length === 15 && (numero.startsWith('11') || numero.startsWith('12'));
        if(esLID && !numeroManual){
          await reaccionar('❌');
          return await reply(`*Acción mal usada*☺️
*Ejemplo*
.code +524891134390`);
        }
      }
      // Como era antes: te da el codigo donde lo pidas, en grupo o en privado, con solo .code
      if(!numero || numero.length < 8){
        await reaccionar('❌');
        return await reply('No pude detectar tu número, intenta otra vez con .code');
      }
      numero = numero.replace(/\D/g,'');
      // FIX: solo 1 codigo por .code. Si ya hay uno pendiente y no expiro, no pedir otro
      if(serbots[numero]?.codigo && !serbots[numero]?.conectado && serbots[numero]?.expira && Date.now() < serbots[numero].expira){
        await reaccionar('⌛');
        return await reply(`Ya te di un código, mételo, todavía sirve.\nSi expiró, espera a que te avise y pide otro con .code`);
      }
      if(serbots[numero]?.conectado){
        await reaccionar('✅');
        return await reply(`✅ Tu Serbot +${numero} ya está conectado.\nSi se desconecta, escribe \`.code\` otra vez.`);
      }
      await reaccionar('⌛');
      const codigo = await crearSerbot(numero, jid, m, remitente, sock);
      if(!codigo){
        await reaccionar('❌');
        return await reply('❌ No pude generar el código. Intenta otra vez con solo `.code`');
      }
      await reaccionar('✅');
      let k1P = null, k2P = null;
      try{ const r1 = await sock.sendMessage(jid, { text: `Hola @${norm(remitente)}\nAquí está tu código escanealo antes de 30 segundos`, mentions: [remitente] }); k1P = r1?.key || null; }catch(e){}
      try{ const r2 = await sock.sendMessage(jid, { text: `${codigo}` }); k2P = r2?.key || null; }catch(e){}
      if(serbots[numero]) serbots[numero].mensajesCodigo = [k1P, k2P].filter(Boolean);
      return;
    }
    if(bajo.startsWith('.verificar')){
      const codigoIngresado = texto.trim().split(/\s+/)[1] || ''; const numeroMio = norm(remitente);
      const g = pendingCodes[numeroMio] || pendingCodes[jid.replace(/\D/g,'')];
      if(!g) return await reply('❌ No tienes código pendiente. Escribe `.code` primero.');
      if(Date.now() > g.expires) return await reply('⏰ Tu código expiró. Escribe `.code` de nuevo.');
      if(codigoIngresado === g.code) return await reply('✅ *¡Conectado!* 🎉');
      return await reply('❌ Código incorrecto.');
    }
    if(bajo === '.antilink on' || bajo === '.antilink off' || bajo === '.antilink'){
      if(!esGrupo) return await reply('Este comando solo funciona en grupos.');
      const meta = await sock.groupMetadata(jid);
      const quienPide = buscarParticipante(meta, remitente);
      if(!quienPide?.admin) return await reply('❌ Solo los admins pueden usar .antilink.');
      if(bajo === '.antilink'){
        const estado = antilink[jid] ? 'ON ✅' : 'OFF ❌ (por defecto)';
        return await reply(`Antilink está en ${estado}\n\nPara prender: .antilink on\nPara apagar: .antilink off`);
      }
      const prender = bajo.includes('on');
      antilink[jid] = prender; guardarConfig();
      return await reply(prender ? '✅ Antilink ACTIVADO.\nSi mandan link de otro grupo, se borra y se saca.' : '❌ Antilink DESACTIVADO.');
    }
    if(bajo === '.autovisto on' || bajo === '.autovisto off' || bajo === '.autovisto'){
      // SOLO lo puede usar el numero vinculado (el dueno). FIX: antes te bloqueaba a ti porque en grupo tu llegas como LID 114512803967206, no como 524891134390.
      // Ahora se acepta cualquiera de los dos: tu numero 524891134390 O tu LID 114512803967206, en participant, participantAlt, remoteJidAlt, remoteJid, o phoneNumber del grupo.
      const LID_DUENO = '114512803967206';
      const cands = [m.key.participant, m.key.participantAlt, m.key.remoteJidAlt, m.key.remoteJid, remitente, sock.user?.id, sock.user?.lid].filter(Boolean);
      const norms = cands.map(x=>norm(x));
      let esDuenoAutovisto = !!m.key.fromMe || !!esMiMismoNumero || norms.includes(NUMERO_PRINCIPAL) || norms.includes(LID_DUENO);
      // En grupo, buscar en metadata: tu participante tiene phoneNumber = 524891134390 aunque tu participant sea LID
      if(!esDuenoAutovisto && esGrupo){
        try{
          const metaA = await sock.groupMetadata(jid);
          const pp = metaA?.participants?.find(x=> x.id === remitente || x.lid === remitente || norm(x.id) === norm(remitente) || norm(x.lid) === norm(remitente) || x.id === m.key.participant || x.lid === m.key.participant);
          if(pp && (norm(pp.phoneNumber || '') === NUMERO_PRINCIPAL || norm(pp.id || '') === LID_DUENO || norm(pp.lid || '') === LID_DUENO)) esDuenoAutovisto = true;
          // Si tu eres el bot del grupo, tu id en metadata tambien es tu LID
          const yo = metaA?.participants?.find(x=> norm(x.phoneNumber || '') === NUMERO_PRINCIPAL || norm(x.lid || '') === LID_DUENO);
          if(yo && (pp?.id === yo?.id || pp?.lid === yo?.lid)) esDuenoAutovisto = true;
        }catch(e){}
      }
      // En privado, el jid mismo puede ser tu LID o tu numero
      if(!esDuenoAutovisto && !esGrupo && (norm(jid) === NUMERO_PRINCIPAL || norm(jid) === LID_DUENO)) esDuenoAutovisto = true;
      console.log('[Termux] .autovisto intento | fromMe='+m.key.fromMe+' | participant='+m.key.participant+' | alt='+(m.key.participantAlt||'')+' | remoteAlt='+(m.key.remoteJidAlt||'')+' | remitente='+remitente+' | esDueno='+esDuenoAutovisto+' | sock.user='+(sock.user?.id||'')+' lid='+(sock.user?.lid||''));
      if(!esDuenoAutovisto) return await reply('*No puedes usar este comando usa otro*☺️');
      if(bajo === '.autovisto'){
        return await reply(autovisto.global ? '*Auto visto activado*✅' : '*Auto visto desactivado*❌');
      }
      const prender = bajo.includes('on');
      autovisto.global = prender;
      for(const k of Object.keys(autovisto)){ if(k !== 'global') delete autovisto[k]; }
      guardarConfig();
      // FIX FOTO: antes contestaba DESPUES de cargar todos los grupos con loadMessages, por eso se trababa y no reaccionaba ni contestaba.
      // Ahora contesta PRIMERO y lo viejo se marca en segundo plano, sin bloquear.
      const respAutovisto = prender ? '*Auto visto activado*✅' : '*Auto visto desactivado*❌';
      if(prender){
        // Al activar: marcar como visto TODOS los chats, viejos + nuevos. En segundo plano para no duplicar ni trabar la respuesta.
        (async()=>{
          try{
            let jidsTodos = [];
            // 1) Todos los grupos
            try{ const grupos = await sock.groupFetchAllParticipating(); for(const g of Object.keys(grupos||{})) if(!jidsTodos.includes(g)) jidsTodos.push(g); }catch(e){}
            // 2) Todos los privados que tenga en store
            try{ if(sock.store?.chats?.all){ for(const c of sock.store.chats.all()){ const cid=c.id||c.jid; if(cid && !jidsTodos.includes(cid)) jidsTodos.push(cid); } } }catch(e){}
            if(!jidsTodos.includes(jid)) jidsTodos.unshift(jid);
            console.log('[Termux] .autovisto: marcando '+jidsTodos.length+' chats como visto...');
            for(const cid of jidsTodos){
              try{
                let ultimos = [];
                try{ ultimos = await sock.loadMessages(cid, 15); }catch(e){}
                if(ultimos && ultimos.length){
                  const keys = ultimos.filter(x=>x?.key && !x.key.fromMe).map(x=>x.key);
                  if(keys.length){
                    try{ await sock.readMessages(keys); }catch(e){}
                    try{ await sock.sendReadReceipt(cid, ultimos[ultimos.length-1].key.participant || cid, [ultimos[ultimos.length-1].key.id], 'read'); }catch(e){}
                    try{ await sock.chatModify({ markRead: true, lastMessages: ultimos.slice(-1).map(x=>({ key: x.key, messageTimestamp: x.messageTimestamp })) }, cid); }catch(e){ try{ await sock.chatModify({ markRead: true }, cid); }catch(_){} }
                  }
                }
              }catch(e){}
              await new Promise(r=>setTimeout(r, 120)); // no saturar
            }
            console.log('[Termux] .autovisto: todos los chats marcados como visto');
          }catch(e){ console.log('[Termux] autovisto todos fallo:', e.message); }
        })();
      }
      return await reply(respAutovisto);
    }
    if(bajo === '.antieliminar on' || bajo === '.antieliminar off' || bajo === '.antieliminar'){
      if(!esGrupo) return await reply('Este comando solo funciona en grupos.');
      const meta = await sock.groupMetadata(jid);
      const quienPide = buscarParticipante(meta, remitente);
      if(!quienPide?.admin) return await reply('❌ Solo los admins pueden usar .antieliminar.');
      if(bajo === '.antieliminar'){
        const estado = antieliminar[jid] ? 'ON ✅' : 'OFF ❌ (por defecto)';
        return await reply(`Antieliminar está en ${estado}\n\nPara prender: .antieliminar on\nPara apagar: .antieliminar off`);
      }
      const prender = bajo.includes('on');
      antieliminar[jid] = prender; guardarConfig();
      return await reply(prender ? '✅ Antieliminar ACTIVADO.\nSi alguien borra un mensaje, lo reenvío.' : '❌ Antieliminar DESACTIVADO.');
    }
    if(esGrupo && antilink[jid]){
      // NO auto responderse: si el mensaje es del propio bot, ignorarlo
      // Si no, cuando el bot manda .link, el antilink ve su propio link y dice "Oye ese es nuestro grupo"
      if(esMiMismoNumero || m.key.fromMe) return;
      if(texto.includes('Aquí está el enlace del grupo')) return;
      const textoLimpio = texto.replace(/^[\.\s]+/, '').trim();
      // FIX FOTO BITCOIN: el spam de la foto viene como groupInviteMessage (tarjeta "MINERAL DE BITCOIN / Invitación al chat en grupo / Unirme al grupo"), no como texto normal.
      // Por eso `texto` no trae el link y el antilink no lo veia. Ahora se junta texto + todo el JSON del mensaje + inviteCode + inviteCaption.
      const inviteMsg = m.message?.groupInviteMessage || m.message?.extendedTextMessage?.contextInfo?.groupInviteMessage || null;
      const inviteCodeFoto = inviteMsg?.inviteCode || '';
      const inviteCaptionFoto = inviteMsg?.inviteCaption || inviteMsg?.inviteName || '';
      // FIX MENU: NO usar JSON.stringify(m.message) aqui. El JSON siempre trae "@s.whatsapp.net" y eso contiene "whatsap", y el regex lo tomaba como link, por eso CUALQUIER .menu sacaba a Josue. Solo texto + invite.
      let textoAntilink = texto + ' ' + inviteCodeFoto + ' ' + inviteCaptionFoto;
      // Quitar ?mode=gi_t y &... del link para que la comparacion con nuestro codigo si jale: K1AG...?mode=gi_t -> K1AG...
      textoAntilink = textoAntilink.replace(/\?mode=[^\s"'\\]+/gi, '').replace(/\?[^\s"'\\]*gi_t[^\s"'\\]*/gi, '');
      // OJO: no importa que tenga el mensaje, solo con que tenga enlace de WhatsApp ya se borra y se saca
      // Antes si era un comando no lo detectaba, ahora solo se salva el .unete DEL CREADOR, todo lo demas con link se saca
      // Detectar si es creador para no sacarlo por su propio .unete
      let metaAnti = null;
      try{ metaAnti = await metadataGrupoRapido(sock, jid); }catch(e){}
      const numAnti = sacarTelefono(remitente, jid, metaAnti, m);
      const esCreadorAnti = esMiMismoNumero || numAnti === NUMERO_PRINCIPAL || norm(m.key.participantAlt || '') === NUMERO_PRINCIPAL;
      const esUneteCreador = esCreadorAnti && /^\.?\s*\.unete\b/i.test(textoLimpio) || esCreadorAnti && textoLimpio.startsWith('.unete');
      const esComandoReal = esUneteCreador || (/^\.[a-z0-9]+/i.test(textoLimpio) && !/https?:\/\/|chat\.whatsapp\.com|wa\.me\//i.test(textoLimpio));
      // Si es comando del bot (.menu, .play, .code, .unete, etc.) y no trae link, NO es antilink, salir sin sacar
      if(esComandoReal) return;
      const tieneURL = /https?:\/\/[^\s]+|www\.[^\s]+/i.test(textoAntilink);
      // FIX "solo dijo WhatsApp y lo saco": antes /whatsap|whats|chat/ matcheaba la PALABRA WhatsApp aunque no habia link. Ahora SOLO cuenta si hay URL REAL de otro grupo o tarjeta invite REAL. Decir "WhatsApp", "chat", "wpp" solo NO saca.
      const esURLGrupoOtro = /chat\.whatsapp\.com\/[A-Za-z0-9]+|whatsapp\.com\/channel\/|wa\.me\/[0-9]+|discord\.gg\/|discord\.com\/invite\/|t\.me\/[A-Za-z0-9_]+|telegram\.me\//i.test(textoAntilink);
      const esInviteOtroGrupo = !!inviteCodeFoto; // tarjeta real groupInviteMessage, no texto
      const tieneLink = (!esComandoReal) && (esInviteOtroGrupo || (tieneURL && esURLGrupoOtro));
      if(tieneLink){
        try{
          const meta = metaAnti || await metadataGrupoRapido(sock, jid);
          const quienManda = buscarParticipante(meta, remitente);
          const esAdmin = quienManda?.admin;
          if(esAdmin){ await reaccionar('🫪'); return; }
          let miCodigo = inviteCache[jid];
          if(!miCodigo){ try{ miCodigo = await sock.groupInviteCode(jid); inviteCache[jid] = miCodigo; }catch(e){ miCodigo = null; } }
          const esNuestroGrupo = miCodigo && (textoAntilink.includes(miCodigo) || inviteCodeFoto === miCodigo);
          if(esNuestroGrupo){ await reply('Oye ese es nuestro grupo'); return; }
          const miLid = sock.user?.lid || sock.user?.id;
          const miInfo = buscarParticipante(meta, miLid) || buscarParticipante(meta, sock.user.id);
          if(!miInfo?.admin){ try{ await reply('⚠️ Detecté link de otro grupo pero NO soy admin, no puedo borrarlo ni sacarlo. Hazme admin.'); }catch(e){} return; }
          console.log(`[Termux] Antilink: link de otro grupo (incluye invite tarjeta) de ${remitente}, borro y saco: ${textoAntilink.slice(0,300)} inviteCode=${inviteCodeFoto}`);
          try{ await sock.sendMessage(jid, { delete: m.key }); }catch(e){}
          try{ const objetivoInfo = buscarParticipante(meta, remitente); if(objetivoInfo && !objetivoInfo.admin){ await sock.groupParticipantsUpdate(jid, [objetivoInfo.id], 'remove'); } }catch(e){}
          return;
        }catch(e){}
      }
    }
    // ===== .yts - 7 en 1 solo mensaje, editando: manda el 1ro, luego edita y agrega el 2do... hasta el 7 =====
    if(bajo === '.yts' || bajo.startsWith('.yts ')){
      const restoNum = texto.slice(4).trim();
      if(/^[1-7]$/.test(restoNum) && ultimoYTS[jid]?.length){
        const elegido = ultimoYTS[jid][parseInt(restoNum)-1];
        if(elegido){
          await reaccionar('⌛');
          const resY = await descargarVideo(elegido.link);
          if(!resY.ok){ await reaccionar('❌'); return await reply('Lo siento😭 no encontré tu búsqueda, prueba con otro nombre 😅'); }
          try{
            const st = fs.statSync(resY.archivo);
            if(st.size > 60*1024*1024) await sock.sendMessage(jid, { document: fs.readFileSync(resY.archivo), mimetype: 'video/mp4', fileName: elegido.titulo + '.mp4', caption: `@${norm(remitente)}`, mentions: [remitente] }, { quoted: m });
            else await sock.sendMessage(jid, { video: fs.readFileSync(resY.archivo), mimetype: 'video/mp4', fileName: elegido.titulo + '.mp4', caption: `@${norm(remitente)}`, mentions: [remitente] }, { quoted: m });
            await reaccionar('✅'); try{ fs.unlinkSync(resY.archivo); }catch(e){}
          }catch(e){ await reaccionar('❌'); await reply('❌ Lo descargué pero no pude enviarlo.'); }
          return;
        }
      }
      const resto = texto.slice(4).trim();
      if(!resto) return await reply('Escribe que buscar: `.yts peso pluma la bebe`');
      await reaccionar('⌛');
      // .yts: TODO EN 1 SOLO MENSAJE. Primero los 4, despues de 2 segundos edita ese mismo mensaje con los que faltan para 7.
      let enviados = [];
      let msgEnviado = await sock.sendMessage(jid, { text: `*Resultados* 🔍🤖🔎\nBusqueda: ${resto}\n\nBuscando...` }, { quoted: m });
      const armarTexto = ()=>{
        let txtY = `*Resultados* 🔍🤖🔎\nBusqueda: ${resto}\n\n`;
        enviados.forEach((v, idx)=>{ txtY += `${idx+1}. ${v.titulo}\n   ${v.canal} • ${v.vistas} vistas • ${v.dur}\n   ${v.link}\n\n`; });
        if(enviados.length < 7) txtY += `Buscando... (${enviados.length}/7)`;
        else txtY += `Esto son los resultados para descargar ponga\n.ytv + link`;
        return txtY;
      };
      let ultimoEdit = 0;
      const resultados = await buscarYTSStream(resto, async (v, n)=>{
        enviados.push(v);
        // Los primeros 4 DE GOLPE, no uno por uno: no editar hasta tener los 4 juntos
        if(n === 4){
          ultimoEdit = Date.now();
          try{ await sock.sendMessage(jid, { text: armarTexto(), edit: msgEnviado.key }); }catch(e){}
        }
        // Los que faltan (5-7) NO se editan en cuanto llegan, se guardan y se mandan juntos despues
      });
      if(!resultados.length){
        try{ await sock.sendMessage(jid, { text: 'Lo siento😭 no encontré tu búsqueda, prueba con otro nombre 😅', edit: msgEnviado.key }); }catch(e){ await reply('Lo siento😭 no encontré tu búsqueda, prueba con otro nombre 😅'); }
        await reaccionar('❌'); return;
      }
      ultimoYTS[jid] = resultados.slice(0,7);
      // Si faltan los ultimos, esperar 2s desde el 4 y editar el MISMO mensaje con los 7
      if(enviados.length >= 4 && enviados.length < 7){
        // ya estan todos los que llegaron, asegurar final
      }
      // Esperar 2 segundos desde los 4 y editar con el resto DE GOLPE (5-7 juntos)
      if(enviados.length >= 4){
        const espera = 2000 - (Date.now() - ultimoEdit);
        if(espera > 0) await new Promise(r=>setTimeout(r, espera));
      }
      try{ await sock.sendMessage(jid, { text: armarTexto(), edit: msgEnviado.key }); }catch(e){}
      await reaccionar('✅');
      return;
    }
    // ===== .sticker / .s - imagen a sticker, video con audio a sticker con audio (5 seg, cualquier largo) =====
    // FIX: antes mandaba jpg directo como sticker y WhatsApp lo mostraba en blanco / no se veia.
    // Ahora SI convierte a .webp con cwebp / python PIL (Termux no tiene libwebp en ffmpeg).
    // Si solo ponen .s sin imagen -> "Y la imagen 😅"
    if(bajo === '.sticker' || bajo === '.s' || bajo.startsWith('.sticker ') || bajo.startsWith('.s ')){
      await reaccionar('⌛');
      try{
        const ctxSt = m.message.extendedTextMessage?.contextInfo || m.message.imageMessage?.contextInfo || m.message.videoMessage?.contextInfo;
        const quotedRaw = ctxSt?.quotedMessage;
        const esCaption = !!(m.message.imageMessage || m.message.videoMessage) && !m.message.extendedTextMessage;
        let bufSt = null, tipoSt = null;
        const bajarCon = async (msgObj)=>{
          const des = desenvolverAnti(msgObj.message);
          const tipos = [['imageMessage','image'],['videoMessage','video'],['documentMessage','document'],['stickerMessage','sticker']];
          for(const [key, tipoMedia] of tipos){
            const media = des[key];
            if(!media) continue;
            try{
              const stream = await downloadContentFromMessage(media, tipoMedia);
              const chunks = [];
              for await (const c of stream) chunks.push(c);
              const b = Buffer.concat(chunks);
              if(b.length > 0) return { buf: b, tipo: tipoMedia, mimetype: media.mimetype || '' };
            }catch(e){}
            for(const intento of [msgObj, { key: msgObj.key, message: des }]){
              try{
                const res = await sock.downloadMediaMessage(intento, 'buffer');
                if(Buffer.isBuffer(res) && res.length>0) return { buf: res, tipo: tipoMedia, mimetype: media.mimetype || '' };
                if(res && typeof res.pipe === 'function'){ const ch=[]; for await (const c of res) ch.push(c); const b=Buffer.concat(ch); if(b.length>0) return { buf: b, tipo: tipoMedia, mimetype: media.mimetype || '' }; }
              }catch(e){}
            }
          }
          return null;
        };
        if(esCaption){
          const r = await bajarCon(m);
          if(r){ bufSt = r.buf; tipoSt = r.tipo; if(tipoSt==='document'){ tipoSt = (r.mimetype||'').startsWith('video') ? 'video' : 'image'; } }
        } else if(quotedRaw){
          const falso = { key: { remoteJid: jid, id: ctxSt.stanzaId, participant: ctxSt.participant, fromMe: false }, message: quotedRaw };
          const r = await bajarCon(falso);
          if(r){ bufSt = r.buf; tipoSt = r.tipo; if(tipoSt==='document'){ const mt2 = (desenvolverAnti(quotedRaw)?.documentMessage?.mimetype || ''); tipoSt = mt2.startsWith('video') ? 'video' : 'image'; } }
          if(!bufSt){
            const r2 = await bajarCon({ key: falso.key, message: desenvolverAnti(quotedRaw) });
            if(r2){ bufSt = r2.buf; tipoSt = r2.tipo; }
          }
        }
        // Sin imagen -> mensaje que pediste
        if(!bufSt || !bufSt.length){ await reaccionar('❌'); return await reply('Y la imagen 😅'); }
        // Helper: poner nombre "Mexicano-bot ofc 😅" en el EXIF del webp para que salga en la info del sticker
        const ponerExif = async (webpPath)=>{
          try{
            const exifJson = JSON.stringify({ 'sticker-pack-id': 'mexicano.bot', 'sticker-pack-name': 'Mexicano-bot 😅', 'sticker-pack-publisher': 'Mexicano-bot 😅', emojis: ['😅'] });
            const exifTmp = './sticker_exif.bin';
            // Header TIFF + JSON, formato que usa WhatsApp para stickers
            const header = Buffer.from([0x49,0x49,0x2A,0x00,0x08,0x00,0x00,0x00,0x01,0x00,0x41,0x57,0x07,0x00,0x00,0x00,0x00,0x00,0x16,0x00,0x00,0x00]);
            const body = Buffer.from(exifJson, 'utf-8');
            const exif = Buffer.concat([header, body]);
            exif.writeUIntLE(body.length, 14, 4);
            fs.writeFileSync(exifTmp, exif);
            const outExif = './sticker_exif.webp';
            try{ if(fs.existsSync(outExif)) fs.unlinkSync(outExif); }catch(e){}
            await run(`webpmux -set exif "${exifTmp}" -o "${outExif}" "${webpPath}"`, 15000);
            if(fs.existsSync(outExif) && fs.statSync(outExif).size > 100){ fs.copyFileSync(outExif, webpPath); try{ fs.unlinkSync(outExif); }catch(e){} }
            try{ fs.unlinkSync(exifTmp); }catch(e){}
          }catch(e){}
        };
        if(tipoSt === 'sticker'){
          await sock.sendMessage(jid, { sticker: bufSt });
          await reaccionar('✅'); return;
        }
        if(tipoSt === 'image'){
          const _sufSt = Date.now()+'_'+Math.floor(Math.random()*99999);
          const inSt = './sticker_in_'+_sufSt+'.jpg';
          fs.writeFileSync(inSt, bufSt);
          let outSt = './sticker_out_'+_sufSt+'.webp';
          try{ if(fs.existsSync(outSt)) fs.unlinkSync(outSt); }catch(e){}
          let okWebp = false;
          // 1) cwebp - es el que SI jala en Termux para webp (pkg install libwebp)
          await run(`cwebp -q 80 -resize 512 512 "${inSt}" -o "${outSt}"`, 30000);
          if(fs.existsSync(outSt) && fs.statSync(outSt).size > 100) okWebp = true;
          // 2) python PIL - tambien jala en Termux y soporta webp
          if(!okWebp){
            await run(`python3 -c "from PIL import Image; im=Image.open('${inSt}'); im.thumbnail((512,512)); im.save('${outSt}', 'WEBP', quality=80)"`, 30000);
            if(fs.existsSync(outSt) && fs.statSync(outSt).size > 100) okWebp = true;
          }
          // 3) ffmpeg con encoder webp nativo (no libwebp)
          if(!okWebp){
            await run(`ffmpeg -y -i "${inSt}" -vf scale=512:512:force_original_aspect_ratio=decrease -vcodec webp -lossless 0 -quality 80 -an "${outSt}"`, 30000);
            if(fs.existsSync(outSt) && fs.statSync(outSt).size > 100) okWebp = true;
          }
          if(!okWebp){ await reaccionar('❌'); return await reply('❌ No pude convertirlo. En Termux instala: pkg install libwebp -y'); }
          await ponerExif(outSt);
          await sock.sendMessage(jid, { sticker: fs.readFileSync(outSt) });
          await reaccionar('✅');
          try{ fs.unlinkSync(inSt); }catch(e){}
          try{ fs.unlinkSync(outSt); }catch(e){}
          return;
        }
        if(tipoSt === 'video'){
          // FIX: tu snippet tenia "scale=512:512:fps=15" con : entre scale y fps, y ffmpeg lo lee como si fps fuera parametro de scale y falla.
          // Lo correcto es con coma: scale=512:512,fps=15  (fps es otro filtro, no parametro de scale)
          // Y falta -vcodec libwebp, sin eso ffmpeg no sabe que codec usar para .webp y tambien falla.
          const _sufStV = Date.now()+'_'+Math.floor(Math.random()*99999);
          const inSt = './sticker_in_'+_sufStV+'.mp4';
          const outWebp = './sticker_out_'+_sufStV+'.webp';
          fs.writeFileSync(inSt, bufSt);
          try{ if(fs.existsSync(outWebp)) fs.unlinkSync(outWebp); }catch(e){}
          let ok = false, ultimoErr = '';
          // Intento 1 - Corregido: coma, con libwebp
          try{
            console.log('[Termux] .s video intento 1: scale con coma + libwebp...');
            const r1 = await run(`ffmpeg -y -i "${inSt}" -t 7 -vf scale=512:512,fps=15 -vcodec libwebp -quality 50 "${outWebp}"`, 40000);
            if(fs.existsSync(outWebp) && fs.statSync(outWebp).size > 1000) ok = true;
            else { ultimoErr = (r1.stderr ? String(r1.stderr).slice(-400) : String(r1.err||'').slice(0,200)); console.log('[Termux] intento 1 fallo:', ultimoErr.slice(0,200)); }
          }catch(e){ ultimoErr = e.message; console.log('[Termux] intento 1 excepcion:', ultimoErr); }
          // Intento 2 - Sin vf con coma, solo scale, por si fps rompe
          if(!ok){
            try{
              console.log('[Termux] .s video intento 2: solo scale + libwebp...');
              const r2 = await run(`ffmpeg -y -i "${inSt}" -t 7 -vf scale=512:512 -vcodec libwebp -quality 50 "${outWebp}"`, 40000);
              if(fs.existsSync(outWebp) && fs.statSync(outWebp).size > 1000) ok = true;
              else { ultimoErr = (r2.stderr ? String(r2.stderr).slice(-400) : ''); console.log('[Termux] intento 2 fallo:', ultimoErr.slice(0,200)); }
            }catch(e){ ultimoErr = e.message; }
          }
          // Intento 3 - Frames PNG + PIL, el que nunca falla por codec de salida
          if(!ok){
            try{
              console.log('[Termux] .s video intento 3: frames + PIL...');
              await run(`ffmpeg -y -i "${inSt}" -t 7 -vf scale=512:512,fps=10 -q:v 3 ./frame_st_%03d.png`, 30000);
              const pyCode = `from PIL import Image; import glob; files=sorted(glob.glob('./frame_st_*.png')); print(len(files)); imgs=[Image.open(f).convert('RGBA') for f in files[:70]]; imgs[0].save('./sticker_out.webp','WEBP',save_all=True,append_images=imgs[1:],duration=100,loop=0,quality=50,method=4)`;
              await run(`python3 -c "${pyCode}"`, 30000);
              try{ const fs2 = fs.readdirSync('.'); for(const f of fs2){ if(f.startsWith('frame_st_')){ try{ fs.unlinkSync(f); }catch(e){} } } }catch(e){}
              if(fs.existsSync(outWebp) && fs.statSync(outWebp).size > 1000) ok = true;
              else ultimoErr = 'PIL no creo webp';
            }catch(e){ ultimoErr = e.message; }
          }
          if(!ok){
            console.log('[Termux] .s video todos los intentos fallaron:', ultimoErr.slice(0,400));
            await reaccionar('❌'); await reply('❌ No pude convertirlo, we. Error: ' + ultimoErr.slice(0,200));
            try{ fs.unlinkSync(inSt); }catch(e){}
            return;
          }
          try{ await ponerExif(outWebp); }catch(e){}
          await sock.sendMessage(jid, { sticker: fs.readFileSync(outWebp) });
          console.log('[Termux] sticker WebP ENVIADO OK');
          await reaccionar('✅');
          try{ fs.unlinkSync(inSt); }catch(e){}
          try{ if(fs.existsSync(outWebp)) fs.unlinkSync(outWebp); }catch(e){}
          return;
        }
        await reaccionar('❌'); await reply('Y la imagen 😅');
      }catch(e){ console.log('[Termux] .sticker error:', e.message); await reaccionar('❌'); await reply('Y la imagen 😅'); }
      return;
    }
    // ===== .ytv - descargar video de YouTube con link =====
    if(bajo === '.ytv' || bajo.startsWith('.ytv ')){
      const matchYTV = texto.match(/https?:\/\/[^\s]+/);
      if(!matchYTV) return await reply('Manda el link asi:\n.ytv https://www.youtube.com/watch?v=XXXX');
      const linkYTV = matchYTV[0];
      if(!linkYTV.includes('youtube.com') && !linkYTV.includes('youtu.be')) return await reply('Ese no es link de YouTube.\nManda asi:\n.ytv https://www.youtube.com/watch?v=XXXX');
      await reaccionar('⌛');
      const resYTV = await descargarVideoPorLink(linkYTV);
      if(!resYTV.ok){ await reaccionar('❌'); return await reply('Lo siento😭 no encontré tu búsqueda, prueba con otro nombre 😅'); }
      try{
        const stYTV = fs.statSync(resYTV.archivo);
        if(stYTV.size > 60*1024*1024) await sock.sendMessage(jid, { document: fs.readFileSync(resYTV.archivo), mimetype: 'video/mp4', fileName: 'video.mp4', caption: `@${norm(remitente)}`, mentions: [remitente] }, { quoted: m });
        else await sock.sendMessage(jid, { video: fs.readFileSync(resYTV.archivo), mimetype: 'video/mp4', fileName: 'video.mp4', caption: `@${norm(remitente)}`, mentions: [remitente] }, { quoted: m });
        await reaccionar('✅'); try{ fs.unlinkSync(resYTV.archivo); }catch(e){}
      }catch(e){ await reaccionar('❌'); await reply('❌ Lo descargué pero no pude enviarlo.'); }
      return;
    }
    if(bajo.startsWith('.play2 ')){
      const query = texto.slice(7).trim();
      if(!query) return await reply('Escribe el video: `.play2 peso pluma la bebe`');
      await reaccionar('⌛');
      const res = await descargarVideo(query);
      if(!res.ok){
        await reaccionar('❌');
        if(res.falta) return await reply('❌ Falta instalar yt-dlp / ffmpeg.\n\nEn Termux escribe:\n`pkg install yt-dlp -y`\n`pkg install ffmpeg -y`');
        return await reply('Lo siento😭 no encontré tu búsqueda, prueba con otro nombre 😅');
      }
      try{
        const archivo = res.archivo;
        const stat = fs.statSync(archivo);
        // Sin limite de 60MB: si pesa mas, WhatsApp no lo deja como video, se manda como documento (ahi deja hasta 2GB)
        if(stat.size > 60*1024*1024){
          await sock.sendMessage(jid, { document: fs.readFileSync(archivo), mimetype: 'video/mp4', fileName: query + '.mp4' }, { quoted: m });
        } else {
          // @ que SI se ve para el que lo pidio
          await sock.sendMessage(jid, { video: fs.readFileSync(archivo), mimetype: 'video/mp4', fileName: query + '.mp4' }, { quoted: m });
        }
        await reaccionar('✅');
        try{ if(!String(archivo||'').includes('cache_play')) fs.unlinkSync(archivo); }catch(e){}
      }catch(e){ await reaccionar('❌'); await reply('❌ Lo descargué pero no pude enviarlo.'); }
      return;
    }
    if(bajo === '.play2'){ return await reply('Escribe el video: `.play2 peso pluma la bebe`'); }
    if(bajo.startsWith('.play ')){
      const query = texto.slice(6).trim();
      if(!query) return await reply('Escribe la canción: `.play peso pluma la bebe`');
      await reaccionar('⌛');
      const res = await descargarMusica(query);
      if(!res.ok){
        await reaccionar('❌');
        if(res.falta) return await reply('❌ Falta instalar yt-dlp.\n\nEn Termux escribe:\n`pkg install yt-dlp -y`\n`pkg install ffmpeg -y`');
        return await reply('Lo siento😭 no encontré tu búsqueda, prueba con otro nombre 😅\n[' + VERSION_BOT + '] Motivo: ' + (res.motivo||'YouTube/Saavn bloqueados, corre .diag'));
      }
      try{
        const buf = fs.readFileSync(res.archivo);
        await sock.sendMessage(jid, { audio: buf, mimetype: res.mimetype, fileName: query + (res.mimetype==='audio/mp4' ? '.m4a' : res.mimetype==='audio/ogg' ? '.ogg' : '.mp3'), ptt: false, contextInfo: { mentionedJid: [remitente] } }, { quoted: m });
        await reaccionar('✅');
        try{ if(!String(res.archivo||'').includes('cache_play')) fs.unlinkSync(res.archivo); }catch(e){}
      }catch(e){ await reaccionar('❌'); await reply('❌ La descargué pero no pude enviarla.'); }
      return;
    }
    if(bajo === '.play'){ return await reply('Escribe la canción: `.play peso pluma la bebe`'); }
    // ===== .fb - descargar video de Facebook =====
    if(bajo === '.fb' || bajo.startsWith('.fb ')){
      const matchFB = texto.match(/https?:\/\/[^\s]+/);
      if(!matchFB){
        return await reply('Manda el link así:\n.fb https://www.facebook.com/watch/?v=1234');
      }
      const linkFB = matchFB[0];
      if(!linkFB.includes('facebook.com') && !linkFB.includes('fb.watch') && !linkFB.includes('fb.gg')){
        return await reply('Ese no es link de Facebook.\nManda así:\n.fb https://www.facebook.com/watch/?v=1234');
      }
      await reaccionar('⌛');
      const resFB = await descargarFacebook(linkFB);
      if(!resFB.ok){
        await reaccionar('❌');
        return await reply('Lo siento😭 no encontré tu búsqueda, prueba con otro nombre 😅');
      }
      try{
        const archivoFB = resFB.archivo;
        const statFB = fs.statSync(archivoFB);
        // Sin limite 60MB: si pesa mas, como documento (WhatsApp deja hasta 2GB ahi)
        if(statFB.size > 60*1024*1024){
          await sock.sendMessage(jid, { document: fs.readFileSync(archivoFB), mimetype: 'video/mp4', fileName: 'facebook.mp4', caption: `@${norm(remitente)}`, mentions: [remitente] }, { quoted: m });
          await reaccionar('✅'); try{ fs.unlinkSync(archivoFB); }catch(e){} return;
        }
        await sock.sendMessage(jid, { video: fs.readFileSync(archivoFB), mimetype: 'video/mp4', caption: `@${norm(remitente)}`, mentions: [remitente] }, { quoted: m });
        await reaccionar('✅');
        try{ fs.unlinkSync(archivoFB); }catch(e){}
      }catch(e){ await reaccionar('❌'); await reply('❌ Lo descargué pero no pude enviarlo.'); }
      return;
    }
    // ===== .mediafire - descargar archivo de Mediafire, limite 250 MB =====
    if(bajo === '.mediafire' || bajo.startsWith('.mediafire ')){
      const matchMF = texto.match(/https?:\/\/[^\s]+/);
      if(!matchMF){
        return await reply('Manda el link así:\n.mediafire https://www.mediafire.com/file/xxx/archivo.zip');
      }
      const linkMF = matchMF[0];
      if(!linkMF.includes('mediafire.com')){
        return await reply('Ese no es link de Mediafire.\nManda así:\n.mediafire https://www.mediafire.com/file/xxx/archivo.zip');
      }
      await reaccionar('⌛');
      const resMF = await descargarMediafire(linkMF);
      if(!resMF.ok){
        await reaccionar('❌');
        return await reply('No puede descargar el archivo 😭');
      }
      if(resMF.pesoBytes > 250*1024*1024){
        await reaccionar('❌');
        try{ fs.unlinkSync(resMF.archivo); }catch(e){}
        return await reply('❌ El archivo pesa más de 250 MB y no puedo mandarlo.\n\nNombre: ' + resMF.nombre + '\nPeso: ' + resMF.pesoMB + ' MB');
      }
      try{
        const captionMF = `Nombre: ${resMF.nombre}\nPeso: ${resMF.pesoMB} MB\nPedido: @${norm(remitente)}`;
        await sock.sendMessage(jid, { document: fs.readFileSync(resMF.archivo), mimetype: 'application/octet-stream', fileName: resMF.nombre, caption: captionMF, mentions: [remitente] }, { quoted: m });
        await reaccionar('✅');
        try{ fs.unlinkSync(resMF.archivo); }catch(e){}
      }catch(e){ await reaccionar('❌'); await reply('❌ Lo descargué pero no pude enviarlo.'); }
      return;
    }
    // ===== .ytmp4doc - video YouTube como documento, sin limite de peso =====
    if(bajo === '.ytmp4doc' || bajo.startsWith('.ytmp4doc ')){
      const matchYT = texto.match(/https?:\/\/[^\s]+/);
      if(!matchYT){
        return await reply('Manda el link así:\n.ytmp4doc https://youtube.com/watch?v=XXXX');
      }
      const linkYT = matchYT[0];
      if(!linkYT.includes('youtube.com') && !linkYT.includes('youtu.be')){
        return await reply('Ese no es link de YouTube.\nManda así:\n.ytmp4doc https://youtube.com/watch?v=XXXX');
      }
      console.log(`[Termux] .ytmp4doc descargando YouTube como documento: ${linkYT}`);
      await reply(`📄 Descargando tu video de YouTube como documento...\nSin importar el peso, espera, puede tardar.`);
      const resYT = await descargarYTDoc(linkYT);
      if(!resYT.ok){
        if(resYT.falta) return await reply('❌ Falta instalar yt-dlp / ffmpeg.\n\nEn Termux escribe:\n`pkg install yt-dlp -y`\n`pkg install ffmpeg -y`');
        console.log('[Termux] Error ytmp4doc:', resYT.err);
        return await reply('❌ No pude descargar ese video de YouTube. Revisa que el link sirva y que no sea privado.');
      }
      try{
        const archivoYT = resYT.archivo;
        const statYT = fs.statSync(archivoYT);
        console.log(`[Termux] YT doc descargado ${(statYT.size/1024/1024).toFixed(1)} MB - se manda como documento`);
        // Como documento, SIN limite de 60 MB. FIX OOM: usar {url: archivo} en vez de readFileSync, porque readFileSync carga 200-300 MB (video 30 min) en RAM y el cel se muere y nunca lo manda.
        await sock.sendMessage(jid, { document: { url: archivoYT }, mimetype: 'video/mp4', fileName: 'video.mp4', caption: `@${norm(remitente)}`, mentions: [remitente] }, { quoted: m });
        try{ fs.unlinkSync(archivoYT); }catch(e){}
      }catch(e){ console.log('[Termux] Error enviando doc:', e.message); await reply('❌ Lo descargué pero no pude enviarlo como documento. Prueba otra vez.'); }
      return;
    }
    // ===== .tt - descargar video de TikTok =====
    if(bajo === '.tt' || bajo.startsWith('.tt ')){
      const matchTT = texto.match(/https?:\/\/[^\s]+/);
      if(!matchTT){
        return await reply('Manda el link así:\n.tt https://www.tiktok.com/@usuario/video/1234 😆📱');
      }
      const linkTT = matchTT[0];
      if(!linkTT.includes('tiktok.com') && !linkTT.includes('vm.tiktok') && !linkTT.includes('vt.tiktok')){
        return await reply('Ese no es link de TikTok 😆📱\nManda así:\n.tt https://www.tiktok.com/@usuario/video/1234');
      }
      console.log(`[Termux] .tt descargando TikTok: ${linkTT}`);
      await reply(`📱 Descargando tu video de TikTok...\nEspera un momento.`);
      const resTT = await descargarTikTok(linkTT);
      if(!resTT.ok){
        if(resTT.falta) return await reply('❌ Falta instalar yt-dlp / ffmpeg.\n\nEn Termux escribe:\n`pkg install yt-dlp -y`\n`pkg install ffmpeg -y`');
        console.log('[Termux] Error TikTok:', resTT.err);
        return await reply('❌ No pude descargar ese TikTok. Puede ser que sea privado, que lo hayan borrado, o que TikTok no me dejó. Prueba con otro link.');
      }
      try{
        const archivoTT = resTT.archivo;
        const statTT = fs.statSync(archivoTT);
        console.log(`[Termux] TikTok descargado ${(statTT.size/1024/1024).toFixed(1)} MB`);
        if(statTT.size > 60*1024*1024){ await reply('❌ El TikTok pesa más de 60 MB y WhatsApp no me deja mandarlo.'); try{ fs.unlinkSync(archivoTT); }catch(e){} return; }
        if(resTT.tipo === 'image'){ await sock.sendMessage(jid, { image: fs.readFileSync(archivoTT), caption: `@${norm(remitente)}`, mentions: [remitente] }, { quoted: m }); } else { await sock.sendMessage(jid, { video: fs.readFileSync(archivoTT), mimetype: 'video/mp4', fileName: 'tiktok.mp4', caption: `@${norm(remitente)}`, mentions: [remitente] }, { quoted: m }); }
        try{ fs.unlinkSync(archivoTT); }catch(e){}
      }catch(e){ await reply('❌ Lo descargué pero no pude enviarlo. Prueba otra vez.'); }
      return;
    }
    if(bajo === '.bienvenida on' || bajo === '.bienvenida off' || bajo === '.on bienvenida' || bajo === '.off bienvenida' || bajo === '.bienvenida'){
      if(!esGrupo) return await reply('Este comando solo funciona en grupos.');
      const meta = await sock.groupMetadata(jid);
      const quienPide = buscarParticipante(meta, remitente);
      if(!quienPide?.admin) return await reply('❌ Solo los admins pueden usar .bienvenida.');
      if(bajo === '.bienvenida'){
        const estado = bienvenida[jid] ? 'ON ✅' : 'OFF ❌ (por defecto)';
        return await reply(`Bienvenida está en ${estado}\n\nPara prender: .bienvenida on\nPara apagar: .bienvenida off`);
      }
      const prender = bajo.includes('on');
      bienvenida[jid] = prender; guardarConfig();
      return await reply(prender ? '✅ Bienvenida ACTIVADA.' : '❌ Bienvenida DESACTIVADA.');
    }
    if(bajo === '.sacar' || bajo.startsWith('.sacar ')){
      if(!esGrupo) return await reply('Este comando solo funciona en grupos.');
      const meta = await sock.groupMetadata(jid);
      const miLid = sock.user?.lid || sock.user?.id;
      const miInfo = buscarParticipante(meta, miLid) || buscarParticipante(meta, sock.user.id);
      const soyAdmin = miInfo?.admin;
      if(!soyAdmin) return await reply('❌ Necesito ser admin del grupo para sacar.');
      const quienPide = buscarParticipante(meta, remitente);
      if(!quienPide?.admin) return await reply('❌ Solo los admins pueden usar .sacar.');
      const ctx = m.message.extendedTextMessage?.contextInfo;
      let idCrudo = null; let como = '';
      if(ctx?.participant){ idCrudo = ctx.participant; como = 'por responder a su mensaje'; }
      else {
        const mencionados = ctx?.mentionedJid || [];
        if(mencionados.length){ idCrudo = mencionados[0]; como = 'por @'; }
      }
      if(!idCrudo){ return await reply(`*Seleccióna a la persona con @uriel*`); }
      const objetivoInfo = buscarParticipante(meta, idCrudo);
      if(!objetivoInfo){ return await reply('❌ No encontré a esa persona en el grupo.'); }
      const objetivoId = objetivoInfo.id;
      if(norm(objetivoId) === norm(miLid) || norm(objetivoId) === norm(sock.user.id)) return await reply('❌ No me puedo sacar a mi mismo.');
      if(norm(objetivoId) === norm(remitente)) return await reply('❌ No te puedes sacar a ti mismo.');
      if(objetivoInfo.admin) return await reply('❌ No puedo sacar a otro admin.');
      try{
        const res = await sock.groupParticipantsUpdate(jid, [objetivoId], 'remove');
        await reply(`✅ Sacado ${como}.`);
      }catch(e){ await reply('❌ No pude sacarlo. Revisa en Termux el error.'); }
      return;
    }
    // ===== .unete - SOLO CREADOR =====
    if(bajo === '.unete' || bajo.startsWith('.unete ')){
      // .unete PRINCIPAL: solo TU como creador puedes usarlo, para que YO me una al grupo que me digas.
      let metaU = null;
      if(esGrupo){ try{ metaU = await sock.groupMetadata(jid); }catch(e){ metaU = null; } }
      const esCreador = esMiMismoNumero || esCreadorUnete(remitente, jid, metaU, m, sock, false);      if(!esCreador){
        return await sock.sendMessage(jid, { text: `Este comando solo lo puede usar mi creador @${NUMERO_PRINCIPAL}`, mentions: [NUMERO_PRINCIPAL + '@s.whatsapp.net'] }, { quoted: m });
      }
      // Si es creador, sacar link del mensaje
      const matchLink = texto.match(/chat\.whatsapp\.com\/([A-Za-z0-9_-]+)/);
      if(!matchLink){
        return await reply('Manda el link así:\n.unete https://chat.whatsapp.com/XXXX');
      }
      let codigoInvite = matchLink[1].split(/[?&\/]/)[0];
      try{
        const idGrupo = await sock.groupAcceptInvite(codigoInvite);
        console.log(`[Termux] Creador me metio al grupo ${idGrupo}`);
        return await reply(`✅ Ya me uní al grupo.`);
      }catch(e){
        console.log('[Termux] Error .unete:', e.message);
        return await reply('❌ No pude unirme. Revisa que el link sirva y que no esté lleno el grupo.');
      }
    }
    if(bajo === '.ping') return await reply('🏓 ¡Pong! Mexicano-Bot en línea 🇲🇽✅');
  });
  return sock;
}
async function pedirCodigo(){
  const numero = '524891134390';
  if(isReady){ console.log('Ya estas vinculado.'); return; }
  if(sesionMuerta){ console.log('Espera, borrando sesion muerta...'); return; }
  if(codigoActual && Date.now() < codigoExpira){ console.log('\nUSA ESTE MISMO CODIGO: ' + codigoActual); return; }
  try{
    console.log('Pidiendo UN codigo para +'+numero+' ... espera 2 seg.');
    if(!sock){ await crearSock(); await new Promise(r=>setTimeout(r, 2000)); }
    await new Promise(r=>setTimeout(r, 2000));
    const code = await sock.requestPairingCode(numero);
    codigoActual = code; codigoExpira = Date.now() + 60000;
    try{ fs.writeFileSync('/sdcard/Download/codigo-mexicano.txt', 'Tu codigo es: ' + code + '\n'); }catch(e){}
    console.log('\nTU CODIGO ES: ' + code + '\n');
  }catch(e){ console.log('Error:', e.message); try{ await crearSock(); }catch(_){} }
}
async function main(){
  await crearSock();
  // Esperar a que el principal conecte y luego restaurar sub-bots guardados
  setTimeout(()=>{ restaurarSerbots(); }, 5000);
  console.log('\n🇲🇽 Mexicano-Bot V39 - .code codigo aparte solo');
  console.log('Escribe: .code si aun no estas vinculado.');
  const readline = require('readline');
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, prompt: 'Mexicano-Bot> ' });
  rl.prompt();
  rl.on('line', async (line)=>{
    const txt = line.trim().toLowerCase();
    if(txt.startsWith('.code') || txt.startsWith('.codigo') || txt === 'code'){ await pedirCodigo(); }
    else if(txt){ console.log('Solo escribe: .code'); }
    rl.prompt();
  });
}
main();