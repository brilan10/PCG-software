#!/usr/bin/env node
/**
 * editar-cliente.mjs — Motor local de edición de Reels con videos/fotos reales de clientes (100% gratis)
 *
 * Uso:
 *   node motor/editar-cliente.mjs --url "https://pcginformatica.cl/backend/api/clips_clientes.php?action=manifest&slug=...&t=..." [--subir]
 *   node motor/editar-cliente.mjs --carpeta "clientes/tienda-perritos/brutos" --nombre "Mascotas Copiapó" --promo "Saco 15 kg $24.990" --whatsapp "+56 9 1234 5678"
 *
 * Opciones:
 *   --url <manifest_url>       Descarga clips + logo desde el buzón de pcginformatica.cl
 *   --carpeta <ruta>           Usa clips/fotos locales
 *   --nombre <texto>           Nombre del negocio cliente
 *   --promo <texto>            Oferta o gancho principal
 *   --whatsapp <texto>         WhatsApp del cliente
 *   --direccion <texto>        Dirección / ciudad
 *   --guion <texto>            Guión de locución en off (si se omite, se arma automático)
 *   --voz <nombre>             Voz Edge Neural gratis (default: es-CL-LorenzoNeural | es-CL-CatalinaNeural)
 *   --audio <voz_off|original> Modo de audio (default: voz_off)
 *   --duracion-clip <seg>      Duración máxima por toma (default: 3.2)
 *   --subir                    Sube reel-final.mp4, flyer.jpg y descripciones.md de vuelta al buzón
 */

import fs from 'node:fs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import { MsEdgeTTS, OUTPUT_FORMAT } from 'msedge-tts'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const ROOT = path.resolve(__dirname, '..')

function parseArgs(argv) {
  const opts = {}
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a.startsWith('--')) {
      const k = a.slice(2)
      const next = argv[i + 1]
      if (!next || next.startsWith('--')) {
        opts[k] = true
      } else {
        opts[k] = next
        i++
      }
    }
  }
  return opts
}

function slugify(text) {
  return String(text || 'cliente')
    .toLowerCase()
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '') || 'cliente'
}

function runFfmpeg(args) {
  execFileSync('ffmpeg', ['-y', '-hide_banner', '-loglevel', 'error', ...args], { stdio: 'inherit' })
}

function probeDuration(filePath) {
  try {
    const out = execFileSync('ffprobe', [
      '-v', 'error', '-show_entries', 'format=duration',
      '-of', 'default=noprint_wrappers=1:nokey=1', filePath,
    ], { encoding: 'utf8' }).trim()
    return Math.max(0.5, parseFloat(out) || 3.0)
  } catch {
    return 3.0
  }
}

async function downloadFile(url, dest) {
  const r = await fetch(url)
  if (!r.ok) throw new Error(`Error descargando ${url}: HTTP ${r.status}`)
  const buf = Buffer.from(await r.arrayBuffer())
  fs.writeFileSync(dest, buf)
}

async function synthVoiceWithWords(text, voiceName, mp3Path) {
  const tts = new MsEdgeTTS()
  await tts.setMetadata(voiceName, OUTPUT_FORMAT.AUDIO_24KHZ_48KBITRATE_MONO_MP3, { wordBoundaryEnabled: true })
  const { audioStream, metadataStream } = tts.toStream(text, { rate: '+6%' })
  const words = []
  if (metadataStream) {
    metadataStream.on('data', (chunk) => {
      try {
        const j = JSON.parse(chunk.toString())
        for (const item of j.Metadata || []) {
          if (item.Type === 'WordBoundary' && item.Data?.text?.Text) {
            const start = (item.Data.Offset || 0) / 1e7
            const end = start + (item.Data.Duration || 0) / 1e7
            words.push({ text: String(item.Data.text.Text), start, end })
          }
        }
      } catch {}
    })
  }
  await new Promise((resolve, reject) => {
    const out = fs.createWriteStream(mp3Path)
    audioStream.on('data', (c) => out.write(c))
    audioStream.on('end', () => { out.end(); resolve() })
    audioStream.on('error', reject)
  })
  try { tts.close() } catch {}
  return words
}

function toAssTime(sec) {
  const s = Math.max(0, sec)
  const h = Math.floor(s / 3600)
  const m = Math.floor((s % 3600) / 60)
  const rem = s % 60
  const ss = Math.floor(rem)
  const cs = Math.floor((rem - ss) * 100)
  return `${h}:${String(m).padStart(2, '0')}:${String(ss).padStart(2, '0')}.${String(cs).padStart(2, '0')}`
}

function escAss(t) {
  return String(t || '').replace(/\\/g, '\\\\').replace(/\{/g, '\\{').replace(/\}/g, '\\}').replace(/\r?\n/g, '\\N')
}

function buildViralAss(words, meta, totalDur, assPath) {
  const lines = [
    '[Script Info]',
    'ScriptType: v4.00+',
    'PlayResX: 1080',
    'PlayResY: 1920',
    'ScaledBorderAndShadow: yes',
    '',
    '[V4+ Styles]',
    'Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding',
    'Style: Viral,DejaVu Sans,74,&H00FFFFFF,&H0000FFFF,&H0012081A,&H80000000,-1,0,0,0,100,100,0,0,1,7,3,2,70,70,340,1',
    'Style: Banner,DejaVu Sans,44,&H00FFFFFF,&H00FFFFFF,&H00A855F7,&HC012081A,-1,0,0,0,100,100,1,0,3,12,0,8,60,60,110,1',
    'Style: Footer,DejaVu Sans,36,&H00E2E8F0,&H00FFFFFF,&H00000000,&HB00F172A,-1,0,0,0,100,100,0,0,3,10,0,2,60,60,150,1',
    '',
    '[Events]',
    'Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text',
  ]

  // Cintillo superior con nombre / promo
  const topLabel = meta.promo ? `${meta.nombre.toUpperCase()} · ${meta.promo}` : meta.nombre.toUpperCase()
  lines.push(`Dialogue: 1,${toAssTime(0.2)},${toAssTime(Math.max(2, totalDur - 0.3))},Banner,,0,0,0,,${escAss(topLabel)}`)

  // Cintillo inferior con WhatsApp / dirección
  const footParts = [meta.whatsapp ? `WhatsApp: ${meta.whatsapp}` : '', meta.direccion || ''].filter(Boolean)
  if (footParts.length) {
    lines.push(`Dialogue: 1,${toAssTime(0.2)},${toAssTime(totalDur)},Footer,,0,0,0,,${escAss(footParts.join('  ·  '))}`)
  }

  // Subtítulos dinámicos tipo CapCut (grupos de 3 palabras con resaltado amarillo)
  const chunkSize = 3
  for (let i = 0; i < words.length; i += chunkSize) {
    const chunk = words.slice(i, i + chunkSize)
    if (!chunk.length) continue
    const start = chunk[0].start
    const end = Math.max(chunk[chunk.length - 1].end + 0.08, start + 0.35)
    const text = chunk
      .map((w, idx) => (idx === chunk.length - 1 ? `{\\c&H0038F8FF&}${escAss(w.text.toUpperCase())}{\\c&H00FFFFFF&}` : escAss(w.text.toUpperCase())))
      .join(' ')
    lines.push(`Dialogue: 2,${toAssTime(start)},${toAssTime(end)},Viral,,0,0,0,,${text}`)
  }

  fs.writeFileSync(assPath, lines.join('\n'), 'utf8')
}

async function uploadDeliverable(uploadApiUrl, slug, token, filePath) {
  const fd = new FormData()
  fd.append('action', 'upload')
  fd.append('slug', slug)
  fd.append('t', token)
  fd.append('tipo', 'entrega')
  const buf = fs.readFileSync(filePath)
  const blob = new Blob([buf])
  fd.append('archivos[]', blob, path.basename(filePath))
  const r = await fetch(uploadApiUrl, { method: 'POST', body: fd })
  const j = await r.json()
  if (!j.ok) throw new Error(j.error || `Error subiendo ${path.basename(filePath)}`)
  return j
}

async function main() {
  const opts = parseArgs(process.argv.slice(2))
  if (!opts.url && !opts.carpeta) {
    console.log('Uso:\n  node motor/editar-cliente.mjs --url "<manifest_url>" [--subir]\n  node motor/editar-cliente.mjs --carpeta "clientes/mi-cliente/brutos" --nombre "Mi Negocio"')
    process.exit(1)
  }

  let manifest = null
  let brutosDir = ''
  let workDir = ''
  let meta = {
    slug: slugify(opts.nombre || 'cliente'),
    nombre: opts.nombre || 'Tu Negocio',
    rubro: opts.rubro || '',
    whatsapp: opts.whatsapp || '',
    promo: opts.promo || '',
    direccion: opts.direccion || 'Copiapó',
  }

  // 1. Obtener clips desde URL (servidor) o carpeta local
  if (opts.url) {
    console.log('[1/5] Descargando manifest desde servidor...')
    const r = await fetch(opts.url)
    manifest = await r.json()
    if (!manifest.ok) throw new Error(manifest.error || 'No se pudo leer el manifest')
    meta = {
      slug: manifest.cliente.slug,
      nombre: opts.nombre || manifest.cliente.nombre,
      rubro: opts.rubro || manifest.cliente.rubro || '',
      whatsapp: opts.whatsapp || manifest.cliente.whatsapp || '',
      promo: opts.promo || manifest.cliente.promo || '',
      direccion: opts.direccion || manifest.cliente.direccion || '',
    }
    workDir = path.join(ROOT, 'clientes', meta.slug)
    brutosDir = path.join(workDir, 'brutos')
    fs.mkdirSync(brutosDir, { recursive: true })
    for (const item of manifest.brutos || []) {
      const dest = path.join(brutosDir, item.name)
      console.log(`   ↓ ${item.name}`)
      await downloadFile(item.url, dest)
    }
  } else {
    brutosDir = path.resolve(ROOT, opts.carpeta)
    if (!fs.existsSync(brutosDir)) brutosDir = path.resolve(opts.carpeta)
    if (!fs.existsSync(brutosDir)) throw new Error(`Carpeta no encontrada: ${opts.carpeta}`)
    workDir = path.join(ROOT, 'clientes', meta.slug)
    fs.mkdirSync(workDir, { recursive: true })
  }

  const outDir = path.join(workDir, 'entrega')
  const tmpDir = path.join(workDir, '_tmp')
  fs.rmSync(tmpDir, { recursive: true, force: true })
  fs.mkdirSync(outDir, { recursive: true })
  fs.mkdirSync(tmpDir, { recursive: true })

  // 2. Clasificar archivos de entrada
  const allFiles = fs.readdirSync(brutosDir).filter((f) => !f.startsWith('.')).sort()
  let logoPath = null
  const mediaFiles = []
  for (const f of allFiles) {
    const ext = path.extname(f).toLowerCase()
    const full = path.join(brutosDir, f)
    if (f.toLowerCase().startsWith('logo') && ['.png', '.jpg', '.jpeg', '.webp'].includes(ext)) {
      logoPath = full
    } else if (['.mp4', '.mov', '.webm', '.m4v', '.jpg', '.jpeg', '.png', '.webp'].includes(ext)) {
      mediaFiles.push({ name: f, full, ext, isVideo: ['.mp4', '.mov', '.webm', '.m4v'].includes(ext) })
    }
  }
  if (!mediaFiles.length) throw new Error(`No hay videos ni fotos en ${brutosDir}`)
  console.log(`[2/5] Encontrados ${mediaFiles.length} clip(s)/foto(s)${logoPath ? ' + logo' : ''}.`)

  // 3. Voz en off gratis (Edge Neural TTS Chile) + tiempos palabra por palabra
  const audioMode = String(opts.audio || 'voz_off').toLowerCase()
  const voiceName = String(opts.voz || 'es-CL-LorenzoNeural')
  const defaultScript = [
    `¿Buscas lo mejor en ${meta.rubro || meta.nombre}?`,
    meta.promo ? `Mira esta oportunidad en ${meta.nombre}: ${meta.promo}.` : `Ven a conocer todo lo que tenemos en ${meta.nombre}.`,
    meta.direccion ? `Estamos en ${meta.direccion}, con atención rápida y cercana.` : 'Atención rápida y cercana todos los días.',
    meta.whatsapp ? `Escríbenos hoy mismo por WhatsApp y asegura el tuyo.` : `Visítanos hoy mismo y aprovecha.`,
  ].join(' ')
  const scriptText = opts['guion-archivo']
    ? fs.readFileSync(opts['guion-archivo'], 'utf8').trim()
    : (opts.guion || defaultScript)

  const vozWav = path.join(tmpDir, 'voz.wav')
  let words = []
  let targetTotalDur = 0

  if (audioMode === 'voz_off') {
    console.log(`[3/5] Generando locución gratis (${voiceName})...`)
    const vozMp3 = path.join(tmpDir, 'voz.mp3')
    words = await synthVoiceWithWords(scriptText, voiceName, vozMp3)
    runFfmpeg(['-i', vozMp3, '-ar', '48000', '-ac', '2', vozWav])
    targetTotalDur = probeDuration(vozWav) + 0.8
  } else {
    console.log('[3/5] Usando audio original de los clips...')
  }

  // 4. Normalizar cada clip/foto a 1080x1920 30fps
  console.log('[4/5] Editando tomas a formato Reel vertical 9:16 (1080x1920)...')
  const clipDurMax = Math.max(1.5, parseFloat(opts['duracion-clip'] || '3.2'))
  const segPaths = []
  let accDur = 0
  let idx = 0

  while (idx < mediaFiles.length || (targetTotalDur > 0 && accDur < targetTotalDur)) {
    const item = mediaFiles[idx % mediaFiles.length]
    const segPath = path.join(tmpDir, `seg_${String(idx).padStart(3, '0')}.mp4`)
    const dur = item.isVideo ? Math.min(clipDurMax, probeDuration(item.full)) : clipDurMax

    if (item.isVideo) {
      const vf = 'scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920,fps=30,eq=contrast=1.06:saturation=1.12,format=yuv420p'
      if (audioMode === 'original') {
        runFfmpeg(['-t', dur.toFixed(2), '-i', item.full, '-vf', vf, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21', '-c:a', 'aac', '-ar', '48000', '-ac', '2', '-b:a', '128k', segPath])
      } else {
        runFfmpeg(['-t', dur.toFixed(2), '-i', item.full, '-an', '-vf', vf, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21', segPath])
      }
    } else {
      // Foto con zoom suave (Ken Burns)
      const frames = Math.max(30, Math.round(dur * 30))
      const vf = `scale=1280:2276:force_original_aspect_ratio=increase,crop=1280:2276,zoompan=z='min(zoom+0.0012,1.12)':x='iw/2-(iw/zoom/2)':y='ih/2-(ih/zoom/2)':d=${frames}:s=1080x1920:fps=30,eq=contrast=1.05:saturation=1.1,format=yuv420p`
      if (audioMode === 'original') {
        runFfmpeg(['-loop', '1', '-t', dur.toFixed(2), '-i', item.full, '-f', 'lavfi', '-t', dur.toFixed(2), '-i', 'anullsrc=r=48000:cl=stereo', '-vf', vf, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21', '-c:a', 'aac', '-shortest', segPath])
      } else {
        runFfmpeg(['-loop', '1', '-t', dur.toFixed(2), '-i', item.full, '-vf', vf, '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '21', segPath])
      }
    }

    segPaths.push(segPath)
    accDur += dur
    idx++
    if (targetTotalDur === 0 && idx >= mediaFiles.length) break
    if (idx > 24) break
  }

  const concatList = path.join(tmpDir, 'concat.txt')
  fs.writeFileSync(concatList, segPaths.map((p) => `file '${p.replace(/\\/g, '/')}'`).join('\n'), 'utf8')
  const baseVideo = path.join(tmpDir, 'base.mp4')
  runFfmpeg(['-f', 'concat', '-safe', '0', '-i', concatList, '-c', 'copy', baseVideo])

  const finalDur = targetTotalDur > 0 ? Math.min(targetTotalDur, probeDuration(baseVideo)) : probeDuration(baseVideo)

  // 5. Subtítulos virales (.ass) + Logo + Audio final
  console.log('[5/5] Aplicando subtítulos virales, branding y exportando Reel final...')
  const assPath = path.join(tmpDir, 'subtitulos.ass')
  buildViralAss(words, meta, finalDur, assPath)
  // Escapar ruta para libass en Windows (C\:/...)
  const assEsc = assPath.replace(/\\/g, '/').replace(/^([A-Za-z]):/, '$1\\:')

  const finalMp4 = path.join(outDir, 'reel-final.mp4')
  const inputs = ['-i', baseVideo]
  let filterComplex = ''
  let mapVideo = '[vout]'

  if (logoPath) {
    inputs.push('-i', logoPath)
    filterComplex = `[1:v]scale=180:-1[lg];[0:v][lg]overlay=W-w-36:36,ass='${assEsc}'[vout]`
  } else {
    filterComplex = `[0:v]ass='${assEsc}'[vout]`
  }

  if (audioMode === 'voz_off') {
    const audioIdx = logoPath ? 2 : 1
    inputs.push('-i', vozWav)
    runFfmpeg([
      ...inputs,
      '-filter_complex', filterComplex,
      '-map', mapVideo,
      '-map', `${audioIdx}:a:0`,
      '-t', finalDur.toFixed(2),
      '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart',
      finalMp4,
    ])
  } else {
    runFfmpeg([
      ...inputs,
      '-filter_complex', filterComplex,
      '-map', mapVideo,
      '-map', '0:a?',
      '-t', finalDur.toFixed(2),
      '-c:v', 'libx264', '-preset', 'medium', '-crf', '20', '-pix_fmt', 'yuv420p',
      '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart',
      finalMp4,
    ])
  }

  // Portada flyer.jpg + descripciones.md
  const flyerJpg = path.join(outDir, 'flyer.jpg')
  runFfmpeg(['-ss', Math.min(1.2, finalDur / 2).toFixed(2), '-i', finalMp4, '-vframes', '1', '-q:v', '2', flyerJpg])

  const descMd = path.join(outDir, 'descripciones.md')
  fs.writeFileSync(descMd, [
    `# Entrega Reel · ${meta.nombre}`,
    '',
    '## Instagram / TikTok / Facebook',
    `${meta.promo ? `🔥 ${meta.promo} en **${meta.nombre}**` : `✨ Conoce todo lo que tenemos en **${meta.nombre}**`}`,
    '',
    scriptText,
    '',
    meta.direccion ? `📍 ${meta.direccion}` : '',
    meta.whatsapp ? `📲 Escríbenos por WhatsApp: ${meta.whatsapp}` : '',
    '',
    `#${meta.slug.replace(/-/g, '')} #Copiapo #Atacama #PymeChilena #ReelsChile`,
    '',
    '## Estado de WhatsApp',
    `${meta.nombre}${meta.promo ? ` · ${meta.promo}` : ''}${meta.whatsapp ? ` · 📲 ${meta.whatsapp}` : ''}`,
  ].filter((l) => l !== null).join('\n'), 'utf8')

  fs.rmSync(tmpDir, { recursive: true, force: true })

  console.log(`\n✅ LISTO:`)
  console.log(`   Video:   ${finalMp4}`)
  console.log(`   Portada: ${flyerJpg}`)
  console.log(`   Copy:    ${descMd}`)

  if (opts.subir && manifest?.upload_api_url && manifest?.cliente?.token) {
    console.log('\n☁️ Subiendo entrega de vuelta al portal del cliente...')
    await uploadDeliverable(manifest.upload_api_url, meta.slug, manifest.cliente.token, finalMp4)
    await uploadDeliverable(manifest.upload_api_url, meta.slug, manifest.cliente.token, flyerJpg)
    await uploadDeliverable(manifest.upload_api_url, meta.slug, manifest.cliente.token, descMd)
    console.log(`✅ Entregado en portal cliente: ${manifest.client_portal_url}`)
  }
}

main().catch((err) => {
  console.error('❌ Error:', err.message)
  process.exit(1)
})
