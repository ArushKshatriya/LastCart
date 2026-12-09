const { getDefaultConfig } = require('expo/metro-config')
const { withNativeWind } = require('nativewind/metro')

const config = getDefaultConfig(__dirname)
if (process.env.LASTCART_DISABLE_WATCHMAN === '1') {
  config.resolver.useWatchman = false
}

module.exports = withNativeWind(config, { input: './global.css' })
