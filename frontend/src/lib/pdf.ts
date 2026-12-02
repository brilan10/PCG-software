import * as jspdfModule from 'jspdf'
import html2canvasLib from 'html2canvas'

export interface ExportPdfOptions {
  title?: string
  marginMm?: number
}

function getJsPDFConstructor(): any {
  if (typeof (jspdfModule as any).jsPDF === 'function') {
    return (jspdfModule as any).jsPDF
  }
  if (typeof (jspdfModule as any).default === 'function') {
    return (jspdfModule as any).default
  }
  if ((jspdfModule as any).default && typeof (jspdfModule as any).default.jsPDF === 'function') {
    return (jspdfModule as any).default.jsPDF
  }
  return jspdfModule
}

function getHtml2Canvas(): any {
  if (typeof html2canvasLib === 'function') {
    return html2canvasLib
  }
  if (typeof (html2canvasLib as any).default === 'function') {
    return (html2canvasLib as any).default
  }
  return html2canvasLib
}

/**
 * Convierte un elemento HTML en un archivo PDF descargable de alta definición (.pdf)
 */
export async function exportElementToPdf(
  element: HTMLElement,
  filename: string,
  options?: ExportPdfOptions,
): Promise<void> {
  const html2canvas = getHtml2Canvas()
  const JsPdfClass = getJsPDFConstructor()

  // Asegurar fondo blanco y resolución nítida (escala 2x)
  const canvas = await html2canvas(element, {
    scale: 2,
    useCORS: true,
    allowTaint: true,
    backgroundColor: '#ffffff',
    logging: false,
    windowWidth: 1024,
    onclone: (clonedDoc: Document) => {
      try {
        const testCanvas = clonedDoc.createElement('canvas')
        const ctx = testCanvas.getContext('2d')
        if (!ctx) return

        const toRgb = (val: string) => {
          if (!val || (!val.includes('oklch') && !val.includes('lab') && !val.includes('color('))) {
            return val
          }
          try {
            ctx.fillStyle = '#000000'
            ctx.fillStyle = val
            return ctx.fillStyle || '#000000'
          } catch {
            return '#000000'
          }
        }

        const elements = clonedDoc.querySelectorAll('*')
        elements.forEach((node) => {
          const el = node as HTMLElement
          if (!el.style) return
          const computed = window.getComputedStyle(el)
          if (computed.color && computed.color.includes('oklch')) {
            el.style.color = toRgb(computed.color)
          }
          if (computed.backgroundColor && computed.backgroundColor.includes('oklch')) {
            el.style.backgroundColor = toRgb(computed.backgroundColor)
          }
          if (computed.borderColor && computed.borderColor.includes('oklch')) {
            el.style.borderColor = toRgb(computed.borderColor)
          }
        })
      } catch (e) {
        console.warn('Color sanitization warning:', e)
      }
    },
  })

  const imgData = canvas.toDataURL('image/jpeg', 0.98)

  // Formato Carta (Letter): 215.9 mm ancho x 279.4 mm alto
  const pdf = new JsPdfClass({
    orientation: 'portrait',
    unit: 'mm',
    format: 'letter',
  })

  if (options?.title) {
    pdf.setProperties({
      title: options.title,
    })
  }

  const pageWidth = pdf.internal.pageSize.getWidth()
  const pageHeight = pdf.internal.pageSize.getHeight()
  const marginMm = options?.marginMm ?? 8
  const printableWidth = pageWidth - marginMm * 2
  const printableHeight = pageHeight - marginMm * 2

  const imgWidth = printableWidth
  const imgHeight = (canvas.height * printableWidth) / canvas.width

  if (imgHeight <= printableHeight) {
    // Cabe completo en 1 página
    pdf.addImage(imgData, 'JPEG', marginMm, marginMm, imgWidth, imgHeight)
  } else {
    // Si excede 1 página, distribuye en páginas sucesivas
    let heightLeft = imgHeight
    let currentTop = marginMm

    pdf.addImage(imgData, 'JPEG', marginMm, currentTop, imgWidth, imgHeight)
    heightLeft -= printableHeight

    while (heightLeft > 0) {
      pdf.addPage()
      currentTop = marginMm - (imgHeight - heightLeft)
      pdf.addImage(imgData, 'JPEG', marginMm, currentTop, imgWidth, imgHeight)
      heightLeft -= printableHeight
    }
  }

  const finalName = filename.toLowerCase().endsWith('.pdf') ? filename : `${filename}.pdf`
  pdf.save(finalName)
}

export interface InformePdfData {
  codigo: string
  titulo: string
  fecha: string
  cliente: string
  razonSocialEmpresa: string
  giroEmpresa: string
  autor: string
  resumen: string
  garantiaDias: number
  equipos: {
    codigo: string
    marca: string
    modelo: string
    area: string
    cpu: string
    ramGb: number
    disipacion: string
    gpu: string
    ultimaMantencion: string
    proximaMantencion: string
    notas?: string
  }[]
  intervenciones: {
    equipoCodigo: string
    tipo: string
    titulo: string
    fecha: string
    tecnico: string
    detalle: string
    tempAntes?: number
    tempDespues?: number
    checklist: string[]
    insumos: string
    garantiaDias: number
  }[]
}

/**
 * Genera y descarga un PDF vectorial limpio y multipágina del Informe Técnico
 * usando jsPDF nativo (sin depender de html2canvas ni fallar con colores oklch).
 */
export function downloadInformePdf(data: InformePdfData, filename: string): void {
  const JsPdfClass = getJsPDFConstructor()
  const pdf = new JsPdfClass({
    orientation: 'portrait',
    unit: 'mm',
    format: 'letter',
  })

  pdf.setProperties({ title: `${data.codigo} - ${data.titulo}` })

  const pageW = pdf.internal.pageSize.getWidth()
  const pageH = pdf.internal.pageSize.getHeight()
  const margin = 14
  const maxW = pageW - margin * 2
  let y = 14

  const ensureSpace = (needed: number) => {
    if (y + needed > pageH - 18) {
      pdf.addPage()
      y = 16
    }
  }

  // Encabezado corporativo
  pdf.setFillColor(15, 23, 42)
  pdf.roundedRect(margin, y, maxW, 24, 3, 3, 'F')

  pdf.setTextColor(52, 211, 153)
  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(14)
  pdf.text('PC-G SPA', margin + 6, y + 9)

  pdf.setTextColor(255, 255, 255)
  pdf.setFontSize(11)
  pdf.text('INFORME TÉCNICO DE SERVICIO', margin + 6, y + 15)

  pdf.setTextColor(203, 213, 225)
  pdf.setFont('helvetica', 'normal')
  pdf.setFontSize(8)
  pdf.text(`${data.razonSocialEmpresa} · ${data.giroEmpresa}`, margin + 6, y + 20.5)

  pdf.setTextColor(255, 255, 255)
  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(11)
  pdf.text(data.codigo, pageW - margin - 6, y + 9, { align: 'right' })

  pdf.setFont('helvetica', 'normal')
  pdf.setFontSize(8.5)
  pdf.setTextColor(203, 213, 225)
  pdf.text(`Fecha: ${data.fecha}`, pageW - margin - 6, y + 14.5, { align: 'right' })
  pdf.text(`Emitido por: ${data.autor}`, pageW - margin - 6, y + 20, { align: 'right' })

  y += 29

  // Título y Cliente
  pdf.setTextColor(15, 23, 42)
  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(12)
  const titleLines = pdf.splitTextToSize(data.titulo, maxW)
  pdf.text(titleLines, margin, y)
  y += titleLines.length * 5.2 + 1.5

  pdf.setFont('helvetica', 'normal')
  pdf.setFontSize(9.5)
  pdf.setTextColor(71, 85, 105)
  pdf.text(`Cliente: ${data.cliente}`, margin, y)
  y += 6

  // Caja Resumen Ejecutivo
  const resLines = pdf.splitTextToSize(data.resumen, maxW - 8)
  const resBoxH = resLines.length * 4.5 + 10
  ensureSpace(resBoxH + 4)
  pdf.setFillColor(248, 250, 252)
  pdf.setDrawColor(226, 232, 240)
  pdf.roundedRect(margin, y, maxW, resBoxH, 2.5, 2.5, 'FD')
  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(8)
  pdf.setTextColor(100, 116, 139)
  pdf.text('RESUMEN EJECUTIVO', margin + 4, y + 5.5)
  pdf.setFont('helvetica', 'normal')
  pdf.setFontSize(9.2)
  pdf.setTextColor(30, 41, 59)
  pdf.text(resLines, margin + 4, y + 10.5)
  y += resBoxH + 7

  // Sección 1: Equipos Analizados
  ensureSpace(14)
  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(10.5)
  pdf.setTextColor(15, 23, 42)
  pdf.text(`1. EQUIPOS ANALIZADOS (${data.equipos.length})`, margin, y)
  pdf.setDrawColor(16, 185, 129)
  pdf.setLineWidth(0.5)
  pdf.line(margin, y + 1.8, margin + maxW, y + 1.8)
  pdf.setLineWidth(0.2)
  y += 6

  for (const eq of data.equipos) {
    const headerTxt = `${eq.codigo} · ${eq.marca} ${eq.modelo} (${eq.area})`
    const specTxt = `CPU: ${eq.cpu} · RAM: ${eq.ramGb} GB · Disipación: ${eq.disipacion} · GPU: ${eq.gpu}`
    const datesTxt = `Últ. mantención: ${eq.ultimaMantencion} · Próxima mantención: ${eq.proximaMantencion}`
    const hLines = pdf.splitTextToSize(headerTxt, maxW - 8)
    const sLines = pdf.splitTextToSize(specTxt, maxW - 8)
    const nLines = eq.notas ? pdf.splitTextToSize(`Nota: ${eq.notas}`, maxW - 8) : []
    const cardH = hLines.length * 4.5 + sLines.length * 4 + 5 + (nLines.length ? nLines.length * 3.8 + 2 : 0) + 5

    ensureSpace(cardH + 3)
    pdf.setFillColor(255, 255, 255)
    pdf.setDrawColor(203, 213, 225)
    pdf.roundedRect(margin, y, maxW, cardH, 2, 2, 'FD')

    let cy = y + 5.5
    pdf.setFont('helvetica', 'bold')
    pdf.setFontSize(9.2)
    pdf.setTextColor(15, 23, 42)
    pdf.text(hLines, margin + 4, cy)
    cy += hLines.length * 4.5

    pdf.setFont('helvetica', 'normal')
    pdf.setFontSize(8.2)
    pdf.setTextColor(71, 85, 105)
    pdf.text(sLines, margin + 4, cy)
    cy += sLines.length * 4

    pdf.setTextColor(100, 116, 139)
    pdf.text(datesTxt, margin + 4, cy)
    cy += 4.5

    if (nLines.length > 0) {
      pdf.setTextColor(146, 64, 14)
      pdf.text(nLines, margin + 4, cy)
    }

    y += cardH + 3
  }

  y += 4

  // Sección 2: Detalle de lo realizado por equipo
  ensureSpace(14)
  pdf.setFont('helvetica', 'bold')
  pdf.setFontSize(10.5)
  pdf.setTextColor(15, 23, 42)
  pdf.text(`2. DETALLE DE LO REALIZADO POR EQUIPO (${data.intervenciones.length} registro(s))`, margin, y)
  pdf.setDrawColor(16, 185, 129)
  pdf.setLineWidth(0.5)
  pdf.line(margin, y + 1.8, margin + maxW, y + 1.8)
  pdf.setLineWidth(0.2)
  y += 6

  for (const it of data.intervenciones) {
    const titLines = pdf.splitTextToSize(`${it.equipoCodigo} · ${it.tipo} · ${it.titulo}`, maxW - 8)
    const detLines = pdf.splitTextToSize(it.detalle, maxW - 8)
    const hasTemp = it.tempAntes !== undefined && it.tempDespues !== undefined
    const chkLines = it.checklist.length > 0 ? pdf.splitTextToSize(`Protocolo cumplido: ${it.checklist.join(' · ')}`, maxW - 8) : []
    const insLines = pdf.splitTextToSize(`Insumos: ${it.insumos} · Garantía: ${it.garantiaDias} días · Fecha: ${it.fecha} · Téc.: ${it.tecnico}`, maxW - 8)

    const cardH =
      titLines.length * 4.5 +
      detLines.length * 4.2 +
      (hasTemp ? 4.8 : 0) +
      (chkLines.length ? chkLines.length * 4 + 1.5 : 0) +
      insLines.length * 4 +
      8

    ensureSpace(cardH + 3)
    pdf.setFillColor(255, 255, 255)
    pdf.setDrawColor(203, 213, 225)
    pdf.roundedRect(margin, y, maxW, cardH, 2, 2, 'FD')

    let cy = y + 5.5
    pdf.setFont('helvetica', 'bold')
    pdf.setFontSize(9.2)
    pdf.setTextColor(6, 95, 70)
    pdf.text(titLines, margin + 4, cy)
    cy += titLines.length * 4.5 + 0.5

    pdf.setFont('helvetica', 'normal')
    pdf.setFontSize(8.7)
    pdf.setTextColor(30, 41, 59)
    pdf.text(detLines, margin + 4, cy)
    cy += detLines.length * 4.2 + 1

    if (hasTemp) {
      pdf.setFont('helvetica', 'bold')
      pdf.setFontSize(8.2)
      pdf.setTextColor(4, 120, 87)
      pdf.text(
        `Resultado térmico: ${it.tempAntes} °C antes -> ${it.tempDespues} °C después (-${(it.tempAntes ?? 0) - (it.tempDespues ?? 0)} °C)`,
        margin + 4,
        cy,
      )
      cy += 4.8
    }

    if (chkLines.length > 0) {
      pdf.setFont('helvetica', 'normal')
      pdf.setFontSize(8)
      pdf.setTextColor(71, 85, 105)
      pdf.text(chkLines, margin + 4, cy)
      cy += chkLines.length * 4 + 1
    }

    pdf.setFont('helvetica', 'normal')
    pdf.setFontSize(7.8)
    pdf.setTextColor(100, 116, 139)
    pdf.text(insLines, margin + 4, cy)

    y += cardH + 3
  }

  // Pie de página con numeración en todas las páginas
  const totalPages = pdf.internal.getNumberOfPages()
  for (let p = 1; p <= totalPages; p++) {
    pdf.setPage(p)
    pdf.setDrawColor(226, 232, 240)
    pdf.line(margin, pageH - 13, pageW - margin, pageH - 13)
    pdf.setFont('helvetica', 'normal')
    pdf.setFontSize(7.5)
    pdf.setTextColor(100, 116, 139)
    pdf.text(
      `Documento emitido digitalmente por ${data.razonSocialEmpresa} · Garantía técnica de ${data.garantiaDias} días.`,
      margin,
      pageH - 8.5,
    )
    pdf.text(`Página ${p} de ${totalPages}`, pageW - margin, pageH - 8.5, { align: 'right' })
  }

  const outName = filename.toLowerCase().endsWith('.pdf') ? filename : `${filename}.pdf`
  pdf.save(outName)
}
