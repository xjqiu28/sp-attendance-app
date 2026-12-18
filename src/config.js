// Deployed Apps Script Web App URL. PR preview / staging builds
// override it via VITE_WEB_APP_URL so they can point at a staging
// Apps Script deployment instead of production.
export const WEB_APP_URL =
  import.meta.env.VITE_WEB_APP_URL ||
  'https://script.google.com/macros/s/AKfycbyiKasAHQVaTZWMROTFV88caPB7jGAtDecnbTj3MVZdAqZs8x9YCcFEkKbwKIiLWOtZEg/exec';

export const REQUEST_TIMEOUT_MS = 20000; // 20 seconds

// Set to 'dev' in the dev repo's own copy of this file (alongside its
// own WEB_APP_URL) so the running app can show which environment it's
// talking to — see the .env-badge in AppHeader/Sidebar. PR preview
// builds override it via VITE_ENVIRONMENT (pr-preview.yml) so a
// preview never looks like the real site.
export const ENVIRONMENT = import.meta.env.VITE_ENVIRONMENT || 'production';
