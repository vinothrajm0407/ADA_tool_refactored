export const BRAND = {
  productName: 'AccessZen',
  productTagline: 'Scan & Fix',
  companyName: 'United Techno',
};

// Pages that are switched off for now. Set to true to bring one back.
export const FEATURES = {
  notificationsPage: false,
  // Opening a browser window for a person (sign in, pass a bot check) only works
  // when the tool runs on your own PC. The Docker build sets VITE_HOSTED=true.
  localBrowserWindow: import.meta.env.VITE_HOSTED !== 'true',
};
