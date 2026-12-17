import React, { useState } from "react";

export interface DonutSlice {
  key: string;
  label: string;
  value: number;
  color: string;
  formattedValue?: string;
}

export interface SimpleDonutChartProps {
  slices: DonutSlice[];
  size?: number;
  thickness?: number;
  centerLabel?: string;
  centerValue?: string;
  unit?: string;
  showLegend?: boolean;
}

export const SimpleDonutChart: React.FC<SimpleDonutChartProps> = ({
  slices,
  size = 180,
  thickness = 22,
  centerLabel = "Tổng cộng",
  centerValue,
  unit = "",
  showLegend = true,
}) => {
  const [hoverIndex, setHoverIndex] = useState<number | null>(null);

  const validSlices = slices.filter((s) => s.value > 0);
  const total = validSlices.reduce((sum, s) => sum + s.value, 0);

  const center = size / 2;
  const radius = (size - thickness) / 2;
  const circumference = 2 * Math.PI * radius;

  // Compute offsets for each slice
  let accumulated = 0;
  const slicesWithOffsets = validSlices.map((s) => {
    const sliceLen = total > 0 ? (s.value / total) * circumference : 0;
    const offset = accumulated;
    accumulated += sliceLen;
    const pct = total > 0 ? Math.round((s.value / total) * 100) : 0;
    return {
      ...s,
      sliceLen,
      offset,
      pct,
    };
  });

  const activeSlice = hoverIndex !== null ? slicesWithOffsets[hoverIndex] : null;

  return (
    <div style={{ display: "flex", flexDirection: "column", alignItems: "center", width: "100%" }}>
      {/* Donut SVG Ring */}
      <div style={{ position: "relative", width: size, height: size, margin: "8px auto" }}>
        <svg
          viewBox={`0 0 ${size} ${size}`}
          width={size}
          height={size}
          style={{ overflow: "visible" }}
        >
          {/* Base background ring */}
          <circle
            cx={center}
            cy={center}
            r={radius}
            fill="transparent"
            stroke="#f5edea"
            strokeWidth={thickness}
          />

          {/* Slices */}
          {slicesWithOffsets.map((s, idx) => {
            const isHovered = hoverIndex === idx;
            return (
              <circle
                key={s.key}
                cx={center}
                cy={center}
                r={radius}
                fill="transparent"
                stroke={s.color}
                strokeWidth={isHovered ? thickness + 4 : thickness}
                strokeDasharray={`${s.sliceLen} ${circumference - s.sliceLen}`}
                strokeDashoffset={-s.offset}
                transform={`rotate(-90 ${center} ${center})`}
                style={{
                  transition: "stroke-width 0.2s ease, opacity 0.2s ease",
                  cursor: "pointer",
                  opacity: hoverIndex === null || isHovered ? 1 : 0.6,
                }}
                onMouseEnter={() => setHoverIndex(idx)}
                onMouseLeave={() => setHoverIndex(null)}
              />
            );
          })}
        </svg>

        {/* Center Text Display */}
        <div
          style={{
            position: "absolute",
            top: 0,
            left: 0,
            right: 0,
            bottom: 0,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            pointerEvents: "none",
            textAlign: "center",
            padding: 10,
          }}
        >
          {total === 0 ? (
            <div style={{ fontSize: 12, color: "#8c8c8c" }}>Chưa có dữ liệu</div>
          ) : activeSlice ? (
            <>
              <div
                style={{
                  fontSize: 11,
                  fontWeight: 600,
                  color: activeSlice.color,
                  maxWidth: size - thickness * 2 - 12,
                  whiteSpace: "nowrap",
                  overflow: "hidden",
                  textOverflow: "ellipsis",
                }}
              >
                {activeSlice.label}
              </div>
              <div
                style={{
                  fontSize: 18,
                  fontWeight: 700,
                  color: "#1c1517",
                  lineHeight: 1.2,
                  marginTop: 2,
                }}
              >
                {activeSlice.pct}%
              </div>
              <div style={{ fontSize: 10.5, color: "#8c8c8c", marginTop: 2 }}>
                {activeSlice.formattedValue || `${activeSlice.value} ${unit}`}
              </div>
            </>
          ) : (
            <>
              <div style={{ fontSize: 11, color: "#8c8c8c", fontWeight: 500 }}>
                {centerLabel}
              </div>
              <div
                style={{
                  fontSize: 20,
                  fontWeight: 700,
                  color: "#1c1517",
                  lineHeight: 1.2,
                  marginTop: 2,
                }}
              >
                {centerValue || `${total} ${unit}`}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Legend items */}
      {showLegend && validSlices.length > 0 && (
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            gap: 6,
            width: "100%",
            marginTop: 12,
            paddingTop: 10,
            borderTop: "1px solid #f0eceb",
          }}
        >
          {slicesWithOffsets.map((s, idx) => {
            const isHovered = hoverIndex === idx;
            return (
              <div
                key={s.key}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  padding: "4px 8px",
                  borderRadius: 6,
                  background: isHovered ? "rgba(0,0,0,0.03)" : "transparent",
                  cursor: "pointer",
                  transition: "background 0.15s ease",
                }}
                onMouseEnter={() => setHoverIndex(idx)}
                onMouseLeave={() => setHoverIndex(null)}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <span
                    style={{
                      width: 8,
                      height: 8,
                      borderRadius: "50%",
                      backgroundColor: s.color,
                      display: "inline-block",
                      flexShrink: 0,
                    }}
                  />
                  <span
                    style={{
                      fontSize: 12,
                      fontWeight: isHovered ? 600 : 400,
                      color: isHovered ? "#1c1517" : "#595959",
                    }}
                  >
                    {s.label}
                  </span>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                  <span
                    style={{
                      fontSize: 12,
                      fontWeight: 600,
                      color: "#1c1517",
                    }}
                  >
                    {s.formattedValue || s.value}
                  </span>
                  <span
                    style={{
                      fontSize: 10.5,
                      fontWeight: 600,
                      color: s.color,
                      background: `${s.color}18`,
                      padding: "1px 6px",
                      borderRadius: 10,
                    }}
                  >
                    {s.pct}%
                  </span>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
