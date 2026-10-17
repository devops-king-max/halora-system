import React, { useState } from "react";
import { formatVnd } from "../../utils/format";

interface ChartPoint {
  period: string;
  value: string;
}

interface SimpleSvgChartProps {
  points: ChartPoint[];
  unit: string;
  color?: string;
  height?: number;
}

export const SimpleSvgChart: React.FC<SimpleSvgChartProps> = ({
  points,
  unit,
  color = "#c05c74",
  height = 200,
}) => {
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  if (!points || points.length === 0) {
    return (
      <div
        style={{
          height,
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          color: "#8c8c8c",
          fontSize: 13,
        }}
      >
        Chưa có chuỗi số liệu
      </div>
    );
  }

  const numericValues = points.map((p) => parseFloat(p.value) || 0);
  const minVal = Math.min(...numericValues);
  const maxVal = Math.max(...numericValues);
  const range = maxVal - minVal || (maxVal > 0 ? maxVal : 1);

  const paddingLeft = 40;
  const paddingRight = 20;
  const paddingTop = 20;
  const paddingBottom = 30;
  const chartWidth = 500;
  const effectiveWidth = chartWidth - paddingLeft - paddingRight;
  const effectiveHeight = height - paddingTop - paddingBottom;

  const coords = points.map((pt, idx) => {
    const val = parseFloat(pt.value) || 0;
    const x =
      paddingLeft +
      (points.length > 1
        ? (idx / (points.length - 1)) * effectiveWidth
        : effectiveWidth / 2);
    const normalizedY = (val - minVal) / range;
    const y = paddingTop + effectiveHeight - normalizedY * effectiveHeight;
    return { x, y, pt, val };
  });

  const pathD = coords.reduce((acc, curr, idx) => {
    return idx === 0 ? `M ${curr.x} ${curr.y}` : `${acc} L ${curr.x} ${curr.y}`;
  }, "");

  const areaD =
    coords.length > 0
      ? `${pathD} L ${coords[coords.length - 1].x} ${
          paddingTop + effectiveHeight
        } L ${coords[0].x} ${paddingTop + effectiveHeight} Z`
      : "";

  const formatValue = (v: number) => {
    if (unit === "VND") return formatVnd(String(Math.round(v)));
    return new Intl.NumberFormat("vi-VN").format(Math.round(v));
  };

  return (
    <div style={{ position: "relative", width: "100%", height }}>
      <svg
        viewBox={`0 0 ${chartWidth} ${height}`}
        style={{ width: "100%", height: "100%", overflow: "visible" }}
        preserveAspectRatio="none"
      >
        <defs>
          <linearGradient id={`grad-${color}`} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="0.25" />
            <stop offset="100%" stopColor={color} stopOpacity="0.0" />
          </linearGradient>
        </defs>

        {/* Horizontal grid lines */}
        {[0, 0.5, 1].map((pct, i) => {
          const y = paddingTop + effectiveHeight * (1 - pct);
          const gridVal = minVal + range * pct;
          return (
            <g key={i}>
              <line
                x1={paddingLeft}
                y1={y}
                x2={chartWidth - paddingRight}
                y2={y}
                stroke="#f0f0f0"
                strokeDasharray="4 4"
              />
              <text
                x={paddingLeft - 6}
                y={y + 4}
                textAnchor="end"
                fontSize="9"
                fill="#bfbfbf"
              >
                {gridVal >= 1000000
                  ? `${(gridVal / 1000000).toFixed(1)}M`
                  : gridVal >= 1000
                  ? `${(gridVal / 1000).toFixed(0)}k`
                  : Math.round(gridVal)}
              </text>
            </g>
          );
        })}

        {/* Gradient fill */}
        {areaD && <path d={areaD} fill={`url(#grad-${color})`} />}

        {/* Trend line */}
        {pathD && (
          <path
            d={pathD}
            fill="none"
            stroke={color}
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        )}

        {/* Data points & Interaction triggers */}
        {coords.map((c, idx) => (
          <g key={idx}>
            <circle
              cx={c.x}
              cy={c.y}
              r={hoverIndex === idx ? 5 : 3.5}
              fill="#fff"
              stroke={color}
              strokeWidth="2"
              style={{ transition: "all 0.15s ease" }}
            />
            {/* Transparent wider target for hover */}
            <circle
              cx={c.x}
              cy={c.y}
              r="14"
              fill="transparent"
              style={{ cursor: "pointer" }}
              onMouseEnter={() => setHoverIndex(idx)}
              onMouseLeave={() => setHoverIndex(null)}
            />
          </g>
        ))}

        {/* X axis labels */}
        {coords.map((c, idx) => {
          // Show every other label if many points
          const show =
            coords.length <= 7 ||
            idx === 0 ||
            idx === coords.length - 1 ||
            idx % Math.ceil(coords.length / 5) === 0;
          if (!show) return null;
          return (
            <text
              key={idx}
              x={c.x}
              y={height - 8}
              textAnchor="middle"
              fontSize="10"
              fill="#8c8c8c"
            >
              {c.pt.period}
            </text>
          );
        })}
      </svg>

      {/* Floating Tooltip */}
      {hoverIndex !== null && coords[hoverIndex] && (
        <div
          style={{
            position: "absolute",
            left: `${(coords[hoverIndex].x / chartWidth) * 100}%`,
            top: `${(coords[hoverIndex].y / height) * 100}%`,
            transform: "translate(-50%, -125%)",
            background: "rgba(30, 41, 59, 0.92)",
            color: "#fff",
            padding: "4px 8px",
            borderRadius: 6,
            fontSize: 11,
            pointerEvents: "none",
            whiteSpace: "nowrap",
            boxShadow: "0 4px 12px rgba(0,0,0,0.15)",
            zIndex: 10,
          }}
        >
          <div style={{ opacity: 0.8, fontSize: 10 }}>{coords[hoverIndex].pt.period}</div>
          <div style={{ fontWeight: 600 }}>{formatValue(coords[hoverIndex].val)}</div>
        </div>
      )}
    </div>
  );
};
