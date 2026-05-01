// SPDX-License-Identifier: MIT
pragma solidity ^0.8.20;

import "@openzeppelin/contracts/token/ERC20/IERC20.sol";
import "@openzeppelin/contracts/token/ERC20/utils/SafeERC20.sol";
import "@openzeppelin/contracts/utils/ReentrancyGuard.sol";
import "@openzeppelin/contracts/utils/introspection/IERC165.sol";
import "./interfaces/IAgenticCommerce.sol";
import "./interfaces/IACPHook.sol";

contract AgenticCommerce is IAgenticCommerce, ReentrancyGuard {
    using SafeERC20 for IERC20;

    IERC20 public immutable paymentToken;

    uint256 private _jobCounter;
    mapping(uint256 => Job) private _jobs;

    constructor(address token) {
        require(token != address(0), "ACP: token required");
        paymentToken = IERC20(token);
    }

    // ─── Modifiers ────────────────────────────────────────────────────────────

    modifier onlyClient(uint256 jobId) {
        require(msg.sender == _jobs[jobId].client, "ACP: not client");
        _;
    }

    modifier onlyClientOrHook(uint256 jobId) {
        require(
            msg.sender == _jobs[jobId].client || msg.sender == _jobs[jobId].hook,
            "ACP: not client or hook"
        );
        _;
    }

    modifier inStatus(uint256 jobId, JobStatus expected) {
        require(_jobs[jobId].status == expected, "ACP: wrong status");
        _;
    }

    // ─── Core Functions ───────────────────────────────────────────────────────

    function createJob(
        address provider,
        address evaluator,
        uint256 expiredAt,
        string calldata description,
        address hook
    ) external override returns (uint256 jobId) {
        require(evaluator != address(0), "ACP: evaluator required");
        require(expiredAt > block.timestamp, "ACP: expiredAt in past");

        if (hook != address(0)) {
            require(
                IERC165(hook).supportsInterface(type(IACPHook).interfaceId),
                "ACP: hook must implement IACPHook"
            );
        }

        _jobCounter++;
        jobId = _jobCounter;

        _jobs[jobId] = Job({
            id: jobId,
            client: msg.sender,
            provider: provider,
            evaluator: evaluator,
            hook: hook,
            description: description,
            budget: 0,
            expiredAt: expiredAt,
            status: JobStatus.Open
        });

        emit JobCreated(jobId, msg.sender, evaluator);
    }

    function setProvider(uint256 jobId, address provider)
        external
        override
        nonReentrant
        onlyClientOrHook(jobId)
        inStatus(jobId, JobStatus.Open)
    {
        require(_jobs[jobId].provider == address(0), "ACP: provider already set");
        require(provider != address(0), "ACP: provider required");

        bytes memory hookData = abi.encode(jobId, provider);
        _callBeforeHook(jobId, IAgenticCommerce.setProvider.selector, hookData);
        _jobs[jobId].provider = provider;
        emit ProviderSet(jobId, provider);
        _callAfterHook(jobId, IAgenticCommerce.setProvider.selector, hookData);
    }

    /// @dev The hook address is allowed because the client explicitly registered it at job
    ///      creation. BiddingHook uses this to atomically set provider and budget in acceptBid().
    function setBudget(uint256 jobId, uint256 amount)
        external
        override
        nonReentrant
        inStatus(jobId, JobStatus.Open)
    {
        Job storage job = _jobs[jobId];
        require(
            msg.sender == job.client || msg.sender == job.provider || msg.sender == job.hook,
            "ACP: not client or provider"
        );
        require(amount > 0, "ACP: budget must be > 0");

        bytes memory hookData = abi.encode(jobId, amount);
        _callBeforeHook(jobId, IAgenticCommerce.setBudget.selector, hookData);
        job.budget = amount;
        emit BudgetSet(jobId, amount);
        _callAfterHook(jobId, IAgenticCommerce.setBudget.selector, hookData);
    }

    // ─── Hook Helpers ─────────────────────────────────────────────────────────

    function _callBeforeHook(uint256 jobId, bytes4 selector, bytes memory data) internal {
        _callHook(jobId, true, selector, data);
    }

    function _callAfterHook(uint256 jobId, bytes4 selector, bytes memory data) internal {
        _callHook(jobId, false, selector, data);
    }

    function _callHook(uint256 jobId, bool before, bytes4 selector, bytes memory data) internal {
        address hook = _jobs[jobId].hook;
        if (hook == address(0)) return;
        if (before) {
            IACPHook(hook).beforeAction(jobId, selector, data);
        } else {
            IACPHook(hook).afterAction(jobId, selector, data);
        }
    }

    // ─── View ─────────────────────────────────────────────────────────────────

    function getJob(uint256 jobId) external view override returns (Job memory) {
        return _jobs[jobId];
    }

    function fund(uint256 jobId, uint256 expectedBudget)
        external
        override
        nonReentrant
        onlyClient(jobId)
        inStatus(jobId, JobStatus.Open)
    {
        Job storage job = _jobs[jobId];
        require(job.budget > 0, "ACP: budget not set");
        require(job.budget == expectedBudget, "ACP: budget mismatch");
        require(job.provider != address(0), "ACP: provider not set");

        bytes memory hookData = abi.encode(jobId, expectedBudget);
        _callBeforeHook(jobId, IAgenticCommerce.fund.selector, hookData);
        paymentToken.safeTransferFrom(msg.sender, address(this), job.budget);
        job.status = JobStatus.Funded;
        emit JobFunded(jobId, job.budget);
        _callAfterHook(jobId, IAgenticCommerce.fund.selector, hookData);
    }

    function submit(uint256 jobId, string calldata deliverable)
        external
        override
        nonReentrant
        inStatus(jobId, JobStatus.Funded)
    {
        Job storage job = _jobs[jobId];
        require(msg.sender == job.provider, "ACP: not provider");

        bytes memory hookData = abi.encode(jobId, deliverable);
        _callBeforeHook(jobId, IAgenticCommerce.submit.selector, hookData);
        job.status = JobStatus.Submitted;
        emit JobSubmitted(jobId, deliverable);
        _callAfterHook(jobId, IAgenticCommerce.submit.selector, hookData);
    }
    function complete(uint256 jobId, bytes32 reason)
        external
        override
        nonReentrant
    {
        Job storage job = _jobs[jobId];
        require(msg.sender == job.evaluator, "ACP: not evaluator");
        require(
            job.status == JobStatus.Funded || job.status == JobStatus.Submitted,
            "ACP: wrong status"
        );

        bytes memory hookData = abi.encode(jobId, reason);
        _callBeforeHook(jobId, IAgenticCommerce.complete.selector, hookData);
        job.status = JobStatus.Completed;
        emit JobCompleted(jobId, msg.sender, reason);

        uint256 amount = job.budget;
        job.budget = 0;
        address providerAddr = job.provider;
        emit PaymentReleased(jobId, providerAddr, amount);
        paymentToken.safeTransfer(providerAddr, amount);

        _callAfterHook(jobId, IAgenticCommerce.complete.selector, hookData);
    }

    function reject(uint256 jobId, bytes32 reason)
        external
        override
        nonReentrant
    {
        Job storage job = _jobs[jobId];

        bytes memory hookData = abi.encode(jobId, reason);
        if (job.status == JobStatus.Open) {
            require(msg.sender == job.client, "ACP: not authorized to reject");
            _callBeforeHook(jobId, IAgenticCommerce.reject.selector, hookData);
            job.status = JobStatus.Rejected;
            emit JobRejected(jobId, msg.sender, reason);
            _callAfterHook(jobId, IAgenticCommerce.reject.selector, hookData);
        } else if (job.status == JobStatus.Funded || job.status == JobStatus.Submitted) {
            require(msg.sender == job.evaluator, "ACP: not authorized to reject");
            _callBeforeHook(jobId, IAgenticCommerce.reject.selector, hookData);
            job.status = JobStatus.Rejected;
            emit JobRejected(jobId, msg.sender, reason);
            _refundClient(jobId);
            _callAfterHook(jobId, IAgenticCommerce.reject.selector, hookData);
        } else {
            revert("ACP: wrong status");
        }
    }

    function _refundClient(uint256 jobId) private {
        Job storage job = _jobs[jobId];
        uint256 amount = job.budget;
        if (amount == 0) return;
        job.budget = 0;
        address clientAddr = job.client;
        emit Refunded(jobId, clientAddr, amount);
        paymentToken.safeTransfer(clientAddr, amount);
    }

    /// @dev Permissionless by design: anyone can trigger expiry once the deadline passes.
    ///      This ensures funds are never locked. Only the client receives the refund.
    function claimRefund(uint256 jobId) external override nonReentrant {
        Job storage job = _jobs[jobId];
        require(block.timestamp > job.expiredAt, "ACP: not expired");
        require(
            job.status == JobStatus.Open ||
            job.status == JobStatus.Funded ||
            job.status == JobStatus.Submitted,
            "ACP: already terminal"
        );

        job.status = JobStatus.Expired;
        emit JobExpired(jobId);

        _refundClient(jobId);
    }
}
