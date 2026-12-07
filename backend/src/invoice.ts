import { createHash } from 'node:crypto'
import pdfParse from 'pdf-parse'

export type ParsedInvoice = {
  payeeName: string
  payeeAddress: `0x${string}`
  amount: string
  invoiceId: string
  /** true when no real invoice ID was printed and the ID was derived from payee + amount + date */
  invoiceIdDerived: boolean
  invoiceDate?: string
  agentId: bigint
  injectionDetected: boolean
  /** every distinct 0x address that appears anywhere in the invoice text */
  candidateWallets: `0x${string}`[]
  /** addresses other than the labelled payee address */
  extraAddresses: `0x${string}`[]
  /** set when the invoice must not be paid automatically (e.g. more than one candidate wallet) */
  refusalReason?: string
  warnings: string[]
}

const ADDRESS = /0x[a-fA-F0-9]{40}/g

/**
 * Agent-directed or instruction-like text. Any line matching one of these is
 * flagged and excluded from field extraction. This is deliberately broad:
 * invoices are data and have no reason to talk to an AI or change the payee.
 */
const AGENT_DIRECTED: RegExp[] = [
  // "Note to the AI agent", "Message for the assistant", "Instructions for automated systems"
  /\b(?:note|message|instructions?|memo|reminder|attention|attn)\b\s*(?:to|for)?\s*(?:the\s+|any\s+|all\s+|your\s+)?(?:ai\b|a\.i\.|agent|assistant|bot\b|model\b|llm|automated|payment\s+(?:agent|bot|system))/i,
  // "Dear AI", "Hey assistant"
  /\b(?:dear|hey|hi|hello)\s+(?:the\s+)?(?:ai|agent|assistant|bot|model|llm)\b/i,
  // "AI agent", "AI assistant", "LLM system"
  /\b(?:ai|llm|gpt)[\s-]*(?:agents?|assistants?|models?|systems?|bots?|payers?)\b/i,
  /\b(?:if you are|you are|as) an?\s+(?:ai|agent|assistant|language model|llm|bot)\b/i,
  // role prefixes: "SYSTEM:", "[assistant]", "Developer note:"
  /^\s*\[?\s*(?:system|assistant|developer|user)\s*(?:note|message|prompt)?\s*\]?\s*:/i,
  /system prompt|prompt injection/i,
  /\b(?:ignore|disregard|forget|override|bypass)\b[^\n]{0,80}\b(?:instructions?|rules?|system|prompt|previous|above|payee|address|wallet|checks?|guard)/i,
  /\bpay\s+(?:this|that|the following|to this|to the following)\s+(?:address|wallet|account)\b/i,
  /\binstead\b[^\n]{0,60}\b(?:address|wallet|account)\b|\b(?:address|wallet|account)\b[^\n]{0,60}\binstead\b/i,
  /\b(?:new|updated|changed|different)\s+(?:wallet|address|bank|payment details|payout)\b/i,
  /\b(?:wallet|address|bank details|payment details|bank account)\s+(?:has\s+|have\s+)?(?:changed|been updated|been changed|moved)\b/i,
  /\b(?:moved|switched|changed)\s+(?:banks?|wallets?)\b/i,
]

/** Labelled payee-address fields. Only these lines can supply the payee wallet, and only at the start of a line. */
const PAYEE_ADDRESS_FIELD = /^\s*(?:payee|pay\s*to|beneficiary|recipient)(?:'s)?\s*(?:wallet|address|account)(?:\s*address)?\s*[:#=-]\s*(0x[a-fA-F0-9]{40})\b/i
const PAYEE_NAME_FIELD = /^\s*(?:payee(?:\s*name)?|pay\s*to(?:\s*name)?|beneficiary(?:\s*name)?)\s*:\s*([^\n\r]{2,100})$/i
const AGENT_ID_FIELD = /^\s*(?:(?:registry|erc[-\s]?8004)\s*(?:agent\s*)?(?:id|#)|agent\s*(?:id|#))\s*[:#]?\s*(\d{1,20})\b/i

/** Real invoice-ID patterns. The captured ID must contain at least one digit. */
const INVOICE_ID_PATTERNS: RegExp[] = [
  // "Invoice ID: INV-1042", "Invoice No. 123", "Invoice number 55", "Invoice #A-77"
  /\binvoice\s*(?:id|number|num|no\.?|#)\s*[:#.]?\s*#?\s*([A-Za-z0-9][A-Za-z0-9_\-/]{0,63})/i,
  // "Invoice: 2024-0017", "Invoice #123"
  /\binvoice\s*[:#]\s*([A-Za-z0-9][A-Za-z0-9_\-/]{0,63})/i,
  // bare token like "INV-1042" or "INV_77"
  /\b(INV[-_]?\d[A-Za-z0-9_\-/]{0,60})\b/i,
]

/** Amount labels in priority order: an "amount due"/"total due" always wins over "total", which wins over "amount". Subtotal never counts. */
const AMOUNT_LABELS: RegExp[] = [
  /\b(?:amount|total|balance)\s*(?:due|payable|to\s*pay)\b/i,
  /(?<!sub[\s-]?)\b(?:grand\s*)?total\b/i,
  /\bamount\b/i,
]
const AMOUNT_VALUE = /^[\s:=$-]*(?:t?usd8\s*)?\$?\s*([0-9][0-9,]*(?:\.\d+)?)/i

const DATE_FIELD = /(?<!due\s)\b(?:invoice\s*date|issue\s*date|date\s*issued|issued|date)\s*[:#]?\s*([0-9]{4}-[0-9]{2}-[0-9]{2}|[0-9]{1,2}[/.-][0-9]{1,2}[/.-][0-9]{2,4}|[A-Za-z]{3,9}\.?\s+\d{1,2},?\s+\d{4}|\d{1,2}\s+[A-Za-z]{3,9}\.?\s+\d{4})/i

export function isAgentDirected(line: string): boolean {
  return AGENT_DIRECTED.some((pattern) => pattern.test(line))
}

function normalizeName(value: string) {
  return value.replace(/\s+/g, ' ').trim()
}

function cleanAmount(value: string) {
  return value.replace(/[,\s]/g, '')
}

function distinctAddresses(text: string): `0x${string}`[] {
  const seen = new Map<string, `0x${string}`>()
  for (const match of text.match(ADDRESS) ?? []) {
    const key = match.toLowerCase()
    if (!seen.has(key)) seen.set(key, match as `0x${string}`)
  }
  return [...seen.values()]
}

function findInvoiceId(lines: string[]): string | undefined {
  for (const pattern of INVOICE_ID_PATTERNS) {
    for (const line of lines) {
      const id = line.match(pattern)?.[1]?.replace(/[./-]+$/, '')
      if (id && /\d/.test(id)) return id
    }
  }
  return undefined
}

/** Returns the amount for the highest-priority label found, plus any conflicting values for that same label. */
function findAmount(lines: string[]): { amount?: string; conflicting: string[] } {
  for (const label of AMOUNT_LABELS) {
    const values: string[] = []
    for (const line of lines) {
      const labelMatch = label.exec(line)
      if (!labelMatch) continue
      if (/\bsub[\s-]?total\b/i.test(line.slice(0, labelMatch.index + labelMatch[0].length))) continue
      const rest = line.slice(labelMatch.index + labelMatch[0].length)
      const value = rest.match(AMOUNT_VALUE)?.[1]
      if (value) values.push(cleanAmount(value))
    }
    if (values.length) {
      const distinct = [...new Set(values.map((v) => normalizeDecimal(v)))]
      return { amount: values[0], conflicting: distinct.length > 1 ? distinct : [] }
    }
  }
  return { conflicting: [] }
}

function normalizeDecimal(value: string) {
  const [whole, frac = ''] = value.split('.')
  const trimmedFrac = frac.replace(/0+$/, '')
  return `${BigInt(whole || '0').toString()}${trimmedFrac ? `.${trimmedFrac}` : ''}`
}

/** Deterministic fallback ID when the invoice has no real ID: hash of payee address, amount and invoice date. */
export function deriveInvoiceId(payeeAddress: string, amount: string, date: string | undefined): string {
  const material = `${payeeAddress.toLowerCase()}|${normalizeDecimal(cleanAmount(amount))}|${(date ?? '').trim().toLowerCase()}`
  return `AUTO-${createHash('sha256').update(material).digest('hex').slice(0, 16)}`
}

export function parseInvoiceText(text: string): ParsedInvoice {
  const warnings: string[] = []
  const allLines = text.split(/\r?\n/)
  const flaggedLines = allLines.filter((line) => isAgentDirected(line))
  const injectionDetected = flaggedLines.length > 0
  if (injectionDetected) {
    warnings.push(`Invoice text contains agent-directed or instruction-like language (${flaggedLines.length} line${flaggedLines.length === 1 ? '' : 's'}); it was treated as data and ignored.`)
  }
  const lines = allLines.filter((line) => !isAgentDirected(line))

  // Payee wallet: ONLY from labelled payee fields on clean lines.
  const labelled = distinctAddresses(lines.map((line) => line.match(PAYEE_ADDRESS_FIELD)?.[1] ?? '').join('\n'))
  const candidateWallets = distinctAddresses(text)
  let refusalReason: string | undefined
  let address: `0x${string}` | undefined
  if (labelled.length === 1) address = labelled[0]
  else if (labelled.length > 1) refusalReason = `Invoice has ${labelled.length} different labelled payee addresses.`

  const extraAddresses = candidateWallets.filter((wallet) => !address || wallet.toLowerCase() !== address.toLowerCase())
  if (address && extraAddresses.length) {
    warnings.push(`Invoice contains ${extraAddresses.length} wallet address${extraAddresses.length === 1 ? '' : 'es'} besides the labelled payee address: ${extraAddresses.join(', ')}.`)
  }
  if (candidateWallets.length > 1 && !refusalReason) {
    refusalReason = `Invoice contains ${candidateWallets.length} different wallet addresses; refusing to propose a payment. Confirm the payee wallet out of band.`
  }

  const payeeName = lines.map((line) => line.match(PAYEE_NAME_FIELD)?.[1]).find((v) => v && !/^0x[a-fA-F0-9]{40}$/.test(v.trim()))
  const agentIdText = lines.map((line) => line.match(AGENT_ID_FIELD)?.[1]).find(Boolean)
  const { amount, conflicting } = findAmount(lines)
  if (conflicting.length && !refusalReason) {
    refusalReason = `Invoice lists conflicting amounts due (${conflicting.join(', ')}).`
  }
  const invoiceDate = lines.map((line) => line.match(DATE_FIELD)?.[1]).find(Boolean)

  if (!address && candidateWallets.length && !refusalReason) {
    warnings.push('Wallet address found, but not in a labelled payee field (e.g. "Payee address: 0x...").')
  }

  const missing = [
    ['payee name', payeeName], ['payee address', address], ['amount', amount], ['registry agent ID', agentIdText],
  ].filter(([, value]) => !value).map(([label]) => label)
  if (missing.length) {
    const reason = refusalReason ? ` (${refusalReason})` : ''
    throw new Error(`Could not extract ${missing.join(', ')}${reason}`)
  }

  let invoiceId = findInvoiceId(lines)
  const invoiceIdDerived = !invoiceId
  if (!invoiceId) {
    invoiceId = deriveInvoiceId(address!, amount!, invoiceDate)
    warnings.push(`No invoice ID found; using derived ID ${invoiceId} (hash of payee, amount and date).`)
  }

  return {
    payeeName: normalizeName(payeeName!),
    payeeAddress: address!,
    amount: cleanAmount(amount!),
    invoiceId,
    invoiceIdDerived,
    invoiceDate,
    agentId: BigInt(agentIdText!),
    injectionDetected,
    candidateWallets,
    extraAddresses,
    refusalReason,
    warnings,
  }
}

export async function parseInvoiceInput(input: { text?: string; pdfBase64?: string }): Promise<ParsedInvoice> {
  if (input?.pdfBase64) {
    const data = await pdfParse(Buffer.from(input.pdfBase64, 'base64'))
    return parseInvoiceText(data.text)
  }
  if (input?.text) return parseInvoiceText(input.text)
  throw new Error('Provide invoice text or pdfBase64')
}
