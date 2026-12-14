/**
 * Unified Chat Attachment Protocol across Client Portal, Operator Portal,
 * Public Live Dispatch Concierge, and SuperAdmin Live Chat Console.
 *
 * Wire format: `[ATTACHMENT]{"name":...,"mime":...,"size":...,"isImage":...,"dataUrl":...}[/ATTACHMENT] optional caption`
 */

export interface ChatAttachmentPayload {
  name: string
  mime: string
  size?: number
  isImage: boolean
  dataUrl: string
}

export const CHAT_FILE_ACCEPT =
  "image/*,.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,.rtf,.zip,.rar,.ppt,.pptx"

export const MAX_DOCUMENT_SIZE_BYTES = 5 * 1024 * 1024 // 5 MB for documents/PDFs
export const MAX_IMAGE_RAW_BYTES = 15 * 1024 * 1024 // 15 MB raw image (auto-compressed via Canvas)

export function formatAttachmentSize(bytes?: number): string {
  if (!bytes || !Number.isFinite(bytes) || bytes <= 0) return ""
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`
}

export function parseChatAttachment(rawMessage: string): {
  attachment: ChatAttachmentPayload | null
  cleanText: string
} {
  if (!rawMessage) return { attachment: null, cleanText: "" }
  const match = rawMessage.match(/\[ATTACHMENT\]([\s\S]*?)\[\/ATTACHMENT\]/)
  if (!match || !match[1]) {
    return { attachment: null, cleanText: rawMessage }
  }
  try {
    const parsed = JSON.parse(match[1])
    if (parsed && typeof parsed === "object" && parsed.dataUrl) {
      const cleanText = rawMessage.replace(match[0], "").trim()
      return {
        attachment: {
          name: String(parsed.name || "attachment"),
          mime: String(parsed.mime || "application/octet-stream"),
          size: typeof parsed.size === "number" ? parsed.size : undefined,
          isImage:
            Boolean(parsed.isImage) ||
            String(parsed.mime || "").toLowerCase().startsWith("image/"),
          dataUrl: String(parsed.dataUrl),
        },
        cleanText,
      }
    }
  } catch {}
  return { attachment: null, cleanText: rawMessage }
}

export function encodeChatAttachmentMessage(
  attachment: ChatAttachmentPayload | null,
  captionText: string
): string {
  const trimmed = String(captionText || "").trim()
  if (!attachment) return trimmed
  const block = `[ATTACHMENT]${JSON.stringify(attachment)}[/ATTACHMENT]`
  return trimmed ? `${block} ${trimmed}` : block
}

function readFileAsDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => resolve(String(reader.result || ""))
    reader.onerror = () => reject(new Error("Failed to read file"))
    reader.readAsDataURL(file)
  })
}

export async function prepareChatAttachmentFile(
  file: File
): Promise<{ attachment?: ChatAttachmentPayload; error?: string }> {
  if (!file) return { error: "No file selected." }
  const mime = String(file.type || "application/octet-stream").toLowerCase()
  const isImage =
    mime.startsWith("image/") || /\.(png|jpe?g|webp|gif|bmp|heic|svg)$/i.test(file.name || "")

  if (isImage) {
    if (file.size > MAX_IMAGE_RAW_BYTES) {
      return { error: "Image exceeds 15 MB limit. Please choose a smaller image." }
    }
    try {
      const rawUrl = await readFileAsDataUrl(file)
      if ((mime.includes("gif") || mime.includes("svg")) && file.size <= 450 * 1024) {
        return {
          attachment: {
            name: file.name || "image",
            mime: file.type || "image/png",
            size: file.size,
            isImage: true,
            dataUrl: rawUrl,
          },
        }
      }

      const compressed = await new Promise<{ dataUrl: string; approxBytes: number }>((resolve) => {
        const img = new window.Image()
        img.onload = () => {
          const maxDim = 1280
          let w = img.width || 800
          let h = img.height || 600
          if (w > maxDim || h > maxDim) {
            const ratio = Math.min(maxDim / w, maxDim / h)
            w = Math.max(1, Math.round(w * ratio))
            h = Math.max(1, Math.round(h * ratio))
          }
          const canvas = document.createElement("canvas")
          canvas.width = w
          canvas.height = h
          const ctx = canvas.getContext("2d")
          if (ctx) {
            ctx.fillStyle = "#ffffff"
            ctx.fillRect(0, 0, w, h)
            ctx.drawImage(img, 0, 0, w, h)
          }
          const outUrl = canvas.toDataURL("image/jpeg", 0.84)
          const approxBytes = Math.round(((outUrl.length - 23) * 3) / 4)
          resolve({ dataUrl: outUrl, approxBytes })
        }
        img.onerror = () => resolve({ dataUrl: rawUrl, approxBytes: file.size })
        img.src = rawUrl
      })

      return {
        attachment: {
          name: file.name || `screenshot-${Date.now()}.jpg`,
          mime: "image/jpeg",
          size: compressed.approxBytes,
          isImage: true,
          dataUrl: compressed.dataUrl,
        },
      }
    } catch {
      return { error: "Could not process image attachment." }
    }
  }

  if (file.size > MAX_DOCUMENT_SIZE_BYTES) {
    return { error: "Attachment exceeds 5 MB maximum size." }
  }

  try {
    const dataUrl = await readFileAsDataUrl(file)
    return {
      attachment: {
        name: file.name || "document",
        mime: file.type || "application/octet-stream",
        size: file.size,
        isImage: false,
        dataUrl,
      },
    }
  } catch {
    return { error: "Could not read selected file." }
  }
}
