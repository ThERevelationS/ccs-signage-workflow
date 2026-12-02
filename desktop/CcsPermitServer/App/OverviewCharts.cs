using System.Globalization;
using System.Windows;
using System.Windows.Media;
using CcsPermitServer.Core;

namespace CcsPermitServer.App;

/// <summary>
/// Shared drawing helpers for the small custom Overview charts. The app has
/// intentionally no charting package dependency; these controls render simple,
/// dense operational graphics directly.
/// </summary>
public abstract class OverviewChartElement : FrameworkElement
{
    protected static readonly Brush TextBrush = FrozenBrush("#FFF1F5F9");
    protected static readonly Brush SecondaryBrush = FrozenBrush("#FFCBD5E1");
    protected static readonly Brush DimBrush = FrozenBrush("#FF94A3B8");
    protected static readonly Brush GridBrush = FrozenBrush("#25344955");
    protected static readonly Brush LabelBackdropBrush = FrozenBrush("#D9121F31");
    protected static readonly Brush AccentBrush = FrozenBrush("#FF6366F1");
    protected static readonly Brush HealthyBrush = FrozenBrush("#FF14B8A6");
    protected static readonly Brush SkyBrush = FrozenBrush("#FF38BDF8");
    protected static readonly Brush WarnBrush = FrozenBrush("#FFF59E0B");
    protected static readonly Brush DangerBrush = FrozenBrush("#FFF43F5E");

    private static Brush FrozenBrush(string color)
    {
        var brush = new SolidColorBrush((Color)ColorConverter.ConvertFromString(color));
        brush.Freeze();
        return brush;
    }

    protected static Brush AlphaBrush(string color)
    {
        var brush = new SolidColorBrush((Color)ColorConverter.ConvertFromString(color));
        brush.Freeze();
        return brush;
    }

    protected override void OnRenderSizeChanged(SizeChangedInfo sizeInfo)
    {
        base.OnRenderSizeChanged(sizeInfo);
        InvalidateVisual();
    }

    protected FormattedText MakeText(string text, double size, Brush brush, FontWeight? weight = null)
    {
        var dpi = VisualTreeHelper.GetDpi(this).PixelsPerDip;
        return new FormattedText(
            text,
            CultureInfo.InvariantCulture,
            FlowDirection.LeftToRight,
            new Typeface(new FontFamily("Segoe UI"), FontStyles.Normal, weight ?? FontWeights.Normal, FontStretches.Normal),
            size,
            brush,
            dpi);
    }

    protected void DrawText(DrawingContext context, string text, double x, double y, double size = 11, Brush? brush = null, FontWeight? weight = null) =>
        context.DrawText(MakeText(text, size, brush ?? DimBrush, weight), new Point(x, y));

    protected void DrawRightText(DrawingContext context, string text, double rightX, double y, double size = 11, Brush? brush = null, FontWeight? weight = null)
    {
        var formatted = MakeText(text, size, brush ?? DimBrush, weight);
        context.DrawText(formatted, new Point(rightX - formatted.Width, y));
    }

    protected void DrawCenteredText(DrawingContext context, string text, double centerX, double y, double size = 11, Brush? brush = null, FontWeight? weight = null)
    {
        var formatted = MakeText(text, size, brush ?? DimBrush, weight);
        context.DrawText(formatted, new Point(centerX - formatted.Width / 2, y));
    }

    protected void DrawLabelBox(DrawingContext context, string text, double x, double y, Brush foreground, double size = 10.5)
    {
        var formatted = MakeText(text, size, foreground, FontWeights.SemiBold);
        var rect = new Rect(x - 4, y - 2, formatted.Width + 8, formatted.Height + 4);
        context.DrawRoundedRectangle(LabelBackdropBrush, null, rect, 4, 4);
        context.DrawText(formatted, new Point(x, y));
    }

    protected static Pen LinePen(Brush brush, double thickness = 1, DashStyle? dash = null)
    {
        var pen = new Pen(brush, thickness) { DashStyle = dash };
        pen.Freeze();
        return pen;
    }
}

/// <summary>
/// Minute-by-minute completion small multiples. Separate lanes are deliberate:
/// research volume is often two orders of magnitude above promotions, and a
/// log or normalized axis would hide the operational meaning from a casual user.
/// </summary>
public sealed class ThroughputChartControl : OverviewChartElement
{
    public static readonly DependencyProperty BucketsProperty = DependencyProperty.Register(
        nameof(Buckets),
        typeof(IReadOnlyList<ActivitySeriesBucket>),
        typeof(ThroughputChartControl),
        new FrameworkPropertyMetadata(null, FrameworkPropertyMetadataOptions.AffectsRender));

    public IReadOnlyList<ActivitySeriesBucket>? Buckets
    {
        get => (IReadOnlyList<ActivitySeriesBucket>?)GetValue(BucketsProperty);
        set => SetValue(BucketsProperty, value);
    }

    private sealed record LaneSpec(string Label, Func<ActivitySeriesBucket, int> Value, Brush Brush);

    protected override void OnRender(DrawingContext context)
    {
        base.OnRender(context);
        var width = ActualWidth;
        var height = ActualHeight;
        if (width < 80 || height < 80) return;

        var buckets = (Buckets ?? Array.Empty<ActivitySeriesBucket>())
            .OrderBy(bucket => bucket.T)
            .TakeLast(60)
            .ToArray();
        if (buckets.Length == 0)
        {
            DrawCenteredText(context, "Waiting for the controller's minute-by-minute activity series…", width / 2, height / 2 - 8, 12, DimBrush);
            return;
        }

        var lanes = new LaneSpec[]
        {
            new("Research outcomes", bucket => bucket.ResearchOutcomes ?? 0, AccentBrush),
            new("Offices verified", bucket => bucket.OfficesVerified ?? 0, HealthyBrush),
            new("AI extracts accepted", bucket => bucket.AiExtractionsAccepted ?? 0, SkyBrush),
            new("Recycling rounds settled", bucket => bucket.RecyclingSettled ?? 0, WarnBrush),
        };

        var columns = width >= 430 ? 2 : 1;
        var rows = (int)Math.Ceiling(lanes.Length / (double)columns);
        const double laneGap = 8;
        const double timeHeight = 17;
        var laneWidth = Math.Max(80, (width - laneGap * (columns - 1)) / columns);
        var laneHeight = Math.Max(36, (height - timeHeight - laneGap * (rows - 1)) / rows);
        var gridPen = LinePen(GridBrush, 1);

        for (var laneIndex = 0; laneIndex < lanes.Length; laneIndex++)
        {
            var lane = lanes[laneIndex];
            var column = laneIndex % columns;
            var row = laneIndex / columns;
            var x = column * (laneWidth + laneGap);
            var y = row * (laneHeight + laneGap);
            DrawLane(context, lane, buckets, x, y, laneWidth, laneHeight, gridPen);
            if (row == rows - 1) DrawTimeHints(context, x + 34, laneWidth - 40, height - 14);
        }
    }

    private void DrawLane(DrawingContext context, LaneSpec lane, ActivitySeriesBucket[] buckets, double x, double y, double width, double height, Pen gridPen)
    {
        const double gutter = 34;
        var plotX = x + gutter;
        var plotY = y + 17;
        var plotWidth = Math.Max(20, width - gutter - 7);
        var plotHeight = Math.Max(10, height - 20);
        var baseline = plotY + plotHeight;
        var values = buckets.Select(lane.Value).ToArray();
        var total = values.Sum();
        var scale = NiceCountCeiling(values.Max());

        DrawText(context, $"{lane.Label} · {total:N0}/hr", x, y, 11, SecondaryBrush, FontWeights.SemiBold);
        DrawRightText(context, $"max {scale:0}/min", x + width, y, 10, DimBrush);
        context.DrawLine(gridPen, new Point(plotX, baseline), new Point(plotX + plotWidth, baseline));
        var midY = plotY + plotHeight / 2;
        context.DrawLine(LinePen(GridBrush, 0.6, DashStyles.Dot), new Point(plotX, midY), new Point(plotX + plotWidth, midY));
        DrawRightText(context, scale.ToString("0"), plotX - 5, plotY - 4, 9.5, DimBrush);
        DrawRightText(context, "0", plotX - 5, baseline - 10, 9.5, DimBrush);

        var step = plotWidth / Math.Max(1, values.Length);
        var barWidth = Math.Max(1, step * 0.68);
        for (var i = 0; i < values.Length; i++)
        {
            var value = values[i];
            if (value <= 0) continue;
            var barHeight = Math.Max(1.5, plotHeight * value / scale);
            var barX = plotX + i * step + (step - barWidth) / 2;
            context.DrawRectangle(lane.Brush, null, new Rect(barX, baseline - barHeight, barWidth, barHeight));
        }
        if (total == 0)
            DrawCenteredText(context, "none this hour", plotX + plotWidth / 2, plotY + plotHeight / 2 - 7, 10, DimBrush);
    }

    private void DrawTimeHints(DrawingContext context, double plotX, double plotWidth, double y)
    {
        DrawText(context, "-60m", plotX, y, 9.5, DimBrush);
        DrawCenteredText(context, "-30m", plotX + plotWidth / 2, y, 9.5, DimBrush);
        DrawRightText(context, "now", plotX + plotWidth, y, 9.5, DimBrush);
    }

    private static double NiceCountCeiling(double value)
    {
        if (value <= 0) return 5;
        var step = value <= 10 ? 2 : value <= 25 ? 5 : value <= 60 ? 10 : value <= 120 ? 20 : 50;
        return Math.Ceiling(value / step) * step;
    }
}

/// <summary>
/// Thirty-minute memory chart with absolute GB scale, fleet-usage area,
/// Windows-available line, live threshold lines, endpoint labels, and legend.
/// </summary>
public sealed class MemoryChartControl : OverviewChartElement
{
    public static readonly DependencyProperty HistoryProperty = DependencyProperty.Register(
        nameof(History), typeof(IReadOnlyList<MemoryHistory>), typeof(MemoryChartControl),
        new FrameworkPropertyMetadata(null, FrameworkPropertyMetadataOptions.AffectsRender));
    public static readonly DependencyProperty ReserveGbProperty = DependencyProperty.Register(
        nameof(ReserveGb), typeof(double?), typeof(MemoryChartControl),
        new FrameworkPropertyMetadata(null, FrameworkPropertyMetadataOptions.AffectsRender));
    public static readonly DependencyProperty FleetBudgetGbProperty = DependencyProperty.Register(
        nameof(FleetBudgetGb), typeof(double?), typeof(MemoryChartControl),
        new FrameworkPropertyMetadata(null, FrameworkPropertyMetadataOptions.AffectsRender));
    public static readonly DependencyProperty TotalGbProperty = DependencyProperty.Register(
        nameof(TotalGb), typeof(double?), typeof(MemoryChartControl),
        new FrameworkPropertyMetadata(null, FrameworkPropertyMetadataOptions.AffectsRender));

    public IReadOnlyList<MemoryHistory>? History
    {
        get => (IReadOnlyList<MemoryHistory>?)GetValue(HistoryProperty);
        set => SetValue(HistoryProperty, value);
    }

    public double? ReserveGb
    {
        get => (double?)GetValue(ReserveGbProperty);
        set => SetValue(ReserveGbProperty, value);
    }

    public double? FleetBudgetGb
    {
        get => (double?)GetValue(FleetBudgetGbProperty);
        set => SetValue(FleetBudgetGbProperty, value);
    }

    public double? TotalGb
    {
        get => (double?)GetValue(TotalGbProperty);
        set => SetValue(TotalGbProperty, value);
    }

    protected override void OnRender(DrawingContext context)
    {
        base.OnRender(context);
        var width = ActualWidth;
        var height = ActualHeight;
        if (width < 120 || height < 90) return;

        var nowMs = DateTimeOffset.UtcNow.ToUnixTimeMilliseconds();
        var startMs = nowMs - 30 * 60 * 1000;
        var rows = (History ?? Array.Empty<MemoryHistory>())
            .Where(row => row.T >= startMs)
            .OrderBy(row => row.T)
            .ToArray();
        var left = width < 360 ? 34 : 40;
        var right = width < 360 ? 62 : 76;
        const double top = 23;
        const double bottom = 20;
        var plotX = left;
        var plotY = top;
        var plotWidth = Math.Max(30, width - left - right);
        var plotHeight = Math.Max(30, height - top - bottom);
        var baseline = plotY + plotHeight;

        var maxSeries = rows.SelectMany(row => new[] { row.AvailableGb, row.FleetGb }).Where(value => value.HasValue).Select(value => value!.Value).DefaultIfEmpty(0).Max();
        var scaleMax = Math.Max(8, Math.Max(maxSeries, Math.Max(TotalGb ?? 0, FleetBudgetGb ?? 0)) * 1.04);
        scaleMax = Math.Max(scaleMax, (ReserveGb ?? 0) * 2.2);
        var tickStep = NiceMemoryStep(scaleMax / 4);

        DrawLegend(context, plotX, 2);
        var gridPen = LinePen(GridBrush, 0.8);
        for (var value = 0d; value <= scaleMax + 0.01; value += tickStep)
        {
            var y = ScaleY(value, plotY, plotHeight, scaleMax);
            context.DrawLine(gridPen, new Point(plotX, y), new Point(plotX + plotWidth, y));
            DrawRightText(context, value.ToString("0"), plotX - 5, y - 6, 9.5, DimBrush);
        }
        DrawText(context, "GB", 0, 2, 9.5, DimBrush);
        context.DrawLine(LinePen(SecondaryBrush, 0.9), new Point(plotX, baseline), new Point(plotX + plotWidth, baseline));

        if (rows.Length < 2)
        {
            DrawThresholds(context, plotX, plotY, plotWidth, plotHeight, scaleMax);
            DrawCenteredText(context, "Waiting for memory history…", plotX + plotWidth / 2, plotY + plotHeight / 2 - 7, 11.5, DimBrush);
            DrawTimeHints(context, plotX, plotWidth, height - 14);
            return;
        }

        DrawThresholds(context, plotX, plotY, plotWidth, plotHeight, scaleMax);

        Point MapPoint(MemoryHistory row, double? value)
        {
            var x = plotX + plotWidth * (row.T - startMs) / (double)(nowMs - startMs);
            var y = ScaleY(value ?? 0, plotY, plotHeight, scaleMax);
            return new Point(x, y);
        }

        var fleetRows = rows.Where(row => row.FleetGb.HasValue).ToArray();
        if (fleetRows.Length >= 2)
        {
            var points = fleetRows.Select(row => MapPoint(row, row.FleetGb)).ToArray();
            var fill = AlphaBrush("#286366F1");
            context.DrawGeometry(fill, null, AreaGeometry(points, baseline));
            context.DrawGeometry(null, LinePen(AccentBrush, 2), PolylineGeometry(points));
        }
        var availableRows = rows.Where(row => row.AvailableGb.HasValue).ToArray();
        if (availableRows.Length >= 2)
        {
            var points = availableRows.Select(row => MapPoint(row, row.AvailableGb)).ToArray();
            context.DrawGeometry(null, LinePen(SkyBrush, 2), PolylineGeometry(points));
        }

        var labels = new List<(double Y, string Text, Brush Brush, Point At)>();
        if (fleetRows.Length > 0)
        {
            var last = fleetRows[^1];
            var point = MapPoint(last, last.FleetGb);
            labels.Add((point.Y, $"{last.FleetGb ?? 0:0.0} GB", AccentBrush, point));
        }
        if (availableRows.Length > 0)
        {
            var last = availableRows[^1];
            var point = MapPoint(last, last.AvailableGb);
            labels.Add((point.Y, $"{last.AvailableGb ?? 0:0.0} GB", SkyBrush, point));
        }
        DrawEndpointLabels(context, labels, plotX, plotY, plotWidth, plotHeight);
        DrawTimeHints(context, plotX, plotWidth, height - 14);
    }

    private void DrawLegend(DrawingContext context, double x, double y)
    {
        context.DrawRectangle(AccentBrush, null, new Rect(x, y + 3, 8, 8));
        DrawText(context, "Fleet using", x + 12, y, 10, SecondaryBrush);
        var fleetWidth = MakeText("Fleet using", 10, SecondaryBrush).Width;
        var secondX = x + 12 + fleetWidth + 16;
        context.DrawRectangle(SkyBrush, null, new Rect(secondX, y + 3, 8, 8));
        DrawText(context, "Windows available", secondX + 12, y, 10, SecondaryBrush);
    }

    private void DrawThresholds(DrawingContext context, double plotX, double plotY, double plotWidth, double plotHeight, double scaleMax)
    {
        if (ReserveGb is double reserve && reserve > 0)
        {
            var y = ScaleY(reserve, plotY, plotHeight, scaleMax);
            context.DrawLine(LinePen(DangerBrush, 1.4, DashStyles.Dash), new Point(plotX, y), new Point(plotX + plotWidth, y));
            DrawLabelBox(context, $"reserve floor · {reserve:0.#} GB free", plotX + 6, Math.Max(plotY + 2, y - 18), DangerBrush);
        }
        if (FleetBudgetGb is double budget && budget > 0)
        {
            var y = ScaleY(budget, plotY, plotHeight, scaleMax);
            context.DrawLine(LinePen(WarnBrush, 1.4, DashStyles.Dash), new Point(plotX, y), new Point(plotX + plotWidth, y));
            DrawLabelBox(context, $"fleet budget · {budget:0.#} GB", plotX + 6, Math.Max(plotY + 2, y - 18), WarnBrush);
        }
    }

    private void DrawEndpointLabels(DrawingContext context, List<(double Y, string Text, Brush Brush, Point At)> labels, double plotX, double plotY, double plotWidth, double plotHeight)
    {
        const double minGap = 15;
        var ordered = labels.OrderBy(label => label.Y).ToArray();
        var previousY = double.NegativeInfinity;
        foreach (var label in ordered)
        {
            var y = Math.Clamp(label.Y, plotY + 7, plotY + plotHeight - 7);
            if (y < previousY + minGap) y = previousY + minGap;
            previousY = y;
            context.DrawEllipse(label.Brush, null, label.At, 3.5, 3.5);
            var labelX = plotX + plotWidth + 7;
            context.DrawLine(LinePen(label.Brush, 0.8), new Point(label.At.X + 4, label.At.Y), new Point(labelX - 2, y));
            DrawText(context, label.Text, labelX, y - 7, 10, label.Brush, FontWeights.SemiBold);
        }
    }

    private void DrawTimeHints(DrawingContext context, double plotX, double plotWidth, double y)
    {
        DrawText(context, "-30m", plotX, y, 9.5, DimBrush);
        DrawCenteredText(context, "-15m", plotX + plotWidth / 2, y, 9.5, DimBrush);
        DrawRightText(context, "now", plotX + plotWidth, y, 9.5, DimBrush);
    }

    private static double ScaleY(double value, double plotY, double plotHeight, double scaleMax) =>
        plotY + plotHeight - plotHeight * Math.Clamp(value, 0, scaleMax) / scaleMax;

    private static double NiceMemoryStep(double roughStep)
    {
        var magnitude = Math.Pow(10, Math.Floor(Math.Log10(Math.Max(1, roughStep))));
        var scaled = roughStep / magnitude;
        var nice = scaled <= 1 ? 1 : scaled <= 2 ? 2 : scaled <= 5 ? 5 : 10;
        return nice * magnitude;
    }

    private static StreamGeometry PolylineGeometry(IReadOnlyList<Point> points)
    {
        var geometry = new StreamGeometry();
        using (var context = geometry.Open())
        {
            context.BeginFigure(points[0], false, false);
            context.PolyLineTo(points.Skip(1).ToArray(), true, false);
        }
        geometry.Freeze();
        return geometry;
    }

    private static StreamGeometry AreaGeometry(IReadOnlyList<Point> points, double baseline)
    {
        var geometry = new StreamGeometry();
        using (var context = geometry.Open())
        {
            context.BeginFigure(new Point(points[0].X, baseline), true, true);
            context.LineTo(points[0], true, false);
            context.PolyLineTo(points.Skip(1).ToArray(), true, false);
            context.LineTo(new Point(points[^1].X, baseline), true, false);
        }
        geometry.Freeze();
        return geometry;
    }
}
