import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.tournamenthero.app',
  appName: 'Tournament Hero',
  webDir: 'dist',
  backgroundColor: '#0A0A0A',
  server: {
    url: 'https://ais-pre-sgjahlwpubzyelkxyhubpe-160309078995.asia-southeast1.run.app',
    cleartext: false,
  },
};

export default config;
