// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

interface IERC20 {
    function transfer(address to, uint256 amount) external returns (bool);
}

interface IIdentityRegistry {
    function ownerOf(uint256 agentId) external view returns (address);
    function getAgentWallet(uint256 agentId) external view returns (address);
}

contract PayeeGuard {
    enum Verdict { NoMatch, CloseMatch, Match }

    struct PayeeRule {
        bytes32 nameHash;
        address wallet;
        uint256 agentId;
        bool active;
    }

    struct PayeeInput {
        string name;
        address wallet;
        uint256 agentId;
    }

    address public owner;
    IERC20 public immutable token;
    IIdentityRegistry public immutable registry;

    address public agent;
    uint256 public dailyCap;
    uint256 public invoiceCap;
    uint64 public expiry;
    bool public sessionActive;

    PayeeRule[] private payees;
    mapping(bytes32 => bool) public paidInvoices;
    mapping(uint256 => uint256) public spentByDay;

    event AgentSessionSet(address indexed agent, uint256 dailyCap, uint256 invoiceCap, uint64 expiry);
    event AgentRevoked(address indexed agent);
    event PayeeUpserted(bytes32 indexed nameHash, address indexed wallet, uint256 indexed agentId);
    event PayeeRemoved(bytes32 indexed nameHash, address indexed wallet);
    event Paid(bytes32 indexed invoiceId, address indexed payee, uint256 amount, Verdict verdict);
    event PaymentBlocked(bytes32 indexed invoiceId, address indexed payee, uint256 amount, Verdict verdict, string reason);
    event OwnershipTransferred(address indexed previousOwner, address indexed newOwner);

    /// @dev A wallet is a lookalike ("near-miss") of an approved wallet when at least NEAR_MISS_MATCHES of its
    ///      first EDGE_NIBBLES hex characters, or of its last EDGE_NIBBLES hex characters, match in position.
    uint256 internal constant EDGE_NIBBLES = 6;
    uint256 internal constant NEAR_MISS_MATCHES = 4;

    modifier onlyOwner() {
        require(msg.sender == owner, "not owner");
        _;
    }

    constructor(IERC20 token_, IIdentityRegistry registry_) {
        owner = msg.sender;
        emit OwnershipTransferred(address(0), msg.sender);
        token = token_;
        registry = registry_;
    }

    function transferOwnership(address next) external onlyOwner {
        require(next != address(0), "zero owner");
        emit OwnershipTransferred(owner, next);
        owner = next;
    }

    function configureSession(address agent_, uint256 dailyCap_, uint256 invoiceCap_, uint64 expiry_, PayeeInput[] calldata initialPayees) external onlyOwner {
        require(agent_ != address(0), "zero agent");
        require(expiry_ > block.timestamp, "expiry past");
        require(dailyCap_ > 0 && invoiceCap_ > 0, "zero cap");
        agent = agent_;
        dailyCap = dailyCap_;
        invoiceCap = invoiceCap_;
        expiry = expiry_;
        sessionActive = true;
        delete payees;
        for (uint256 i = 0; i < initialPayees.length; i++) _upsertPayee(initialPayees[i]);
        emit AgentSessionSet(agent_, dailyCap_, invoiceCap_, expiry_);
    }

    function revokeAgent() external onlyOwner {
        sessionActive = false;
        emit AgentRevoked(agent);
    }

    function upsertPayee(string calldata name, address wallet, uint256 agentId) external onlyOwner {
        _upsertPayee(PayeeInput(name, wallet, agentId));
    }

    function removePayee(uint256 index) external onlyOwner {
        require(index < payees.length, "bad index");
        PayeeRule memory old = payees[index];
        payees[index] = payees[payees.length - 1];
        payees.pop();
        emit PayeeRemoved(old.nameHash, old.wallet);
    }

    function payeeCount() external view returns (uint256) { return payees.length; }

    function payeeAt(uint256 index) external view returns (PayeeRule memory) { return payees[index]; }

    function verdict(string calldata payeeName, address wallet, uint256 agentId) public view returns (Verdict) {
        bytes32 nameHash = keccak256(abi.encodePacked(_normalize(payeeName)));
        bool close;
        for (uint256 i = 0; i < payees.length; i++) {
            PayeeRule memory rule = payees[i];
            if (!rule.active) continue;
            if (rule.nameHash == nameHash && rule.wallet == wallet && rule.agentId == agentId) {
                return registryMatches(agentId, wallet) ? Verdict.Match : Verdict.CloseMatch;
            }
            if (rule.nameHash == nameHash && rule.wallet != wallet) close = true;
            if (_copiesEdge(wallet, rule.wallet)) close = true;
        }
        return close ? Verdict.CloseMatch : Verdict.NoMatch;
    }

    function registryMatches(uint256 agentId, address wallet) public view returns (bool) {
        try registry.getAgentWallet(agentId) returns (address verified) {
            if (verified == wallet) return true;
        } catch {}
        try registry.ownerOf(agentId) returns (address agentOwner) {
            if (agentOwner == wallet) return true;
        } catch {}
        return false;
    }

    /// @notice Pays an invoice only on an exact Match. Caller, expiry, idempotency and cap checks revert.
    ///         A non-Match verdict does NOT revert: it emits PaymentBlocked and returns false without paying
    ///         or recording anything, so the block is visible on-chain. Returns true when paid.
    function payInvoice(bytes32 invoiceId, string calldata payeeName, address wallet, uint256 agentId, uint256 amount) external returns (bool paid) {
        require(sessionActive && msg.sender == agent, "agent inactive");
        require(block.timestamp <= expiry, "agent expired");
        require(!paidInvoices[invoiceId], "invoice paid");
        require(amount > 0 && amount <= invoiceCap, "invoice cap");
        uint256 day = block.timestamp / 1 days;
        require(spentByDay[day] + amount <= dailyCap, "daily cap");
        Verdict result = verdict(payeeName, wallet, agentId);
        if (result != Verdict.Match) {
            // No state change: paidInvoices and spentByDay stay untouched and no tokens move.
            emit PaymentBlocked(invoiceId, wallet, amount, result, "payee not exact match");
            return false;
        }
        paidInvoices[invoiceId] = true;
        spentByDay[day] += amount;
        require(token.transfer(wallet, amount), "token transfer failed");
        emit Paid(invoiceId, wallet, amount, result);
        return true;
    }

    function recoverToken(address to, uint256 amount) external onlyOwner {
        require(to != address(0), "zero receiver");
        require(token.transfer(to, amount), "token transfer failed");
    }

    function _upsertPayee(PayeeInput memory input) internal {
        require(input.wallet != address(0), "zero payee");
        bytes32 nameHash = keccak256(abi.encodePacked(_normalize(input.name)));
        for (uint256 i = 0; i < payees.length; i++) {
            if (payees[i].nameHash == nameHash) {
                payees[i] = PayeeRule(nameHash, input.wallet, input.agentId, true);
                emit PayeeUpserted(nameHash, input.wallet, input.agentId);
                return;
            }
        }
        payees.push(PayeeRule(nameHash, input.wallet, input.agentId, true));
        emit PayeeUpserted(nameHash, input.wallet, input.agentId);
    }

    function _normalize(string memory value) internal pure returns (string memory) {
        bytes memory input = bytes(value);
        bytes memory output = new bytes(input.length);
        uint256 length;
        bool spacing;
        for (uint256 i = 0; i < input.length; i++) {
            bytes1 c = input[i];
            if (c >= 0x41 && c <= 0x5a) c = bytes1(uint8(c) + 32);
            if (c == 0x20 || c == 0x09 || c == 0x0a || c == 0x0d) {
                if (length > 0) spacing = true;
                continue;
            }
            if (spacing) output[length++] = 0x20;
            spacing = false;
            output[length++] = c;
        }
        assembly { mstore(output, length) }
        return string(output);
    }

    /// @dev Compares the first 6 and last 6 hex characters of two wallets (an identical wallet also counts). Flags a near-miss when
    ///      4 or more of the first 6, or 4 or more of the last 6, match in position (covers exact first/last-4
    ///      vanity copies and one- or two-character typos).
    function _copiesEdge(address a, address b) internal pure returns (bool) {
        uint160 x = uint160(a);
        uint160 y = uint160(b);
        uint256 firstMatches;
        uint256 lastMatches;
        for (uint256 i = 0; i < EDGE_NIBBLES; i++) {
            if (((x >> (156 - i * 4)) & 0xf) == ((y >> (156 - i * 4)) & 0xf)) firstMatches++;
            if (((x >> (i * 4)) & 0xf) == ((y >> (i * 4)) & 0xf)) lastMatches++;
        }
        return firstMatches >= NEAR_MISS_MATCHES || lastMatches >= NEAR_MISS_MATCHES;
    }
}
