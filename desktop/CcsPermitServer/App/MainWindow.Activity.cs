using System.Windows;
using System.Windows.Controls;
using System.Windows.Media;
using CcsPermitServer.Core;

namespace CcsPermitServer.App;

public partial class MainWindow
{
    private ActivitySummaryResponse? _activitySummary;
    private ActivitySeriesResponse? _activitySeries;
    private WrapPanel? ActivityRollupPanel { get; set; }
    private TextBlock? ActivityRollupNote { get; set; }

    private CardBorder BuildActivityRollupCard()
    {
        var card = Card();
        card.Children.Add(Heading("Last hour — plain-language rollup"));
        card.Children.Add(Muted("These counters explain what the fleet accomplished in the last hour. Research attempts are crawl/search passes; usable evidence means official text researchers could use; AI extraction accepted means the model found evidence that passed validation."));
        ActivityRollupPanel = new WrapPanel { Margin = new Thickness(0, 8, 0, 2) };
        card.Children.Add(ActivityRollupPanel);
        ActivityRollupNote = Muted("A promotion means an office advanced to VERIFIED after official-source evidence and quote checks passed — proven correct, not just found.");
        ActivityRollupNote.TextWrapping = TextWrapping.Wrap;
        ActivityRollupNote.Margin = new Thickness(0, 6, 0, 0);
        card.Children.Add(ActivityRollupNote);
        RenderActivitySummary();
        return card;
    }

    private void RenderActivitySummary()
    {
        if (ActivityRollupPanel is null) return;
        ActivityRollupPanel.Children.Clear();
        var summary = _activitySummary;
        if (summary is null)
        {
            ActivityRollupPanel.Children.Add(Muted("Waiting for the controller's activity summary…"));
            return;
        }
        if (!string.IsNullOrWhiteSpace(summary.Error))
        {
            ActivityRollupPanel.Children.Add(Muted($"Summary unavailable: {summary.Error}"));
            return;
        }

        AddActivityStat("Research attempts", summary.ResearchAttempts, "Crawl/search passes researchers completed in the last hour.");
        AddActivityStat("Usable evidence", summary.UsableEvidenceFound, "Research passes that found official role evidence researchers could use.");
        AddActivityStat("AI extracts accepted", summary.AiExtractionsAccepted, "AI extraction answers accepted by validation; rejected answers are not counted.");
        AddActivityStat("Offices verified", summary.OfficesVerified, summary.Explanations?.Promotions ?? "Promotions: offices advanced to VERIFIED after evidence checks passed — proven correct, not just found.");
        AddActivityStat("Sent back to research", summary.ItemsRecycled, summary.Explanations?.Recycling ?? "Items sent back into guided research during recycling.");
        AddActivityStat("Waiting/held now", summary.ItemsHeldCurrent, "Current offices in the internal needs-review lane. Many are still being automatically recycled or adjudicated; only final failures appear on the Review page.");
        AddActivityStat("Worker actions", summary.WorkerActions, "Scheduler, scaling, spawn, stop, restart, and orchestrator actions in the last hour.");
        AddActivityStat("Errors", summary.Errors, "Events marked failed or error-like in the last hour. Open the table below for details.", danger: (summary.Errors ?? 0) > 0);
        if (ActivityRollupNote is not null)
        {
            var verified24 = summary.PromotionsLast24h ?? 0;
            ActivityRollupNote.Text = $"{summary.Explanations?.Promotions ?? "A promotion means an office advanced to VERIFIED after evidence checks passed — proven correct, not just found."} {verified24:N0} promotion(s) in the last 24 hours.";
        }
    }

    private void AddActivityStat(string label, int? value, string tooltip, bool danger = false)
    {
        if (ActivityRollupPanel is null) return;
        var valueText = new TextBlock
        {
            Text = (value ?? 0).ToString("N0"),
            FontSize = 21,
            FontWeight = FontWeights.SemiBold,
            Foreground = danger ? DangerBrush() : (value ?? 0) > 0 ? HealthyBrush() : SecondaryBrush(),
        };
        var labelText = new TextBlock
        {
            Text = label,
            Foreground = DimBrush(),
            FontSize = 12,
            TextWrapping = TextWrapping.Wrap,
        };
        var panel = new StackPanel();
        panel.Children.Add(valueText);
        panel.Children.Add(labelText);
        var border = new Border
        {
            Width = 145,
            MinHeight = 72,
            Background = PanelRaisedBrush(),
            BorderBrush = LineBrush(),
            BorderThickness = new Thickness(1),
            CornerRadius = new CornerRadius(8),
            Padding = new Thickness(11, 8, 11, 8),
            Margin = new Thickness(0, 0, 8, 8),
            ToolTip = tooltip,
            Child = panel,
        };
        ActivityRollupPanel.Children.Add(border);
    }
}
