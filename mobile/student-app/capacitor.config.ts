import type { CapacitorConfig } from "@capacitor/cli";

const config: CapacitorConfig = {
  appId: "app.endandbeginning.student",
  appName: "النهاية والبداية",
  webDir: "www",
  server: {
    url: "https://end-and-beginning.vercel.app/panel",
    cleartext: false,
    allowNavigation: [
      "end-and-beginning.vercel.app",
      "*.supabase.co",
      "accounts.google.com",
    ],
  },
  android: {
    allowMixedContent: false,
    backgroundColor: "#050a18",
  },
  plugins: {
    PushNotifications: {
      presentationOptions: ["badge", "sound", "alert"],
    },
    StatusBar: {
      style: "DARK",
      backgroundColor: "#050a18",
    },
  },
};

export default config;
