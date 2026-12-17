import React from "react";
import { RouterProvider } from "react-router-dom";
import { ConfigProvider } from "antd";
import viVN from "antd/locale/vi_VN";
import { QueryClientProvider } from "@tanstack/react-query";
import { queryClient } from "./api";
import { AuthProvider } from "./context/AuthContext";
import { router } from "./router";
import "dayjs/locale/vi";

export const App: React.FC = () => {
  return (
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <ConfigProvider
          locale={viVN}
          theme={{
            token: {
              colorPrimary: "#c05c74",
              colorLink: "#c05c74",
              colorLinkHover: "#a8455c",
              colorSuccess: "#16a34a",
              colorWarning: "#d97706",
              colorError: "#dc2626",
              colorInfo: "#2563eb",
              colorBgLayout: "#faf7f5",
              colorBgContainer: "#ffffff",
              borderRadius: 10,
              fontFamily:
                "'Plus Jakarta Sans', -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, 'Helvetica Neue', Arial, sans-serif",
            },
            components: {
              Menu: {
                darkItemBg: "#0c0a09",
                darkSubMenuItemBg: "#141211",
                darkItemSelectedBg: "#c05c74",
                darkItemSelectedColor: "#ffffff",
                darkItemColor: "#d6d3d1",
                darkItemHoverColor: "#ffffff",
                darkItemHoverBg: "#1c1917",
                itemBorderRadius: 8,
                itemMarginInline: 8,
              },
              Button: {
                controlHeight: 38,
                borderRadius: 8,
              },
              Table: {
                headerBg: "#faf6f7",
                headerColor: "#1c1517",
                rowHoverBg: "#fdf8f9",
                borderRadius: 10,
              },
              Card: {
                borderRadiusLG: 12,
              },
              Tag: {
                borderRadiusSM: 999,
              },
              Input: {
                controlHeight: 38,
                borderRadius: 8,
              },
              Select: {
                controlHeight: 38,
                borderRadius: 8,
              },
              DatePicker: {
                controlHeight: 38,
                borderRadius: 8,
              },
            },
          }}
        >
          <RouterProvider router={router} />
        </ConfigProvider>
      </AuthProvider>
    </QueryClientProvider>
  );
};
