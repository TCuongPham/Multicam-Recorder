// Xcode 26+ chỉ chấp nhận IPHONEOS_DEPLOYMENT_TARGET từ 15.0 trở lên, nhưng một số pod
// (RNCAsyncStorage, RNSVG…) vẫn khai báo 12.4 / 13.4 cho target resource bundle → build lỗi.
// Plugin này chèn vào post_install của Podfile để nâng mọi pod lên cùng mức tối thiểu của app.
const fs = require('fs');
const path = require('path');
const { withDangerousMod } = require('expo/config-plugins');

const MARKER = '# withPodsDeploymentTarget';

module.exports = function withPodsDeploymentTarget(config, { target = '15.1' } = {}) {
  return withDangerousMod(config, [
    'ios',
    (cfg) => {
      const podfile = path.join(cfg.modRequest.platformProjectRoot, 'Podfile');
      let src = fs.readFileSync(podfile, 'utf8');
      if (!src.includes(MARKER)) {
        const snippet = [
          `    ${MARKER}`,
          '    installer.pods_project.targets.each do |t|',
          '      t.build_configurations.each do |c|',
          `        if Gem::Version.new(c.build_settings['IPHONEOS_DEPLOYMENT_TARGET'] || '0') < Gem::Version.new('${target}')`,
          `          c.build_settings['IPHONEOS_DEPLOYMENT_TARGET'] = '${target}'`,
          '        end',
          '      end',
          '    end',
        ].join('\n');
        src = src.replace(/(post_install do \|installer\|\n)/, `$1${snippet}\n`);
        fs.writeFileSync(podfile, src);
      }
      return cfg;
    },
  ]);
};
