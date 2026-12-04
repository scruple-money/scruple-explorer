<script>
  import { formatCount, formatDuration } from '$lib/format.js';

  let { headers = [] } = $props();

  const WIDTH = 640;
  const HEIGHT = 168;
  const PAD_LEFT = 38;
  const PAD_RIGHT = 8;
  const PAD_TOP = 14;
  const PAD_BOTTOM = 26;

  let sorted = $derived(
    [...headers]
      .filter((h) => Number.isFinite(Number(h.timestamp)))
      .sort((a, b) => Number(a.height) - Number(b.height))
      .slice(-25)
  );

  let intervals = $derived.by(() => {
    const out = [];
    for (let i = 1; i < sorted.length; i += 1) {
      const delta = Number(sorted[i].timestamp) - Number(sorted[i - 1].timestamp);
      out.push({
        height: Number(sorted[i].height),
        seconds: Math.max(0, delta)
      });
    }
    return out;
  });

  let maxInterval = $derived(Math.max(1, ...intervals.map((i) => i.seconds)));
  let avg = $derived(
    intervals.length > 0
      ? intervals.reduce((sum, i) => sum + i.seconds, 0) / intervals.length
      : null
  );
  // Cap the y-axis so a single outlier gap does not flatten every normal bar.
  let axisMax = $derived(Math.min(maxInterval, Math.max(600, (avg ?? 300) * 4)));

  let bars = $derived.by(() => {
    if (intervals.length === 0) return [];
    const innerWidth = WIDTH - PAD_LEFT - PAD_RIGHT;
    const innerHeight = HEIGHT - PAD_TOP - PAD_BOTTOM;
    const gap = 2;
    const barWidth = Math.max(2, (innerWidth - gap * (intervals.length - 1)) / intervals.length);
    return intervals.map((interval, index) => {
      const scaled = Math.min(interval.seconds, axisMax);
      const height = Math.max(1, (scaled / axisMax) * innerHeight);
      const x = PAD_LEFT + index * (barWidth + gap);
      const y = PAD_TOP + innerHeight - height;
      return { ...interval, x, y, width: barWidth, height };
    });
  });
</script>

{#if intervals.length === 0}
  <div class="empty-state">
    <strong>Not enough headers</strong>
    <p>Block intervals appear once the node returns at least two blocks.</p>
  </div>
{:else}
  <div class="inline" style="justify-content: space-between; margin-bottom: 0.5rem">
    <span class="mono tiny muted">Intervals across {formatCount(sorted.length)} blocks</span>
    <span class="mono tiny">
      avg <span class="accent-2">{avg === null ? '—' : formatDuration(avg)}</span>
      <span class="muted"> · target 5m</span>
    </span>
  </div>
  <svg
    class="chart"
    viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
    role="img"
    aria-label="Recent block intervals in seconds"
  >
    <line class="axis" x1={PAD_LEFT} y1={PAD_TOP} x2={PAD_LEFT} y2={HEIGHT - PAD_BOTTOM} />
    <line
      class="axis"
      x1={PAD_LEFT}
      y1={HEIGHT - PAD_BOTTOM}
      x2={WIDTH - PAD_RIGHT}
      y2={HEIGHT - PAD_BOTTOM}
    />
    <text x="2" y={PAD_TOP + 4}>{formatDuration(axisMax)}</text>
    <text x="2" y={HEIGHT - PAD_BOTTOM + 4}>0s</text>
    {#each bars as bar}
      <rect
        class="bar"
        x={bar.x}
        y={bar.y}
        width={bar.width}
        height={bar.height}
        rx="1"
        fill={bar.seconds > 600 ? 'var(--accent-2)' : 'var(--accent)'}
      >
        <title>Block #{bar.height}: {formatDuration(bar.seconds)}</title>
      </rect>
    {/each}
    {#if bars.length > 0}
      <text x={PAD_LEFT} y={HEIGHT - 6}>#{formatCount(sorted[0].height)}</text>
      <text
        x={WIDTH - PAD_RIGHT}
        y={HEIGHT - 6}
        text-anchor="end"
      >#{formatCount(sorted[sorted.length - 1].height)}</text>
    {/if}
  </svg>
{/if}
