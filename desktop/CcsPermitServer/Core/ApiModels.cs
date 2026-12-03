using System.Text.Json;
using System.Text.Json.Serialization;

namespace CcsPermitServer.Core;

public sealed record ApiError(string? Error);
public sealed record ApiResult(bool Ok, string? Model = null, string? ModelName = null, string[]? Restarting = null);
public sealed record HealthResponse(
    bool Ok,
    string[]? CrashLooping,
    string? State,
    [property: JsonPropertyName("event_loop_lag_ms")] EventLoopLag? EventLoopLagMs = null,
    [property: JsonPropertyName("aggregates_age_ms")] double? AggregatesAgeMs = null,
    [property: JsonPropertyName("aggregates_stale")] bool? AggregatesStale = null,
    [property: JsonPropertyName("worker_runtime_path")] string? WorkerRuntimePath = null,
    [property: JsonPropertyName("worker_runtime_warning")] string? WorkerRuntimeWarning = null);

public sealed record ControllerStatus(
    string? State,
    bool Verification,
    GuardStatus? Guard,
    string? AiModel,
    string? AiModelName,
    AiModelMismatch? DevinModelMismatch,
    MemoryStatus? Memory,
    MemoryLimits? Limits,
    VerificationProgress? VerificationProgress,
    OrchestratorStatus? Orchestrator,
    WorkerStatus[]? Workers,
    AiModelSession[]? AiModelSessions,
    string? UpdatedAt,
    [property: JsonPropertyName("event_loop_lag_ms")] EventLoopLag? EventLoopLagMs = null,
    [property: JsonPropertyName("aggregates_age_ms")] double? AggregatesAgeMs = null,
    [property: JsonPropertyName("aggregates_stale")] bool? AggregatesStale = null);

public sealed record GuardStatus(int? Level);
public sealed record EventLoopLag(double? P99, double? Max);
public sealed record AiModelMismatch(long? T, string? Detail);
public sealed record AiModelSession(string? Worker, int? Session, string? Model, string? ModelName, bool Alive);

public sealed record WorkerStatus(
    string Name,
    string? Group,
    string? Status,
    int? Pid,
    bool Alive,
    double? RssMb,
    int? Restarts,
    int? RecentRestarts,
    bool CrashLooping,
    string? CrashError,
    Heartbeat? LastHeartbeat,
    WorkerEvent? LastEvent);

public sealed record Heartbeat(int? Pid, string? State, string? Item, string? At);
public sealed record WorkerEvent(JsonElement? T, string? Stage, string? Detail);

public sealed record MemoryStatus(
    double? AvailableGb,
    double? FreeZeroGb,
    double? TotalGb,
    double? CommitUsedGb,
    double? CommitLimitGb,
    double? CommitHeadroomGb,
    double? FleetRssGb,
    double? CpuPct,
    MemoryHistory[]? History);

public sealed record MemoryHistory(long T, double? AvailableGb, double? FreeGb, double? CommitHeadroomGb, double? FleetGb);

public sealed record VerificationProgress(
    JurisdictionCounts? Jurisdictions,
    OfficeCounts? Offices,
    PromotionCounts? Promotions,
    EtaCounts? Eta,
    [property: JsonPropertyName("jurisdiction_completions")] JurisdictionCompletions? JurisdictionCompletions = null);

public sealed record JurisdictionCompletions(
    [property: JsonPropertyName("per_hour")] double? PerHour,
    [property: JsonPropertyName("gained_last_hour")] int? GainedLastHour);

public sealed record OrchestratorStatus(
    bool? Enabled,
    Dictionary<string, double>? Targets,
    Dictionary<string, double>? Depths,
    Dictionary<string, OrchestratorUnit>? Units);

public sealed record OrchestratorUnit(double? Target, double? Live, double? Wanted, string? Kind);

public sealed record JurisdictionCounts(int? AllVerified, int? SomeVerified, int? NoneVerified, int? NoOffices);
public sealed record OfficeCounts(int? Total, int? StaffVerified, int? NeedsVerification, int? NeedsReview, int? NeedsRecheck, int? ExistsUnproven);
public sealed record PromotionCounts(int? LastHour, [property: JsonPropertyName("last_24h")] int? Last24h);
public sealed record EtaCounts(int? NeedsVerification, double? PromotionsPerHour, double? Hours);

public sealed record ModelCatalog(
    string Current,
    ModelInfo? CurrentDetail,
    string? FetchedAt,
    bool Stale,
    ModelFamily[] Families);

public sealed record ModelFamily(
    string Id,
    string Name,
    string[]? Aliases,
    ModelInfo[] Models,
    string? Tier = null,
    string? Maker = null,
    string? Summary = null,
    bool NewNotReviewed = false);
public sealed record ModelInfo(
    string Id,
    string Name,
    string? Context,
    bool Free,
    ModelPricing? Pricing,
    string? PricingText,
    string? Effort = null);
public sealed record ModelPricing(decimal? Input, [property: JsonPropertyName("cached_input")] decimal? CachedInput, decimal? Output);
public sealed record ModelSelection(string Model, bool ConfirmPaid);
public sealed record ModelOptionResult(bool Ok, string? Model, string? ModelName, string[]? Restarting);

public sealed record CoverageResponse(CoverageArea[] Areas);
public sealed record CoverageArea(
    string Code,
    string Abbr,
    string Name,
    string Country,
    string Region,
    bool Enabled,
    string Status,
    CoverageCounts? Counts);
public sealed record CoverageCounts(int? Jurisdictions, int? Offices, int? Verified);
public sealed record CoverageUpdate(string Area, bool Enabled);

public sealed record EventsResponse(ServerEvent[] Events, int Limit, bool Truncated);
public sealed record ProcessesResponse(ProcessInfo[] Processes, ProcessTotals? Totals, double? ProcessesAgeMs);
public sealed record ProcessInfo(
    int Pid,
    int ParentPid,
    string Name,
    string Image,
    double CpuPercent,
    long WorkingSetBytes,
    long PrivateBytes,
    string? Started,
    string? Status);
public sealed record ProcessTotals(int ProcessCount, long WorkingSetBytes, long PrivateBytes, double CpuPercent);
public sealed record ServerEvent(JsonElement? T, string? Worker, string? Stage, bool? Ok, string? Detail, string? Address);


public sealed record ReviewQueueResponse(
    string? At,
    int Total,
    int Offset,
    int Limit,
    ReviewQueueCounts? Counts,
    string? EmptyMessage,
    ReviewQueueItem[]? Items,
    string? Error = null);

public sealed record ReviewQueueCounts(
    int? FailedReview,
    int? Recycling,
    int? AwaitingAdjudication,
    int? AwaitingRecycle,
    int? StrikeLimited,
    int? Tracked);

public sealed record ReviewQueueItem(
    string Id,
    string? OfficeKey,
    string? LocalityId,
    ReviewJurisdiction? Jurisdiction,
    ReviewOffice? Office,
    ReviewStateInfo? Review,
    ReviewResearch? Research,
    ReviewAdjudication? Adjudication,
    ReviewOffice[]? SiblingOffices);

public sealed record ReviewJurisdiction(string? Name, string? State, string? County, string? Type);
public sealed record ReviewOffice(
    string? Id,
    string? Name,
    string[]? Roles,
    string? Status,
    string? Phone,
    string? Email,
    string? Address,
    string? WebsiteUrl,
    string? PermittingUrl,
    string[]? UnprovenRoles,
    string[]? AutoVerificationGaps);

public sealed record ReviewStateInfo(
    string? State,
    string? PlainReason,
    string[]? FailureReasons,
    string[]? MissingRoles,
    int? VerificationAttempts,
    int? RecycleCount,
    string? RecycleOutcome,
    string? LastFailedAt,
    string? LastEvaluatedAt,
    ReviewHistoryItem[]? History);

public sealed record ReviewHistoryItem(string? At, string? Event, int? Round, string? Source, string? BoostId, string? Text);

public sealed record ReviewResearch(string? ProfileId, string? ProfileName, string[]? OfficialUrls, ReviewEvidence[]? Entries);
public sealed record ReviewEvidence(
    string? Role,
    string? OfficeName,
    string? Label,
    string? VerificationStatus,
    string? OfficialSourceUrl,
    string? ResponsibilityQuote,
    string? DelegationQuote,
    string? ServiceArea,
    string? Applicability,
    string? Notes);

public sealed record ReviewAdjudication(
    string? Verdict,
    string? Action,
    bool Confirmed,
    int? Attempts,
    string[]? RolesResolved,
    string? ProofExpectation,
    string[]? Errors,
    string? At);

public sealed record ReviewFeedbackRequest(string LocalityId, string? OfficeId, string? OfficeName, string? OfficeKey, string Text);
public sealed record ReviewFeedbackResponse(bool Ok, string? Id, string? State, string? Message, string? Error);

public sealed record ActivitySummaryResponse(
    string? At,
    string? Window,
    int? ResearchAttempts,
    int? UsableEvidenceFound,
    int? AiExtractionsAccepted,
    int? JudgeVerdictsAnswered,
    int? JudgeStaleDiscards,
    int? AdjudicationsDone,
    int? AdjudicationsReconciled,
    long? AiInputCharsLastHour,
    long? AiInputTokensEstLastHour,
    int? AiBatchesLastHour,
    int? OfficesVerified,
    [property: JsonPropertyName("promotions_last_24h")] int? PromotionsLast24h,
    int? ItemsRecycled,
    int? ItemsRecyclingNow,
    int? ItemsHeldCurrent,
    int? ReviewFailedCurrent,
    int? WorkerActions,
    int? Errors,
    int? EventCount,
    Dictionary<string, int>? TopStages,
    ActivityExplanations? Explanations,
    string? Error = null);

public sealed record ActivityExplanations(string? Promotions, string? Recycling);

public sealed record ActivitySeriesResponse(
    string? At,
    string? Window,
    int? BucketMinutes,
    ActivitySeriesBucket[]? Buckets,
    ActivitySeriesTotals? Totals,
    string? Error = null);

public sealed record ActivitySeriesBucket(
    long T,
    int? ResearchOutcomes,
    int? UsableEvidence,
    int? AiExtractionsAccepted,
    int? OfficesVerified,
    int? RecyclingSettled);

public sealed record ActivitySeriesTotals(
    int? ResearchOutcomes,
    int? UsableEvidence,
    int? AiExtractionsAccepted,
    int? OfficesVerified,
    int? RecyclingSettled);

public static class EventTimes
{
    public static DateTimeOffset? EventTime(JsonElement? value)
    {
        if (value is not JsonElement element) return null;
        if (element.ValueKind == JsonValueKind.Number && element.TryGetInt64(out var milliseconds))
            return DateTimeOffset.FromUnixTimeMilliseconds(milliseconds);
        if (element.ValueKind == JsonValueKind.String &&
            DateTimeOffset.TryParse(element.GetString(), null, System.Globalization.DateTimeStyles.RoundtripKind, out var parsed))
            return parsed;
        return null;
    }
}

public sealed record LimitsUpdate(double? ReserveGb, double? FleetBudgetGb);
public sealed record LimitsResponse(bool Ok, MemoryLimits? Limits);
public sealed record MemoryLimits(double? ReserveGb, double? FleetBudgetGb);
