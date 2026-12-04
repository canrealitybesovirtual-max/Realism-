// ?emulate[=quest3|quest2|pro] : install the IWER WebXR emulator (Meta, MIT, vendor/iwer) so the VR
// path runs without a headset (tests, headless browsers). The device is exposed as window.__iwer:
// move it with __iwer.position / .quaternion and the controllers with __iwer.controllers.left /
// .right (.position, .quaternion, .updateButtonValue('squeeze' | 'trigger' | ..., v)).
export async function installEmulator(kind) {
  const I = await import('../../vendor/iwer/iwer.module.min.js');
  const cfg = { quest2: I.metaQuest2, pro: I.metaQuestPro }[kind] || I.metaQuest3;
  const dev = new I.XRDevice(cfg);
  dev.installRuntime({ forceInstall: true });
  window.__iwer = dev; window.__iwerLib = I;
  return dev;
}
