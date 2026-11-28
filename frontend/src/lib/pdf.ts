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
