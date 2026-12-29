const appJson = require('./app.json')

module.exports = ({ config }) => {
  const baseUrl = process.env.EXPO_WEB_BASE_URL ? String(process.env.EXPO_WEB_BASE_URL).trim() : undefined
  return {
    ...appJson.expo,
    ...config,
    web: {
      ...appJson.expo.web,
      bundler: 'metro',
      output: 'single',
    },
    ...(baseUrl
      ? {
          experiments: {
            ...(appJson.expo.experiments || {}),
            baseUrl,
          },
        }
      : {}),
  }
}
