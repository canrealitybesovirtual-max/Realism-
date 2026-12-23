// Cendrevoir: the valley's air. How much of it lies between you and a thing d metres off, and its colour: the day's fog colour,
// a little bluer. It is laid over the LIT colour: mixed into the paint before the light (as it was) the hillsides facing the sky
// came out nearly white and the trees on them dark, and the woods of October looked snowed on.
export const AIR_GLSL = `
  float airK(float d) { return 0.72 * (1.0 - exp(-max(d - 60.0, 0.0) / 1300.0)); }
  vec3 airC(vec3 c, vec3 fog, float k) { return mix(c, fog * vec3(0.6, 0.72, 0.84), k); }`;
export const AIR_FAR = 1200;                                                  // the scene fog's reach out in the fields: its curve then follows airK to within a few hundredths up to 600 m
