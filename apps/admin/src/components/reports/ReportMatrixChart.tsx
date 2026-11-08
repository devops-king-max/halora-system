import { Typography } from 'antd';
import type { ReportMatrix } from '@halora/api-client';

// Dependency-free SVG bars. Values come only from the loaded report; nothing is invented here.
const palette = ['var(--ant-color-primary, #c2185b)', '#2f9e8f', '#d98324'];
const money = (value: number) => `${Math.round(value).toLocaleString('vi-VN')} ₫`;
const compact = (value: number) => new Intl.NumberFormat('vi-VN', { notation: 'compact', maximumFractionDigits: 1 }).format(value);

interface Series { name: string; values: number[]; }

function BarGroups({ title, labels, series, format }: { title: string; labels: string[]; series: Series[]; format: (value: number) => string }) {
  const width = Math.max(480, labels.length * (series.length * 22 + 28) + 72), height = 240, left = 56, bottom = 40, top = 12;
  const max = Math.max(1, ...series.flatMap(item => item.values));
  const min = Math.min(0, ...series.flatMap(item => item.values));
  const span = max - min || 1, plot = height - top - bottom;
  const y = (value: number) => top + ((max - value) / span) * plot, zero = y(0);
  const slot = (width - left - 12) / Math.max(1, labels.length), bar = Math.min(28, (slot - 12) / series.length);
  return <figure className="report-chart" aria-label={title}>
    <figcaption><Typography.Text strong>{title}</Typography.Text></figcaption>
    <div className="report-chart-scroll">
      <svg role="img" aria-label={title} viewBox={`0 0 ${width} ${height}`} width={width} height={height}>
        {[0, 0.5, 1].map(step => {
          const value = min + span * step;
          return <g key={step}><line x1={left} x2={width - 8} y1={y(value)} y2={y(value)} stroke="currentColor" opacity={0.12} /><text x={left - 6} y={y(value) + 4} textAnchor="end" fontSize="11" fill="currentColor" opacity={0.7}>{compact(value)}</text></g>;
        })}
        <line x1={left} x2={width - 8} y1={zero} y2={zero} stroke="currentColor" opacity={0.4} />
        {labels.map((label, index) => {
          const x0 = left + slot * index + (slot - bar * series.length) / 2;
          return <g key={label + index}>
            {series.map((item, seriesIndex) => {
              const value = item.values[index], barTop = Math.min(y(value), zero), barHeight = Math.max(1, Math.abs(y(value) - zero));
              return <rect key={item.name} x={x0 + bar * seriesIndex} y={barTop} width={bar - 2} height={barHeight} fill={palette[seriesIndex % palette.length]} rx={2}><title>{`${item.name} · ${label}: ${format(value)}`}</title></rect>;
            })}
            <text x={left + slot * index + slot / 2} y={height - 18} textAnchor="middle" fontSize="11" fill="currentColor">{label}</text>
          </g>;
        })}
      </svg>
    </div>
    {series.length > 1 && <ul className="report-chart-legend">{series.map((item, index) => <li key={item.name}><i style={{ background: palette[index % palette.length] }} />{item.name}</li>)}</ul>}
  </figure>;
}

export function ReportMatrixChart({ report }: { report: ReportMatrix }) {
  const labels = report.periods.map(period => period.label);
  if (!labels.length) return null;
  const amounts = (values: { amount: string }[]) => values.map(value => Number(value.amount));
  if (report.type === 'summary') {
    return <BarGroups title="Thu, chi và lợi nhuận theo kỳ" labels={labels} format={money} series={report.rows.map(row => ({ name: row.name, values: amounts(row.values) }))} />;
  }
  const totals = report.totals?.values;
  if (!totals) return null;
  if (report.type === 'products') {
    return <div className="report-chart-pair">
      <BarGroups title="Tổng số lượng theo kỳ" labels={labels} format={value => value.toLocaleString('vi-VN')} series={[{ name: 'Số lượng', values: totals.map(value => value.quantity ?? 0) }]} />
      <BarGroups title="Tổng thành tiền theo kỳ" labels={labels} format={money} series={[{ name: 'Thành tiền', values: amounts(totals) }]} />
    </div>;
  }
  return <BarGroups title="Tổng tiền theo kỳ" labels={labels} format={money} series={[{ name: 'Tổng tiền', values: amounts(totals) }]} />;
}
