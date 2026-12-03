import type { ThemeConfig } from "antd";

export const warmTheme: ThemeConfig = {
  token: {
    colorPrimary: "#de5c3c",
    colorInfo: "#de5c3c",
    colorSuccess: "#2f7d68",
    colorWarning: "#b9791f",
    colorError: "#c34a2c",
    colorTextBase: "#251f19",
    colorBgBase: "#f9f4ec",
    colorBgContainer: "#fffdf9",
    colorBgElevated: "#fffdf9",
    colorBorder: "#eadccb",
    colorBorderSecondary: "#f0e5d9",
    borderRadius: 10,
    borderRadiusLG: 14,
    fontFamily:
      '"Avenir Next", -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
    fontSize: 14,
    controlHeight: 38,
  },
  components: {
    Button: {
      fontWeight: 600,
      primaryShadow:
        "0 8px 16px -8px rgba(222, 92, 60, 0.75), inset 0 -2px 0 rgba(0, 0, 0, 0.12)",
    },
    Notification: {
      borderRadiusLG: 14,
    },
  },
};
