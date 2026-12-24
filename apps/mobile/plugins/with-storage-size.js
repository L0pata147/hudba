// Config plugin: AsyncStorage's database may hold 64 MB. The default 6 MB fills up with a big library
// (queue, library cache, downloads), and then nothing can be saved any more, settings included.
const { withGradleProperties } = require('expo/config-plugins');

const KEY = 'AsyncStorage_db_size_in_MB';

module.exports = function withStorageSize(config) {
  return withGradleProperties(config, (cfg) => {
    cfg.modResults = cfg.modResults.filter((item) => item.type !== 'property' || item.key !== KEY);
    cfg.modResults.push({ type: 'property', key: KEY, value: '64' });
    return cfg;
  });
};
