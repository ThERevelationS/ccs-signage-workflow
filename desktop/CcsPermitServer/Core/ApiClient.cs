using System.Net;
using System.Net.Http.Json;
using System.Text.Json;

namespace CcsPermitServer.Core;

public sealed class ApiException(HttpStatusCode statusCode, string message) : Exception(message)
{
    public HttpStatusCode StatusCode { get; } = statusCode;
}

public sealed class ApiClient : IDisposable
{
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web)
    {
        PropertyNameCaseInsensitive = true,
        PropertyNamingPolicy = JsonNamingPolicy.SnakeCaseLower,
    };

    private readonly HttpClient _http;

    public ApiClient(string baseUrl)
    {
        _http = new HttpClient
        {
            BaseAddress = new Uri(baseUrl.TrimEnd('/') + "/", UriKind.Absolute),
            Timeout = TimeSpan.FromSeconds(5),
        };
    }

    public Task<ControllerStatus> GetStatusAsync(CancellationToken cancellationToken = default) =>
        GetAsync<ControllerStatus>("status", cancellationToken);

    public Task<HealthResponse> GetHealthAsync(CancellationToken cancellationToken = default) =>
        GetAsync<HealthResponse>("health", cancellationToken);

    public Task<ProcessesResponse> GetProcessesAsync(CancellationToken cancellationToken = default) =>
        GetAsync<ProcessesResponse>("processes", cancellationToken);

    public Task<ModelCatalog> GetModelsAsync(CancellationToken cancellationToken = default) =>
        GetAsync<ModelCatalog>("models", cancellationToken);

    public Task<ModelCatalog> RefreshModelsAsync(CancellationToken cancellationToken = default) =>
        PostAsync<object, ModelCatalog>("models/refresh", new { }, cancellationToken);

    public Task<ModelOptionResult> SelectModelAsync(string model, bool confirmPaid, CancellationToken cancellationToken = default) =>
        PostAsync<ModelSelection, ModelOptionResult>("ai-model", new(model, confirmPaid), cancellationToken);

    public Task<CoverageResponse> GetCoverageAsync(CancellationToken cancellationToken = default) =>
        GetAsync<CoverageResponse>("coverage", cancellationToken);

    public Task<CoverageArea> UpdateCoverageAsync(string area, bool enabled, CancellationToken cancellationToken = default) =>
        PostAsync<CoverageUpdate, CoverageArea>("coverage", new(area, enabled), cancellationToken);

    public Task<EventsResponse> GetEventsAsync(int limit = 200, CancellationToken cancellationToken = default) =>
        GetAsync<EventsResponse>($"events?limit={Math.Clamp(limit, 1, 500)}", cancellationToken);

    public Task<ReviewQueueResponse> GetReviewQueueAsync(int limit = 200, int offset = 0, CancellationToken cancellationToken = default) =>
        GetAsync<ReviewQueueResponse>($"review-queue?limit={Math.Clamp(limit, 1, 500)}&offset={Math.Max(0, offset)}", cancellationToken);

    public Task<ReviewFeedbackResponse> PostReviewFeedbackAsync(ReviewFeedbackRequest request, CancellationToken cancellationToken = default) =>
        PostAsync<ReviewFeedbackRequest, ReviewFeedbackResponse>("review-feedback", request, cancellationToken);

    public Task<ActivitySummaryResponse> GetActivitySummaryAsync(CancellationToken cancellationToken = default) =>
        GetAsync<ActivitySummaryResponse>("activity-summary", cancellationToken);

    public Task<ActivitySeriesResponse> GetActivitySeriesAsync(CancellationToken cancellationToken = default) =>
        GetAsync<ActivitySeriesResponse>("activity-series", cancellationToken);

    public Task<ApiResult> StartAsync(CancellationToken cancellationToken = default) =>
        PostAsync<object, ApiResult>("start", new { }, cancellationToken);

    public Task<ApiResult> PauseAsync(CancellationToken cancellationToken = default) =>
        PostAsync<object, ApiResult>("pause", new { }, cancellationToken);

    public Task<ApiResult> ResumeAsync(CancellationToken cancellationToken = default) =>
        PostAsync<object, ApiResult>("resume", new { }, cancellationToken);

    public Task<ApiResult> StopAsync(CancellationToken cancellationToken = default) =>
        PostAsync<object, ApiResult>("stop", new { }, cancellationToken);

    public Task<ApiResult> SetVerificationAsync(bool enabled, CancellationToken cancellationToken = default) =>
        PostAsync<VerificationRequest, ApiResult>("verification", new(enabled), cancellationToken);

    public Task<ApiResult> SetWorkerAsync(string name, string action, CancellationToken cancellationToken = default) =>
        PostAsync<WorkerRequest, ApiResult>("worker", new(name, action), cancellationToken);

    public Task<LimitsResponse> SetLimitsAsync(LimitsUpdate limits, CancellationToken cancellationToken = default) =>
        PostAsync<LimitsUpdate, LimitsResponse>("limits", limits, cancellationToken);

    public Task<JsonElement> PostControlAsync(string path, object body, CancellationToken cancellationToken = default) =>
        PostAsync<object, JsonElement>(path, body, cancellationToken);

    private async Task<T> GetAsync<T>(string path, CancellationToken cancellationToken)
    {
        for (var attempt = 0; ; attempt++)
        {
            try
            {
                using var response = await _http.GetAsync(path, cancellationToken);
                return await ReadAsync<T>(response, cancellationToken);
            }
            catch (HttpRequestException) when (attempt < 2)
            {
                await Task.Delay(TimeSpan.FromMilliseconds(250 * (1 << attempt)), cancellationToken);
            }
            catch (TaskCanceledException) when (!cancellationToken.IsCancellationRequested && attempt < 2)
            {
                await Task.Delay(TimeSpan.FromMilliseconds(250 * (1 << attempt)), cancellationToken);
            }
        }
    }

    private async Task<TResponse> PostAsync<TRequest, TResponse>(string path, TRequest request, CancellationToken cancellationToken)
    {
        using var response = await _http.PostAsJsonAsync(path, request, JsonOptions, cancellationToken);
        return await ReadAsync<TResponse>(response, cancellationToken);
    }

    private static async Task<T> ReadAsync<T>(HttpResponseMessage response, CancellationToken cancellationToken)
    {
        if (!response.IsSuccessStatusCode)
        {
            var body = await response.Content.ReadAsStringAsync(cancellationToken);
            string message = $"Controller returned HTTP {(int)response.StatusCode}";
            try
            {
                message = JsonSerializer.Deserialize<ApiError>(body, JsonOptions)?.Error ?? message;
            }
            catch (JsonException) { }

            throw new ApiException(response.StatusCode, message);
        }

        var result = await response.Content.ReadFromJsonAsync<T>(JsonOptions, cancellationToken);
        return result ?? throw new ApiException(response.StatusCode, "Controller returned an empty response.");
    }

    public void Dispose() => _http.Dispose();

    private sealed record VerificationRequest(bool On);
    private sealed record WorkerRequest(string Name, string Action);
}
