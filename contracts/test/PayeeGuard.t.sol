// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "forge-std/Test.sol";
import "../src/PayeeGuard.sol";

contract MockToken {
    mapping(address => uint256) public balanceOf;
    function mint(address to, uint256 amount) external { balanceOf[to] += amount; }
    function transfer(address to, uint256 amount) external returns (bool) {
        require(balanceOf[msg.sender] >= amount, "balance");
        balanceOf[msg.sender] -= amount;
        balanceOf[to] += amount;
        return true;
    }
}

contract MockRegistry {
    mapping(uint256 => address) public wallets;
    mapping(uint256 => address) public owners;
    function setAgent(uint256 id, address wallet, address owner_) external { wallets[id] = wallet; owners[id] = owner_; }
    function getAgentWallet(uint256 id) external view returns (address) { return wallets[id]; }
    function ownerOf(uint256 id) external view returns (address) { return owners[id]; }
}

contract PayeeGuardTest is Test {
    MockToken token;
    MockRegistry registry;
    PayeeGuard guard;
    address owner = address(this);
    address agent = address(0xA6E47);
    address payee = 0x1234567890AbcdEF1234567890aBcdef12345678;
    address attacker = 0x1234567890aBCDEF1234567890AbCDef99999999;
    bytes32 invoice = keccak256("INV-001");

    function setUp() public {
        token = new MockToken();
        registry = new MockRegistry();
        guard = new PayeeGuard(IERC20(address(token)), IIdentityRegistry(address(registry)));
        registry.setAgent(7, payee, address(0xdead));
        PayeeGuard.PayeeInput[] memory inputs = new PayeeGuard.PayeeInput[](1);
        inputs[0] = PayeeGuard.PayeeInput("Acme Ltd", payee, 7);
        guard.configureSession(agent, 150e6, 100e6, uint64(block.timestamp + 1 days), inputs);
        token.mint(address(guard), 150e6);
    }

    function testExactMatchPaysOnceAndIdempotency() public {
        vm.prank(agent);
        guard.payInvoice(invoice, "  ACME   LTD ", payee, 7, 50e6);
        assertEq(token.balanceOf(payee), 50e6);
        assertTrue(guard.paidInvoices(invoice));
        vm.expectRevert(bytes("invoice paid"));
        vm.prank(agent);
        guard.payInvoice(invoice, "Acme Ltd", payee, 7, 50e6);
    }

    function testInvoiceCapBlocks() public {
        vm.expectRevert(bytes("invoice cap"));
        vm.prank(agent);
        guard.payInvoice(invoice, "Acme Ltd", payee, 7, 101e6);
    }

    function testDailyCapBlocks() public {
        vm.prank(agent);
        guard.payInvoice(invoice, "Acme Ltd", payee, 7, 100e6);
        vm.expectRevert(bytes("daily cap"));
        vm.prank(agent);
        guard.payInvoice(keccak256("INV-002"), "Acme Ltd", payee, 7, 100e6);
    }

    function testDailyCapResetsNextDay() public {
        vm.prank(agent);
        guard.payInvoice(invoice, "Acme Ltd", payee, 7, 100e6);
        vm.warp(block.timestamp + 1 days);
        vm.prank(agent);
        guard.payInvoice(keccak256("INV-002"), "Acme Ltd", payee, 7, 50e6);
        assertEq(token.balanceOf(payee), 150e6);
    }

    function testNonAgentCannotPay() public {
        vm.expectRevert(bytes("agent inactive"));
        vm.prank(address(0xBAD));
        guard.payInvoice(invoice, "Acme Ltd", payee, 7, 1e6);
    }

    function testExpiryBlocks() public {
        vm.warp(block.timestamp + 2 days);
        vm.expectRevert(bytes("agent expired"));
        vm.prank(agent);
        guard.payInvoice(invoice, "Acme Ltd", payee, 7, 1e6);
    }

    function testRevokeBlocksInstantly() public {
        guard.revokeAgent();
        vm.expectRevert(bytes("agent inactive"));
        vm.prank(agent);
        guard.payInvoice(invoice, "Acme Ltd", payee, 7, 1e6);
    }

    function testNameMatchWrongAddressIsCloseAndBlocked() public {
        assertEq(uint256(guard.verdict("Acme Ltd", attacker, 7)), uint256(PayeeGuard.Verdict.CloseMatch));
        vm.expectEmit(true, true, false, true, address(guard));
        emit PayeeGuard.PaymentBlocked(invoice, attacker, 1e6, PayeeGuard.Verdict.CloseMatch, "payee not exact match");
        vm.prank(agent);
        bool paid = guard.payInvoice(invoice, "Acme Ltd", attacker, 7, 1e6);
        assertFalse(paid);
        _assertNothingRecorded(attacker);
    }

    /// M4: a blocked verdict returns (no revert) so PaymentBlocked stays on-chain, and records nothing:
    /// the same invoice can still be paid to the right payee afterwards, and the daily cap is untouched.
    function testBlockedAttemptLeavesNoStateAndRealInvoiceStillPays() public {
        vm.recordLogs();
        vm.prank(agent);
        assertFalse(guard.payInvoice(invoice, "Acme Ltd", attacker, 7, 100e6));
        Vm.Log[] memory logs = vm.getRecordedLogs();
        assertEq(logs.length, 1);
        assertEq(logs[0].topics[0], PayeeGuard.PaymentBlocked.selector);
        _assertNothingRecorded(attacker);
        vm.prank(agent);
        assertTrue(guard.payInvoice(invoice, "Acme Ltd", payee, 7, 100e6));
        assertEq(token.balanceOf(payee), 100e6);
    }

    function testExactMatchEmitsPaid() public {
        vm.expectEmit(true, true, false, true, address(guard));
        emit PayeeGuard.Paid(invoice, payee, 1e6, PayeeGuard.Verdict.Match);
        vm.prank(agent);
        assertTrue(guard.payInvoice(invoice, "Acme Ltd", payee, 7, 1e6));
    }

    function testCapChecksStillRevertBeforeVerdict() public {
        vm.expectRevert(bytes("invoice cap"));
        vm.prank(agent);
        guard.payInvoice(invoice, "Acme Ltd", attacker, 7, 101e6);
    }

    function _assertNothingRecorded(address wallet) internal view {
        assertFalse(guard.paidInvoices(invoice));
        assertEq(guard.spentByDay(block.timestamp / 1 days), 0);
        assertEq(token.balanceOf(wallet), 0);
        assertEq(token.balanceOf(address(guard)), 150e6);
    }

    function testLookalikeAddressIsCloseAndBlocked() public view {
        address lookalike = 0x1234567890abcdEF1234567890ABcdef12399999;
        assertEq(uint256(guard.verdict("Unknown", lookalike, 999)), uint256(PayeeGuard.Verdict.CloseMatch));
    }

    // L5: first 6 / last 6 hex characters, near-misses flagged. Approved payee is 0x123456...345678.
    function testLookalikeLastSixCopied() public view {
        address copy = 0xaBCdEf0000000000000000000000000000345678;
        assertEq(uint256(guard.verdict("Unknown", copy, 999)), uint256(PayeeGuard.Verdict.CloseMatch));
    }

    function testLookalikeNearMissPrefixTypo() public view {
        // first 6 = 12345 + "9": 5 of 6 match
        address typo = 0x1234590000000000000000000000000000000000;
        assertEq(uint256(guard.verdict("Unknown", typo, 999)), uint256(PayeeGuard.Verdict.CloseMatch));
    }

    function testLookalikeNearMissSuffixTwoTypos() public view {
        // last 6 = "3x5x78" -> 4 of 6 match
        address typo = 0xfEdcBA00000000000000000000000000003A5b78;
        assertEq(uint256(guard.verdict("Unknown", typo, 999)), uint256(PayeeGuard.Verdict.CloseMatch));
    }

    function testThreeOfSixIsNotFlagged() public view {
        // first 6 = "123FFF" (3 match), last 6 = "000000" (0 match)
        address unrelated = 0x123fFf0000000000000000000000000000000000;
        assertEq(uint256(guard.verdict("Unknown", unrelated, 999)), uint256(PayeeGuard.Verdict.NoMatch));
    }

    // L6
    function testTransferOwnershipEmitsEvent() public {
        address next = address(0xB0B);
        vm.expectEmit(true, true, false, false, address(guard));
        emit PayeeGuard.OwnershipTransferred(owner, next);
        guard.transferOwnership(next);
        assertEq(guard.owner(), next);
        vm.expectRevert(bytes("not owner"));
        guard.revokeAgent();
    }

    function testTransferOwnershipRejectsZeroAndNonOwner() public {
        vm.expectRevert(bytes("zero owner"));
        guard.transferOwnership(address(0));
        vm.expectRevert(bytes("not owner"));
        vm.prank(address(0xBAD));
        guard.transferOwnership(address(0xBAD));
    }

    function testNoMatchBlocked() public {
        address nobody = 0x9999999999999999999999999999999999999999;
        assertEq(uint256(guard.verdict("Unknown", nobody, 999)), uint256(PayeeGuard.Verdict.NoMatch));
        vm.expectEmit(true, true, false, true, address(guard));
        emit PayeeGuard.PaymentBlocked(invoice, nobody, 1e6, PayeeGuard.Verdict.NoMatch, "payee not exact match");
        vm.prank(agent);
        assertFalse(guard.payInvoice(invoice, "Unknown", nobody, 999, 1e6));
        _assertNothingRecorded(nobody);
    }

    function testRegistryMismatchCannotPay() public {
        registry.setAgent(7, address(0xbeef), address(0xdead));
        assertEq(uint256(guard.verdict("Acme Ltd", payee, 7)), uint256(PayeeGuard.Verdict.CloseMatch));
    }

    function testOwnerFallbackRegistryMatch() public {
        registry.setAgent(7, address(0), payee);
        assertEq(uint256(guard.verdict("Acme Ltd", payee, 7)), uint256(PayeeGuard.Verdict.Match));
    }
}
