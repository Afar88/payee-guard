export const payeeGuardAbi = [
  { type: 'function', name: 'verdict', stateMutability: 'view', inputs: [{ name: 'payeeName', type: 'string' }, { name: 'wallet', type: 'address' }, { name: 'agentId', type: 'uint256' }], outputs: [{ type: 'uint8' }] },
  { type: 'function', name: 'payInvoice', stateMutability: 'nonpayable', inputs: [{ name: 'invoiceId', type: 'bytes32' }, { name: 'payeeName', type: 'string' }, { name: 'wallet', type: 'address' }, { name: 'agentId', type: 'uint256' }, { name: 'amount', type: 'uint256' }], outputs: [{ name: 'paid', type: 'bool' }] },
  { type: 'function', name: 'paidInvoices', stateMutability: 'view', inputs: [{ type: 'bytes32' }], outputs: [{ type: 'bool' }] },
  { type: 'function', name: 'invoiceCap', stateMutability: 'view', inputs: [], outputs: [{ type: 'uint256' }] },
  { type: 'function', name: 'dailyCap', stateMutability: 'view', inputs: [], outputs: [{ type: 'uint256' }] },
  { type: 'function', name: 'expiry', stateMutability: 'view', inputs: [], outputs: [{ type: 'uint64' }] },
  { type: 'function', name: 'sessionActive', stateMutability: 'view', inputs: [], outputs: [{ type: 'bool' }] },
  { type: 'function', name: 'spentByDay', stateMutability: 'view', inputs: [{ type: 'uint256' }], outputs: [{ type: 'uint256' }] },
  { type: 'function', name: 'owner', stateMutability: 'view', inputs: [], outputs: [{ type: 'address' }] },
  {
    type: 'function', name: 'configureSession', stateMutability: 'nonpayable', outputs: [],
    inputs: [
      { name: 'agent_', type: 'address' }, { name: 'dailyCap_', type: 'uint256' }, { name: 'invoiceCap_', type: 'uint256' }, { name: 'expiry_', type: 'uint64' },
      { name: 'initialPayees', type: 'tuple[]', components: [{ name: 'name', type: 'string' }, { name: 'wallet', type: 'address' }, { name: 'agentId', type: 'uint256' }] },
    ],
  },
  { type: 'event', name: 'Paid', inputs: [{ name: 'invoiceId', type: 'bytes32', indexed: true }, { name: 'payee', type: 'address', indexed: true }, { name: 'amount', type: 'uint256', indexed: false }, { name: 'verdict', type: 'uint8', indexed: false }] },
  { type: 'event', name: 'PaymentBlocked', inputs: [{ name: 'invoiceId', type: 'bytes32', indexed: true }, { name: 'payee', type: 'address', indexed: true }, { name: 'amount', type: 'uint256', indexed: false }, { name: 'verdict', type: 'uint8', indexed: false }, { name: 'reason', type: 'string', indexed: false }] },
] as const
