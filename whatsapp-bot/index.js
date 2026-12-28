import 'dotenv/config'
import fs from 'fs'
import makeWASocket, {
  DisconnectReason,
  fetchLatestBaileysVersion,
  useMultiFileAuthState,
} from '@whiskeysockets/baileys'
import pino from 'pino'
import qrcode from 'qrcode-terminal'

const API_URL = process.env.PCG_API_URL || 'https://pcginformatica.cl/backend/api/whatsapp_webhook.php'
const API_KEY = process.env.PCG_WA_KEY || 'pcg_wa_tiny_2026_secret_9842'
const SEND_DELAY_MS = Math.max(1500, Number(process.env.PCG_SEND_DELAY_MS || 2500))

const logger = pino({ level: 'warn' })
const sentByBotIds = new Set()
const STATUS_CONTACTS_FILE = './status_contacts.json'
const statusContacts = new Set()

try {
  if (fs.existsSync(STATUS_CONTACTS_FILE)) {
    const saved = JSON.parse(fs.readFileSync(STATUS_CONTACTS_FILE, 'utf8'))
    if (Array.isArray(saved)) saved.forEach((j) => statusContacts.add(j))
  }
} catch {}

function rememberContactJid(jid) {
  if (!jid || typeof jid !== 'string') return
  if (!jid.endsWith('@s.whatsapp.net') || jid === 'status@broadcast') return
  if (!statusContacts.has(jid)) {
    statusContacts.add(jid)
    try {
      fs.writeFileSync(STATUS_CONTACTS_FILE, JSON.stringify([...statusContacts].slice(-1000)))
    } catch {}
  }
}

let sock = null
let isConnected = false
let connectedPhone = null
let qrPending = false
let pollingOutbox = false

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function postBackend(payload) {
  const res = await fetch(API_URL, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'X-PCG-WA-KEY': API_KEY,
    },
    body: JSON.stringify({ ...payload, apiKey: API_KEY }),
  })
  const data = await res.json().catch(() => null)
  if (!res.ok) {
    throw new Error(data?.error || `HTTP ${res.status}`)
  }
  return data
}

function extractText(msg) {
  const m = msg.message
  if (!m) return ''
  return (
    m.conversation ||
    m.extendedTextMessage?.text ||
    m.imageMessage?.caption ||
    m.videoMessage?.caption ||
    m.buttonsResponseMessage?.selectedDisplayText ||
    m.listResponseMessage?.title ||
    ''
  ).trim()
}

async function sendSafeText(jid, text) {
  if (!sock || !isConnected) return false
  try {
    const sent = await sock.sendMessage(jid, { text })
    if (sent?.key?.id) {
      sentByBotIds.add(sent.key.id)
      if (sentByBotIds.size > 500) {
        const first = sentByBotIds.values().next().value
        sentByBotIds.delete(first)
      }
    }
    await sock.sendPresenceUpdate('paused', jid).catch(() => {})
    return true
  } catch (err) {
    console.error('[WA SEND ERROR]', jid, err?.message || err)
    return false
  }
}

function formatToJid(rawPhone) {
  const digits = String(rawPhone || '').replace(/[^\d]/g, '')
  if (!digits) return null
  return `${digits}@s.whatsapp.net`
}

async function sendStatusMedia(item) {
  if (!sock || !isConnected || !item?.mediaUrl) return false
  try {
    const res = await fetch(item.mediaUrl)
    if (!res.ok) throw new Error(`HTTP ${res.status} descargando media`)
    const buf = Buffer.from(await res.arrayBuffer())
    const myJid = connectedPhone ? `${connectedPhone}@s.whatsapp.net` : null
    if (myJid) rememberContactJid(myJid)
    const jidList = [...statusContacts]
    const content =
      item.type === 'status_image'
        ? { image: buf, caption: item.caption || '' }
        : { video: buf, caption: item.caption || '', mimetype: 'video/mp4' }
    await sock.sendMessage('status@broadcast', content, {
      broadcast: true,
      statusJidList: jidList.length ? jidList : myJid ? [myJid] : [],
    })
    console.log(`📣 Estado de WhatsApp publicado (${item.type}) para ${jidList.length} contacto(s): ${item.mediaUrl}`)
    return true
  } catch (err) {
    console.error('[WA STATUS ERROR]', item?.mediaUrl, err?.message || err)
    return false
  }
}

async function startWhatsApp() {
  const { state, saveCreds } = await useMultiFileAuthState('./auth_info')
  const { version } = await fetchLatestBaileysVersion()

  sock = makeWASocket({
    version,
    logger,
    auth: state,
    printQRInTerminal: false,
    browser: ['PCG SPA Tiny Server', 'Chrome', '1.0.0'],
  })

  sock.ev.on('creds.update', saveCreds)
  sock.ev.on('contacts.upsert', (list) => {
    for (const c of list || []) rememberContactJid(c?.id)
  })
  sock.ev.on('contacts.update', (list) => {
    for (const c of list || []) rememberContactJid(c?.id)
  })
  sock.ev.on('chats.upsert', (list) => {
    for (const c of list || []) rememberContactJid(c?.id)
  })

  sock.ev.on('connection.update', async (update) => {
    const { connection, lastDisconnect, qr } = update

    if (qr) {
      qrPending = true
      isConnected = false
      console.log('\n====================================================')
      console.log('📱 ESCANEA ESTE QR CON TU WHATSAPP BUSINESS:')
      console.log('   Ajustes -> Dispositivos vinculados -> Vincular')
      console.log('====================================================\n')
      qrcode.generate(qr, { small: true })
      postBackend({ action: 'heartbeat', connected: false, qrPending: true, phone: null }).catch(() => {})
    }

    if (connection === 'open') {
      isConnected = true
      qrPending = false
      connectedPhone = sock.user?.id ? sock.user.id.split(':')[0] : null
      console.log(`✅ WhatsApp Business conectado en Lenovo Tiny (+${connectedPhone || 'desconocido'})`)
      postBackend({
        action: 'heartbeat',
        connected: true,
        qrPending: false,
        phone: connectedPhone,
      }).catch(() => {})
    }

    if (connection === 'close') {
      isConnected = false
      const statusCode = lastDisconnect?.error?.output?.statusCode
      const shouldReconnect = statusCode !== DisconnectReason.loggedOut
      console.warn(`⚠️ Conexión WhatsApp cerrada (code=${statusCode}). Reconectar=${shouldReconnect}`)
      postBackend({ action: 'heartbeat', connected: false, qrPending: false, phone: null }).catch(() => {})

      if (shouldReconnect) {
        await sleep(4000)
        startWhatsApp()
      } else {
        console.error('❌ Sesión cerrada desde el teléfono. Borra la carpeta auth_info/ y reinicia para escanear nuevo QR.')
      }
    }
  })

  sock.ev.on('messages.upsert', async ({ messages, type }) => {
    if (type !== 'notify') return

    for (const msg of messages) {
      try {
        const jid = msg.key?.remoteJid || ''
        if (!jid || jid.endsWith('@g.us') || jid === 'status@broadcast') continue
        rememberContactJid(jid)

        const msgId = msg.key?.id
        if (msgId && sentByBotIds.has(msgId)) continue

        const text = extractText(msg)
        const isFromMe = !!msg.key?.fromMe
        if (!text && !isFromMe) continue

        const res = await postBackend({
          action: 'incoming',
          from: jid,
          pushName: msg.pushName || '',
          text,
          isFromMe,
        })

        if (res?.reply && !isFromMe) {
          await sleep(800)
          await sendSafeText(jid, res.reply)
        }
      } catch (err) {
        console.error('[WA INCOMING ERROR]', err?.message || err)
      }
    }
  })
}

// Heartbeat periódico hacia WebHost Chile cada 30s
setInterval(() => {
  postBackend({
    action: 'heartbeat',
    connected: isConnected,
    qrPending,
    phone: connectedPhone,
  }).catch(() => {})
}, 30000)

// Cola de mensajes salientes (desde el Panel Web o notificaciones automáticas) cada 4s
setInterval(async () => {
  if (!isConnected || pollingOutbox) return
  pollingOutbox = true
  try {
    const res = await postBackend({ action: 'poll_outbox' })
    const list = Array.isArray(res?.messages) ? res.messages : []
    if (list.length > 0) {
      const ackIds = []
      for (const item of list) {
        if (item.type === 'status_video' || item.type === 'status_image') {
          const ok = await sendStatusMedia(item)
          if (ok && item.id) ackIds.push(item.id)
          await sleep(SEND_DELAY_MS)
          continue
        }
        const jid = formatToJid(item.to)
        if (jid && item.text) {
          const ok = await sendSafeText(jid, item.text)
          if (ok) ackIds.push(item.id)
          await sleep(SEND_DELAY_MS)
        } else if (item.id) {
          ackIds.push(item.id)
        }
      }
      if (ackIds.length > 0) {
        await postBackend({ action: 'ack_outbox', ids: ackIds })
      }
    }
  } catch {
    // Silenciar errores temporales de red
  } finally {
    pollingOutbox = false
  }
}, 4000)

console.log('🚀 Iniciando conector WhatsApp Business PCG SPA para Lenovo Tiny...')
console.log(`🌐 Backend destino: ${API_URL}`)
startWhatsApp()
