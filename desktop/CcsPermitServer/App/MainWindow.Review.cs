using System.Globalization;
using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using CcsPermitServer.Core;

namespace CcsPermitServer.App;

public partial class MainWindow
{
    private ReviewQueueResponse? _reviewQueue;
    private DateTime _lastReviewRefresh;
    private readonly HashSet<string> _sentReviewFeedback = new(StringComparer.Ordinal);
    private TextBlock? ReviewSummaryText { get; set; }
    private TextBlock? ReviewStatusText { get; set; }
    private StackPanel? ReviewListPanel { get; set; }

    private void BuildReview()
    {
        ReviewPanel.Children.Clear();
        var intro = Card();
        intro.Children.Add(Heading("Review — only when the automatic pipeline is stuck"));
        intro.Children.Add(Muted("Researchers and verifiers retry failed offices automatically. An office appears here only after those guided rounds still could not prove who handles a required permit role. Your note is sent back as research guidance, not as a manual override."));
        ReviewSummaryText = Muted("Checking the review queue…");
        ReviewSummaryText.Margin = new Thickness(0, 10, 0, 0);
        intro.Children.Add(ReviewSummaryText);
        ReviewPanel.Children.Add(intro);

        ReviewStatusText = Muted("");
        ReviewStatusText.Margin = new Thickness(2, 0, 0, 8);
        ReviewPanel.Children.Add(ReviewStatusText);
        ReviewListPanel = new StackPanel();
        ReviewPanel.Children.Add(ReviewListPanel);
    }

    private async Task RefreshReviewAsync(bool force = false)
    {
        if (!_online) return;
        if (!force && DateTime.UtcNow - _lastReviewRefresh < TimeSpan.FromSeconds(10)) return;
        try
        {
            _reviewQueue = await _api.GetReviewQueueAsync(200);
            _lastReviewRefresh = DateTime.UtcNow;
            RenderReviewQueue();
        }
        catch (Exception ex)
        {
            if (ReviewStatusText is not null) ReviewStatusText.Text = $"Review queue unavailable: {ex.Message}";
        }
    }

    private void RenderReviewQueue()
    {
        if (ReviewListPanel is null || _reviewQueue is null) return;
        ReviewListPanel.Children.Clear();
        var counts = _reviewQueue.Counts;
        if (ReviewSummaryText is not null)
        {
            ReviewSummaryText.Text = counts is null
                ? $"{_reviewQueue.Total:N0} office(s) need your help"
                : $"{_reviewQueue.Total:N0} need your help · {counts.Recycling ?? 0:N0} automatically recycling · {counts.AwaitingAdjudication ?? 0:N0} awaiting AI adjudication";
        }
        if (ReviewStatusText is not null)
        {
            ReviewStatusText.Text = string.IsNullOrWhiteSpace(_reviewQueue.Error)
                ? $"Updated {DateTime.Now:t}. Feedback goes straight into the next research round."
                : $"Queue warning: {_reviewQueue.Error}";
        }

        var items = _reviewQueue.Items ?? [];
        if (items.Length == 0)
        {
            var empty = Card();
            empty.Children.Add(Heading("Nothing needs your help"));
            empty.Children.Add(Muted(_reviewQueue.EmptyMessage ?? "Nothing needs your help — the automatic pipeline is handling everything."));
            ReviewListPanel.Children.Add(empty);
            return;
        }

        foreach (var item in items) ReviewListPanel.Children.Add(BuildReviewItemCard(item));
    }

    private CardBorder BuildReviewItemCard(ReviewQueueItem item)
    {
        var card = Card();
        var jurisdiction = string.Join(", ", new[] { item.Jurisdiction?.Name, item.Jurisdiction?.State }.Where(x => !string.IsNullOrWhiteSpace(x)));
        var officeName = item.Office?.Name ?? "Unknown office";
        var head = new DockPanel { Margin = new Thickness(0, 0, 0, 5) };
        var title = new TextBlock
        {
            Text = $"{jurisdiction} — {officeName}",
            FontSize = 17,
            FontWeight = FontWeights.SemiBold,
            TextWrapping = TextWrapping.Wrap,
        };
        DockPanel.SetDock(title, Dock.Left);
        head.Children.Add(title);
        var state = new TextBlock
        {
            Text = _sentReviewFeedback.Contains(item.Id) ? "sent back to research" : "needs your guidance",
            Foreground = _sentReviewFeedback.Contains(item.Id) ? HealthyBrush() : WarnBrush(),
            FontWeight = FontWeights.SemiBold,
            HorizontalAlignment = HorizontalAlignment.Right,
            Margin = new Thickness(12, 2, 0, 0),
        };
        DockPanel.SetDock(state, Dock.Right);
        head.Children.Add(state);
        card.Children.Add(head);

        var roles = item.Review?.MissingRoles ?? item.Office?.Roles ?? [];
        card.Children.Add(Muted($"Missing proof for: {string.Join(", ", roles.Select(FriendlyRoleName))}{(item.Jurisdiction?.County is string county && county.Length > 0 ? $" · {county}" : "")}"));
        card.Children.Add(new TextBlock
        {
            Text = item.Review?.PlainReason ?? "The automatic verifier could not prove this office.",
            Foreground = SecondaryBrush(),
            TextWrapping = TextWrapping.Wrap,
            Margin = new Thickness(0, 8, 0, 8),
        });

        var details = new Expander
        {
            Header = "Evidence, failure reasons, history, and researched URLs",
            Foreground = SecondaryBrush(),
            Margin = new Thickness(0, 2, 0, 8),
        };
        details.Content = BuildReviewDetails(item);
        card.Children.Add(details);

        var alreadySent = _sentReviewFeedback.Contains(item.Id);
        card.Children.Add(Muted("What should researchers look for? Examples: the correct office or provider name, an ordinance/resolution/minutes document, whether a county or regional authority handles this, or a page they keep missing."));
        var input = new TextBox
        {
            MinHeight = 68,
            MaxHeight = 110,
            AcceptsReturn = true,
            TextWrapping = TextWrapping.Wrap,
            VerticalScrollBarVisibility = ScrollBarVisibility.Auto,
            Margin = new Thickness(0, 5, 0, 7),
            IsEnabled = !alreadySent,
        };
        var send = NewButton(alreadySent ? "Sent back" : "Send to research");
        send.IsEnabled = !alreadySent;
        send.HorizontalAlignment = HorizontalAlignment.Left;
        send.Click += async (_, _) => await SendReviewFeedbackAsync(item, input, send);
        card.Children.Add(input);
        card.Children.Add(send);
        return card;
    }

    private static string FriendlyRoleName(string role) => role switch
    {
        "sign_permit" => "sign permits",
        "zoning" => "zoning approval",
        "building" => "building permits",
        "electrical" or "electrical_permit" => "electrical permits",
        "electrical_inspection" => "electrical inspection",
        "right_of_way" => "right-of-way permits",
        "historic_review" => "historic review",
        "planning" => "planning review",
        "transportation" => "transportation review",
        _ => role.Replace('_', ' '),
    };

    private UIElement BuildReviewDetails(ReviewQueueItem item)
    {
        var panel = new StackPanel { Margin = new Thickness(0, 6, 0, 2) };
        void AddSection(string title, string? body)
        {
            if (string.IsNullOrWhiteSpace(body)) return;
            panel.Children.Add(new TextBlock { Text = title, FontWeight = FontWeights.SemiBold, Foreground = SecondaryBrush(), Margin = new Thickness(0, 7, 0, 2) });
            panel.Children.Add(new TextBlock { Text = body, Foreground = DimBrush(), TextWrapping = TextWrapping.Wrap, FontSize = 12 });
        }

        AddSection("Why verification failed", string.Join("\n", (item.Review?.FailureReasons ?? []).Select(r => $"• {r}")));
        if (item.Review is not null)
        {
            AddSection("Attempts and recycling", $"Verification attempts recorded: {item.Review.VerificationAttempts ?? 0}. Guided recycling rounds completed: {item.Review.RecycleCount ?? 0}. Last evaluated: {FormatReviewTime(item.Review.LastEvaluatedAt)}.");
            AddSection("History", string.Join("\n", (item.Review.History ?? []).Select(h => $"• {FormatReviewTime(h.At)} — {h.Event?.Replace('_', ' ')}{(h.Round is int round ? $" round {round}" : "")}{(string.IsNullOrWhiteSpace(h.Source) ? "" : $" ({h.Source})")}")));
        }
        if (item.Adjudication is not null)
        {
            AddSection("AI adjudication", $"{item.Adjudication.Verdict ?? "unknown"} / {item.Adjudication.Action ?? "no action"}{(string.IsNullOrWhiteSpace(item.Adjudication.ProofExpectation) ? "" : $"\nProof requested: {item.Adjudication.ProofExpectation}")}");
        }
        var evidence = item.Research?.Entries ?? [];
        foreach (var entry in evidence.Take(8))
        {
            var bits = new List<string>();
            if (!string.IsNullOrWhiteSpace(entry.Role)) bits.Add($"Role: {FriendlyRoleName(entry.Role)}");
            if (!string.IsNullOrWhiteSpace(entry.OfficeName)) bits.Add($"Research names: {entry.OfficeName}");
            if (!string.IsNullOrWhiteSpace(entry.ResponsibilityQuote)) bits.Add($"Quote: “{entry.ResponsibilityQuote}”");
            if (!string.IsNullOrWhiteSpace(entry.ServiceArea)) bits.Add($"Service area: {entry.ServiceArea}");
            if (!string.IsNullOrWhiteSpace(entry.OfficialSourceUrl)) bits.Add($"URL: {entry.OfficialSourceUrl}");
            AddSection("Researched evidence", string.Join("\n", bits));
        }
        AddSection("Official URLs researched", string.Join("\n", item.Research?.OfficialUrls ?? []));
        var contact = new List<string>();
        if (!string.IsNullOrWhiteSpace(item.Office?.Phone)) contact.Add($"Phone: {item.Office.Phone}");
        if (!string.IsNullOrWhiteSpace(item.Office?.Email)) contact.Add($"Email: {item.Office.Email}");
        if (!string.IsNullOrWhiteSpace(item.Office?.Address)) contact.Add($"Address: {item.Office.Address}");
        AddSection("Current office record", string.Join("\n", contact));
        if (panel.Children.Count == 0)
            panel.Children.Add(Muted("No detailed evidence context was available from the local mirror yet."));
        return panel;
    }

    private static string FormatReviewTime(string? value) =>
        DateTimeOffset.TryParse(value, CultureInfo.InvariantCulture, DateTimeStyles.AssumeUniversal, out var time)
            ? time.ToLocalTime().ToString("g", CultureInfo.CurrentCulture)
            : "not yet";

    private async Task SendReviewFeedbackAsync(ReviewQueueItem item, TextBox input, Button send)
    {
        var text = input.Text.Trim();
        if (text.Length < 3)
        {
            ShowToast("Add guidance first", "Tell researchers what to look for before sending.", false);
            return;
        }
        send.IsEnabled = false;
        send.Content = "Sending…";
        try
        {
            var response = await _api.PostReviewFeedbackAsync(new ReviewFeedbackRequest(
                item.LocalityId ?? string.Empty,
                item.Office?.Id,
                item.Office?.Name,
                item.OfficeKey ?? item.Id,
                text));
            _sentReviewFeedback.Add(item.Id);
            input.IsEnabled = false;
            send.Content = "Sent back";
            ShowToast("Sent back to research", response.Message ?? "The next research round will use your guidance.");
            RenderReviewQueue();
        }
        catch (Exception ex)
        {
            send.Content = "Send to research";
            send.IsEnabled = true;
            ShowToast("Feedback failed", ex.Message, false);
        }
    }
}
