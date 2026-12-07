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
        // daily cap is 1000 in setup only to isolate invoice cap? adjust below in separate setup not needed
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
        vm.expectRevert(bytes("payee not exact match"));
        vm.prank(agent);
        guard.payInvoice(invoice, "Acme Ltd", attacker, 7, 1e6);
    }

    function testLookalikeAddressIsCloseAndBlocked() public {
        address lookalike = 0x1234567890abcdEF1234567890ABcdef12399999;
        assertEq(uint256(guard.verdict("Unknown", lookalike, 999)), uint256(PayeeGuard.Verdict.CloseMatch));
    }

    function testNoMatchBlocked() public {
        address nobody = 0x9999999999999999999999999999999999999999;
        assertEq(uint256(guard.verdict("Unknown", nobody, 999)), uint256(PayeeGuard.Verdict.NoMatch));
        vm.expectRevert(bytes("payee not exact match"));
        vm.prank(agent);
        guard.payInvoice(invoice, "Unknown", nobody, 999, 1e6);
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
