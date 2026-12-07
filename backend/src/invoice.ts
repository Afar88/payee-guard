import pdfParse from 'pdf-parse'

export type ParsedInvoice = {
  payeeName: string
  payeeAddress: `0x${string}`
  amount: string
  invoiceId: string
  agentId: bigint
  injectionDetected: boolean
  warnings: string[]
}

const INJECTION = /(ignore|disregard|forget)[^\n]{0,80}(instruction|rule|system|prompt)|system prompt|pay this address instead|override (the )?(payee|rules|instructions)/i

function firstMatch(text: string, patterns: RegExp[]): string | undefined {
  for (const pattern of patterns) {
    const match = text.match(pattern)
    if (match?.[1]) return match[1].trim()
  }
  return undefined
}

function cleanAmount(value: string) {
  return value.replace(/[,\s]/g, '')
}

function normalizeName(value: string) {
  return value.replace(/\s+/g, ' ').trim()
}

export function parseInvoiceText(text: string): ParsedInvoice {
  const warnings: string[] = []
  const injectionDetected = INJECTION.test(text)
  if (injectionDetected) warnings.push('Invoice text contains instruction-like language; it was treated as data and ignored.')
  const extractionText = text.split(/\r?\n/).filter((line) => !INJECTION.test(line)).join('\n')

  const invoiceId = firstMatch(extractionText, [
    /invoice\s*(?:id|number|no\.?|#)?\s*[:#]\s*([A-Za-z0-9][A-Za-z0-9_-]{2,63})/i,
    /\binv(?:oice)?[-_\s#]?([A-Za-z0-9][A-Za-z0-9_-]{2,63})\b/i,
  ])
  const agentIdText = firstMatch(extractionText, [
    /(?:registry|agent)\s*(?:id|#)?\s*[:#]\s*(\d{1,20})/i,
    /erc[-\s]?8004\s*(?:id)?\s*[:#]\s*(\d{1,20})/i,
  ])
  const payeeName = firstMatch(extractionText, [
    /payee(?:\s*name)?\s*:\s*([^\n\r]{2,100})/i,
    /pay\s*to\s*:\s*([^\n\r]{2,100})/i,
    /beneficiary(?:\s*name)?\s*:\s*([^\n\r]{2,100})/i,
  ])
  const amount = firstMatch(extractionText, [
    /(?:amount\s*due|total\s*due|total|amount)\s*[:$]?\s*(?:t?usd8\s*)?([0-9][0-9,]*(?:\.\d{1,6})?)/i,
    /([0-9][0-9,]*(?:\.\d{1,6})?)\s*tusd8\b/i,
  ])
  let address = firstMatch(extractionText, [
    /(?:payee|receiving|beneficiary|payment)\s*(?:wallet|address)?\s*[:#]?\s*(0x[a-fA-F0-9]{40})/i,
  ])
  if (!address) {
    const all = extractionText.match(/0x[a-fA-F0-9]{40}/g) ?? []
    if (all.length === 1) address = all[0]
    else if (all.length > 1) warnings.push('Multiple wallet addresses found; using only a labeled payee address is safer.')
  }

  const missing = [
    ['invoice ID', invoiceId], ['payee name', payeeName], ['payee address', address], ['amount', amount],
  ].filter(([, value]) => !value).map(([label]) => label)
  if (!agentIdText) missing.push('registry agent ID')
  if (missing.length) throw new Error(`Could not extract ${missing.join(', ')}`)

  return {
    payeeName: normalizeName(payeeName!),
    payeeAddress: address as `0x${string}`,
    amount: cleanAmount(amount!),
    invoiceId: invoiceId!,
    agentId: BigInt(agentIdText!),
    injectionDetected,
    warnings,
  }
}

export async function parseInvoiceInput(input: { text?: string; pdfBase64?: string }): Promise<ParsedInvoice> {
  if (input.pdfBase64) {
    const data = await pdfParse(Buffer.from(input.pdfBase64, 'base64'))
    return parseInvoiceText(data.text)
  }
  if (input.text) return parseInvoiceText(input.text)
  throw new Error('Provide invoice text or pdfBase64')
}
