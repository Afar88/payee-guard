export const payeeGuardAbi = [
  { type: 'function', name: 'verdict', stateMutability: 'view', inputs: [{ name: 'payeeName', type: 'string' }, { name: 'wallet', type: 'address' }, { name: 'agentId', type: 'uint256' }], outputs: [{ type: 'uint8' }] },
  { type: 'function', name: 'payInvoice', stateMutability: 'nonpayable', inputs: [{ name: 'invoiceId', type: 'bytes32' }, { name: 'payeeName', type: 'string' }, { name: 'wallet', type: 'address' }, { name: 'agentId', type: 'uint256' }, { name: 'amount', type: 'uint256' }], outputs: [] },
  { type: 'function', name: 'paidInvoices', stateMutability: 'view', inputs: [{ type: 'bytes32' }], outputs: [{ type: 'bool' }] },
] as const
