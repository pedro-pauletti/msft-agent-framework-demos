import { useId } from "react";
import { axisDate, date } from "./fleet-model";

type Series = { label: string; color: string; values: (number | undefined)[] };

export function FleetChart({ title, caption, buckets, series, selected, onSelect, format, formatAxis, line = false, days = false }: {
  title: string; caption: string; buckets: number[]; series: Series[]; selected: number;
  onSelect: (index: number) => void; format: (value: number) => string;
  formatAxis?: (value: number) => string; line?: boolean; days?: boolean;
}) {
  const heading = useId();
  const total = buckets.map((_, i) => series.reduce((sum, item) => sum + (item.values[i] ?? 0), 0));
  const max = Math.max(...total, 0);
  const top = 7, bottom = 111, left = 54, width = 428;
  const dx = width / Math.max(buckets.length, 1);
  const x = (i: number) => left + dx * (i + .5);
  const y = (value: number) => bottom - (bottom - top) * value / (max || 1);
  const hasData = series.some(({ values }) => values.some((value) => value !== undefined));
  const tickIndexes = new Set([0, ...[.25, .5, .75, 1].map((value) => Math.round((buckets.length - 1) * value))]);
  return <figure className="fleet-chart" aria-labelledby={heading}>
    <figcaption className="fleet-chart-head"><h3 id={heading}>{title}</h3><p>{caption}</p></figcaption>
    {!hasData ? <p className="fleet-chart-empty">Sem dados disponíveis nesta seleção.</p> : <>
      <svg viewBox="0 0 490 136" aria-hidden="true">
        {[1, .5, 0].map((fraction) => <g key={fraction}>
          <line x1={left} x2={left + width} y1={y((max || 1) * fraction)} y2={y((max || 1) * fraction)} />
          <text x={left - 6} y={y((max || 1) * fraction) + 4} textAnchor="end">
            {max ? (formatAxis ?? format)(max * fraction) : fraction === 0 ? "0" : ""}
          </text>
        </g>)}
        <rect x={x(selected) - dx / 2} y={top} width={dx} height={bottom - top} fill="var(--blue-wash)" />
        {line ? series.map(({ color, label, values }) => {
          let previousDefined = false;
          const path = values.map((value, i) => {
            const command = previousDefined ? "L" : "M";
            previousDefined = value !== undefined;
            return value === undefined ? "" : `${command}${x(i)},${y(value)}`;
          }).join(" ");
          return <g key={label}>
            <path d={path} fill="none" stroke={color} strokeWidth={2} />
            {values.map((value, i) => value === undefined ? null : <circle key={i} cx={x(i)} cy={y(value)} r={i === selected ? 4 : 2} fill={color} />)}
          </g>;
        }) : buckets.map((at, i) => {
          let base = 0;
          return <g key={at}>{series.map(({ color, label, values }) => {
            const value = values[i] ?? 0;
            const origin = y(base);
            base += value;
            return value ? <rect key={label} x={x(i) - dx * .32} y={y(base)} width={dx * .64} height={origin - y(base)} fill={color} /> : null;
          })}</g>;
        })}
        {buckets.map((at, i) => <g key={at}>
          {tickIndexes.has(i) && <text x={x(i)} y={bottom + 17} textAnchor="middle">{axisDate(at, days)}</text>}
          <rect className="fleet-chart-target" x={x(i) - dx / 2} y={top} width={dx} height={bottom - top} fill="transparent"
            onMouseEnter={() => onSelect(i)} onClick={() => onSelect(i)} />
        </g>)}
      </svg>
      <dl className="fleet-chart-key">
        <div><dt>Intervalo UTC</dt><dd>{date(buckets[selected])}</dd></div>
        {series.map(({ color, label, values }) => {
          const value = values[selected];
          return <div key={label}><dt><i style={{ backgroundColor: color }} />{label}</dt>
            <dd>{value === undefined ? "—" : format(value)}</dd></div>;
        })}
      </dl>
    </>}
  </figure>;
}
