/* Charts ported 1:1 from hta-app/src/ui.js (same markup, classes and SVG geometry). */
import React from 'react';

export const PALETTE = ['#1e88e5', '#43a047', '#fb8c00', '#8e24aa', '#e53935', '#00acc1', '#3949ab', '#d81b60', '#7cb342', '#6d4c41', '#757575'];

const NoData = () => <p className="muted">No data yet.</p>;

export function vbars(items, color) {
  let max = 1;
  for (const it of items) if (it.value > max) max = it.value;
  return (
    <>
      <div className="vbars">
        {items.map((it, i) => {
          const pct = Math.round(it.value / max * 85);
          const style = { height: pct + '%' };
          if (it.color || color) style.background = it.color || color;
          return <div className="vbar" key={i} title={it.title || it.label}><div className="val">{it.value}</div><div className="fill" style={style}></div></div>;
        })}
      </div>
      <div className="vlabels">{items.map((it, i) => <div key={i}>{it.label}</div>)}</div>
    </>
  );
}

export function hbars(items, color) {
  if (!items.length) return <NoData />;
  let max = 1;
  for (const it of items) if (it.value > max) max = it.value;
  return (
    <>
      {items.map((it, i) => (
        <div className="hbar" key={i}>
          <div className="row1"><span>{it.label}</span><strong>{it.displayValue ?? it.value}</strong></div>
          <div className="track"><div className="fill" style={{ width: Math.round(it.value / max * 100) + '%', background: it.color || color || '#1e88e5' }}></div></div>
        </div>
      ))}
    </>
  );
}

export function employeeGroupedBarChart(series) {
  const values = series.flatMap(item => item.values);
  if (!values.length) return <NoData />;

  const rankCount = Math.min(15, Math.max(0, ...series.map(item => item.values.length)));
  const categories = Array.from({ length: rankCount }, (_, index) => `Top ${index + 1}`);
  const W = 900, H = 340, L = 58, R = 24, T = 20, B = 58;
  const plotWidth = W - L - R, plotHeight = H - T - B, baseline = T + plotHeight;
  const max = Math.max(1, ...values.map(point => point.value));
  const groupWidth = plotWidth / categories.length;
  const barWidth = Math.min(28, groupWidth / (series.length + 1));
  const yAt = value => baseline - value / max * plotHeight;
  const grid = [];

  for (let tick = 0; tick <= 4; tick++) {
    const value = max * tick / 4;
    const y = yAt(value);
    grid.push(
      <g key={'grid-' + tick}>
        <line x1={L} y1={y} x2={W - R} y2={y} stroke="#e6e6e8" />
        <text x={L - 8} y={y + 4} textAnchor="end" fontSize="11" fill="#616163">{Math.round(value)}</text>
      </g>
    );
  }

  return (
    <div className="employee-grouped-bar-chart">
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Grouped bar chart of the top five employees by movement type">
        {grid}
        {categories.map((category, index) => (
          <text key={category} x={L + groupWidth * (index + 0.5)} y={baseline + 22} textAnchor="middle" fontSize="11" fill="#616163">
            {category}
          </text>
        ))}
        <text x={L} y={12} fontSize="11" fill="#616163">Movements</text>
        {categories.map((category, categoryIndex) => {
          const groupX = L + categoryIndex * groupWidth;
          const groupOffset = (groupWidth - barWidth * series.length) / 2;
          return series.map((item, seriesIndex) => {
            const point = item.values[categoryIndex];
            if (!point) return null;

            const x = groupX + groupOffset + seriesIndex * barWidth;
            const y = yAt(point.value);
            return (
              <rect
                key={`${item.name}-${category}`}
                x={x}
                y={y}
                width={Math.max(2, barWidth - 3)}
                height={Math.max(0, baseline - y)}
                rx="3"
                fill={item.color}
                tabIndex="0"
                aria-label={`${item.name}: ${point.label}, ${point.value} movements`}
              >
                <title>{`${item.name} · ${point.label}: ${point.value} movements`}</title>
              </rect>
            );
          });
        })}
        <line x1={L} y1={baseline} x2={W - R} y2={baseline} stroke="#d0d0d3" />
      </svg>
      <ul className="legend legend-inline">
        {series.map(item => (
          <li key={item.name}><span className="dot" style={{ background: item.color }}></span>{item.name}</li>
        ))}
      </ul>
    </div>
  );
}

export function employeeMovementTypeBarChart(items, color, movementType) {
  if (!items.length) return <NoData />;
  const W = 960, H = 440, L = 58, R = 20, T = 24, B = 152;
  const plotWidth = W - L - R, plotHeight = H - T - B, baseline = T + plotHeight;
  const max = Math.max(1, ...items.map(item => item.value));
  const groupWidth = plotWidth / items.length;
  const barWidth = Math.min(34, groupWidth * 0.68);
  const yAt = value => baseline - value / max * plotHeight;

  return (
    <div className="employee-movement-type-chart">
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label={`Top ${items.length} employees by ${movementType} movements`}>
        {Array.from({ length: 5 }, (_, tick) => {
          const value = max * tick / 4;
          const y = yAt(value);
          return (
            <g key={'grid-' + tick}>
              <line x1={L} y1={y} x2={W - R} y2={y} stroke="#e6e6e8" />
              <text x={L - 8} y={y + 4} textAnchor="end" fontSize="12" fill="#616163">{Math.round(value)}</text>
            </g>
          );
        })}
        <text x={L} y={14} fontSize="12" fill="#616163">Movements</text>
        {items.map((item, index) => {
          const x = L + groupWidth * (index + 0.5);
          const y = yAt(item.value);
          return (
            <g key={`${item.label}-${index}`}>
              <rect
                x={x - barWidth / 2}
                y={y}
                width={barWidth}
                height={Math.max(0, baseline - y)}
                rx="3"
                fill={color}
                tabIndex="0"
                aria-label={`${item.label}: ${item.value} ${movementType} movements`}
              >
                <title>{`${item.label} · ${item.value} movements`}</title>
              </rect>
              <text
                x={x}
                y={baseline + 14}
                transform={`rotate(-52 ${x} ${baseline + 14})`}
                textAnchor="end"
                fontSize="12"
                fill="#616163"
              >
                {item.label}
              </text>
            </g>
          );
        })}
        <line x1={L} y1={baseline} x2={W - R} y2={baseline} stroke="#d0d0d3" />
      </svg>
    </div>
  );
}

export function idealTimeAreaChart(rows) {
  if (!rows.length) return <NoData />;

  const series = [
    { key: 'over5Minutes', name: 'Ideal blocks >5 mins', color: '#1e88e5' },
    { key: 'over10Minutes', name: 'Ideal blocks >10 mins', color: '#8e24aa' }
  ];
  const W = 900, H = 320, L = 58, R = 24, T = 20, B = 56;
  const plotWidth = W - L - R, plotHeight = H - T - B, baseline = T + plotHeight;
  const max = Math.max(1, ...rows.flatMap(row => series.map(item => row[item.key])));
  const xAt = index => L + (rows.length === 1 ? plotWidth / 2 : index * plotWidth / (rows.length - 1));
  const yAt = value => baseline - value / max * plotHeight;
  const labelStep = Math.max(1, Math.ceil(rows.length / 12));
  const grid = [];
  const labels = [];

  for (let tick = 0; tick <= 4; tick++) {
    const value = max * tick / 4, y = yAt(value);
    grid.push(
      <g key={'grid-' + tick}>
        <line x1={L} y1={y} x2={W - R} y2={y} stroke="#e6e6e8" />
        <text x={L - 8} y={y + 4} textAnchor="end" fontSize="11" fill="#616163">{Math.round(value)}</text>
      </g>
    );
  }
  rows.forEach((row, index) => {
    if (index % labelStep === 0 || index === rows.length - 1) {
      labels.push(
        <text key={row.employee_number} x={xAt(index)} y={baseline + 20} textAnchor="middle" fontSize="10" fill="#616163">
          {row.employee_number}
        </text>
      );
    }
  });

  const formatDuration = seconds => {
    const total = Math.max(0, Math.round(seconds || 0));
    const hours = Math.floor(total / 3600);
    const minutes = Math.floor((total % 3600) / 60);
    const remainingSeconds = total % 60;
    return hours ? `${hours}h ${minutes}m ${remainingSeconds}s` : `${minutes}m ${remainingSeconds}s`;
  };

  return (
    <div className="ideal-time-area-chart">
      <svg viewBox={`0 0 ${W} ${H}`} width="100%" role="img" aria-label="Ideal time blocks by operator">
        {grid}
        <text x={L} y={12} fontSize="11" fill="#616163">Ideal blocks</text>
        {series.map(item => {
          const points = rows.map((row, index) => ({
            row,
            x: xAt(index),
            y: yAt(row[item.key]),
            value: row[item.key]
          }));
          const areaPath = `M ${points[0].x} ${baseline} ` +
            points.map(point => `L ${point.x} ${point.y}`).join(' ') +
            ` L ${points[points.length - 1].x} ${baseline} Z`;
          const linePoints = points.map(point => `${point.x},${point.y}`).join(' ');

          return (
            <g key={item.key}>
              {points.length > 1 ? <path d={areaPath} fill={item.color} fillOpacity="0.16" /> : null}
              {points.length > 1 ? <polyline points={linePoints} fill="none" stroke={item.color} strokeWidth="2" /> : null}
              {points.map((point, index) => (
                <circle
                  key={point.row.employee_number}
                  cx={point.x}
                  cy={point.y}
                  r={rows.length > 80 ? 2.5 : 4}
                  fill={item.color}
                  stroke="#fff"
                  strokeWidth="1.5"
                  tabIndex="0"
                  aria-label={`${point.row.operator}: ${item.name} ${point.value}; highest ideal time ${formatDuration(point.row.highestGapSeconds)}`}
                >
                  <title>{`${point.row.operator} · >5 mins: ${point.row.over5Minutes} · >10 mins: ${point.row.over10Minutes} · Highest ideal time: ${formatDuration(point.row.highestGapSeconds)}`}</title>
                </circle>
              ))}
            </g>
          );
        })}
        <line x1={L} y1={baseline} x2={W - R} y2={baseline} stroke="#d0d0d3" />
        {labels}
      </svg>
      <ul className="legend legend-inline">
        {series.map(item => (
          <li key={item.key}><span className="dot" style={{ background: item.color }}></span>{item.name}</li>
        ))}
      </ul>
    </div>
  );
}

export function donut(items) {
  let total = 0;
  for (const it of items) total += it.value;
  if (!total) return <NoData />;
  let offset = 25;
  const rings = [], legend = [];
  items.forEach((it, i) => {
    const pct = it.value / total * 100;
    const color = PALETTE[i % PALETTE.length];
    rings.push(<circle key={i} cx="21" cy="21" r="15.9155" fill="none" stroke={color} strokeWidth="6" strokeDasharray={pct + ' ' + (100 - pct)} strokeDashoffset={offset} />);
    offset -= pct;
    legend.push(<li key={i}><span className="dot" style={{ background: color }}></span><span className="lg-name">{it.label}</span><strong>{it.value}</strong><span className="lg-pct">{Math.round(pct)}%</span></li>);
  });
  return (
    <div className="donut-wrap">
      <div className="donut-svg">
        <svg viewBox="0 0 42 42" width="100%" style={{ maxWidth: 200 }}>
          <circle cx="21" cy="21" r="15.9155" fill="none" stroke="#e6e6e8" strokeWidth="6" />
          {rings}
          <text x="21" y="22.5" textAnchor="middle" fontSize="7" fontWeight="bold" fill="#231f20">{total}</text>
        </svg>
      </div>
      <ul className="legend">{legend}</ul>
    </div>
  );
}

export function pie(items) {
  let total = 0;
  for (const it of items) total += it.value;
  if (!total) return <NoData />;
  const cx = 100, cy = 100, r = 92;
  let angle = -Math.PI / 2;
  const slices = [], labels = [], legend = [];
  items.forEach((it, i) => {
    if (!it.value) return;
    const frac = it.value / total, color = it.color || PALETTE[i % PALETTE.length];
    const tip = <title>{it.label + ': ' + it.value}</title>;
    if (frac > 0.9999) slices.push(<circle key={i} cx={cx} cy={cy} r={r} fill={color}>{tip}</circle>);
    else {
      const end = angle + frac * 2 * Math.PI;
      const d = 'M' + cx + ' ' + cy + ' L' + (cx + r * Math.cos(angle)).toFixed(2) + ' ' + (cy + r * Math.sin(angle)).toFixed(2) +
        ' A' + r + ' ' + r + ' 0 ' + (frac > 0.5 ? 1 : 0) + ' 1 ' + (cx + r * Math.cos(end)).toFixed(2) + ' ' + (cy + r * Math.sin(end)).toFixed(2) + ' Z';
      slices.push(<path key={i} d={d} fill={color} stroke="#fff" strokeWidth="2">{tip}</path>);
    }
    if (frac >= 0.06) {
      const mid = angle + frac * Math.PI;
      labels.push(<text key={i} x={(cx + r * 0.62 * Math.cos(mid)).toFixed(1)} y={(cy + r * 0.62 * Math.sin(mid) + 4).toFixed(1)} textAnchor="middle" fontSize="12" fontWeight="bold" fill="#fff">{Math.round(frac * 100) + '%'}</text>);
    }
    angle += frac * 2 * Math.PI;
    legend.push(<li key={i}><span className="dot" style={{ background: color }}></span><span className="lg-name">{it.label}</span><strong>{it.value}</strong><span className="lg-pct">{Math.round(frac * 100)}%</span></li>);
  });
  return (
    <div className="donut-wrap">
      <div className="donut-svg"><svg viewBox="0 0 200 200" width="200" height="200">{slices}{labels}</svg></div>
      <ul className="legend">{legend}</ul>
    </div>
  );
}

export function teamSizePie(items) {
  const slices = items.filter(item => Number(item.value) > 0);
  const total = slices.reduce((sum, item) => sum + Number(item.value), 0);
  if (!total) return <NoData />;

  const width = 820, height = Math.max(300, 72 + slices.length * 25);
  const cx = 205, cy = height / 2, radius = 130;
  const legendX = 410, legendY = Math.max(38, (height - slices.length * 25) / 2 + 12);
  let angle = -Math.PI / 2;
  const parts = slices.map((item, index) => {
    const value = Number(item.value), fraction = value / total;
    const color = item.color || PALETTE[index % PALETTE.length];
    const start = angle, end = angle + fraction * 2 * Math.PI;
    angle = end;
    const label = String(item.label || 'Unlabelled');
    const percent = Math.round(fraction * 100);
    if (fraction > 0.9999) {
      return { item, color, label, percent, fraction, fullCircle: true };
    }
    const sx = cx + radius * Math.cos(start), sy = cy + radius * Math.sin(start);
    const ex = cx + radius * Math.cos(end), ey = cy + radius * Math.sin(end);
    const path = `M${cx} ${cy} L${sx.toFixed(2)} ${sy.toFixed(2)} A${radius} ${radius} 0 ${fraction > 0.5 ? 1 : 0} 1 ${ex.toFixed(2)} ${ey.toFixed(2)} Z`;
    return { item, color, label, percent, fraction, path };
  });

  return (
    <div className="team-size-pie-chart">
      <svg viewBox={`0 0 ${width} ${height}`} width="100%" role="img" aria-label="Pie chart of team size by reporting line">
        <title>Team size by reporting line</title>
        {parts.map((part, index) => part.fullCircle
          ? <circle key={index} cx={cx} cy={cy} r={radius} fill={part.color} stroke="#fff" strokeWidth="1.5"><title>{`${part.label}: ${part.item.value} (${part.percent}%)`}</title></circle>
          : <path key={index} d={part.path} fill={part.color} stroke="#fff" strokeWidth="1.5"><title>{`${part.label}: ${part.item.value} (${part.percent}%)`}</title></path>)}
        {parts.map((part, index) => {
          const y = legendY + index * 25;
          const legendLabel = part.label.length > 39 ? part.label.slice(0, 36) + '…' : part.label;
          return (
            <g key={`legend-${index}`}>
              <title>{`${part.label}: ${part.item.value} employees (${part.percent}%)`}</title>
              <rect x={legendX} y={y - 11} width="12" height="12" rx="2" fill={part.color} />
              <text x={legendX + 20} y={y} fontSize="13" fill="#37474f">{legendLabel}</text>
              <text x={width - 12} y={y} textAnchor="end" fontSize="13" fontWeight="700" fill="#263238">{`${part.item.value} · ${part.percent}%`}</text>
            </g>
          );
        })}
      </svg>
    </div>
  );
}

/* points: [{ label, value }] (value null = gap). opts: min, max, color, format(value). */
export function lineChart(points, opts) {
  opts = opts || {};
  const values = [];
  for (const p of points) if (p.value !== null && p.value !== undefined) values.push(p.value);
  if (!values.length) return <NoData />;
  const min = opts.min !== undefined ? opts.min : Math.min.apply(null, values);
  let max = opts.max !== undefined ? opts.max : Math.max.apply(null, values);
  if (max <= min) max = min + 1;
  const W = 640, H = 250, L = 50, R = 18, T = 22, B = 40, pw = W - L - R, ph = H - T - B;
  const color = opts.color || '#1e88e5', fmt = opts.format || (v => String(Math.round(v)));
  const x = n => L + (points.length === 1 ? pw / 2 : n * pw / (points.length - 1));
  const y = v => T + ph - (v - min) / (max - min) * ph;
  const grid = [], dots = [], xlabels = [];
  let path = '', started = false;
  const step = Math.ceil(points.length / 12);
  for (let g = 0; g <= 4; g++) {
    const gv = min + (max - min) * g / 4, gy = y(gv).toFixed(1);
    grid.push(<line key={'l' + g} x1={L} y1={gy} x2={W - R} y2={gy} stroke="#e6e6e8" strokeWidth="1" />);
    grid.push(<text key={'t' + g} x={L - 8} y={+gy + 4} textAnchor="end" fontSize="11" fill="#616163">{fmt(gv)}</text>);
  }
  points.forEach((p, i) => {
    const px = x(i).toFixed(1);
    if (i % step === 0 || i === points.length - 1) xlabels.push(<text key={i} x={px} y={H - B + 18} textAnchor="middle" fontSize="11" fill="#616163">{p.label}</text>);
    if (p.value === null || p.value === undefined) { started = false; return; }
    const py = y(p.value).toFixed(1);
    path += (started ? 'L' : 'M') + px + ' ' + py + ' ';
    started = true;
    dots.push(<circle key={'c' + i} cx={px} cy={py} r={points.length > 16 ? 3.5 : 4.5} fill="#fff" stroke={color} strokeWidth="2.5"><title>{p.label + ': ' + fmt(p.value)}</title></circle>);
    if (points.length <= 16) dots.push(<text key={'v' + i} x={px} y={py - 10} textAnchor="middle" fontSize="11" fontWeight="bold" fill={color}>{fmt(p.value)}</text>);
  });
  return (
    <svg className="line-chart" viewBox={'0 0 ' + W + ' ' + H} width="100%" height={H} preserveAspectRatio="xMidYMid meet">
      {grid}
      <line x1={L} y1={T + ph} x2={W - R} y2={T + ph} stroke="#d0d0d3" strokeWidth="1" />
      <path d={path} fill="none" stroke={color} strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
      {dots}{xlabels}
    </svg>
  );
}

/* points: [{ label, value }] (value null = gap). opts: min, max, color, format(value), selectedIndex, onSelect(index). */
export function verticalBarChart(points, opts) {
  opts = opts || {};
  const values = points.map(point => point.value).filter(value => value !== null && value !== undefined);
  if (!values.length) return <NoData />;
  const min = opts.min !== undefined ? opts.min : Math.min(0, ...values);
  let max = opts.max !== undefined ? opts.max : Math.max(...values);
  if (max <= min) max = min + 1;
  const W = 960, H = 280, L = 68, R = 16, T = 24, B = 42, pw = W - L - R, ph = H - T - B;
  const color = opts.color || '#1e88e5', fmt = opts.format || (value => String(Math.round(value)));
  const y = value => T + ph - (value - min) / (max - min) * ph;
  const slot = pw / points.length, barWidth = Math.max(5, slot * 0.68);
  const grid = [], bars = [], labels = [];
  for (let index = 0; index <= 4; index++) {
    const value = min + (max - min) * index / 4, py = y(value);
    grid.push(<g key={'grid-' + index}>
      <line x1={L} y1={py} x2={W - R} y2={py} stroke="#e6e6e8" strokeWidth="1" />
      <text x={L - 8} y={py + 4} textAnchor="end" fontSize="11" fill="#616163">{fmt(value)}</text>
    </g>);
  }
  points.forEach((point, index) => {
    if (point.value === null || point.value === undefined) return;
    const x = L + index * slot + (slot - barWidth) / 2;
    const height = Math.max(0, T + ph - y(point.value));
    const selected = opts.selectedIndex === index;
    const select = () => opts.onSelect?.(index);
    bars.push(<rect
      key={'bar-' + index}
      className="interactive-bar"
      x={x}
      y={T + ph - height}
      width={barWidth}
      height={Math.max(height, 1)}
      rx="3"
      fill={selected ? '#174f91' : color}
      role={opts.onSelect ? 'button' : undefined}
      tabIndex={opts.onSelect ? 0 : undefined}
      aria-label={opts.onSelect ? `${point.label}: ${fmt(point.value)}. Show operator details.` : undefined}
      aria-pressed={opts.onSelect ? selected : undefined}
      onClick={select}
      onKeyDown={event => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          select();
        }
      }}
    ><title>{point.label + ': ' + fmt(point.value)}</title></rect>);
    labels.push(<text key={'label-' + index} x={x + barWidth / 2} y={H - B + 18} textAnchor="middle" fontSize="10" fill="#616163">{point.label}</text>);
  });
  return <div className="vertical-bar-chart-scroll">
    <svg className="vertical-bar-chart" viewBox={`0 0 ${W} ${H}`} width="100%" height={H} preserveAspectRatio="xMidYMid meet">
      {grid}
      <line x1={L} y1={T + ph} x2={W - R} y2={T + ph} stroke="#d0d0d3" strokeWidth="1" />
      {bars}{labels}
    </svg>
  </div>;
}

/* columns: [{ label, parts: [{ name, value, color }] }] - stacked column chart with a shared legend. */
export function stackedVbars(columns) {
  let max = 1;
  for (const c of columns) {
    let total = 0;
    for (const p of c.parts) total += p.value;
    c.total = total;
    if (total > max) max = total;
  }
  return (
    <>
      <div className="vbars">
        {columns.map((c, i) => {
          const segments = [];
          for (let j = c.parts.length - 1; j >= 0; j--) {
            const part = c.parts[j];
            if (!part.value) continue;
            segments.push(<div key={j} style={{ height: (part.value / c.total * 100) + '%', background: part.color }} title={part.name + ': ' + part.value}></div>);
          }
          return <div className="vbar" key={i}><div className="val">{c.total}</div><div className="stack" style={{ height: Math.round(c.total / max * 85) + '%' }}>{segments}</div></div>;
        })}
      </div>
      <div className="vlabels">{columns.map((c, i) => <div key={i}>{c.label}</div>)}</div>
      <ul className="legend legend-inline">
        {columns.length ? columns[0].parts.map((p, j) => <li key={j}><span className="dot" style={{ background: p.color }}></span>{p.name}</li>) : null}
      </ul>
    </>
  );
}

/* series: [{ name, color }]; groups: [{ label, values: [n per series] }]. Grouped column chart with gridlines and legend. */
export function groupedColumnChart(series, groups, { signed = false } = {}) {
  if (!groups.length) return <NoData />;
  let max = 1, min = 0;
  for (const g of groups) for (let j = 0; j < series.length; j++) {
    if (g.values[j] > max) max = g.values[j];
    if (signed && g.values[j] < min) min = g.values[j];
  }
  const W = 760, H = 280, L = 44, R = 12, T = 24, B = 40, pw = W - L - R, ph = H - T - B, slot = pw / groups.length;
  const yAt = value => T + ph - (value - min) / (max - min) * ph;
  const baseline = yAt(0);
  const barW = Math.max(2, Math.min(28, slot * 0.8 / series.length)), showVals = groups.length <= 16, step = Math.ceil(groups.length / 16);
  const svg = [];
  for (let g = 0; g <= 4; g++) {
    const gv = min + (max - min) * g / 4, gy = yAt(gv).toFixed(1);
    svg.push(<line key={'gl' + g} x1={L} y1={gy} x2={W - R} y2={gy} stroke="#e6e6e8" />);
    svg.push(<text key={'gt' + g} x={L - 6} y={+gy + 4} textAnchor="end" fontSize="11" fill="#616163">{Math.round(gv)}</text>);
  }
  groups.forEach((grp, i) => {
    const x0 = L + i * slot + (slot - barW * series.length) / 2;
    for (let j = 0; j < series.length; j++) {
      const v = grp.values[j], h = Math.abs(yAt(v) - baseline), x = (x0 + j * barW).toFixed(1), y = Math.min(baseline, yAt(v)).toFixed(1);
      svg.push(<rect key={'r' + i + '_' + j} x={x} y={y} width={(barW - 1).toFixed(1)} height={h.toFixed(1)} rx="2" fill={series[j].color}><title>{grp.label + ' - ' + series[j].name + ': ' + v}</title></rect>);
      if (showVals && v) svg.push(<text key={'v' + i + '_' + j} x={(+x + barW / 2).toFixed(1)} y={v < 0 ? +y + h + 12 : +y - 4} textAnchor="middle" fontSize="10" fontWeight="bold" fill={series[j].color}>{v}</text>);
    }
    if (i % step === 0) svg.push(<text key={'x' + i} x={(L + i * slot + slot / 2).toFixed(1)} y={H - B + 18} textAnchor="middle" fontSize="11" fill="#616163">{grp.label}</text>);
  });
  return (
    <>
      <svg className="gcol-chart" viewBox={'0 0 ' + W + ' ' + H} width="100%" height={H} preserveAspectRatio="xMidYMid meet">
        <line x1={L} y1={baseline} x2={W - R} y2={baseline} stroke="#d0d0d3" />
        {svg}
      </svg>
      {series.length > 1 ? <ul className="legend legend-inline">{series.map((s, j) => <li key={j}><span className="dot" style={{ background: s.color }}></span>{s.name}</li>)}</ul> : null}
    </>
  );
}

function idealTimeChartFrame(children, label) {
  return (
    <svg className="gcol-chart" viewBox="0 0 760 320" width="100%" height="320" role="img" aria-label={label}>
      {children}
    </svg>
  );
}

function idealTimeChartGrid(max, formatValue = value => String(Math.round(value))) {
  const W = 760, L = 54, R = 14, T = 26, B = 54, plotHeight = 320 - T - B;
  const yAt = value => T + plotHeight - value / max * plotHeight;
  return {
    baseline: T + plotHeight,
    plotHeight,
    yAt,
    elements: Array.from({ length: 5 }, (_, index) => {
      const value = max * index / 4, y = yAt(value);
      return (
        <g key={'ideal-grid-' + index}>
          <line x1={L} y1={y} x2={W - R} y2={y} stroke="#e6e6e8" />
          <text x={L - 8} y={y + 4} textAnchor="end" fontSize="11" fill="#616163">{formatValue(value)}</text>
        </g>
      );
    })
  };
}

export function idealTimeBlocksBarChart(rows) {
  if (!rows.length) return <NoData />;
  const W = 760, L = 54, R = 14, T = 26, B = 54, plotWidth = W - L - R;
  const max = Math.max(1, ...rows.flatMap(row => [row.over5Minutes, row.over10Minutes]));
  const grid = idealTimeChartGrid(max), slot = plotWidth / rows.length, barWidth = Math.min(22, slot * 0.32);
  const series = [
    { key: 'over5Minutes', label: 'Total Ideal Blocks (More than 5 Mins)', color: '#1e88e5' },
    { key: 'over10Minutes', label: 'Total Ideal Blocks (More than 10 Mins)', color: '#fb8c00' }
  ];
  return (
    <div className="ideal-time-chart">
      {idealTimeChartFrame(
        <>
          {grid.elements}
          <line x1={L} y1={grid.baseline} x2={W - R} y2={grid.baseline} stroke="#d0d0d3" />
          {rows.map((row, index) => {
            const center = L + slot * (index + 0.5);
            return (
              <g key={row.employee_number}>
                {series.map((item, seriesIndex) => {
                  const value = Number(row[item.key]) || 0;
                  const height = value / max * grid.plotHeight;
                  const x = center + (seriesIndex === 0 ? -barWidth : 0);
                  const y = grid.baseline - height;
                  return (
                    <g key={item.key}>
                      <rect x={x} y={y} width={barWidth - 2} height={height} rx="2" fill={item.color}>
                        <title>{`${row.operator} · ${item.label}: ${value}`}</title>
                      </rect>
                      <text x={x + (barWidth - 2) / 2} y={y - 4} textAnchor="middle" fontSize="10" fill={item.color}>{value}</text>
                    </g>
                  );
                })}
                <text x={center} y={grid.baseline + 20} textAnchor="middle" fontSize="10" fill="#616163">{row.employee_number}</text>
              </g>
            );
          })}
        </>,
        'Grouped bar chart comparing ideal movement blocks over 5 and over 10 minutes for the 10 listed operators'
      )}
      <ul className="legend legend-inline">
        {series.map(item => <li key={item.key}><span className="dot" style={{ background: item.color }}></span>{item.label}</li>)}
      </ul>
    </div>
  );
}

function chartDuration(seconds) {
  const total = Math.max(0, Math.round(Number(seconds) || 0));
  const hours = Math.floor(total / 3600), minutes = Math.floor((total % 3600) / 60), remainder = total % 60;
  return hours ? `${hours}h ${minutes}m ${remainder}s` : minutes ? `${minutes}m ${remainder}s` : `${remainder}s`;
}

export function highestIdealTimeBarChart(rows) {
  if (!rows.length) return <NoData />;
  const W = 760, L = 62, R = 14, T = 26, B = 54, plotWidth = W - L - R;
  const max = Math.max(1, ...rows.map(row => Number(row.highestGapSeconds) || 0));
  const grid = idealTimeChartGrid(max, value => chartDuration(value));
  const slot = plotWidth / rows.length, barWidth = Math.min(34, slot * 0.58);
  return idealTimeChartFrame(
    <>
      {grid.elements}
      <line x1={L} y1={grid.baseline} x2={W - R} y2={grid.baseline} stroke="#d0d0d3" />
      {rows.map((row, index) => {
        const value = Number(row.highestGapSeconds) || 0;
        const height = value / max * grid.plotHeight;
        const x = L + slot * (index + 0.5) - barWidth / 2;
        const y = grid.baseline - height;
        return (
          <g key={row.employee_number}>
            <rect x={x} y={y} width={barWidth} height={height} rx="3" fill="#43a047">
              <title>{`${row.operator} · Highest Ideal Time: ${chartDuration(value)}`}</title>
            </rect>
            <text x={x + barWidth / 2} y={y - 5} textAnchor="middle" fontSize="10" fill="#387c3c">{chartDuration(value)}</text>
            <text x={x + barWidth / 2} y={grid.baseline + 20} textAnchor="middle" fontSize="10" fill="#616163">{row.employee_number}</text>
          </g>
        );
      })}
    </>,
    'Vertical bar chart of highest ideal movement time for the 10 listed operators'
  );
}
