import React, { useState } from "react";
import { formatVnd } from "../../utils/format";

export interface ChartPoint {
  period: string;
  value: string;
}

export interface SimpleBarChartProps {
  points: ChartPoint[];
  unit: string;
  color?: string;
  height?: number;
}

export const SimpleBarChart: React.FC<SimpleBarChartProps> = ({
  points,
  unit,
  color = "#c05c74",
  height = 220,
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
  const rawMax = Math.max(...numericValues, 0);
  // Add 10% headroom so bars don't touch the top ceiling
  const maxVal = rawMax > 0 ? rawMax * 1.15 : 100;

  const paddingLeft = 48;
  const paddingRight = 20;
  const paddingTop = 24;
  const paddingBottom = 32;
  const chartWidth = 560;
  const effectiveWidth = chartWidth - paddingLeft - paddingRight;
  const effectiveHeight = height - paddingTop - paddingBottom;

  const formatValue = (v: number) => {
    if (unit === "VND") return formatVnd(String(Math.round(v)));
    return new Intl.NumberFormat("vi-VN").format(Math.round(v));
  };

  const formatAxisLabel = (val: number) => {
    if (val >= 1000000) return `${(val / 1000000).toFixed(1)}M`;
    if (val >= 1000) return `${(val / 1000).toFixed(0)}k`;
    return Math.round(val).toString();
  };

  // Bar dimensions
  const slotWidth = effectiveWidth / points.length;
  const barWidth = Math.min(36, Math.max(14, slotWidth * 0.55));
  const gradId = `bar-grad-${color.replace("#", "")}`;

  return (
    <div style={{ position: "relative", width: "100%", height }}>
      <svg
        viewBox={`0 0 ${chartWidth} ${height}`}
        style={{ width: "100%", height: "100%", overflow: "visible" }}
        preserveAspectRatio="none"
      >
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity="1" />
            <stop offset="100%" stopColor={color} stopOpacity="0.75" />
          </linearGradient>
          <filter id="barShadow" x="-10%" y="-10%" width="120%" height="120%">
            <feDropShadow dx="0" dy="2" stdDeviation="3" floodOpacity="0.12" />
          </filter>
        </defs>

        {/* Horizontal grid lines */}
        {[0, 0.33, 0.66, 1].map((pct, i) => {
          const y = paddingTop + effectiveHeight * (1 - pct);
          const gridVal = maxVal * pct;
          return (
            <g key={i}>
              <line
                x1={paddingLeft}
                y1={y}
                x2={chartWidth - paddingRight}
                y2={y}
                stroke={i === 0 ? "#e8e5e5" : "#f3f0ef"}
                strokeDasharray={i === 0 ? "none" : "4 4"}
              />
              <text
                x={paddingLeft - 8}
                y={y + 4}
                textAnchor="end"
                fontSize="9"
                fontWeight="500"
                fill="#8c8c8c"
              >
                {formatAxisLabel(gridVal)}
              </text>
            </g>
          );
        })}

        {/* Column Bars */}
        {points.map((pt, idx) => {
          const val = parseFloat(pt.value) || 0;
          const barHeight = val > 0 ? (val / maxVal) * effectiveHeight : 3;
          const x = paddingLeft + idx * slotWidth + (slotWidth - barWidth) / 2;
          const y = paddingTop + effectiveHeight - barHeight;
          const isHovered = hoverIndex === idx;

          return (
            <g
              key={idx}
              style={{ cursor: "pointer" }}
              onMouseEnter={() => setHoverIndex(idx)}
              onMouseLeave={() => setHoverIndex(null)}
            >
              {/* Invisible wider target for easier hover */}
              <rect
                x={paddingLeft + idx * slotWidth}
                y={paddingTop}
                width={slotWidth}
                height={effectiveHeight}
                fill="transparent"
              />

              {/* Column Bar */}
              <rect
                x={x}
                y={y}
                width={barWidth}
                height={barHeight}
                rx={val > 0 ? 4 : 2}
                ry={val > 0 ? 4 : 2}
                fill={val > 0 ? `url(#${gradId})` : "#e8e5e5"}
                filter={val > 0 && isHovered ? "url(#barShadow)" : undefined}
                style={{
                  transition: "all 0.2s cubic-bezier(0.16, 1, 0.3, 1)",
                  opacity: hoverIndex === null || isHovered ? 1 : 0.65,
                  transform: isHovered && val > 0 ? "scaleY(1.02)" : "none",
                  transformOrigin: `center ${paddingTop + effectiveHeight}px`,
                }}
              />

              {/* Value indicator on bar top if non-zero */}
              {val > 0 && (
                <text
                  x={x + barWidth / 2}
                  y={y - 6}
                  textAnchor="middle"
                  fontSize="9.5"
                  fontWeight="600"
                  fill={isHovered ? color : "#8c8c8c"}
                >
                  {formatAxisLabel(val)}
                </text>
              )}

              {/* X Axis period label */}
              <text
                x={x + barWidth / 2}
                y={height - 10}
                textAnchor="middle"
                fontSize="10"
                fontWeight={isHovered ? "600" : "400"}
                fill={isHovered ? "#1c1517" : "#8c8c8c"}
              >
                {pt.period}
              </text>
            </g>
          );
        })}
      </svg>

      {/* Floating Tooltip */}
      {hoverIndex !== null && points[hoverIndex] && (
        <div
          style={{
            position: "absolute",
            left: `${
              ((paddingLeft +
                hoverIndex * slotWidth +
                slotWidth / 2) /
                chartWidth) *
              100
            }%`,
            top: `${
              ((paddingTop +
                effectiveHeight -
                ((parseFloat(points[hoverIndex].value) || 0) / maxVal) *
                  effectiveHeight) /
                height) *
              100
            }%`,
            transform: "translate(-50%, -130%)",
            background: "#1c1517",
            color: "#ffffff",
            padding: "5px 10px",
            borderRadius: 7,
            fontSize: 11,
            pointerEvents: "none",
            whiteSpace: "nowrap",
            boxShadow: "0 6px 16px rgba(0,0,0,0.18)",
            zIndex: 10,
          }}
        >
          <div style={{ opacity: 0.75, fontSize: 10 }}>{points[hoverIndex].period}</div>
          <div style={{ fontWeight: 700, color: "#f87171" }}>
            {formatValue(parseFloat(points[hoverIndex].value) || 0)}
          </div>
        </div>
      )}
    </div>
  );
};
