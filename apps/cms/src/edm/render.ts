import type { HTMLConvertersFunction } from '@payloadcms/richtext-lexical/html'
import type { SerializedEditorState } from '@payloadcms/richtext-lexical/lexical'

import { convertLexicalToHTML, LinkHTMLConverter } from '@payloadcms/richtext-lexical/html'

import type { Edm, MarketingSetting, Media } from '../payload-types'

/**
 * An EDM as one person gets it: HTML with its styles on each element, since mail apps ignore style sheets, and the
 * same as plain text. Every EDM ends with why they get it, the postal address and the unsubscribe link, also when the
 * HTML was pasted in.
 *
 * In the subject and the content, `{{name}}` and `{{company}}` are the contact's, and `{{name|there}}` says what to
 * write when it isn't known. In pasted HTML, `{{page}}` is the EDM page and `{{unsubscribe}}` the unsubscribe link.
 */

export type EdmContact = { company?: null | string; name?: null | string }

type Content = Pick<
  Edm,
  'body' | 'buttonLabel' | 'content' | 'html' | 'image' | 'pageUrl' | 'preheader' | 'subject'
>

const FONT = "font-family:-apple-system,'Segoe UI',Roboto,Helvetica,Arial,sans-serif"
const TEXT = `${FONT};font-size:16px;line-height:24px;color:#1f2933`
const SMALL = `${FONT};font-size:12px;line-height:18px;color:#52606d`
const ACCENT = '#4f6b52'

export const escapeHtml = (value: string) =>
  value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;')

const PLACEHOLDER = /\{\{\s*(\w+)\s*(?:\|([^{}]*))?\}\}/g

/** What can stand between {{ and }}: a mistyped one would arrive as it is */
export const unknownPlaceholders = (text: string, { isHtml }: { isHtml: boolean }) => {
  const known = isHtml ? ['company', 'name', 'page', 'unsubscribe'] : ['company', 'name']

  return [
    ...new Set(
      [...text.matchAll(PLACEHOLDER)]
        .map(([, name]) => name!)
        .filter((name) => !known.includes(name)),
    ),
  ]
}

const fill = ({
  escape,
  text,
  values,
}: {
  escape: (value: string) => string
  text: string
  values: Record<string, null | string | undefined>
}) =>
  text.replace(PLACEHOLDER, (whole, name: string, otherwise: string | undefined) =>
    Object.hasOwn(values, name)
      ? // The words after | are part of the content, so they're escaped already where that's needed
        values[name]?.trim()
        ? escape(values[name].trim())
        : (otherwise ?? '').trim()
      : whole,
  )

/** On one line: a line break in a subject could add headers of its own */
const oneLine = (text: string) => text.replace(/[\p{Cc}\p{Zl}\p{Zp}\s]+/gu, ' ').trim()

const absolute = ({ serverURL, url }: { serverURL: string; url: string }) =>
  /^https?:\/\//.test(url) ? url : `${serverURL}${url}`

/** At most 1200 pixels wide where there's such a size: sharp on phones, and not a photo of several megabytes */
const imageUrl = ({ image, serverURL }: { image: Media; serverURL: string }) => {
  const sizes = Object.values(image.variants ?? {})
    .filter((size) => size?.url && (size.width ?? 0) >= 600 && (size.width ?? 0) <= 1440)
    .sort((a, b) => (a?.width ?? 0) - (b?.width ?? 0))
  const url = sizes[0]?.url ?? image.url

  return url ? absolute({ serverURL, url }) : null
}

const imageHtml = ({
  image,
  link,
  serverURL,
}: {
  image: Edm['image'] | unknown
  link?: null | string
  serverURL: string
}) => {
  const media = image && typeof image === 'object' ? (image as Media) : null
  const src = media && imageUrl({ image: media, serverURL })

  if (!src) {
    return ''
  }

  const img = `<img alt="${escapeHtml(media.alt ?? '')}" src="${escapeHtml(src)}" width="536" style="display:block;width:100%;max-width:536px;height:auto;border:0;border-radius:6px">`

  return link ? `<a href="${escapeHtml(link)}" style="text-decoration:none">${img}</a>` : img
}

const converters =
  ({ serverURL }: { serverURL: string }): HTMLConvertersFunction =>
  ({ defaultConverters }) => ({
    ...defaultConverters,
    ...LinkHTMLConverter({ internalDocToHref: () => serverURL }),
    heading: ({ node, nodesToHTML }) => {
      const tag = node.tag === 'h3' ? 'h3' : 'h2'
      const size =
        tag === 'h2' ? 'font-size:22px;line-height:30px' : 'font-size:18px;line-height:26px'
      return `<${tag} style="${FONT};${size};color:#1f2933;margin:24px 0 8px">${nodesToHTML({ nodes: node.children }).join('')}</${tag}>`
    },
    horizontalrule: () => '<hr style="border:0;border-top:1px solid #d9e2ec;margin:24px 0">',
    listitem: ({ node, nodesToHTML }) =>
      `<li style="margin:0 0 6px">${nodesToHTML({ nodes: node.children }).join('')}</li>`,
    list: ({ node, nodesToHTML }) => {
      const tag = node.tag === 'ol' ? 'ol' : 'ul'
      return `<${tag} style="${TEXT};margin:0 0 16px;padding-left:24px">${nodesToHTML({ nodes: node.children }).join('')}</${tag}>`
    },
    paragraph: ({ node, nodesToHTML, providedCSSString }) =>
      `<p style="${TEXT};margin:0 0 16px;${providedCSSString}">${nodesToHTML({ nodes: node.children }).join('') || '&nbsp;'}</p>`,
    upload: ({ node }) =>
      `<div style="margin:0 0 16px">${imageHtml({ image: node.value, serverURL })}</div>`,
  })

const buttonHtml = ({ label, link }: { label: string; link: string }) =>
  `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:8px 0 24px"><tr><td style="background:${ACCENT};border-radius:6px"><a href="${escapeHtml(link)}" style="${FONT};display:inline-block;padding:12px 24px;font-size:16px;line-height:24px;font-weight:600;color:#ffffff;text-decoration:none">${escapeHtml(label)}</a></td></tr></table>`

/** Shown after the subject in a mail app's list, and nowhere in the email */
const preheaderHtml = (preheader: string) =>
  preheader
    ? `<div style="display:none;max-height:0;overflow:hidden;mso-hide:all">${escapeHtml(preheader)}</div>`
    : ''

const footerHtml = ({
  pageUrl,
  settings,
  unsubscribeUrl,
}: {
  pageUrl: null | string | undefined
  settings: MarketingSetting
  unsubscribeUrl: string
}) => {
  const links = [
    pageUrl && `<a href="${escapeHtml(pageUrl)}" style="color:#52606d">View in browser</a>`,
    `<a href="${escapeHtml(unsubscribeUrl)}" style="color:#52606d">Unsubscribe</a>`,
  ].filter(Boolean)

  return `<div style="${SMALL};padding:24px 32px;text-align:center">${[
    settings.reason && escapeHtml(settings.reason),
    escapeHtml([settings.fromName, settings.postalAddress].filter(Boolean).join('\n'))
      .split(/\r?\n/)
      .join('<br>'),
    links.join(' &nbsp;·&nbsp; '),
  ]
    .filter(Boolean)
    .map((line) => `<p style="${SMALL};margin:0 0 8px">${line}</p>`)
    .join('')}</div>`
}

const pageHtml = ({
  content,
  footer,
  preheader,
  subject,
}: Record<'content' | 'footer' | 'preheader' | 'subject', string>) =>
  `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escapeHtml(subject)}</title>
</head>
<body style="margin:0;padding:0;background:#f0f4f1">
${preheader}<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f0f4f1"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="600" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:600px"><tr><td style="background:#ffffff;border-radius:8px;padding:32px">
${content}
</td></tr><tr><td>${footer}</td></tr></table>
</td></tr></table>
</body>
</html>`

/** Good enough for the plain text part: links keep their address, and tables become lines */
export const htmlToText = (html: string) =>
  html
    .replace(/<(head|style|script|title)\b[\s\S]*?<\/\1>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<div style="display:none[\s\S]*?<\/div>/gi, '')
    .replace(/<img\b[^>]*\balt="([^"]*)"[^>]*>/gi, '$1')
    .replace(
      /<a\b[^>]*\bhref="([^"]*)"[^>]*>([\s\S]*?)<\/a>/gi,
      (_, href: string, label: string) => {
        const text = label.replace(/<[^>]*>/g, '').trim()
        return text && text !== href ? `${text} (${href})` : href
      },
    )
    .replace(/<li\b[^>]*>/gi, '- ')
    .replace(/<br\s*\/?>|<\/(?:p|div|h[1-6]|li|tr|table)>|<hr\b[^>]*>/gi, '\n')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&amp;/g, '&')
    .split('\n')
    .map((line) => line.replace(/[ \t]+/g, ' ').trim())
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim()

export const renderEdm = ({
  contact,
  edm,
  serverURL,
  settings,
  unsubscribeUrl,
}: {
  contact: EdmContact
  /** With its image and those in the body: found with depth 1 or more */
  edm: Content
  serverURL: string
  settings: MarketingSetting
  unsubscribeUrl: string
}): { html: string; subject: string; text: string } => {
  const people = { company: contact.company, name: contact.name }
  const subject = oneLine(fill({ escape: String, text: edm.subject ?? '', values: people }))
  const preheader = preheaderHtml(
    oneLine(fill({ escape: String, text: edm.preheader ?? '', values: people })),
  )
  const footer = footerHtml({ pageUrl: edm.pageUrl, settings, unsubscribeUrl })
  const isPasted = edm.content === 'html'
  const values = {
    ...people,
    ...(isPasted ? { page: edm.pageUrl, unsubscribe: unsubscribeUrl } : {}),
  }

  if (isPasted) {
    const own = fill({ escape: escapeHtml, text: edm.html ?? '', values })
    const html = /<body\b/i.test(own)
      ? own
          .replace(/<body\b[^>]*>/i, (tag) => `${tag}${preheader}`)
          // The last one: a comment before it could name the tag too
          .replace(/<\/body>(?![\s\S]*<\/body>)/i, () => `${footer}</body>`)
      : pageHtml({ content: own, footer, preheader, subject })
    // A page without </body> still has to end with the footer
    const complete = html.includes(footer) ? html : `${html}${footer}`

    return { html: complete, subject, text: htmlToText(complete) }
  }

  const body = edm.body
    ? convertLexicalToHTML({
        converters: converters({ serverURL }),
        data: edm.body as unknown as SerializedEditorState,
        disableContainer: true,
      })
    : ''
  const image = imageHtml({ image: edm.image, link: edm.pageUrl, serverURL })
  const content = [
    image && `<div style="margin:0 0 24px">${image}</div>`,
    fill({ escape: escapeHtml, text: body, values }),
    edm.pageUrl && edm.buttonLabel && buttonHtml({ label: edm.buttonLabel, link: edm.pageUrl }),
  ]
    .filter(Boolean)
    .join('\n')
  const html = pageHtml({ content, footer, preheader, subject })

  return { html, subject, text: htmlToText(html) }
}

/** Whether there's anything to read in it */
export const hasContent = (edm: Content) => {
  if (edm.content === 'html') {
    return Boolean(edm.html?.trim())
  }

  const hasText = (node: unknown): boolean => {
    const { children, text, type } = (node ?? {}) as {
      children?: unknown[]
      text?: string
      type?: string
    }
    return Boolean(text?.trim()) || type === 'upload' || Boolean(children?.some(hasText))
  }

  return Boolean(edm.image) || hasText(edm.body?.root)
}
