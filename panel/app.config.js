// Extends app.json. HAKI_BASE_URL publishes the web app under a sub-path of
// the HAKI site (e.g. "/admin-nuevo"), so it shares the panel's login.
module.exports = ({ config }) => ({
  ...config,
  experiments: {
    ...config.experiments,
    ...(process.env.HAKI_BASE_URL ? { baseUrl: process.env.HAKI_BASE_URL } : {}),
  },
});
