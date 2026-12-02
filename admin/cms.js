// admin/cms.js — starts Decap CMS with settings that depend on where it runs.
(function () {
  'use strict';
  if (!window.CMS) {
    document.body.innerHTML =
      '<p style="font-family:system-ui;padding:2rem">The content manager could not load. ' +
      'Check your internet connection or ad-blocker and reload the page.</p>';
    return;
  }

  // base_url = this site's own origin, so login works on production AND on
  // Vercel preview deployments. Everything else comes from /admin/config.yml.
  window.CMS.init({
    config: {
      backend: { base_url: window.location.origin },
    },
  });

  // Make the editor preview look like the real blog.
  window.CMS.registerPreviewStyle('/styles.css');
  window.CMS.registerPreviewStyle('/admin/preview.css');
})();
