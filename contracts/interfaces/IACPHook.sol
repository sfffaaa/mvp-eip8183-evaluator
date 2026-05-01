// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/utils/introspection/IERC165.sol";

interface IACPHook is IERC165 {
    /// @notice Called before a hookable function executes
    /// @param jobId The job being acted on
    /// @param selector The 4-byte selector of the function being called
    /// @param data ABI-encoded arguments of the function call
    /// @dev Revert to block the action
    function beforeAction(uint256 jobId, bytes4 selector, bytes calldata data) external;

    /// @notice Called after a hookable function executes
    /// @param jobId The job being acted on
    /// @param selector The 4-byte selector of the function being called
    /// @param data ABI-encoded arguments of the function call
    /// @dev Revert to rollback the entire transaction
    function afterAction(uint256 jobId, bytes4 selector, bytes calldata data) external;
}
