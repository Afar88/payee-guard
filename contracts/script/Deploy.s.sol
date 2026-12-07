// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

import "forge-std/Script.sol";
import "../src/PayeeGuard.sol";

contract DeployPayeeGuard is Script {
    function run() external returns (PayeeGuard guard) {
        IERC20 token = IERC20(vm.envOr("TUSD8_ADDRESS", address(0x456569838f1d43009A91ebA4263147Afd7233483)));
        IIdentityRegistry registry = IIdentityRegistry(vm.envOr("IDENTITY_REGISTRY", address(0xF45E7f39Caba1d2055f613970575a7e7069636Be)));
        vm.broadcast();
        guard = new PayeeGuard(token, registry);
    }
}
