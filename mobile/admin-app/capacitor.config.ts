import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "app.endandbeginning.admin",
  appName: "إدارة النهاية والبداية",
  webDir: "www",
  server: {
    url: "https://end-and-beginning.vercel.app/admin",
    cleartext: false,
    allowNavigation: [
      "end-and-beginning.vercel.app",
      "*.supabase.co",
    ],
  },
  android: {
    allowMixedContent: false,
    backgroundColor: "#050a18",
  },
  plugins: {
    StatusBar: {
      style: "DARK",
      backgroundColor: "#050a18",
    },
  },
};

export default config;
