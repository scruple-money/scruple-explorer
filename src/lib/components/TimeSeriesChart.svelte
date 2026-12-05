<script>
  import { formatChartTime } from '$lib/analytics.js';
  import { formatDateTime } from '$lib/format.js';

  let {
    points = [],
    series = [],
    spanSeconds = 86_400,
    yFormat = (v) => String(v),
    referenceLine = null,
    tooltipExtra = null,
    ariaLabel = 'Time series chart',
    emptyTitle = 'No data yet',
    emptyMessage = 'Data points will appear as blocks and snapshots accumulate.',
    height = 220,
    minY = 0
  } = $props();

  const WIDTH = 680;
  const PAD_LEFT = 62;
  const PAD_RIGHT = 14;
  const PAD_TOP = 16;
  const PAD_BOTTOM = 28;

  const uid = `chart-${Math.random().toString(36).slice(2, 9)}`;

  let hoverIdx = $state(null);

  let innerWidth = $derived(WIDTH - PAD_LEFT - PAD_RIGHT);
  let innerHeight = $derived(height - PAD_TOP - PAD_BOTTOM);

  let hasAnyValue = $derived.by(() => {
    for (const pt of points) {
      for (const s of series) {
        const v = Number(pt?.[s.key]);
        if (pt?.[s.key] !== null && pt?.[s.key] !== undefined && Number.isFinite(v)) {
          return true;
        }
      }
    }
    return false;
  });

  let yBounds = $derived.by(() => {
    let minVal = minY === null ? Infinity : Number(minY);
    let maxVal = -Infinity;

    for (const pt of points) {
      for (const s of series) {
        const raw = pt?.[s.key];
        if (raw === null || raw === undefined) continue;
        const v = Number(raw);
        if (!Number.isFinite(v)) continue;
        if (v < minVal) minVal = v;
        if (v > maxVal) maxVal = v;
      }
    }

    if (referenceLine && Number.isFinite(Number(referenceLine.value))) {
      const rv = Number(referenceLine.value);
      if (rv > maxVal) maxVal = rv;
      if (minY === null && rv < minVal) minVal = rv;
    }

    if (!Number.isFinite(maxVal) || maxVal <= 0) {
      return { min: 0, max: 1 };
    }
    if (!Number.isFinite(minVal)) minVal = 0;

    // Add 12% headroom above max so lines/bars never touch the top border.
    const paddedMax = maxVal === minVal ? maxVal * 1.2 || 1 : maxVal + (maxVal - minVal) * 0.12;
    const paddedMin = minY === null ? Math.max(0, minVal - (maxVal - minVal) * 0.08) : minVal;
    return { min: paddedMin, max: paddedMax > paddedMin ? paddedMax : paddedMin + 1 };
  });

  function xFor(index) {
    if (points.length <= 1) return PAD_LEFT + innerWidth / 2;
    return PAD_LEFT + (index / (points.length - 1)) * innerWidth;
  }

  function yFor(val) {
    const { min, max } = yBounds;
    const clamped = Math.max(min, Math.min(max, Number(val)));
    const ratio = (clamped - min) / (max - min || 1);
    return PAD_TOP + innerHeight - ratio * innerHeight;
  }

  let yTicks = $derived.by(() => {
    const { min, max } = yBounds;
    const steps = 4;
    const ticks = [];
    for (let i = 0; i <= steps; i += 1) {
      const value = min + ((max - min) * i) / steps;
      ticks.push({ value, y: yFor(value) });
    }
    return ticks;
  });

  let xTicks = $derived.by(() => {
    if (points.length === 0) return [];
    if (points.length === 1) {
      return [{ index: 0, x: xFor(0), label: formatChartTime(points[0].ts, spanSeconds), anchor: 'middle' }];
    }
    const desired = Math.min(5, points.length);
    const ticks = [];
    for (let i = 0; i < desired; i += 1) {
      const idx = Math.round((i / (desired - 1)) * (points.length - 1));
      const anchor = i === 0 ? 'start' : i === desired - 1 ? 'end' : 'middle';
      ticks.push({
        index: idx,
        x: xFor(idx),
        label: formatChartTime(points[idx].ts, spanSeconds),
        anchor
      });
    }
    return ticks;
  });

  /** Build SVG path(s) for a line series, cleanly bridging or breaking on nulls. */
  function buildLineGeometry(key) {
    const segments = [];
    let current = [];
    for (let i = 0; i < points.length; i += 1) {
      const raw = points[i]?.[key];
      const v = raw === null || raw === undefined ? NaN : Number(raw);
      if (Number.isFinite(v)) {
        current.push({ x: xFor(i), y: yFor(v), index: i, value: v });
      } else if (current.length > 0) {
        segments.push(current);
        current = [];
      }
    }
    if (current.length > 0) segments.push(current);

    const linePaths = [];
    const areaPaths = [];
    const dots = [];
    const baseY = PAD_TOP + innerHeight;

    for (const seg of segments) {
      if (seg.length === 1) {
        dots.push(seg[0]);
      } else {
        const d = seg.map((p, idx) => `${idx === 0 ? 'M' : 'L'}${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
        linePaths.push(d);
        const area = `${d} L${seg[seg.length - 1].x.toFixed(1)},${baseY.toFixed(1)} L${seg[0].x.toFixed(1)},${baseY.toFixed(1)} Z`;
        areaPaths.push(area);
      }
    }
    return { linePaths, areaPaths, dots };
  }

  let geometries = $derived(
    series.map((s) => ({
      ...s,
      geom: s.type === 'bar' ? null : buildLineGeometry(s.key)
    }))
  );

  let barWidth = $derived.by(() => {
    if (points.length <= 1) return Math.min(28, innerWidth * 0.25);
    return Math.max(2, Math.min(18, (innerWidth / points.length) * 0.72));
  });

  let refY = $derived.by(() => {
    if (!referenceLine || !Number.isFinite(Number(referenceLine.value))) return null;
    const val = Number(referenceLine.value);
    if (val < yBounds.min || val > yBounds.max) return null;
    return yFor(val);
  });

  let activePoint = $derived(hoverIdx !== null && points[hoverIdx] ? points[hoverIdx] : null);
  let activeX = $derived(hoverIdx !== null ? xFor(hoverIdx) : null);
  let tooltipRightSide = $derived(hoverIdx !== null && points.length > 1 ? hoverIdx > points.length * 0.58 : false);

  function handlePointerMove(event) {
    if (points.length === 0) return;
    const svg = event.currentTarget;
    const rect = svg.getBoundingClientRect();
    if (!rect.width) return;
    const relX = ((event.clientX - rect.left) / rect.width) * WIDTH;
    const clamped = Math.max(PAD_LEFT, Math.min(WIDTH - PAD_RIGHT, relX));
    if (points.length === 1) {
      hoverIdx = 0;
      return;
    }
    const frac = (clamped - PAD_LEFT) / innerWidth;
    hoverIdx = Math.max(0, Math.min(points.length - 1, Math.round(frac * (points.length - 1))));
  }

  function handlePointerLeave() {
    hoverIdx = null;
  }

  function latestValueFor(s) {
    for (let i = points.length - 1; i >= 0; i -= 1) {
      const raw = points[i]?.[s.key];
      if (raw !== null && raw !== undefined && Number.isFinite(Number(raw))) {
        return s.format ? s.format(Number(raw)) : yFormat(Number(raw));
      }
    }
    return '—';
  }
</script>

{#if points.length === 0 || !hasAnyValue}
  <div class="empty-state">
    <strong>{emptyTitle}</strong>
    <p>{emptyMessage}</p>
  </div>
{:else}
  <div class="ts-wrap">
    <div class="ts-legend">
      {#each series as s}
        <span class="ts-legend-item">
          <span
            class="ts-swatch"
            class:dashed={s.dashed}
            style={`--swatch: ${s.color}`}
          ></span>
          <span class="ts-legend-label">{s.label}</span>
          <strong class="mono">{latestValueFor(s)}</strong>
        </span>
      {/each}
    </div>

    <div class="ts-canvas">
      <svg
        class="ts-svg"
        viewBox={`0 0 ${WIDTH} ${height}`}
        role="img"
        aria-label={ariaLabel}
        onpointermove={handlePointerMove}
        onpointerleave={handlePointerLeave}
      >
        <defs>
          {#each series as s, idx}
            {#if s.area}
              <linearGradient id={`${uid}-grad-${idx}`} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stop-color={s.color} stop-opacity="0.28" />
                <stop offset="100%" stop-color={s.color} stop-opacity="0.01" />
              </linearGradient>
            {/if}
          {/each}
        </defs>

        <!-- Horizontal grid lines + Y labels -->
        {#each yTicks as tick, i}
          <line
            class={i === 0 ? 'ts-axis' : 'ts-grid'}
            x1={PAD_LEFT}
            y1={tick.y}
            x2={WIDTH - PAD_RIGHT}
            y2={tick.y}
          />
          <text class="ts-tick" x={PAD_LEFT - 7} y={tick.y + 3.5} text-anchor="end">
            {yFormat(tick.value)}
          </text>
        {/each}

        <!-- Optional reference line (e.g. 5m target or 1 gr/B floor) -->
        {#if refY !== null && referenceLine}
          <line
            class="ts-ref"
            x1={PAD_LEFT}
            y1={refY}
            x2={WIDTH - PAD_RIGHT}
            y2={refY}
            stroke={referenceLine.color || 'var(--accent-2)'}
          />
          {#if referenceLine.label}
            <text
              class="ts-ref-label"
              x={WIDTH - PAD_RIGHT - 4}
              y={refY - 4}
              text-anchor="end"
              fill={referenceLine.color || 'var(--accent-2)'}
            >{referenceLine.label}</text>
          {/if}
        {/if}

        <!-- Series rendering -->
        {#each geometries as s, idx}
          {#if s.type === 'bar'}
            {#each points as pt, pIdx}
              {@const raw = pt?.[s.key]}
              {#if raw !== null && raw !== undefined && Number.isFinite(Number(raw))}
                {@const py = yFor(Number(raw))}
                {@const bh = Math.max(1, PAD_TOP + innerHeight - py)}
                <rect
                  x={xFor(pIdx) - barWidth / 2}
                  y={py}
                  width={barWidth}
                  height={bh}
                  rx="1"
                  fill={s.color}
                  opacity={hoverIdx === null || hoverIdx === pIdx ? 0.85 : 0.38}
                />
              {/if}
            {/each}
          {:else if s.geom}
            {#if s.area}
              {#each s.geom.areaPaths as d}
                <path d={d} fill={`url(#${uid}-grad-${idx})`} />
              {/each}
            {/if}
            {#each s.geom.linePaths as d}
              <path
                d={d}
                fill="none"
                stroke={s.color}
                stroke-width={s.strokeWidth ?? 1.9}
                stroke-dasharray={s.dashed ? '4 3' : undefined}
                stroke-linejoin="round"
                stroke-linecap="round"
              />
            {/each}
            {#each s.geom.dots as dot}
              <circle cx={dot.x} cy={dot.y} r="3" fill={s.color} />
            {/each}
          {/if}
        {/each}

        <!-- X-axis labels -->
        {#each xTicks as tick}
          <text class="ts-tick" x={tick.x} y={height - 7} text-anchor={tick.anchor}>
            {tick.label}
          </text>
        {/each}

        <!-- Interactive hover crosshair + active dots -->
        {#if activePoint !== null && activeX !== null}
          <line
            class="ts-crosshair"
            x1={activeX}
            y1={PAD_TOP}
            x2={activeX}
            y2={PAD_TOP + innerHeight}
          />
          {#each series as s}
            {@const raw = activePoint[s.key]}
            {#if raw !== null && raw !== undefined && Number.isFinite(Number(raw))}
              <circle
                cx={activeX}
                cy={yFor(Number(raw))}
                r="4"
                fill={s.color}
                stroke="var(--panel)"
                stroke-width="2"
              />
            {/if}
          {/each}
        {/if}
      </svg>

      {#if activePoint !== null}
        <div class="ts-tooltip" class:left={tooltipRightSide} class:right={!tooltipRightSide}>
          <div class="ts-tip-time mono">{formatDateTime(activePoint.ts)}</div>
          <div class="ts-tip-rows">
            {#each series as s}
              {@const raw = activePoint[s.key]}
              <div class="ts-tip-row">
                <span class="ts-tip-name">
                  <span class="ts-dot" style={`background: ${s.color}`}></span>
                  {s.label}
                </span>
                <span class="mono ts-tip-val">
                  {raw === null || raw === undefined || !Number.isFinite(Number(raw))
                    ? '—'
                    : s.format
                      ? s.format(Number(raw))
                      : yFormat(Number(raw))}
                </span>
              </div>
            {/each}
            {#if tooltipExtra}
              {#each tooltipExtra(activePoint) as extra}
                <div class="ts-tip-row extra">
                  <span class="ts-tip-name muted">{extra.label}</span>
                  <span class="mono ts-tip-val muted">{extra.value}</span>
                </div>
              {/each}
            {/if}
          </div>
        </div>
      {/if}
    </div>
  </div>
{/if}

<style>
  .ts-wrap {
    display: flex;
    flex-direction: column;
    gap: 0.45rem;
  }

  .ts-legend {
    display: flex;
    align-items: center;
    flex-wrap: wrap;
    gap: 0.5rem 1.1rem;
    font-size: 0.7rem;
  }

  .ts-legend-item {
    display: inline-flex;
    align-items: center;
    gap: 0.4rem;
    color: var(--muted);
  }

  .ts-legend-item strong {
    color: var(--ink);
    font-weight: 600;
  }

  .ts-swatch {
    width: 11px;
    height: 3px;
    border-radius: 1px;
    background: var(--swatch);
  }

  .ts-swatch.dashed {
    background: repeating-linear-gradient(
      90deg,
      var(--swatch) 0 4px,
      transparent 4px 7px
    );
  }

  .ts-canvas {
    position: relative;
    width: 100%;
    touch-action: pan-y;
  }

  .ts-svg {
    width: 100%;
    height: auto;
    overflow: visible;
    cursor: crosshair;
  }

  .ts-axis {
    stroke: var(--line-2);
    stroke-width: 1;
  }

  .ts-grid {
    stroke: var(--line);
    stroke-width: 1;
    stroke-dasharray: 2 3;
    opacity: 0.8;
  }

  .ts-ref {
    stroke-width: 1;
    stroke-dasharray: 4 3;
    opacity: 0.75;
  }

  .ts-ref-label {
    font-family: var(--mono);
    font-size: 9px;
    opacity: 0.9;
  }

  .ts-tick {
    fill: var(--dim);
    font-family: var(--mono);
    font-size: 9.5px;
  }

  .ts-crosshair {
    stroke: rgba(255, 255, 255, 0.35);
    stroke-width: 1;
    stroke-dasharray: 3 3;
    pointer-events: none;
  }

  .ts-tooltip {
    position: absolute;
    top: 8px;
    z-index: 10;
    min-width: 185px;
    max-width: 250px;
    padding: 0.5rem 0.65rem;
    background: rgba(17, 19, 31, 0.96);
    border: 1px solid var(--line-2);
    border-radius: 4px;
    box-shadow: 0 6px 20px rgba(0, 0, 0, 0.55);
    pointer-events: none;
    font-size: 0.7rem;
  }

  .ts-tooltip.right {
    right: 12px;
  }

  .ts-tooltip.left {
    left: 66px;
  }

  .ts-tip-time {
    font-size: 0.64rem;
    color: var(--accent);
    padding-bottom: 0.3rem;
    margin-bottom: 0.3rem;
    border-bottom: 1px solid var(--line);
  }

  .ts-tip-rows {
    display: flex;
    flex-direction: column;
    gap: 0.22rem;
  }

  .ts-tip-row {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 0.75rem;
  }

  .ts-tip-row.extra {
    padding-top: 0.15rem;
    font-size: 0.64rem;
  }

  .ts-tip-name {
    display: inline-flex;
    align-items: center;
    gap: 0.35rem;
    color: var(--ink-2);
  }

  .ts-dot {
    width: 6px;
    height: 6px;
    border-radius: 50%;
    flex-shrink: 0;
  }

  .ts-tip-val {
    color: var(--ink);
    font-weight: 500;
  }
</style>
